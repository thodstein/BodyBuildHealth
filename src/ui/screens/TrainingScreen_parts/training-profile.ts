/**
 * training-profile.ts — единый «Профиль тренированности».
 * Один источник реальных входных данных (ПМ, workMax, weakPoints, оборудование,
 * recovery/fatigue, дней/нед, вес тела), переиспользуемый ПЛ/ББ/ручным конструктором/калькуляторами.
 * Хранится в localStorage('he_training_profile').
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { getProfile, updateProfile, hasStoredProfile, getFreshInstallSettings } from '../../../core/profile-manager';

const KEY = 'he_training_profile';

export interface TrainingProfile {
  bodyWeight: number;
  goal: string;
  level: string;
  trainingYears: number;
  daysPerWeek: number;
  recovery: number; // 1-10
  fatigue: number; // 1-10
  sleepHours: number;
  stressLevel: number; // 1-10
  weakPoints: string[];
  equipment: string[];
  favoriteExercises: string[];
  excludedExercises: string[];
  avoidAxialLoad: boolean;
  pmSquat: number;
  pmBench: number;
  pmDead: number;
  workMax: Record<string, number>;
  loadStrategy: string;
  planMode: 'generic_split' | 'programs' | 'bb_cycle';
  bbCycleId: string;
  onCourse: boolean;
  courseIntensity: 'mild' | 'moderate' | 'heavy';
  trainingFocus?: 'strength' | 'hypertrophy' | 'endurance';
  bbPeds: string[];
  /** Дозы PED из шага «PED + вес». Раньше жили только в состоянии визарда
   *  и после F5 откатывались к дефолтам (500 мг AAS и т.д.). */
  pedDoses?: Record<string, number>;
  pharmaCoursesCount: number;
  monthsSinceLastCourse: number;
  totalYearsOnPharma: number;
  injuries: {
    muscle: string;
    from: string;
    to?: string;
    weightPct?: number;
    volumePct?: number;
    repsCap?: number;
    exclude?: boolean;
  }[];
  /** Ограничения мобильности (биомеханика): shoulder/hip/ankle/lower_back/wrist.
   *  Упражнения с ограниченным движением заменяются на безопасные альтернативы. */
  mobilityRestrictions?: string[];
  /** Набор пластин зала (шаг «Параметры»): округление рабочих весов под реальный
   *  инвентарь. Аудит 2026-11 (BB-22): жил только в состоянии компонента и
   *  сбрасывался на 'standard' после перезагрузки. */
  platePreset?: string;
  /** Целевой % жира для cut/recomp (шаг «Параметры»). Аудит 2026-11 (BB-22):
   *  ввод не сохранялся — после F5 поправка объёма считалась по канону пола,
   *  а не по цели пользователя. */
  targetBodyFat?: number;
  /** Способность к bodyweight-упражнениям: если не подтверждена — подтягивания
   *  не ставятся как primary (заменяются pulldown/машиной). */
  bodyweightCapability?: {
    pullUpsStrict?: number;
    chinUpsStrict?: number;
    dipsStrict?: number;
    pushUpsStrict?: number;
    weightedPullUpLoad?: number;
    assistedPullUpLoad?: number;
  };
}

export const DEFAULT_PROFILE: TrainingProfile = {
  bodyWeight: 80,
  goal: 'bulk',
  level: 'intermediate',
  trainingYears: 3,
  daysPerWeek: 4,
  recovery: 7,
  fatigue: 3,
  sleepHours: 7,
  stressLevel: 5,
  weakPoints: [],
  equipment: ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'],
  favoriteExercises: [],
  excludedExercises: [],
  avoidAxialLoad: false,
  pmSquat: 120,
  pmBench: 100,
  pmDead: 140,
  workMax: {
    chest: 100,
    back: 110,
    legs: 140,
    shoulders: 60,
    arms: 50,
    core: 60,
    quads: 140,
    hamstrings: 90,
    biceps: 50,
    triceps: 60,
    glutes: 160,
    calves: 120,
    abs: 60,
  },
  loadStrategy: 'double_progression',
  planMode: 'generic_split' as const,
  bbCycleId: '',
  onCourse: false,
  courseIntensity: 'moderate',
  bbPeds: [],
  pharmaCoursesCount: 0,
  monthsSinceLastCourse: 0,
  totalYearsOnPharma: 0,
  injuries: [],
  mobilityRestrictions: [],
  bodyweightCapability: undefined,
};

export function loadTrainingProfile(): TrainingProfile {
  // Legacy-снапшот читаем ДО веток: в нём лежат поля, которых нет в UnifiedSettings
  // (bbPeds/onCourse/planMode/injuries — их писал только saveTrainingProfile).
  let legacy: any = null;
  try {
    legacy = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    /* ignore */
  }
  // Сначала пытаемся прочитать из UnifiedSettings (новый путь).
  // На свежей установке he_profile_v2 ещё не сохранён — getProfile() отдаёт
  // seeded-демо-дефолты для движков; их нельзя показывать/писать как введённые,
  // поэтому используем только реальный профиль (плюс seed карточки тренера).
  const hasStored = hasStoredProfile();
  const freshSeed = !hasStored ? ((getFreshInstallSettings().personal || {}) as any) : null;
  try {
    const prof = getProfile();
    const s = (prof.settings || {}) as any;
    if (hasStored && s.training) {
      // Маппинг из UnifiedSettings → TrainingProfile (для backward-compat legacy consumer'ов)
      return {
        ...DEFAULT_PROFILE,
        bodyWeight: s.personal?.weight ?? DEFAULT_PROFILE.bodyWeight,
        goal: s.training?.primaryGoal ?? DEFAULT_PROFILE.goal,
        level: s.training?.level ?? DEFAULT_PROFILE.level,
        trainingYears: s.training?.experience ?? DEFAULT_PROFILE.trainingYears,
        daysPerWeek: s.training?.daysPerWeek ?? DEFAULT_PROFILE.daysPerWeek,
        recovery: s.training?.recovery ?? DEFAULT_PROFILE.recovery,
        fatigue: s.lifestyle?.fatigueLevel ?? DEFAULT_PROFILE.fatigue,
        sleepHours: s.lifestyle?.sleepHours ?? DEFAULT_PROFILE.sleepHours,
        stressLevel: s.lifestyle?.stressLevel ?? DEFAULT_PROFILE.stressLevel,
        weakPoints: s.training?.weakPoints ?? DEFAULT_PROFILE.weakPoints,
        favoriteExercises: (s.training as any).favoriteExercises ?? DEFAULT_PROFILE.favoriteExercises,
        excludedExercises: (s.training as any).excludedExercises ?? DEFAULT_PROFILE.excludedExercises,
        avoidAxialLoad: (s.training as any).avoidAxialLoad ?? DEFAULT_PROFILE.avoidAxialLoad,
        equipment: s.training?.equipment ?? DEFAULT_PROFILE.equipment,
        loadStrategy: (s.training as any).loadStrategy ?? DEFAULT_PROFILE.loadStrategy,
        bodyweightCapability: (s.training as any).bodyweightCapability ?? DEFAULT_PROFILE.bodyweightCapability,
        mobilityRestrictions: (s.training as any).mobilityRestrictions ?? DEFAULT_PROFILE.mobilityRestrictions,
        // Аудит 2026-11 (BB-22): параметры шага «Параметры», влияющие на план.
        platePreset: (s.training as any).platePreset ?? DEFAULT_PROFILE.platePreset,
        targetBodyFat: Number.isFinite((s.training as any).targetBodyFat)
          ? Number((s.training as any).targetBodyFat)
          : DEFAULT_PROFILE.targetBodyFat,
        pmSquat: s.training?.pmSquat ?? DEFAULT_PROFILE.pmSquat,
        pmBench: s.training?.pmBench ?? DEFAULT_PROFILE.pmBench,
        pmDead: s.training?.pmDeadlift ?? DEFAULT_PROFILE.pmDead,
        workMax: s.training?.workMax ?? DEFAULT_PROFILE.workMax,
        pharmaCoursesCount: s.pharma?.totalCycles ?? DEFAULT_PROFILE.pharmaCoursesCount,
        monthsSinceLastCourse: s.pharma?.monthsSinceLastCourse ?? DEFAULT_PROFILE.monthsSinceLastCourse,
        totalYearsOnPharma: s.pharma?.yearsOnGear ?? DEFAULT_PROFILE.totalYearsOnPharma,
        // Аудит 2026-11: эти поля объявлены в интерфейсе, но НЕ маппились —
        // после перезагрузки режим/программа/фарма/фокус сбрасывались, а MRV
        // терял курс-множитель (onCourse) примерно вдвое.
        planMode: (s.training as any).planMode ?? legacy?.planMode ?? DEFAULT_PROFILE.planMode,
        bbCycleId: (s.training as any).bbCycleId ?? legacy?.bbCycleId ?? DEFAULT_PROFILE.bbCycleId,
        onCourse: (s.training as any).onCourse ?? legacy?.onCourse ?? DEFAULT_PROFILE.onCourse,
        courseIntensity:
          (s.training as any).courseIntensity ?? legacy?.courseIntensity ?? DEFAULT_PROFILE.courseIntensity,
        trainingFocus: (s.training as any).trainingFocus ?? legacy?.trainingFocus,
        bbPeds: Array.isArray((s.training as any).bbPeds)
          ? (s.training as any).bbPeds
          : (legacy?.bbPeds ?? DEFAULT_PROFILE.bbPeds),
        pedDoses:
          (s.training as any).pedDoses && typeof (s.training as any).pedDoses === 'object'
            ? (s.training as any).pedDoses
            : legacy?.pedDoses && typeof legacy.pedDoses === 'object'
              ? legacy.pedDoses
              : undefined,
        // Травмы: явные записи BB-Auto (UnifiedSettings + legacy-ключ) приоритетнее
        // выведенных из профиля «Здоровье». Раньше health.injuries игнорировался,
        // и травма из профиля не влияла на план.
        injuries: mergeInjuries(
          Array.isArray((s.training as any).injuries) ? (s.training as any).injuries : [],
          Array.isArray(legacy?.injuries) ? legacy.injuries : [],
          healthInjuriesToTraining(s.health?.injuries),
        ),
      };
    }
  } catch {
    /* fallback к legacy */
  }
  // Fallback — старый путь через localStorage (+ seed веса из пространства атлета)
  if (legacy)
    return { ...DEFAULT_PROFILE, ...legacy, workMax: { ...DEFAULT_PROFILE.workMax, ...(legacy.workMax || {}) } };
  if (freshSeed && freshSeed.weight) return { ...DEFAULT_PROFILE, bodyWeight: freshSeed.weight };
  return { ...DEFAULT_PROFILE };
}

/** Локация травмы из профиля → каноническая мышца плана.
 *  Ключи: англ. (payload'ы других движков) И русские подписи из
 *  `core/constants.INJURY_LOCATIONS` — реальный источник формы «Здоровье».
 *  Без русских ключей конверсия молча возвращала [] (BB-07 не работал). */
const HEALTH_LOCATION_TO_MUSCLE: Record<string, string> = {
  // англ.
  knee: 'quads',
  knees: 'quads',
  quad: 'quads',
  quads: 'quads',
  hamstring: 'hamstrings',
  hamstrings: 'hamstrings',
  hip: 'glutes',
  glutes: 'glutes',
  ankle: 'calves',
  calf: 'calves',
  calves: 'calves',
  shoulder: 'shoulders',
  shoulders: 'shoulders',
  elbow: 'triceps',
  wrist: 'forearms',
  lower_back: 'lower_back',
  lowerback: 'lower_back',
  back: 'lower_back',
  neck: 'traps',
  traps: 'traps',
  chest: 'chest',
  pec: 'chest',
  biceps: 'biceps',
  triceps: 'triceps',
  adductor: 'adductors',
  groin: 'adductors',
  abs: 'abs',
  core: 'abs',
  // рус. (INJURY_LOCATIONS, после нормализации: lowercase + '_')
  плечо: 'shoulders',
  локоть: 'triceps',
  запястье: 'forearms',
  кисть: 'forearms',
  грудной_отдел: 'chest',
  поясница: 'lower_back',
  тазобедренный: 'glutes',
  колено: 'quads',
  голеностоп: 'calves',
  стопа: 'calves',
  шея: 'traps',
  предплечье: 'forearms',
  бицепс: 'biceps',
  трицепс: 'triceps',
  дельта: 'shoulders',
  трапеция: 'traps',
  широчайшие: 'back',
  пресс: 'abs',
  квадрицепс: 'quads',
  бицепс_бедра: 'hamstrings',
};

/** Травмы профиля «Здоровье» → Injury-формат BB (мягкая разгрузка, тяжёлые — исключение). */
function healthInjuriesToTraining(list: unknown): TrainingProfile['injuries'] {
  if (!Array.isArray(list)) return [];
  const out: TrainingProfile['injuries'] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as any;
    const locRaw = String(r.location || r.muscle || '')
      .toLowerCase()
      .trim();
    const loc = locRaw.replace(/\s+/g, '_');
    const muscle = HEALTH_LOCATION_TO_MUSCLE[loc];
    if (!muscle) continue;
    const pain = Number(r.painLevel);
    const limit = String(r.movementLimit || '').toLowerCase();
    const severe = limit === 'severe' || limit === 'full_restriction' || (Number.isFinite(pain) && pain >= 8);
    out.push({
      muscle,
      from: String(r.date || localIsoDate()),
      exclude: severe ? true : undefined,
      weightPct: severe ? 0 : 0.7,
      volumePct: severe ? 0 : 0.6,
    });
  }
  return out;
}

/** Слияние источников травм: первая запись по мышце побеждает (явные — раньше производных). */
function mergeInjuries(...lists: TrainingProfile['injuries'][]): TrainingProfile['injuries'] {
  const out: TrainingProfile['injuries'] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    for (const inj of list || []) {
      const key = String((inj as any)?.muscle || '').toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(inj);
    }
  }
  return out;
}

/**
 * На свежей установке вызовы вида `saveTrainingProfile({ ...loadTrainingProfile(), patch })`
 * несут в объекте весь DEFAULT_PROFILE (вес 80 / ПМ 120-100-140 / сон 7). Если
 * поле равно дефолту, его не пишем: после перезагрузки чтение всё равно даст
 * то же значение по умолчанию, а в he_profile_v2 не появятся «введённые» демо-числа.
 */
function stripUnchangedDefaults(p: TrainingProfile): TrainingProfile {
  const out: any = { ...p };
  const def = DEFAULT_PROFILE;
  if (out.bodyWeight === def.bodyWeight) delete out.bodyWeight;
  if (out.goal === def.goal) delete out.goal;
  if (out.level === def.level) delete out.level;
  if (out.trainingYears === def.trainingYears) delete out.trainingYears;
  if (out.daysPerWeek === def.daysPerWeek) delete out.daysPerWeek;
  if (out.recovery === def.recovery) delete out.recovery;
  if (out.fatigue === def.fatigue) delete out.fatigue;
  if (out.sleepHours === def.sleepHours) delete out.sleepHours;
  if (out.stressLevel === def.stressLevel) delete out.stressLevel;
  if (out.pmSquat === def.pmSquat) delete out.pmSquat;
  if (out.pmBench === def.pmBench) delete out.pmBench;
  if (out.pmDead === def.pmDead) delete out.pmDead;
  if (out.loadStrategy === def.loadStrategy) delete out.loadStrategy;
  if (out.planMode === def.planMode) delete out.planMode;
  if (out.courseIntensity === def.courseIntensity) delete out.courseIntensity;
  if (out.platePreset === def.platePreset) delete out.platePreset;
  if (out.avoidAxialLoad === def.avoidAxialLoad) delete out.avoidAxialLoad;
  if (out.onCourse === def.onCourse) delete out.onCourse;
  if (JSON.stringify(out.workMax) === JSON.stringify(def.workMax)) delete out.workMax;
  if (JSON.stringify(out.equipment) === JSON.stringify(def.equipment)) delete out.equipment;
  for (const k of [
    'weakPoints',
    'favoriteExercises',
    'excludedExercises',
    'mobilityRestrictions',
    'bbPeds',
    'injuries',
  ]) {
    if (Array.isArray(out[k]) && out[k].length === 0) delete out[k];
  }
  return out as TrainingProfile;
}

export function saveTrainingProfile(p: TrainingProfile): boolean {
  // Свежая установка: не тащим дефолтные числа/списки в хранилище.
  const src: TrainingProfile = hasStoredProfile() ? p : stripUnchangedDefaults(p);
  let legacyOk = false;
  try {
    localStorage.setItem(KEY, JSON.stringify(src));
    legacyOk = true;
  } catch {
    /* ignore */
  }
  // P1-fix (Aug 5): Sync в UnifiedSettings через updateProfile (а не напрямую через localStorage)
  // — чтобы сработали sectionVersions, notifyAll, useDataLink, useProfileSection.
  try {
    // Свежая установка: getProfile() для чтения отдаёт seeded-демо-дефолты
    // (30 лет / 70 кг / 15% жира / демо-ПМ) — их нельзя утаскивать в первую
    // запись. База — пустые настройки + реальные поля карточки тренера.
    const cur = hasStoredProfile() ? getProfile() : null;
    const next: any = JSON.parse(JSON.stringify(cur ? cur.settings || {} : getFreshInstallSettings()));
    if (!next.personal) next.personal = {};
    if (!next.training) next.training = {};
    if (!next.lifestyle) next.lifestyle = {};
    if (!next.pharma) next.pharma = {};
    if (src.bodyWeight) next.personal.weight = src.bodyWeight;
    if (src.goal) next.training.primaryGoal = src.goal as any;
    if (src.trainingFocus) next.training.trainingFocus = src.trainingFocus;
    if (src.level) next.training.level = src.level as any;
    if (src.trainingYears !== undefined) next.training.experience = src.trainingYears;
    if (src.daysPerWeek) next.training.daysPerWeek = src.daysPerWeek;
    if (src.recovery) next.training.recovery = src.recovery;
    if (src.fatigue !== undefined) next.lifestyle.fatigueLevel = src.fatigue;
    if (src.sleepHours) next.lifestyle.sleepHours = src.sleepHours;
    if (src.stressLevel) next.lifestyle.stressLevel = src.stressLevel;
    if (src.weakPoints) next.training.weakPoints = src.weakPoints;
    if (src.favoriteExercises !== undefined) (next.training as any).favoriteExercises = src.favoriteExercises;
    if (src.excludedExercises !== undefined) (next.training as any).excludedExercises = src.excludedExercises;
    if (src.avoidAxialLoad !== undefined) (next.training as any).avoidAxialLoad = src.avoidAxialLoad;
    if (src.equipment) next.training.equipment = src.equipment;
    // Аудит 2026-11: persist полей BB-режима (раньше жили только в legacy-ключе
    // и терялись при чтении UnifiedSettings после F5).
    if (src.planMode) (next.training as any).planMode = src.planMode;
    if (src.bbCycleId !== undefined) (next.training as any).bbCycleId = src.bbCycleId;
    if (src.onCourse !== undefined) (next.training as any).onCourse = !!src.onCourse;
    if (src.bbPeds !== undefined) (next.training as any).bbPeds = src.bbPeds;
    if (src.pedDoses && typeof src.pedDoses === 'object') (next.training as any).pedDoses = src.pedDoses;
    if (src.courseIntensity) (next.training as any).courseIntensity = src.courseIntensity;
    if (src.injuries) (next.training as any).injuries = src.injuries;
    if (src.loadStrategy) (next.training as any).loadStrategy = src.loadStrategy;
    if (src.bodyweightCapability) (next.training as any).bodyweightCapability = src.bodyweightCapability;
    if (src.mobilityRestrictions !== undefined) (next.training as any).mobilityRestrictions = src.mobilityRestrictions;
    // Аудит 2026-11 (BB-22): параметры шага «Параметры» пишем явно — иначе
    // очистка поля (% жира) оставляла старое значение в профиле навсегда.
    if (src.platePreset !== undefined) (next.training as any).platePreset = src.platePreset ?? 'standard';
    if (src.targetBodyFat !== undefined || hasStoredProfile()) {
      (next.training as any).targetBodyFat = Number.isFinite(src.targetBodyFat) ? src.targetBodyFat : undefined;
    }
    if (src.pmSquat) next.training.pmSquat = src.pmSquat;
    if (src.pmBench) next.training.pmBench = src.pmBench;
    if (src.pmDead) next.training.pmDeadlift = src.pmDead;
    if (src.workMax) next.training.workMax = { ...(next.training.workMax || {}), ...src.workMax };
    if (src.pharmaCoursesCount) next.pharma.totalCycles = src.pharmaCoursesCount;
    if (src.monthsSinceLastCourse) next.pharma.monthsSinceLastCourse = src.monthsSinceLastCourse;
    if (src.totalYearsOnPharma) next.pharma.yearsOnGear = src.totalYearsOnPharma;
    updateProfile({ settings: next });
    return legacyOk;
  } catch {
    /* silent */
    return false;
  }
}

/**
 * Проход 17: явный флаг «на курсе» для движков объёма.
 *
 * Список препаратов сильнее профильного флага: он и решает тир (MGF/IGF-1 —
 * пептиды, не курс). Флаг `true` работает как «курс без списка» — унаследованный
 * авто-пересчёт `onCourse = peds.length > 0` не должен возвращать IGF1 в курс.
 * Дефолт профиля — `false`, поэтому `false` здесь НЕ означает «фаза off»: фазу
 * off выражает пустой список препаратов (и прямой `onCourse:false` в движке).
 */
export function explicitOnCourseFor(
  prof: { onCourse?: boolean; bbPeds?: string[] } | null | undefined,
): boolean | undefined {
  if (!prof) return undefined;
  if (Array.isArray(prof.bbPeds) && prof.bbPeds.length > 0) return undefined;
  return prof.onCourse === true ? true : undefined;
}

/** Хук: [profile, update]. update(patch) сливает patch и сохраняет. */
export function useTrainingProfile(): [TrainingProfile, (patch: Partial<TrainingProfile>) => void] {
  const [profile, setProfile] = useState<TrainingProfile>(() => loadTrainingProfile());
  // Не сохраняем на монтировании: loadTrainingProfile() для чтения отдаёт
  // DEFAULT_PROFILE (демо-ПМ/вес/сон), и автосейв первого рендера утаскивал бы
  // эти числа в he_profile_v2 как введённые пользователем. Пишем только когда
  // профиль реально изменили (update создаёт новый объект).
  const lastSavedRef = useRef<TrainingProfile | null>(null);
  useEffect(() => {
    if (lastSavedRef.current === null) {
      lastSavedRef.current = profile;
      return;
    }
    if (lastSavedRef.current === profile) return;
    saveTrainingProfile(profile);
    lastSavedRef.current = profile;
  }, [profile]);
  const update = useCallback((patch: Partial<TrainingProfile>) => {
    setProfile((prev) => ({
      ...prev,
      ...patch,
      workMax: patch.workMax ? { ...prev.workMax, ...patch.workMax } : prev.workMax,
    }));
  }, []);
  return [profile, update];
}

export const EQUIPMENT_OPTIONS = [
  { id: 'barbell', label: 'Штанга' },
  { id: 'dumbbell', label: 'Гантели' },
  { id: 'machine', label: 'Тренажёр' },
  { id: 'cable', label: 'Блок' },
  { id: 'bodyweight', label: 'Свой вес' },
  { id: 'band', label: 'Резинка' },
  { id: 'kettlebell', label: 'Гиря' },
];

export const WEAK_GROUP_OPTIONS = [
  { id: 'chest', label: 'Грудь' },
  { id: 'back', label: 'Спина' },
  { id: 'legs', label: 'Ноги' },
  { id: 'quads', label: 'Квадрицепсы' },
  { id: 'hamstrings', label: 'Бицепс бедра' },
  { id: 'glutes', label: 'Ягодицы' },
  { id: 'shoulders', label: 'Плечи' },
  { id: 'arms', label: 'Руки' },
  { id: 'biceps', label: 'Бицепс' },
  { id: 'triceps', label: 'Трицепс' },
  { id: 'calves', label: 'Икры' },
  { id: 'traps', label: 'Трапеции' },
  { id: 'forearms', label: 'Предплечья' },
  { id: 'core', label: 'Кор' },
];
