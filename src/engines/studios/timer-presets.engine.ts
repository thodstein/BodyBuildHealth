/**
 * timer-presets.engine.ts — пользовательские пресеты тренировочных таймеров.
 *
 * Волна 29 / D-08: в отличие от `cardio-interval-presets.engine.ts` (именные
 * HIIT-протоколы науки), здесь — личные пресеты пользователя для таймеров
 * тренировки (`TimersTab`): работа/отдых/раунды, этапы с подписями и цветом,
 * флаги звука и вибрации.
 *
 * Хранение — localStorage `he_timer_presets_v1` (синхронно, с честными
 * ошибками записи; IndexedDB-обёртка `src/core/db.ts` держит тяжёлые дневники,
 * пресеты таймера там не нужны). Все функции устойчивы к битому JSON:
 * `listTimerPresets()` молча пропускает повреждённые записи, а
 * `saveTimerPreset` / `importTimerPresetsJson` бросают `Error` с русским
 * сообщением — UI показывает его как есть, без ложного «сохранено».
 *
 * Инварианты:
 *  - имя непустое (обрезается trim, ≤ 80 символов);
 *  - длительность этапа / работы / отдыха — целое число 1..3600 с;
 *  - раунды — целое число 1..100 (по умолчанию 1);
 *  - не больше MAX_TIMER_PRESETS пресетов и MAX_TIMER_STAGES этапов;
 *  - `buildTimerStages` разворачивает work/rest по раундам (без «хвостового»
 *    отдыха после последнего раунда).
 */

export const TIMER_PRESETS_KEY = 'he_timer_presets_v1';
export const TIMER_PRESETS_FORMAT = 'he_timer_presets';
export const TIMER_PRESETS_VERSION = 1;
export const MAX_TIMER_PRESETS = 20;
export const MAX_TIMER_STAGES = 20;
export const MIN_DURATION_SEC = 1;
export const MAX_DURATION_SEC = 3600;
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 100;

export type TimerStageKind = 'work' | 'rest' | 'prepare' | 'cooldown' | 'custom';
export type TimerStageColor = 'accent' | 'info' | 'warn' | 'danger' | 'dim';

export const TIMER_STAGE_KINDS: readonly TimerStageKind[] = ['work', 'rest', 'prepare', 'cooldown', 'custom'];
export const TIMER_STAGE_COLORS: readonly TimerStageColor[] = ['accent', 'info', 'warn', 'danger', 'dim'];

export interface TimerStage {
  label?: string;
  durationSec: number;
  color?: TimerStageColor;
  kind?: TimerStageKind;
}

export interface TimerPreset {
  id: string;
  name: string;
  stages: TimerStage[];
  workSec: number;
  restSec: number;
  rounds?: number;
  sound?: boolean;
  vibrate?: boolean;
  updatedAt: string;
}

export interface TimerPresetInput {
  id?: string;
  name: string;
  stages?: TimerStage[];
  workSec: number;
  restSec: number;
  rounds?: number;
  sound?: boolean;
  vibrate?: boolean;
}

export interface TimerBuiltStage {
  kind: 'work' | 'rest';
  label: string;
  durationSec: number;
  color?: TimerStageColor;
  round: number;
  index: number;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function makePresetId(): string {
  return `tp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function validateStage(raw: unknown, index: number): TimerStage {
  const where = `Этап №${index + 1}`;
  if (!raw || typeof raw !== 'object') throw new Error(`${where}: ожидается объект этапа`);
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
  let color: TimerStageColor | undefined;
  if (r.color !== undefined && r.color !== null) {
    if (typeof r.color !== 'string' || !(TIMER_STAGE_COLORS as readonly string[]).includes(r.color)) {
      throw new Error(`${where}: цвет должен быть одним из ${TIMER_STAGE_COLORS.join(', ')}`);
    }
    color = r.color as TimerStageColor;
  }
  let kind: TimerStageKind | undefined;
  if (r.kind !== undefined && r.kind !== null) {
    if (typeof r.kind !== 'string' || !(TIMER_STAGE_KINDS as readonly string[]).includes(r.kind)) {
      throw new Error(`${where}: тип этапа должен быть одним из ${TIMER_STAGE_KINDS.join(', ')}`);
    }
    kind = r.kind as TimerStageKind;
  }
  return {
    ...(label ? { label } : {}),
    durationSec: r.durationSec,
    ...(color ? { color } : {}),
    ...(kind ? { kind } : {}),
  };
}

function validateStages(raw: unknown): TimerStage[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error('Этапы пресета должны быть массивом');
  if (raw.length > MAX_TIMER_STAGES) {
    throw new Error(`Слишком много этапов: максимум ${MAX_TIMER_STAGES}`);
  }
  return raw.map((stage, index) => validateStage(stage, index));
}

function validatePreset(raw: unknown, where: string): TimerPreset {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: ожидается объект пресета`);
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim()) throw new Error(`${where}: отсутствует id`);
  if (typeof r.name !== 'string' || !r.name.trim()) throw new Error(`${where}: пустое название пресета`);
  if (!isIntInRange(r.workSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`${where}: работа — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  if (!isIntInRange(r.restSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`${where}: отдых — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  let rounds: number | undefined;
  if (r.rounds !== undefined && r.rounds !== null) {
    if (!isIntInRange(r.rounds, MIN_ROUNDS, MAX_ROUNDS)) {
      throw new Error(`${where}: раунды — целое число от ${MIN_ROUNDS} до ${MAX_ROUNDS}`);
    }
    rounds = r.rounds;
  }
  let stages: TimerStage[];
  try {
    stages = validateStages(r.stages);
  } catch (error) {
    throw new Error(`${where}: ${error instanceof Error ? error.message : 'некорректные этапы пресета'}`);
  }
  const sound = typeof r.sound === 'boolean' ? r.sound : undefined;
  const vibrate = typeof r.vibrate === 'boolean' ? r.vibrate : undefined;
  const updatedAt = typeof r.updatedAt === 'string' && r.updatedAt.trim() ? r.updatedAt : new Date().toISOString();
  return {
    id: r.id.trim(),
    name: r.name.trim().slice(0, 80),
    stages,
    workSec: r.workSec,
    restSec: r.restSec,
    ...(rounds !== undefined ? { rounds } : {}),
    ...(sound !== undefined ? { sound } : {}),
    ...(vibrate !== undefined ? { vibrate } : {}),
    updatedAt,
  };
}

function writePresets(list: TimerPreset[]): void {
  try {
    localStorage.setItem(TIMER_PRESETS_KEY, JSON.stringify(list));
  } catch {
    throw new Error('Не удалось сохранить пресеты: локальное хранилище недоступно');
  }
}

/** Все сохранённые пресеты (битые записи пропускаются, порядок — как сохранены). */
export function listTimerPresets(): TimerPreset[] {
  let rawText: string | null = null;
  try {
    rawText = localStorage.getItem(TIMER_PRESETS_KEY);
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
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { presets?: unknown }).presets)
      ? ((parsed as { presets: unknown[] }).presets as unknown[])
      : null;
  if (!arr) return [];
  const out: TimerPreset[] = [];
  for (let i = 0; i < arr.length && out.length < MAX_TIMER_PRESETS; i += 1) {
    try {
      out.push(validatePreset(arr[i], `Пресет №${i + 1}`));
    } catch {
      /* повреждённая запись не должна ронять список */
    }
  }
  return out;
}

/** Сохранить пресет (upsert по id). Бросает Error при невалидных данных/лимите/сбое записи. */
export function saveTimerPreset(input: TimerPresetInput): TimerPreset {
  if (!input || typeof input !== 'object') throw new Error('Некорректные данные пресета');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new Error('Укажите название пресета');
  if (!isIntInRange(input.workSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`Работа: длительность — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  if (!isIntInRange(input.restSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`Отдых: длительность — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  if (input.rounds !== undefined && !isIntInRange(input.rounds, MIN_ROUNDS, MAX_ROUNDS)) {
    throw new Error(`Раунды: целое число от ${MIN_ROUNDS} до ${MAX_ROUNDS}`);
  }
  const stages = validateStages(input.stages);
  const list = listTimerPresets();
  const requestedId = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : '';
  const existingIndex = requestedId ? list.findIndex((p) => p.id === requestedId) : -1;
  if (existingIndex < 0 && list.length >= MAX_TIMER_PRESETS) {
    throw new Error(`Достигнут лимит: максимум ${MAX_TIMER_PRESETS} пресетов таймера`);
  }
  const preset: TimerPreset = {
    id: existingIndex >= 0 ? list[existingIndex].id : requestedId || makePresetId(),
    name: name.slice(0, 80),
    stages,
    workSec: input.workSec,
    restSec: input.restSec,
    ...(input.rounds !== undefined ? { rounds: input.rounds } : {}),
    ...(typeof input.sound === 'boolean' ? { sound: input.sound } : {}),
    ...(typeof input.vibrate === 'boolean' ? { vibrate: input.vibrate } : {}),
    updatedAt: new Date().toISOString(),
  };
  if (existingIndex >= 0) list[existingIndex] = preset;
  else list.push(preset);
  writePresets(list);
  return preset;
}

/** Удалить пресет по id. Возвращает оставшийся список. */
export function deleteTimerPreset(id: string): TimerPreset[] {
  const list = listTimerPresets().filter((p) => p.id !== id);
  writePresets(list);
  return list;
}

/** Экспорт всех пресетов в JSON-конверт (формат he_timer_presets v1). */
export function exportTimerPresetsJson(): string {
  return JSON.stringify(
    {
      format: TIMER_PRESETS_FORMAT,
      version: TIMER_PRESETS_VERSION,
      exportedAt: new Date().toISOString(),
      presets: listTimerPresets(),
    },
    null,
    2,
  );
}

/**
 * Импорт пресетов из JSON-конверта. Объединяет по id (upsert), проверяет
 * формат/длительности/лимит; при любой ошибке ничего не записывает и бросает
 * Error с русским сообщением.
 */
export function importTimerPresetsJson(text: string): TimerPreset[] {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Файл пресетов пуст');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Некорректный JSON: не удалось разобрать файл пресетов');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Чужой формат: ожидается экспорт пресетов таймера (he_timer_presets v1)');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== TIMER_PRESETS_FORMAT || obj.version !== TIMER_PRESETS_VERSION || !Array.isArray(obj.presets)) {
    throw new Error('Чужой формат: ожидается экспорт пресетов таймера (he_timer_presets v1)');
  }
  const incomingRaw = obj.presets as unknown[];
  if (incomingRaw.length === 0) throw new Error('В файле нет пресетов');
  if (incomingRaw.length > MAX_TIMER_PRESETS) {
    throw new Error(`Превышен лимит: в файле больше ${MAX_TIMER_PRESETS} пресетов`);
  }
  const incoming = incomingRaw.map((raw, index) => validatePreset(raw, `Пресет №${index + 1}`));
  const merged = listTimerPresets();
  for (const preset of incoming) {
    const idx = merged.findIndex((p) => p.id === preset.id);
    if (idx >= 0) merged[idx] = preset;
    else merged.push(preset);
  }
  if (merged.length > MAX_TIMER_PRESETS) {
    throw new Error(`Превышен лимит: максимум ${MAX_TIMER_PRESETS} пресетов таймера (после импорта ${merged.length})`);
  }
  writePresets(merged);
  return merged;
}

/**
 * Развернуть пресет в последовательность этапов work/rest по раундам:
 * work, rest, work, … , work (после последнего раунда отдых не ставится).
 * Подписи/цвета работы и отдыха берутся из пресета (`stages` с kind work/rest).
 */
export function buildTimerStages(
  preset: Pick<TimerPreset, 'workSec' | 'restSec' | 'rounds' | 'stages'>,
): TimerBuiltStage[] {
  if (!isIntInRange(preset.workSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`Работа: длительность — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  if (!isIntInRange(preset.restSec, MIN_DURATION_SEC, MAX_DURATION_SEC)) {
    throw new Error(`Отдых: длительность — целое число от ${MIN_DURATION_SEC} до ${MAX_DURATION_SEC} с`);
  }
  const rounds = preset.rounds === undefined ? 1 : preset.rounds;
  if (!isIntInRange(rounds, MIN_ROUNDS, MAX_ROUNDS)) {
    throw new Error(`Раунды: целое число от ${MIN_ROUNDS} до ${MAX_ROUNDS}`);
  }
  const stages = Array.isArray(preset.stages) ? preset.stages : [];
  const workMeta = stages.find((s) => s && s.kind === 'work');
  const restMeta = stages.find((s) => s && s.kind === 'rest');
  const out: TimerBuiltStage[] = [];
  for (let round = 1; round <= rounds; round += 1) {
    out.push({
      kind: 'work',
      label: workMeta?.label || 'Работа',
      durationSec: preset.workSec,
      ...(workMeta?.color ? { color: workMeta.color } : {}),
      round,
      index: out.length,
    });
    if (round < rounds) {
      out.push({
        kind: 'rest',
        label: restMeta?.label || 'Отдых',
        durationSec: preset.restSec,
        ...(restMeta?.color ? { color: restMeta.color } : {}),
        round,
        index: out.length,
      });
    }
  }
  return out;
}

/** Суммарная длительность пресета по развёрнутым этапам, секунды. */
export function timerPresetTotalSec(preset: Pick<TimerPreset, 'workSec' | 'restSec' | 'rounds' | 'stages'>): number {
  return buildTimerStages(preset).reduce((sum, stage) => sum + stage.durationSec, 0);
}
