/**
 * timer-workout.engine.ts — «собрать тренировку из таймеров».
 *
 * Волна 30 / D-16: последовательность пользовательских пресетов таймеров
 * (`timer-presets.engine.ts`) превращается в тренировку из блоков. Блок хранит
 * развёрнутые через `buildTimerStages` этапы work/rest (полный цикл пресета),
 * имя, ссылку на пресет и число раундов.
 *
 * Чистые функции: `buildWorkoutFromPresets`, `timerWorkoutTotalSec`,
 * `timerWorkoutBlockAt` (позиция по прошедшему времени). Хранение —
 * localStorage `he_timer_workout_v1` (массив, максимум 10 тренировок,
 * безопасный парсинг: битые записи пропускаются).
 */

import {
  MAX_DURATION_SEC,
  MAX_ROUNDS,
  MIN_DURATION_SEC,
  MIN_ROUNDS,
  TIMER_STAGE_COLORS,
  TIMER_STAGE_KINDS,
  buildTimerStages,
  listTimerPresets,
  type TimerStage,
  type TimerStageColor,
  type TimerStageKind,
} from './timer-presets.engine';

export const TIMER_WORKOUT_KEY = 'he_timer_workout_v1';
export const MAX_TIMER_WORKOUTS = 10;
export const MAX_WORKOUT_BLOCKS = 50;
export const MAX_WORKOUT_STAGES_PER_BLOCK = 200;

export interface TimerWorkoutBlock {
  presetId?: string;
  name: string;
  /** Развёрнутые этапы пресета (work/rest по всем раундам). */
  stages: TimerStage[];
  rounds: number;
}

export interface TimerWorkout {
  id: string;
  name: string;
  blocks: TimerWorkoutBlock[];
  createdAt: string;
  updatedAt: string;
}

export interface TimerWorkoutInput {
  id?: string;
  name: string;
  blocks: TimerWorkoutBlock[];
  createdAt?: string;
}

export interface TimerWorkoutPosition {
  blockIndex: number;
  /** Индекс этапа внутри блока. */
  stageIndex: number;
  remainingSec: number;
  stage: TimerStage;
}

const EMPTY_STAGE: TimerStage = { label: '', durationSec: 0, kind: 'custom' };

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function makeWorkoutId(): string {
  return `tw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeStage(raw: unknown, blockIndex: number, stageIndex: number): TimerStage {
  const where = `Блок №${blockIndex + 1}, этап №${stageIndex + 1}`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${where}: ожидается объект этапа`);
  }
  const r = raw as Record<string, unknown>;
  if (!isIntInRange(r.durationSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`${where}: длительность — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  let label: string | undefined;
  if (r.label !== undefined && r.label !== null) {
    if (typeof r.label !== 'string') throw new Error(`${where}: подпись должна быть строкой`);
    const trimmed = r.label.trim();
    if (trimmed) label = trimmed.slice(0, 60);
  }
  let kind: TimerStageKind | undefined;
  if (r.kind !== undefined && r.kind !== null) {
    if (typeof r.kind !== 'string' || !(TIMER_STAGE_KINDS as readonly string[]).includes(r.kind)) {
      throw new Error(`${where}: тип этапа должен быть одним из ${TIMER_STAGE_KINDS.join(', ')}`);
    }
    kind = r.kind as TimerStageKind;
  }
  let color: TimerStageColor | undefined;
  if (r.color !== undefined && r.color !== null) {
    if (typeof r.color !== 'string' || !(TIMER_STAGE_COLORS as readonly string[]).includes(r.color)) {
      throw new Error(`${where}: цвет должен быть одним из ${TIMER_STAGE_COLORS.join(', ')}`);
    }
    color = r.color as TimerStageColor;
  }
  return {
    ...(label ? { label } : {}),
    durationSec: r.durationSec,
    ...(kind ? { kind } : {}),
    ...(color ? { color } : {}),
  };
}

function normalizeBlock(raw: unknown, index: number): TimerWorkoutBlock {
  const where = `Блок №${index + 1}`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${where}: ожидается объект блока`);
  }
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 80) : '';
  if (!name) throw new Error(`${where}: укажите название блока`);
  let presetId: string | undefined;
  if (r.presetId !== undefined && r.presetId !== null) {
    if (typeof r.presetId !== 'string') throw new Error(`${where}: ссылка на пресет должна быть строкой`);
    const trimmed = r.presetId.trim();
    if (trimmed) presetId = trimmed;
  }
  let rounds = 1;
  if (r.rounds !== undefined && r.rounds !== null) {
    if (!isIntInRange(r.rounds, MIN_ROUNDS, MAX_ROUNDS)) {
      throw new Error(`${where}: Раунды — целое число от ${MIN_ROUNDS} до ${MAX_ROUNDS}`);
    }
    rounds = r.rounds;
  }
  if (!Array.isArray(r.stages) || r.stages.length === 0) {
    throw new Error(`${where}: нужен хотя бы один этап`);
  }
  if (r.stages.length > MAX_WORKOUT_STAGES_PER_BLOCK) {
    throw new Error(`${where}: слишком много этапов (максимум ${MAX_WORKOUT_STAGES_PER_BLOCK})`);
  }
  const stages = r.stages.map((stage, stageIndex) => normalizeStage(stage, index, stageIndex));
  return {
    ...(presetId ? { presetId } : {}),
    name,
    stages,
    rounds,
  };
}

function normalizeBlocks(raw: unknown): TimerWorkoutBlock[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('В тренировке должен быть хотя бы один блок');
  }
  if (raw.length > MAX_WORKOUT_BLOCKS) {
    throw new Error(`Слишком много блоков: максимум ${MAX_WORKOUT_BLOCKS}`);
  }
  return raw.map((block, index) => normalizeBlock(block, index));
}

/**
 * Собрать тренировку из сохранённых пресетов в заданном порядке.
 * Этапы каждого пресета разворачиваются через `buildTimerStages`.
 */
export function buildWorkoutFromPresets(presetIds: string[], name?: string): TimerWorkout {
  if (!Array.isArray(presetIds) || presetIds.length === 0) {
    throw new Error('Выберите хотя бы один пресет для тренировки');
  }
  if (presetIds.length > MAX_WORKOUT_BLOCKS) {
    throw new Error(`Слишком много блоков: максимум ${MAX_WORKOUT_BLOCKS}`);
  }
  const presets = listTimerPresets();
  const byId = new Map(presets.map((preset) => [preset.id, preset] as const));
  const blocks: TimerWorkoutBlock[] = presetIds.map((rawId, index) => {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    const preset = id ? byId.get(id) : undefined;
    if (!preset) throw new Error(`Блок №${index + 1}: пресет «${id || '—'}» не найден`);
    const built = buildTimerStages(preset);
    if (built.length === 0) throw new Error(`Блок №${index + 1}: у пресета «${preset.name}» нет этапов`);
    const stages: TimerStage[] = built.map((stage) => ({
      label: stage.label,
      durationSec: stage.durationSec,
      ...(stage.color ? { color: stage.color } : {}),
      kind: stage.kind,
    }));
    return {
      presetId: preset.id,
      name: preset.name,
      stages,
      rounds: preset.rounds ?? 1,
    };
  });
  const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : 'Тренировка из таймеров';
  const now = new Date().toISOString();
  return {
    id: makeWorkoutId(),
    name: cleanName,
    blocks,
    createdAt: now,
    updatedAt: now,
  };
}

/** Суммарная длительность тренировки (все этапы всех блоков), секунды. */
export function timerWorkoutTotalSec(workout: Pick<TimerWorkout, 'blocks'> | null | undefined): number {
  if (!workout || !Array.isArray(workout.blocks)) return 0;
  let total = 0;
  for (const block of workout.blocks) {
    if (!block || !Array.isArray(block.stages)) continue;
    for (const stage of block.stages) {
      if (!stage || typeof stage.durationSec !== 'number' || !Number.isFinite(stage.durationSec)) continue;
      if (stage.durationSec > 0) total += stage.durationSec;
    }
  }
  return total;
}

/**
 * Позиция в тренировке по прошедшему времени (чистая функция).
 * Границы этапов полуоткрытые [start, end): ровно на границе — уже следующий
 * этап. В пределах [0, total) возвращает текущий этап и остаток; на/после
 * конца — последний этап с remainingSec = 0. Для пустой тренировки — пустой этап.
 */
export function timerWorkoutBlockAt(
  workout: Pick<TimerWorkout, 'blocks'> | null | undefined,
  elapsedSec: number,
): TimerWorkoutPosition {
  const blocks = workout && Array.isArray(workout.blocks) ? workout.blocks : [];
  const safeElapsed = typeof elapsedSec === 'number' && Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  let cursor = 0;
  let last: { blockIndex: number; stageIndex: number; stage: TimerStage } | null = null;
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex];
    if (!block || !Array.isArray(block.stages)) continue;
    for (let stageIndex = 0; stageIndex < block.stages.length; stageIndex += 1) {
      const stage = block.stages[stageIndex];
      if (!stage) continue;
      const duration =
        typeof stage.durationSec === 'number' && Number.isFinite(stage.durationSec)
          ? Math.max(0, stage.durationSec)
          : 0;
      last = { blockIndex, stageIndex, stage };
      if (duration <= 0) continue;
      const end = cursor + duration;
      if (safeElapsed < end) {
        return {
          blockIndex,
          stageIndex,
          remainingSec: end - safeElapsed,
          stage,
        };
      }
      cursor = end;
    }
  }
  if (last) return { ...last, remainingSec: 0 };
  return { blockIndex: 0, stageIndex: 0, remainingSec: 0, stage: EMPTY_STAGE };
}

function writeWorkouts(list: TimerWorkout[]): void {
  try {
    if (typeof localStorage === 'undefined') throw new Error('no-storage');
    localStorage.setItem(TIMER_WORKOUT_KEY, JSON.stringify(list));
  } catch {
    throw new Error('Не удалось сохранить тренировку: локальное хранилище недоступно');
  }
}

function parseStoredWorkout(raw: unknown): TimerWorkout | null {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim() : '';
    if (!id) return null;
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!name) return null;
    const blocks = normalizeBlocks(r.blocks);
    const now = new Date().toISOString();
    return {
      id,
      name: name.slice(0, 80),
      blocks,
      createdAt: typeof r.createdAt === 'string' && r.createdAt.trim() ? r.createdAt : now,
      updatedAt: typeof r.updatedAt === 'string' && r.updatedAt.trim() ? r.updatedAt : now,
    };
  } catch {
    return null;
  }
}

/** Все сохранённые тренировки из таймеров (битые записи пропускаются). */
export function listTimerWorkouts(): TimerWorkout[] {
  let rawText: string | null = null;
  try {
    if (typeof localStorage === 'undefined') return [];
    rawText = localStorage.getItem(TIMER_WORKOUT_KEY);
  } catch {
    return [];
  }
  if (!rawText) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return [];
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { workouts?: unknown }).workouts)
      ? ((parsed as { workouts: unknown[] }).workouts as unknown[])
      : null;
  if (!arr) return [];
  const out: TimerWorkout[] = [];
  for (let i = 0; i < arr.length && out.length < MAX_TIMER_WORKOUTS; i += 1) {
    const workout = parseStoredWorkout(arr[i]);
    if (workout) out.push(workout);
  }
  return out;
}

/**
 * Сохранить тренировку (upsert по id). Бросает Error при невалидных данных,
 * превышении лимита или сбое записи в localStorage.
 */
export function saveTimerWorkout(input: TimerWorkoutInput): TimerWorkout {
  if (!input || typeof input !== 'object') throw new Error('Некорректные данные тренировки');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new Error('Укажите название тренировки');
  const blocks = normalizeBlocks(input.blocks);
  const list = listTimerWorkouts();
  const requestedId = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : '';
  const existingIndex = requestedId ? list.findIndex((w) => w.id === requestedId) : -1;
  if (existingIndex < 0 && list.length >= MAX_TIMER_WORKOUTS) {
    throw new Error(`Достигнут лимит: максимум ${MAX_TIMER_WORKOUTS} тренировок из таймеров`);
  }
  const now = new Date().toISOString();
  const workout: TimerWorkout = {
    id: existingIndex >= 0 ? list[existingIndex].id : requestedId || makeWorkoutId(),
    name: name.slice(0, 80),
    blocks,
    createdAt:
      existingIndex >= 0
        ? list[existingIndex].createdAt
        : typeof input.createdAt === 'string' && input.createdAt.trim()
          ? input.createdAt
          : now,
    updatedAt: now,
  };
  if (existingIndex >= 0) list[existingIndex] = workout;
  else list.push(workout);
  writeWorkouts(list);
  return workout;
}

/** Удалить тренировку по id. Возвращает оставшийся список. */
export function deleteTimerWorkout(id: string): TimerWorkout[] {
  const list = listTimerWorkouts().filter((workout) => workout.id !== id);
  writeWorkouts(list);
  return list;
}
