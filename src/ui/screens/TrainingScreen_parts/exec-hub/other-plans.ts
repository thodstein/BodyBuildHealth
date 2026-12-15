/**
 * other-plans.ts — «чужие» планы в хабе «Проведение тренировки»:
 * единоборства (`he_combat_plan_v1`) и кардио (`he_cardio_cycles`).
 *
 * Зачем: хаб знал только ПЛ/ББ-план (`he_pl_runtime`), сгенерированный
 * микроцикл и — после первой итерации — единоборства. Человек с кардио-циклом
 * по-прежнему видел «Плана нет», хотя план есть в своём хранилище.
 *
 * Каждый источник отдаёт одну сводку `OtherPlanSummary` (что сегодня, что
 * дальше, куда ведёт кнопка). Числа берутся только из плана:
 *  - единоборства — тот же канон, что у `buildCombatPlanFact`: якорь
 *    `plan.inputSnapshot.startDate`, `session.day` — ДЕНЬ НЕДЕЛИ (1=Пн…7=Вс),
 *    недели повторяются каждые 7 дней. Нет валидного якоря — считаем, что
 *    неделя 1 началась в понедельник текущей календарной недели (без якоря
 *    дат в плане нет, и «сегодня» их не выдумывает — это видно по подписи);
 *  - кардио — у цикла ЕСТЬ `startDate`, поэтому используется родной
 *    `cardioSessionsForDate` (раскладка по дням недели с weeklyFrequency).
 *
 * Импорты держим точечными: движок кардио большой, поэтому в модуль тянем только
 * два чтения (`loadActiveCardioCycle`, `cardioSessionsForDate`).
 */
import { isIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { loadCombatPlan } from '../../../../engines/combat/combat-storage';
import { COMBAT_DISCIPLINES } from '../../../../engines/combat/combat.types';
import { loadActiveCardioCycle, cardioSessionsForDate } from '../../../../engines/lms/cardio.engine';
import { humanDate, shortDate } from './exec-data';

export type OtherPlanKind = 'combat' | 'cardio';

/** Сводка «чужого» плана для карточки в хабе. */
export interface OtherPlanSummary {
  kind: OtherPlanKind;
  title: string;
  /** Короткая метрика плана (длина цикла / частота). */
  meta: string;
  /** Что сегодня: сессия(и) или честный «отдых». */
  todayText: string;
  /** Что дальше: дата + сессия. */
  nextText: string;
  actionLabel: string;
}

const COMBAT_TAG_RU: Record<string, string> = {
  upper_power: 'верх · сила',
  lower_power: 'низ · сила',
  full_power: 'всё тело · сила',
  upper_volume: 'верх · объём',
  lower_volume: 'низ · объём',
  full_conditioning: 'функционал',
  neck_grip: 'шея · хват',
  sparring: 'спарринг',
  technical: 'техника',
  test: 'тест',
};

/** Подпись сессии боя: тег на русском, иначе сам тег (без выдуманных названий). */
function combatSessionLabel(session: any, index: number): string {
  const tag = String(session?.sessionTag ?? '').trim();
  const human = COMBAT_TAG_RU[tag] ?? tag;
  return human ? `День ${index + 1} · ${human}` : `День ${index + 1}`;
}

/** Разница дат в целых днях (локальный календарь, без UTC-сдвига). */
function daysBetween(fromIso: string, toIso: string): number {
  const from = parseLocalIsoDate(fromIso);
  const to = parseLocalIsoDate(toIso);
  if (!from || !to || !Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

/** Что можно спросить у карты факта: есть ли запись на дату (журнал/ручная отметка). */
export interface ActualDateLookup {
  has(date: string): boolean;
}

/**
 * Сводка плана единоборств на текущую неделю. null — плана нет.
 *
 * Якорь и раскладка — как в `combat-plan-fact.engine.ts` (единый канон для
 * карточки единоборств и для хаба): `session.day` — день недели, первое
 * наступление дня раньше старта уезжает на +7, следующие недели — шаг 7 дней.
 * Если валидного `inputSnapshot.startDate` нет, якорь = понедельник текущей
 * недели: дат в плане нет, и это единственная честная привязка «недели 1».
 */
export function readCombatPlanSummary(
  todayIso: string,
  _training?: unknown,
  actualByDate?: ActualDateLookup,
): OtherPlanSummary | null {
  let plan: any = null;
  try {
    plan = loadCombatPlan();
  } catch {
    plan = null;
  }
  const weeksData = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const totalWeeks = weeksData.length;
  const firstWeekSessions = Array.isArray(weeksData[0]?.sessions) ? weeksData[0].sessions.length : 0;
  if (!plan || totalWeeks === 0 || firstWeekSessions === 0) return null;

  const rawAnchor = String(plan?.inputSnapshot?.startDate ?? '').slice(0, 10);
  const anchored = isIsoDate(rawAnchor);
  const anchor = anchored ? rawAnchor : (mondayOfIso(todayIso) ?? todayIso);
  const monday = mondayOfIso(anchor) ?? anchor;

  const plannedDate = (week: number, day: number): string => {
    const raw = shiftIsoDate(monday, day - 1);
    const first = raw < anchor ? shiftIsoDate(raw, 7) : raw;
    return shiftIsoDate(first, (week - 1) * 7);
  };

  const entries: Array<{ date: string; label: string; exercises: number }> = [];
  for (let i = 0; i < weeksData.length; i += 1) {
    const wk = weeksData[i];
    const weekNum = Number(wk?.week);
    const week = Number.isFinite(weekNum) && weekNum > 0 ? Math.trunc(weekNum) : i + 1;
    const sessions = Array.isArray(wk?.sessions) ? wk.sessions : [];
    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index];
      const day = Math.trunc(Number(session?.day));
      // Без дня недели дату не вывести: пропускаем, а не придумываем день.
      if (!(day >= 1 && day <= 7)) continue;
      const date = plannedDate(week, day);
      // Две сессии в один день — одна плановая дата (как в движке факта).
      if (entries.some((entry) => entry.date === date)) continue;
      entries.push({
        date,
        label: combatSessionLabel(session, index),
        exercises: Array.isArray(session?.exercises) ? session.exercises.length : 0,
      });
    }
  }
  if (entries.length === 0) return null;
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const todayEntries = entries.filter((entry) => entry.date === todayIso);
  const next = entries.find((entry) => entry.date > todayIso) ?? null;
  // Пропуск — только прошедшие даты без факта (журнал/ручная отметка), а не
  // любые закрытые: иначе записанные тренировки считались бы долгом.
  const isDone = (date: string): boolean => !!actualByDate && actualByDate.has(date);
  const missed = entries.filter((entry) => entry.date < todayIso && !isDone(entry.date)).length;

  const weekNow = anchored ? Math.floor(daysBetween(anchor, todayIso) / 7) + 1 : 1;
  const meta = !anchored
    ? `${firstWeekSessions} в неделе`
    : weekNow < 1
      ? `старт ${shortDate(anchor)}`
      : weekNow <= totalWeeks
        ? `Неделя ${weekNow} из ${totalWeeks}`
        : `${totalWeeks} нед · завершён`;

  const todayExercises = todayEntries.reduce((sum, entry) => sum + entry.exercises, 0);
  const todayText =
    todayEntries.length > 0
      ? `${todayEntries.map((entry) => entry.label).join(' · ')}${todayExercises > 0 ? ` · ${todayExercises} упр.` : ''}`
      : missed > 0
        ? `Сегодня отдых · пропущено ${missed}`
        : 'Сегодня отдых';

  const discipline = String(plan?.discipline ?? '');
  const disciplineLabel = COMBAT_DISCIPLINES.find((item) => item.id === discipline)?.label ?? discipline;

  return {
    kind: 'combat',
    title: disciplineLabel ? `🥊 Единоборства · ${disciplineLabel}` : '🥊 Единоборства',
    meta,
    todayText,
    nextText: next ? `${humanDate(next.date)} · ${next.label}` : 'Дальше не запланировано',
    actionLabel: 'Открыть план единоборств →',
  };
}

/** Тип кардио-сессии по-русски — те же подписи, что в конструкторе цикла. */
const CARDIO_TYPE_RU: Record<string, string> = { zone2: 'Zone 2', hiit: 'HIIT', miss: 'MISS', recovery: 'Recovery' };

function cardioSessionText(session: any): string {
  const type = CARDIO_TYPE_RU[String(session?.type ?? '')] ?? String(session?.type ?? 'Кардио');
  const minutes = Number(session?.durationMin);
  return minutes > 0 ? `${type} · ${minutes} мин` : type;
}

/** Сводка кардио-цикла: у него есть свой якорь `startDate`. null — цикла нет. */
export function readCardioPlanSummary(todayIso: string): OtherPlanSummary | null {
  let cycle: any = null;
  try {
    cycle = loadActiveCardioCycle();
  } catch {
    cycle = null;
  }
  if (!cycle || !Array.isArray(cycle.weeks) || cycle.weeks.length === 0) return null;

  const sessionsFor = (iso: string): any[] => {
    try {
      return cardioSessionsForDate(cycle, iso, cycle.startDate)?.sessions ?? [];
    } catch {
      return [];
    }
  };

  const today = sessionsFor(todayIso);
  const maxWeek = cycle.weeks.reduce(
    (max: number, week: any, index: number) =>
      Math.max(max, Number(week?.week) > 0 ? Math.trunc(Number(week.week)) : index + 1),
    0,
  );
  const totalWeeks = Math.max(cycle.weeks.length, maxWeek);
  // Горизонт поиска «далее»: до конца цикла, но не больше 120 дней и не меньше
  // 10. Раньше смотрели только 10 дней — цикл, стартующий через две недели,
  // показывал «Дальше не запланировано», хотя даты в плане есть.
  const startRaw = String(cycle?.startDate ?? '').slice(0, 10);
  const cycleEnd = isIsoDate(startRaw) ? shiftIsoDate(startRaw, Math.max(1, totalWeeks) * 7 - 1) : null;
  const horizon = cycleEnd ? Math.min(120, Math.max(10, daysBetween(todayIso, cycleEnd))) : 10;
  let nextText = 'Дальше не запланировано';
  for (let dayAhead = 1; dayAhead <= horizon; dayAhead += 1) {
    const iso = shiftIsoDate(todayIso, dayAhead);
    const list = sessionsFor(iso);
    if (list.length === 0) continue;
    nextText = `${humanDate(iso)} · ${list.map(cardioSessionText).join(' · ')}`;
    break;
  }

  return {
    kind: 'cardio',
    title: '🏃 Кардио',
    meta: `${totalWeeks} ${totalWeeks === 1 ? 'неделя' : totalWeeks < 5 ? 'недели' : 'недель'}`,
    todayText: today.length > 0 ? today.map(cardioSessionText).join(' · ') : 'Сегодня отдых',
    nextText,
    actionLabel: 'Открыть кардио-цикл →',
  };
}
