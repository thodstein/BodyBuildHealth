/**
 * exercise-catalog-v2.engine.ts — E-01: каталог упражнений v2.
 *
 * Источник: src/data/exercise-catalog-v2.json (free-exercise-db, Unlicense,
 * 897 упражнений). Модуль только читает данные: санитизация, дедупликация по id,
 * детерминированная сортировка по названию, поиск/фильтры (включая русские
 * алиасы мышц и оборудования), статистика и альтернативы.
 *
 * Обогащение (ExerciseV2Enrichment) вычисляется движком, а не хранится в JSON:
 * паттерн — эвристика приложения поверх derivePattern, SFR/профиль сопротивления/
 * унилатеральность — getLabResistanceProfile (bb-sfr-db или оценка по названию),
 * осевая нагрузка — isAxialLoadExercise, legacyId — точное совпадение id/name с
 * основным каталогом EXERCISE_CATALOG_FULL. Всё это — ориентир, не норматив источника.
 */
import rawCatalog from '../../data/exercise-catalog-v2.json';
import { EXERCISE_CATALOG_FULL } from '../../core/exercise-catalog';
import type { Exercise } from '../../core/types';
import { derivePattern } from '../movement-pattern';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { getLabResistanceProfile } from '../lab-exercise-profile.engine';
import type { ResistanceProfile } from '../bb/bb-sfr-db';

export interface ExerciseV2 {
  id: string;
  name: string;
  force: string | null;
  level: string | null;
  mechanic: string | null;
  equipment: string | null;
  primary: string[];
  secondary: string[];
  category: string | null;
  instructions: string[];
}

/** Коарс-паттерн движения для фильтра каталога v2 (эвристика приложения). */
export type ExerciseV2Pattern = 'squat' | 'hinge' | 'push' | 'pull' | 'core' | 'carry' | 'isolation' | 'other';

/**
 * Обогащение записи каталога v2 (вычисление движка; в JSON источника этих полей нет).
 * Все поля — ориентир приложения, не норматив free-exercise-db.
 */
export interface ExerciseV2Enrichment {
  /** Коарс-паттерн: derivePattern → squat/hinge/push/pull/core/carry/isolation/other. */
  pattern: ExerciseV2Pattern;
  /** SFR 1..5 или null (нет данных/оценки). */
  sfr: number | null;
  /** Позиция максимального натяжения: lengthened/mid/short. */
  resistanceProfile: ResistanceProfile;
  /** 'data' — из bb-sfr-db/каталога, 'estimated' — оценка по названию. */
  profileSource: 'data' | 'estimated';
  /** Одностороннее движение. */
  unilateral: boolean;
  /** Осевая (компрессионная) нагрузка на позвоночник по isAxialLoadExercise. */
  axialLoad: boolean;
  /** id записи в основном каталоге EXERCISE_CATALOG_FULL при точном совпадении id/name. */
  legacyId: string | null;
}

export interface ExerciseV2Filters {
  muscle?: string;
  equipment?: string;
  level?: string;
  mechanic?: string;
  force?: string;
  category?: string;
  query?: string;
  /** Коарс-паттерн (ExerciseV2Pattern); эвристика приложения. */
  pattern?: string;
  /** Только без осевой нагрузки (axialLoad === false). */
  axialFree?: boolean;
  /** Только растянутая позиция (resistanceProfile === 'lengthened'). */
  lengthened?: boolean;
  /** Только односторонние. */
  unilateral?: boolean;
  /** Минимальный SFR; записи с sfr === null отсекаются. */
  sfrMin?: number;
  limit?: number;
}

export interface ExerciseV2Stats {
  total: number;
  muscles: string[];
  equipment: string[];
  levels: string[];
  categories: string[];
}

/** Русские подписи мышц free-exercise-db (ключи — как в JSON). */
export const MUSCLE_RU: Record<string, string> = {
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

/** Русские подписи оборудования free-exercise-db. */
export const EQUIPMENT_RU: Record<string, string> = {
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

/** Дополнительные русские алиасы для поиска/фильтра мышц (нормализованные). */
const RU_MUSCLE_ALIASES: Record<string, string[]> = {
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

/** Дополнительные русские алиасы оборудования (нормализованные). */
const RU_EQUIPMENT_ALIASES: Record<string, string[]> = {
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

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const MAX_ALTERNATIVES = 6;

/** Нормализация строки для регистронезависимого сравнения (ё → е, пробелы). */
function norm(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function normOpt(value: unknown): string {
  return typeof value === 'string' ? norm(value) : '';
}

function buildLabelIndex(labels: Record<string, string>): Map<string, string> {
  const index = new Map<string, string>();
  for (const [key, label] of Object.entries(labels)) {
    index.set(norm(key), key);
    index.set(norm(label), key);
  }
  return index;
}

function buildAliasIndex(aliases: Record<string, string[]>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const [alias, list] of Object.entries(aliases)) {
    index.set(norm(alias), list);
  }
  return index;
}

const MUSCLE_INDEX = buildLabelIndex(MUSCLE_RU);
const EQUIPMENT_INDEX = buildLabelIndex(EQUIPMENT_RU);
const MUSCLE_ALIAS_INDEX = buildAliasIndex(RU_MUSCLE_ALIASES);
const EQUIPMENT_ALIAS_INDEX = buildAliasIndex(RU_EQUIPMENT_ALIASES);

/** Русская подпись мышцы; неизвестное значение возвращается как есть (trim). */
export function muscleLabelRu(muscle: string): string {
  const raw = typeof muscle === 'string' ? muscle.trim() : '';
  if (!raw) return '';
  const key = norm(raw);
  const canonical = MUSCLE_INDEX.get(key);
  if (canonical) return MUSCLE_RU[canonical] ?? raw;
  return raw;
}

/** Русская подпись оборудования; неизвестное значение возвращается как есть (trim). */
export function equipmentLabelRu(equipment: string): string {
  const raw = typeof equipment === 'string' ? equipment.trim() : '';
  if (!raw) return '';
  const key = norm(raw);
  const canonical = EQUIPMENT_INDEX.get(key);
  if (canonical) return EQUIPMENT_RU[canonical] ?? raw;
  return raw;
}

function toStringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed) out.push(trimmed);
  }
  return out;
}

function sanitizeExerciseV2(raw: unknown): ExerciseV2 | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = toStringOrNull(rec.id);
  const name = toStringOrNull(rec.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    force: toStringOrNull(rec.force),
    level: toStringOrNull(rec.level),
    mechanic: toStringOrNull(rec.mechanic),
    equipment: toStringOrNull(rec.equipment),
    primary: toStringArray(rec.primary),
    secondary: toStringArray(rec.secondary),
    category: toStringOrNull(rec.category),
    instructions: toStringArray(rec.instructions),
  };
}

function compareByName(a: ExerciseV2, b: ExerciseV2): number {
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/** Санитизация + дедупликация (первый id побеждает) + сортировка по названию. */
function buildCatalog(rawList: unknown[]): ExerciseV2[] {
  const seen = new Set<string>();
  const out: ExerciseV2[] = [];
  for (const item of rawList) {
    const ex = sanitizeExerciseV2(item);
    if (!ex || seen.has(ex.id)) continue;
    seen.add(ex.id);
    out.push(ex);
  }
  out.sort(compareByName);
  return out;
}

function cloneExercise(ex: ExerciseV2): ExerciseV2 {
  return {
    ...ex,
    primary: [...ex.primary],
    secondary: [...ex.secondary],
    instructions: [...ex.instructions],
  };
}

let cachedCatalog: ExerciseV2[] | null = null;

function baseCatalog(): ExerciseV2[] {
  if (!cachedCatalog) {
    const rawList: unknown[] = Array.isArray(rawCatalog) ? (rawCatalog as unknown[]) : [];
    cachedCatalog = buildCatalog(rawList);
  }
  return cachedCatalog;
}

function resolveCatalog(catalog?: ExerciseV2[]): ExerciseV2[] {
  if (catalog === undefined) return baseCatalog();
  return buildCatalog(Array.isArray(catalog) ? catalog : []);
}

/** Загрузить санитизированный каталог v2 (копия; сортировка по названию). */
export function loadExerciseCatalogV2(): ExerciseV2[] {
  return baseCatalog().map(cloneExercise);
}

/** Найти упражнение по id (точное совпадение, затем регистронезависимо/по названию). */
export function getExerciseV2(id: string): ExerciseV2 | undefined {
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key) return undefined;
  const list = baseCatalog();
  const hit =
    list.find((e) => e.id === key) ??
    list.find((e) => e.id.toLowerCase() === key.toLowerCase()) ??
    list.find((e) => e.name.toLowerCase() === key.toLowerCase());
  return hit ? cloneExercise(hit) : undefined;
}

function resolveMuscleKeys(value: unknown): string[] {
  const v = normOpt(value);
  if (!v) return [];
  if (MUSCLE_RU[v]) return [v];
  const canonical = MUSCLE_INDEX.get(v);
  if (canonical) return [canonical];
  const alias = MUSCLE_ALIAS_INDEX.get(v);
  if (alias) return alias;
  return [v];
}

function resolveEquipmentKeys(value: unknown): string[] {
  const v = normOpt(value);
  if (!v) return [];
  if (EQUIPMENT_RU[v]) return [v];
  const canonical = EQUIPMENT_INDEX.get(v);
  if (canonical) return [canonical];
  const alias = EQUIPMENT_ALIAS_INDEX.get(v);
  if (alias) return alias;
  return [v];
}

function normalizeLimit(limit: unknown): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit)));
}

/* ── Обогащение (эвристика приложения; в JSON источника этих полей нет) ─── */

/** primary-мышца free-exercise-db → group/targetMuscle для эвристики derivePattern. */
const V2_MUSCLE_TO_GROUP: Record<string, string> = {
  chest: 'chest',
  lats: 'back',
  'middle back': 'back',
  'lower back': 'back',
  'upper back': 'back',
  traps: 'traps',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  quadriceps: 'quads',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  calves: 'calves',
  abdominals: 'core',
  abductors: 'legs',
  adductors: 'legs',
  neck: 'neck',
};

/** Результат derivePattern (movement-pattern.ts) → коарс-паттерн фильтра v2. */
const V2_PATTERN_COARSE: Record<string, ExerciseV2Pattern> = {
  squat: 'squat',
  lunge: 'squat',
  glute_squat: 'squat',
  hinge: 'hinge',
  horizontal_push: 'push',
  vertical_push: 'push',
  decline_push: 'push',
  incline_push: 'push',
  dip_push: 'push',
  horizontal_pull: 'pull',
  vertical_pull: 'pull',
  core: 'core',
  anti_rotation: 'core',
  rotation: 'core',
  carry: 'carry',
  adduction: 'isolation',
};

function coarsePatternOf(derived: string): ExerciseV2Pattern {
  if (derived.startsWith('isolation_')) return 'isolation';
  return V2_PATTERN_COARSE[derived] ?? 'other';
}

/** Коарс-паттерн записи v2: derivePattern по name/group/targetMuscle/type (эвристика). */
function deriveV2Pattern(ex: ExerciseV2): ExerciseV2Pattern {
  const primaryKey = ex.primary.length > 0 ? norm(ex.primary[0]) : '';
  const group = V2_MUSCLE_TO_GROUP[primaryKey] ?? '';
  const mechanic = normOpt(ex.mechanic);
  const type = mechanic === 'isolation' ? 'isolation' : mechanic === 'compound' ? 'compound' : '';
  const raw = derivePattern({
    name: ex.name,
    group,
    targetMuscle: primaryKey,
    type,
    equipment: ex.equipment,
  });
  return coarsePatternOf(typeof raw === 'string' ? raw : '');
}

/**
 * Осевая нагрузка по существующему классификатору isAxialLoadExercise.
 * Классификатор читает только name/id (и маппинг id в биомеханику), поэтому
 * передаём срез записи v2 — остальные поля Exercise ему не нужны.
 */
function isV2AxialLoad(ex: ExerciseV2): boolean {
  return isAxialLoadExercise({ id: ex.id, name: ex.name } as unknown as Exercise);
}

interface LegacyCatalogIndex {
  byId: Map<string, string>;
  byName: Map<string, string>;
}

let legacyCatalogIndex: LegacyCatalogIndex | null = null;

/** Индекс основного каталога (EXERCISE_CATALOG_FULL) по нормализованным id и name. */
function getLegacyCatalogIndex(): LegacyCatalogIndex {
  if (legacyCatalogIndex) return legacyCatalogIndex;
  const byId = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const item of EXERCISE_CATALOG_FULL) {
    const idKey = norm(item.id);
    if (idKey && !byId.has(idKey)) byId.set(idKey, item.id);
    const nameKey = norm(item.name);
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, item.id);
  }
  legacyCatalogIndex = { byId, byName };
  return legacyCatalogIndex;
}

function resolveLegacyId(ex: ExerciseV2): string | null {
  const index = getLegacyCatalogIndex();
  const byId = index.byId.get(norm(ex.id));
  if (byId) return byId;
  const nameKey = norm(ex.name);
  if (!nameKey) return null;
  return index.byName.get(nameKey) ?? null;
}

const ENRICHMENT_CACHE_MAX = 20000;
const enrichmentCache = new Map<string, ExerciseV2Enrichment>();

/** Ключ кэша: id + значимые поля записи (кастомный каталог с тем же id не «залипнет»). */
function enrichmentCacheKey(ex: ExerciseV2): string {
  return [ex.id, ex.name, ex.mechanic ?? '', ex.equipment ?? '', ex.primary.join(','), ex.secondary.join(',')].join(
    '\u0001',
  );
}

function buildEnrichment(ex: ExerciseV2): ExerciseV2Enrichment {
  const profile = getLabResistanceProfile({ id: ex.id, name: ex.name });
  return {
    pattern: deriveV2Pattern(ex),
    sfr: typeof profile.sfr === 'number' && Number.isFinite(profile.sfr) ? profile.sfr : null,
    resistanceProfile: profile.profile,
    profileSource: profile.source === 'data' ? 'data' : 'estimated',
    unilateral: profile.unilateral === true,
    axialLoad: isV2AxialLoad(ex),
    legacyId: resolveLegacyId(ex),
  };
}

/**
 * Обогащение записи каталога v2 с мемо-кэшем по id+полям записи: 897 записей
 * не пересчитываются на каждый поиск. Возвращает замороженный объект (общий
 * для одинаковых записей), поэтому результат детерминирован.
 */
export function getExerciseV2Enrichment(ex: ExerciseV2): ExerciseV2Enrichment {
  const key = enrichmentCacheKey(ex);
  const cached = enrichmentCache.get(key);
  if (cached) return cached;
  const value = buildEnrichment(ex);
  Object.freeze(value);
  if (enrichmentCache.size >= ENRICHMENT_CACHE_MAX) enrichmentCache.clear();
  enrichmentCache.set(key, value);
  return value;
}

function queryTokenMatches(ex: ExerciseV2, token: string): boolean {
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

/**
 * Поиск по каталогу. Фильтры точные (регистронезависимые), мышьцы матчатся по
 * primary или secondary; query токенизируется, каждый токен должен найтись в
 * названии/инструкциях/мышцах (включая русские подписи)/категории/оборудовании.
 * Обогащённые фильтры (pattern/axialFree/lengthened/unilateral/sfrMin) идут после
 * базовых и считаются по getExerciseV2Enrichment (эвристика приложения).
 * limit по умолчанию 50, максимум 200 и считается по отфильтрованным записям.
 * Возвращает копии записей — мутация результата не портит внутренний кэш каталога.
 */
export function searchExerciseCatalogV2(filters: ExerciseV2Filters, catalog?: ExerciseV2[]): ExerciseV2[] {
  const list = resolveCatalog(catalog);
  const f: ExerciseV2Filters = filters && typeof filters === 'object' ? filters : {};
  const muscleKeys = resolveMuscleKeys(f.muscle);
  const equipmentKeys = resolveEquipmentKeys(f.equipment);
  const level = normOpt(f.level);
  const mechanic = normOpt(f.mechanic);
  const force = normOpt(f.force);
  const category = normOpt(f.category);
  const pattern = normOpt(f.pattern);
  const axialFree = f.axialFree === true;
  const lengthened = f.lengthened === true;
  const unilateral = f.unilateral === true;
  const sfrMinRaw = typeof f.sfrMin === 'number' && Number.isFinite(f.sfrMin) ? f.sfrMin : null;
  const needsEnrichment = pattern !== '' || axialFree || lengthened || unilateral || sfrMinRaw !== null;
  const query = typeof f.query === 'string' ? f.query.trim() : '';
  const tokens = query ? query.split(/\s+/).map(norm).filter(Boolean) : [];
  const limit = normalizeLimit(f.limit);
  const out: ExerciseV2[] = [];

  for (const ex of list) {
    if (out.length >= limit) break;
    if (muscleKeys.length > 0) {
      const muscles = [...ex.primary, ...ex.secondary].map(norm);
      if (!muscleKeys.some((key) => muscles.includes(key))) continue;
    }
    if (equipmentKeys.length > 0) {
      if (!ex.equipment || !equipmentKeys.includes(norm(ex.equipment))) continue;
    }
    if (level && normOpt(ex.level) !== level) continue;
    if (mechanic && normOpt(ex.mechanic) !== mechanic) continue;
    if (force && normOpt(ex.force) !== force) continue;
    if (category && normOpt(ex.category) !== category) continue;
    if (tokens.length > 0 && !tokens.every((token) => queryTokenMatches(ex, token))) continue;
    if (needsEnrichment) {
      const enrichment = getExerciseV2Enrichment(ex);
      if (pattern && enrichment.pattern !== pattern) continue;
      if (axialFree && enrichment.axialLoad) continue;
      if (lengthened && enrichment.resistanceProfile !== 'lengthened') continue;
      if (unilateral && !enrichment.unilateral) continue;
      if (sfrMinRaw !== null && (enrichment.sfr === null || enrichment.sfr < sfrMinRaw)) continue;
    }
    out.push(cloneExercise(ex));
  }
  return out;
}

function sortedUnique(values: Set<string>): string[] {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Статистика по каталогу: total и уникальные отсортированные мышцы/оборудование/уровни/категории. */
export function catalogV2Stats(catalog?: ExerciseV2[]): ExerciseV2Stats {
  const list = resolveCatalog(catalog);
  const muscles = new Set<string>();
  const equipment = new Set<string>();
  const levels = new Set<string>();
  const categories = new Set<string>();
  for (const ex of list) {
    for (const m of [...ex.primary, ...ex.secondary]) muscles.add(m);
    if (ex.equipment) equipment.add(ex.equipment);
    if (ex.level) levels.add(ex.level);
    if (ex.category) categories.add(ex.category);
  }
  return {
    total: list.length,
    muscles: sortedUnique(muscles),
    equipment: sortedUnique(equipment),
    levels: sortedUnique(levels),
    categories: sortedUnique(categories),
  };
}

/**
 * Альтернативы для упражнения: та же основная мышца ИЛИ тот же mechanic+category.
 * Ранжирование: больше общих основных мышц → то же оборудование → название.
 * Возвращает не более 6, без самого упражнения.
 */
export function exerciseV2Alternatives(id: string, catalog?: ExerciseV2[]): ExerciseV2[] {
  const list = resolveCatalog(catalog);
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key) return [];
  const self =
    list.find((e) => e.id === key) ??
    list.find((e) => e.id.toLowerCase() === key.toLowerCase()) ??
    list.find((e) => e.name.toLowerCase() === key.toLowerCase());
  if (!self) return [];

  const selfPrimary = new Set(self.primary.map(norm));
  const selfMechanic = normOpt(self.mechanic);
  const selfCategory = normOpt(self.category);
  const selfEquipment = normOpt(self.equipment);
  const ranked: { ex: ExerciseV2; sharedPrimary: number; sameEquipment: number }[] = [];

  for (const ex of list) {
    if (ex.id === self.id) continue;
    const otherPrimary = new Set(ex.primary.map(norm));
    let sharedPrimary = 0;
    for (const m of selfPrimary) {
      if (otherPrimary.has(m)) sharedPrimary += 1;
    }
    const sameMechanicCategory =
      selfMechanic !== '' &&
      selfCategory !== '' &&
      normOpt(ex.mechanic) === selfMechanic &&
      normOpt(ex.category) === selfCategory;
    if (sharedPrimary === 0 && !sameMechanicCategory) continue;
    const sameEquipment = selfEquipment !== '' && normOpt(ex.equipment) === selfEquipment ? 1 : 0;
    ranked.push({ ex, sharedPrimary, sameEquipment });
  }

  ranked.sort(
    (a, b) => b.sharedPrimary - a.sharedPrimary || b.sameEquipment - a.sameEquipment || compareByName(a.ex, b.ex),
  );
  return ranked.slice(0, MAX_ALTERNATIVES).map((r) => cloneExercise(r.ex));
}
