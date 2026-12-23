/**
 * bb-auto-state-store.ts — выделенное хранилище состояния конструктора ББ-авто
 * (`he_bb_auto_state_v1`). Первый шаг декомпозиции монолита `BbAutoConstructor.tsx`,
 * позволяющий тестировать сериализацию, валидацию и восстановление `exerciseEdits` /
 * `weightEntries` в чистых unit-тестах без jsdom-рендера.
 */
export const BB_AUTO_STATE_KEY = 'he_bb_auto_state_v1';

export interface BbAutoPersistedState {
  selectedSplitId?: string;
  bbDays?: number;
  bbWeeks?: number;
  bbLevel?: string;
  bbGoal?: string;
  step?: string;
  bbWeekSel?: number;
  exerciseEdits?: Record<string, unknown>;
  weightEntries?: unknown[];
  specBlocks?: unknown[];
  mobilityRestrictions?: string[];
  injuries?: unknown[];
  [key: string]: unknown;
}

export function readBbAutoState(storage?: Pick<Storage, 'getItem'> | null): BbAutoPersistedState | null {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return null;
  try {
    const raw = store.getItem(BB_AUTO_STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as BbAutoPersistedState;
    return {
      ...obj,
      exerciseEdits:
        obj.exerciseEdits && typeof obj.exerciseEdits === 'object' && !Array.isArray(obj.exerciseEdits)
          ? obj.exerciseEdits
          : {},
      weightEntries: Array.isArray(obj.weightEntries) ? obj.weightEntries : [],
    };
  } catch {
    return null;
  }
}

export function writeBbAutoState(
  next: BbAutoPersistedState,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    store.setItem(BB_AUTO_STATE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
