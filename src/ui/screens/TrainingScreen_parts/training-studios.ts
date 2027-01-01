/** training-studios.ts — единый реестр студий зоны «Интеллект тренировки».
 *
 * Источник правды для:
 *  - 7 студий зоны (2 frozen: диагностика/биомеханика + 5 новых);
 *  - 22 раздела новых студий (5 + 2 + 3 + 4 + 8 «Здоровье»);
 *  - всех легаси-вкладок/алиасов (TrainingTab, nav.ts, нутритивные алиасы «Питания»);
 *  - ключевых слов поиска, видов спорта и ключей живых бейджей.
 *
 * Без React и без импорта тяжёлых модулей: файл можно безопасно тянуть из
 * навигации, дашборда, TrainingScreen и тестов.
 */
import type { TrainingTab } from './shared';

export type StudioId = 'diagnostic' | 'biomechanics' | 'load' | 'exercise' | 'joints' | 'recovery' | 'health';
export type NewStudioTab = 'load_studio' | 'exercise_studio' | 'joints_studio' | 'recovery_studio' | 'health_studio';
export type SportFilter = 'all' | 'bb' | 'pl' | 'wl' | 'arm' | 'sm';
export type LoadSectionId = 'intelligence' | 'strength' | 'volume' | 'quality' | 'periodization';
export type ExerciseSectionId = 'exercise' | 'tempo';
export type JointsSectionId = 'joints' | 'trigger_points' | 'movement';
export type RecoverySectionId = 'metabolic' | 'protein_kidney' | 'peri' | 'mix';
export type HealthSectionId = 'pulse' | 'labs' | 'body' | 'supps' | 'prevention' | 'dynamics' | 'visit' | 'devices';
export type StudioSectionId = LoadSectionId | ExerciseSectionId | JointsSectionId | RecoverySectionId | HealthSectionId;

export interface StudioSectionDef {
  /** Стабильный id раздела (внутри студии). */
  id: StudioSectionId;
  /** Короткая подпись в оглавлении/вкладках. */
  label: string;
  /** Английская подпись для EN-локали (fallback — label). */
  labelEn?: string;
  /** Имя монохромной иконки (не эмодзи-заголовок). */
  icon: string;
  /** Одна строка «что здесь решается». */
  desc: string;
  /** Английское описание для EN-локали (fallback — desc). */
  descEn?: string;
  /** Ключевые слова поиска (включая латиницу/аббревиатуры). */
  keywords: string[];
  /** Виды спорта, где раздел уместен. 'all' не используется — фильтр «Все» показывает всё. */
  sports: SportFilter[];
  /** Ключи readHubBadgeMap / новых сигналов для живых показаний. */
  badgeKeys: string[];
  /** Старый tab-id → уточнение режима/якоря (для resolveStudioTarget). */
  legacyModes: Record<string, { mode?: string; anchor?: string; focus?: string }>;
}

export interface StudioDef {
  id: StudioId;
  tab: TrainingTab;
  title: string;
  /** Английское название для EN-локали (fallback — title). */
  titleEn?: string;
  /** Монограмная/линейная иконка (строка-ключ для SVG). */
  icon: string;
  /** Одна строка типа студии. */
  typeLine: string;
  /** Английская строка типа студии для EN-локали (fallback — typeLine). */
  typeLineEn?: string;
  /** Подзаголовок/пояснение. */
  tagline: string;
  /** true — существующая студия, оболочка и файлы которой не меняются. */
  frozen?: true;
  sections: StudioSectionDef[];
  /** Все легаси-вкладки/алиасы, которые ведут в эту студию. */
  legacyTabs: string[];
}

export interface ResolvedStudioTarget {
  studio: StudioId;
  /** Каноническая вкладка зоны: новый *_studio или frozen-вкладка. */
  tab: TrainingTab;
  /** Раздел новой студии; undefined для frozen и для входа в студию без раздела. */
  section?: StudioSectionId;
  /** Режим внутреннего хаба (1rm/vbt/volume/tonnage/plates/designer/taper/splits/training/health). */
  initialMode?: string;
  /** Якорь секции UnifiedIntelligenceHub (load/autoreg/forecast/recovery). */
  initialAnchor?: string;
  /** Фокус раздела (pre/post для «До и после тренировки»). */
  focus?: string;
  /** true — цель — существующая frozen-студия (диагностика/биомеханика). */
  frozen?: boolean;
  /** Для frozen: оригинальный идентификатор режима (overview/bb/wl/sim/video/…). */
  frozenMode?: string;
}

export interface ResolvedStudioHub {
  studio: StudioId;
  section: StudioSectionId;
  initialMode?: string;
  initialAnchor?: string;
  focus?: string;
}

const NEW_STUDIO_TABS: NewStudioTab[] = [
  'load_studio',
  'exercise_studio',
  'joints_studio',
  'recovery_studio',
  'health_studio',
];

export function isNewStudioTab(tab: string): tab is NewStudioTab {
  return (NEW_STUDIO_TABS as string[]).includes(tab);
}

/** Разделы новых студий. Описание/алиасы — по мастер-плану (§4.2, §5). */
const LOAD_SECTIONS: StudioSectionDef[] = [
  {
    id: 'intelligence',
    label: 'Пульт',
    labelEn: 'Console',
    icon: 'pulse',
    desc: 'Нагрузка, восстановление, авторегуляция и прогноз — один вердикт на сегодня',
    keywords: [
      'пульт',
      'нагрузка',
      'acwr',
      'остро-хронический',
      'монотонность',
      'strain',
      'srpe',
      'rpe',
      'восстановление',
      'готовность',
      'readiness',
      'hrv',
      'сон',
      'doms',
      'при',
      'pri',
      'rir',
      'авторегуляция',
      'прогноз',
      'что-если',
      'what-if',
      'усталость',
      'fatigue',
      'перегруз',
      'недельный разбор',
      'чек-ин',
      'checkin',
      'возврат после перерыва',
      'layoff',
      'heatmap',
      'календарь нагрузки',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['intelligence_hub', 'strength_analysis'],
    legacyModes: {
      intelligence_hub: {},
      load_management: { anchor: 'load' },
      load_safety: { anchor: 'load' },
      rir_calibration: { anchor: 'autoreg' },
      pri_reppat: { anchor: 'autoreg' },
      tools_hub: { anchor: 'autoreg' },
      readiness_forecast: { anchor: 'forecast' },
      rir_forecast_hub: { anchor: 'forecast' },
      calc_fatigue: { anchor: 'recovery' },
    },
  },
  {
    id: 'strength',
    label: 'Сила',
    labelEn: 'Strength',
    icon: 'strength',
    desc: '1RM, VBT, относительная сила, нормативы, DOTS/симметрия и слабые точки',
    keywords: [
      'сила',
      '1rm',
      '1пм',
      'e1rm',
      'vbt',
      'скорость',
      'относительная сила',
      'relative strength',
      'нормативы',
      'pl_norms',
      'dots',
      'wilks',
      'ipf gl',
      'симметрия',
      'symmetry',
      'weak points',
      'слабые точки',
      'strength score',
      'openpowerlifting',
      'opl',
      'pr',
      'рекорд',
      'веха',
      'структурный баланс',
      'ratios',
      'аналитика силы',
      'vbt-зоны',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['strength_analysis'],
    legacyModes: {
      strength_analysis: { mode: '1rm' },
      calc_1rm: { mode: '1rm' },
      calc_vbt: { mode: 'vbt' },
      rel_strength: { mode: 'relstrength' },
      pl_norms: { mode: 'norms' },
      strength: { mode: 'analytics' },
    },
  },
  {
    id: 'volume',
    label: 'Объём',
    labelEn: 'Volume',
    icon: 'volume',
    desc: 'MEV/MAV/MRV, дробный объём, журнал подходов, тоннаж, INOL и блины',
    keywords: [
      'объём',
      'объем',
      'mev',
      'mav',
      'mrv',
      'дробный объём',
      'fractional volume',
      'тоннаж',
      'tonnage',
      'кпш',
      'уои',
      'inol',
      'прилепин',
      'prilepin',
      'подходы',
      'сеты',
      'повторы',
      'карта мышц',
      'body map',
      'sra',
      'восстановление мышц',
      'блины',
      'плиты',
      'гриф',
      'калькулятор блинов',
      'прогрессия',
      'progression',
      'multigym',
      'мульти-зал',
      'разминка',
      'warm-up',
      'import тренировок',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['volume_hub'],
    legacyModes: {
      volume_hub: { mode: 'volume' },
      volume: { mode: 'volume' },
      calc_mrv: { mode: 'volume' },
      tonnage: { mode: 'tonnage' },
      calc_plates: { mode: 'plates' },
    },
  },
  {
    id: 'quality',
    label: 'Качество',
    labelEn: 'Quality',
    icon: 'quality',
    desc: 'Оценка программы 0–100: покрытие паттернов, баланс, риск, авто-исправления',
    keywords: [
      'качество',
      'quality',
      'оценка программы',
      'аудит',
      'audit',
      'паттерны',
      'squat',
      'hinge',
      'push',
      'pull',
      'баланс',
      'push/pull',
      'частота',
      'sfr',
      'авто-исправление',
      'auto-fix',
      'сравнение программ',
      'quality score',
      'диагностика программы',
      'перегруз',
      'недогруз',
    ],
    sports: ['bb', 'pl'],
    badgeKeys: ['quality_hub'],
    legacyModes: {
      quality_hub: {},
      calc_quality: {},
      quality_diagnostics: {},
      quality_joint_hub: {},
    },
  },
  {
    id: 'periodization',
    label: 'Периодизация',
    labelEn: 'Periodization',
    icon: 'calendar',
    desc: 'Дизайнер циклов, прогрессия правил, трекер, делод, тейпер и сплиты',
    keywords: [
      'периодизация',
      'periodization',
      'дизайнер',
      'designer',
      'прогрессия',
      'progression',
      'правила',
      'rules',
      'liftover',
      'diet',
      'трекер',
      'tracker',
      'микроциклы',
      'microcycle',
      'делод',
      'deload',
      'тейпер',
      'taper',
      'пик',
      'peaking',
      'сплиты',
      'split',
      'ротация',
      'rotation',
      'библиотека программ',
      'program library',
      'соревнование',
      'попытки',
      'attempts',
      'шаринг программ',
    ],
    sports: ['bb', 'pl', 'wl', 'sm'],
    badgeKeys: ['periodization_taper_hub'],
    legacyModes: {
      periodization_taper_hub: { mode: 'designer' },
      periodization_hub: { mode: 'designer' },
      taper_planner: { mode: 'taper' },
      calc_taper: { mode: 'taper' },
      peaking: { mode: 'taper' },
      split_gen: { mode: 'splits' },
    },
  },
];

const EXERCISE_SECTIONS: StudioSectionDef[] = [
  {
    id: 'exercise',
    label: 'Упражнение',
    labelEn: 'Exercise',
    icon: 'dumbbell',
    desc: 'Каталог, досье упражнения, техника, прескрипция и умные замены',
    keywords: [
      'упражнение',
      'exercise',
      'каталог',
      'catalog',
      'досье',
      'техника',
      'technique',
      'замена',
      'substitute',
      'альтернатива',
      'прескрипция',
      'prescription',
      'вес',
      'weight picker',
      'сравнение',
      'compare',
      'мышцы',
      'оборудование',
      'инвентарь',
      'sfr',
      'растяжение',
      'унилатеральные',
      'история упражнения',
      'рекорды упражнения',
      'free-exercise-db',
      'custom exercise',
      'свои упражнения',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['exercise_lab'],
    legacyModes: { exercise_lab: {} },
  },
  {
    id: 'tempo',
    label: 'Темп',
    labelEn: 'Tempo',
    icon: 'metronome',
    desc: 'Темп 4 фаз, TUT, пресеты, метроном и фазовые подсказки',
    keywords: [
      'темп',
      'tempo',
      'tut',
      'эксцентрика',
      'eccentric',
      'концентрика',
      'concentric',
      'пауза',
      'pause',
      'метроном',
      'metronome',
      'bpm',
      'пресеты темпа',
      '4-1-1-0',
      '3-1-1-0',
      'время под нагрузкой',
    ],
    sports: ['bb', 'pl'],
    badgeKeys: ['tempo_hub'],
    legacyModes: { tempo_hub: {}, tempo: {} },
  },
];

const JOINTS_SECTIONS: StudioSectionDef[] = [
  {
    id: 'joints',
    label: 'Суставы и ортопедия',
    labelEn: 'Joints & ortho',
    icon: 'joint',
    desc: 'JSI, риск, нагрузка на сустав, прехаб, FMS, дневник боли и протоколы',
    keywords: [
      'суставы',
      'сустав',
      'ортопедия',
      'jsi',
      'joint',
      'риск',
      'колено',
      'плечо',
      'локоть',
      'тазобедренный',
      'голеностоп',
      'спина',
      'поясница',
      'боль',
      'pain',
      'травма',
      'injury',
      'прехаб',
      'prehab',
      'реабилитация',
      'rehab',
      'fms',
      'мобильность',
      'mobility',
      'rom',
      'амплитуда',
      'дневник симптомов',
      'протокол',
      'protocol',
      'тесты',
      'ретест',
      'отчёт врачу',
      'красные флаги',
      'red flags',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['joints_ortho'],
    legacyModes: { joints_ortho: {}, joint_health: {} },
  },
  {
    id: 'trigger_points',
    label: 'Триггерные точки',
    labelEn: 'Trigger points',
    icon: 'target',
    desc: 'Миофасциальная боль: где болит → мышцы-кандидаты, проверка, дневник, гайды, наука и упражнения',
    descEn: 'Myofascial pain: where it hurts → candidate muscles, check, diary, guides, research and exercises',
    keywords: [
      'триггерные точки',
      'триггерная точка',
      'триггер',
      'триггеры',
      'миофасциальная боль',
      'миофасциальный',
      'myofascial',
      'trigger point',
      'trigger points',
      'отражённая боль',
      'отраженная боль',
      'referred pain',
      'спазм',
      'зажим',
      'где болит',
      'мышечная боль',
      'мышцы',
      'taut band',
      'пальпация',
      'red flags',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['trigger_points'],
    legacyModes: { trigger_points: {} },
  },
  {
    id: 'movement',
    label: 'Движение',
    labelEn: 'Movement',
    icon: 'move',
    desc: '3D-анализ движения по видео (OpenCap-подход): углы, повторы, симметрия — эвристика по позе',
    descEn: 'Video-based movement analysis (OpenCap approach): angles, reps, symmetry — pose heuristics',
    keywords: [
      'движение',
      'анализ движения',
      'походка',
      'ходьба',
      'приседание',
      'присед',
      'прыжок',
      'симметрия',
      'углы',
      'видео',
      'gait',
      'squat',
      'jump',
      'video',
      'opencap',
      'mediapipe',
      'movement',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['movement'],
    legacyModes: { movement: {} },
  },
];

const RECOVERY_SECTIONS: StudioSectionDef[] = [
  {
    id: 'metabolic',
    label: 'Метаболика',
    labelEn: 'Metabolic',
    icon: 'flame',
    desc: '16 режимов: энергия, тело и вода, питание, здоровье — на живых данных',
    keywords: [
      'метаболика',
      'metabolic',
      'метаболизм',
      'tdee',
      'bmr',
      'bmi',
      'имт',
      'вода',
      'гидратация',
      'hydration',
      'пот',
      'sweat',
      'жир',
      'body fat',
      'кбжу',
      'kbju',
      'калории',
      'белок',
      'алкоголь',
      'алкоголь',
      'ea',
      'энергетическая доступность',
      'кортизол',
      'щитовидка',
      'metabolic syndrome',
      'tyg',
      'анализы',
      'адаптивные цели',
      'недельный чек-ин',
      'замеры',
      'фото прогресса',
      'микронутриенты',
      'витамины',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['metabolic_hub'],
    legacyModes: { metabolic_hub: {} },
  },
  {
    id: 'protein_kidney',
    label: 'Белок и почки',
    labelEn: 'Protein & kidneys',
    icon: 'kidney',
    desc: 'Потолок белка по СКФ/альбуминурии (KDIGO) и переносимости, история и what-if',
    keywords: [
      'белок',
      'protein',
      'почки',
      'kidney',
      'скф',
      'gfr',
      'egfr',
      'ckd-epi',
      'cyp',
      'цистатин',
      'мочевина',
      'urea',
      'креатинин',
      'creatinine',
      'моча',
      'уам',
      'uacr',
      'альбуминурия',
      'протеинурия',
      'kdigo',
      'rsl',
      'потолок белка',
      'protein cap',
      'почечная нагрузка',
      'гемодиализ',
      'вода и осмолярность',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['protein_kidney'],
    legacyModes: {
      protein_kidney: {},
      proteinkidney: {},
      kidney: {},
    },
  },
  {
    id: 'peri',
    label: 'До и после тренировки',
    labelEn: 'Pre & post workout',
    icon: 'clock',
    desc: 'Симметричная пара «До/После» и «Во время»: углеводы и белок вокруг сессии',
    keywords: [
      'до тренировки',
      'после тренировки',
      'peri',
      'peri-workout',
      'periworkout',
      'предтренировочный',
      'посттренировочный',
      'preworkout',
      'postworkout',
      'углеводы',
      'белок',
      'еда',
      'приём пищи',
      'тайминг',
      'timing',
      'гликоген',
      'восстановление',
      'электролиты',
      'кофеин',
      'caffeine',
      'жидкость',
      'подсказки еды',
      'добавки',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['periSync', 'periPreCarbG', 'periPostCarbG', 'periPostProteinG'],
    legacyModes: {
      peri: {},
      peri_workout: {},
      preworkout: { focus: 'pre' },
      postworkout: { focus: 'post' },
    },
  },
  {
    id: 'mix',
    label: 'Миксы',
    labelEn: 'Mixes',
    icon: 'flask',
    desc: 'Предтренировочные миксы (Памп/Выносливость/Сила/Фокус) и пресеты здоровья',
    keywords: [
      'миксы',
      'микс',
      'mix',
      'mix_hub',
      'предтренировочный комплекс',
      'pre-workout',
      'preworkout',
      'кофеин',
      'бета-аланин',
      'цитруллин',
      'креатин',
      'памп',
      'выносливость',
      'фокус',
      'пресеты здоровья',
      'стек',
      'добавки',
      'supplements',
      'безопасность',
      'safety',
      'дозы',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['mix_hub'],
    legacyModes: {
      mix_hub: { mode: 'training' },
      training_mix_hub: { mode: 'training' },
      mix_presets: { mode: 'health' },
    },
  },
];

/** 7-я студия «Здоровье» — 5 разделов волны 1 (P1–P5, L1–L3/L5–L7, B1/B3/B7, S5, Pr1/Pr2/Pr4) + 3 раздела волны 2–3 (D1–D4, V1–V3, W1–W3). */
const HEALTH_SECTIONS: StudioSectionDef[] = [
  {
    id: 'pulse',
    label: 'Пульт',
    labelEn: 'Pulse',
    icon: 'activity',
    desc: 'Индекс здоровья, статусы 8 систем организма, «что изменилось» и «что делать» на живых данных',
    descEn: 'Health score, statuses of 8 body systems, “what changed” and “what to do” on live data',
    keywords: [
      'пульт',
      'пульс',
      'pulse',
      'здоровье',
      'health',
      'индекс здоровья',
      'health score',
      'статусы систем',
      'системы организма',
      'что изменилось',
      'что делать',
      'действия',
      'линза аас',
      'health lens',
      'сводка здоровья',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_hub'],
    legacyModes: { health_hub: {}, health_pulse: {}, health_summary: {}, summary: {} },
  },
  {
    id: 'labs',
    label: 'Анализы',
    labelEn: 'Labs',
    icon: 'file',
    desc: 'Панели со статусом и дельтой, план добора, скоры и индексы — полный экран анализов внутри студии',
    descEn: 'Panels with status and delta, retest plan, scores and indices — the full labs screen inside the studio',
    keywords: [
      'анализы',
      'labs',
      'bloodwork',
      'кровь',
      'панели',
      'биохимия',
      'оак',
      'липиды',
      'печень',
      'почки',
      'гормоны',
      'ттг',
      'ферритин',
      'глюкоза',
      'гликированный',
      'план добора',
      'анализы по курсу',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_labs'],
    legacyModes: { health_labs: {}, health_bloodwork: {} },
  },
  {
    id: 'body',
    label: 'Тело и боль',
    labelEn: 'Body & pain',
    icon: 'heart',
    desc: 'Карта боли 2D (спереди/сзади), динамика зон за 7/30 дней и дневник здоровья',
    descEn: '2D pain map (front/back), zone dynamics over 7/30 days and the health diary',
    keywords: [
      'тело',
      'боль',
      'body',
      'pain',
      'карта боли',
      'карта тела',
      'body map',
      'где болит',
      'суставы',
      'мышцы',
      'спина',
      'колено',
      'плечо',
      'локоть',
      'тазобедренный',
      'динамика боли',
      'дневник здоровья',
      'симптомы',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_body'],
    legacyModes: { health_body: {}, health_pain_map: {}, pain_map: {} },
  },
  {
    id: 'supps',
    label: 'БАД и препараты',
    labelEn: 'Supplements',
    icon: 'pill',
    desc: 'Точечные расчёты поддержки: биодоступность, доза, синергия, тайминг, аналоги, паспорт вещества',
    descEn: 'Targeted support calculations: bioavailability, dose, synergy, timing, analogues, substance passport',
    keywords: [
      'бад',
      'препараты',
      'добавки',
      'supps',
      'supplements',
      'биодоступность',
      'доза',
      'дозировка',
      'синергия',
      'тайминг',
      'аналоги',
      'паспорт вещества',
      'поддержка',
      'витамины',
      'минералы',
      'калькулятор поддержки',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_supps'],
    legacyModes: { health_supps: {}, health_supplements: {}, support_tools: {}, supplements: {} },
  },
  {
    id: 'prevention',
    label: 'Профилактика',
    labelEn: 'Prevention',
    icon: 'shield',
    desc: 'Календарь «сдать/пройти» (просрочено → план), клинические риск-скоры и часы ретейста',
    descEn: '“test / screen” calendar (overdue → plan), clinical risk scores and retest intervals',
    keywords: [
      'профилактика',
      'prevention',
      'календарь',
      'сдать',
      'пройти',
      'риск-скоры',
      'risk scores',
      'score2',
      'prevent',
      'фиб4',
      'fib-4',
      'скф',
      'ретейст',
      'пересдача',
      'чек-ап',
      'checkup',
      'диспансеризация',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_prevention'],
    legacyModes: { health_prevention: {}, health_risk_scores: {}, health_calendar: {} },
  },
  {
    id: 'dynamics',
    label: 'Динамика',
    labelEn: 'Dynamics',
    icon: 'chart',
    desc: 'Единый таймлайн, сравнение периодов, отчёт за 30/90 дней и эпизоды',
    descEn: 'Unified timeline, period comparison, 30/90-day report and episodes',
    keywords: [
      'динамика',
      'dynamics',
      'таймлайн',
      'timeline',
      'хронология',
      'история здоровья',
      'сравнение периодов',
      'до и после',
      'отчёт за период',
      'отчет',
      'report',
      'эпизоды',
      'episodes',
      'что изменилось за месяц',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_dynamics'],
    legacyModes: {
      health_dynamics: {},
      health_timeline: {},
      health_history: {},
      health_episodes: {},
      health_report: {},
    },
  },
  {
    id: 'visit',
    label: 'Визит и документы',
    labelEn: 'Visit & docs',
    icon: 'notebook',
    desc: 'Подготовка к визиту на одну страницу, вопросы врачу и реестр документов',
    descEn: 'One-page visit prep, questions for the doctor and document registry',
    keywords: [
      'визит',
      'врач',
      'документы',
      'visit',
      'doctor',
      'documents',
      'подготовка к визиту',
      'вопросы врачу',
      'выписка',
      'заключение',
      'справка',
      'одностраничник',
      'pdf',
      'печать',
      'visit prep',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_visit'],
    legacyModes: {
      health_visit: {},
      health_visits: {},
      health_documents: {},
      health_visit_prep: {},
      visits: {},
    },
  },
  {
    id: 'devices',
    label: 'Устройства',
    labelEn: 'Devices',
    icon: 'cpu',
    desc: 'Health Connect/Apple Health, синк и импорт файлов, метрики, сон и HRV-база, корреляции',
    descEn: 'Health Connect/Apple Health, sync and file import, metrics, sleep and HRV baseline, correlations',
    keywords: [
      'устройства',
      'devices',
      'health connect',
      'apple health',
      'часы',
      'wearable',
      'носимые',
      'синк',
      'sync',
      'импорт',
      'fit',
      'tcx',
      'gpx',
      'сон',
      'hrv',
      'пульс',
      'шаги',
      'давление',
      'вес',
      'корреляции',
      'correlations',
    ],
    sports: ['bb', 'pl', 'wl', 'arm', 'sm'],
    badgeKeys: ['health_devices'],
    legacyModes: {
      health_devices: {},
      health_device_center: {},
      health_wearables: {},
      health_sync: {},
      health_correlations: {},
      wearables: {},
    },
  },
];

const DIAGNOSTIC_LEGACY: Array<[string, string]> = [
  ['diagnostic_studio', 'overview'],
  ['diagnostics', 'movement'],
  ['diagnostics_hub', 'movement'],
  ['bb_diagnostics', 'bb'],
  ['bb_diagnostics_hub', 'bb'],
  ['wl_diagnostics', 'wl'],
  ['wl_diagnostics_hub', 'wl'],
  ['strongman_diagnostics', 'strongman'],
  ['strongman_diagnostics_hub', 'strongman'],
  ['arm_diagnostics', 'arm'],
  ['arm_diagnostics_hub', 'arm'],
  ['arm_lifting_diagnostics', 'armlift'],
];

const BIOMECHANICS_LEGACY: Array<[string, string]> = [
  ['biomechanics_lab', 'sim'],
  ['biomechanics', 'sim'],
  ['video_lab', 'video'],
  ['video_lab_hub', 'video'],
];

/** 7 студий в порядке отображения: Диагностика → Биомеханика → Нагрузка → Упражнение → Суставы → Восстановление → Здоровье. */
const STUDIOS: StudioDef[] = [
  {
    id: 'diagnostic',
    tab: 'diagnostic_studio',
    title: 'Студия диагностики',
    titleEn: 'Diagnostics studio',
    icon: 'compass',
    typeLine: 'Скрининг → причина → коррекция → упражнения → техника → динамика',
    typeLineEn: 'Screening → cause → correction → exercises → technique → dynamics',
    tagline: '6 направлений диагностической биомеханики',
    frozen: true,
    sections: [],
    legacyTabs: DIAGNOSTIC_LEGACY.map(([t]) => t),
  },
  {
    id: 'biomechanics',
    tab: 'biomechanics_lab',
    title: 'Биомеханика · Видео-студия · пучки',
    titleEn: 'Biomechanics · Video studio · bundles',
    icon: 'motion',
    typeLine: 'Кинематика движения: 3D, видео/CV, позы, анатомия, What-If и Safe Zone',
    typeLineEn: 'Movement kinematics: 3D, video/CV, poses, anatomy, What-If and Safe Zone',
    tagline: '10 секций · замороженная студия',
    frozen: true,
    sections: [],
    legacyTabs: BIOMECHANICS_LEGACY.map(([t]) => t),
  },
  {
    id: 'load',
    tab: 'load_studio',
    title: 'Студия нагрузки',
    titleEn: 'Load studio',
    icon: 'load',
    typeLine: 'Кинетика нагрузки и адаптации: доза → ответ → план',
    typeLineEn: 'Load and adaptation kinetics: dose → response → plan',
    tagline: 'Сколько грузить, как отвечает организм и когда снижать',
    sections: LOAD_SECTIONS,
    legacyTabs: LOAD_SECTIONS.flatMap((s) => Object.keys(s.legacyModes)),
  },
  {
    id: 'exercise',
    tab: 'exercise_studio',
    title: 'Студия упражнения',
    titleEn: 'Exercise studio',
    icon: 'exercise',
    typeLine: 'Биомеханика упражнения и исполнения: выбор → техника → замена → темп',
    typeLineEn: 'Exercise and execution biomechanics: choice → technique → substitution → tempo',
    tagline: 'Какое упражнение и как его выполнять',
    sections: EXERCISE_SECTIONS,
    legacyTabs: EXERCISE_SECTIONS.flatMap((s) => Object.keys(s.legacyModes)),
  },
  {
    id: 'joints',
    tab: 'joints_studio',
    title: 'Студия суставов',
    titleEn: 'Joints studio',
    icon: 'joints',
    typeLine: 'Биомеханика сустава и тканей: JSI, риск, нагрузка, прехаб, FMS, замены',
    typeLineEn: 'Joint and tissue biomechanics: JSI, risk, load, prehab, FMS, substitutions',
    tagline: 'Суставы и ортопедия: что болит и как тренироваться безопасно',
    sections: JOINTS_SECTIONS,
    legacyTabs: JOINTS_SECTIONS.flatMap((s) => Object.keys(s.legacyModes)),
  },
  {
    id: 'recovery',
    tab: 'recovery_studio',
    title: 'Студия восстановления',
    titleEn: 'Recovery studio',
    icon: 'recovery',
    typeLine: 'Энергообеспечение, метаболизм и поддержка: еда, белок, почки, миксы',
    typeLineEn: 'Energy supply, metabolism and support: food, protein, kidneys, mixes',
    tagline: 'Что есть до и после, сколько белка безопасно и чем поддержать себя',
    sections: RECOVERY_SECTIONS,
    legacyTabs: RECOVERY_SECTIONS.flatMap((s) => Object.keys(s.legacyModes)),
  },
  {
    id: 'health',
    tab: 'health_studio',
    title: 'Студия здоровья',
    titleEn: 'Health studio',
    icon: 'heart',
    typeLine: 'Анализы → тело и боль → БАД → профилактика → устройства: что происходит и что делать',
    typeLineEn: 'Labs → body & pain → supplements → prevention → devices: what happens and what to do',
    tagline: 'Понять → разобраться → сделать: здоровье на живых данных',
    sections: HEALTH_SECTIONS,
    legacyTabs: HEALTH_SECTIONS.flatMap((s) => Object.keys(s.legacyModes)),
  },
];

export function studioCardsModel(): StudioDef[] {
  return STUDIOS;
}

export function studioById(id: StudioId): StudioDef | undefined {
  return STUDIOS.find((s) => s.id === id);
}

export function studioByTab(tab: string): StudioDef | undefined {
  return STUDIOS.find((s) => (s.tab as string) === tab);
}

export function sectionsOfStudio(id: StudioId): StudioSectionDef[] {
  return studioById(id)?.sections ?? [];
}

export function studioSectionById(studio: StudioId, sectionId: string): StudioSectionDef | undefined {
  return sectionsOfStudio(studio).find((s) => s.id === sectionId);
}

/** Каноническая вкладка студии (для новых — *_studio, для frozen — их вкладка). */
export function studioTabFor(studio: StudioId): TrainingTab {
  return studioById(studio)?.tab ?? 'load_studio';
}

export function firstSectionOf(studio: StudioId): StudioSectionId | undefined {
  return sectionsOfStudio(studio)[0]?.id;
}

/** Все ключи легаси-алиасов всех 6 студий (включая frozen) + 4 канонических новых таба. */
export function allStudioLegacyTabs(): string[] {
  const out = new Set<string>();
  for (const studio of STUDIOS) {
    for (const t of studio.legacyTabs) out.add(t);
    out.add(String(studio.tab));
  }
  return [...out];
}

/** Резолв любого id (канонический/легаси/нутритивный) в студию, раздел и режим. */
export function resolveStudioTarget(tab: string): ResolvedStudioTarget | null {
  const key = String(tab || '').trim();
  if (!key) return null;

  // Канонические новые студии: вход без конкретного раздела (UI решит: overview у «Нагрузки» или память).
  if (isNewStudioTab(key)) {
    const studio = studioByTab(key);
    if (!studio) return null;
    return { studio: studio.id, tab: studio.tab };
  }

  // Frozen: диагностика/биомеханика (режимы — как в TrainingScreen).
  for (const studio of STUDIOS) {
    if (!studio.frozen) continue;
    const list = studio.id === 'diagnostic' ? DIAGNOSTIC_LEGACY : BIOMECHANICS_LEGACY;
    const hit = list.find(([id]) => id === key);
    if (hit) {
      return {
        studio: studio.id,
        tab: studio.tab,
        frozen: true,
        frozenMode: hit[1],
      };
    }
  }

  // Новые студии: раздел + режим/якорь/фокус.
  for (const studio of STUDIOS) {
    if (studio.frozen) continue;
    for (const section of studio.sections) {
      const mode = section.legacyModes[key];
      if (!mode) continue;
      return {
        studio: studio.id,
        tab: studio.tab,
        section: section.id,
        initialMode: mode.mode,
        initialAnchor: mode.anchor,
        focus: mode.focus,
      };
    }
  }
  return null;
}

/** Резолв именно для новых студий (то, что умеет смонтировать TrainingStudioHub). */
export function resolveStudioHub(tab: string): ResolvedStudioHub | null {
  const r = resolveStudioTarget(tab);
  if (!r || r.frozen || !r.section) return null;
  return {
    studio: r.studio,
    section: r.section,
    initialMode: r.initialMode,
    initialAnchor: r.initialAnchor,
    focus: r.focus,
  };
}

/** Проверка, что id принадлежит зоне калькуляторов/студий (для zoneForTab/TAB_TO_ZONE). */
export function isStudioZoneTab(tab: string): boolean {
  return isNewStudioTab(tab) || resolveStudioTarget(tab) != null || STUDIOS.some((s) => s.tab === tab);
}

/** Все ID вкладок зоны для nav.ts (6 студий в целевом порядке). */
export function studioZoneTabs(): TrainingTab[] {
  return STUDIOS.map((s) => s.tab);
}

export interface StudioSearchHit {
  studio: StudioId;
  studioTitle: string;
  studioTab: TrainingTab;
  section: StudioSectionId;
  sectionLabel: string;
  sectionDesc: string;
  score: number;
  frozen?: boolean;
}

function normalizeQuery(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Поиск по студиям/разделам: метка, описание, ключевые слова. Пустой запрос — пусто. */
export function searchStudioIndex(query: string, sport: SportFilter = 'all'): StudioSearchHit[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const tokens = q.split(' ').filter(Boolean);
  const hits: StudioSearchHit[] = [];
  for (const studio of STUDIOS) {
    if (studio.frozen) continue;
    for (const section of studio.sections) {
      if (sport !== 'all' && !section.sports.includes(sport)) continue;
      const hay = normalizeQuery(
        [studio.title, studio.typeLine, section.label, section.desc, ...section.keywords].join(' '),
      );
      let score = 0;
      let all = true;
      for (const tok of tokens) {
        if (!hay.includes(tok)) {
          all = false;
          break;
        }
        if (normalizeQuery(section.label).includes(tok)) score += 4;
        if (section.keywords.some((k) => normalizeQuery(k).includes(tok))) score += 2;
        score += 1;
      }
      if (!all) continue;
      hits.push({
        studio: studio.id,
        studioTitle: studio.title,
        studioTab: studio.tab,
        section: section.id,
        sectionLabel: section.label,
        sectionDesc: section.desc,
        score,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.studio.localeCompare(b.studio));
}

/** Маппинг старого ключа избранного/недавнего (v1) в стабильный ключ v2 `studio:section`. */
export function legacyFavoriteToStudioKey(tab: string): string | null {
  const r = resolveStudioTarget(tab);
  if (!r) return null;
  if (r.frozen) return String(r.studio);
  return r.section ? `${r.studio}:${r.section}` : String(r.studio);
}

export function studioKeyFor(studio: StudioId, section?: string): string {
  return section ? `${studio}:${section}` : studio;
}

export function parseStudioKey(key: string): { studio: StudioId; section?: string } | null {
  const [rawStudio, rawSection] = String(key || '').split(':');
  const studio = STUDIOS.find((s) => s.id === rawStudio);
  if (!studio) return null;
  if (!rawSection) return { studio: studio.id };
  if (studio.frozen) return { studio: studio.id };
  const section = studio.sections.find((s) => s.id === rawSection);
  return section ? { studio: studio.id, section: section.id } : null;
}

/** Итоговая подпись состава зоны (без «16 хабов»). */
export function studioZoneSummary(): string {
  const newStudios = STUDIOS.filter((s) => !s.frozen);
  const sections = newStudios.reduce((n, s) => n + s.sections.length, 0);
  return `${STUDIOS.length} студий · ${sections} калькуляторов`;
}

export const STUDIO_TOTAL_COUNT = STUDIOS.length;
export const STUDIO_SECTION_COUNT = STUDIOS.reduce((n, s) => n + s.sections.length, 0);
