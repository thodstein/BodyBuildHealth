/**
 * arm-ready-programs/armwrestling.ts — 28 готовых программ армрестлинга:
 * 4 стиля (hook/toproll/press/balanced) × уровни/цели/длительности/дни,
 * с полным weeksPlan (сессии → упражнения каталога ARM с сетами/повторами/RIR/нагрузкой).
 * Все упражнения — реальные id из `exercise-catalog-arm.ts` (94 id).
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

const PROV_PRACTICE: ArmProgramProvenance = {
  kind: 'practice',
  checkedAt: '2026-12-21',
  note: 'Практика армрестлинга: тренировочные схемы и упражнения каталога ARM; не медицинская норма и не клиническое исследование.',
};
const PROV_PROJECT: ArmProgramProvenance = {
  kind: 'project_method',
  checkedAt: '2026-12-21',
  note: 'Методика проекта: структура собрана из фаз ARM-планировщика и каталога упражнений; не медицинская норма и не клиническое исследование.',
};

const S = (
  sessionTag: string,
  title: string,
  focus: string,
  exercises: ArmBlueprintExercise[],
): ArmBlueprintSession => ({ sessionTag, title, focus, exercises });

// ── Hook (супинация + cup + тяга на себя) ──

const hookTableHeavy = (beginner: boolean): ArmBlueprintSession =>
  beginner
    ? S('TableHeavy', 'Стол — хук, тяжёлая (новичок)', 'Супинация, cup и тяга на себя в щадящем объёме', [
        bex('wrist_curl_db', 3, [6, 8], 2, { pct: 78 }),
        bex('supination_hammer', 3, [8, 10], 2, { pct: 74 }),
        bex('preacher_hammer', 3, [8, 12], 2, { pct: 70 }),
        bex('lat_drag_belt', 3, [8, 10], 2, { pct: 72 }),
        bex('external_rotation_band', 2, [12, 20], 2),
        bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
      ])
    : S('TableHeavy', 'Стол — хук, тяжёлая', 'Супинация, cup и тяга на себя в хук-векторе', [
        bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 84 }),
        bex('supination_cable', 4, [5, 7], 1, { pct: 84 }),
        bex('hook_drag_cable', 3, [6, 8], 2, { pct: 78 }),
        bex('hammer_belt', 3, [6, 8], 2, { pct: 76 }),
        bex('lat_drag_belt', 3, [6, 8], 2, { pct: 78 }),
        bex('external_rotation_band', 2, [12, 20], 2),
      ]);

const hookTableCup = (beginner: boolean): ArmBlueprintSession =>
  beginner
    ? S('TableCup', 'Стол — cup-база (новичок)', 'Cup, ulnar/radial и супинация без тяжёлых максимальных усилий', [
        bex('wrist_curl_db', 3, [6, 8], 2, { pct: 76 }),
        bex('ulnar_dev', 2, [10, 12], 3, { pct: 62 }),
        bex('supination_hammer', 3, [8, 10], 2, { pct: 74 }),
        bex('preacher_hammer', 2, [10, 12], 2, { pct: 68 }),
        bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
        bex('external_rotation_band', 2, [12, 20], 2),
      ])
    : S('TableCup', 'Стол — cup и зацеп', 'Cup-вектор и супинация под углом стола', [
        bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 84 }),
        bex('cup_to_little', 3, [6, 8], 2, { pct: 76 }),
        bex('cup_to_thumb', 3, [6, 8], 2, { pct: 76 }),
        bex('supination_cable', 2, [6, 8], 2, { pct: 80 }),
        bex('scott_hook_curl', 3, [8, 10], 2, { pct: 74 }),
        bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
      ]);

const hookBackHeavy = (): ArmBlueprintSession =>
  S('BackPress', 'Тяга на себя — хук', 'Back pressure и hook drag: тяга локтя к бедру под нагрузкой', [
    bex('lat_drag_belt', 4, [5, 7], 1, { pct: 84 }),
    bex('hook_drag_cable', 3, [6, 8], 2, { pct: 78 }),
    bex('row_strap_hip', 3, [8, 10], 2, { pct: 75 }),
    bex('hammer_belt', 3, [6, 8], 2, { pct: 76 }),
    bex('supination_cable', 3, [6, 8], 2, { pct: 80 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hookHammer = (): ArmBlueprintSession =>
  S('Hammer', 'Молот — сгибатель локтя', 'Брахиалис и предплечье: сила зацепа и подъёма', [
    bex('hammer_curl_thick', 4, [6, 8], 1, { pct: 80 }),
    bex('hammer_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 68 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_curl_bb', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 62 }),
  ]);

const hookTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника хука', 'Контроль кисти, изометрия hook и containment пальцев', [
    bex('supination_hammer', 3, [10, 12], 3, { pct: 64 }),
    bex('hook_hold_iso', 3, { holdSec: 15 }, 3),
    bex('wrist_curl_db', 3, [12, 15], 3, { pct: 64 }),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
  ]);

const hookSupport = (): ArmBlueprintSession =>
  S('Support', 'Поддержка — хук', 'Задняя цепь, сгибатель локтя и стабильность плеча без стола', [
    bex('back_pressure_low_row', 3, [8, 12], 2, { pct: 68 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 66 }),
    bex('incline_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('anti_rotation_hold', 2, { holdSec: 20 }, 3, { pct: 55 }),
  ]);

const hookEndurance = (): ArmBlueprintSession =>
  S(
    'FullArm',
    'Фулл-арм — хук, выносливость',
    'Высокоповторная ёмкость кисти, супинации и containment для длинных боёв',
    [
      bex('wrist_curl_db', 3, [15, 20], 2, { pct: 58 }),
      bex('supination_hammer', 3, [15, 20], 2, { pct: 58 }),
      bex('finger_containment_band', 3, [15, 20], 2),
      bex('back_hold_table_iso', 3, { holdSec: 30 }, 2, { pct: 55 }),
      bex('wrist_ext_band', 2, [15, 20], 3),
      bex('external_rotation_band', 2, [15, 20], 3),
    ],
  );

// ── Toproll (пронация + rising + брахиорадиалис) ──

const toprollHeavy = (beginner: boolean): ArmBlueprintSession =>
  beginner
    ? S('TablePronation', 'Стол — топролл, тяжёлая (новичок)', 'Пронация, rising и тяга на себя в щадящем объёме', [
        bex('pronation_strap', 3, [6, 8], 2),
        bex('riser_lift_db', 3, [8, 10], 2, { pct: 72 }),
        bex('wrist_curl_db', 3, [6, 8], 2, { pct: 76 }),
        bex('lat_drag_belt', 3, [8, 10], 2, { pct: 70 }),
        bex('preacher_hammer', 3, [8, 12], 2, { pct: 68 }),
        bex('finger_containment_hold', 2, { holdSec: 12 }, 2),
      ])
    : S('TablePronation', 'Стол — пронация, тяжёлая', 'Пронация и rising под нагрузкой, удержание линии кисти', [
        bex('pronation_cable', 4, [5, 7], 1, { pct: 84 }),
        bex('riser_lift', 4, [6, 8], 2, { pct: 78 }),
        bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
        bex('lat_drag_belt', 3, [6, 8], 2, { pct: 78 }),
        bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
        bex('finger_containment_hold', 2, { holdSec: 15 }, 2),
      ]);

const toprollGrip = (beginner: boolean): ArmBlueprintSession =>
  beginner
    ? S('GripHeavy', 'Хват — тяжёлая (новичок)', 'Базовая поддержка хвата и предплечья без спецснарядов', [
        bex('fat_gripz_curl', 3, [8, 10], 2, { pct: 68 }),
        bex('wrist_curl_db', 3, [8, 10], 2, { pct: 74 }),
        bex('preacher_hammer', 3, [8, 12], 2, { pct: 68 }),
        bex('reverse_curl_cable', 3, [8, 10], 2, { pct: 68 }),
        bex('lat_drag_belt', 3, [8, 10], 2, { pct: 68 }),
        bex('external_rotation_band', 2, [12, 20], 2),
      ])
    : S('GripHeavy', 'Хват — тяжёлая', 'Поддержка хвата, брахиалис/брахиорадиалис и back pressure', [
        bex('farmer_walk_fat', 3, [6, 8], 2, { pct: 78 }),
        bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 82 }),
        bex('hammer_curl_thick', 3, [6, 8], 2, { pct: 76 }),
        bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
        bex('lat_drag_belt', 3, [6, 8], 2, { pct: 76 }),
        bex('external_rotation_band', 2, [12, 20], 2),
      ]);

const toprollTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника топролла', 'Пронация-пульсы, rising-изометрия и containment пальцев', [
    bex('pronation_pulses', 3, [12, 15], 3, { pct: 60 }),
    bex('rising_hold_iso', 3, { holdSec: 20 }, 3),
    bex('wrist_curl_db', 3, [10, 12], 3, { pct: 64 }),
    bex('finger_containment_band', 3, [12, 15], 3),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
  ]);

const toprollSupport = (): ArmBlueprintSession =>
  S('Support', 'Поддержка — топролл', 'Задняя цепь и сгибатель локтя для удержания линии', [
    bex('back_pressure_low_row', 3, [8, 12], 2, { pct: 68 }),
    bex('side_belt_table', 2, [8, 12], 2),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 66 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('anti_rotation_hold', 2, { holdSec: 20 }, 3, { pct: 55 }),
  ]);

const toprollEndurance = (): ArmBlueprintSession =>
  S('TablePronation', 'Стол — топролл, выносливость', 'Высокоповторная пронация, rising и containment', [
    bex('pronation_strap', 3, [12, 15], 2),
    bex('riser_lift_db', 3, [12, 15], 2, { pct: 60 }),
    bex('wrist_curl_db', 3, [15, 20], 2, { pct: 58 }),
    bex('finger_containment_hold', 3, { holdSec: 25 }, 2),
    bex('radial_dev', 3, [15, 20], 2, { pct: 58 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
  ]);

// ── Press (боковое давление + жимовая цепь + плечо/кор) ──

const pressMainBeginner = (): ArmBlueprintSession =>
  S('SidePress', 'Боковое давление — база (новичок)', 'Безопасное боковое ремнём и жимовая цепь без максимумов', [
    bex('side_belt_table', 2, [6, 8], 2),
    bex('press_chain_pushdown', 2, [10, 12], 2, { pct: 62 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('anti_rotation_hold', 2, { holdSec: 15 }, 2, { pct: 55 }),
  ]);

const pressMainStandard = (): ArmBlueprintSession =>
  S('SidePress', 'Боковое давление — тяжёлая', 'Боковое ремнём на столе + жимовая цепь, RIR≥2', [
    bex('side_belt_table', 3, [5, 7], 2),
    bex('press_chain_pushdown', 2, [8, 10], 2, { pct: 68 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 80 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('anti_rotation_hold', 2, { holdSec: 15 }, 2, { pct: 55 }),
  ]);

const pressTableHeavy = (): ArmBlueprintSession =>
  S('TableHeavy', 'Стол — пресс-акцент', 'Боковое с гантелью на скамье + база пронации/cup под нагрузкой', [
    bex('side_press_db_bench', 3, [4, 6], 2, { pct: 80 }),
    bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 80 }),
    bex('pronation_cable', 3, [5, 7], 1, { pct: 80 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('hammer_belt', 3, [6, 8], 2, { pct: 76 }),
  ]);

const pressTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника пресса', 'Изометрия бокового, контроль кисти и пальца', [
    bex('table_pushdown_iso', 3, { holdSec: 10 }, 3),
    bex('wrist_curl_db', 2, [10, 12], 3, { pct: 62 }),
    bex('pronation_strap', 2, [10, 12], 3),
    bex('external_rotation_band', 2, [12, 20], 3),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
  ]);

const pressSupportNoSide = (): ArmBlueprintSession =>
  S('Support', 'Поддержка — пресс', 'Задняя цепь, разгибатели и плечо без дополнительного бокового объёма', [
    bex('back_pressure_low_row', 3, [8, 12], 2, { pct: 68 }),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 66 }),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('radial_dev', 2, [15, 20], 3, { pct: 58 }),
    bex('anti_rotation_hold', 2, { holdSec: 20 }, 3, { pct: 50 }),
  ]);

const pressArmBase = (): ArmBlueprintSession =>
  S('ArmWrestlingBase', 'База армрестлинга', 'Cup, пронация и тяга без бокового давления', [
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
    bex('pronation_strap', 3, [8, 10], 2),
    bex('riser_lift_db', 2, [10, 12], 2, { pct: 62 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 70 }),
    bex('preacher_hammer', 3, [8, 12], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const pressEndurance = (): ArmBlueprintSession =>
  S(
    'SidePress',
    'Боковое давление — выносливость',
    'Высокоповторное боковое ремнём и жимовая цепь для длинных матчей',
    [
      bex('side_belt_table', 3, [12, 15], 2),
      bex('press_chain_pushdown', 3, [12, 15], 2, { pct: 58 }),
      bex('wrist_curl_db', 3, [15, 20], 2, { pct: 58 }),
      bex('pronation_strap', 3, [12, 15], 2),
      bex('external_rotation_band', 2, [15, 20], 3),
      bex('anti_rotation_hold', 2, { holdSec: 25 }, 2, { pct: 50 }),
    ],
  );

// ── Balanced (универсальные) ──

const balancedHeavy = (beginner: boolean): ArmBlueprintSession =>
  beginner
    ? S('TableHeavy', 'Стол — база, тяжёлая (новичок)', 'Cup, пронация/супинация и тяга в щадящем объёме', [
        bex('wrist_curl_db', 3, [6, 8], 2, { pct: 76 }),
        bex('pronation_strap', 3, [6, 8], 2),
        bex('supination_hammer', 3, [8, 10], 2, { pct: 74 }),
        bex('lat_drag_belt', 3, [8, 10], 2, { pct: 70 }),
        bex('preacher_hammer', 3, [8, 12], 2, { pct: 68 }),
        bex('external_rotation_band', 2, [12, 20], 2),
      ])
    : S('TableHeavy', 'Стол — база, тяжёлая', 'Cup + пронация + супинация + тяга на себя', [
        bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 84 }),
        bex('pronation_cable', 3, [5, 7], 1, { pct: 82 }),
        bex('supination_cable', 3, [5, 7], 1, { pct: 80 }),
        bex('lat_drag_belt', 3, [6, 8], 2, { pct: 78 }),
        bex('hammer_curl_thick', 3, [6, 8], 2, { pct: 76 }),
        bex('external_rotation_band', 2, [12, 20], 2),
      ]);

const balancedTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника базы', 'Cup, ротации, rising и radial в техническом режиме', [
    bex('wrist_curl_db', 3, [10, 12], 3, { pct: 64 }),
    bex('pronation_strap', 3, [10, 12], 3),
    bex('supination_hammer', 3, [10, 12], 3, { pct: 64 }),
    bex('riser_lift_db', 2, [10, 12], 3, { pct: 60 }),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
  ]);

const balancedGrip = (): ArmBlueprintSession =>
  S('GripHeavy', 'Хват — база', 'Поддержка, щипок и предплечье для устойчивости кисти', [
    bex('farmer_walk_fat', 3, [6, 8], 2, { pct: 78 }),
    bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 82 }),
    bex('hammer_curl_thick', 3, [6, 8], 2, { pct: 76 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const balancedSupport = (): ArmBlueprintSession =>
  S('Support', 'Поддержка — база', 'Задняя цепь, плечо, кор и разгибатели', [
    bex('back_pressure_low_row', 3, [8, 12], 2, { pct: 68 }),
    bex('side_belt_table', 2, [8, 12], 2),
    bex('incline_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('anti_rotation_hold', 2, { holdSec: 20 }, 3, { pct: 55 }),
  ]);

const balancedHammer = (): ArmBlueprintSession =>
  S('Hammer', 'Молот — база', 'Брахиалис, брахиорадиалис и разгибатели', [
    bex('hammer_curl_thick', 4, [6, 8], 1, { pct: 80 }),
    bex('hammer_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 68 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_curl_bb', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 62 }),
  ]);

const balancedEndurance = (): ArmBlueprintSession =>
  S('ArmWrestlingBase', 'База — выносливость', 'Высокоповторная ёмкость cup/пронации/супинации/rising', [
    bex('wrist_curl_db', 3, [15, 20], 2, { pct: 58 }),
    bex('pronation_strap', 3, [12, 15], 2),
    bex('supination_hammer', 3, [12, 15], 2, { pct: 58 }),
    bex('riser_lift_db', 3, [12, 15], 2, { pct: 58 }),
    bex('hammer_curl_thick', 3, [12, 15], 2, { pct: 62 }),
    bex('external_rotation_band', 2, [15, 20], 3),
  ]);

const balancedFullArm = (): ArmBlueprintSession =>
  S('FullArm', 'Фулл-арм — база', 'Все векторы стола в одной сессии', [
    bex('wrist_curl_belt', 3, [8, 10], 2, { pct: 72 }),
    bex('pronation_cable', 3, [8, 10], 2, { pct: 72 }),
    bex('supination_cable', 3, [8, 10], 2, { pct: 72 }),
    bex('riser_lift', 3, [8, 10], 2, { pct: 70 }),
    bex('hammer_curl_thick', 3, [8, 10], 2, { pct: 72 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 72 }),
  ]);

const supportGripPro = (): ArmBlueprintSession =>
  S('SupportGrip', 'Хват — поддержка (PRO)', 'Поддержка хвата, щипок и тяга без максимальных синглов', [
    bex('farmer_walk_fat', 3, [6, 8], 2, { pct: 78 }),
    bex('back_pressure_low_row', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('plate_pinch_hold', 2, { holdSec: 12 }, 2, { pct: 70 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

// ── Home-минимум (гантели/резинки, без зала) ──

const homeFullArm = (): ArmBlueprintSession =>
  S('FullArm', 'Дом — фулл-арм', 'Cup/пронация/супинация/rising с гантелями и резинками', [
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 72 }),
    bex('pronation_strap', 3, [8, 10], 2),
    bex('supination_hammer', 3, [8, 10], 2, { pct: 72 }),
    bex('riser_lift_db', 2, [10, 12], 2, { pct: 64 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const homeBackSession = (): ArmBlueprintSession =>
  S('BackPress', 'Дом — тяга и кисть', 'Изометрия back pressure, cup и пальцы резинкой', [
    bex('back_hold_table_iso', 3, { holdSec: 20 }, 2),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 68 }),
    bex('side_belt_table', 2, [8, 12], 2),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

const homeSupportSession = (): ArmBlueprintSession =>
  S('Support', 'Дом — поддержка', 'Тяга, бицепс, плечо, radial и большой палец', [
    bex('back_hold_table_iso', 3, { holdSec: 20 }, 2),
    bex('wrist_curl_db', 3, [12, 15], 2, { pct: 62 }),
    bex('incline_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

const blueprint = (spec: ArmReadyProgramBlueprint): ArmReadyProgram => buildArmReadyProgram(spec);

export const ARM_READY_PROGRAMS_ARMWRESTLING: ArmReadyProgram[] = [
  // 1
  blueprint({
    id: 'aw_hook_beginner_4w',
    segment: 'armwrestling',
    title: 'Хук: база для новичка (4 нед)',
    subtitle: 'Хук — стартовая техника',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['hook'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'supinators', 'brachialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'hook', 'хук', 'новичок', 'сила', 'стол', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'Мягкий вход в хук: cup, супинация и тяга на себя без максимальных нагрузок',
    sessions: [hookTableHeavy(true), hookTech(), hookSupport()],
  }),
  // 2
  blueprint({
    id: 'aw_hook_strength_8w',
    segment: 'armwrestling',
    title: 'Хук: силовой блок (8 нед)',
    subtitle: 'Хук — сила и drag',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['hook'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['wrist_flexors', 'supinators', 'brachialis'],
      benchmarkKeys: ['cupHoldSec', 'wristCurlLb'],
    },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'hook', 'хук', 'средний', 'сила', 'стол', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлый стол + техника + back pressure и молот: сила хука на 8 недель',
    sessions: [hookTableHeavy(false), hookTech(), hookBackHeavy(), hookSupport()],
  }),
  // 3
  blueprint({
    id: 'aw_hook_hypertrophy_6w',
    segment: 'armwrestling',
    title: 'Хук: объём предплечья (6 нед)',
    subtitle: 'Хук — гипертрофия',
    discipline: 'armwrestling',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['hook'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['wrist_flexors', 'supinators', 'brachialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'hook', 'хук', 'средний', 'масса', 'предплечье', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Cup, молот и back pressure в объёмном режиме с контролем сухожилий',
    sessions: [hookTableCup(false), hookTech(), hookHammer(), hookSupport()],
  }),
  // 4
  blueprint({
    id: 'aw_hook_peaking_6w',
    segment: 'armwrestling',
    title: 'Хук: подводка к старту (6 нед)',
    subtitle: 'Хук — пик',
    discipline: 'armwrestling',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['hook'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'supinators', 'back_pressure'],
      benchmarkKeys: ['cupHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'hook', 'хук', 'продвинутый', 'пик', 'стол', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Классическая 6-недельная подводка: 4 недели работы, разгрузка и пиковая неделя',
    sessions: [hookTableHeavy(false), hookTableCup(false), hookSupport()],
  }),
  // 5
  blueprint({
    id: 'aw_hook_endurance_8w',
    segment: 'armwrestling',
    title: 'Хук: выносливость к суперматчу (8 нед)',
    subtitle: 'Хук — длинный бой',
    discipline: 'armwrestling',
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['hook'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['wrist_flexors', 'supinators', 'back_pressure'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'hook', 'хук', 'средний', 'выносливость', 'суперматч', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Высокоповторная ёмкость кисти и containment в сочетании с техникой стола',
    sessions: [hookEndurance(), hookTech(), hookTableHeavy(false), hookSupport()],
  }),
  // 6
  blueprint({
    id: 'aw_hook_advanced_12w',
    segment: 'armwrestling',
    title: 'Хук: 12-недельный продвинутый блок',
    subtitle: 'Хук — продвинутый объём',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['hook'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'supinators', 'brachialis', 'back_pressure'],
      benchmarkKeys: ['cupHoldSec', 'wristCurlLb'],
    },
    contraindications: ['elbow', 'wrist', 'tendon', 'shoulder'],
    tags: ['армрестлинг', 'hook', 'хук', 'продвинутый', 'enhanced', 'сила', '12 недель'],
    provenance: PROV_PROJECT,
    focus: '5 дней в неделю: тяжёлый стол, cup, техника, поддержка и пресс-поддержка',
    sessions: [hookTableHeavy(false), hookTableCup(false), hookTech(), hookSupport(), pressSupportNoSide()],
  }),
  // 7
  blueprint({
    id: 'aw_toproll_beginner_4w',
    segment: 'armwrestling',
    title: 'Топролл: база для новичка (4 нед)',
    subtitle: 'Топролл — старт',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['toproll'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['pronators', 'risers', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'новичок', 'сила', 'стол', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'Пронация, rising и containment пальцев в мягком объёме',
    sessions: [toprollHeavy(true), toprollTech(), toprollSupport()],
  }),
  // 8
  blueprint({
    id: 'aw_toproll_strength_8w',
    segment: 'armwrestling',
    title: 'Топролл: силовой блок (8 нед)',
    subtitle: 'Топролл — сила пронации и rising',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['pronators', 'risers', 'brachioradialis'],
      benchmarkKeys: ['pronHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'средний', 'сила', 'стол', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлая пронация + rising + хват и задняя цепь для удержания линии',
    sessions: [toprollHeavy(false), toprollGrip(false), toprollTech(), toprollSupport()],
  }),
  // 9
  blueprint({
    id: 'aw_toproll_hypertrophy_6w',
    segment: 'armwrestling',
    title: 'Топролл: объём предплечья (6 нед)',
    subtitle: 'Топролл — гипертрофия',
    discipline: 'armwrestling',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['pronators', 'risers', 'brachioradialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'средний', 'масса', 'предплечье', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Объём пронации, rising, хвата и брахиорадиалиса с техникой стола',
    sessions: [toprollHeavy(false), toprollGrip(false), toprollTech(), toprollSupport()],
  }),
  // 10
  blueprint({
    id: 'aw_toproll_peaking_8w',
    segment: 'armwrestling',
    title: 'Топролл: подводка к старту (8 нед)',
    subtitle: 'Топролл — пик',
    discipline: 'armwrestling',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['toproll'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['pronators', 'risers', 'brachioradialis'],
      benchmarkKeys: ['pronHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'продвинутый', 'пик', 'стол', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: '8-недельная подводка топролла: накопление, интенсификация, разгрузка, пик',
    sessions: [toprollHeavy(false), toprollGrip(false), toprollTech(), toprollSupport()],
  }),
  // 11
  blueprint({
    id: 'aw_toproll_endurance_6w',
    segment: 'armwrestling',
    title: 'Топролл: выносливость (6 нед)',
    subtitle: 'Топролл — длинный матч',
    discipline: 'armwrestling',
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['pronators', 'risers', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'средний', 'выносливость', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Высокоповторные пронация/rising и containment для длинных схваток',
    sessions: [toprollEndurance(), toprollTech(), toprollGrip(false), toprollSupport()],
  }),
  // 12
  blueprint({
    id: 'aw_toproll_maintenance_4w',
    segment: 'armwrestling',
    title: 'Топролл: поддержание (4 нед, 3 дн)',
    subtitle: 'Топролл — поддержание формы',
    discipline: 'armwrestling',
    goals: ['maintenance'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['pronators', 'risers', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'средний', 'поддержание', '4 недели'],
    provenance: PROV_PROJECT,
    focus: 'Компактное поддержание топролла: 1 тяжёлый стол + техника + поддержка',
    sessions: [toprollHeavy(false), toprollSupport(), toprollTech()],
  }),
  // 13
  blueprint({
    id: 'aw_press_beginner_4w',
    segment: 'armwrestling',
    title: 'Пресс: безопасная база для новичка (4 нед)',
    subtitle: 'Пресс — старт без максимумов',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['press'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['side_pressure', 'wrist_flexors', 'back_pressure'] },
    contraindications: ['shoulder', 'humerus', 'elbow'],
    tags: ['армрестлинг', 'press', 'пресс', 'новичок', 'сила', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'Боковое только ремнём на столе, RIR≥2, без блочных максимумов',
    sessions: [pressMainBeginner(), pressSupportNoSide(), pressArmBase()],
  }),
  // 14
  blueprint({
    id: 'aw_press_strength_6w',
    segment: 'armwrestling',
    title: 'Пресс: силовой блок (6 нед)',
    subtitle: 'Пресс — боковое давление',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['press'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['side_pressure', 'wrist_flexors', 'back_pressure'],
      benchmarkKeys: ['sideKg'],
    },
    contraindications: ['shoulder', 'humerus', 'elbow'],
    tags: ['армрестлинг', 'press', 'пресс', 'средний', 'сила', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Боковое ремнём и с гантелью + жимовая цепь, контроль оси плеча',
    sessions: [pressMainStandard(), pressTableHeavy(), pressSupportNoSide(), pressArmBase()],
  }),
  // 15
  blueprint({
    id: 'aw_press_hypertrophy_8w',
    segment: 'armwrestling',
    title: 'Пресс: объём и техника (8 нед)',
    subtitle: 'Пресс — гипертрофия',
    discipline: 'armwrestling',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['press'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['side_pressure', 'wrist_flexors', 'back_pressure'] },
    contraindications: ['shoulder', 'humerus', 'elbow'],
    tags: ['армрестлинг', 'press', 'пресс', 'средний', 'масса', '8 недель'],
    provenance: PROV_PROJECT,
    focus: 'Боковое + изометрия + база рук; объём ограничен humerus-капом',
    sessions: [pressMainStandard(), pressTech(), pressSupportNoSide(), pressArmBase()],
  }),
  // 16
  blueprint({
    id: 'aw_press_peaking_6w',
    segment: 'armwrestling',
    title: 'Пресс: подводка к старту (6 нед)',
    subtitle: 'Пресс — пик',
    discipline: 'armwrestling',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['press'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['side_pressure', 'wrist_flexors', 'back_pressure'],
      benchmarkKeys: ['sideKg'],
    },
    contraindications: ['shoulder', 'humerus', 'elbow'],
    tags: ['армрестлинг', 'press', 'пресс', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: '6-недельная подводка пресса: 2 рабочих стола, техника, разгрузка и пик',
    sessions: [pressMainStandard(), pressTech(), pressSupportNoSide()],
  }),
  // 17
  blueprint({
    id: 'aw_press_endurance_8w',
    segment: 'armwrestling',
    title: 'Пресс: выносливость (8 нед)',
    subtitle: 'Пресс — длинный матч',
    discipline: 'armwrestling',
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['press'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['side_pressure', 'wrist_flexors', 'back_pressure'] },
    contraindications: ['shoulder', 'humerus', 'elbow'],
    tags: ['армрестлинг', 'press', 'пресс', 'средний', 'выносливость', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Высокоповторное боковое ремнём и жимовая цепь при жёстком лимите боковых сетов',
    sessions: [pressEndurance(), pressArmBase(), pressSupportNoSide(), pressTableHeavy()],
  }),
  // 18
  blueprint({
    id: 'aw_press_advanced_12w',
    segment: 'armwrestling',
    title: 'Пресс: 12-недельный продвинутый блок',
    subtitle: 'Пресс — продвинутый объём',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['press'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['side_pressure', 'wrist_flexors', 'back_pressure', 'brachialis'],
      benchmarkKeys: ['sideKg', 'wristCurlLb'],
    },
    contraindications: ['shoulder', 'humerus', 'elbow', 'wrist'],
    tags: ['армрестлинг', 'press', 'пресс', 'продвинутый', 'enhanced', 'сила', '12 недель'],
    provenance: PROV_PROJECT,
    focus: '5 дней: боковое, техника, поддержка, база и хват; боковые сеты в пределах капа',
    sessions: [pressMainStandard(), pressTech(), pressSupportNoSide(), pressArmBase(), balancedGrip()],
  }),
  // 19
  blueprint({
    id: 'aw_balanced_beginner_4w',
    segment: 'armwrestling',
    title: 'Баланс: база для новичка (4 нед)',
    subtitle: 'Сбалансированный старт',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'новичок', 'сила', 'стол', '4 недели'],
    provenance: PROV_PROJECT,
    focus: 'Cup, пронация и супинация в равных долях — база для выбора стиля',
    sessions: [balancedHeavy(true), balancedTech(), balancedSupport()],
  }),
  // 20
  blueprint({
    id: 'aw_balanced_strength_8w',
    segment: 'armwrestling',
    title: 'Баланс: силовой блок (8 нед)',
    subtitle: 'Сбалансированная сила',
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
      workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'back_pressure'],
      benchmarkKeys: ['wristCurlLb', 'pronHoldSec', 'cupHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлый стол + техника + хват + фулл-арм: все векторы без перекоса',
    sessions: [balancedHeavy(false), balancedTech(), balancedGrip(), balancedFullArm()],
  }),
  // 21
  blueprint({
    id: 'aw_balanced_hypertrophy_12w',
    segment: 'armwrestling',
    title: 'Баланс: объём предплечья (12 нед)',
    subtitle: 'Гипертрофия без перекоса',
    discipline: 'armwrestling',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'brachialis'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'средний', 'масса', 'предплечье', '12 недель'],
    provenance: PROV_PROJECT,
    focus: '5 дней объёмной работы: стол, техника, хват, молот и поддержка',
    sessions: [balancedHeavy(false), balancedTech(), balancedGrip(), balancedHammer(), balancedSupport()],
  }),
  // 22
  blueprint({
    id: 'aw_balanced_peaking_6w',
    segment: 'armwrestling',
    title: 'Баланс: подводка к старту (6 нед)',
    subtitle: 'Сбалансированный пик',
    discipline: 'armwrestling',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'back_pressure'],
      benchmarkKeys: ['wristCurlLb', 'pronHoldSec', 'cupHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Подводка без перекоса: стол, техника, хват и поддержка с разгрузкой',
    sessions: [balancedHeavy(false), balancedTech(), balancedGrip(), balancedSupport()],
  }),
  // 23
  blueprint({
    id: 'aw_balanced_maintenance_4w',
    segment: 'armwrestling',
    title: 'Баланс: поддержание формы (4 нед, 2 дн)',
    subtitle: 'Минимальный поддерживающий объём',
    discipline: 'armwrestling',
    goals: ['maintenance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 2,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'средний', 'поддержание', '2 дня', '4 недели'],
    provenance: PROV_PROJECT,
    focus: '2 сессии в неделю: тяжёлый стол и поддержка — поддержание при нехватке времени',
    sessions: [balancedHeavy(false), balancedSupport()],
  }),
  // 24
  blueprint({
    id: 'aw_balanced_endurance_8w',
    segment: 'armwrestling',
    title: 'Баланс: выносливость (8 нед)',
    subtitle: 'Длинные матчи без перекоса',
    discipline: 'armwrestling',
    goals: ['endurance'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'выносливость', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Высокоповторная база всех векторов + техника + поддержка + молот',
    sessions: [balancedEndurance(), balancedTech(), balancedSupport(), balancedHammer()],
  }),
  // 25
  blueprint({
    id: 'aw_pro_table_grip_6d_12w',
    segment: 'armwrestling',
    title: 'PRO: стол + хват 6×/нед (12 нед)',
    subtitle: 'Продвинутый 6-дневный блок',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    weeks: 12,
    daysPerWeek: 6,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'grip_support'],
      benchmarkKeys: ['wristCurlLb', 'pronHoldSec', 'cupHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder', 'tendon'],
    tags: [
      'армрестлинг',
      'balanced',
      'сбалансированный',
      'продвинутый',
      'enhanced',
      '6 дней',
      'стол',
      'хват',
      '12 недель',
    ],
    provenance: PROV_PROJECT,
    focus: '6 сессий: 2 стола тяжёлых + техника + 2 хвата + поддержка; только при хорошем восстановлении',
    sessions: [
      balancedHeavy(false),
      balancedGrip(),
      balancedTech(),
      toprollHeavy(false),
      supportGripPro(),
      balancedSupport(),
    ],
  }),
  // 26
  blueprint({
    id: 'aw_home_minimal_6w',
    segment: 'armwrestling',
    title: 'Дом/минимум: армрестлинг с гантелями и резинками (6 нед)',
    subtitle: 'Домашний минимум',
    discipline: 'armwrestling',
    goals: ['hypertrophy'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['home_minimal', 'full_gym'],
    implements: [],
    requires: { minLevel: 'beginner', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['армрестлинг', 'balanced', 'home', 'дом', 'минимум', 'масса', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Только гантели, резинки и вес тела: cup, ротации, тяга и поддержка без зала',
    sessions: [homeFullArm(), homeBackSession(), homeSupportSession()],
  }),
  // 27
  blueprint({
    id: 'aw_balanced_peaking_12w',
    segment: 'armwrestling',
    title: 'Баланс: длинная подводка к старту (12 нед)',
    subtitle: '12-недельный пик',
    discipline: 'armwrestling',
    goals: ['peaking'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'back_pressure'],
      benchmarkKeys: ['wristCurlLb', 'pronHoldSec', 'cupHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder', 'tendon'],
    tags: ['армрестлинг', 'balanced', 'сбалансированный', 'продвинутый', 'enhanced', 'пик', '12 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Длинная периодизация: накопление → интенсификация → разгрузка → пик',
    sessions: [balancedHeavy(false), balancedTech(), balancedGrip(), balancedSupport(), balancedFullArm()],
  }),
  // 28
  blueprint({
    id: 'aw_toproll_strength_12w_enhanced',
    segment: 'armwrestling',
    title: 'Топролл: 12-недельный блок повышенного объёма',
    subtitle: 'Топролл — enhanced',
    discipline: 'armwrestling',
    goals: ['strength'],
    levels: ['enhanced'],
    techniques: ['toproll'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'enhanced',
      workMaxKeys: ['pronators', 'risers', 'brachioradialis', 'wrist_flexors'],
      benchmarkKeys: ['pronHoldSec', 'wristCurlLb'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder', 'tendon'],
    tags: ['армрестлинг', 'toproll', 'топролл', 'enhanced', 'сила', '5 дней', '12 недель'],
    provenance: PROV_PROJECT,
    focus: '5 дней топролла: пронация, rising, хват, поддержка и фулл-база',
    sessions: [toprollHeavy(false), toprollGrip(false), toprollTech(), toprollSupport(), balancedGrip()],
  }),
];
