/**
 * arm-biomechanics-wrestling.ts — структурированный контент вкладки «Армрестлинг»
 * в «Биомеханика-лаборатории» (BiomechanicsLabHub).
 *
 * Это только связки «техника → векторы → мышцы → слабые точки → упражнения» и
 * текстовые подсказки. Числа, углы, мышцы, упражнения и предупреждения НЕ
 * дублируются, а берутся из существующих ARM-движков:
 *  - `arm-biomechanics.engine.ts` — ARM_BIOMECH (12 мёртвых точек: углы/мышцы/упражнения),
 *  - `arm-technique-curriculum.engine.ts` — ARM_TECHNIQUE_DRILLS (кью/ошибки дриллов),
 *  - `arm-humerus-axis.engine.ts` + `arm-humerus-checklist.engine.ts` — ось кисть–локоть–плечо
 *    (Öğümsöğütlü & Özcan 2026, PMID 42204597; торсионный механизм — Kruczyński 2012, PMID 22534710),
 *  - `arm-injury-guard.engine.ts` — лимиты side/баланс кисти/новичковый hook,
 *  - `arm-types.ts` (ARM_MUSCLE_RU), `arm-labels-ru.ts` (ARM_TECH_RU),
 *  - `src/core/exercise-catalog-arm.ts` — названия упражнений.
 *
 * Все формулировки — практика/биомеханическая модель, не медицинский диагноз и
 * не назначение лечения. Новых числовых нормативов здесь нет.
 */
import type { ArmWeakPoint } from '../engines/arm/arm-biomechanics.engine';
import type { ArmTechniqueDrillId } from '../engines/arm/arm-technique-curriculum.engine';

export type ArmWrestlingTechniqueId = 'hook' | 'toproll' | 'press';

export type ArmWrestlingLeverage = 'inside' | 'outside' | 'lateral' | 'back' | 'grip';

export type ArmWrestlingVectorId =
  | 'cup'
  | 'pronation'
  | 'supination'
  | 'rising'
  | 'wrist_extension'
  | 'side_pressure'
  | 'back_pressure'
  | 'finger_containment';

export const ARM_WRESTLING_LEVERAGE_RU: Record<ArmWrestlingLeverage, string> = {
  inside: 'внутренний рычаг',
  outside: 'наружный рычаг',
  lateral: 'боковое давление',
  back: 'тяга на себя',
  grip: 'зацеп/кисть',
};

export interface ArmWrestlingVectorDef {
  id: ArmWrestlingVectorId;
  /** Название с английским термином стола. */
  nameRu: string;
  shortRu: string;
  leverage: ArmWrestlingLeverage;
  jointRu: string;
  /** Ключи ARM_MUSCLE_RU. */
  muscles: string[];
  /** Связь с ARM_BIOMECH (оттуда же углы, интенсивность и упражнения). */
  weakPoints: ArmWeakPoint[];
  cuesRu: string[];
  mistakesRu: string[];
}

export interface ArmWrestlingTechniqueDef {
  id: ArmWrestlingTechniqueId;
  taglineRu: string;
  leverage: ArmWrestlingLeverage;
  summaryRu: string;
  vectors: ArmWrestlingVectorId[];
  /** Ключи ARM_MUSCLE_RU. */
  muscles: string[];
  weakPoints: ArmWeakPoint[];
  /** Дриллы из ARM_TECHNIQUE_DRILLS (кью/ошибки рендерятся из движка). */
  drillIds: ArmTechniqueDrillId[];
  whenRu: string;
}

export interface ArmWrestlingNoteDef {
  id: string;
  titleRu: string;
  detailRu: string;
  cueRu: string;
  /** Откуда факт/формулировка (файл/исследование). Без внешних ссылок. */
  sourceRu: string;
}

export const ARM_WRESTLING_VECTORS: readonly ArmWrestlingVectorDef[] = [
  {
    id: 'cup',
    nameRu: 'Cupping · сгибание кисти',
    shortRu: 'Сгибание кисти к себе («чашка») держит соперника ниже и не даёт раскрыть кисть под тягой.',
    leverage: 'inside',
    jointRu: 'лучезапястный (flexion)',
    muscles: ['wrist_flexors', 'risers'],
    weakPoints: ['cup_start', 'cup_hold'],
    cuesRu: [
      'Ремень через фалангу, локоть ≤120°, кисть к мизинцу (РН): статика 10 с + динамика 6–10 (ARM_BIOMECH.cup_start)',
      'Супинируй первым, кисть к себе, локоть близко (дрилл hook_entry)',
    ],
    mistakesRu: [
      'Кисть разогнута на старте — рука открывается',
      'Хват за кончики и большой открыт',
      'Кисть складывается в сторону под нагрузкой',
    ],
  },
  {
    id: 'pronation',
    nameRu: 'Pronation · пронация',
    shortRu: 'Вращение кисти внутрь (к мизинцу) открывает кисть соперника и выводит руку в верх (toproll).',
    leverage: 'outside',
    jointRu: 'предплечье (pronator teres)',
    muscles: ['pronators', 'brachioradialis'],
    weakPoints: ['pron_open', 'pron_lock'],
    cuesRu: [
      'Локоть 90° у корпуса, вращение к мизинцу (РН), 5×5 heavy (ARM_BIOMECH.pron_open)',
      'Поднимай risers, разворот кисти, локоть на месте (дрилл toproll)',
    ],
    mistakesRu: ['Разворот без подъёма risers', 'Зацеп уходит — кисть раскрывается', 'Локоть отрывается от корпуса'],
  },
  {
    id: 'supination',
    nameRu: 'Supination · супинация',
    shortRu: 'Вращение кисти наружу (к большому пальцу) — вход в крюк и удержание внутреннего рычага.',
    leverage: 'inside',
    jointRu: 'предплечье (supination)',
    muscles: ['supinators', 'brachialis', 'wrist_flexors'],
    weakPoints: ['sup_cup', 'sup_drag'],
    cuesRu: [
      'Тяга локтя к бедру + супинация (drag to hip) (ARM_BIOMECH.sup_cup)',
      'Супинируй первым, кисть к себе, локоть близко, корпус за рукой (дрилл hook_entry)',
    ],
    mistakesRu: ['Вход пронацией вместо супинации', 'Локоть уходит — тяга разваливается', 'Тянут рукой без корпуса'],
  },
  {
    id: 'rising',
    nameRu: 'Rising · высота костяшек',
    shortRu: 'Подъём кисти и костяшек (лучевое отведение + разгибатели пальцев) решает, кто окажется выше руки.',
    leverage: 'outside',
    jointRu: 'кисть (radial deviation + пальцы)',
    muscles: ['risers', 'thumb', 'ulnar_deviators', 'radial_deviators'],
    weakPoints: ['rising_top'],
    cuesRu: [
      'Вертикальная ручка, подъём за счёт пальцев (Devon Larratt), без читинга плечом (ARM_BIOMECH.rising_top)',
      'Резина вокруг пальцев — не распахивать (ARM_BIOMECH.contain_fingers)',
    ],
    mistakesRu: [
      'Высота костяшек падает — соперник уходит выше руки',
      'Разворот без подъёма risers',
      'Зацеп уходит под нагрузкой',
    ],
  },
  {
    id: 'wrist_extension',
    nameRu: 'Wrist extension · разгибание кисти',
    shortRu:
      'Тыльное разгибание возвращает кисть в нейтраль при защите и балансирует сгибатели; под нагрузкой разгибание «открывает» кисть.',
    leverage: 'inside',
    jointRu: 'лучезапястный (extension)',
    muscles: ['wrist_extensors'],
    weakPoints: [],
    cuesRu: [
      'Ладони вниз, разгибание к себе; high-rep на жжение (каталог ARM: wrist_ext_bb)',
      'Держи баланс сгибатели/разгибатели ≤1.5× (arm-injury-guard.checkWristBalance)',
    ],
    mistakesRu: [
      'Кисть разогнута назад под нагрузкой — отдаёшь запястье (arm-humerus-axis)',
      'Перекос flex/ext >1.5× — только сгибатели, без разгибателей',
    ],
  },
  {
    id: 'side_pressure',
    nameRu: 'Side pressure · боковое давление',
    shortRu:
      'Давление вбок (приведение + внутренняя ротация плеча) дожимает к подушке; требует контроля кисти и уважения к плечевой кости.',
    leverage: 'lateral',
    jointRu: 'плечо (adduction + internal rotation)',
    muscles: ['side_pressure', 'shoulder_stab', 'core_anchor'],
    weakPoints: ['side_mid', 'side_pin'],
    cuesRu: [
      'Локоть на подушке, давление перпендикулярно, плавный налив, RIR ≥ 2 (дрилл press + ARM_BIOMECH)',
      'Прогрессия ≤10%/нед, первые 4 недели side ≤6 сетов/нед (arm-injury-guard.checkHumerusGuard)',
    ],
    mistakesRu: [
      'Рывок в начале и локоть в воздухе',
      'Вес выше готовности / ранний side без контроля кисти (humerus risk)',
      'Дожим на максимуме в защите при разбитой оси (humerus-danger)',
    ],
  },
  {
    id: 'back_pressure',
    nameRu: 'Back pressure · тяга на себя',
    shortRu:
      'Тяга корпусом и широчайшими на себя (lat drag) сжимает соперника и даёт пространство для hook или toproll.',
    leverage: 'back',
    jointRu: 'локоть/спина (lat drag)',
    muscles: ['back_pressure', 'brachialis', 'biceps_long'],
    weakPoints: ['back_start', 'back_drag'],
    cuesRu: [
      'Ремень вокруг запястья, тяга к себе как старт, локоть прижат (ARM_BIOMECH.back_start)',
      'Рука к карману/бедру, локоть прижат, корпус квадратом (антиротация) (ARM_BIOMECH.back_drag)',
    ],
    mistakesRu: [
      'Тянут только кистью вместо корпуса',
      'Кисть разгибается — зацеп теряется',
      'Потеря корпуса и скрут в сторону атаки',
    ],
  },
  {
    id: 'finger_containment',
    nameRu: 'Containment · пальцы и большой',
    shortRu: 'Закрытый зацеп пальцами и большим не даёт кисти раскрыться и удерживает high hand.',
    leverage: 'grip',
    jointRu: 'пальцы (pinch) + большой',
    muscles: ['grip_pinch', 'thumb', 'risers', 'grip_support'],
    weakPoints: ['contain_fingers'],
    cuesRu: [
      'Резина вокруг пальцев — не распахивать; pinch-удержание 10–20 с; support DOH без лямок (ARM_BIOMECH.contain_fingers)',
      'Глубокий зацеп, большой закрыт, запястье нейтрально (дрилл grip_set)',
    ],
    mistakesRu: ['Хват за кончики', 'Большой открыт — теряется hand control', 'Пальцы раскрываются под тягой'],
  },
];

export const ARM_WRESTLING_TECHNIQUES: readonly ArmWrestlingTechniqueDef[] = [
  {
    id: 'hook',
    taglineRu: 'Внутренний рычаг · супинация + cup',
    leverage: 'inside',
    summaryRu:
      'Затягивает соперника в плотный зацеп: супинация + сгибание кисти (cup), локоть идёт к бедру, тяга корпусом. Играет на терпении и плотном контроле кисти.',
    vectors: ['supination', 'cup', 'back_pressure', 'finger_containment'],
    muscles: ['supinators', 'brachialis', 'biceps_long', 'wrist_flexors', 'back_pressure'],
    weakPoints: ['sup_cup', 'sup_drag', 'cup_start', 'cup_hold', 'back_start', 'back_drag'],
    drillIds: ['hook_entry', 'start', 'grip_set', 'defense'],
    whenRu: 'Когда нужен плотный контроль и борьба «на себя»; не форсировать до постановки кисти и закрытого большого.',
  },
  {
    id: 'toproll',
    taglineRu: 'Наружный рычаг · пронация + rising',
    leverage: 'outside',
    summaryRu:
      'Разворачивает кисть наружу и поднимает костяшки (rising): соперник теряет зацеп. Требует пронации, высоты кисти и контроля пальцев.',
    vectors: ['pronation', 'rising', 'cup', 'wrist_extension', 'finger_containment', 'back_pressure'],
    muscles: [
      'pronators',
      'brachioradialis',
      'risers',
      'thumb',
      'ulnar_deviators',
      'radial_deviators',
      'back_pressure',
    ],
    weakPoints: ['pron_open', 'pron_lock', 'rising_top', 'cup_hold', 'contain_fingers'],
    drillIds: ['toproll', 'grip_set', 'start', 'posting'],
    whenRu: 'Против hook-игроков, когда пронация и высота костяшек позволяют развернуть кисть и удержать зацеп.',
  },
  {
    id: 'press',
    taglineRu: 'Боковое давление · плечо + кисть',
    leverage: 'lateral',
    summaryRu:
      'Давит вбок через приведение и внутреннюю ротацию плеча, локоть на подушке. Самый требовательный к оси кисть–локоть–плечо и контролю кисти.',
    vectors: ['side_pressure', 'cup', 'pronation', 'back_pressure'],
    muscles: ['side_pressure', 'shoulder_stab', 'core_anchor', 'wrist_flexors'],
    weakPoints: ['side_mid', 'side_pin', 'cup_start', 'cup_hold'],
    drillIds: ['press', 'posting', 'kings_move', 'start'],
    whenRu: 'Когда есть контроль кисти и позиция на подушке; без раннего side «на голом плече» и рывка в начале.',
  },
];

export const ARM_WRESTLING_LEVERS: readonly ArmWrestlingNoteDef[] = [
  {
    id: 'axis',
    titleRu: 'Ось кисть–локоть–плечо',
    detailRu:
      'Разрыв линии кисть–локоть–плечо и запястье позади плеча — маркер риска перелома плечевой кости (81,1% разобранных переломов; Öğümsöğütlü & Özcan 2026, PMID 42204597).',
    cueRu: 'Кисть впереди плеча, локоть-якорь, плечо в линии.',
    sourceRu: 'arm-humerus-axis.engine.ts; arm-humerus-checklist.engine.ts',
  },
  {
    id: 'posting',
    titleRu: 'Posting · упор в стол',
    detailRu:
      'Кисть выше плеча, давление в стол, локоть внутрь — позиция, из которой сопернику труднее поднять твою руку.',
    cueRu: 'Кисть выше, дави в стол, локоть внутрь, дыши ровно.',
    sourceRu: 'arm-technique-curriculum.engine.ts (ARM_TECHNIQUE_DRILLS.posting)',
  },
  {
    id: 'knuckle',
    titleRu: 'Высота костяшек (knuckle height)',
    detailRu: 'Кто выше костяшками — тот выше руки: rising и закрытый зацеп решают, кому достанется позиция.',
    cueRu: 'Поднимай risers, разворот кисти, локоть на месте.',
    sourceRu: 'arm-biomechanics.engine.ts (ARM_BIOMECH.rising_top)',
  },
  {
    id: 'elbow',
    titleRu: 'Угол локтя',
    detailRu:
      'Рабочие ориентиры локтя в точках движка — 90–120° (см. диапазоны у слабых точек); острый угол <90° под нагрузкой — стоп-сигнал humerus-danger.',
    cueRu: 'Не сгибай локоть <90° под нагрузкой; держи локоть-якорь.',
    sourceRu: 'arm-biomechanics.engine.ts; arm-humerus-checklist.engine.ts (assessHumerusDanger)',
  },
  {
    id: 'trunk',
    titleRu: 'Корпус как якорь',
    detailRu:
      'Тяга корпусом и широчайшими (back pressure) включает ноги и кор; ротация корпуса в сторону атаки — фактор риска перелома (p<0,001).',
    cueRu: 'Тяни корпусом, не кистью; корпус квадратом.',
    sourceRu: 'arm-humerus-axis.engine.ts; arm-biomechanics.engine.ts (back_start/back_drag)',
  },
  {
    id: 'pad',
    titleRu: 'Локоть на подушке (press/side)',
    detailRu:
      'Боковое давление идёт перпендикулярно через плечо, локоть на подушке; вес выше готовности и рывок в начале — типичные ошибки.',
    cueRu: 'Плавный налив, RIR ≥ 2, прогрессия ≤10%/нед.',
    sourceRu: 'arm-biomechanics.engine.ts (side_mid/side_pin); arm-injury-guard.engine.ts (checkHumerusGuard)',
  },
];

export const ARM_WRESTLING_SAFETY: readonly ArmWrestlingNoteDef[] = [
  {
    id: 'humerus_fracture',
    titleRu: 'Перелом плечевой кости: факторы риска',
    detailRu:
      'Видеоанализ 74 переломов диафиза плеча (Öğümsöğütlü & Özcan 2026, PMID 42204597): ротация корпуса в сторону атаки (p<0,001), разрыв оси кисть–локоть–плечо / запястье позади плеча (81,1%) и 62,2% — в защитной позиции.',
    cueRu: 'Держи ось, не скручивай корпус в сторону атаки, не герой в защите на максимуме.',
    sourceRu: 'arm-humerus-axis.engine.ts; arm-humerus-checklist.engine.ts',
  },
  {
    id: 'defense_side_max',
    titleRu: 'Защита + максимальное боковое',
    detailRu:
      'Дожим на максимуме в проигрыше, острый локоть (<90°), усталость и разбитая ось — стоп-сигналы humerus-danger; в защитной позиции переломы случаются чаще (62,2%).',
    cueRu: 'Уходи в ремень/изометрию, сдай позицию, не держи на кости.',
    sourceRu: 'arm-humerus-checklist.engine.ts (assessHumerusDanger)',
  },
  {
    id: 'beginner_hook',
    titleRu: 'Новичкам — без раннего hook',
    detailRu:
      'checkWristBalance: новичкам sup >6 сетов в первые 3 недели — риск связки локтя (UCL); hook на старте не форсировать.',
    cueRu: 'Первые недели — toproll-база и постановка кисти, hook дозированно.',
    sourceRu: 'arm-injury-guard.engine.ts (checkWristBalance)',
  },
  {
    id: 'side_volume',
    titleRu: 'Боковое давление: объём и прогрессия',
    detailRu:
      'Первые 4 недели side ≤6 сетов/нед, cap 9; прогрессия ≤10%/нед; RIR ≥ 2 на side (arm-injury-guard.checkHumerusGuard).',
    cueRu: 'Медленно, с контролем кисти; сторона — не «на голом плече».',
    sourceRu: 'arm-injury-guard.engine.ts (checkHumerusGuard); ARM_BIOMECH.side_mid',
  },
  {
    id: 'wrist_balance',
    titleRu: 'Баланс кисти и предплечья',
    detailRu: 'Pron/sup и flex/ext — не более 1.5× перекоса, ulnar/radial — не более 2× (checkWristBalance).',
    cueRu: 'Добавляй антагонист, а не только рабочий вектор.',
    sourceRu: 'arm-injury-guard.engine.ts (checkWristBalance)',
  },
  {
    id: 'warmup',
    titleRu: 'Разминка и холод',
    detailRu:
      'Холод и отсутствие разминки — практика/наблюдения клуба (не РКИ): разминка кисти, локтя и плеча 10–15 минут.',
    cueRu: 'Разомни кисть, локоть и плечо до тяжёлой работы; в холодном зале — длиннее.',
    sourceRu: 'arm-humerus-axis.engine.ts (coldNoWarmup)',
  },
  {
    id: 'pain_stop',
    titleRu: 'Боль — стоп',
    detailRu:
      'Острая или стреляющая боль, боль в суставе/связке — не тренировочная задача; это не диагноз, при сохранении боли обратитесь к врачу.',
    cueRu: 'Остановись, не «терпи» через боль.',
    sourceRu: 'arm-grip-rpe.engine.ts (triageGripPain); общий safety-принцип',
  },
];

export const ARM_WRESTLING_DISCLAIMER =
  'Учебная биомеханическая модель и практика стола — не медицинский диагноз и не лечение. При боли или травме остановитесь и обратитесь к врачу.';

export function armWrestlingTechnique(id: ArmWrestlingTechniqueId): ArmWrestlingTechniqueDef {
  return ARM_WRESTLING_TECHNIQUES.find((t) => t.id === id) ?? ARM_WRESTLING_TECHNIQUES[0];
}

export function armWrestlingVector(id: ArmWrestlingVectorId): ArmWrestlingVectorDef {
  return ARM_WRESTLING_VECTORS.find((v) => v.id === id) ?? ARM_WRESTLING_VECTORS[0];
}
