// --- Types & Constants ---
// ─── Types ───
export type GoalId =
  'mass' | 'strength' | 'fat_loss' | 'cutting' | 'post_cut' | 'maintenance' | 'recomposition' | 'rehab' | 'health';
export type PhaseId =
  'course' | 'bridge' | 'pct' | 'recovery' | 'cutting' | 'maintenance' | 'recomp' | 'fat_loss' | 'post_cut';
export type BudgetLevel = 'low' | 'medium' | 'max' | 'enhanced';
export type NutritionLevel = 'base' | 'medium' | 'enhanced' | 'max';
export type PlanType = 'classic' | 'keto' | 'highcarb' | 'mediterranean' | 'vegetarian';
export type PlannerMode = 'pro' | 'simple' | 'minimal';

export interface DrugInjection {
  id: string;
  name: string;
  time: string;
  dose: number;
  unit: string;
  type: string;
  esterType: 'rapid' | 'short' | 'long' | 'none';
  halfLifeHours: number;
  trainLinked: boolean;
  trainTiming: 'before' | 'after' | 'both' | 'none';
}
export interface MealPrepStep {
  step: number;
  action: string;
  duration: number;
  items: string[];
  items_standby?: boolean;
  items_parallel?: boolean;
  items_can_boil_simultaneously?: boolean;
}
export interface SavedPlan {
  id: number;
  date: string;
  name?: string;
  dayPlan: any;
  threeDayPlan: any;
  weekPlan: any;
  shoppingList: any;
  waterCalc: any;
}

export const GOALS: { id: GoalId; label: string; icon: string; desc: string }[] = [
  { id: 'mass', label: 'Массонабор', icon: '💪', desc: 'Профицит калорий, рост мышц' },
  { id: 'strength', label: 'Сила', icon: '🏋️', desc: 'Силовые показатели, CNS recovery' },
  { id: 'fat_loss', label: 'Похудение', icon: '🔥', desc: 'Дефицит калорий, жиросжигание' },
  { id: 'cutting', label: 'Сушка', icon: '✂️', desc: 'Агрессивный дефицит, рельеф' },
  { id: 'post_cut', label: 'Выход из сушки', icon: '📈', desc: 'Плавный выход, обратная метаболическая' },
  { id: 'maintenance', label: 'Поддержка', icon: '⚖️', desc: 'Баланс, сохранение формы' },
  { id: 'recomposition', label: 'Рекомпозиция', icon: '🔄', desc: 'Одновременный рост + жиросжигание' },
  { id: 'rehab', label: 'Реабилитация', icon: '🩹', desc: 'Восстановление после травм/болезни' },
  { id: 'health', label: 'Здоровье', icon: '🩸', desc: 'Сосуды/вязкость/почки: 1.8г/кг · 30г клетчатки · PRAL±5' },
];

// ─── Эпик 2 (NUTRITION-PROFESSIONAL-PLAN): фаза = ФАРМА-контекст, а не цель.
// Прежние дубли-цели (cutting/maintenance/recomp/fat_loss/post_cut) удалены —
// направление калорий задаёт goal (карточка «Цель»). Фаза только уточняет
// фарма-гейты (курс/ПКТ/мост/восстановление). PhaseId сохранён широким для
// обратной совместимости старых сохранений.
export const PHASES: { id: PhaseId; label: string; icon: string; desc: string }[] = [
  { id: 'course', label: 'Курс', icon: '💉', desc: 'Активная фаза с фармакологической поддержкой' },
  { id: 'bridge', label: 'Мост', icon: '🌉', desc: 'Переход между курсами, низкие дозировки' },
  { id: 'pct', label: 'ПКТ', icon: '🔄', desc: 'Послекурсовая терапия, восстановление оси ГГЯ' },
  { id: 'recovery', label: 'Восстановление', icon: '🩹', desc: 'Повышенный белок, витамины, отдых' },
];

// ─── Эпик 3: бюджет = качество продуктов (2 оси: белок-пресет + бюджет).
// Уровень 'enhanced' удалён из UI (неотличим от 'max'); тип оставлен для legacy-сохранений.
export const BUDGET_LEVELS: { id: BudgetLevel; label: string; icon: string; desc: string; color: string }[] = [
  { id: 'low', label: 'Низкий', icon: '🟢', desc: 'Бюджетные продукты, базовый набор', color: '#22c55e' },
  { id: 'medium', label: 'Средний', icon: '🟡', desc: 'Качество + цена, фермерские аналоги', color: '#f59e0b' },
  { id: 'max', label: 'Максимум', icon: '🟠', desc: 'Премиум продукты, органика', color: '#f97316' },
];

// ─── Эпик 3: белок-пресет — единственный «уровень белка» (решение пользователя).
// Legacy NUTRITION_LEVELS (ложный множитель «план на N% больше») удалён полностью.
// Рабочий диапазон 1.8–2.4 г/кг массы (решение владельца 2026-11: «от 1.8 — 2.4,
// больше уже в ручных целях»). Обоснование коридора — ниже в NOTE (это решение
// приложения, а не цитата). ВЫШЕ 2.4 — только ручной режим КБЖУ (индивидуальная цель),
// авто-пресетов больше нет: прежний 'max' (2.6 г/кг) сохранён в типе как legacy для
// старых сохранений и нормализуется в 'enhanced'.
export const PROTEIN_G_PER_KG_RANGE = { min: 1.8, max: 2.4 } as const;

/** E1.7 (A15): подпись под диапазоном белка — ОБЯЗАТЕЛЬНА, иначе решение выглядит цитатой.
 *
 *  БЫЛО: в UI строка «Базовый диапазон белка: 1.8–2.4 г/кг массы» подавалась как факт,
 *  а в коде висел комментарий со ссылками на Jager 2017 / Morton 2018 / Mountjoy-IOC 2023.
 *  Ни один из них не даёт ровно «1.8–2.4» как цитату — это КОРИДОР, выбранный для продукта.
 *  То же, что E1.5 с железом и E1.1 с Pontzer: пользователю показывают решение как цитату.
 *
 *  Отдельно про Li 2026 (PMID 42625626): там 30–35 г/сут — это ДОБАВЛЕННЫЙ сывороточный
 *  белок (плато отклика), а НЕ общий суточный белок. Основанием для верхней границы 2.4
 *  г/кг оно не является, и смешивать эти два числа нельзя. */
export const PROTEIN_G_PER_KG_RANGE_NOTE =
  'Диапазон 1.8–2.4 г/кг — решение этого приложения, а не цитата из одного источника: ' +
  'Morton 2018 / ISSN сходятся к ~1.6 г/кг и выше у тренирующихся, но конкретный коридор выбран нами. ' +
  'Число Li 2026 (30–35 г/сут) относится к ДОБАВЛЕННОМУ сывороточному белку, а не к общему ' +
  'суточному, поэтому верхней границей 2.4 г/кг оно не обосновано.';

export const PROTEIN_PRESETS: { id: NutritionLevel; label: string; icon: string; gPerKg: number; desc: string }[] = [
  { id: 'base', label: 'База', icon: '🟢', gPerKg: 1.8, desc: '1.8 г/кг' },
  { id: 'medium', label: 'Стандарт', icon: '🟡', gPerKg: 2.1, desc: '2.1 г/кг' },
  { id: 'enhanced', label: 'Актив', icon: '🟠', gPerKg: 2.4, desc: '2.4 г/кг' },
];

// ─── Источник белка (решение владельца 2026-11): «слишком много белка не из мяса/рыбы —
// это нездорово». Второй режим делает основным белком мясо/рыбу, а порошок/обезжиренные
// источники отодвигает в снаки/добор.
//
// МЯГКИЙ режим (согласовано): flesh-first в главных приёмах, порошок остаётся там, где он
// уместен (перекус, пост-трен). Жёсткий «порошок запрещён» ломает вегетарианские дни и
// быстрое окно после тренировки, поэтому выбран мягкий.
export type ProteinSourceMode = 'balanced' | 'meat_fish';

export const PROTEIN_SOURCE_MODES: { id: ProteinSourceMode; label: string; icon: string; desc: string }[] = [
  {
    id: 'balanced',
    label: 'Сбалансированный',
    icon: '⚖️',
    desc: 'Мясо, рыба, яйца, молочка, порошок — как в обычном плане',
  },
  {
    id: 'meat_fish',
    label: 'Мясо и рыба',
    icon: '🥩🐟',
    desc: 'Основной белок главных приёмов — мясо/рыба (порошок — только перекус/окно)',
  },
];

/**
 * Якоря режима «Мясо и рыба». Это НЕ «любимые продукты» (одноразовый пресет), а
 * постоянный приоритет: белок обеда/ужина берётся отсюда, пока продукт доступен
 * (не исключён аллергией/диетой). Порядок = приоритет.
 */
export const PROTEIN_ANCHOR_OPTIONS: { id: string; label: string; icon: string; fish: boolean }[] = [
  { id: 'salmon', label: 'Лосось', icon: '🐟', fish: true },
  { id: 'beef_lean', label: 'Говядина (нежирная)', icon: '🥩', fish: false },
  { id: 'beef_minced', label: 'Говяжий фарш', icon: '🥩', fish: false },
  { id: 'cod', label: 'Треска', icon: '🐟', fish: true },
  { id: 'pollock', label: 'Минтай', icon: '🐟', fish: true },
  { id: 'tuna_canned', label: 'Тунец', icon: '🐟', fish: true },
  { id: 'mackerel', label: 'Скумбрия', icon: '🐟', fish: true },
  { id: 'turkey_breast', label: 'Индейка', icon: '🦃', fish: false },
  { id: 'chicken_breast', label: 'Курица', icon: '🍗', fish: false },
  { id: 'pork_tenderloin', label: 'Свиная вырезка', icon: '🥓', fish: false },
];

export const DEFAULT_PROTEIN_ANCHORS = ['salmon', 'beef_lean'];

// ─── v6: Единая периодизация углеводов (cyclingMode+dietPause+periodizationEnabled → одно) ──
export type CarbPeriodization =
  'none' | 'refeed' | 'carb_cycle' | 'butch' | 'flex_80_20' | 'two_one' | 'five_two' | 'wave';
export const CARB_PERIODIZATION_OPTIONS: { id: CarbPeriodization; label: string; icon: string; desc: string }[] = [
  { id: 'none', label: 'Без периодизации', icon: '⏹️', desc: 'Ровные КБЖУ каждый день' },
  { id: 'refeed', label: 'Рефид 1×/нед', icon: '🍝', desc: '1 день/нед углеводы ×2.2 (лептин/гликоген)' },
  { id: 'carb_cycle', label: 'Угл. цикл', icon: '🔄', desc: 'Трен: +15% ккал/+30% угл, отдых: −15%/−30%' },
  { id: 'butch', label: 'БУЧ', icon: '⤴️⤵️', desc: '3 дня ВУ (трен) + 1 день НУ (отдых)' },
  { id: 'flex_80_20', label: '80/20', icon: '📊', desc: '80% цельные, 20% свободные (+5% ккал)' },
  { id: 'two_one', label: '2+1', icon: '⏳', desc: '3-дневный цикл: 2 дня ×1.12 ккал/угл → 1 день ×0.85' },
  { id: 'five_two', label: '5:2', icon: '📅', desc: '5 дней план → 2 дня лайт (80% ккал)' },
  { id: 'wave', label: 'Волна 2+1', icon: '🌊', desc: 'Недельная волна: 2 нед работа + 1 нед поддержание' },
];

// ─── v6: разнообразие разделено на ДВА регулятора: ──
// `varietyLevel` — объём пула (5/10/20 продуктов на категорию);
// `varietyStrictness` — мягкая/строгая ротация (отдельный контрол, не производная уровня).
export type VarietyLevel = 'low' | 'medium' | 'high';
export const VARIETY_LEVELS: { id: VarietyLevel; label: string; icon: string; desc: string; color: string }[] = [
  { id: 'low', label: 'Базовое', icon: '🎯', desc: '5 продуктов/кат, короткое окно повторов', color: '#22c55e' },
  { id: 'medium', label: 'Среднее', icon: '⚖️', desc: '10 продуктов/кат, мягкая ротация', color: '#f59e0b' },
  { id: 'high', label: 'Максимум', icon: '🎪', desc: '20 продуктов/кат, широкий пул', color: '#8b5cf6' },
];

// Хвост-3: декоративные pMult/fMult/cMult удалены — floor/MPS-модификаторы стиля питания
// теперь в ЕДИНОМ источнике planTypeFloorMods (planner-day-targets.ts). PLAN_TYPES — только
// отображение (label/icon/desc); реальный макро-профиль дня задаёт buildDayTargets(dietStyle).
export const PLAN_TYPES: { id: PlanType; label: string; icon: string; desc: string }[] = [
  { id: 'classic', label: 'Классический', icon: '🥩', desc: 'Сбалансированное питание' },
  { id: 'keto', label: 'Кето', icon: '🥑', desc: 'Низкоуглеводный, высокожировой' },
  { id: 'highcarb', label: 'Высоко-углеводный', icon: '🍚', desc: '60% углеводов' },
  { id: 'mediterranean', label: 'Средиземноморский', icon: '⚖️', desc: 'Рыба, оливки, овощи' },
  { id: 'vegetarian', label: 'Вегетарианский', icon: '🌱', desc: 'Растительный белок' },
];

export const ALLERGEN_LIST = [
  { id: 'лактоза', label: 'Лактоза', icon: '🥛' },
  { id: 'глютен', label: 'Глютен', icon: '🌾' },
  { id: 'орехи', label: 'Орехи (грецкие/миндаль/кешью)', icon: '🥜' },
  { id: 'арахис', label: 'Арахис', icon: '🥜' },
  { id: 'яйца', label: 'Яйца', icon: '🥚' },
  { id: 'соя', label: 'Соя/тофу', icon: '🫘' },
  { id: 'рыба', label: 'Рыба', icon: '🐟' },
  { id: 'морепродукты', label: 'Морепродукты (креветки/крабы)', icon: '🦐' },
  { id: 'молочные', label: 'Молочные продукты (казеин/сыворотка)', icon: '🧀' },
  { id: 'кунжут', label: 'Кунжут/тахини', icon: '🌰' },
  { id: 'сельдерей', label: 'Сельдерей', icon: '🥬' },
  { id: 'горчица', label: 'Горчица', icon: '🫙' },
  { id: 'сульфиты', label: 'Сульфиты (вино/сухофрукты)', icon: '🍷' },
  { id: 'люпин', label: 'Люпин (мука/белок)', icon: '🌱' },
];

export const HEALTH_ISSUES = [
  {
    id: 'oedema',
    label: 'Отёки',
    icon: '🫧',
    desc: 'Задержка жидкости, склонность к отёкам',
    foodIds: [
      'himalayan_salt',
      'pork_bacon',
      'pork_ham',
      'pork_sausage_brat',
      'pork_sausage_italian',
      'herring_salted',
      'kfc_wings',
      'kfc_bucket',
      'bk_whopper',
      'mcd_big_mac',
      'mcd_royale',
      'vt_big_smoke',
      'french_fries',
      'bread_white',
      'pizza_margherita',
      'cheese_processed',
    ],
  },
  {
    id: 'lactose_intolerance',
    label: 'Непереносимость лактозы',
    icon: '🥛',
    desc: 'Вздутие, дискомфорт от молочных продуктов',
    foodIds: [
      'milk',
      'milk_05',
      'milk_35',
      'kefir',
      'buttermilk',
      'dairy_buttermilk',
      'condensed_milk',
      'condensed_milk_full',
      'cottage_cheese_5',
      'cottage_cheese_0',
      'yogurt_natural',
      'yogurt_greek',
      'greek_yogurt',
      'cheese_hard',
      'cheese_ricotta',
      'cheese_mozzarella',
      'cheese_parmesan',
      'feta_cheese',
    ],
  },
  {
    id: 'gluten_intolerance',
    label: 'Непереносимость глютена',
    icon: '🌾',
    desc: 'Реакция на пшеницу, рожь, ячмень',
    foodIds: [
      'bread_white',
      'bread_rye',
      'bread_protein',
      'pasta_durum',
      'pasta_wholewheat',
      'pasta_egg_noodles',
      'pancakes',
      'pita',
      'lavash',
      'muesli',
      'oats_instant',
      'pelmeni',
      'pizza_margherita',
      'chebureki',
      'pyanse',
      'ramen_egg',
      'falafel_pita',
      'greek_gyros',
    ],
  },
  {
    id: 'diabetes',
    label: 'Диабет / Преддиабет',
    icon: '💉',
    desc: 'Контроль гликемии, низкий GI',
    foodIds: [
      'sugar_cookies',
      'honey',
      'marmalade',
      'bread_white',
      'rice_white',
      'rice_cakes',
      'pasta_durum',
      'potato_mashed',
      'potato_baked',
      'french_fries',
      'pancakes',
      'pizza_margherita',
      'watermelon',
      'dates',
      'banana',
      'tomato_juice',
      'orange_juice',
      'muesli',
      'dark_chocolate',
    ],
  },
  {
    id: 'hypertension',
    label: 'Гипертония',
    icon: '❤️',
    desc: 'Повышенное давление, ограничение натрия',
    foodIds: [
      'himalayan_salt',
      'pork_bacon',
      'pork_ham',
      'pork_sausage_brat',
      'pork_sausage_italian',
      'herring_salted',
      'preserved_anchovy_salted',
      'tomato_juice',
      'kfc_wings',
      'kfc_bucket',
      'bk_whopper',
      'mcd_big_mac',
      'mcd_royale',
      'vt_big_smoke',
      'french_fries',
      'cheese_processed',
    ],
  },
  {
    id: 'gi_issues',
    label: 'Проблемы с ЖКТ',
    icon: '🫀',
    desc: 'Гастрит, вздутие, синдром раздражённого кишечника',
    foodIds: [
      'cabbage',
      'broccoli',
      'cauliflower',
      'brussels_sprouts',
      'legume_soybeans',
      'lentils',
      'chickpeas',
      'peas_green',
      'onion',
      'chili_pepper',
      'cornmeal',
      'pancakes',
      'pizza_margherita',
      'french_fries',
      'fried_rice_egg',
      'chicken_curry_rice',
      'chebureki',
      'pyanse',
      'khachapuri',
      'milk',
    ],
  },
  {
    id: 'gout',
    label: 'Подагра',
    icon: '🦶',
    desc: 'Повышенная мочевая кислота, низкие пурины',
    foodIds: [
      'sardines',
      'preserved_anchovy_salted',
      'mussels',
      'mackerel',
      'herring_salted',
      'tuna_canned',
      'beef_liver',
      'beef_liver_stewed',
      'pork_liver_raw',
      'chicken_liver_cooked',
      'turkey_liver_cooked',
      'lamb_liver_fried',
      'beef_kidney',
      'pork_kidney',
      'pork_bacon',
      'pork_ham',
      'pork_sausage_brat',
      'peas_green',
      'spinach',
      'mushrooms',
      'cauliflower',
      'broccoli',
      'asparagus',
    ],
  },
  {
    id: 'kidney_stones',
    label: 'Камни в почках',
    icon: '🫘',
    desc: 'Оксалаты, ограничение кальция/оксалатов',
    foodIds: [
      'spinach',
      'beetroot',
      'almonds',
      'walnuts',
      'cashew',
      'peanut_butter',
      'dark_chocolate',
      'sweet_potato',
      'okra',
      'poppy_seeds',
      'sesame_seeds',
      'cereal_oat_bran',
      'cereal_wheat_bran',
      'buckwheat',
      'millet',
      'berries',
    ],
  },
];
