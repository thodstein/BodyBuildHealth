/**
 * movement-correlations.ts — JT W12 (SX-13): связь эпизодов боли с сессиями «Движения».
 *
 * Честная корреляция без выводов на малых данных: смотрим, была ли боль в дневнике
 * триггерных точек в окне [дата сессии, +windowDays] и сравниваем среднюю боль в эти
 * окна с «базовой» (вне окон). При недостатке данных — `sufficient: false` и без чисел.
 */
import type { TriggerPointLogEntry } from './trigger-point-log.engine';
import type { MovementSession } from './movement-store';

export const MOVEMENT_PAIN_WINDOW_DAYS = 2;
export const MOVEMENT_CORRELATION_MIN_SESSIONS = 3;
export const MOVEMENT_CORRELATION_MIN_ENTRIES = 3;

export interface MovementCorrelationResult {
  sessions: number;
  windowDays: number;
  entriesTotal: number;
  /** Эпизодов боли в окнах после сессий. */
  entriesInWindows: number;
  /** Сессий, после которых (в окне) была запись о боли. */
  sessionsWithPainAfter: number;
  avgPainInWindows: number | null;
  avgPainBaseline: number | null;
  /** avgPainInWindows − avgPainBaseline (null, если недостаточно данных). */
  delta: number | null;
  sufficient: boolean;
  noteRu: string;
}

function dayNumber(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
  if (!m) return null;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function correlateMovementWithPain(
  sessions: MovementSession[],
  entries: TriggerPointLogEntry[],
  windowDays = MOVEMENT_PAIN_WINDOW_DAYS,
): MovementCorrelationResult {
  const win = Math.max(0, Math.min(14, Math.floor(windowDays)));
  const validSessions = (Array.isArray(sessions) ? sessions : [])
    .map((s) => ({ session: s, day: dayNumber(s.date) }))
    .filter((x): x is { session: MovementSession; day: number } => x.day != null);
  const validEntries = (Array.isArray(entries) ? entries : [])
    .map((e) => ({ entry: e, day: dayNumber(e.date) }))
    .filter((x): x is { entry: TriggerPointLogEntry; day: number } => x.day != null);

  const inWindow = (d: number): boolean => validSessions.some((s) => d >= s.day && d <= s.day + win);
  const winEntries = validEntries.filter((e) => inWindow(e.day));
  const baseEntries = validEntries.filter((e) => !inWindow(e.day));

  const sessionsWithPainAfter = validSessions.filter((s) =>
    validEntries.some((e) => e.day >= s.day && e.day <= s.day + win),
  ).length;

  const avg = (list: Array<{ entry: TriggerPointLogEntry }>): number | null =>
    list.length ? round1(list.reduce((sum, x) => sum + x.entry.pain, 0) / list.length) : null;

  const sufficient =
    validSessions.length >= MOVEMENT_CORRELATION_MIN_SESSIONS &&
    winEntries.length >= MOVEMENT_CORRELATION_MIN_ENTRIES &&
    baseEntries.length >= MOVEMENT_CORRELATION_MIN_ENTRIES;

  const avgWin = avg(winEntries);
  const avgBase = avg(baseEntries);
  const delta = sufficient && avgWin != null && avgBase != null ? round1(avgWin - avgBase) : null;

  return {
    sessions: validSessions.length,
    windowDays: win,
    entriesTotal: validEntries.length,
    entriesInWindows: winEntries.length,
    sessionsWithPainAfter,
    avgPainInWindows: sufficient ? avgWin : null,
    avgPainBaseline: sufficient ? avgBase : null,
    delta,
    sufficient,
    noteRu: sufficient
      ? 'Сравнение средней боли в окнах после сессий и вне их; связь не означает причину — обсудите с врачом/тренером.'
      : 'Данных пока мало для сравнения: нужно минимум 3 сессии движения и по 3 записи боли в окнах и вне них.',
  };
}
