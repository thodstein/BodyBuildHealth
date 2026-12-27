/**
 * arm-biomechanics-armlift.ts — структурированный контент вкладки «Армлифтинг»
 * в «Биомеханика-лаборатории» (BiomechanicsLabHub).
 *
 * Нормативы/рекорды/правила/фазы/фолы НЕ дублируются: для снарядов с движком
 * они читаются из существующих модулей:
 *  - `arm-platform.engine.ts` — PLATFORM_WR (WR IronMind и внутренние ориентиры хаба),
 *  - `arm-pro5-platform-rules.engine.ts` — правила снарядов 2026 (сверено 2026-12-19),
 *  - `armlift-failure-modes.engine.ts` + `armlift-attempt-timeline.engine.ts` — фазы и фолы,
 *  - `armlift-conditions.engine.ts` — честность замера (версия RT, диски, мел, холод),
 *  - `armlift-hand.engine.ts` — антропометрия кисти и кривая удержания,
 *  - `armlift-benchmarks.engine.ts` — внутренние уровни удержаний (не норматив федерации),
 *  - `arm-grip.engine.ts` / `arm-load-quant.engine.ts` — оценка 1ПМ по удержанию,
 *  - `arm-grip-rpe.engine.ts` — Grip-RPE и триаж боли,
 *  - `armlift-mobility.engine.ts` — ROM-ориентиры кисти,
 *  - `src/core/exercise-catalog-arm.ts` — упражнения ARM-каталога.
 *
 * Для форматов без движка (Rim Lift, Stub, Wrist Roller) чисел и правил нет —
 * в UI честно пишется «нет данных»; здесь только общее описание и кью из практики.
 */
import type { ArmliftDiagImplement } from '../engines/arm/armlift-failure-modes.engine';
import { ARM_MUSCLE_RU } from '../engines/arm/arm-types';

export type ArmliftCategory = 'support' | 'pinch' | 'crush' | 'hub' | 'wrist';

export type ArmliftDisciplineId =
  | 'rolling_thunder'
  | 'apollon_axle'
  | 'thick_bar_deadlift'
  | 'raptor_175'
  | 'grandfather_clock'
  | 'excalibur'
  | 'hub'
  | 'saxon_bar'
  | 'two_hand_pinch'
  | 'ironmind_block'
  | 'country_crush'
  | 'anvil'
  | 'coc_gripper'
  | 'silver_bullet'
  | 'wrist_roller'
  | 'rim_lift'
  | 'stub';

export const ARMLIFT_CATEGORY_RU: Record<ArmliftCategory, string> = {
  support: 'Support · поддержка',
  pinch: 'Pinch · щипок',
  crush: 'Crush · дробление',
  hub: 'Hub · хаб',
  wrist: 'Wrist · кисть и предплечье',
};

/**
 * Мышцы/звенья армлифтинга. Ключи совпадают с ARM_MUSCLE_RU, где возможно;
 * `finger_flexors` — уточнение для хвата (в armlift-движках — `fingers`).
 */
export const ARMLIFT_MUSCLE_RU: Record<string, string> = {
  finger_flexors: 'Сгибатели пальцев (FDS/FDP)',
};

export function armliftMuscleRu(key: string): string {
  return ARMLIFT_MUSCLE_RU[key] || ARM_MUSCLE_RU[key] || key;
}

export interface ArmliftDisciplineDef {
  id: ArmliftDisciplineId;
  nameRu: string;
  category: ArmliftCategory;
  /**
   * Ключ движков (WR/правила/фазы/фолы). Если не задан → в приложении нет
   * правил/норматива/движковых фаз: UI честно пишет «нет данных».
   */
  engineId?: ArmliftDiagImplement;
  summaryRu: string;
  /** Ключи ARMLIFT_MUSCLE_RU / ARM_MUSCLE_RU. */
  muscles: string[];
  /** Упражнения из ARM-каталога (`src/core/exercise-catalog-arm.ts`). */
  catalogExerciseIds: string[];
  /** Только для форматов без engineId — кью из практики, без чисел-нормативов. */
  cuesRu?: string[];
  /** Только для форматов без engineId — типичные ошибки, без чисел-нормативов. */
  mistakesRu?: string[];
}

export const ARMLIFT_DISCIPLINES: readonly ArmliftDisciplineDef[] = [
  {
    id: 'rolling_thunder',
    nameRu: 'Rolling Thunder (60 мм)',
    category: 'support',
    engineId: 'rolling_thunder',
    summaryRu:
      'Одноручная становая тяга за вращающуюся ручку 60 мм (2 3/8″): хват DOH, большой палец закрыт (thumbless запрещён), ручка ~параллельна земле.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    catalogExerciseIds: ['rolling_thunder', 'rolling_thunder_deadlift', 'wrist_wrench_60', 'napalm_handle_60'],
  },
  {
    id: 'apollon_axle',
    nameRu: 'Apollon Axle (2″ = 51 мм)',
    category: 'support',
    engineId: 'apollon_axle',
    summaryRu:
      'Двуручная становая тяга на толстом грифе 2″ (51 мм) двойным прямым хватом (DOH), костяшки вперёд; разнохват, hook и лямки запрещены, сумо разрешено.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    catalogExerciseIds: [
      'apollon_axle',
      'apollon_axle_paused_pull',
      'double_overhand_barbell_dl',
      'apollon_axle_fat_gripz',
    ],
  },
  {
    id: 'thick_bar_deadlift',
    nameRu: 'Толстый гриф / Fat Gripz DOH',
    category: 'support',
    engineId: 'fat_gripz',
    summaryRu:
      'Толстобарная становая тяга (толстый гриф / Fat Gripz Blue) двойным прямым хватом без лямок — официальное событие Super Series Stage 2 (Two Hand DOH Blue Fat Gripz DL). Абсолютного WR/лидерборда нет — только кг (честно).',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    catalogExerciseIds: ['fat_bar_deadlift', 'fat_gripz_curl', 'farmer_walk_fat', 'apollon_axle_fat_gripz'],
  },
  {
    id: 'raptor_175',
    nameRu: 'Raptor 1.75″ (одной рукой)',
    category: 'support',
    engineId: 'raptor_175',
    summaryRu:
      'Одноручная тяга за толстую ручку 1.75″ (Raptor): хват по центру, ~параллельно, thumbless и hook запрещены; свободная рука не касается тела/снаряда.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    catalogExerciseIds: ['raptor_3', 'raptor_3_thumbless'],
  },
  {
    id: 'grandfather_clock',
    nameRu: 'Grandfather Clock / Hilt',
    category: 'support',
    engineId: 'grandfather_clock',
    summaryRu:
      'Вертикальная труба/ручка (Rogue Grandfather Clock / Grip Genie Hilt): хват DOH, thumbless запрещён, пальцы не под низ; вес может вращаться.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    catalogExerciseIds: ['grandfather_clock'],
  },
  {
    id: 'excalibur',
    nameRu: 'Excalibur 50 мм',
    category: 'support',
    engineId: 'excalibur',
    summaryRu:
      'Вращающаяся ручка 50 мм (Excalibur): хват по центру, DOH; классовая таблица SAR к одному числу WR не сводится — в приложении числовой ориентир не задан.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    catalogExerciseIds: ['excalibur_handle', 'excalibur_double_pull'],
  },
  {
    id: 'hub',
    nameRu: 'IronMind Hub',
    category: 'hub',
    engineId: 'hub',
    summaryRu:
      'Щипок за хаб (IronMind Hub): на старте все 5 подушечек пальцев касаются плиты у основания, хват «дверной ручкой» запрещён, Hub ~параллельно земле.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['hub_pinch'],
  },
  {
    id: 'saxon_bar',
    nameRu: 'Saxon Bar (3″×4″)',
    category: 'pinch',
    engineId: 'saxon_bar',
    summaryRu:
      'Двуручный щипок на прямоугольном грифе 3″×4″ (80×100 мм) или 2″×5″: пальцы и большой на противоположных плоскостях, DOH, костяшки вперёд.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['saxon_bar', 'saxon_bar_1h'],
  },
  {
    id: 'two_hand_pinch',
    nameRu: 'Двуручный щипок (2HP / Euro Pinch)',
    category: 'pinch',
    engineId: 'pinch_block',
    summaryRu:
      'Двуручный щипок на блоке/блинах (Euro Pinch, Pinch Block 80 мм): большой палец давит в плоскость, пальцы — с другой стороны; запястье нейтрально.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['euro_pinch_2h', 'pinch_block_80', 'pinch_block_60', 'country_crush_2'],
  },
  {
    id: 'ironmind_block',
    nameRu: 'IronMind Block (Blockbuster)',
    category: 'pinch',
    engineId: 'ironmind_block',
    summaryRu:
      'Щипок за блок IronMind (Blockbuster Pinch Grip Block): хват по центру, блок ~параллельно земле, thumbless запрещён; вес включает блок + pin + карабин.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['blockbuster_pinch', 'ironmind_block_pinch'],
  },
  {
    id: 'country_crush',
    nameRu: 'Country Crush 2″',
    category: 'pinch',
    engineId: 'country_crush',
    summaryRu:
      'Двуручный щипок на ручке Country Crush 2″: DOH, хват по центру, ~параллельно; thumbless запрещён, протяжка по ноге — No lift.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['country_crush_2', 'country_crush_1h', 'country_crush_3'],
  },
  {
    id: 'anvil',
    nameRu: 'Anvil (SSE)',
    category: 'pinch',
    engineId: 'anvil',
    summaryRu:
      'Щипок за наковальню SSE (Staniewicz Anvil, Worlds): Olympic pin ≤15″, thumbless запрещён, чрезмерно широкая сумо-стойка запрещена; SSE Anvil ≠ Rogue Anvil.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['anvil_hub'],
  },
  {
    id: 'coc_gripper',
    nameRu: 'CoC Gripper (эспандер)',
    category: 'crush',
    engineId: 'coc_gripper',
    summaryRu:
      'Сжатие эспандера Captains of Crush: сет не глубже кромки, 4 пальца на ручке, гриппер вертикально; No.3 = 280 lb — плоскость сертификации IronMind (оценка, не замер кг).',
    muscles: ['grip_crush', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['coc_gripper', 'coc_trainer', 'coc_no1', 'coc_no1_5', 'coc_no2', 'coc_no2_5', 'coc_no3'],
  },
  {
    id: 'silver_bullet',
    nameRu: 'CoC Silver Bullet (холд)',
    category: 'crush',
    engineId: 'silver_bullet',
    summaryRu:
      'Удержание патрона Silver Bullet эспандером CoC (No.2/No.3/No.4) на время: 4 пальца на ручке, гриппер вертикально, мизинец не касается; гриппер — новый из пакета.',
    muscles: ['grip_crush', 'finger_flexors', 'thumb', 'wrist_flexors'],
    catalogExerciseIds: ['silver_bullet_hold', 'silver_bullet_no2'],
  },
  {
    id: 'wrist_roller',
    nameRu: 'Wrist Roller (ролик)',
    category: 'wrist',
    summaryRu:
      'Подъём груза на ролике вращением кистей (сгибание/разгибание): дисциплина на выносливость предплечья и кисти; нормативов/WR в приложении нет — нет данных.',
    muscles: ['wrist_flexors', 'wrist_extensors', 'finger_flexors', 'brachioradialis'],
    catalogExerciseIds: ['wrist_roller', 'wrist_roller_db'],
    cuesRu: [
      'Накручивай трос кистями, предплечья на опоре; вверх-вниз = 1 подход (каталог ARM: wrist_roller)',
      'Запястье нейтрально под нагрузкой, без рывков корпусом',
    ],
    mistakesRu: [
      'Работа только сгибателями без разгибателей',
      'Рывки плечом и корпусом вместо кисти',
      'Слишком длинные подходы на старте',
    ],
  },
  {
    id: 'rim_lift',
    nameRu: 'Rim Lift (подъём за обод)',
    category: 'pinch',
    summaryRu:
      'Подъём диска/блина за обод (rim) щипковым захватом: формат GripSport/армлифтинга; в приложении нет правил и числового норматива — нет данных.',
    muscles: ['grip_pinch', 'thumb', 'finger_flexors', 'wrist_flexors'],
    catalogExerciseIds: ['plate_pinch_1h', 'plate_pinch_hold'],
    cuesRu: [
      'Хват за обод: большой палец давит в плоскость, пальцы — с другой стороны',
      'Запястье нейтрально, тяга без протяжки по ноге',
      'Хват по центру обода, без перекоса',
    ],
    mistakesRu: ['Большой пассивный', 'Запястье ломается под весом', 'Перекос и скольжение по ободу'],
  },
  {
    id: 'stub',
    nameRu: 'Stub (короткая ручка)',
    category: 'support',
    summaryRu:
      'Подъём груза за короткий толстый выступ/ручку (Stub) одной рукой: формат GripSport; правил и нормативов в приложении нет — нет данных.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors'],
    catalogExerciseIds: ['little_big_horn', 'grandfather_clock', 'kettlebell_hold'],
    cuesRu: [
      'Полный обхват короткой ручки, большой палец закрыт',
      'Запястье нейтрально',
      'Хват по центру, без протяжки о тело',
    ],
    mistakesRu: ['Хват «за кончики»', 'Локоть/плечо тянут вместо хвата', 'Спешка без настройки хвата'],
  },
];

export interface ArmliftGripDef {
  id: 'support' | 'pinch' | 'crush' | 'wrist';
  nameRu: string;
  summaryRu: string;
  /** Ключи ARMLIFT_MUSCLE_RU / ARM_MUSCLE_RU. */
  muscles: string[];
  cuesRu: string[];
  mistakesRu: string[];
}

export const ARMLIFT_GRIP_TYPES: readonly ArmliftGripDef[] = [
  {
    id: 'support',
    nameRu: 'Support · поддержка',
    summaryRu:
      'Удержание толстого/вращающегося грифа или ручки: Rolling Thunder, Apollon Axle, Fat Gripz, Raptor, вертикальные ручки.',
    muscles: ['grip_support', 'finger_flexors', 'thumb', 'wrist_flexors', 'wrist_extensors', 'brachioradialis'],
    cuesRu: [
      'DOH, костяшки вперёд, большой палец закрыт (thumbless запрещён)',
      'Запястье нейтрально, кулак — продолжение предплечья',
      'Без лямок и разнохвата; ручка ~параллельна земле',
    ],
    mistakesRu: [
      'Thumbless / hook / разнохват',
      'Протяжка по ноге и опора о тело',
      'Полка на бёдра и движение вниз (Axle)',
    ],
  },
  {
    id: 'pinch',
    nameRu: 'Pinch · щипок',
    summaryRu:
      'Захват пальцами и большим противоположных плоскостей: Saxon Bar, блоки, IronMind Block, Country Crush, Anvil, Hub (канон hub → grip_pinch), Euro Pinch.',
    muscles: ['grip_pinch', 'finger_flexors', 'thumb', 'wrist_flexors'],
    cuesRu: [
      'Большой палец давит в плоскость, пальцы — с другой стороны (NSCA: fingers-to-thumb)',
      'Хват по центру, снаряд ~параллелен земле',
      'Запястье нейтрально; для Hub — все 5 подушечек на базе',
    ],
    mistakesRu: [
      'Большой пассивен — вес уходит на пальцы',
      'Запястье ломается под весом',
      'Перекос/не по центру; хват «дверной ручкой» (Hub)',
    ],
  },
  {
    id: 'crush',
    nameRu: 'Crush · дробление',
    summaryRu:
      'Сжатие эспандера и удержание патрона: Captains of Crush, Silver Bullet; прогрессия по ступеням CoC и RPE, а не по % 1ПМ.',
    muscles: ['grip_crush', 'finger_flexors', 'thumb', 'wrist_flexors'],
    cuesRu: [
      'Сет не глубже кромки, 4 пальца на ручке',
      'Гриппер вертикально, мизинец не касается пули (Silver/CoC)',
      'Grip-RPE: объём RPE7 → интенсификация RPE8 → пик RPE9, максимум ≤1/нед в пике',
    ],
    mistakesRu: [
      'Глубокий или кривой сет',
      'Гриппер не вертикально',
      'Притёртый/чужой гриппер (Silver) и максимумы каждую неделю',
    ],
  },
  {
    id: 'wrist',
    nameRu: 'Wrist · кисть и предплечье',
    summaryRu:
      'Сгибание/разгибание кисти и пронация/супинация: wrist roller, ролик, экстензоры и сгибатели; база для всех хватов.',
    muscles: ['wrist_flexors', 'wrist_extensors', 'finger_flexors', 'brachioradialis', 'pronators', 'supinators'],
    cuesRu: [
      'Нейтраль запястья под нагрузкой, без рывков',
      'Разгибатели — обязательный блок: 3×15–20 RPE5 в плане хвата (buildGripRpe)',
      'Баланс flex/ext ≤1.5× (arm-injury-guard.checkWristBalance)',
    ],
    mistakesRu: [
      'Только сгибатели, без разгибателей',
      'Рывки кистью и корпусом',
      'Долгие холды без восстановления и разминки',
    ],
  },
];

export interface ArmliftSafetyDef {
  id: string;
  titleRu: string;
  detailRu: string;
  cueRu: string;
  sourceRu: string;
}

export const ARMLIFT_SAFETY: readonly ArmliftSafetyDef[] = [
  {
    id: 'pain_triage',
    titleRu: 'Боль: мышца vs сустав/связка',
    detailRu:
      'Мышечная крепатура 24–48 ч — норма адаптации; боль в суставе/связке, пульсация или щелчки — стоп движение, 3–5 дней отдыха, возврат на сниженной нагрузке. Дольше недели — к врачу (это не диагноз).',
    cueRu: 'Острая/стреляющая боль — немедленный стоп.',
    sourceRu: 'arm-grip-rpe.engine.ts (triageGripPain)',
  },
  {
    id: 'extensors',
    titleRu: 'Разгибатели запястья — обязательны',
    detailRu:
      'Grip-RPE план содержит экстензоры 3×15–20 RPE5 в каждой фазе (buildGripRpe); без них — перекос сгибатели/разгибатели.',
    cueRu: 'Добавляй 3×15–20 открываний в каждую неделю хвата.',
    sourceRu: 'arm-grip-rpe.engine.ts (buildGripRpe)',
  },
  {
    id: 'conditions',
    titleRu: 'Честность условий замера',
    detailRu:
      'RT другой версии (V1/V2), некалиброванные диски, жидкий мел (запрещён IronMind), холодный зал и нестандартный диаметр → замер тренировочный, не %WR.',
    cueRu: 'Проверь условия до попытки: калиброванные диски, обычный мел, ровная ручка.',
    sourceRu: 'armlift-conditions.engine.ts; arm-pro5-platform-rules.engine.ts',
  },
  {
    id: 'rules',
    titleRu: 'Формат и фолы',
    detailRu:
      'DOH без лямок/разнохвата, thumbless и hook запрещены на снарядах IronMind/AUSA; протяжка по ноге = No lift; сброс до down-сигнала или нет контроля 1 с (IronMind live) — No lift.',
    cueRu: 'Читай правила снаряда до зачёта — они отличаются от зальных.',
    sourceRu: 'arm-pro5-platform-rules.engine.ts; armlift-failure-modes.engine.ts',
  },
  {
    id: 'progression',
    titleRu: 'Прогрессия хвата',
    detailRu:
      'Grip-RPE: объём RPE7 → интенсификация RPE8 → пик RPE9; максимум ≤1 попытка/нед только в пике; делоад каждая 4-я неделя (−40–50% объёма, RPE ≤6).',
    cueRu: 'Не делать максимумы каждую неделю; при суставной боли пик отменяется.',
    sourceRu: 'arm-grip-rpe.engine.ts (buildGripRpe)',
  },
  {
    id: 'wrist_mobility',
    titleRu: 'Мобильность кисти',
    detailRu:
      'Внутренние ориентиры гониометрии (не федеральные нормативы): разгибание ≥70°, сгибание ≥75°, оппозиция большого до основания мизинца; ретест через 2 недели.',
    cueRu: 'Проверяй ROM кисти и большого пальца до тяжёлых блоков.',
    sourceRu: 'armlift-mobility.engine.ts',
  },
  {
    id: 'hand',
    titleRu: 'Кисть и антропометрия',
    detailRu:
      'Цена толстого грифа зависит от руки: размах <20 см, короткий большой или короткие пальцы → RT 60 мм и Saxon дороже, щипок и Hub дешевле (текстовая поправка, не штраф к %WR).',
    cueRu: 'Подбирай снаряд под руку, а не только по цифре.',
    sourceRu: 'armlift-hand.engine.ts (assessArmliftHand)',
  },
];

export const ARMLIFT_DISCLAIMER =
  'Учебная биомеханическая модель и практика хвата — не медицинский диагноз и не лечение. При боли или травме остановитесь и обратитесь к врачу.';

export function armliftDiscipline(id: ArmliftDisciplineId): ArmliftDisciplineDef {
  return ARMLIFT_DISCIPLINES.find((d) => d.id === id) ?? ARMLIFT_DISCIPLINES[0];
}

export function armliftCategoryRu(category: ArmliftCategory): string {
  return ARMLIFT_CATEGORY_RU[category] || category;
}
