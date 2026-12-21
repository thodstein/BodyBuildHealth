/**
 * strength-sport.types.ts — типы для конструктора Силовой экстрим / Тяжёлая атлетика.
 * Один конструктор, три режима: weightlifting (ТА-двоеборье), strongman, hybrid.
 * Только силовая часть зала — техника помоста/ивента вне фокуса, но объём учитываем.
 *
 * Волна 21 (F-7): контракт суперсетов — опциональное поле `StrengthSportExercise.supersetGroup`
 * (короткий id группы внутри сессии, `sg1`, `sg2`…; пустая/отсутствующая строка = не в суперсете;
 * обычно 2–4 упражнения, минимум 2). Поле локально для сессии (один id в разных сессиях
 * независим), переносится копиями/дублями/JSON и не влияет на totals/тоннаж. Движок правок —
 * `strength-sport-supersets.engine.ts`, валидация — `strength-sport-plan-validate.engine.ts`.
 */
import type { StrengthSportPlanSource } from './strength-sport-plan-source.engine';
import type { StrengthSportDecisionTrace } from './strength-sport-plan-explanations.engine';

export type StrengthSportMode = 'weightlifting' | 'strongman' | 'hybrid';
export type StrengthSportGoal = 'strength' | 'hypertrophy' | 'peaking' | 'technique' | 'maintenance';
export type StrengthSportLevel = 'beginner' | 'intermediate' | 'advanced' | 'enhanced';
export type StrengthSportPhase =
  'accumulation' | 'intensification' | 'integration' | 'peaking' | 'deload' | 'transition';

export interface StrengthSportWorkMax {
  snatch?: number;
  cleanJerk?: number;
  clean?: number;
  jerk?: number;
  frontSquat?: number;
  backSquat?: number;
  deadlift?: number;
  overheadPress?: number;
  logPress?: number;
  bench?: number;
  // Strongman event-specific max (PRO: отдельный ввод, не фоллбэк через deadlift)
  yokeWalk?: number;
  farmersWalk?: number;
  atlasStone?: number;
  axleDeadlift?: number;
  circusDbPress?: number;
  frameCarry?: number;
  husafellCarry?: number;
  sandbagLoad?: number;
  kegToss?: number;
  carDeadlift?: number;
  axlePress?: number;
  /** Вес покрышки (кг) — снаряд, а не прокси от приседа. Пусто = старый прокси. */
  tire?: number;
  /** Вес саней/волокуши (кг) — снаряд, а не прокси от становой. */
  sled?: number;
}

/** Чек-лист IWF L1: готовность новичка к полным рывку/толчку. */
export interface BeginnerReadinessInput {
  powerClean?: boolean;
  powerSnatch?: boolean;
  powerJerk?: boolean;
  snatchBalance?: boolean;
  overheadSquat?: boolean;
}
export interface BeginnerReadinessResult {
  assessed: boolean;
  unlocked: boolean;
  stage: 'power_only' | 'full';
  missing: string[];
  note: string;
}

/** Женский скрининг: только подсказки, без диагнозов и выдуманных порогов. */
export interface FemaleScreenInput {
  pelvicFloor?: boolean;
  kneePain?: boolean;
  shoulderPain?: boolean;
  wristPain?: boolean;
  menopause?: boolean;
}
export interface FemaleScreenResult {
  flags: string[];
  prompts: string[];
  note: string;
  source: string;
  /** Политика фаз менструального цикла: доказательств обязательных коррекций нет. */
  phasePolicy?: string;
  /** Скрининг железа (ферритин) — дозу назначает врач. */
  ironPrompt?: string;
  /** Контрацепция: влияние на силу/гипертрофию по мета-анализу. */
  contraceptionNote?: string;
}

/** Предупреждение чекера соотношений лифтов (мягкое, без автокоррекции). */
export interface StrengthSportLiftRatioWarning {
  id: string;
  label: string;
  value: number;
  band: [number, number];
  text: string;
  source: string;
}
/** Недельная сводка объёма/интенсивности (повторы классики, сеты, %-зоны). */
export interface StrengthSportVolumeWeek {
  week: number;
  phase: string;
  deload: boolean;
  snatchReps: number;
  cleanReps: number;
  jerkReps: number;
  squatSets: number;
  pullSets: number;
  totalSets: number;
  avgPct: number | null;
  pct70_80: number;
  pct80_90: number;
  pct90plus: number;
  exposures90: number;
}
export interface StrengthSportVolumeAudit {
  weeks: StrengthSportVolumeWeek[];
  highWeeks: number[];
  lowWeeks: number[];
  note: string;
}
/** Прогноз пика и шумовая полоса прогресса. */
export interface StrengthSportProgressForecast {
  projectedMax: StrengthSportWorkMax;
  totalRange: [number, number];
  noisePct: number;
  note: string;
  source: string;
}
export interface StrengthSportMastersInfo {
  ageGroup: string;
  frequencyCap: number;
  note: string;
  source: string;
  /** Типичные сессии/нед и часы/нед по данным практики masters (Huebner). */
  sessionsRange?: [number, number];
  weeklyHoursRange?: [number, number];
  /** Тейпер силовых видов: 5-9 дней, объём −40-45% (Winwood 2026, SR). */
  taperDaysRange?: [number, number];
  taperVolumeDropPct?: [number, number];
  /** Ориентир доли результата от 35 лет (Huebner 2019), не цель и не потолок. */
  expectedResultShare?: number;
  periodizationNote?: string;
}
export interface StrengthSportMockMeet {
  strategy: 'conservative' | 'balanced' | 'aggressive';
  /** Номер mock-недели-источника; undefined у fallback-проекции по ПМ. */
  week?: number;
  snatch: [number, number, number];
  cleanJerk: [number, number, number];
  total: number;
  warnings: string[];
  note: string;
  snatchWarmup?: Array<{ pct: number; weight: number; reps: number }>;
  cleanJerkWarmup?: Array<{ pct: number; weight: number; reps: number }>;
}
/**
 * TP-B-03: снимок готовности/безопасности для build path (JSON-примитивы).
 * `checked:false` — проверка не проводилась (честное предупреждение, не блок);
 * `stop`/`redFlags` — красный флаг/стоп: предупреждение, объём/вес не повышать;
 * `caution` — осторожный уровень (жёлтая боль/мягкий флаг/незамеренное утро).
 */
export interface StrengthSportReadinessSafety {
  checked?: boolean;
  stop?: boolean;
  caution?: boolean;
  redFlags?: boolean;
  note?: string;
}

export interface StrengthSportInput {
  mode: StrengthSportMode;
  goal: StrengthSportGoal;
  level: StrengthSportLevel;
  weeks: number;
  daysPerWeek: number; // 2-6
  /** Фактический максимум сессий/нед (для rolling 5-6); слайдер daysPerWeek не перезаписывает. */
  sessionsPerWeekActual?: number;
  workMax: StrengthSportWorkMax;
  // Готовность новичка (IWF L1) и женский скрининг — только подсказки/гейт, не диагноз.
  beginnerReadiness?: BeginnerReadinessInput;
  femaleScreen?: FemaleScreenInput;
  /**
   * Фазовый режим женского модуля. off (дефолт) — без коррекций (доказательств
   * обязательности нет); calendar — пользователь задаёт старт цикла и процент,
   * и приложение снижает объём в лютеиновых неделях. Это ПАРАМЕТР пользователя.
   */
  /** Заявленная IWF-категория (предел, кг): снимок/отчёты попыток (TaAuditCards); структуру плана не меняет. */
  wlCategoryKg?: number;
  femalePhaseMode?: 'off' | 'calendar' | 'symptoms';
  /** Первый день последней менструации (ISO) — якорь календаря. */
  femaleCycleStartDate?: string;
  /** Длина цикла, дней (21-35, дефолт 28). */
  femaleCycleLengthDays?: number;
  /** Снижение объёма в лютеиновой фазе, % (0-20, дефолт 0). */
  femaleLutealVolumePct?: number;
  /** Снижение объёма по самочувствию (режим symptoms), % (0-20, дефолт 0). */
  femaleSymptomVolumePct?: number;
  /** Балл последнего недельного чек-ина (1-5): триггер режима «по самочувствию». */
  checkinScore?: number;
  /**
   * TP-B-03: готовность/боль/красные флаги в build path (см. StrengthSportReadinessSafety).
   * Не передано — обратная совместимость (без лишних предупреждений); `{checked:false}` — честно «не проверялось».
   */
  readinessSafety?: StrengthSportReadinessSafety;
  /** Область волны: вся неделя / только классика / только аксессуары. */
  volumeWaveScope?: 'all' | 'classics' | 'accessories';
  /**
   * Покрышка фиксированной массы: вес = масса снаряда, прогрессия в повторах.
   * Влияет в builder (tire_flip, при workMax.tire > 0); путь A (шаблон) — фиксированный состав.
   */
  tireFixedMass?: boolean;
  /** Пользовательское снижение объёма для masters, % (0-20; норм в литературе нет). */
  mastersVolumePct?: number;
  // Заявленный entry total для 20-кг правила IWF (пусто = сумма ПМ).
  entryTotalKg?: number;
  /** Заявки от прогноза пика (forecast), иначе от текущего ПМ. */
  attemptsFromForecast?: boolean;
  /** Зона HRV из дневника/хаба (advisory в авторегуляции). */
  hrvZone?: string;
  // Профиль
  bodyweight?: number;
  sex?: 'male' | 'female';
  age?: number;
  trainingYears?: number;
  equipment?: string[]; // barbell/dumbbell/machine/cable/specialty (yoke/log/stone/sandbag)
  injuries?: Array<{ location?: string; type?: string; exclude?: boolean; severity?: string; mode?: string } | string>;
  mobilityRestrictions?: string[];
  favoriteExercises?: string[];
  excludedExercises?: string[];
  // Внешняя нагрузка (вне зала)
  outsideLoad?: import('../outside-load.engine').OutsideLoad | null;
  // Доп
  allowExotic?: boolean;
  avoidAxialLoad?: boolean;
  /** Только опции замены упражнений (strength-sport-exercise-replace); сборка/selection не читают. */
  bodyweightCapability?: { pullUpsStrict?: number; dipsStrict?: number };
  weakPoints?: string[];
  diagnosticLevel?: 'ok' | 'warn' | 'critical';
  focus?: 'snatch' | 'clean' | 'squat' | 'overhead' | 'carry' | 'stone' | null;
  dupMode?: 'off' | 'heavy_light' | 'wave';
  intensityTech?: 'none' | 'cluster';
  // Методика
  methodology?: 'compound_first' | 'pre_exhaust' | 'post_exhaust';
  // PED / recovery
  peds?: string[];
  /**
   * W6B: ПЭД-контекст UI (самооценка фазы/антидопинга) — для предупреждений в плане/печати.
   * На объём не влияет (mrvMult=1.00), дозы не назначаются; в inputSnapshotHash не входит.
   */
  pedContext?: { phase?: 'none' | 'on_cycle' | 'pct' | 'trt' | 'unknown'; contested?: boolean };
  pedDoses?: Record<string, number>;
  courseIntensity?: 'mild' | 'moderate' | 'heavy';
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  /**
   * Волна 2A (TP-B-12): история HRV (мс) снимком входа для recovery-множителя.
   * Builder не читает localStorage['he_hrv_log'] напрямую; UI/лог передаёт массив
   * (≥7 валидных значений → hrvReport readinessMult); <7/мусор → без коррекции.
   */
  hrvHistory?: number[];
  sleepHours?: number;
  stressLevel?: number;
  labMrvMultiplier?: number;
  calorieSurplus?: number;
  proteinPerKg?: number;
  patternId?: string;
  // Интернет-цикл ТА/стронга (ss-cycles): выбранный шаблон + режим сборки
  cycleId?: string; // id из SS_CYCLES, напр. 'ss-ta-general-8'
  cycleMode?: 'faithful' | 'adapt'; // faithful = дословно (дефолт), adapt = с гардами билдера
  cycleConsent?: boolean; // явное согласие на daily-max (болгарский)
  // P0-1 + P0-7: соревнование и авторегуляция
  competitionDate?: string;
  startDate?: string;
  acwr?: { ratio: number; zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous' } | null;
  velocityLossPct?: number; // P1 VBT: потеря скорости % (скаляр legacy)
  velocityHistory?: Record<string, number[]>; // P1 VBT: по 3 точки на лифт {yoke_walk:[1.1,1.0,0.85]}
  /**
   * @deprecated No-op для плана: движок поле не читает (legacy-совместимость снимков);
   * true/false дают одинаковый контент плана.
   */
  cardioSuggested?: boolean; // P2: zone2 подсказан
  taperWeeks?: number; // P3: тейпер недель перед стартом (1-2)
  /**
   * Амплитуда волны объёма в рабочих неделях, % (0 = выкл, 5-20 разумно).
   * Это ПАРАМЕТР пользователя, а не норма из литературы: модель приложения
   * чередует рабочие недели высокая / базовая / низкая (+A / 0 / −A).
   */
  volumeWavePct?: number;
  diaryTrend?: { lift: string; changePct: number }[] | null; // P3: e1RM тренд 28д
  // Весогонка (лайт для ТА/стронга)
  weightCutKg?: number;
  weightCutProtocolSS?: import('./strength-sport-weight-cut.engine').WeightCutProtocolSS | null;
  weightCutProtocol?: any;
  // Contest Packet PRO
  contest?: import('./strength-sport-contest.types').StrongmanContest | null;
  contestStrategy?: 'conservative' | 'balanced' | 'aggressive';
  /**
   * @deprecated No-op для плана: движок поле не читает (legacy-совместимость снимков);
   * true/false дают одинаковый контент плана.
   */
  useContestTaper?: boolean;
  // Planner PRO P1–P7 (опционально, дефолты = старое поведение)
  weightClass?: string; // '<80' | '<90' | '<105' | '105+' | 'open' (+ Ж-шкала), '' = авто
  rpeCap?: number; // P2: потолок топ-сингла (дефолт 9.5 в UI, undefined = выкл)
  deadliftGrip?: 'overhand' | 'straps' | 'mixed'; // P3: хват становой
  blockModel?: 'strong5' | 'toro4' | 'wave'; // P5: модель периодизации (дефолт strong5)
  autoDeload?: boolean; // P5: делоды 4/7/11 (дефолт вкл)
  conditioningDay?: boolean; // P5: отдельный cond_day (дефолт вкл)
  openerSingles?: boolean; // P7: opener-сингл 90% в последнюю неделю — только при явном true (конструктор включает; без флага байт-в-байт)
  /** Время сессий: утро/вечер (для календаря и подписи). */
  sessionTime?: 'morning' | 'evening';
  /**
   * TP-B-08: лимит длительности сессии, мин (UI-валидация 20..300, normal/pro).
   * Если оценка `12 × упражнений + 10` выше лимита — builder детерминированно сокращает
   * аксессуары/сеты (primary сохраняются; ниже минимума не режет, а предупреждает).
   * Пусто/undefined — без ограничения (поведение как раньше).
   */
  sessionDurationCapMin?: number;
  /**
   * Предпросмотр медли в конструкторе (до сборки): дистанция/cap применяются
   * к переноскам медли-дня. Раньше слайдеры жили только в UI и в план не доходили.
   */
  medleyPreview?: { distanceM?: number; timeCapS?: number } | null;
  /**
   * Волна 13: per-event значения слайдеров медли из конструктора (id стронг-ивента →
   * distanceM/timeCapS). Применяются к workSets упражнения с этим id (приоритетнее
   * medleyPreview для тех же полей); вход не мутируется.
   */
  medleyEvents?: Array<{ id: string; distanceM?: number; timeCapS?: number }> | null;
  /**
   * Волна 13: ключи workMax, реально введённые пользователем (в снапшоте плана — чтобы
   * после reload импорта/библиотеки не считать засеянные демо-значения «заданными ПМ»).
   */
  userWorkMaxKeys?: string[];
  /**
   * Волна 2A (TP-M-6, TWO-PATHS): ось глубины мастера «Быстрый/Обычный/Про» (UI-only).
   * Не влияет на контент плана, inputSnapshotHash и plan.id (исключается канонизацией);
   * legacy без поля = normal; мусор трактуется как normal. В печати/XLSX — строка «Режим мастера».
   */
  workMode?: 'quick' | 'normal' | 'pro';
}

export interface StrengthSportSet {
  reps: number;
  rir: number;
  weight: number;
  pct?: number; // % от ПМ движения
  /** Метка DUP-волны (тяж/сред/лёг или max/дин/реп) — pct теперь = вес/ПМ. */
  dupLabel?: string;
  tempo?: string;
  restSeconds?: number;
  distanceM?: number; // для carries: дистанция
  timeCapS?: number; // лимит времени для medley/AMRAP
}

export interface StrengthSportExercise {
  id: string;
  name: string;
  group: string; // olympic/legs/back/shoulders/strongman
  pattern: string; // snatch/clean/jerk/squat/hinge/vertical_push/carry etc
  role: 'primary' | 'accessory';
  character: 'тяж' | 'памп' | 'лёг';
  sets: number;
  reps: string; // "3x3" или "5"
  rir: number;
  weight: number;
  workSets: StrengthSportSet[];
  warmupSets?: StrengthSportSet[];
  tempo?: string;
  restSeconds?: number;
  comment?: string;
  isCompetitionLift?: boolean;
  /**
   * Волна 21 (F-7): id группы суперсета внутри сессии (`sg1`, `sg2`…; короткая строка,
   * сравнивается после trim). Отсутствие/пустая строка = упражнение не в суперсете.
   * Контракт: обычно 2–4 упражнения, минимум 2; один и тот же id в разных сессиях
   * независим (группа локальна для сессии); поле переносится копиями/дублями/JSON
   * (кроме копирования упражнения в другую сессию — там не копируется), не влияет
   * на totals/тоннаж. Валидатор предупреждает о группах <2 и >4 и нестроковом поле.
   */
  supersetGroup?: string;
}

export interface StrengthSportSession {
  day: number; // 1-индекс в неделе
  week: number;
  sessionTag: string; // snatch_day / clean_day / strength_day / overhead_day / event_day etc
  date?: string; // локальная дата сессии (YYYY-MM-DD), если задан startDate
  time?: 'morning' | 'evening'; // утро/вечер (из input.sessionTime)
  character: 'тяж' | 'памп' | 'лёг';
  focus?: string;
  exercises: StrengthSportExercise[];
  durationMin?: number;
  loadScore?: number;
}

export interface StrengthSportWeek {
  week: number;
  phase: StrengthSportPhase;
  /**
   * Волна 21 (F-8): пользовательское название блока/фазы (≤60 символов; UI/печать/ICS).
   * Не влияет на расчёты; валидатор предупреждает о нестроковом/слишком длинном значении.
   */
  phaseTitle?: string;
  /** Метка волны объёма для UI: высокая / базовая / низкая (только рабочие недели). */
  volumeTag?: 'high' | 'base' | 'low';
  deload?: boolean;
  taper?: boolean;
  sessions: StrengthSportSession[];
  totalSets?: number;
  totalTonnage?: number;
}

/** Тег доказательности для порога/рекомендации: источник, дизайн, уровень (см. strength-sport-evidence.ts). */
export interface StrengthSportEvidenceTag {
  source: string;
  design: string;
  level: 'high' | 'moderate' | 'low' | 'very_low' | 'expert' | 'heuristic';
  note?: string;
}
/** Слой авторегуляции: только советует, не меняет веса задним числом. */
export interface StrengthSportAutoregulationInfo {
  level: 'ok' | 'caution' | 'high';
  flags: string[];
  advice: string[];
  note: string;
  source: string;
  /** Теги доказательности по порогам (acwr/vbt/hrv/e1rm) — для UI/печати. */
  evidence?: Record<string, StrengthSportEvidenceTag>;
}
/**
 * Волна 22 (B-7): снимок пользовательских параметров проекционной mock-карточки ТА
 * (`mockMeet` без недели-источника, `mockMeetProjected === true`). derived сохраняет поля
 * при каждом обновлении проекции (в т.ч. при погасании в null) и использует их при
 * пересборке: `strategy`/`entryTotalKg` уходят в buildMockMeet (приоритетнее
 * inputSnapshot), `note` возвращается на карточку. Только JSON-сериализуемые примитивы.
 * Для явной mock-недели (`mockMeet.week != null`) meta не создаётся и не меняется.
 */
export interface StrengthSportMockMeetProjectedMeta {
  note?: string;
  strategy?: 'conservative' | 'balanced' | 'aggressive';
  entryTotalKg?: number;
}

/**
 * Волна 22 (B-7): снимок пользовательских параметров проекционной strongman-mock-карточки
 * (`strongmanMock` с week undefined, `strongmanMockProjected === true`). `eventIds` —
 * выбранные события проекции (строковые id в порядке карточки), `strategy`/`note`
 * передаются/возвращаются при пересборке. Только JSON-сериализуемые примитивы/массив строк.
 * Для явной mock-недели не создаётся и не меняется.
 */
export interface StrengthSportStrongmanMockProjectedMeta {
  note?: string;
  strategy?: 'conservative' | 'balanced' | 'aggressive';
  eventIds?: string[];
}

export interface StrengthSportPlan {
  id: string;
  mode: StrengthSportMode;
  goal: StrengthSportGoal;
  level: StrengthSportLevel;
  weeks: number;
  patternId: string;
  weeksData: StrengthSportWeek[];
  workMax: StrengthSportWorkMax;
  outsideMetrics?: import('../outside-load.engine').OutsideLoadMetrics | null;
  validation?: { ok: boolean; warnings: string[]; errors: string[] };
  /**
   * Волна 16: снимок предупреждений сборки/финализации (ratio/volume/taper/оборудование и т.п.).
   * `plan.validation` после `refreshStrengthSportDerived` — живая структурная проверка; этот список
   * не перезаписывается derived и используется гейтом прогрессии мезоцикла.
   */
  buildWarnings?: string[];
  /**
   * Волна 21 (B-8): снимок buildWarnings устарел после ручных правок плана (plan-edit
   * не перезаписывает снимок — инвариант волны 16). При true гейт мезоцикла игнорирует
   * снимок и считает живые validation.warnings; сборка/финализация обновляют снимок
   * и сбрасывают флаг в undefined.
   */
  buildWarningsStale?: boolean;
  rationale: string[];
  /**
   * Семьи/лифты, для которых ПМ не задан и вес взят из placeholder-фолбэка (60/80/100/120).
   * Пусто/undefined — все используемые в плане лифты имеют реальные ПМ.
   */
  usedPlaceholderWorkMax?: string[];
  volumeLandmarks?: any[];
  report?: any;
  // PRO-аудит (Nov 2026): соотношения, объём/интенсивность, прогноз, гейты.
  ratioWarnings?: StrengthSportLiftRatioWarning[];
  volumeAudit?: StrengthSportVolumeAudit;
  inolAudit?: import('./strength-sport-ta-inol.engine').StrengthSportInolAudit;
  forecast?: StrengthSportProgressForecast;
  readiness?: BeginnerReadinessResult;
  masters?: StrengthSportMastersInfo;
  female?: FemaleScreenResult;
  mockMeet?: StrengthSportMockMeet | null;
  /** Неделя-источник mock-старта; хранится отдельно, чтобы пережить временный mockMeet=null. */
  mockMeetWeek?: number;
  /**
   * Волна 21 (B-7): якорь проекционной mock-карточки ТА (buildMockMeet от ПМ, без недели).
   * true — карточка была построена как проекция; после погасания при обнулённых ПМ derived
   * пересоберёт её при появлении валидных ПМ. Для явной mock-недели не ставится
   * (её якорь — mockMeetWeek; у явной/generated карточки есть week).
   */
  mockMeetProjected?: boolean;
  /**
   * Волна 22 (B-7): пользовательские параметры проекционной mock-карточки ТА (переживают
   * погасание в null): note/strategy/entryTotalKg. Контракт — StrengthSportMockMeetProjectedMeta.
   */
  mockMeetProjectedMeta?: StrengthSportMockMeetProjectedMeta;
  /** IWF-warnings mock-старта; переживают временный mockMeet=null. */
  mockMeetWarnings?: string[];
  /** Стронг-mock: симуляция ивентов по факту mock-недели (не IWF 3+3). */
  strongmanMock?: import('./strength-sport-sm-mock.engine').StrengthSportStrongmanMock | null;
  /**
   * Волна 21 (B-7): якорь проекционной strongman-mock-карточки (buildStrongmanMock с
   * week undefined — проекция по ПМ, не факт недели). Аналогичен mockMeetProjected.
   */
  strongmanMockProjected?: boolean;
  /**
   * Волна 22 (B-7): пользовательские параметры проекционной strongman-mock-карточки
   * (note/strategy/eventIds), переживают погасание в null.
   */
  strongmanMockProjectedMeta?: StrengthSportStrongmanMockProjectedMeta;
  autoregulation?: StrengthSportAutoregulationInfo;
  attemptBasis?: 'current' | 'projected';
  wlMeetPlan?: import('./strength-sport-attempts.engine').WLMeetPlan | null;
  inputSnapshot?: StrengthSportInput;
  /**
   * Волна 2A (TP-C-01): происхождение плана (`StrengthSportPlanSource`).
   * `path: 'catalog'|'builder'`, `origin: 'template'|'adapted'|'builder'`, provenance/adaptations/
   * engineGenerated (путь A), `inputSnapshotHash` канонизированного входа (без planId/времени/workMode),
   * `generatedBy?: 'worker'|'sync'`, `derivedFrom` (дубль/копия/replan/мезоцикл).
   * Только JSON-сериализуемые примитивы/массивы. CSV (16 колонок) provenance не переносит:
   * legacy-план и импорт CSV → `source === undefined` («Происхождение не записано (старый план)»).
   * Валидируется `isPlanSourceShape` при импорте/миграции/сравнении.
   */
  source?: StrengthSportPlanSource;
  /** Недельный бюджет сетов, с которым собран план (PED/питание/восстановление). */
  weeklyBudget?: number;
  /**
   * TP-B-04 / W3B: детерминированная трассировка решений (недели/выбор упражнений/модификаторы).
   * Не влияет на контент плана; опциональна (legacy-план без trace → explanations дают dataGaps).
   */
  decisionTrace?: StrengthSportDecisionTrace;
}

export const STRENGTH_SPORT_LEVELS: StrengthSportLevel[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];
export const STRENGTH_SPORT_MODES: { id: StrengthSportMode; label: string; desc: string }[] = [
  { id: 'weightlifting', label: 'Тяжёлая атлетика', desc: 'Рывок / Толчок / Тяги / Приседы — классическое двоеборье' },
  { id: 'strongman', label: 'Силовой экстрим', desc: 'Лог / Фермер / Йок / Камни / Тяги — ивент-дни' },
  { id: 'hybrid', label: 'Гибрид', desc: 'Штанга + стронг-ивенты в зале (без спец. снарядов — замены)' },
];

export const STRENGTH_SPORT_GOALS: { id: StrengthSportGoal; label: string; desc: string }[] = [
  { id: 'strength', label: 'Сила', desc: 'Низкие повторы, высокий % ПМ, RIR 0-2' },
  { id: 'hypertrophy', label: 'Масса', desc: 'Средние повторы 6-12, RIR 1-3' },
  { id: 'technique', label: 'Техника', desc: 'Малые веса 50-70%, много подходов 1-3 повт, паузы' },
  { id: 'peaking', label: 'Пик', desc: 'Подводка к старту — объём ↓, интенсивность ↑' },
  { id: 'maintenance', label: 'Поддержание', desc: 'Минимум для сохранения при высокой внешней нагрузке' },
];
