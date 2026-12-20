/**
 * weekly-digest.engine.ts — «Неделя в цифрах» (S2/L4).
 *
 * Один чистый расчёт для карточки «Сегодня», виджета/итогов и понедельничного
 * дайджеста: тренировки, тоннаж, подходы, измеренная длительность (только если
 * она реально записана), дельта к прошлой неделе (только при наличии базы),
 * серия недель и 7 дней Пн–Вс. Без сети, без выдуманных нулей.
 */
import type { WorkoutLog } from '../core/types';
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../core/local-date';
import { buildWorkoutSummary } from './workout-summary.engine';

export interface WeeklyDigestDay {
  date: string;
  weekday: string;
  trained: boolean;
  sessions: number;
  volumeKg: number;
}

export interface WeeklyDigest {
  weekStart: string;
  weekEnd: string;
  /** Текущая неделя (для подписи). */
  label: string;
  sessions: number;
  volumeKg: number;
  sets: number;
  /** Сумма измеренных длительностей, мин; null — длительностей нет вовсе. */
  durationMin: number | null;
  prevSessions: number;
  prevVolumeKg: number;
  /** % изменения тоннажа к прошлой неделе; null — нет базы. */
  volumeDeltaPct: number | null;
  /** Разница числа тренировок; null — в прошлой неделе не было записей (нет базы). */
  sessionsDelta: number | null;
  days: WeeklyDigestDay[];
  /** Недели подряд с выполненной целью (текущая незавершённая не обнуляет серию). */
  streakWeeks: number;
  goalSessionsPerWeek: number;
  prs: number;
  /** Лучший прирост e1RM среди упражнений этой недели к прошлой, если есть база. */
  topExercise: { name: string; e1rm: number; deltaKg: number } | null;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function inRange(date: string, from: string, to: string): boolean {
  const d = String(date ?? '').slice(0, 10);
  return !!d && d >= from && d <= to;
}

function sortWorkouts(list: WorkoutLog[]): WorkoutLog[] {
  return [...list]
    .filter((w): w is WorkoutLog => !!w && typeof w === 'object')
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
}

function bestE1rmByExercise(workouts: WorkoutLog[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of workouts) {
    for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
      const name = String((ex as any)?.exerciseName || (ex as any)?.name || '').trim();
      if (!name) continue;
      const val = Math.max(0, Number((ex as any)?.estimated1RM) || 0);
      if (val > (out.get(name) || 0)) out.set(name, val);
    }
  }
  return out;
}

/** Последняя завершённая неделя: неделя, заканчивающаяся до `refIso`. */
function completedWeekStart(weekStart: string): string {
  return shiftIsoDate(weekStart, -7);
}

/**
 * Серия недель с целью (или просто с тренировками, если цель не задана).
 * Текущая неделя учитывается, если цель уже выполнена; если ещё нет — серия
 * считается по завершённым неделям (понедельничное утро не должно обнулять её).
 */
export function computeStreakWeeks(
  workouts: WorkoutLog[],
  refIso: string = localIsoDate(),
  goalSessionsPerWeek = 0,
): number {
  const goal = Math.max(0, Math.round(Number(goalSessionsPerWeek) || 0));
  const need = goal > 0 ? goal : 1;
  const currentStart = mondayOfIso(refIso) || refIso;
  const byWeek = new Map<string, number>();
  for (const w of workouts) {
    const d = String(w?.date || '').slice(0, 10);
    const start = isIsoDate(d) ? mondayOfIso(d) : null;
    if (!start) continue;
    byWeek.set(start, (byWeek.get(start) || 0) + 1);
  }
  const qualifies = (start: string) => (byWeek.get(start) || 0) >= need;
  let streak = 0;
  if (qualifies(currentStart)) {
    let cur = currentStart;
    while (qualifies(cur) && streak < 520) {
      streak += 1;
      cur = shiftIsoDate(cur, -7);
    }
    return streak;
  }
  // Текущая неделя ещё не закрыта целью — считаем завершённые подряд.
  let cur = completedWeekStart(currentStart);
  while (qualifies(cur) && streak < 520) {
    streak += 1;
    cur = shiftIsoDate(cur, -7);
  }
  return streak;
}

export function formatTonnage(kg: number): string {
  const v = Math.max(0, Number(kg) || 0);
  if (v >= 1000) return `${(v / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} т`;
  return `${Math.round(v).toLocaleString('ru-RU')} кг`;
}

export function buildWeeklyDigest(
  workouts: WorkoutLog[],
  refIso: string = localIsoDate(),
  goalSessionsPerWeek = 0,
): WeeklyDigest {
  const ref = isIsoDate(refIso) ? refIso : localIsoDate();
  const weekStart = mondayOfIso(ref) || ref;
  const weekEnd = shiftIsoDate(weekStart, 6);
  const prevStart = shiftIsoDate(weekStart, -7);
  const prevEnd = shiftIsoDate(weekStart, -1);
  const all = sortWorkouts(Array.isArray(workouts) ? workouts : []);
  const current = all.filter((w) => inRange(String(w.date || ''), weekStart, weekEnd));
  const previous = all.filter((w) => inRange(String(w.date || ''), prevStart, prevEnd));

  const curSummary = buildWorkoutSummary(current);
  const prevSummary = buildWorkoutSummary(previous);
  const sessions = curSummary.totals.sessions;
  const volumeKg = Math.max(0, Math.round(curSummary.totals.tonnageKg));
  const prevVolumeKg = Math.max(0, Math.round(prevSummary.totals.tonnageKg));
  const measuredDurations = current.map((w) => Number((w as any).duration)).filter((n) => Number.isFinite(n) && n > 0);
  const durationMin = measuredDurations.length > 0 ? Math.round(measuredDurations.reduce((a, b) => a + b, 0)) : null;

  const volumeDeltaPct = prevVolumeKg > 0 ? Math.round(((volumeKg - prevVolumeKg) / prevVolumeKg) * 100) : null;
  const sessionsDelta = previous.length > 0 ? sessions - prevSummary.totals.sessions : null;

  const days: WeeklyDigestDay[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = shiftIsoDate(weekStart, i);
    const dayWorkouts = current.filter((w) => String(w.date || '').slice(0, 10) === date);
    let vol = 0;
    for (const w of dayWorkouts) {
      for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
        for (const s of Array.isArray((ex as any)?.sets) ? (ex as any).sets : []) {
          vol += Math.max(0, Number(s?.weight) || 0) * Math.max(0, Number(s?.reps) || 0);
        }
      }
    }
    days.push({
      date,
      weekday: WEEKDAYS[i],
      trained: dayWorkouts.length > 0,
      sessions: dayWorkouts.length,
      volumeKg: Math.round(vol),
    });
  }

  const curE1 = bestE1rmByExercise(current);
  const prevE1 = bestE1rmByExercise(previous);
  let topExercise: WeeklyDigest['topExercise'] = null;
  for (const [name, cur] of curE1) {
    const prev = prevE1.get(name);
    if (!prev || prev <= 0 || cur <= prev) continue;
    const delta = Math.round((cur - prev) * 10) / 10;
    if (!topExercise || delta > topExercise.deltaKg) {
      topExercise = { name, e1rm: Math.round(cur * 10) / 10, deltaKg: delta };
    }
  }

  const fromD = parseLocalIsoDate(weekStart);
  const toD = parseLocalIsoDate(weekEnd);
  const label =
    fromD && toD
      ? `${String(fromD.getDate()).padStart(2, '0')}.${String(fromD.getMonth() + 1).padStart(2, '0')}–${String(
          toD.getDate(),
        ).padStart(2, '0')}.${String(toD.getMonth() + 1).padStart(2, '0')}`
      : `${weekStart}–${weekEnd}`;

  return {
    weekStart,
    weekEnd,
    label,
    sessions,
    volumeKg,
    sets: Math.max(0, Math.round(curSummary.totals.sets)),
    durationMin,
    prevSessions: Math.max(0, prevSummary.totals.sessions),
    prevVolumeKg,
    volumeDeltaPct,
    sessionsDelta,
    days,
    streakWeeks: computeStreakWeeks(all, ref, goalSessionsPerWeek),
    goalSessionsPerWeek: Math.max(0, Math.round(Number(goalSessionsPerWeek) || 0)),
    prs: Math.max(0, Math.round(curSummary.totals.prs)),
    topExercise,
  };
}

/** Текст для шаринга/уведомления: только реальные цифры, без давления. */
export function formatWeeklyDigestText(d: WeeklyDigest): string {
  if (!d || d.sessions <= 0) {
    return `На неделе ${d?.label || ''} тренировок пока нет — можно начать сегодня.`.replace(/\s+/g, ' ').trim();
  }
  const parts = [
    `${d.sessions} ${d.sessions === 1 ? 'тренировка' : d.sessions < 5 ? 'тренировки' : 'тренировок'}`,
    formatTonnage(d.volumeKg),
    `${d.sets} подх.`,
  ];
  if (d.durationMin != null) parts.push(`${d.durationMin} мин`);
  const delta =
    d.volumeDeltaPct == null
      ? ''
      : d.volumeDeltaPct > 0
        ? ` · тоннаж +${d.volumeDeltaPct}% к прошлой неделе`
        : d.volumeDeltaPct < 0
          ? ` · тоннаж ${d.volumeDeltaPct}% к прошлой неделе`
          : ' · тоннаж как на прошлой неделе';
  const pr = d.prs > 0 ? ` · 🏆 ${d.prs} PR` : '';
  return `Неделя ${d.label}: ${parts.join(' · ')}${delta}${pr}`;
}

/**
 * Ближайший понедельник 09:00 по локальному времени (для недельного дайджеста).
 * Если сейчас понедельник до 09:00 — сегодня; иначе следующий понедельник.
 */
export function nextWeeklyDigestAt(now: Date = new Date(), hour = 9): Date {
  const h = Math.max(0, Math.min(23, Math.round(Number(hour) || 9)));
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // 0 = Пн
  let addDays = (7 - dow) % 7;
  if (addDays === 0 && d.getTime() <= now.getTime()) addDays = 7;
  d.setDate(d.getDate() + addDays);
  return d;
}
