/**
 * combat.types.ts — типы для конструктора Единоборства (бокс/MMA/борьба/кик).
 * Только силовая часть зала. Внешняя нагрузка (тами/ринг) — через OutsideLoad.
 */

export type CombatDiscipline = 'boxing' | 'mma' | 'wrestling' | 'kickboxing' | 'general';
export type CombatGoal = 'power' | 'endurance' | 'maintenance' | 'camp' | 'weight_cut';
export type CombatLevel = 'beginner' | 'intermediate' | 'advanced' | 'enhanced';
export type CombatPhase =
  'accumulation' | 'transmutation' | 'realization' | 'gpp' | 'power' | 'taper' | 'deload' | 'conjugate';
export type CombatFightStyle = 'striker' | 'grappler' | 'hybrid';

/** C-P1-5: дисциплина-специфичный стиль/вариант (соревновательная практика). */
export type CombatStyleVariant =
  | 'kickboxing_full'
  | 'kickboxing_light'
  | 'kickboxing_point'
  | 'muay_thai'
  | 'wrestling_freestyle'
  | 'wrestling_greco'
  | 'bjj_gi'
  | 'bjj_nogi';

/** C-P1-4: объёмная цель/рампа/волна — планировочные правила, не медицинские нормы. */
export type CombatVolumeGoal = 'mev' | 'mav' | 'mrv';
export type CombatVolumeRamp = 'off' | 'linear' | 'step';
export type CombatVolumeWave = 'off' | 'weekly' | 'biweekly';

/** C-P2-1: стратегия прогрессии и тип разгрузки (планировочные пресеты). */
export type CombatProgressionStrategy = 'standard' | 'double' | 'wave' | 'block';
export type CombatDeloadType = 'standard' | 'pump' | 'neural' | 'full_rest' | 'mini';

/** C-P1-2: фаза ПЕД-контекста (только образовательная поправка объёма, без схем/доз). */
export type CombatPedPhase = 'on' | 'cruise' | 'pct' | 'off';

/** C-P1-1: происхождение плана — готовая программа или ручная генерация. */
export interface CombatSourceTemplate {
  id: string;
  mode: 'faithful' | 'adapted';
  notes?: string[];
}

export interface CombatPlanSource {
  kind: 'ready_template' | 'data';
  templateId?: string;
  templateName?: string;
  author?: string;
  mode?: 'faithful' | 'adapted';
  notes?: string[];
}

/** C-P1-6: персональная калибровка ориентиров объёма по группам (не норматив). */
export interface CombatMevCalibration {
  [group: string]: { mev: number; mav: number; mrv: number };
}

/** C-P2-6: запись журнала боёв/соревнований для напоминаний и синхронизации с годом. */
export interface CombatFightJournalEntry {
  id: string;
  date: string;
  name: string;
  discipline?: string;
  result?: string;
  weightKg?: number;
  notes?: string;
}

export interface CombatInput {
  discipline: CombatDiscipline;
  goal: CombatGoal;
  level: CombatLevel;
  weeks: number;
  daysPerWeek: number; // 2-4 зала (обычно 2-3 при внезальной 4-5×)
  // Профиль
  bodyweight?: number;
  sex?: 'male' | 'female';
  age?: number;
  equipment?: string[];
  /** G8: инвентарь зала (гриф/блины/гантели/гири/резинки) — шаг веса, не
   *  медицинская норма. `null`/undefined — прежний снап по классу снаряда и
   *  прежний id плана; в снимок/id попадает только при заданном инвентаре. */
  equipmentInventory?: import('./combat-inventory').CombatInventory | null;
  injuries?: any[];
  mobilityRestrictions?: string[];
  favoriteExercises?: string[];
  excludedExercises?: string[];
  // Весогонка (только camp/weight_cut)
  weightCutKg?: number; // кг к сгонке за цикл (legacy simple)
  weightCutProtocol?: import('./combat-weight-cut.engine').WeightCutProtocol | null;
  // Внешняя нагрузка
  outsideLoad?: import('../outside-load.engine').OutsideLoad | null;
  sparringLoad?: import('./combat-sparring.engine').SparringLoad | null;
  /** G3: чек-ин готовности на сегодня (структурно = CombatReadinessCheckin).
   *  Опционально: без поля план собирается байт-в-байт как раньше. */
  readiness?: {
    date: string;
    sleepHours: number;
    soreness010: number;
    energy010: number;
    stress010: number;
  };
  /** G2: фактический вес, вписанный в тестовую сессию (id → кг). Позволяет
   *  пересобрать план, не теряя уже введённый тест. */
  testWeekResults?: Record<string, number>;
  /** G10: неделя авто-делода (1..weeks) из триггеров мониторинга (ACWR/HRV/
   *  пропуски). Форсирует делод и сдвиг фаз ATR после неё; без поля план
   *  байт-в-байт прежний. */
  autoDeloadWeek?: number;
  /** G10: причины авто-делода — только для строки rationale, не нормативы. */
  autoDeloadReasons?: string[];
  /** G10: неделя авто-делода, уже применённая в прошлом плане. Пересборка
   *  сохраняет её как есть и не назначает новый делод в пределах 3 недель. */
  autoDeloadAppliedWeek?: number;
  /** G13: дневниковый факт по упражнению (верх диапазона при RIR<=2) — вход
   *  прогрессии; в снимок/id не попадает (как diaryTrendCB). */
  diaryFactProgress?: Record<
    string,
    { lastWeight: number; lastReps: number; lastRir: number; date: string; topOfRange: boolean }
  >;
  /** G13: база веса ДО мезо-бампа (id → кг) — чтобы кап +6% факта считался от
   *  исходной базы, а не от уже прогрессированного мезоциклом веса. */
  diaryFactBase?: Record<string, number>;
  /** G14: структурный блок «раунды/EMOM» в кондиции (без новых нормативов). */
  fightSim?: boolean;
  dupMode?: 'off' | 'power_endurance' | 'heavy_light' | 'conjugate';
  intensityTech?: 'none' | 'rest_pause' | 'myo_reps' | 'cluster' | 'contrast';
  // Методика и периодизация
  methodology?: 'compound_first' | 'pre_exhaust' | 'post_exhaust';
  periodizationModel?: 'atr_10' | 'linear_12' | 'conjugate' | 'camp_8' | 'linear';
  /** G11: режим «в сезоне» (между боями) — 1–2 зальные сессии/нед, объём ≤40%
   *  бюджета, без делода/тапера, вес рабочих недель. Не задан/`off` — прежнее
   *  поведение байт-в-байт. */
  seasonMode?: 'off' | 'in_season';
  /** G11: сколько зальных сессий оставить в неделю в сезоне (по умолчанию 2). */
  inSeasonSessions?: 1 | 2;
  conditioningMode?: 'auto' | 'off' | 'alactic' | 'lactic' | 'aerobic';
  fightDate?: string | null; // ISO date боя — для тапера
  taperWeeks?: number; // 1 | 2
  /** G2: тестовая неделя каждые N недель (0/undefined — выключено, старые планы
   *  остаются байт-в-байт: инъекция и разметка %1RM не запускаются). */
  testWeekEvery?: number;
  /** C-P1-6: сдвиг каденции тестовых недель для пересобранного остатка
   *  ((week + offset) % testWeekEvery === 0); 0/undefined — прежняя каденция. */
  testWeekOffset?: number;
  workMax?: Record<string, number> | null; // групповой (chest/back/quads etc)
  workMaxByExercise?: Record<string, number> | null; // точный
  startDate?: string | null; // для годового
  // Расширенные (ранее any)
  fightStyle?: CombatFightStyle;
  patternId?: string;
  avoidAxialLoad?: boolean;
  /** PRO-6: режим «меньше ударной нагрузки» — без прыжкового плио и медбол-слэма. */
  lowImpactMode?: boolean;
  previousPlanId?: string | null;
  // Recovery / PED
  peds?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: 'mild' | 'moderate' | 'heavy';
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  labMrvMultiplier?: number;
  calorieSurplus?: number;
  proteinPerKg?: number;
  // Мониторинг
  acwr?: { ratio: number; zone: 'optimal' | 'caution' | 'dangerous' | 'undertrained' } | null;
  velocityLossPct?: number | null;
  vbtHistory?: import('./combat-vbt.engine').VbtHistoryEntry[] | null;
  velocityLossPerLift?: Record<string, number> | null;
  // P3 безопасность: сотрясения за 12 мес + измеренная шея (cutoff 32.1кг / 3.71 N/кг, flex/ext 0.74)
  concussionHistory?: number;
  neckExtensionKg?: number;
  neckFlexExtRatio?: number;
  // P4 весовая категория (лимит кг) + P5: travel-режим + лютеиновая пометка
  weightClass?: string | null;
  weightClassLimitKg?: number | null;
  /** P1-23: свод правил категорий (uww/judo/sambo/bjj) — входит в id плана. */
  weightClassRuleset?: string | null;
  travelMode?: 'off' | 'hotel';
  lutealPhase?: boolean;
  /**
   * Э5.7: фаза менструального цикла из лога `he_cycle_log` (паритет с
   * планировщиком питания). Модуляция объёма/RIR только при sex==='female';
   * без фазы — байт-в-байт прежнее поведение.
   */
  cyclePhase?: 'follicular' | 'ovulation' | 'luteal' | 'menstrual' | null;
  // №4: уровень шеи из диагностики (1–4, переопределяет автовыбор) + слабая сторона
  neckLevelOverride?: number | null;
  weakSide?: 'left' | 'right' | null;
  /** P1-27: RTP начат и не завершён — hard spar запрещён, интенсивность RIR≥3. */
  rtpIncomplete?: boolean;
  /** Э5.4: длительность поединка (мин) — профиль энергосистем в rationale/интелидже. */
  fightMinutes?: number | null;
  /** C-P1-5: вариант стиля/правил дисциплины (кикбоксинг full/light/point, муай-тай, борьба вольная/греко, БЖЖ gi/no-gi). */
  styleVariant?: CombatStyleVariant | null;
  /** C-P1-4: объёмная стратегия. undefined — прежнее поведение (MAV-база + 4). */
  volumeGoal?: CombatVolumeGoal;
  volumeRamp?: CombatVolumeRamp;
  volumeWave?: CombatVolumeWave;
  /** C-P1-4: лимит длительности одной сессии (мин). undefined — без лимита. */
  maxSessionMinutes?: number | null;
  /** C-P2-1: стратегия прогрессии и тип разгрузочной недели. undefined — прежнее поведение. */
  progressionStrategy?: CombatProgressionStrategy;
  deloadType?: CombatDeloadType;
  /** C-P1-2: фаза ПЕД-контекста; pct/off отключают PED-надбавку объёма. */
  pedPhase?: CombatPedPhase;
  /** C-P1-1: происхождение из готовой программы (входит в id плана). */
  sourceTemplate?: CombatSourceTemplate;
  /** C-P1-6: персональная калибровка MEV/MAV/MRV (входит в id плана). */
  mevCalibration?: CombatMevCalibration | null;
  /** C-P1-6: недели в режиме отеля/поездки (1-based); undefined — весь план по travelMode. */
  travelWeeks?: number[] | null;
}

export interface CombatSet {
  reps: number;
  rir: number;
  weight: number;
  tempo?: string;
  restSeconds?: number;
  /** Длительность удержания (с) для изометрий/планок — reps при этом = 1 (P0-13). */
  holdSeconds?: number;
  /** G2: %1RM целым числом 30..110. Ставится только от РЕАЛЬНОГО якоря
   *  пользователя (workMaxByExercise/workMax); кг в `weight` остаются. */
  pct?: number;
  /** G15: целевая скорость штанги (м/с) — только при реальном `pct` и
   *  калибруемом движении; НЕ прескрипция по самочувствию. */
  targetVelocity?: number;
}

/** G5: пункт сессионной разминки. Это НЕ упражнение плана: не входит в сеты,
 *  бюджет сессии и объём, поэтому живёт отдельно от `exercises`. */
export interface CombatWarmupItem {
  id: string;
  label: string;
  sets: number;
  reps: number;
  note?: string;
}

/** G5: разминка сессии — уровень сессии, не список упражнений. */
export interface CombatWarmupBlock {
  /** Длительность блока, мин (3′ пульс + мобилити + активация). */
  min: number;
  /** Общая часть — фиксированный текст пульса. */
  general: string;
  mobility: CombatWarmupItem[];
  activation: CombatWarmupItem[];
}

export interface CombatExercise {
  id: string;
  name: string;
  group: string; // neck/traps/shoulders/chest/back/legs/arms/core/grip
  pattern: string; // horizontal_push/vertical_pull/squat/hinge/neck_flexion/grip etc
  role: 'primary' | 'accessory';
  character: 'тяж' | 'памп' | 'лёг';
  sets: number;
  reps: string;
  rir: number;
  weight: number;
  workSets: CombatSet[];
  warmupSets?: CombatSet[];
  tempo?: string;
  restSeconds?: number;
  /** G6: статус упражнения (делод/тапер/весогонка/конфликт/щадящий/замена).
   *  Техника больше не пишется сюда — см. `technique`. */
  comment?: string;
  /** G6: техника (подсказка по выполнению) — отдельно от статуса. */
  technique?: string;
  /** Длительность удержания (с), если упражнение изометрическое (P0-13). */
  holdSeconds?: number;
  /** G2: %1RM, общий для всех рабочих сетов (зеркало, когда pct у сетов совпадает). */
  pct?: number;
  /** G2: упражнение вставлено тестовой неделей — ждёт фактический вес, не выдуман. */
  provenanceSource?: 'combat-test-week';
}

export interface CombatSession {
  day: number;
  week: number;
  sessionTag: string; // upper_power / lower_power / full_conditioning / neck_grip etc
  character: 'тяж' | 'памп' | 'лёг';
  exercises: CombatExercise[];
  durationMin?: number;
  /** G5: сессионная разминка (прикрепляется финализатором; в сеты/бюджет не входит). */
  warmup?: CombatWarmupBlock;
}

export interface CombatWeek {
  week: number;
  phase: CombatPhase; // gpp / power / endurance / taper / deload / accumulation / transmutation / realization
  deload?: boolean;
  taper?: boolean;
  sessions: CombatSession[];
  totalSets?: number;
  totalTonnage?: number;
  outsideLoad?: number;
  /** G2: в неделю вставлена тестовая сессия (флаг для UI/печати). */
  testWeek?: boolean;
  /** G11: неделя в режиме «в сезоне» — намеренно низкий объём (1–2 сессии,
   *  ≤40% бюджета), это не делод/тапер. */
  inSeason?: boolean;
  /** G11: переходная неделя после боя (делод с объёмом ≤40% тапер-пика). */
  postFight?: boolean;
}

export interface CombatPlan {
  id: string;
  discipline: CombatDiscipline;
  goal: CombatGoal;
  level: CombatLevel;
  weeks: number;
  patternId: string;
  weeksData: CombatWeek[];
  outsideMetrics?: import('../outside-load.engine').OutsideLoadMetrics | null;
  /** PRO-6: сводка ударной нагрузки за цикл — БЕЗ порогов и гейтов (нет
   *  валидированной кумулятивной метрики для единоборств). */
  impactLoad?: { plyoSets: number; jumpSets: number; hardSparSessions: number; perWeek: number[] } | null;
  conditioning?: import('./combat-conditioning.engine').ConditioningPlan | null;
  validation?: { ok: boolean; warnings: string[]; errors: string[] };
  rationale: string[];
  report?: any;
  inputSnapshot?: CombatInput;
  /** C-P1-1: происхождение плана (шаблон/режим/заметки) — для UI, печати, JSON. */
  source?: CombatPlanSource;
  /** G3: чек-ин готовности уже применён — повторная финализация не режет план
   *  второй раз и не дублирует строку rationale. */
  readinessApplied?: boolean;
  version?: number;
}

export const COMBAT_LEVELS: CombatLevel[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];
export const COMBAT_DISCIPLINES: { id: CombatDiscipline; label: string; desc: string }[] = [
  { id: 'boxing', label: 'Бокс', desc: 'Удары руками, ноги — лёгкие, шея/кор/ротация' },
  { id: 'mma', label: 'ММА', desc: 'Удары + борьба + клинч, шея/хват/тяга' },
  { id: 'wrestling', label: 'Борьба', desc: 'Тяги/приседы унилатерально, шея/хват/спина' },
  { id: 'kickboxing', label: 'Кикбоксинг', desc: 'Ноги+кор ротация, шея, баланс' },
  { id: 'general', label: 'Общая', desc: 'Универсальная силовая для единоборств' },
];

export const COMBAT_GOALS: { id: CombatGoal; label: string; desc: string }[] = [
  { id: 'power', label: 'Взрывная сила', desc: 'Низкие повторы 3-6, RIR 2-3, взрывной темп' },
  { id: 'endurance', label: 'Силовая выносливость', desc: 'Средние 8-15, RIR 2-3, короткие отдыхи' },
  { id: 'maintenance', label: 'Поддержание', desc: 'Минимум 2×/нед, RIR 3-4, во время высокой внезальной' },
  { id: 'camp', label: 'Кэмп к бою', desc: 'Пик 4-8 нед: объём ↓ к бою, RIR ↑' },
  { id: 'weight_cut', label: 'Весогонка', desc: 'Дефицит + объём ×0.75, RIR 3-4, без отказа' },
];
