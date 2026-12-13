/**
 * combat-plan-fact.engine.ts — G4: «план vs факт» для единоборств.
 *
 * ЗАЧЕМ. Расписание недель и журнал тренировок жили отдельно: человек видел план,
 * но не видел, сколько плановых дней уже закрыто, а сколько пропущено. «Факт» по
 * runtime (`he_pl_runtime`) считать нельзя — там ровно одна опубликованная неделя,
 * и история обнулялась бы при переходе к следующей.
 *
 * КАК. Якорь — `plan.inputSnapshot.startDate`, а не «сегодня». `session.day` — это
 * ДЕНЬ НЕДЕЛИ (1=Пн … 7=Вс), а не смещение от старта. Для каждого дня недели берётся
 * его ПЕРВОЕ наступление с якоря в календарной неделе якоря: день раньше старта
 * переносится на +7 (первая неделя начинается со старта, а не с прошедшего
 * понедельника) — та же арифметика, что в `TrainingCalendarTab.resolvePlannedDate` /
 * `planDatesForIndexes`. Дальше день повторяется каждые 7 дней: дата недели W =
 * первое наступление + (W−1)·7. Сдвиг +7 считается ТОЛЬКО для первого наступления,
 * поэтому при старте в среду Пн недели 1 попадает на 12.01 (ранний день следующей
 * календарной недели), а Пн недели 2 — на 19.01, а не на тот же 12.01; недели 2+
 * никогда не сдвигаются. Окно недели — блок из 7 дней от якоря (`anchor + (W−1)·7`).
 * Всё в локальном календаре (`parseLocalIsoDate`/`localIsoDate`, без UTC-сдвига).
 * Долг — только наступившие дни (plannedDate <= today); будущее пропущенным не бывает.
 *
 * Метрика факта — ПЛАНОВЫЕ ДАТЫ, закрытые журналом, а не любые дни в окне недели.
 * Привязка идёт по дате: `weekNumber` — только подсказка, поэтому импорт CSV без
 * номера недели или с чужим (ISO) номером не теряется. Две тренировки в один день —
 * одна дата. Внеплановый день (например, суббота при плане Пн/Ср/Пт) не делает
 * неделю выполненной и не отменяет пропущенную пятницу: такие даты попадают в
 * `extraDays`/`unlinked`. Записи без подходов и с будущей датой не считаются.
 * Ограничение известно: журнал общий для всех программ, поэтому чужая тренировка
 * в плановую дату неотличима от тренировки по этому плану — фильтра источника нет.
 *
 * ЧЕСТНОСТЬ. Нет валидного startDate — `no-plan`, а не «план начался сегодня».
 * Нет ни одной тренировки с подходами — `no-sessions` и pct = null, а не 0%.
 * Функция чистая: хранилищ не читает, `today`/`startDate` инжектируются.
 */
import type { CombatPhase, CombatPlan } from './combat.types';
import type { WorkoutSession } from '../workout-logger.engine';
import { isIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';
import { todayPlanDate } from '../../core/plan-day-selection';
import { cbSessionTagName } from './combat-builder.engine';

export type CombatPlanFactState = 'no-plan' | 'no-sessions' | 'tracking';
export type CombatPlanFactWeekStatus = 'upcoming' | 'in-progress' | 'done' | 'behind';

export interface CombatPlanFactWeek {
  week: number;
  phase: CombatPhase;
  deload: boolean;
  /** Начало плановой недели: блок из 7 дней от якоря (`anchor + (W−1)·7`). */
  start: string;
  /** Последний день плановой недели (start + 6 дней). */
  end: string;
  /** Всего плановых сессий недели. */
  planned: number;
  /** Из них уже наступили (plannedDate <= today). */
  due: number;
  /** Сколько плановых ДАТ закрыто хотя бы одной тренировкой журнала. */
  done: number;
  /** done/due, 0..100; null — нечего считать (нет долга или нет тренировок вообще). */
  pct: number | null;
  status: CombatPlanFactWeekStatus;
}

export interface CombatPlanFact {
  state: CombatPlanFactState;
  pct: number | null;
  plannedDue: number;
  done: number;
  weeks: CombatPlanFactWeek[];
  /** Подписи пропущенных плановых сессий прошлых недель: «Нед 2 · Низ · тяж». */
  missed: string[];
  /** Различные даты журнала с подходами, не совпавшие ни с одной плановой датой. */
  unlinked: number;
  /** Из них — даты внутри окон плановых недель (внеплановые дни, например суббота). */
  extraDays?: number;
}

/** Сколько пропусков показываем: длинный хвост прошлых недель не читается. */
const MISSED_LIMIT = 6;

function clampPct(done: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/** План без валидного якоря: дат не существует, «сегодня» их не создаёт. */
function noPlanFact(): CombatPlanFact {
  return {
    state: 'no-plan',
    pct: null,
    plannedDue: 0,
    done: 0,
    weeks: [],
    missed: [],
    unlinked: 0,
    extraDays: 0,
  };
}

/** Запись журнала — тренировка только при наличии хотя бы одного подхода. */
function hasLoggedSets(session: WorkoutSession | null | undefined): boolean {
  return (
    Array.isArray(session?.exercises) && session.exercises.some((ex) => Array.isArray(ex?.sets) && ex.sets.length > 0)
  );
}

interface PlannedSessionDate {
  day: number;
  date: string;
  tag: string;
}

interface WeekRow {
  week: number;
  phase: CombatPhase;
  deload: boolean;
  start: string;
  end: string;
  plannedSessions: PlannedSessionDate[];
}

export function buildCombatPlanFact(input: {
  plan: CombatPlan;
  sessions: WorkoutSession[];
  /** Переопределяет `plan.inputSnapshot.startDate` (тесты/архив). */
  startDate?: string;
  /** Локальная дата «сегодня»; по умолчанию `todayPlanDate()`. */
  today?: string;
}): CombatPlanFact {
  const plan = input?.plan;
  const today = isIsoDate(input?.today) ? String(input.today) : todayPlanDate();
  const rawAnchor =
    input?.startDate != null && String(input.startDate).trim() !== ''
      ? String(input.startDate)
      : plan?.inputSnapshot?.startDate;
  if (!plan || !isIsoDate(rawAnchor)) return noPlanFact();
  const anchor = String(rawAnchor);
  const monday = mondayOfIso(anchor);
  if (!monday) return noPlanFact();

  // День недели D — это день недели (1=Пн…7=Вс), а не смещение от старта.
  // Берём его первое наступление с якоря (раньше старта → +7) и повторяем раз в
  // 7 дней: сдвиг +7 существует только в неделе 1 и не переезжает в недели 2+.
  const plannedDate = (week: number, day: number): string => {
    const raw = shiftIsoDate(monday, day - 1);
    const first = raw < anchor ? shiftIsoDate(raw, 7) : raw;
    return shiftIsoDate(first, (week - 1) * 7);
  };

  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const rows: WeekRow[] = weeksData.map((wk, idx) => {
    const num = Number(wk?.week);
    const week = Number.isFinite(num) && num > 0 ? Math.trunc(num) : idx + 1;
    const start = shiftIsoDate(anchor, (week - 1) * 7);
    const plannedSessions: PlannedSessionDate[] = [];
    for (const session of Array.isArray(wk?.sessions) ? wk.sessions : []) {
      const day = Math.trunc(Number(session?.day));
      if (!(day >= 1 && day <= 7)) continue;
      const date = plannedDate(week, day);
      // Кривая неделя с двумя сессиями в один день — одна плановая дата.
      if (plannedSessions.some((p) => p.date === date)) continue;
      plannedSessions.push({
        day,
        date,
        tag: typeof session?.sessionTag === 'string' ? session.sessionTag : '',
      });
    }
    return {
      week,
      phase: wk.phase,
      deload: !!wk.deload,
      start,
      end: shiftIsoDate(start, 6),
      plannedSessions,
    };
  });

  const planDates = new Set<string>();
  for (const row of rows) for (const planned of row.plannedSessions) planDates.add(planned.date);

  // Факт: дата первична, weekNumber не нужен (журнал общий, CSV-импорт номер не пишет).
  const sessions = Array.isArray(input?.sessions) ? input.sessions : [];
  let trained = 0;
  const factDates = new Set<string>();
  for (const session of sessions) {
    if (!hasLoggedSets(session)) continue;
    trained += 1;
    const raw = typeof session?.date === 'string' ? session.date.trim().slice(0, 10) : '';
    // Будущее и битую дату не приписываем плану: это не доказательство выполнения.
    if (!isIsoDate(raw) || raw > today) continue;
    factDates.add(raw);
  }

  const unlinkedDates = new Set<string>();
  for (const date of factDates) if (!planDates.has(date)) unlinkedDates.add(date);
  let extraDays = 0;
  for (const date of unlinkedDates) {
    if (rows.some((row) => date >= row.start && date <= row.end)) extraDays += 1;
  }

  const noSessions = trained === 0;
  const weeks: CombatPlanFactWeek[] = rows.map((row) => {
    const due = row.plannedSessions.filter((p) => p.date <= today).length;
    const done = row.plannedSessions.filter((p) => factDates.has(p.date)).length;
    let status: CombatPlanFactWeekStatus;
    if (row.start > today) status = 'upcoming';
    else if (row.end >= today) status = 'in-progress';
    else status = done >= due ? 'done' : 'behind';
    return {
      week: row.week,
      phase: row.phase,
      deload: row.deload,
      start: row.start,
      end: row.end,
      planned: row.plannedSessions.length,
      due,
      done,
      pct: noSessions || due === 0 ? null : clampPct(done, due),
      status,
    };
  });

  const missed: string[] = [];
  for (const row of rows) {
    // Пропуск — только у завершившихся недель: текущая ещё идёт, будущая не наступила.
    if (row.end >= today) continue;
    for (const planned of row.plannedSessions) {
      if (planned.date > today) continue;
      if (factDates.has(planned.date)) continue;
      const tagName = planned.tag ? cbSessionTagName(planned.tag) : `день ${planned.day}`;
      missed.push(`Нед ${row.week} · ${tagName}`);
      if (missed.length >= MISSED_LIMIT) break;
    }
    if (missed.length >= MISSED_LIMIT) break;
  }

  const plannedDue = weeks.reduce((sum, w) => sum + w.due, 0);
  const done = weeks.reduce((sum, w) => sum + w.done, 0);
  const state: CombatPlanFactState = noSessions ? 'no-sessions' : 'tracking';
  return {
    state,
    pct: state === 'no-sessions' || plannedDue === 0 ? null : clampPct(done, plannedDue),
    plannedDue,
    done,
    weeks,
    missed,
    unlinked: unlinkedDates.size,
    extraDays,
  };
}
