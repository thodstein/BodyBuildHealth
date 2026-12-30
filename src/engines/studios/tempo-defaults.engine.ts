/**
 * tempo-defaults.engine.ts — E-07 «Темп 2.0»: дефолтный темп упражнения и
 * история недавних темпов в отдельном ключе `he_studio_tempo_defaults_v1`.
 *
 * Хранилище: `{ version: 1, byExercise: { [exerciseName]: '3-1-1-0' }, recentTempos: [...] }`.
 * Валидация нотации — только существующим каноном `parseTempoCanon`
 * (tempo-canon.engine.ts), своего парсера нет. Ключ упражнения нормализуется
 * (trim, схлопывание пробелов, нижний регистр), чтобы «Жим лёжа» и «жим  лёжа»
 * находили один и тот же дефолт. Все чтения/записи localStorage обёрнуты —
 * битый JSON или квота не роняют экран темпа.
 */
import { parseTempoCanon } from '../tempo-canon.engine';

export const TEMPO_DEFAULTS_KEY = 'he_studio_tempo_defaults_v1';
export const TEMPO_DEFAULTS_VERSION = 1 as const;
export const RECENT_TEMPO_LIMIT = 5;

export interface TempoDefaultsState {
  version: 1;
  byExercise: Record<string, string>;
  recentTempos: string[];
}

export function normalizeExerciseKey(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Каноническая нотация темпа или null; переиспользует parseTempoCanon. */
export function sanitizeTempoNotation(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const parsed = parseTempoCanon(raw);
  return parsed ? parsed.notation : null;
}

export function createEmptyTempoDefaults(): TempoDefaultsState {
  return { version: TEMPO_DEFAULTS_VERSION, byExercise: {}, recentTempos: [] };
}

/** История недавних темпов: чистим, убираем дубли, newest first, максимум 5. */
function pushRecentTempoList(recent: unknown, next: string | null): string[] {
  const out: string[] = [];
  if (Array.isArray(recent)) {
    for (const value of recent) {
      const clean = sanitizeTempoNotation(value);
      if (clean && !out.includes(clean)) out.push(clean);
    }
  }
  if (next !== null) {
    const cleanNext = sanitizeTempoNotation(next);
    if (cleanNext) {
      return [cleanNext, ...out.filter((x) => x !== cleanNext)].slice(0, RECENT_TEMPO_LIMIT);
    }
  }
  return out.slice(0, RECENT_TEMPO_LIMIT);
}

/** Чистое приведение произвольного JSON к валидному состоянию. */
export function sanitizeTempoDefaults(raw: unknown): TempoDefaultsState {
  const out = createEmptyTempoDefaults();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  const byRaw = src.byExercise;
  if (byRaw && typeof byRaw === 'object' && !Array.isArray(byRaw)) {
    for (const [name, notation] of Object.entries(byRaw as Record<string, unknown>)) {
      const key = normalizeExerciseKey(name);
      const clean = sanitizeTempoNotation(notation);
      if (key && clean) out.byExercise[key] = clean;
    }
  }
  out.recentTempos = pushRecentTempoList(src.recentTempos, null);
  return out;
}

export function pushRecentTempo(recent: unknown, notation: unknown): string[] {
  const next = typeof notation === 'string' ? sanitizeTempoNotation(notation) : null;
  return pushRecentTempoList(recent, next);
}

export function getExerciseDefaultTempo(
  state: TempoDefaultsState | null | undefined,
  exerciseName: unknown,
): string | null {
  const key = normalizeExerciseKey(exerciseName);
  if (!key) return null;
  const safe = sanitizeTempoDefaults(state);
  return safe.byExercise[key] ?? null;
}

/** Дефолт для упражнения + темп попадает в «Недавние» (newest first). */
export function withExerciseDefaultTempo(
  state: TempoDefaultsState | null | undefined,
  exerciseName: unknown,
  notation: unknown,
): TempoDefaultsState | null {
  const key = normalizeExerciseKey(exerciseName);
  const clean = sanitizeTempoNotation(notation);
  if (!key || !clean) return null;
  const base = sanitizeTempoDefaults(state);
  return {
    version: TEMPO_DEFAULTS_VERSION,
    byExercise: { ...base.byExercise, [key]: clean },
    recentTempos: pushRecentTempo(base.recentTempos, clean),
  };
}

export function withRecentTempo(state: TempoDefaultsState | null | undefined, notation: unknown): TempoDefaultsState {
  const base = sanitizeTempoDefaults(state);
  const clean = sanitizeTempoNotation(notation);
  if (!clean) return base;
  return {
    version: TEMPO_DEFAULTS_VERSION,
    byExercise: base.byExercise,
    recentTempos: pushRecentTempo(base.recentTempos, clean),
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function readTempoDefaults(): TempoDefaultsState {
  const storage = getStorage();
  if (!storage) return createEmptyTempoDefaults();
  try {
    const raw = storage.getItem(TEMPO_DEFAULTS_KEY);
    if (!raw) return createEmptyTempoDefaults();
    return sanitizeTempoDefaults(JSON.parse(raw));
  } catch {
    return createEmptyTempoDefaults();
  }
}

export function writeTempoDefaults(state: TempoDefaultsState): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(TEMPO_DEFAULTS_KEY, JSON.stringify(sanitizeTempoDefaults(state)));
    return true;
  } catch {
    return false;
  }
}

/** Сохранить дефолт для упражнения; null — невалидная нотация/имя или квота. */
export function saveExerciseDefaultTempo(exerciseName: unknown, notation: unknown): TempoDefaultsState | null {
  const current = readTempoDefaults();
  const next = withExerciseDefaultTempo(current, exerciseName, notation);
  if (!next) return null;
  return writeTempoDefaults(next) ? next : null;
}

/** Добавить темп в «Недавние» (без привязки к упражнению). */
export function recordRecentTempo(notation: unknown): TempoDefaultsState {
  const current = readTempoDefaults();
  // Невалидную нотацию не пишем и ключ не трогаем.
  if (!sanitizeTempoNotation(notation)) return current;
  const next = withRecentTempo(current, notation);
  if (!writeTempoDefaults(next)) return current;
  return next;
}
