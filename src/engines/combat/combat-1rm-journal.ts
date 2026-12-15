/**
 * combat-1rm-journal.ts — G2/G7: ДАТИРОВАННЫЙ журнал тестов 1ПМ.
 *
 * Зачем: `testWeekResults` живёт только в снимке плана, а `workMaxByExercise` —
 * в профиле; истории замеров не было. Журнал хранит `{date, exerciseId, weightKg,
 * reps}` и служит источником для графика/подтверждения. Это НЕ «норматив»: e1RM
 * считается существующим Epley (`../e1rm`), никаких порогов здесь нет.
 *
 * Ключ пространственно-локальный (`he_combat_1rm_v1`), как `he_combat_tests_v1`.
 */
import { epley1RM } from '../e1rm';
import { localIsoDate } from '../../core/local-date';

export const COMBAT_1RM_KEY = 'he_combat_1rm_v1';
export const COMBAT_1RM_CAP = 200;

export interface Combat1RmEntry {
  date: string;
  exerciseId: string;
  weightKg: number;
  reps: number;
  e1rm: number;
  source: 'test_week' | 'manual';
  note?: string;
}

const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function storageOrNull(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readStore(storage: Storage | null): Combat1RmEntry[] {
  if (!storage) return [];
  try {
    const raw = JSON.parse(storage.getItem(COMBAT_1RM_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function normalize(raw: unknown): Combat1RmEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as any;
  if (!isIso(x.date)) return null;
  const id = String(x.exerciseId || '')
    .trim()
    .toLowerCase();
  if (!id) return null;
  const weightKg = num(x.weightKg);
  const reps = num(x.reps) ?? 1;
  if (weightKg == null || weightKg < 1 || weightKg > 500) return null;
  if (reps < 1 || reps > 30) return null;
  const e1rm = epley1RM(weightKg, reps);
  if (!(e1rm > 0)) return null;
  return {
    date: x.date,
    exerciseId: id,
    weightKg,
    reps,
    e1rm,
    source: x.source === 'manual' ? 'manual' : 'test_week',
    ...(typeof x.note === 'string' && x.note.trim() ? { note: x.note.trim().slice(0, 160) } : {}),
  };
}

export function loadCombat1Rm(storage: Storage | null = storageOrNull()): Combat1RmEntry[] {
  const out: Combat1RmEntry[] = [];
  for (const raw of readStore(storage)) {
    const e = normalize(raw);
    if (e) out.push(e);
  }
  return out.sort((a, b) => (a.date === b.date ? a.exerciseId.localeCompare(b.exerciseId) : a.date < b.date ? -1 : 1));
}

export function addCombat1Rm(
  entry: {
    date?: string;
    exerciseId: string;
    weightKg: number;
    reps?: number;
    source?: 'test_week' | 'manual';
    note?: string;
  },
  storage: Storage | null = storageOrNull(),
): Combat1RmEntry | null {
  if (!storage) return null;
  const clean = normalize({
    date: entry.date ?? localIsoDate(),
    exerciseId: entry.exerciseId,
    weightKg: entry.weightKg,
    reps: entry.reps ?? 1,
    source: entry.source,
    note: entry.note,
  });
  if (!clean) return null;
  const rest = loadCombat1Rm(storage).filter((e) => !(e.date === clean.date && e.exerciseId === clean.exerciseId));
  const merged = [...rest, clean].slice(-COMBAT_1RM_CAP);
  try {
    storage.setItem(COMBAT_1RM_KEY, JSON.stringify(merged));
    return clean;
  } catch {
    return null;
  }
}

export function removeCombat1Rm(date: string, exerciseId: string, storage: Storage | null = storageOrNull()): void {
  if (!storage) return;
  const id = exerciseId.trim().toLowerCase();
  const rest = loadCombat1Rm(storage).filter((e) => !(e.date === date && e.exerciseId === id));
  try {
    storage.setItem(COMBAT_1RM_KEY, JSON.stringify(rest));
  } catch {
    /* noop */
  }
}

/** Лучший e1RM по упражнению (для графика/подсказки) — без порогов. */
export function bestCombat1Rm(entries: Combat1RmEntry[], exerciseId: string): Combat1RmEntry | null {
  const id = exerciseId.trim().toLowerCase();
  let best: Combat1RmEntry | null = null;
  for (const e of entries) if (e.exerciseId === id && (!best || e.e1rm > best.e1rm)) best = e;
  return best;
}
