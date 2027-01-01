/**
 * calisthenics.engine.ts — прогресс калистеники (D-19).
 *
 * Хранилище: localStorage `he_calisthenics_progress_v1` — `{ [movementId]: stepIndex }`,
 * где stepIndex — сколько шагов движения уже освоено: 0 — первый шаг, steps.length —
 * все шаги освоены. Чтение безопасное: битый JSON, неизвестные id и значения вне
 * диапазона отбрасываются/зажимаются (целое 0..steps.length); запись не бросает
 * при квоте или приватном режиме.
 */
import {
  CALISTHENICS_PROGRESSIONS,
  type CalisthenicsProgression,
  type CalisthenicsStep,
} from '../../data/studios/calisthenics-progressions';

export const CALISTHENICS_PROGRESS_KEY = 'he_calisthenics_progress_v1';

/** Освоенные шаги по id движения: 0..steps.length. */
export type CalisthenicsProgressMap = Record<string, number>;

export interface CalisthenicsMovementState {
  id: string;
  name: string;
  steps: CalisthenicsStep[];
  stepCount: number;
  /** Освоено шагов: 0 — первый шаг, stepCount — все шаги освоены. */
  stepIndex: number;
  /** Номер текущего шага для показа «N/M» (1-based; при освоении = M). */
  stepNumber: number;
  completed: boolean;
}

export interface CalisthenicsSummary {
  total: number;
  completed: number;
}

function storageGet(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(CALISTHENICS_PROGRESS_KEY);
  } catch {
    return null;
  }
}

function storageSet(value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CALISTHENICS_PROGRESS_KEY, value);
  } catch {
    /* квота или приватный режим */
  }
}

function clampStepIndex(value: unknown, stepCount: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(stepCount, Math.floor(n)));
}

function readRawMap(): Record<string, unknown> {
  const raw = storageGet();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Копия справочника прогрессий (данные нельзя мутировать извне). */
export function listCalisthenicsProgressions(): CalisthenicsProgression[] {
  return CALISTHENICS_PROGRESSIONS.map((progression) => ({
    ...progression,
    steps: progression.steps.map((step) => ({ ...step })),
  }));
}

/** Текущий прогресс по всем известным движениям (безопасное чтение + клэмп). */
export function loadCalisthenicsProgress(): CalisthenicsProgressMap {
  const raw = readRawMap();
  const out: CalisthenicsProgressMap = {};
  for (const progression of CALISTHENICS_PROGRESSIONS) {
    out[progression.id] = clampStepIndex(raw[progression.id], progression.steps.length);
  }
  return out;
}

function writeProgress(map: CalisthenicsProgressMap): void {
  const clean: CalisthenicsProgressMap = {};
  for (const progression of CALISTHENICS_PROGRESSIONS) {
    const idx = clampStepIndex(map[progression.id], progression.steps.length);
    if (idx > 0) clean[progression.id] = idx;
  }
  storageSet(JSON.stringify(clean));
}

/** Сводное состояние движений: прогресс из map (по умолчанию — из storage). */
export function getCalisthenicsProgress(
  progressions: readonly CalisthenicsProgression[] = CALISTHENICS_PROGRESSIONS,
  map: CalisthenicsProgressMap = loadCalisthenicsProgress(),
): CalisthenicsMovementState[] {
  const list: readonly CalisthenicsProgression[] = Array.isArray(progressions)
    ? progressions
    : CALISTHENICS_PROGRESSIONS;
  return list.map((progression: CalisthenicsProgression) => {
    const steps: CalisthenicsStep[] = Array.isArray(progression.steps)
      ? progression.steps.map((s: CalisthenicsStep) => ({ ...s }))
      : [];
    const stepCount = steps.length;
    const stepIndex = clampStepIndex(map ? map[progression.id] : 0, stepCount);
    return {
      id: progression.id,
      name: progression.name,
      steps,
      stepCount,
      stepIndex,
      stepNumber: stepCount > 0 ? Math.min(stepIndex + 1, stepCount) : 0,
      completed: stepCount > 0 && stepIndex >= stepCount,
    };
  });
}

/** Отметить освоенные шаги движения (clamp 0..steps.length); неизвестный id игнорируется. */
export function markCalisthenicsStep(movementId: string, stepIndex: number): CalisthenicsProgressMap {
  const id = String(movementId ?? '').trim();
  const current = loadCalisthenicsProgress();
  const progression = CALISTHENICS_PROGRESSIONS.find((p) => p.id === id);
  if (!progression) return current;
  current[id] = clampStepIndex(stepIndex, progression.steps.length);
  writeProgress(current);
  return current;
}

/** Сброс прогресса одного движения (или всего прогресса без аргумента). */
export function resetCalisthenicsProgress(movementId?: string): CalisthenicsProgressMap {
  if (movementId === undefined) {
    storageSet('{}');
    return loadCalisthenicsProgress();
  }
  const id = String(movementId ?? '').trim();
  const current = loadCalisthenicsProgress();
  if (!(id in current)) return current;
  current[id] = 0;
  writeProgress(current);
  return current;
}

/** Сколько движений всего и сколько освоено полностью (все шаги). */
export function calisthenicsSummary(
  progressions: readonly CalisthenicsProgression[] = CALISTHENICS_PROGRESSIONS,
  map: CalisthenicsProgressMap = loadCalisthenicsProgress(),
): CalisthenicsSummary {
  const states = getCalisthenicsProgress(progressions, map);
  return {
    total: states.length,
    completed: states.filter((state) => state.completed).length,
  };
}
