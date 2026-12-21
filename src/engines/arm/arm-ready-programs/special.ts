/**
 * arm-ready-programs/special.ts — 6 специальных программ:
 * female ×2, masters 40+, возврат к нагрузке, home/минимум, travel/поездка.
 * Все упражнения — реальные id каталога ARM (94 id); тексты без медицинских обещаний.
 */
import {
  bex,
  buildArmReadyProgram,
  type ArmBlueprintExercise,
  type ArmBlueprintSession,
  type ArmProgramProvenance,
  type ArmReadyProgram,
  type ArmReadyProgramBlueprint,
} from '../arm-ready-program.types';

const PROV_PROJECT: ArmProgramProvenance = {
  kind: 'project_method',
  checkedAt: '2026-12-21',
  note: 'Методика проекта: специальная структура собрана из фаз ARM-планировщика и упражнений каталога; не медицинская норма и не клиническое исследование.',
};
const PROV_PRACTICE: ArmProgramProvenance = {
  kind: 'practice',
  checkedAt: '2026-12-21',
  note: 'Практика армрестлинга/армлифтинга: тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.',
};

const S = (
  sessionTag: string,
  title: string,
  focus: string,
  exercises: ArmBlueprintExercise[],
): ArmBlueprintSession => ({ sessionTag, title, focus, exercises });

// ── Female ──

const femaleTable = (): ArmBlueprintSession =>
  S('TableHeavy', 'Стол — база (женский)', 'Cup, супинация/пронация и тяга в умеренном объёме', [
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
    bex('supination_hammer', 3, [10, 12], 2, { pct: 68 }),
    bex('pronation_strap', 3, [8, 10], 2),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 66 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const femaleTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника (женский)', 'Cup, ротации, rising, radial и containment', [
    bex('wrist_curl_db', 3, [12, 15], 3, { pct: 60 }),
    bex('pronation_strap', 2, [10, 12], 3),
    bex('supination_hammer', 2, [10, 12], 3, { pct: 60 }),
    bex('riser_lift_db', 2, [10, 12], 3, { pct: 58 }),
    bex('radial_dev', 2, [12, 15], 3, { pct: 58 }),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

const femaleSupport = (): ArmBlueprintSession =>
  S('Support', 'Поддержка (женский)', 'Задняя цепь, плечо, бицепс, кор и большой палец', [
    bex('back_pressure_low_row', 3, [10, 12], 2, { pct: 64 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('incline_curl_db', 3, [10, 12], 2, { pct: 64 }),
    bex('anti_rotation_hold', 2, { holdSec: 15 }, 3, { pct: 50 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

const femaleVolume = (): ArmBlueprintSession =>
  S('GripHeavy', 'Хват и предплечье (женский)', 'Fat Gripz, блины и предплечье без максимумов', [
    bex('farmer_walk_fat', 3, [8, 10], 2, { pct: 68 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('reverse_ez_curl', 3, [10, 12], 2, { pct: 64 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 58 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('plate_pinch_hold', 2, { holdSec: 12 }, 3, { pct: 62 }),
  ]);

// ── Masters 40+ ──

const mastersTable = (): ArmBlueprintSession =>
  S('TableHeavy', 'Стол — 40+, умеренно', 'Cup, супинация/пронация и тяга без максимумов', [
    bex('wrist_curl_db', 2, [8, 10], 3, { pct: 68 }),
    bex('supination_hammer', 2, [10, 12], 3, { pct: 64 }),
    bex('pronation_strap', 2, [8, 10], 3),
    bex('lat_drag_belt', 2, [8, 10], 3, { pct: 64 }),
    bex('external_rotation_band', 2, [12, 20], 3),
    bex('side_belt_table', 2, [10, 12], 3),
  ]);

const mastersTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника 40+', 'Технические повторы и containment без тяжёлых весов', [
    bex('wrist_curl_db', 2, [12, 15], 3, { pct: 58 }),
    bex('pronation_strap', 2, [12, 15], 3),
    bex('supination_hammer', 2, [12, 15], 3, { pct: 58 }),
    bex('radial_dev', 2, [12, 15], 3, { pct: 56 }),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
    bex('external_rotation_band', 2, [12, 20], 3),
  ]);

const mastersSupport = (): ArmBlueprintSession =>
  S('Support', 'Поддержка 40+', 'Задняя цепь, плечо, бицепс, кор и палец', [
    bex('back_pressure_low_row', 2, [10, 12], 3, { pct: 62 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('incline_curl_db', 2, [10, 12], 3, { pct: 62 }),
    bex('anti_rotation_hold', 2, { holdSec: 15 }, 3, { pct: 48 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

// ── Возврат к нагрузке ──

const rtlIsometric = (): ArmBlueprintSession =>
  S('TableTech', 'Возврат — изометрия и контроль', 'Мягкие изометрические холды и плечо без внешней нагрузки', [
    bex('table_pushdown_iso', 2, { holdSec: 8 }, 4),
    bex('hook_hold_iso', 2, { holdSec: 12 }, 4),
    bex('rising_hold_iso', 2, { holdSec: 12 }, 4),
    bex('external_rotation_band', 2, [15, 20], 4),
    bex('wrist_ext_band', 2, [15, 20], 4),
  ]);

const rtlBands = (): ArmBlueprintSession =>
  S(
    'ArmWrestlingBase',
    'Возврат — резинки и лёгкие гантели',
    'Cup, пронация/супинация и containment в щадящем режиме',
    [
      bex('wrist_curl_db', 2, [12, 15], 4, { pct: 45 }),
      bex('pronation_strap', 2, [12, 15], 4),
      bex('supination_hammer', 2, [12, 15], 4, { pct: 45 }),
      bex('finger_containment_band', 2, [12, 15], 4),
      bex('external_rotation_band', 2, [15, 20], 4),
    ],
  );

const rtlRecovery = (): ArmBlueprintSession =>
  S('Recovery', 'Возврат — восстановительная', 'Разгибатели, ротаторы плеча, палец и back pressure', [
    bex('wrist_ext_band', 2, [15, 20], 4),
    bex('external_rotation_band', 2, [15, 20], 4),
    bex('internal_rotation_band', 2, [15, 20], 4),
    bex('thumb_opposition_band', 2, [12, 15], 4),
    bex('back_hold_table_iso', 2, { holdSec: 15 }, 4),
  ]);

// ── Home / travel ──

const homeArm = (): ArmBlueprintSession =>
  S('FullArm', 'Дом — фулл-арм', 'Cup, пронация/супинация, rising и молот с гантелями и резинками', [
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
    bex('pronation_strap', 3, [8, 10], 2),
    bex('supination_hammer', 3, [8, 10], 2, { pct: 70 }),
    bex('riser_lift_db', 2, [10, 12], 2, { pct: 62 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 66 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const homeBack = (): ArmBlueprintSession =>
  S('BackPress', 'Дом — тяга и кисть', 'Back pressure резинкой, cup, молот, radial и палец', [
    bex('back_hold_table_iso', 3, { holdSec: 20 }, 2),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('side_belt_table', 2, [8, 12], 2),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 64 }),
    bex('radial_dev', 2, [12, 15], 3, { pct: 58 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

const homeSupport = (): ArmBlueprintSession =>
  S('Support', 'Дом — поддержка', 'Тяга, бицепс, плечо, разгибатели и containment', [
    bex('back_hold_table_iso', 3, { holdSec: 20 }, 2),
    bex('wrist_curl_db', 3, [12, 15], 2, { pct: 60 }),
    bex('incline_curl_db', 3, [10, 12], 2, { pct: 64 }),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

const travelFull = (): ArmBlueprintSession =>
  S('FullArm', 'Поездка — фулл-арм на резинках', 'Пронация, супинация, rising, containment и плечо', [
    bex('pronation_strap', 3, [12, 15], 3),
    bex('hook_hold_iso', 2, { holdSec: 15 }, 3),
    bex('rising_hold_iso', 2, { holdSec: 15 }, 3),
    bex('side_belt_table', 2, [10, 12], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
    bex('external_rotation_band', 2, [15, 20], 3),
  ]);

const travelRecovery = (): ArmBlueprintSession =>
  S('Support', 'Поездка — поддержка и восстановление', 'Разгибатели, ротаторы плеча, палец и back pressure резинкой', [
    bex('wrist_ext_band', 3, [15, 20], 3),
    bex('external_rotation_band', 3, [15, 20], 3),
    bex('internal_rotation_band', 2, [15, 20], 3),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('back_hold_table_iso', 2, { holdSec: 20 }, 3),
    bex('hook_hold_iso', 2, { holdSec: 15 }, 3),
  ]);

const blueprint = (spec: ArmReadyProgramBlueprint): ArmReadyProgram => buildArmReadyProgram(spec);

export const ARM_READY_PROGRAMS_SPECIAL: ArmReadyProgram[] = [
  // 1
  blueprint({
    id: 'spec_female_base_4w',
    segment: 'special',
    title: 'Женский базовый блок (4 нед)',
    subtitle: 'Женский — база армрестлинга',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['женский', 'female', 'women', 'special', 'новичок', 'сила', 'армрестлинг', '4 недели'],
    provenance: PROV_PROJECT,
    focus: 'Мягкий вход: стол, техника и поддержка с акцентом на контроль и восстановление',
    sessions: [femaleTable(), femaleTech(), femaleSupport()],
  }),
  // 2
  blueprint({
    id: 'spec_female_strength_8w',
    segment: 'special',
    title: 'Женский силовой блок (8 нед)',
    subtitle: 'Женский — сила и объём',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'grip_support'],
      benchmarkKeys: ['wristCurlLb', 'pronHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['женский', 'female', 'women', 'special', 'средний', 'сила', 'армрестлинг', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Стол, техника, поддержка и хват: 4 дня без максимумов и с контролем RIR',
    sessions: [femaleTable(), femaleSupport(), femaleTech(), femaleVolume()],
  }),
  // 3
  blueprint({
    id: 'spec_masters40_6w',
    segment: 'special',
    title: 'Masters 40+: умеренный блок (6 нед)',
    subtitle: '40+ — 2 тяжёлых максимум',
    discipline: 'armwrestling',
    goals: ['strength', 'maintenance'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder', 'acute_pain'],
    tags: ['40+', 'masters40', 'masters', 'special', 'сила', 'поддержание', 'армрестлинг', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Больше восстановления: 2–3 подхода, RIR 3, без максимальных усилий',
    sessions: [mastersTable(), mastersTech(), mastersSupport()],
  }),
  // 4
  blueprint({
    id: 'spec_return_to_load_6w',
    segment: 'special',
    title: 'Возврат к нагрузке: щадящий вход (6 нед)',
    subtitle: 'Return-to-load — низкий объём',
    discipline: 'armwrestling',
    goals: ['maintenance', 'strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    phases: ['accumulation', 'accumulation', 'accumulation', 'accumulation', 'accumulation', 'accumulation'],
    equipmentProfiles: ['home_minimal', 'full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors'] },
    contraindications: ['acute_pain', 'elbow', 'wrist', 'humerus'],
    tags: ['возврат', 'return_to_load', 'return', 'special', 'поддержание', 'армрестлинг', '6 недель'],
    provenance: PROV_PROJECT,
    focus:
      'Изометрия, резинки и лёгкие гантели: RIR 4, низкий объём, без максимальных усилий; при боли — стоп и к специалисту',
    sessions: [rtlIsometric(), rtlBands(), rtlRecovery()],
  }),
  // 5
  blueprint({
    id: 'spec_home_minimal_6w',
    segment: 'special',
    title: 'Дом/минимум: только гантели и резинки (6 нед)',
    subtitle: 'Домашний минимум',
    discipline: 'armwrestling',
    goals: ['hypertrophy'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['home_minimal'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['home', 'home_minimal', 'дом', 'минимум', 'special', 'масса', 'армрестлинг', '6 недель'],
    provenance: PROV_PROJECT,
    focus: '6 недель дома: cup, ротации, тяга, молот и поддержка без зала и спецснарядов',
    sessions: [homeArm(), homeBack(), homeSupport()],
  }),
  // 6
  blueprint({
    id: 'spec_travel_4w',
    segment: 'special',
    title: 'Поездка/отель: резинки и поддержание формы (4 нед, 2 дн)',
    subtitle: 'Travel — 2 дня в неделю',
    discipline: 'armwrestling',
    goals: ['maintenance'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 2,
    equipmentProfiles: ['travel', 'full_gym'],
    implements: [],
    requires: { minLevel: 'beginner' },
    contraindications: ['elbow', 'wrist', 'shoulder', 'acute_pain'],
    tags: ['travel', 'поездка', 'отель', 'special', 'поддержание', '2 дня', 'армрестлинг', '4 недели'],
    provenance: PROV_PROJECT,
    focus: 'Только резинки: 2 сессии в неделю поддерживают векторы стола в командировке',
    sessions: [travelFull(), travelRecovery()],
  }),
];
