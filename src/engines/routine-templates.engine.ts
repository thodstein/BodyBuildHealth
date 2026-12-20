/**
 * routine-templates.engine.ts — библиотека шаблонов/рутин «Мои рутины» (D5).
 *
 * Отдельное локальное хранилище `he_routine_templates_v1`, независимое от:
 *  - `he_diary_template` — одноразовый payload для формы записи (его пишет
 *    `routineTemplateToDiaryPayload` только в момент нажатия «Начать»);
 *  - `he_pl_runtime` — план остаётся приоритетным, рутины это «свои» тренировки
 *    для зала и расписание по дням недели.
 *
 * Честность данных:
 *  - вес/повторы сохраняются только реальные: подход без валидных повторов
 *    (или с нечисловым/отрицательным весом) отбрасывается, ничего не выдумываем;
 *  - RIR — только измеренный: `rirMissing` из дневника → `null`; `rir: 0` без
 *    подтверждения RPE → `null` (см. `measuredSetRir`); явный сохранённый
 *    `rir: 0` рутины (уже прошедший проверку) остаётся `0`;
 *  - даты-события `createdAt`/`updatedAt` — UTC ISO (канон `local-date.ts`),
 *    день недели считается по локальной календарной дате (0 = Пн … 6 = Вс);
 *  - id без `Math.random()`: явный `opts.id` для тестов, иначе `crypto.randomUUID`
 *    при наличии, иначе монотонный счётчик процесса + время.
 */
import type { WorkoutLog } from '../core/types';
import { isIsoDate, parseLocalIsoDate } from '../core/local-date';
import { measuredSetRir } from '../core/rir-honesty';

export const ROUTINE_TEMPLATES_KEY = 'he_routine_templates_v1';
export const ROUTINE_TEMPLATES_LIMIT = 50;
export const ROUTINE_NAME_MAX = 60;
export const ROUTINE_DEFAULT_NAME = 'Моя рутина';
/** Подписи дней недели: индекс 0 = Пн … 6 = Вс (локальный канон). */
export const ROUTINE_WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export interface RoutineTemplateSet {
  /** Вес, кг (округление до 0.1); поля нет — вес не задан (свой вес / неизвестно). */
  weight?: number;
  /** Повторы (целое 1..1000); подход без валидных повторов отбрасывается. */
  reps?: number;
  /** Измеренный RIR (0..10) или `null` — не вводили (не выдумываем 2/0). */
  rir?: number | null;
}

export interface RoutineTemplateExercise {
  name: string;
  sets: RoutineTemplateSet[];
  note?: string;
  supersetGroup?: number;
  /** id упражнения из истории/каталога, если известен — для совместимости с формой записи. */
  exerciseId?: string;
}

export interface RoutineTemplate {
  id: string;
  name: string;
  exercises: RoutineTemplateExercise[];
  createdAt: string;
  updatedAt: string;
  /** Дни недели: 0 = Пн … 6 = Вс. Пустой массив — без расписания. */
  weekdays: number[];
  sourceWorkoutId?: string;
}

export interface RoutineTemplateInitOpts {
  name?: string;
  /** ISO-метка события (UTC) для createdAt/updatedAt — для тестов. */
  now?: string;
  id?: string;
  weekdays?: number[];
}

export interface RoutineTemplateMetaPatch {
  name?: string;
  weekdays?: number[];
}

export interface RoutineStorageResult {
  ok: boolean;
  /** При успехе — сохранённый список; при ошибке — то, что осталось в хранилище. */
  templates: RoutineTemplate[];
  error?: string;
}

/** Подход в формате формы дневника (`SetRecord` в DiaryRecordingForm). */
export interface RoutineDiaryPayloadSet {
  weight: number;
  reps: number;
  rir: number | null;
  rpe: number;
  completed: boolean;
}

/** Упражнение в формате формы дневника (`ExerciseRecord` в DiaryRecordingForm). */
export interface RoutineDiaryPayloadExercise {
  exerciseId: string;
  exerciseName: string;
  sets: RoutineDiaryPayloadSet[];
  isSuperset?: boolean;
  supersetGroup?: number;
  notes?: string;
}

/** Payload для `he_diary_template` + события `diary-template-loaded`. */
export interface RoutineDiaryPayload {
  templateId: string;
  templateName: string;
  split: string;
  notes: string;
  exercises: RoutineDiaryPayloadExercise[];
}

let routineIdSeq = 0;

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim().replace(',', '.');
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Имя рутины: схлопнуть пробелы, обрезать до 60 символов, пустое → «Моя рутина». */
export function normalizeRoutineName(name: unknown): string {
  const raw = typeof name === 'string' ? name : name == null ? '' : String(name);
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return ROUTINE_DEFAULT_NAME;
  const chars = Array.from(collapsed);
  if (chars.length <= ROUTINE_NAME_MAX) return collapsed;
  const cut = chars.slice(0, ROUTINE_NAME_MAX).join('').trim();
  return cut || ROUTINE_DEFAULT_NAME;
}

/** Дни недели: только целые 0..6, без дублей, по возрастанию; мусор → []. */
export function normalizeWeekdays(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const set = new Set<number>();
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item)) continue;
    if (item < 0 || item > 6) continue;
    set.add(item);
  }
  return [...set].sort((a, b) => a - b);
}

/** Подход рутины: валидные вес/повторы, RIR без выдумывания; пустой/битый → null. */
export function normalizeRoutineSet(raw: unknown): RoutineTemplateSet | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;

  const repsRaw = src.reps;
  if (repsRaw === undefined || repsRaw === null || repsRaw === '') return null;
  const repsNum = toFiniteNumber(repsRaw);
  if (repsNum == null || repsNum < 1 || repsNum > 1000) return null;
  const reps = Math.round(repsNum);

  let weight: number | undefined;
  const weightRaw = src.weight;
  if (weightRaw !== undefined && weightRaw !== null && weightRaw !== '') {
    const weightNum = toFiniteNumber(weightRaw);
    if (weightNum == null || weightNum < 0 || weightNum > 1000) return null;
    weight = Math.round(weightNum * 10) / 10;
  }

  let rir: number | null = null;
  if (src.rirMissing !== true && src.rir !== undefined && src.rir !== null && src.rir !== '') {
    const rirNum = toFiniteNumber(src.rir);
    if (rirNum != null && rirNum >= 0 && rirNum <= 10) rir = rirNum;
  }

  const out: RoutineTemplateSet = { reps, rir };
  if (weight !== undefined) out.weight = weight;
  return out;
}

/** Упражнение рутины: нужно непустое имя; подходы нормализуются (пустые отбрасываются). */
export function normalizeRoutineExercise(raw: unknown): RoutineTemplateExercise | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const nameSource =
    typeof src.name === 'string' && src.name.trim()
      ? src.name
      : typeof src.exerciseName === 'string'
        ? src.exerciseName
        : '';
  const name = nameSource.replace(/\s+/g, ' ').trim();
  if (!name) return null;

  const sets = Array.isArray(src.sets)
    ? src.sets
        .map((s) => normalizeRoutineSet(s))
        .filter((s): s is RoutineTemplateSet => !!s)
        .slice(0, 30)
    : [];

  const out: RoutineTemplateExercise = {
    name: Array.from(name).slice(0, 120).join(''),
    sets,
  };
  if (typeof src.note === 'string' && src.note.trim()) out.note = src.note.trim().slice(0, 240);
  if (typeof src.supersetGroup === 'number' && Number.isInteger(src.supersetGroup) && src.supersetGroup >= 1) {
    out.supersetGroup = src.supersetGroup;
  }
  const exId = typeof src.exerciseId === 'string' ? src.exerciseId.trim().slice(0, 120) : '';
  if (exId) out.exerciseId = exId;
  return out;
}

/** Нормализация записи шаблона из хранилища/входа; без id/объекта → null. */
export function normalizeRoutineTemplate(raw: unknown): RoutineTemplate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const id = typeof src.id === 'string' ? src.id.trim().slice(0, 120) : '';
  if (!id) return null;

  const asStamp = (v: unknown): string => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : '');
  const createdAt = asStamp(src.createdAt) || asStamp(src.updatedAt) || '1970-01-01T00:00:00.000Z';
  const updatedAt = asStamp(src.updatedAt) || createdAt;

  const exercises = Array.isArray(src.exercises)
    ? src.exercises
        .map((e) => normalizeRoutineExercise(e))
        .filter((e): e is RoutineTemplateExercise => !!e)
        .slice(0, 40)
    : [];

  const out: RoutineTemplate = {
    id,
    name: normalizeRoutineName(src.name),
    exercises,
    createdAt,
    updatedAt,
    weekdays: normalizeWeekdays(src.weekdays),
  };
  if (typeof src.sourceWorkoutId === 'string' && src.sourceWorkoutId.trim()) {
    out.sourceWorkoutId = src.sourceWorkoutId.trim().slice(0, 120);
  }
  return out;
}

function normalizeRoutineTemplateList(list: unknown): RoutineTemplate[] {
  if (!Array.isArray(list)) return [];
  const out: RoutineTemplate[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const tpl = normalizeRoutineTemplate(item);
    if (!tpl || seen.has(tpl.id)) continue;
    seen.add(tpl.id);
    out.push(tpl);
    if (out.length >= ROUTINE_TEMPLATES_LIMIT) break;
  }
  return out;
}

function storageAvailable(): boolean {
  return typeof localStorage !== 'undefined' && !!localStorage;
}

/** Текст ошибки сохранения: квота называется прямо, не молчим. */
export function routineStorageErrorMessage(error: unknown): string {
  const err = error as { name?: unknown; code?: unknown; message?: unknown } | null;
  const name = String(err?.name ?? '');
  const code = Number(err?.code);
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) {
    return 'Не удалось сохранить рутины: недостаточно места в локальном хранилище';
  }
  const detail = typeof err?.message === 'string' && err.message.trim() ? err.message.trim() : 'ошибка хранилища';
  return `Не удалось сохранить рутины: ${detail}`;
}

/**
 * Безопасное чтение `he_routine_templates_v1`.
 * Нет localStorage / битый JSON / не массив → []; каждая запись нормализуется,
 * дубли id отбрасываются, лимит — 50. Никогда не бросает.
 */
export function loadRoutineTemplates(): RoutineTemplate[] {
  if (!storageAvailable()) return [];
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ROUTINE_TEMPLATES_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return normalizeRoutineTemplateList(parsed);
}

/** Запись списка рутин; при квоте/ошибке возвращает `ok: false` и что осталось в хранилище. */
export function saveRoutineTemplates(list: RoutineTemplate[]): RoutineStorageResult {
  const normalized = normalizeRoutineTemplateList(list);
  if (!storageAvailable()) {
    return { ok: false, templates: [], error: 'Локальное хранилище недоступно' };
  }
  try {
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify(normalized));
    return { ok: true, templates: normalized };
  } catch (e) {
    return { ok: false, templates: loadRoutineTemplates(), error: routineStorageErrorMessage(e) };
  }
}

/**
 * Создать или обновить рутину по id. Новая рутина встаёт в начало списка,
 * существующая заменяется на месте. Лимит 50: сверх лимита — честная ошибка,
 * существующие шаблоны не теряются.
 */
export function upsertRoutineTemplate(tpl: RoutineTemplate): RoutineStorageResult {
  const current = loadRoutineTemplates();
  const normalized = normalizeRoutineTemplate(tpl);
  if (!normalized) {
    return { ok: false, templates: current, error: 'Некорректный шаблон рутины' };
  }
  const idx = current.findIndex((t) => t.id === normalized.id);
  if (idx >= 0) {
    const next = current.map((t, i) => (i === idx ? normalized : t));
    return saveRoutineTemplates(next);
  }
  if (current.length >= ROUTINE_TEMPLATES_LIMIT) {
    return { ok: false, templates: current, error: `Достигнут лимит: ${ROUTINE_TEMPLATES_LIMIT} рутин` };
  }
  return saveRoutineTemplates([normalized, ...current]);
}

/** Удалить рутину по id; возвращает актуальный список либо ошибку записи. */
export function deleteRoutineTemplate(id: string): RoutineStorageResult {
  const current = loadRoutineTemplates();
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key) return { ok: false, templates: current, error: 'Не указан идентификатор рутины' };
  const next = current.filter((t) => t.id !== key);
  if (next.length === current.length) return { ok: true, templates: current };
  return saveRoutineTemplates(next);
}

function resolveNow(now?: string): string {
  const s = typeof now === 'string' ? now.trim() : '';
  return s || new Date().toISOString();
}

function nextRoutineId(nowMs: number = Date.now()): string {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c && typeof c.randomUUID === 'function') {
      const uuid = c.randomUUID();
      if (typeof uuid === 'string' && uuid) return `rt_${uuid}`;
    }
  } catch {
    /* fallback ниже */
  }
  routineIdSeq = (routineIdSeq + 1) % 1_000_000;
  return `rt_${nowMs.toString(36)}_${routineIdSeq.toString(36)}`;
}

/** Пустая рутина (без упражнений) — дальше её можно переименовать и наполнить. */
export function createEmptyRoutineTemplate(opts: RoutineTemplateInitOpts = {}): RoutineTemplate {
  const now = resolveNow(opts?.now);
  const explicitId = typeof opts?.id === 'string' ? opts.id.trim().slice(0, 120) : '';
  return {
    id: explicitId || nextRoutineId(),
    name: normalizeRoutineName(opts?.name),
    exercises: [],
    createdAt: now,
    updatedAt: now,
    weekdays: normalizeWeekdays(opts?.weekdays),
  };
}

/**
 * Собрать рутину из записи тренировки: упражнения и реальные подходы
 * (вес/повторы/RIR; `rirMissing` и неподтверждённый `rir: 0` → null).
 * Битые/legacy тренировки не роняют: нет упражнений — пустой список.
 */
export function routineTemplateFromWorkout(workout: WorkoutLog, opts: RoutineTemplateInitOpts = {}): RoutineTemplate {
  const w = (workout && typeof workout === 'object' ? workout : {}) as Partial<WorkoutLog>;
  const now = resolveNow(opts?.now);
  const explicitId = typeof opts?.id === 'string' ? opts.id.trim().slice(0, 120) : '';
  const fallbackName = typeof w.split === 'string' && w.split.trim() ? w.split : ROUTINE_DEFAULT_NAME;
  const name = normalizeRoutineName(opts?.name !== undefined ? opts.name : fallbackName);

  const exercises: RoutineTemplateExercise[] = [];
  const rawExercises = Array.isArray(w.exercises) ? w.exercises : [];
  for (const rawEx of rawExercises) {
    if (!rawEx || typeof rawEx !== 'object') continue;
    const ex = rawEx as unknown as Record<string, unknown>;
    const rawName =
      (typeof ex.exerciseName === 'string' && ex.exerciseName.trim()) ||
      (typeof ex.exerciseId === 'string' && ex.exerciseId.trim()) ||
      (typeof ex.name === 'string' && ex.name.trim()) ||
      '';
    const exName = String(rawName).replace(/\s+/g, ' ').trim();
    if (!exName) continue;

    const rawSets = Array.isArray(ex.sets) ? ex.sets : [];
    const sets: RoutineTemplateSet[] = [];
    for (const rawSet of rawSets) {
      if (!rawSet || typeof rawSet !== 'object') continue;
      const setSrc = rawSet as Record<string, unknown>;
      // Мусорный RIR (99, -1, «abc») не превращаем в отказ: считаем неизмеренным.
      const rirNum = toFiniteNumber(setSrc.rir);
      const rirValid = rirNum != null && rirNum >= 0 && rirNum <= 10 ? rirNum : undefined;
      const measuredRir = measuredSetRir({
        rir: rirValid,
        rpe: setSrc.rpe,
        rirMissing: setSrc.rirMissing,
      });
      const normalized = normalizeRoutineSet({
        weight: setSrc.weight,
        reps: setSrc.reps,
        rir: measuredRir,
        rirMissing: measuredRir == null,
      });
      if (normalized) sets.push(normalized);
    }

    const normalizedEx = normalizeRoutineExercise({
      name: exName,
      sets: sets.slice(0, 30),
      note: ex.note,
      supersetGroup: ex.supersetGroup,
      exerciseId: ex.exerciseId,
    });
    if (normalizedEx) exercises.push(normalizedEx);
    if (exercises.length >= 40) break;
  }

  const out: RoutineTemplate = {
    id: explicitId || nextRoutineId(),
    name,
    exercises,
    createdAt: now,
    updatedAt: now,
    weekdays: normalizeWeekdays(opts?.weekdays),
  };
  if (typeof w.id === 'string' && w.id.trim()) out.sourceWorkoutId = w.id.trim().slice(0, 120);
  return out;
}

/** Обновить название и/или расписание; `updatedAt` сдвигается на `now`. */
export function updateRoutineTemplateMeta(
  tpl: RoutineTemplate,
  patch: RoutineTemplateMetaPatch,
  now?: string,
): RoutineTemplate {
  const base = normalizeRoutineTemplate(tpl);
  const safe: RoutineTemplate =
    base ??
    createEmptyRoutineTemplate({
      id: tpl && typeof tpl.id === 'string' ? tpl.id : undefined,
      name: tpl && typeof tpl.name === 'string' ? tpl.name : undefined,
      now,
    });
  return {
    ...safe,
    ...(patch && patch.name !== undefined ? { name: normalizeRoutineName(patch.name) } : {}),
    ...(patch && patch.weekdays !== undefined ? { weekdays: normalizeWeekdays(patch.weekdays) } : {}),
    updatedAt: resolveNow(now),
  };
}

/** Обновить состав рутины (упражнения/подходы) с нормализацией и сдвигом `updatedAt`. */
export function updateRoutineTemplateExercises(
  tpl: RoutineTemplate,
  exercises: RoutineTemplateExercise[],
  now?: string,
): RoutineTemplate {
  const base = normalizeRoutineTemplate(tpl);
  const safe: RoutineTemplate =
    base ??
    createEmptyRoutineTemplate({
      id: tpl && typeof tpl.id === 'string' ? tpl.id : undefined,
      name: tpl && typeof tpl.name === 'string' ? tpl.name : undefined,
      now,
    });
  const normalizedExercises = (Array.isArray(exercises) ? exercises : [])
    .map((e) => normalizeRoutineExercise(e))
    .filter((e): e is RoutineTemplateExercise => !!e)
    .slice(0, 40);
  return { ...safe, exercises: normalizedExercises, updatedAt: resolveNow(now) };
}

/**
 * Рутина на календарный день (локальный канон: 0 = Пн … 6 = Вс).
 * При нескольких подходящих — самая свежая по `updatedAt`, при равенстве
 * меньший `id` (детерминированно). Невалидная дата → null.
 */
export function routineForWeekday(templates: RoutineTemplate[], isoDate: string | Date): RoutineTemplate | null {
  const list = Array.isArray(templates) ? templates : [];
  let day: number | null = null;
  if (isoDate instanceof Date) {
    if (Number.isFinite(isoDate.getTime())) day = (isoDate.getDay() + 6) % 7;
  } else if (typeof isoDate === 'string') {
    const iso = isoDate.trim().slice(0, 10);
    if (isIsoDate(iso)) {
      const d = parseLocalIsoDate(iso);
      if (d) day = (d.getDay() + 6) % 7;
    }
  }
  if (day == null) return null;

  const matches: Array<{ tpl: RoutineTemplate; updatedAt: string; id: string }> = [];
  for (const tpl of list) {
    if (!tpl || typeof tpl !== 'object') continue;
    if (!normalizeWeekdays(tpl.weekdays).includes(day)) continue;
    matches.push({
      tpl,
      updatedAt: typeof tpl.updatedAt === 'string' ? tpl.updatedAt : '',
      id: String(tpl.id ?? ''),
    });
  }
  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return 0;
  });
  return matches[0].tpl;
}

/**
 * Payload для существующего механизма предзаполнения формы записи:
 * `he_diary_template` (JSON) + событие `diary-template-loaded`.
 * Поля совпадают с `ExerciseRecord`/`SetRecord` в `DiaryRecordingForm`:
 * `exerciseId`, `exerciseName`, `sets[{ weight, reps, rir, rpe, completed }]`, `notes`.
 * `rir` остаётся честным (`null`, если не вводили); `rpe` — производное
 * (`10 − RIR`, при неизвестном RIR плейсхолдер формы 7).
 */
export function routineTemplateToDiaryPayload(tpl: RoutineTemplate): RoutineDiaryPayload {
  const source = tpl && typeof tpl === 'object' ? tpl : ({} as RoutineTemplate);
  const name = normalizeRoutineName(source.name);
  const rawExercises = Array.isArray(source.exercises) ? source.exercises : [];
  const exercises: RoutineDiaryPayloadExercise[] = [];

  for (const rawEx of rawExercises) {
    const ex = normalizeRoutineExercise(rawEx);
    if (!ex) continue;
    const sets: RoutineDiaryPayloadSet[] = ex.sets.map((s) => {
      const rir = s.rir === undefined ? null : s.rir;
      return {
        weight: s.weight != null && Number.isFinite(s.weight) ? s.weight : 0,
        reps: s.reps != null && Number.isFinite(s.reps) ? s.reps : 0,
        rir,
        rpe: rir == null ? 7 : Math.min(10, Math.max(1, 10 - rir)),
        completed: false,
      };
    });
    const out: RoutineDiaryPayloadExercise = {
      // catalog-id из истории (если был) сохраняет связь с каталогом; иначе имя,
      // чтобы форма при сохранении не потеряла название упражнения.
      exerciseId: ex.exerciseId || ex.name,
      exerciseName: ex.name,
      sets,
    };
    if (ex.supersetGroup !== undefined) {
      out.isSuperset = true;
      out.supersetGroup = ex.supersetGroup;
    }
    if (ex.note) out.notes = ex.note;
    exercises.push(out);
  }

  return {
    templateId: typeof source.id === 'string' ? source.id : '',
    templateName: name,
    split: name,
    notes: '',
    exercises,
  };
}
