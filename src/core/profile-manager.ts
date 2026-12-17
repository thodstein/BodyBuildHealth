import { UserRole, UserProfile, UnifiedSettings, getDefaultSettings } from './types';
import { useCallback, useSyncExternalStore } from 'react';
import { broadcastProfileChange } from './profile-events';
import { activeSpaceSeed } from './data-space';

const STORAGE_KEY = 'he_profile_v2';
const MIGRATED_FLAG = 'he_profile_migrated_v2';
const REMOVED_BIOSTACK_KEYS = [
  'he_biostack_stacks_v2',
  'he_biostack_active_idx',
  'he_biostack_active',
  'he_biostack_favorites',
  'he_biostack_gate_cache',
  'he_biostack_to_plan',
  'he_biostack_compliance',
  'he_biostack_start_date',
  'he_biostack_tab',
  'he_biostack_profile',
  'he_biostack_reminders',
];

function cleanupRemovedBioStackStorage(): void {
  try {
    for (const key of REMOVED_BIOSTACK_KEYS) localStorage.removeItem(key);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith('he_biostack_name_')) localStorage.removeItem(key);
    }
  } catch {}
}

/** Очистка легаси-ключей выполняется один раз за сессию (перебор ВСЕХ ключей localStorage дорогой). */
let bioStackCleanupDone = false;
function ensureBioStackCleanup(): void {
  if (bioStackCleanupDone) return;
  bioStackCleanupDone = true;
  cleanupRemovedBioStackStorage();
}

type ProfileListener = () => void;
const listeners: Set<ProfileListener> = new Set();

/* ── Версионирование для granular подписок ── */
let profileVersion = 0;
const sectionVersions: Record<string, number> = {
  personal: 0,
  training: 0,
  pharma: 0,
  health: 0,
  nutrition: 0,
  lifestyle: 0,
  system: 0,
  goals: 0,
  labs: 0,
  symptoms: 0,
};

export function onProfileChange(fn: ProfileListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyAll(changedSections?: string[]) {
  profileVersion++;
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
  // Триггерим event-bus — модули с onProfileSectionChange/onAnyProfileChange получают сигнал
  // Если передан changedSections — используем его (точные данные).
  // Иначе собираем все секции, у которых version > 0 (накопительно с последнего сброса).
  const changed =
    changedSections && changedSections.length > 0
      ? changedSections
      : (() => {
          const list: string[] = [];
          for (const sec of Object.keys(sectionVersions)) {
            if (sectionVersions[sec] > 0) list.push(sec);
          }
          return list;
        })();
  try {
    broadcastProfileChange(changed);
  } catch {}
}

export function getProfileVersion(): number {
  return profileVersion;
}
export function getSectionVersion(section: keyof UnifiedSettings): number {
  return sectionVersions[section] || 0;
}

/* ── Backward-compat: old flat paths → nested ── */
const FLAT_TO_NESTED: Record<string, string[]> = {
  age: ['personal', 'age'],
  weight: ['personal', 'weight'],
  height: ['personal', 'height'],
  sex: ['personal', 'sex'],
  bodyFat: ['personal', 'bodyFat'],
  bloodType: ['personal', 'bloodType'],
  emergencyName: ['personal', 'emergencyName'],
  emergencyPhone: ['personal', 'emergencyPhone'],
  sportType: ['training', 'sportType'],
  trainingExperience: ['training', 'experience'],
  trainingLevel: ['training', 'level'],
  workoutsPerWeek: ['training', 'daysPerWeek'],
  avgWorkoutMinutes: ['training', 'minutesPerSession'],
  primaryGoal: ['training', 'primaryGoal'],
  goal: ['training', 'primaryGoal'],
  weakPoints: ['training', 'weakPoints'],
  pmSquat: ['training', 'pmSquat'],
  pmBench: ['training', 'pmBench'],
  pmDead: ['training', 'pmDeadlift'],
  workMax: ['training', 'workMax'],
  equipment: ['training', 'equipment'],
  recovery: ['training', 'recovery'],
  motivation: ['training', 'motivation'],
  doms: ['training', 'doms'],
  phase: ['pharma', 'phase'],
  courseStartDate: ['pharma', 'courseStartDate'],
  pharmaExperience: ['pharma', 'experience'],
  totalCycles: ['pharma', 'totalCycles'],
  trainingCycleGoal: ['pharma', 'trainingCycleType'],
  cycleWeeks: ['pharma', 'trainingCycleWeeks'],
  previousCycles: ['pharma', 'previousCycles'],
  timeSinceLastCycle: ['pharma', 'timeSinceLastCycle'],
  yearsOnGear: ['pharma', 'yearsOnGear'],
  monthsSinceLastCourse: ['pharma', 'monthsSinceLastCourse'],
  hcgEnabled: ['pharma', 'hcgEnabled'],
  aiEnabled: ['pharma', 'aiEnabled'],
  chronicConditions: ['health', 'chronicConditions'],
  genetics: ['health', 'genetics'],
  injuries: ['health', 'injuries'],
  excludedSupplements: ['health', 'excludedSupplements'],
  excludedMeds: ['health', 'excludedMeds'],
  allergyNotes: ['health', 'drugAllergies'],
  drugAllergies: ['health', 'drugAllergies'],
  dietType: ['nutrition', 'dietType'],
  mealsPerDay: ['nutrition', 'mealsPerDay'],
  cookingSkill: ['nutrition', 'cookingSkill'],
  foodAllergies: ['nutrition', 'foodAllergies'],
  foodIntolerances: ['nutrition', 'foodIntolerances'],
  excludedFoods: ['nutrition', 'excludedFoods'],
  preferredFoods: ['nutrition', 'preferredFoods'],
  proteinPerKg: ['nutrition', 'proteinPerKg'],
  fiberG: ['nutrition', 'fiberG'],
  omega3G: ['nutrition', 'omega3G'],
  sodiumG: ['nutrition', 'sodiumG'],
  potassiumG: ['nutrition', 'potassiumG'],
  alcoholPerWeek: ['nutrition', 'alcoholPerWeek'],
  currentSupplements: ['nutrition', 'currentSupplements'],
  currentMedications: ['nutrition', 'currentMedications'],
  baselineSleepHours: ['lifestyle', 'sleepHours'],
  sleepHours: ['lifestyle', 'sleepHours'],
  baselineSleepQuality: ['lifestyle', 'sleepQuality'],
  sleepQuality: ['lifestyle', 'sleepQuality'],
  chronotype: ['lifestyle', 'chronotype'],
  bedtime: ['lifestyle', 'bedtime'],
  wakeTime: ['lifestyle', 'wakeTime'],
  baselineHrvRatio: ['lifestyle', 'baselineHrvRatio'],
  hrvRatio: ['lifestyle', 'baselineHrvRatio'],
  fatigueLevel: ['lifestyle', 'fatigueLevel'],
  baselineStressLevel: ['lifestyle', 'stressLevel'],
  stressLevel: ['lifestyle', 'stressLevel'],
  dailySteps: ['lifestyle', 'dailySteps'],
  dailyWaterLiters: ['lifestyle', 'dailyWaterLiters'],
  smoke: ['lifestyle', 'smoke'],
  activityLevel: ['lifestyle', 'activityLevel'],
  nightAwakenings: ['lifestyle', 'nightAwakenings'],
  mcRuns: ['system', 'mcRuns'],
  forceNoLabsPenalty: ['system', 'forceNoLabsPenalty'],
  preferredUnits: ['system', 'preferredUnits'],
  notificationsEnabled: ['system', 'notificationsEnabled'],
  privacyLevel: ['system', 'privacyLevel'],
  nutritionFactor: ['system', 'nutritionFactor'],
  trainingFactor: ['system', 'trainingFactor'],
  hasHIIT: ['system', 'hasHIIT'],
  volumeTonnes: ['system', 'volumeTonnes'],
  lissMinutesPerWeek: ['system', 'lissMinutesPerWeek'],
  targetWeight: ['system', 'targetWeight'],
  targetBodyFat: ['system', 'targetBodyFat'],
  email: ['system', 'email'],
  goalTimelineWeeks: ['system', 'goalTimelineWeeks'],
  secondaryGoals: ['system', 'secondaryGoals'],
};

const NESTED_SECTIONS = ['personal', 'training', 'pharma', 'health', 'nutrition', 'lifestyle', 'system'] as const;

function makeSettingsProxy(s: UnifiedSettings): UnifiedSettings {
  for (const sec of NESTED_SECTIONS) {
    if ((s as any)[sec] === undefined || (s as any)[sec] === null) {
      (s as any)[sec] = {};
    }
  }
  return new Proxy(s, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && FLAT_TO_NESTED[prop]) {
        const [section, field] = FLAT_TO_NESTED[prop];
        const sec = (target as any)[section];
        return sec !== undefined ? sec[field] : undefined;
      }
      return Reflect.get(target, prop, receiver);
    },
    set(target, prop, value, receiver) {
      if (typeof prop === 'string' && FLAT_TO_NESTED[prop]) {
        const [section, field] = FLAT_TO_NESTED[prop];
        const sec = (target as any)[section];
        if (sec !== undefined) {
          sec[field] = value;
          return true;
        }
      }
      return Reflect.set(target, prop, value, receiver);
    },
  }) as UnifiedSettings;
}

/** Поля-массивы, нормализуемые при чтении.
 *  health.injuries (InjuryRecord[]) и symptoms.recent (Record<string,...>) сюда
 *  НЕ входят: их форматы сложнее, принудительная замена на [] уничтожала бы
 *  легитимные записи; потребители сами проверяют Array.isArray/объект. */
const ARRAY_FIELDS: Record<string, string[]> = {
  health: ['chronicConditions', 'excludedSupplements', 'excludedMeds'],
  nutrition: [
    'foodAllergies',
    'foodIntolerances',
    'excludedFoods',
    'preferredFoods',
    'excludedCategories',
    'lockedFoods',
    'tasteProfile',
  ],
  training: ['weakPoints', 'equipment', 'daysOfWeek'],
};

/** string[]-поля, где легаси-строки хранились через запятую/точку с запятой. */
const CSV_ARRAY_FIELDS = new Set([
  'health.chronicConditions',
  'health.excludedSupplements',
  'health.excludedMeds',
  'nutrition.foodAllergies',
  'nutrition.foodIntolerances',
  'nutrition.excludedFoods',
  'nutrition.preferredFoods',
  'nutrition.excludedCategories',
  'nutrition.lockedFoods',
  'nutrition.tasteProfile',
  'training.weakPoints',
  'training.equipment',
]);

/** Union-поля: в типах string[], но планировщик/старые профили пишут туда
 *  объекты (foodIntolerances — Intolerances {lactose:true}, tasteProfile —
 *  TasteProfile {spicy:2}). Объект в них — легитимные данные, сохраняем. */
const OBJECT_TOLERANT_ARRAY_FIELDS = new Set(['nutrition.foodIntolerances', 'nutrition.tasteProfile']);

/** Числовые легаси-массивы (training.daysOfWeek): строки/JSON → number[]. */
const NUMBER_ARRAY_FIELDS = new Set(['training.daysOfWeek']);

/** Строка легаси-CSV → уникальные trim-токены (регистр дублей не важен, порядок сохраняем). */
function splitLegacyCsv(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,;\n]+/)) {
    const token = part.trim();
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
}

/** Массив строк → trim-строки без пустых и дублей (регистр дублей не важен). */
function normalizeStringTokens(list: unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const token = item.trim();
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
}

/** Массив daysOfWeek → конечные числа без дублей; нечисловые значения отбрасываем. */
function normalizeNumberTokens(list: unknown[]): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const item of list) {
    if (typeof item !== 'number' && typeof item !== 'string') continue;
    if (typeof item === 'string' && item.trim() === '') continue;
    const n = Number(item);
    if (!Number.isFinite(n) || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

/** Легаси-строка с JSON-массивом/объектом → распарсенное значение; undefined — не JSON. */
function tryParseLegacyJson(raw: string): unknown[] | Record<string, unknown> | undefined {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    /* битый JSON — ниже fallback на CSV для строковых списков */
  }
  return undefined;
}

function normalizeArrayFields(settings: any): void {
  if (!settings || typeof settings !== 'object') return;
  for (const [section, fields] of Object.entries(ARRAY_FIELDS)) {
    const sec = settings[section];
    if (!sec || typeof sec !== 'object') continue;
    for (const field of fields) {
      const key = `${section}.${field}`;
      const v = sec[field];
      if (v === undefined || v === null) continue;
      const isNumberArray = NUMBER_ARRAY_FIELDS.has(key);

      if (Array.isArray(v)) {
        // Уже массив. Числовое легаси-поле приводим к числам, если в нём не
        // только конечные числа; строковые массивы не трогаем.
        if (isNumberArray && !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
          sec[field] = normalizeNumberTokens(v);
        }
        continue;
      }

      if (typeof v === 'object') {
        // Объект (Record) легитимен только в union-полях; в строгих string[]
        // это порча (иначе .join/спред в потребителях падают) → [].
        if (!OBJECT_TOLERANT_ARRAY_FIELDS.has(key)) sec[field] = [];
        continue;
      }

      if (typeof v === 'string') {
        const parsed = tryParseLegacyJson(v);
        if (parsed !== undefined) {
          if (Array.isArray(parsed)) {
            sec[field] = isNumberArray ? normalizeNumberTokens(parsed) : normalizeStringTokens(parsed);
          } else if (OBJECT_TOLERANT_ARRAY_FIELDS.has(key)) {
            sec[field] = parsed;
          } else {
            sec[field] = [];
          }
          continue;
        }
        // Не JSON: CSV только для строковых списков, daysOfWeek — числа.
        if (isNumberArray) sec[field] = normalizeNumberTokens(splitLegacyCsv(v));
        else if (CSV_ARRAY_FIELDS.has(key)) sec[field] = splitLegacyCsv(v);
        else sec[field] = [];
        continue;
      }

      // Прочие примитивы (числа, булевы и т.п.) — не массив.
      sec[field] = [];
    }
  }
}

/** Есть ли реально сохранённый профиль (а не только seeded-дефолт для чтения). */
export function hasStoredProfile(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
}

/* Читает профиль из localStorage с backward-compat proxy для settings. */
export function getProfile(): UserProfile {
  try {
    ensureBioStackCleanup();
    const saved = localStorage.getItem(STORAGE_KEY);
    const p: UserProfile = saved ? JSON.parse(saved) : seededDefaultProfile();
    p.settings = makeSettingsProxy(p.settings);
    normalizeArrayFields(p.settings);
    return p;
  } catch {
    return seededDefaultProfile();
  }
}

/**
 * Пустой профиль для пространства данных. В домашнем пространстве это ровно
 * дефолт приложения (поведение не менялось). В пространстве атлета в пустой
 * профиль переносятся поля карточки тренера (имя, пол, возраст, рост, вес) —
 * тренер уже вводил их один раз, заставлять вводить снова глупо.
 * Переносятся ТОЛЬКО введённые значения: никаких «норм» и подстановок.
 */
function seededDefaultProfile(): UserProfile {
  const base = getDefaultProfile();
  const seed = activeSpaceSeed();
  if (!seed) return base;
  const personal = { ...base.settings.personal };
  if (seed.sex) personal.sex = seed.sex;
  if (seed.age !== undefined) personal.age = seed.age;
  if (seed.height !== undefined) personal.height = seed.height;
  if (seed.weight !== undefined) personal.weight = seed.weight;
  return {
    ...base,
    name: seed.name || base.name,
    settings: { ...base.settings, personal },
  } as UserProfile;
}

/**
 * База для записи, когда he_profile_v2 ещё не сохранён: настройки пустые,
 * чтобы первый ввод не утаскивал в хранилище демо-дефолты (30 лет / 70 кг / 15%).
 * Данные карточки тренера (activeSpaceSeed) — реальный ввод, их сохраняем.
 */
function minimalWriteProfile(): UserProfile {
  const base = seededDefaultProfile();
  const minimal: UserProfile = { ...base, settings: {} as UnifiedSettings };
  const seed = activeSpaceSeed();
  if (seed) {
    const personal: Record<string, any> = {};
    if (seed.sex) personal.sex = seed.sex;
    if (seed.age !== undefined) personal.age = seed.age;
    if (seed.height !== undefined) personal.height = seed.height;
    if (seed.weight !== undefined) personal.weight = seed.weight;
    if (Object.keys(personal).length > 0) minimal.settings = { personal } as UnifiedSettings;
  }
  return minimal;
}

/**
 * Стартовые секции для UI до первой записи he_profile_v2: только реальные поля
 * карточки тренера (activeSpaceSeed), без seeded-демо-дефолтов. В домашнем
 * пространстве это {} — честная пустая установка; в пространстве атлета — введённые
 * тренером имя/пол/возраст/рост/вес.
 */
export function getFreshInstallSettings(): Partial<UnifiedSettings> {
  const seed = activeSpaceSeed();
  if (!seed) return {};
  const personal: Record<string, any> = {};
  if (seed.sex) personal.sex = seed.sex;
  if (seed.age !== undefined) personal.age = seed.age;
  if (seed.height !== undefined) personal.height = seed.height;
  if (seed.weight !== undefined) personal.weight = seed.weight;
  return Object.keys(personal).length > 0 ? ({ personal } as Partial<UnifiedSettings>) : {};
}

/** Сырой сохранённый профиль для записи; при отсутствии/битом JSON — пустая база. */
function getWriteBaseProfile(): UserProfile {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const p = parsed as UserProfile;
          if (!p.settings || typeof p.settings !== 'object' || Array.isArray(p.settings)) {
            p.settings = {} as UnifiedSettings;
          }
          return p;
        }
      }
    }
  } catch {
    /* битый JSON — честно начинаем с пустой базы, а не с демо-дефолтов */
  }
  return minimalWriteProfile();
}

/* ── Кэш парсинга профиля: один JSON.parse на все подписки за один notify ── */
let parsedProfile: UserProfile | null = null;
let parsedProfileVersion = -1;
function getCachedProfile(): UserProfile {
  if (!parsedProfile || parsedProfileVersion !== profileVersion) {
    parsedProfile = getProfile();
    parsedProfileVersion = profileVersion;
  }
  return parsedProfile;
}

/**
 * Сохраняет профиль.
 * При первом сохранении после миграции (MIGRATED_FLAG есть) удаляет старые дублирующие хранилища.
 */
export function updateProfile(ctx: Partial<UserProfile>): UserProfile {
  const current = getWriteBaseProfile();
  const updated = { ...current, ...ctx };
  // Если обновляются только настройки — инкрементим только их версию
  if (ctx.settings) {
    const prev = (current.settings || {}) as any;
    const next = ctx.settings as any;
    for (const sec of Object.keys(sectionVersions)) {
      if (next[sec] !== undefined && next[sec] !== prev[sec]) {
        sectionVersions[sec]++;
      }
    }
  } else {
    // Без settings — инкрементим все (любое изменение профиля)
    for (const sec of Object.keys(sectionVersions)) sectionVersions[sec]++;
  }
  // Защита от QuotaExceededError: если localStorage переполнен — очищаем snapshots и пробуем снова.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError' || e?.code === 22) {
      try {
        clearSnapshots();
      } catch {}
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e2: any) {
        console.error('[updateProfile] QuotaExceeded after clearing snapshots:', e2);
        throw e2;
      }
    } else {
      throw e;
    }
  }
  // При первом сохранении после миграции — зачистка старых хранилищ
  if (localStorage.getItem(MIGRATED_FLAG) && !localStorage.getItem('he_profile_cleanup_done')) {
    try {
      localStorage.removeItem('he_training_profile');
    } catch {}
    try {
      localStorage.removeItem('he_autocalc_state');
    } catch {}
    try {
      localStorage.removeItem('he_biostack_profile');
    } catch {}
    localStorage.setItem('he_profile_cleanup_done', '1');
  }
  // Собираем список изменённых секций для broadcast
  const changedSections: string[] = [];
  if (ctx.settings) {
    const prev = (current.settings || {}) as any;
    const next = ctx.settings as any;
    for (const sec of Object.keys(sectionVersions)) {
      if (next[sec] !== undefined && next[sec] !== prev[sec]) {
        changedSections.push(sec);
      }
    }
  } else {
    // Без settings — все секции считаются изменёнными
    for (const sec of Object.keys(sectionVersions)) changedSections.push(sec);
  }
  notifyAll(changedSections);
  return updated;
}

/**
 * Точечное обновление одной секции настроек.
 * Не вызывает полный notifyAll — подписчики granular хуков получают обновления
 * через sectionVersions.
 */
export function updateSection<K extends keyof UnifiedSettings>(
  section: K,
  patch: Partial<UnifiedSettings[K]>,
): UserProfile {
  const current = getWriteBaseProfile();
  const currentSection = (current.settings as any)?.[section] || {};
  const updated = {
    ...current,
    settings: {
      ...(current.settings || {}),
      [section]: { ...currentSection, ...patch },
    },
  };
  sectionVersions[section]++;
  // Защита от QuotaExceededError
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError' || e?.code === 22) {
      try {
        clearSnapshots();
      } catch {}
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e2) {
        console.error('[updateSection] QuotaExceeded after clear:', e2);
        throw e2;
      }
    } else {
      throw e;
    }
  }
  notifyAll([section as string]);
  return updated;
}

/**
 * Snapshot профиля для undo.
 */
export interface ProfileSnapshot {
  version: number;
  timestamp: number;
  settings: UnifiedSettings;
  name?: string;
  role?: UserRole;
}

const SNAPSHOTS_KEY = 'he_profile_snapshots_v1';
const SNAPSHOTS_MAX = 10;

export function pushSnapshot(): void {
  try {
    const p = getWriteBaseProfile();
    const snap: ProfileSnapshot = {
      version: profileVersion,
      timestamp: Date.now(),
      settings: JSON.parse(JSON.stringify(p.settings)) as UnifiedSettings,
      name: p.name,
      role: p.role,
    };
    const existing = getSnapshots();
    existing.push(snap);
    if (existing.length > SNAPSHOTS_MAX) existing.shift();
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(existing));
    invalidateSnapshotsCountCache();
  } catch {}
}

export function getSnapshots(): ProfileSnapshot[] {
  try {
    return JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]');
  } catch {
    return [];
  }
}

/* Кэш количества снапшотов: чтение без JSON.parse на каждый notify (вызовы из UI-подписок). */
let snapshotsCountDirty = true;
let snapshotsCountCache = 0;
function invalidateSnapshotsCountCache(): void {
  snapshotsCountDirty = true;
}

/** Количество сохранённых снапшотов (с кэшем — без парсинга на каждый вызов). */
export function getSnapshotsCount(): number {
  if (snapshotsCountDirty) {
    snapshotsCountDirty = false;
    try {
      snapshotsCountCache = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]').length;
    } catch {
      snapshotsCountCache = 0;
    }
  }
  return snapshotsCountCache;
}
export function undoLastSnapshot(): boolean {
  const snaps = getSnapshots();
  if (snaps.length === 0) return false;
  const last = snaps[snaps.length - 1];
  try {
    const cur = getProfile();
    const restored: UserProfile = {
      ...cur,
      settings: last.settings,
      name: last.name ?? cur.name,
      role: last.role ?? cur.role,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(restored));
    // Снимок израсходован: без удаления повторный undo возвращал бы то же
    // состояние вместо шага назад по истории.
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snaps.slice(0, -1)));
    } catch {
      /* ignore */
    }
    // Сравниваем со старым состоянием — инкрементим только реально изменённые секции
    const prevSettings = (cur.settings || {}) as any;
    const nextSettings = (last.settings || {}) as any;
    for (const sec of Object.keys(sectionVersions)) {
      if (JSON.stringify(prevSettings[sec]) !== JSON.stringify(nextSettings[sec])) {
        sectionVersions[sec]++;
      }
    }
    // Сначала инвалидируем кэш счётчика: подписчики notifyAll должны видеть
    // уже после-undo количество снимков, а не значение до отката.
    invalidateSnapshotsCountCache();
    notifyAll();
    return true;
  } catch {
    return false;
  }
}

export function clearSnapshots(): void {
  try {
    localStorage.removeItem(SNAPSHOTS_KEY);
  } catch {}
  invalidateSnapshotsCountCache();
}

/** Только для тестов: сброс модульного состояния (версии секций, кэши снапшотов). */
export function _resetProfileModuleStateForTests(): void {
  profileVersion = 0;
  for (const sec of Object.keys(sectionVersions)) sectionVersions[sec] = 0;
  for (const k of Object.keys(sectionSnapshots)) delete sectionSnapshots[k];
  parsedProfile = null;
  parsedProfileVersion = -1;
  snapshotsCountDirty = true;
}

export function setRole(role: UserRole): void {
  const current = getWriteBaseProfile();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, role }));
  notifyAll();
}

function getDefaultProfile(): UserProfile {
  return {
    name: '',
    id: '',
    role: 'user',
    settings: getDefaultSettings(),
  };
}

export function useProfileRefresh(): UserProfile {
  const getSnapshot = useCallback(() => getCachedProfile(), []);
  return useSyncExternalStore(onProfileChange, getSnapshot);
}

/* ── Кэш снапшотов секций: секция перерисовывается ТОЛЬКО при изменении своей версии ── */
const sectionSnapshots: Record<string, { version: number; value: any; stored?: boolean }> = {};

/**
 * Granularный хук: подписка на одну секцию настроек.
 * Перерендеривается ТОЛЬКО при изменении этой секции (сравнение по sectionVersions),
 * снапшот кэшируется по ссылке — соседние секции не перерисовываются.
 * Исключение — переход «свежая установка → появился he_profile_v2»: до него
 * секция читалась из seeded-дефолтов, после записи другой секции должна
 * перечитаться из реального (пустого) профиля, иначе остаётся устаревшее 70 кг/30 лет.
 */
export function useProfileSection<K extends keyof UnifiedSettings>(
  section: K,
): [UnifiedSettings[K], (patch: Partial<UnifiedSettings[K]>) => void] {
  const getSnapshot = useCallback((): UnifiedSettings[K] => {
    const v = getSectionVersion(section);
    const stored = hasStoredProfile();
    const cached = sectionSnapshots[section as string];
    if (!cached || cached.version !== v || cached.stored !== stored) {
      const p = getCachedProfile();
      sectionSnapshots[section as string] = {
        version: v,
        stored,
        value: ((p.settings as any)[section] || {}) as UnifiedSettings[K],
      };
    }
    return sectionSnapshots[section as string].value;
  }, [section]);

  const value = useSyncExternalStore(onProfileChange, getSnapshot);

  const setter = useCallback(
    (patch: Partial<UnifiedSettings[K]>) => {
      updateSection(section, patch);
    },
    [section],
  );

  return [value, setter];
}

/**
 * Granularный хук: подписка на одно поле внутри секции.
 * Перерендеривается ТОЛЬКО при изменении этого поля.
 */
export function useProfileField<K extends keyof UnifiedSettings, F extends keyof UnifiedSettings[K]>(
  section: K,
  field: F,
): [UnifiedSettings[K][F], (v: UnifiedSettings[K][F]) => void] {
  const [sectionValue] = useProfileSection(section);
  const value = (sectionValue as any)[field];
  const setter = useCallback(
    (v: UnifiedSettings[K][F]) => {
      updateSection(section, { [field]: v } as any);
    },
    [section, field],
  );
  return [value, setter];
}
