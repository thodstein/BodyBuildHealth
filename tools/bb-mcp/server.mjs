#!/usr/bin/env node
/**
 * server.mjs — bb-mcp: локальный read-only MCP-сервер данных BodyBuildHealth.
 *
 * Транспорт: stdio, JSON-RPC 2.0, newline-delimited JSON (stdout — только
 * протокол, логи/ошибки — в stderr). Только чтение, только офлайн, без сети и
 * без внешних зависимостей (чистый Node ESM).
 *
 * Источники данных:
 *  • JSON-бэкап дневника `he.diary.backup` v2 (`--backup <path>` / BBH_BACKUP);
 *  • каталог упражнений v2 (`--catalog <path>` / BBH_CATALOG, по умолчанию
 *    src/data/exercise-catalog-v2.json рядом с репозиторием).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SERVER_NAME = 'bbh-mcp';
const SERVER_VERSION = '1.0.0';
const SUPPORTED_PROTOCOL_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18'];
const DEFAULT_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[SUPPORTED_PROTOCOL_VERSIONS.length - 1];
const BACKUP_SCHEMA = 'he.diary.backup';
const BACKUP_VERSION = 2;
const NO_BACKUP_MESSAGE = 'бэкап не передан (--backup <файл>)';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const DEFAULT_CATALOG_PATH = path.join(REPO_ROOT, 'src', 'data', 'exercise-catalog-v2.json');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ═══════════════════════════════════════════════════════════════════════════
// Русские подписи мышц/оборудования (как в src/engines/studios/exercise-catalog-v2.engine.ts)
// ═══════════════════════════════════════════════════════════════════════════

const MUSCLE_RU = {
  abdominals: 'Пресс',
  abductors: 'Отводящие мышцы бедра',
  adductors: 'Приводящие мышцы бедра',
  biceps: 'Бицепс',
  calves: 'Икры',
  chest: 'Грудь',
  forearms: 'Предплечья',
  glutes: 'Ягодицы',
  hamstrings: 'Бицепс бедра',
  lats: 'Широчайшие',
  'lower back': 'Поясница',
  'middle back': 'Середина спины',
  neck: 'Шея',
  quadriceps: 'Квадрицепс',
  shoulders: 'Плечи',
  traps: 'Трапеции',
  triceps: 'Трицепс',
  cardio: 'Кардио',
  'full body': 'Всё тело',
  'upper back': 'Верх спины',
};

const EQUIPMENT_RU = {
  'body only': 'Своё тело',
  machine: 'Тренажёр',
  other: 'Другое',
  cable: 'Блок',
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  'e-z curl bar': 'EZ-гриф',
  kettlebells: 'Гири',
  'medicine ball': 'Медбол',
  'exercise ball': 'Фитбол',
  'foam roll': 'Массажный ролл',
  bands: 'Резинки',
};

const RU_MUSCLE_ALIASES = {
  спина: ['lats', 'lower back', 'middle back', 'upper back', 'traps'],
  спины: ['lats', 'lower back', 'middle back', 'upper back', 'traps'],
  ноги: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'],
  ног: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'],
  руки: ['biceps', 'triceps', 'forearms'],
  рук: ['biceps', 'triceps', 'forearms'],
  плечо: ['shoulders'],
  плечи: ['shoulders'],
  дельты: ['shoulders'],
  грудь: ['chest'],
  груди: ['chest'],
  пресс: ['abdominals'],
  живот: ['abdominals'],
  ягодицы: ['glutes'],
  бицепс: ['biceps'],
  трицепс: ['triceps'],
  квадрицепс: ['quadriceps'],
  икры: ['calves'],
  поясница: ['lower back'],
  трапеции: ['traps'],
  предплечья: ['forearms'],
  шея: ['neck'],
};

const RU_EQUIPMENT_ALIASES = {
  гантель: ['dumbbell'],
  гантели: ['dumbbell'],
  гантелей: ['dumbbell'],
  гиря: ['kettlebells'],
  гири: ['kettlebells'],
  резинка: ['bands'],
  резинки: ['bands'],
  эспандер: ['bands'],
  блок: ['cable'],
  кроссовер: ['cable'],
  трос: ['cable'],
  тренажер: ['machine'],
  тренажеры: ['machine'],
  штанга: ['barbell', 'e-z curl bar'],
  штанги: ['barbell', 'e-z curl bar'],
  гриф: ['barbell', 'e-z curl bar'],
  'свое тело': ['body only'],
  медбол: ['medicine ball'],
  фитбол: ['exercise ball'],
  валик: ['foam roll'],
};

// ═══════════════════════════════════════════════════════════════════════════
// Ошибки
// ═══════════════════════════════════════════════════════════════════════════

/** Неверные параметры запроса → JSON-RPC -32602. */
class InvalidParamsError extends Error {}

/** Ошибка выполнения инструмента (нет бэкапа/каталога, файл невалиден) → isError: true. */
class ToolError extends Error {}

// ═══════════════════════════════════════════════════════════════════════════
// Базовые хелперы
// ═══════════════════════════════════════════════════════════════════════════

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function errText(e) {
  return e instanceof Error ? e.message : String(e);
}

function nonEmptyString(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s : null;
}

function date10(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().slice(0, 10);
  return DATE_RE.test(s) ? s : null;
}

/** Число из JSON (number или числовая строка); отсутствие/NaN/Infinity → null. */
function numOrNull(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function stringArray(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    const s = nonEmptyString(item);
    if (s) out.push(s);
  }
  return out;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/** Нормализация строки: trim, lowercase, ё → е, схлопывание пробелов. */
function norm(value) {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function normOpt(value) {
  return typeof value === 'string' ? norm(value) : '';
}

function buildLabelIndex(labels) {
  const index = new Map();
  for (const [key, label] of Object.entries(labels)) {
    index.set(norm(key), key);
    index.set(norm(label), key);
  }
  return index;
}

function buildAliasIndex(aliases) {
  const index = new Map();
  for (const [alias, list] of Object.entries(aliases)) index.set(norm(alias), list);
  return index;
}

const MUSCLE_INDEX = buildLabelIndex(MUSCLE_RU);
const EQUIPMENT_INDEX = buildLabelIndex(EQUIPMENT_RU);
const MUSCLE_ALIAS_INDEX = buildAliasIndex(RU_MUSCLE_ALIASES);
const EQUIPMENT_ALIAS_INDEX = buildAliasIndex(RU_EQUIPMENT_ALIASES);

function muscleLabelRu(muscle) {
  const raw = typeof muscle === 'string' ? muscle.trim() : '';
  if (!raw) return '';
  const canonical = MUSCLE_INDEX.get(norm(raw));
  return canonical ? (MUSCLE_RU[canonical] ?? raw) : raw;
}

function equipmentLabelRu(equipment) {
  const raw = typeof equipment === 'string' ? equipment.trim() : '';
  if (!raw) return '';
  const canonical = EQUIPMENT_INDEX.get(norm(raw));
  return canonical ? (EQUIPMENT_RU[canonical] ?? raw) : raw;
}

// ═══════════════════════════════════════════════════════════════════════════
// Контекст: ленивая загрузка бэкапа и каталога
// ═══════════════════════════════════════════════════════════════════════════

function normalizePathOpt(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/**
 * Создать контекст сервера. Файлы читаются лениво при первом обращении
 * инструмента, поэтому сервер стартует даже без бэкапа.
 */
export function createContext(options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const backupPath =
    opts.backupPath !== undefined ? normalizePathOpt(opts.backupPath) : normalizePathOpt(process.env.BBH_BACKUP);
  const explicitCatalog =
    opts.catalogPath !== undefined ? normalizePathOpt(opts.catalogPath) : normalizePathOpt(process.env.BBH_CATALOG);
  return {
    backupPath,
    catalogPath: explicitCatalog || DEFAULT_CATALOG_PATH,
    _backupState: null,
    _catalogState: null,
  };
}

function validateBackup(raw) {
  if (!isPlainObject(raw)) return { ok: false, error: 'невалидный бэкап: ожидался объект' };
  if (raw.schema !== BACKUP_SCHEMA) {
    return { ok: false, error: `невалидный бэкап: ожидается schema "${BACKUP_SCHEMA}"` };
  }
  if (raw.version !== BACKUP_VERSION) {
    return { ok: false, error: `невалидный бэкап: ожидается version ${BACKUP_VERSION}` };
  }
  if (!isPlainObject(raw.data)) return { ok: false, error: 'невалидный бэкап: отсутствует объект data' };
  return { ok: true, backup: raw };
}

/** Снимок файла для инвалидации кэша: путь + mtime + размер. */
function fileStamp(fullPath) {
  const st = fs.statSync(fullPath);
  return { path: fullPath, mtimeMs: st.mtimeMs, size: st.size };
}

function sameFileStamp(cached, stamp) {
  return (
    !!cached &&
    cached.ok === true &&
    cached.path === stamp.path &&
    cached.mtimeMs === stamp.mtimeMs &&
    cached.size === stamp.size
  );
}

function loadBackup(ctx) {
  if (!ctx.backupPath) return { ok: false, error: NO_BACKUP_MESSAGE };
  const fullPath = path.resolve(ctx.backupPath);
  let stamp;
  try {
    stamp = fileStamp(fullPath);
  } catch (e) {
    ctx._backupState = null;
    return { ok: false, error: `не удалось прочитать бэкап ${fullPath}: ${errText(e)}` };
  }
  // Кэш валиден только для того же файла с теми же mtime и размером; ошибки не кэшируются.
  if (sameFileStamp(ctx._backupState, stamp)) return ctx._backupState;
  ctx._backupState = null;
  let raw;
  try {
    raw = fs.readFileSync(fullPath, 'utf8');
  } catch (e) {
    return { ok: false, error: `не удалось прочитать бэкап ${fullPath}: ${errText(e)}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (e) {
    return { ok: false, error: `бэкап не является корректным JSON (${fullPath}): ${errText(e)}` };
  }
  const validation = validateBackup(parsed);
  if (!validation.ok) return { ok: false, error: validation.error };
  ctx._backupState = { ok: true, ...stamp, backup: validation.backup };
  return ctx._backupState;
}

function requireBackup(ctx) {
  const state = loadBackup(ctx);
  if (!state.ok) throw new ToolError(state.error);
  return state.backup;
}

function dataArray(backup, key) {
  const v = backup?.data?.[key];
  return Array.isArray(v) ? v : [];
}

function sanitizeCatalogEntry(raw) {
  if (!isPlainObject(raw)) return null;
  const id = nonEmptyString(raw.id);
  const name = nonEmptyString(raw.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    force: nonEmptyString(raw.force),
    level: nonEmptyString(raw.level),
    mechanic: nonEmptyString(raw.mechanic),
    equipment: nonEmptyString(raw.equipment),
    primary: stringArray(raw.primary),
    secondary: stringArray(raw.secondary),
    category: nonEmptyString(raw.category),
    instructions: stringArray(raw.instructions),
  };
}

function compareByName(a, b) {
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

function loadCatalog(ctx) {
  const fullPath = path.resolve(ctx.catalogPath || DEFAULT_CATALOG_PATH);
  let stamp;
  try {
    stamp = fileStamp(fullPath);
  } catch (e) {
    ctx._catalogState = null;
    return { ok: false, error: `не удалось прочитать каталог упражнений ${fullPath}: ${errText(e)}` };
  }
  // Кэш валиден только для того же файла с теми же mtime и размером; ошибки не кэшируются.
  if (sameFileStamp(ctx._catalogState, stamp)) return ctx._catalogState;
  ctx._catalogState = null;
  let raw;
  try {
    raw = fs.readFileSync(fullPath, 'utf8');
  } catch (e) {
    return { ok: false, error: `не удалось прочитать каталог упражнений ${fullPath}: ${errText(e)}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (e) {
    return { ok: false, error: `каталог упражнений не является корректным JSON (${fullPath}): ${errText(e)}` };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, error: `каталог упражнений: ожидался массив (${fullPath})` };
  }
  const seen = new Set();
  const items = [];
  for (const entry of parsed) {
    const ex = sanitizeCatalogEntry(entry);
    if (!ex || seen.has(ex.id)) continue;
    seen.add(ex.id);
    items.push(ex);
  }
  items.sort(compareByName);
  ctx._catalogState = { ok: true, ...stamp, items };
  return ctx._catalogState;
}

function requireCatalog(ctx) {
  const state = loadCatalog(ctx);
  if (!state.ok) throw new ToolError(state.error);
  return state.items;
}

// ═══════════════════════════════════════════════════════════════════════════
// Валидация аргументов инструментов
// ═══════════════════════════════════════════════════════════════════════════

function assertAllowedKeys(args, allowed, toolName) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) {
      throw new InvalidParamsError(`${toolName}: неизвестный аргумент "${key}"`);
    }
  }
}

function stringArg(args, key, opts = {}) {
  if (args[key] === undefined) return undefined;
  if (typeof args[key] !== 'string') throw new InvalidParamsError(`${key}: ожидается строка`);
  const v = args[key].trim();
  // Пустая/пробельная строка (типично для LLM) — «аргумент не задан», а не ошибка валидации.
  if (!v) return undefined;
  if (opts.pattern && !opts.pattern.test(v)) {
    throw new InvalidParamsError(`${key}: ожидается дата в формате YYYY-MM-DD`);
  }
  return v;
}

function limitArg(args, def, max) {
  if (args.limit === undefined) return def;
  const v = args.limit;
  if (typeof v !== 'number' || !Number.isInteger(v)) {
    throw new InvalidParamsError('limit: ожидается целое число');
  }
  if (v < 1 || v > max) throw new InvalidParamsError(`limit: допустимо от 1 до ${max}`);
  return v;
}

// ═══════════════════════════════════════════════════════════════════════════
// Нормализация записей дневника
// ═══════════════════════════════════════════════════════════════════════════

function normalizeWorkoutRecord(raw) {
  if (!isPlainObject(raw)) return null;
  const date = date10(raw.date);
  if (!date) return null;
  const exercises = [];
  if (Array.isArray(raw.exercises)) {
    for (const e of raw.exercises) {
      if (!isPlainObject(e)) continue;
      const name = nonEmptyString(e.exerciseName);
      if (!name) continue;
      const sets = [];
      if (Array.isArray(e.sets)) {
        for (const s of e.sets) {
          if (!isPlainObject(s)) continue;
          const set = { weightKg: numOrNull(s.weight), reps: numOrNull(s.reps) };
          // rirMissing: rir=0 — заполнитель, а не «до отказа» — не выдумываем RIR.
          const rir = s.rirMissing === true ? null : numOrNull(s.rir);
          if (rir !== null) set.rir = rir;
          sets.push(set);
        }
      }
      exercises.push({ name, sets });
    }
  }
  return {
    date,
    split: nonEmptyString(raw.split),
    duration: numOrNull(raw.duration),
    overallRPE: numOrNull(raw.overallRPE),
    exercises,
  };
}

function normalizeWorkouts(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const raw of rawList) {
    const w = normalizeWorkoutRecord(raw);
    if (w) out.push(w);
  }
  return out;
}

/** Верхний подход: максимальный вес, при равенстве — больше повторов, затем раньше по порядку. */
function topSetOf(sets) {
  let best = null;
  let bestWeight = -Infinity;
  let bestReps = -Infinity;
  for (const s of sets) {
    if (s.weightKg === null) continue;
    const reps = s.reps === null ? -Infinity : s.reps;
    if (s.weightKg > bestWeight || (s.weightKg === bestWeight && reps > bestReps)) {
      best = s;
      bestWeight = s.weightKg;
      bestReps = reps;
    }
  }
  if (!best) return null;
  const out = { weightKg: best.weightKg, reps: best.reps };
  if (best.rir !== undefined) out.rir = best.rir;
  return out;
}

function exerciseToOutput(e) {
  return {
    name: e.name,
    setsCount: e.sets.length,
    topSet: topSetOf(e.sets),
    sets: e.sets,
  };
}

const WEIGHT_NUM_FIELDS = [
  'bodyFat',
  'waistCm',
  'chestCm',
  'hipCm',
  'shoulderCm',
  'bicepCm',
  'bicepLeftCm',
  'bicepRightCm',
  'thighCm',
  'thighLeftCm',
  'thighRightCm',
  'calfCm',
  'calfLeftCm',
  'calfRightCm',
  'neckCm',
  'forearmCm',
  'forearmLeftCm',
  'forearmRightCm',
  'muscleMass',
  'waterMass',
];

function normalizeWeightRecord(raw) {
  if (!isPlainObject(raw)) return null;
  const date = date10(raw.date);
  if (!date) return null;
  const weightKg = numOrNull(raw.weight);
  if (weightKg === null || weightKg <= 0) return null;
  const out = { date, weightKg };
  for (const field of WEIGHT_NUM_FIELDS) {
    const v = numOrNull(raw[field]);
    if (v !== null) out[field] = v;
  }
  const notes = nonEmptyString(raw.notes);
  if (notes) out.notes = notes;
  if (raw.timeOfDay === 'morning' || raw.timeOfDay === 'evening') out.timeOfDay = raw.timeOfDay;
  return out;
}

function normalizeWeightRecords(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const raw of rawList) {
    const rec = normalizeWeightRecord(raw);
    if (rec) out.push(rec);
  }
  return out;
}

const MEASUREMENT_NUM_FIELDS = [
  'weightKg',
  'bodyFatPercent',
  'neckCm',
  'chestCm',
  'shoulderCm',
  'armLeftCm',
  'armRightCm',
  'forearmLeftCm',
  'forearmRightCm',
  'waistCm',
  'hipCm',
  'thighLeftCm',
  'thighRightCm',
  'calfLeftCm',
  'calfRightCm',
];

function normalizeMeasurementRecord(raw) {
  if (!isPlainObject(raw)) return null;
  const date = date10(raw.date);
  if (!date) return null;
  const out = { date };
  let hasValue = false;
  for (const field of MEASUREMENT_NUM_FIELDS) {
    const v = numOrNull(raw[field]);
    // Приложение заполняет незаданные поля BodyMeasurement нулями — это заглушка, а не данные.
    if (v !== null && v > 0) {
      out[field] = v;
      hasValue = true;
    }
  }
  const notes = nonEmptyString(raw.notes);
  if (notes) out.notes = notes;
  // Записи без единого положительного измерительного поля не считаем замером.
  if (!hasValue) return null;
  return out;
}

function normalizeMeasurementRecords(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const raw of rawList) {
    const rec = normalizeMeasurementRecord(raw);
    if (rec) out.push(rec);
  }
  return out;
}

function computeCounts(data) {
  const workouts = Array.isArray(data?.workouts) ? data.workouts : [];
  let sets = 0;
  for (const w of workouts) {
    if (!isPlainObject(w) || !Array.isArray(w.exercises)) continue;
    for (const e of w.exercises) {
      if (isPlainObject(e) && Array.isArray(e.sets)) sets += e.sets.length;
    }
  }
  const checkins = isPlainObject(data?.checkins) ? data.checkins : {};
  const count = (key) => (Array.isArray(data?.[key]) ? data[key].length : 0);
  return {
    workouts: workouts.length,
    sets,
    measurements: count('measurements'),
    weightLog: count('weightLog'),
    reports: count('reports'),
    rirCalibration: count('rirCalibration'),
    mmc: count('mmc'),
    warmupDiary: count('warmupDiary'),
    cooldownDiary: count('cooldownDiary'),
    stretchSessions: count('stretchSessions'),
    mindsetChecks: count('mindsetChecks'),
    mobilityChecks: count('mobilityChecks'),
    sleepDiary: count('sleepDiary'),
    notes: count('notes'),
    checkins:
      (Array.isArray(checkins.readinessHistory) ? checkins.readinessHistory.length : 0) +
      (isPlainObject(checkins.plCheckin) ? 1 : 0) +
      (isPlainObject(checkins.latest) ? 1 : 0),
    routineTemplates: count('routineTemplates'),
  };
}

/** counts из файла (если валидные числа), недостающие/битые ключи — посчитанные. */
function sanitizeCounts(raw, data) {
  const computed = computeCounts(data);
  if (!isPlainObject(raw)) return computed;
  const out = {};
  for (const key of Object.keys(computed)) {
    const v = raw[key];
    out[key] = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : computed[key];
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Инструменты: описания (tools/list)
// ═══════════════════════════════════════════════════════════════════════════

const READ_ONLY_NOTE = 'Только чтение: данные берутся из локального бэкапа, ничего не изменяется.';

export const TOOLS = [
  {
    name: 'bbh_diary_summary',
    description:
      'Сводка экспортированного бэкапа дневника BodyBuildHealth (he.diary.backup v2): версия приложения, дата экспорта, счётчики разделов, диапазон дат тренировок, последний вес и число упражнений в истории. ' +
      READ_ONLY_NOTE,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'bbh_list_workouts',
    description:
      'Последние тренировки из бэкапа дневника (по дате убыв.) с упражнениями, подходами и верхним подходом. Фильтры: from/to (YYYY-MM-DD), exercise (подстрока имени, регистр и ё/е не важны), limit (1..50, по умолчанию 10). ' +
      READ_ONLY_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        from: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
          description: 'Начало диапазона дат, YYYY-MM-DD (включительно)',
        },
        to: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
          description: 'Конец диапазона дат, YYYY-MM-DD (включительно)',
        },
        exercise: { type: 'string', description: 'Подстрока имени упражнения (регистр и ё/е не важны)' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 10,
          description: 'Сколько тренировок вернуть (1..50)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'bbh_weight_trend',
    description:
      'Записи веса из бэкапа дневника (weightLog) в диапазоне дат, по дате убыв., плюс latest/min/max и изменение change (при ≥2 точках). ' +
      READ_ONLY_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        from: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
          description: 'Начало диапазона дат, YYYY-MM-DD (включительно)',
        },
        to: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
          description: 'Конец диапазона дат, YYYY-MM-DD (включительно)',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          default: 30,
          description: 'Сколько записей вернуть (1..200)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'bbh_list_measurements',
    description:
      'Последние замеры тела из бэкапа дневника (data.measurements) с непустыми ключевыми полями: дата, вес, % жира, обхваты. Нулевые заглушки незаполненных полей не выводятся. ' +
      READ_ONLY_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 10,
          description: 'Сколько замеров вернуть (1..50)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'bbh_search_exercises',
    description:
      'Поиск упражнений в каталоге v2 (free-exercise-db, 897 упражнений): по названию/мышцам/оборудованию/инструкциям, с фильтрами muscle, equipment, level, mechanic. Понимает русские подписи мышц и оборудования (например, muscle "грудь" → chest). ' +
      READ_ONLY_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Поисковая строка (токены ищутся в названии, мышцах, оборудовании, категории, инструкциях)',
        },
        muscle: { type: 'string', description: 'Мышца (англ. ключ или русская подпись/алиас, напр. "грудь", "спина")' },
        equipment: {
          type: 'string',
          description: 'Оборудование (англ. ключ или русская подпись/алиас, напр. "гантели", "штанга")',
        },
        level: { type: 'string', description: 'Уровень: beginner | intermediate | expert' },
        mechanic: { type: 'string', description: 'Механика: compound | isolation' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 10,
          description: 'Сколько упражнений вернуть (1..50)',
        },
      },
      additionalProperties: false,
    },
  },
];

// ═══════════════════════════════════════════════════════════════════════════
// Инструменты: обработчики
// ═══════════════════════════════════════════════════════════════════════════

function handleDiarySummary(args, ctx) {
  assertAllowedKeys(args, [], 'bbh_diary_summary');
  const backup = requireBackup(ctx);
  const data = backup.data;
  const workouts = normalizeWorkouts(data.workouts);
  const dates = workouts.map((w) => w.date).sort();
  const exercises = new Set();
  for (const w of workouts) {
    for (const e of w.exercises) exercises.add(norm(e.name));
  }
  const weightsAsc = normalizeWeightRecords(dataArray(backup, 'weightLog')).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const last = weightsAsc.length > 0 ? weightsAsc[weightsAsc.length - 1] : null;
  return {
    readOnly: true,
    appVersion: typeof backup.appVersion === 'string' ? backup.appVersion : null,
    exportedAt: typeof backup.exportedAt === 'string' ? backup.exportedAt : null,
    counts: sanitizeCounts(backup.counts, data),
    workoutsCount: workouts.length,
    workoutsFirstDate: dates.length > 0 ? dates[0] : null,
    workoutsLastDate: dates.length > 0 ? dates[dates.length - 1] : null,
    exercisesInHistory: exercises.size,
    lastWeight: last ? { date: last.date, weightKg: last.weightKg } : null,
  };
}

function handleListWorkouts(args, ctx) {
  const tool = 'bbh_list_workouts';
  assertAllowedKeys(args, ['from', 'to', 'exercise', 'limit'], tool);
  const from = stringArg(args, 'from', { pattern: DATE_RE });
  const to = stringArg(args, 'to', { pattern: DATE_RE });
  const exerciseRaw = stringArg(args, 'exercise');
  const limit = limitArg(args, 10, 50);
  const backup = requireBackup(ctx);

  const needle = exerciseRaw ? norm(exerciseRaw) : '';
  const all = normalizeWorkouts(dataArray(backup, 'workouts'));
  const inRange = all.filter((w) => (!from || w.date >= from) && (!to || w.date <= to));

  const matched = [];
  for (const w of inRange) {
    const exercises = w.exercises.filter((e) => !needle || norm(e.name).includes(needle));
    if (needle && exercises.length === 0) continue;
    matched.push({
      date: w.date,
      split: w.split,
      duration: w.duration,
      overallRPE: w.overallRPE,
      exercises: exercises.map(exerciseToOutput),
    });
  }
  matched.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const workouts = matched.slice(0, limit);

  let summary;
  const filterParts = [];
  if (exerciseRaw) filterParts.push(`фильтр по упражнению «${exerciseRaw}»`);
  if (from || to) filterParts.push(`диапазон ${from || '…'} — ${to || '…'}`);
  const filterNote = filterParts.length > 0 ? ` (${filterParts.join(', ')})` : '';
  if (all.length === 0) {
    summary = 'В бэкапе нет тренировок.';
  } else if (matched.length === 0) {
    summary = `Тренировок по фильтру не найдено${filterNote}; всего в бэкапе: ${all.length}.`;
  } else {
    summary = `Найдено тренировок: ${matched.length}${filterNote}; показано: ${workouts.length} из ${matched.length} (лимит ${limit}).`;
  }
  return {
    readOnly: true,
    total: matched.length,
    returned: workouts.length,
    summary,
    workouts,
  };
}

function handleWeightTrend(args, ctx) {
  const tool = 'bbh_weight_trend';
  assertAllowedKeys(args, ['from', 'to', 'limit'], tool);
  const from = stringArg(args, 'from', { pattern: DATE_RE });
  const to = stringArg(args, 'to', { pattern: DATE_RE });
  const limit = limitArg(args, 30, 200);
  const backup = requireBackup(ctx);

  const all = normalizeWeightRecords(dataArray(backup, 'weightLog'));
  const inRange = all.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  const asc = [...inRange].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const desc = [...inRange].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const entries = desc.slice(0, limit);

  let latest = null;
  let min = null;
  let max = null;
  let change = null;
  if (asc.length > 0) {
    const first = asc[0];
    const last = asc[asc.length - 1];
    latest = { date: last.date, weightKg: last.weightKg };
    let minRec = first;
    let maxRec = first;
    for (const r of asc) {
      if (r.weightKg < minRec.weightKg) minRec = r;
      if (r.weightKg > maxRec.weightKg) maxRec = r;
    }
    min = { date: minRec.date, weightKg: minRec.weightKg };
    max = { date: maxRec.date, weightKg: maxRec.weightKg };
    if (asc.length >= 2) {
      change = { fromDate: first.date, toDate: last.date, deltaKg: round2(last.weightKg - first.weightKg) };
    }
  }

  let summary;
  if (all.length === 0) {
    summary = 'В бэкапе нет записей веса.';
  } else if (inRange.length === 0) {
    summary = `В выбранном диапазоне нет записей веса; всего в бэкапе: ${all.length}.`;
  } else {
    let tail = '';
    if (change) {
      const sign = change.deltaKg > 0 ? '+' : '';
      tail = ` Изменение: ${sign}${change.deltaKg} кг (${change.fromDate} → ${change.toDate}).`;
    }
    summary = `Записей веса в диапазоне: ${inRange.length}; показано: ${entries.length} (лимит ${limit}).${tail}`;
  }
  return {
    readOnly: true,
    total: inRange.length,
    returned: entries.length,
    summary,
    entries,
    latest,
    min,
    max,
    change,
  };
}

function handleListMeasurements(args, ctx) {
  assertAllowedKeys(args, ['limit'], 'bbh_list_measurements');
  const limit = limitArg(args, 10, 50);
  const backup = requireBackup(ctx);

  const all = normalizeMeasurementRecords(dataArray(backup, 'measurements'));
  const desc = [...all].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const measurements = desc.slice(0, limit);
  const summary =
    all.length === 0
      ? 'В бэкапе нет замеров тела.'
      : `Замеров тела: ${all.length}; показано: ${measurements.length} (лимит ${limit}).`;
  return {
    readOnly: true,
    total: all.length,
    returned: measurements.length,
    summary,
    measurements,
  };
}

function resolveMuscleKeys(value) {
  const v = normOpt(value);
  if (!v) return [];
  if (MUSCLE_RU[v]) return [v];
  const canonical = MUSCLE_INDEX.get(v);
  if (canonical) return [canonical];
  const alias = MUSCLE_ALIAS_INDEX.get(v);
  if (alias) return alias;
  return [v];
}

function resolveEquipmentKeys(value) {
  const v = normOpt(value);
  if (!v) return [];
  if (EQUIPMENT_RU[v]) return [v];
  const canonical = EQUIPMENT_INDEX.get(v);
  if (canonical) return [canonical];
  const alias = EQUIPMENT_ALIAS_INDEX.get(v);
  if (alias) return alias;
  return [v];
}

function queryTokenMatches(ex, token) {
  if (norm(ex.name).includes(token)) return true;
  if (ex.category && norm(ex.category).includes(token)) return true;
  for (const step of ex.instructions) {
    if (norm(step).includes(token)) return true;
  }
  const muscles = [...ex.primary, ...ex.secondary].map(norm);
  for (const muscle of muscles) {
    if (muscle.includes(token)) return true;
    if (norm(muscleLabelRu(muscle)).includes(token)) return true;
  }
  if (ex.equipment) {
    const eq = norm(ex.equipment);
    if (eq.includes(token)) return true;
    if (norm(equipmentLabelRu(eq)).includes(token)) return true;
  }
  const muscleAlias = MUSCLE_ALIAS_INDEX.get(token);
  if (muscleAlias && muscleAlias.some((m) => muscles.includes(m))) return true;
  const equipmentAlias = EQUIPMENT_ALIAS_INDEX.get(token);
  if (equipmentAlias && ex.equipment && equipmentAlias.includes(norm(ex.equipment))) return true;
  return false;
}

function exerciseToSearchItem(ex) {
  return {
    id: ex.id,
    name: ex.name,
    equipment: ex.equipment,
    equipmentRu: ex.equipment ? equipmentLabelRu(ex.equipment) : null,
    level: ex.level,
    mechanic: ex.mechanic,
    force: ex.force,
    category: ex.category,
    primary: [...ex.primary],
    primaryRu: ex.primary.map(muscleLabelRu),
    secondary: [...ex.secondary],
    secondaryRu: ex.secondary.map(muscleLabelRu),
  };
}

function handleSearchExercises(args, ctx) {
  assertAllowedKeys(args, ['query', 'muscle', 'equipment', 'level', 'mechanic', 'limit'], 'bbh_search_exercises');
  const queryRaw = stringArg(args, 'query');
  const muscleRaw = stringArg(args, 'muscle');
  const equipmentRaw = stringArg(args, 'equipment');
  const levelRaw = stringArg(args, 'level');
  const mechanicRaw = stringArg(args, 'mechanic');
  const limit = limitArg(args, 10, 50);
  const catalog = requireCatalog(ctx);

  const muscleKeys = resolveMuscleKeys(muscleRaw);
  const equipmentKeys = resolveEquipmentKeys(equipmentRaw);
  const level = normOpt(levelRaw);
  const mechanic = normOpt(mechanicRaw);
  const tokens = queryRaw ? queryRaw.split(/\s+/).map(norm).filter(Boolean) : [];

  let total = 0;
  const items = [];
  for (const ex of catalog) {
    if (muscleKeys.length > 0) {
      const muscles = [...ex.primary, ...ex.secondary].map(norm);
      if (!muscleKeys.some((key) => muscles.includes(key))) continue;
    }
    if (equipmentKeys.length > 0) {
      if (!ex.equipment || !equipmentKeys.includes(norm(ex.equipment))) continue;
    }
    if (level && normOpt(ex.level) !== level) continue;
    if (mechanic && normOpt(ex.mechanic) !== mechanic) continue;
    if (tokens.length > 0 && !tokens.every((token) => queryTokenMatches(ex, token))) continue;
    total += 1;
    if (items.length < limit) items.push(exerciseToSearchItem(ex));
  }
  return { total, returned: items.length, items };
}

const TOOL_HANDLERS = {
  bbh_diary_summary: handleDiarySummary,
  bbh_list_workouts: handleListWorkouts,
  bbh_weight_trend: handleWeightTrend,
  bbh_list_measurements: handleListMeasurements,
  bbh_search_exercises: handleSearchExercises,
};

// ═══════════════════════════════════════════════════════════════════════════
// JSON-RPC 2.0 / MCP
// ═══════════════════════════════════════════════════════════════════════════

const INSTRUCTIONS =
  'Локальный read-only MCP-сервер данных BodyBuildHealth. Работает офлайн, без сети: читает только экспортированный JSON-бэкап дневника (he.diary.backup v2) и каталог упражнений v2. ' +
  'Ничего не изменяет и никуда не отправляет; ассистент видит только данные, запрошенные инструментами.';

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } };
}

/**
 * Обработать одно JSON-RPC-сообщение. Возвращает объект ответа либо null для
 * уведомлений (без id или methods notifications/*).
 */
export async function handleRpc(message, ctx) {
  const context = ctx || createContext({});
  if (!isPlainObject(message)) {
    return rpcError(null, -32600, 'Invalid Request: ожидался объект JSON-RPC');
  }
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const id = hasId ? message.id : null;
  if (message.jsonrpc !== '2.0') {
    return rpcError(hasId ? id : null, -32600, 'Invalid Request: jsonrpc должен быть "2.0"');
  }
  const method = message.method;
  if (typeof method !== 'string' || !method.trim()) {
    return rpcError(hasId ? id : null, -32600, 'Invalid Request: отсутствует method');
  }
  // Уведомления: notifications/* и любые сообщения без id — без ответа.
  if (method.startsWith('notifications/') || !hasId) return null;

  const params = message.params;
  try {
    if (method === 'initialize') {
      if (params !== undefined && !isPlainObject(params)) {
        throw new InvalidParamsError('params: ожидался объект');
      }
      const clientVersion = isPlainObject(params) ? params.protocolVersion : undefined;
      const requestedVersion = typeof clientVersion === 'string' ? clientVersion.trim() : '';
      // Эхо только для поддерживаемой версии; любую неизвестную отвечаем последней поддерживаемой.
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
        ? requestedVersion
        : DEFAULT_PROTOCOL_VERSION;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        instructions: INSTRUCTIONS,
      });
    }
    if (method === 'ping') {
      if (params !== undefined && !isPlainObject(params)) {
        throw new InvalidParamsError('params: ожидался объект');
      }
      return rpcResult(id, {});
    }
    if (method === 'tools/list') {
      if (params !== undefined && !isPlainObject(params)) {
        throw new InvalidParamsError('params: ожидался объект');
      }
      return rpcResult(id, { tools: TOOLS });
    }
    if (method === 'tools/call') {
      if (!isPlainObject(params)) {
        throw new InvalidParamsError('params: ожидался объект { name, arguments? }');
      }
      const toolName = params.name;
      if (typeof toolName !== 'string' || !toolName.trim()) {
        throw new InvalidParamsError('name: ожидается имя инструмента');
      }
      const handler = TOOL_HANDLERS[toolName];
      if (!handler) throw new InvalidParamsError(`неизвестный инструмент: ${toolName}`);
      let args = params.arguments;
      if (args === undefined) args = {};
      if (!isPlainObject(args)) throw new InvalidParamsError('arguments: ожидался объект');
      try {
        const payload = await handler(args, context);
        return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(payload) }] });
      } catch (e) {
        if (e instanceof InvalidParamsError) throw e;
        const text = e instanceof ToolError ? e.message : `ошибка выполнения инструмента: ${errText(e)}`;
        return rpcResult(id, { content: [{ type: 'text', text }], isError: true });
      }
    }
    return rpcError(id, -32601, `метод не найден: ${method}`);
  } catch (e) {
    if (e instanceof InvalidParamsError) return rpcError(id, -32602, e.message);
    return rpcError(id, -32603, `внутренняя ошибка: ${errText(e)}`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// stdio-транспорт (newline-delimited JSON)
// ═══════════════════════════════════════════════════════════════════════════

function parseCliArgs(argv) {
  const out = { backupPath: undefined, catalogPath: undefined };
  const takeValue = (arg, value) => {
    if (typeof value === 'string' && value.trim() && !value.startsWith('--')) return value;
    process.stderr.write(`[bbh-mcp] ${arg}: не указан путь\n`);
    return undefined;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--backup') {
      out.backupPath = takeValue(arg, argv[i + 1]);
      if (out.backupPath !== undefined) i += 1;
    } else if (arg === '--catalog') {
      out.catalogPath = takeValue(arg, argv[i + 1]);
      if (out.catalogPath !== undefined) i += 1;
    } else if (arg.startsWith('--backup=')) {
      out.backupPath = arg.slice('--backup='.length);
    } else if (arg.startsWith('--catalog=')) {
      out.catalogPath = arg.slice('--catalog='.length);
    }
  }
  return out;
}

function writeMessage(response) {
  process.stdout.write(JSON.stringify(response) + '\n');
}

function startServer(ctx) {
  let buffer = '';
  let queue = Promise.resolve();

  const handleLine = (rawLine) => {
    const line = rawLine.replace(/^\uFEFF/, '').trim();
    if (!line) return Promise.resolve();
    let message;
    try {
      message = JSON.parse(line);
    } catch (e) {
      writeMessage(rpcError(null, -32700, `Parse error: ${errText(e)}`));
      return Promise.resolve();
    }
    return handleRpc(message, ctx).then((response) => {
      if (response) writeMessage(response);
    });
  };
  const enqueue = (line) => {
    queue = queue
      .then(() => handleLine(line))
      .catch((e) => {
        process.stderr.write(`[bbh-mcp] ошибка обработки строки: ${errText(e)}\n`);
      });
  };

  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      enqueue(line);
    }
  });
  process.stdin.on('end', () => {
    const rest = buffer;
    buffer = '';
    enqueue(rest);
  });
  process.stdin.on('error', (e) => {
    process.stderr.write(`[bbh-mcp] ошибка stdin: ${errText(e)}\n`);
  });
  process.stdout.on('error', () => {
    // Клиент закрыл канал (EPIPE) — выходим без падения.
  });
}

function isEntryPoint() {
  const arg = process.argv[1];
  if (!arg) return false;
  try {
    const entryHref = pathToFileURL(path.resolve(arg)).href;
    return process.platform === 'win32'
      ? entryHref.toLowerCase() === import.meta.url.toLowerCase()
      : entryHref === import.meta.url;
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  const cli = parseCliArgs(process.argv.slice(2));
  const ctx = createContext({ backupPath: cli.backupPath, catalogPath: cli.catalogPath });
  process.stderr.write(
    `[bbh-mcp] read-only MCP-сервер запущен (stdio${ctx.backupPath ? `, бэкап: ${ctx.backupPath}` : ', бэкап не передан'})\n`,
  );
  startServer(ctx);
}
