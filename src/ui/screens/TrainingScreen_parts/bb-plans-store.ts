/**
 * bb-plans-store.ts — хранилище вариантов ББ-планов (мульти-планы + сравнение).
 * localStorage 'he_bb_plans' — массив {id, name, date, plan, params, metrics}.
 */

export interface SavedBBPlan {
  id: string;
  name: string;
  date: string;
  plan: any;
  params: {
    patternId: string;
    patternName: string;
    level: string;
    goal: string;
    weeks: number;
    volumeGoal: string;
    /** G1: сценарий входа в мезоцикл (standard/preloaded/flat). */
    volumeRamp?: 'standard' | 'preloaded' | 'flat';
    /** G1: волновой вход (накопление→интенсификация). */
    volumeWave?: boolean;
    peds: string[];
    pedDoses?: Record<string, number>;
    courseIntensity?: string;
    weakPoints: string[];
    focusGroup: string;
    intensityTechnique: string;
    loadStrategy: string;
    autoDeload: boolean;
    deloadType: string;
    trainingFocus?: 'strength' | 'hypertrophy' | 'endurance';
    methodology?: import('../../../engines/bb/bb-session-order.engine').SessionMethodology;
    /** Ручной оверрайд MGF/IGF1-фазы (auto = по стеку). */
    pedPhaseOverride?: 'auto' | 'proliferation' | 'differentiation';
    /** DC-лайт (Dante): ротация-3 + widowmaker + круиз-каденс. */
    dcMode?: boolean;
    equipment?: string[];
    specialization?: boolean;
    /** Расписание блоков специализации (сохранение/восстановление плана блоков). */
    specBlocks?: {
      id?: string;
      weekStart: number;
      weekEnd: number;
      targets: string[];
      tradeoff?: {
        mode: 'none' | 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor';
        donorMuscles: string[];
        preserveIndirect: true;
      };
    }[];
    daysPerWeek?: number;
    source?: 'cycle' | 'program';
    programId?: string;
    planMode: string;
    cycleId?: string;
    /** A/B-ротация паттернов (opt-in, generic-only). Дефолт выкл; legacy-варианты без поля = выкл. */
    abPatternRotation?: boolean;
    /** Packing-v2 заливка (opt-in, пилот back). Дефолт выкл; legacy-варианты без поля = выкл. */
    packingV2?: boolean;
    /** Pro-пресет методик (dc/fortitude/meadows) — макро-команда над DUP/суперсетами/схемой/DC. */
    proPreset?: string;
    /** Объёмный режим (high): цель MRV + буст объёма/капов. Дефолт standard. */
    trainingVolumeMode?: 'standard' | 'high';
    volumeScheme?: 'standard' | 'gvt' | 'fst7' | 'gironda';
    supersetMode?: 'none' | 'antagonist' | 'same_muscle' | 'giant';
    intensityLevel?: 'light' | 'moderate' | 'high';
    rotationMode?: 'forbid' | 'strict' | 'variety';
    calorieSurplus?: number;
    eccentricMult?: number;
    /** Особые режимы шага 2 (BFR/DC/Blast) — восстанавливаются при загрузке варианта. */
    bfrMode?: boolean;
    blastCruiseEnabled?: boolean;
    blastWeeks?: number;
    cruiseWeeks?: number;
    /** Набор пластин и уточнения состава тела. */
    platePreset?: string;
    targetBodyFat?: number;
    cycleDay?: number;
    /** Профили темпа, шаблон мезоцикла, бюджет времени, старт реабилитации, фаза курса и кастомный сплит. */
    tempoProfile?: string;
    mesoTemplate?: 'classic' | 'resensitization' | 'metabolite';
    maxSessionMinutes?: number;
    rehabWeekStart?: number;
    rehabMuscles?: string[];
    manualPedPhase?: 'auto' | 'on' | 'cruise' | 'pct' | 'off';
    customPattern?: any;
    bbAdaptMode?: string;
    autoSyncCourse?: boolean;
    dupMode?: string;
    dupMuscles?: string[];
    allowStrengthLifts?: boolean;
    autoRegOn?: boolean;
    labMultOverride?: number;
    recoveryOverride?: number;
  };
  metrics: {
    totalSets: number;
    avgRir: number;
    sessionsPerWeek: number;
    phases: string[];
    qualityScore: number;
    muscleCount: number;
    mrvMult: number;
    peakWeek?: number;
    peakDirectSets?: number;
    peakEffectiveSets?: number;
    maxSessionMinutes?: number;
    maxAxialCost?: number;
  };
}

const KEY = 'he_bb_plans';
const MAX_PLANS = 8;

export function loadSavedBBPlans(): SavedBBPlan[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(isSavedPlanShape).map(migrateSavedPlan) : [];
  } catch {
    return [];
  }
}

function isSavedPlanShape(value: any): boolean {
  return Boolean(
    value &&
    typeof value === 'object' &&
    value.plan &&
    typeof value.plan === 'object' &&
    Array.isArray(value.plan.weeks) &&
    value.plan.weeks.length > 0 &&
    value.plan.weeks.every(
      (week: any) => week && typeof week === 'object' && (!('sessions' in week) || Array.isArray(week.sessions)),
    ),
  );
}

function migrateSavedPlan(value: any): SavedBBPlan {
  const rawParams = value.params && typeof value.params === 'object' ? value.params : {};
  const planRamp = value.plan?.volumeRamp ?? value.plan?.inputSnapshot?.volumeRamp;
  const ramp = rawParams.volumeRamp ?? planRamp;
  const planWave = value.plan?.volumeWave === true || value.plan?.inputSnapshot?.volumeWave === true;
  const validFocus = ['strength', 'hypertrophy', 'endurance'].includes(rawParams.trainingFocus)
    ? rawParams.trainingFocus
    : undefined;
  const validMethodology = [
    'compound_first',
    'pre_exhaust',
    'post_exhaust',
    'mountain_dog',
    'fst7',
    'hyperemia',
    'hit_heavy_duty',
    'smh_lengthened',
    'myo_rep_match',
  ].includes(rawParams.methodology)
    ? rawParams.methodology
    : undefined;
  const validIntensityTechnique = [
    'auto',
    'rest_pause',
    'drop_set',
    'myo_reps',
    'pause_rep',
    'mechanical_drop',
    'negative',
    'twenty_ones',
    'none',
  ].includes(rawParams.intensityTechnique)
    ? rawParams.intensityTechnique
    : 'none';
  const validSource = rawParams.source === 'cycle' || rawParams.source === 'program' ? rawParams.source : undefined;
  const weeks = Number.isInteger(rawParams.weeks) && rawParams.weeks > 0 ? rawParams.weeks : value.plan.weeks.length;
  return {
    id: typeof value.id === 'string' && value.id ? value.id : `bbplan_legacy_${Date.now()}`,
    name: typeof value.name === 'string' && value.name ? value.name : 'BB-план',
    date: typeof value.date === 'string' ? value.date : '',
    plan: value.plan,
    params: {
      patternId: typeof rawParams.patternId === 'string' ? rawParams.patternId : '',
      patternName: rawParams.patternName || value.plan.pattern?.name || '',
      level: rawParams.level || value.plan.level || 'intermediate',
      goal: rawParams.goal || 'mass',
      weeks,
      volumeGoal: rawParams.volumeGoal || 'mav',
      // G1: сценарий входа в мезоцикл (legacy-варианты: params → план → standard).
      volumeRamp: ramp === 'preloaded' || ramp === 'flat' ? ramp : 'standard',
      volumeWave: rawParams.volumeWave === true || planWave ? true : undefined,
      peds: Array.isArray(rawParams.peds) ? rawParams.peds.filter((item: any) => typeof item === 'string') : [],
      pedDoses: rawParams.pedDoses && typeof rawParams.pedDoses === 'object' ? rawParams.pedDoses : undefined,
      courseIntensity: rawParams.courseIntensity,
      weakPoints: Array.isArray(rawParams.weakPoints)
        ? rawParams.weakPoints.filter((item: any) => typeof item === 'string')
        : [],
      focusGroup: typeof rawParams.focusGroup === 'string' ? rawParams.focusGroup : '',
      intensityTechnique: validIntensityTechnique,
      loadStrategy: typeof rawParams.loadStrategy === 'string' ? rawParams.loadStrategy : 'double_progression',
      autoDeload: Boolean(rawParams.autoDeload),
      deloadType: typeof rawParams.deloadType === 'string' ? rawParams.deloadType : 'pump',
      trainingFocus: validFocus,
      methodology: validMethodology,
      equipment: Array.isArray(rawParams.equipment)
        ? rawParams.equipment.filter((item: any) => typeof item === 'string')
        : undefined,
      specialization: rawParams.specialization == null ? undefined : Boolean(rawParams.specialization),
      daysPerWeek:
        Number.isInteger(rawParams.daysPerWeek) && rawParams.daysPerWeek > 0 ? rawParams.daysPerWeek : undefined,
      source: validSource,
      programId: typeof rawParams.programId === 'string' ? rawParams.programId : undefined,
      planMode: rawParams.planMode === 'programs' || rawParams.planMode === 'bb_cycle' ? 'programs' : 'generic_split',
      bbAdaptMode: rawParams.bbAdaptMode === 'faithful' || rawParams.bbAdaptMode === 'adapt' ? rawParams.bbAdaptMode : undefined,
      autoSyncCourse: typeof rawParams.autoSyncCourse === 'boolean' ? rawParams.autoSyncCourse : undefined,
      dupMode: ['full_dup', 'strength_hypertrophy', 'heavy_light'].includes(rawParams.dupMode) ? rawParams.dupMode : undefined,
      dupMuscles: Array.isArray(rawParams.dupMuscles) ? rawParams.dupMuscles.filter((m: any) => typeof m === 'string') : undefined,
      allowStrengthLifts: rawParams.allowStrengthLifts === true ? true : undefined,
      autoRegOn: typeof rawParams.autoRegOn === 'boolean' ? rawParams.autoRegOn : undefined,
      labMultOverride: Number.isFinite(rawParams.labMultOverride) ? Number(rawParams.labMultOverride) : undefined,
      recoveryOverride: Number.isFinite(rawParams.recoveryOverride) ? Number(rawParams.recoveryOverride) : undefined,
      cycleId: typeof rawParams.cycleId === 'string' ? rawParams.cycleId : undefined,
      abPatternRotation: rawParams.abPatternRotation === true ? true : undefined,
      packingV2: rawParams.packingV2 === true ? true : undefined,
      // Аудит «дубли шаг 1-2»: недостающие настройки вариантов (дефолты → undefined,
      // legacy-варианты без полей остаются undefined).
      proPreset:
        typeof rawParams.proPreset === 'string' && rawParams.proPreset !== 'none' ? rawParams.proPreset : undefined,
      trainingVolumeMode: rawParams.trainingVolumeMode === 'high' ? 'high' : undefined,
      volumeScheme: ['gvt', 'fst7', 'gironda'].includes(rawParams.volumeScheme) ? rawParams.volumeScheme : undefined,
      supersetMode: ['antagonist', 'same_muscle', 'giant'].includes(rawParams.supersetMode)
        ? rawParams.supersetMode
        : undefined,
      intensityLevel: ['light', 'high'].includes(rawParams.intensityLevel) ? rawParams.intensityLevel : undefined,
      rotationMode: ['forbid', 'strict'].includes(rawParams.rotationMode) ? rawParams.rotationMode : undefined,
      calorieSurplus:
        Number.isFinite(rawParams.calorieSurplus) && rawParams.calorieSurplus !== 0
          ? Number(rawParams.calorieSurplus)
          : undefined,
      eccentricMult:
        Number.isFinite(rawParams.eccentricMult) && rawParams.eccentricMult !== 1
          ? Number(rawParams.eccentricMult)
          : undefined,
      bfrMode: rawParams.bfrMode === true ? true : undefined,
      blastCruiseEnabled: rawParams.blastCruiseEnabled === true ? true : undefined,
      blastWeeks:
        Number.isInteger(rawParams.blastWeeks) && rawParams.blastWeeks !== 8 ? rawParams.blastWeeks : undefined,
      cruiseWeeks:
        Number.isInteger(rawParams.cruiseWeeks) && rawParams.cruiseWeeks !== 4 ? rawParams.cruiseWeeks : undefined,
      platePreset:
        typeof rawParams.platePreset === 'string' && rawParams.platePreset !== 'standard'
          ? rawParams.platePreset
          : undefined,
      targetBodyFat: Number.isFinite(rawParams.targetBodyFat) ? Number(rawParams.targetBodyFat) : undefined,
      cycleDay: Number.isFinite(rawParams.cycleDay) ? Number(rawParams.cycleDay) : undefined,
      tempoProfile:
        typeof rawParams.tempoProfile === 'string' && rawParams.tempoProfile !== 'auto'
          ? rawParams.tempoProfile
          : undefined,
      mesoTemplate: ['classic', 'resensitization', 'metabolite'].includes(rawParams.mesoTemplate)
        ? rawParams.mesoTemplate
        : undefined,
      maxSessionMinutes:
        Number.isFinite(rawParams.maxSessionMinutes) && Number(rawParams.maxSessionMinutes) > 0
          ? Number(rawParams.maxSessionMinutes)
          : undefined,
      rehabWeekStart:
        Number.isInteger(rawParams.rehabWeekStart) && Number(rawParams.rehabWeekStart) > 0
          ? Number(rawParams.rehabWeekStart)
          : undefined,
      rehabMuscles: Array.isArray(rawParams.rehabMuscles)
        ? rawParams.rehabMuscles.filter((item: any) => typeof item === 'string')
        : undefined,
      manualPedPhase: ['auto', 'on', 'cruise', 'pct', 'off'].includes(rawParams.manualPedPhase)
        ? rawParams.manualPedPhase
        : undefined,
      customPattern:
        rawParams.customPattern && typeof rawParams.customPattern === 'object' ? rawParams.customPattern : undefined,
      // 26.09.2026 (аудит): эти поля объявлены и восстанавливаются в конструкторе, но
      // migrateSavedPlan их ВЫБРАСЫВАЛ → при перезагрузке multi-block специализация
      // схлопывалась в один 5-нед блок, а DC-lite/фаза MGF-IGF1 терялись.
      pedPhaseOverride: ['auto', 'proliferation', 'differentiation'].includes(rawParams.pedPhaseOverride)
        ? rawParams.pedPhaseOverride
        : undefined,
      dcMode: rawParams.dcMode === true ? true : undefined,
      specBlocks: Array.isArray(rawParams.specBlocks)
        ? rawParams.specBlocks
            .filter((b: any) => b && Number.isFinite(b.weekStart) && Number.isFinite(b.weekEnd))
            .map((b: any) => ({
              id: typeof b.id === 'string' ? b.id : undefined,
              weekStart: Number(b.weekStart),
              weekEnd: Number(b.weekEnd),
              targets: Array.isArray(b.targets) ? b.targets.filter((t: any) => typeof t === 'string') : [],
              tradeoff:
                b.tradeoff && typeof b.tradeoff === 'object'
                  ? {
                      mode: ['none', 'reduce_direct_to_floor', 'remove_direct_when_indirect_covers_floor'].includes(
                        b.tradeoff.mode,
                      )
                        ? b.tradeoff.mode
                        : 'none',
                      donorMuscles: Array.isArray(b.tradeoff.donorMuscles)
                        ? b.tradeoff.donorMuscles.filter((d: any) => typeof d === 'string')
                        : [],
                      preserveIndirect: true as const,
                    }
                  : undefined,
            }))
        : undefined,
    },
    metrics: {
      totalSets: Number(value.metrics?.totalSets) || 0,
      avgRir: Number(value.metrics?.avgRir) || 0,
      sessionsPerWeek: Number(value.metrics?.sessionsPerWeek) || value.plan.pattern?.sessionsPerRotation || 0,
      phases: Array.isArray(value.metrics?.phases)
        ? value.metrics.phases.filter((item: any) => typeof item === 'string')
        : [],
      qualityScore: Number(value.metrics?.qualityScore) || 0,
      muscleCount: Number(value.metrics?.muscleCount) || 0,
      mrvMult: Number(value.metrics?.mrvMult) || 1,
      // 26.09.2026 (аудит): пик/время/осевые метрики терялись при миграции — таблица
      // сравнения вариантов после перезагрузки показывала «—».
      peakWeek: Number.isFinite(value.metrics?.peakWeek) ? Number(value.metrics.peakWeek) : undefined,
      peakDirectSets: Number.isFinite(value.metrics?.peakDirectSets) ? Number(value.metrics.peakDirectSets) : undefined,
      peakEffectiveSets: Number.isFinite(value.metrics?.peakEffectiveSets)
        ? Number(value.metrics.peakEffectiveSets)
        : undefined,
      maxSessionMinutes: Number.isFinite(value.metrics?.maxSessionMinutes)
        ? Number(value.metrics.maxSessionMinutes)
        : undefined,
      maxAxialCost: Number.isFinite(value.metrics?.maxAxialCost) ? Number(value.metrics.maxAxialCost) : undefined,
    },
  };
}

let lastBBPlansStoreError: string | null = null;
export function getLastBBPlansStoreError(): string | null {
  return lastBBPlansStoreError;
}

function persistBBPlans(updated: SavedBBPlan[]): SavedBBPlan[] {
  lastBBPlansStoreError = null;
  try {
    localStorage.setItem(KEY, JSON.stringify(updated));
    return updated;
  } catch (err: any) {
    const isQuota = err?.name === 'QuotaExceededError' || err?.code === 22 || /quota/i.test(String(err?.message || ''));
    if (isQuota && updated.length > 1) {
      // Попытка освободить место, удалив самый старый вариант
      for (let len = updated.length - 1; len >= 1; len--) {
        try {
          const trimmed = updated.slice(0, len);
          localStorage.setItem(KEY, JSON.stringify(trimmed));
          lastBBPlansStoreError =
            'Память хранилища почти заполнена: самые старые варианты удалены для сохранения нового.';
          return trimmed;
        } catch {
          /* try smaller */
        }
      }
    }
    lastBBPlansStoreError = isQuota
      ? 'Недостаточно места в локальном хранилище (QuotaExceededError) — удалите старые сохранённые планы.'
      : 'Не удалось сохранить вариант плана в хранилище.';
    return loadSavedBBPlans();
  }
}

let _planIdSeq = 0;

export function saveBBPlanVariant(
  name: string,
  plan: any,
  params: SavedBBPlan['params'],
  metrics: SavedBBPlan['metrics'],
): SavedBBPlan[] {
  const existing = loadSavedBBPlans();
  const entry: SavedBBPlan = {
    id: 'bbplan_' + Date.now() + '_' + (++_planIdSeq),
    name,
    date: new Date().toISOString(),
    plan,
    params,
    metrics,
  };
  const updated = [entry, ...existing].slice(0, MAX_PLANS);
  return persistBBPlans(updated);
}

export function renameBBPlanVariant(id: string, newName: string): SavedBBPlan[] {
  const trimmed = String(newName || '').trim();
  if (!trimmed) return loadSavedBBPlans();
  const existing = loadSavedBBPlans();
  const updated = existing.map((p) => (p.id === id ? { ...p, name: trimmed } : p));
  return persistBBPlans(updated);
}

export function deleteBBPlanVariant(id: string): SavedBBPlan[] {
  const existing = loadSavedBBPlans();
  const updated = existing.filter((p) => p.id !== id);
  return persistBBPlans(updated);
}

export function clearAllBBPlans(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
