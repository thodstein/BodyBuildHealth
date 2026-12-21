/**
 * arm-ready-programs/hybrid.ts — 8 гибридных программ (стол + платформа/имплементы):
 * 6–12 недель, 3–5 дней; сочетание армрестлинга и хвата/армлифтинга.
 * Все упражнения — реальные id каталога ARM (94 id).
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
  note: 'Методика проекта: гибридная структура собрана из фаз ARM-планировщика и упражнений каталога; не медицинская норма и не клиническое исследование.',
};
const PROV_PRACTICE: ArmProgramProvenance = {
  kind: 'practice',
  checkedAt: '2026-12-21',
  note: 'Практика гибридной подготовки (стол + платформа/хват): тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.',
};

const S = (
  sessionTag: string,
  title: string,
  focus: string,
  exercises: ArmBlueprintExercise[],
): ArmBlueprintSession => ({ sessionTag, title, focus, exercises });

// ── Стол ──

const hybTableHeavy = (): ArmBlueprintSession =>
  S('TableHeavy', 'Стол — тяжёлая база', 'Cup, пронация/супинация, тяга и молот в одном столе', [
    bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 82 }),
    bex('supination_cable', 3, [6, 8], 2, { pct: 78 }),
    bex('pronation_cable', 3, [6, 8], 2, { pct: 78 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 76 }),
    bex('hammer_curl_thick', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hybCompTable = (): ArmBlueprintSession =>
  S('TableHeavy', 'Стол — соревновательный акцент', 'Тяжёлые cup/пронация/супинация и back pressure под старт', [
    bex('wrist_curl_belt', 4, [5, 7], 1, { pct: 82 }),
    bex('pronation_cable', 3, [5, 7], 1, { pct: 80 }),
    bex('supination_cable', 3, [5, 7], 1, { pct: 80 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 76 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 2),
  ]);

const hybTableTech = (): ArmBlueprintSession =>
  S('TableTech', 'Стол — техника', 'Cup, ротации, rising и radial в техническом режиме', [
    bex('wrist_curl_db', 3, [10, 12], 3, { pct: 62 }),
    bex('pronation_strap', 2, [10, 12], 3),
    bex('supination_hammer', 2, [10, 12], 3, { pct: 62 }),
    bex('riser_lift_db', 2, [10, 12], 3, { pct: 60 }),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
  ]);

const hybTableHook = (): ArmBlueprintSession =>
  S('TableCup', 'Стол — хук-акцент', 'Cup, супинация и hook drag + молот', [
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('supination_cable', 3, [6, 8], 2, { pct: 78 }),
    bex('hook_drag_cable', 3, [8, 10], 2, { pct: 72 }),
    bex('hammer_belt', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('radial_dev', 2, [12, 15], 3, { pct: 60 }),
  ]);

const hybTableToproll = (): ArmBlueprintSession =>
  S('TablePronation', 'Стол — топролл-акцент', 'Пронация, rising, back pressure и брахиорадиалис', [
    bex('pronation_cable', 3, [5, 7], 2, { pct: 80 }),
    bex('riser_lift', 3, [6, 8], 2, { pct: 76 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 76 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 2),
  ]);

const hybTablePress = (): ArmBlueprintSession =>
  S('SidePress', 'Стол — пресс-акцент', 'Боковое ремнём и жимовая цепь + база кисти', [
    bex('side_belt_table', 3, [6, 8], 2),
    bex('press_chain_pushdown', 2, [10, 12], 2, { pct: 62 }),
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 70 }),
    bex('external_rotation_band', 2, [12, 20], 2),
    bex('anti_rotation_hold', 2, { holdSec: 15 }, 2, { pct: 55 }),
  ]);

// ── Платформа / имплементы ──

const hybPlatformSupport = (): ArmBlueprintSession =>
  S('SupportGrip', 'Платформа — поддержка', 'Fat bar, блины и предплечье без максимальных синглов', [
    bex('fat_bar_deadlift', 3, [6, 8], 2, { pct: 74 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 68 }),
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hybPlatformAxle = (): ArmBlueprintSession =>
  S('SupportGrip', 'Платформа — Apollon Axle', 'Толстый гриф 2″ и щипок как вспомогательный хват-день', [
    bex('apollon_axle', 4, [4, 6], 2, { pct: 80 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 68 }),
    bex('wrist_curl_belt', 3, [8, 10], 2, { pct: 72 }),
    bex('reverse_ez_curl', 3, [10, 12], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hybPlatformPinch = (): ArmBlueprintSession =>
  S('PinchGrip', 'Платформа — щипок', 'Saxon bar, блины, палец и разгибатели', [
    bex('saxon_bar', 4, [4, 6], 2, { pct: 80 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 70 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hybPlatformCrush = (): ArmBlueprintSession =>
  S('CrushGrip', 'Платформа — дробление', 'CoC Gripper, CoC Trainer и предплечье', [
    bex('coc_gripper', 4, [4, 6], 2, { pct: 78 }),
    bex('coc_trainer', 3, [8, 10], 2, { pct: 68 }),
    bex('wrist_curl_db', 2, [8, 10], 2, { pct: 70 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hybPlatformLite = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Платформа — лёгкая поддержка', 'Fat Gripz, блины и предплечье в техническом объёме', [
    bex('fat_gripz_curl', 3, [8, 10], 3, { pct: 64 }),
    bex('plate_pinch_hold', 2, { holdSec: 12 }, 3, { pct: 62 }),
    bex('wrist_curl_db', 2, [12, 15], 3, { pct: 62 }),
    bex('reverse_curl_cable', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
  ]);

// ── Поддержка / база ──

const hybSupport = (): ArmBlueprintSession =>
  S('Support', 'Поддержка — задняя цепь и плечо', 'Тяга, разгибатели, бицепс, кор и немного бокового', [
    bex('back_pressure_low_row', 3, [8, 12], 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('external_rotation_band', 2, [15, 20], 3),
    bex('incline_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('anti_rotation_hold', 2, { holdSec: 20 }, 3, { pct: 55 }),
    bex('side_belt_table', 2, [8, 12], 2),
  ]);

const hybArmBase = (): ArmBlueprintSession =>
  S('ArmWrestlingBase', 'База армрестлинга', 'Cup, пронация, rising и тяга в базовом объёме', [
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('pronation_strap', 3, [10, 12], 2),
    bex('riser_lift_db', 2, [10, 12], 2, { pct: 62 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 68 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 66 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hybEnduranceBase = (): ArmBlueprintSession =>
  S('ArmWrestlingBase', 'База — выносливость', 'Высокоповторная ёмкость cup/ротаций/rising и тяги', [
    bex('wrist_curl_db', 3, [15, 20], 2, { pct: 58 }),
    bex('pronation_strap', 3, [12, 15], 2),
    bex('supination_hammer', 3, [12, 15], 2, { pct: 58 }),
    bex('riser_lift_db', 3, [12, 15], 2, { pct: 58 }),
    bex('lat_drag_belt', 3, [12, 15], 2, { pct: 62 }),
    bex('external_rotation_band', 2, [15, 20], 3),
  ]);

const blueprint = (spec: ArmReadyProgramBlueprint): ArmReadyProgram => buildArmReadyProgram(spec);

export const ARM_READY_PROGRAMS_HYBRID: ArmReadyProgram[] = [
  // 1
  blueprint({
    id: 'hyb_balanced_base_6w',
    segment: 'hybrid',
    title: 'Гибрид: стол + хват — база (6 нед)',
    subtitle: 'Стол и платформа 50/50',
    discipline: 'hybrid',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'beginner',
      workMaxKeys: ['wrist_flexors', 'pronators', 'grip_support'],
      benchmarkKeys: ['wristCurlLb', 'pinchKg'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['гибрид', 'hybrid', 'стол', 'хват', 'армлифтинг', 'новичок', 'сила', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Равная база: 2 столовых дня, 1 платформенный и 1 поддерживающий',
    sessions: [hybTableHeavy(), hybPlatformSupport(), hybSupport(), hybArmBase()],
  }),
  // 2
  blueprint({
    id: 'hyb_hook_8w',
    segment: 'hybrid',
    title: 'Гибрид: хук + поддержка хвата (8 нед)',
    subtitle: 'Хук со страховкой хвата',
    discipline: 'hybrid',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['hook'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['wrist_flexors', 'supinators', 'grip_support'],
      benchmarkKeys: ['cupHoldSec', 'pinchKg'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['гибрид', 'hybrid', 'hook', 'хук', 'стол', 'хват', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Хук-стол + техника + платформенная поддержка и задняя цепь',
    sessions: [hybTableHook(), hybTableTech(), hybPlatformSupport(), hybSupport()],
  }),
  // 3
  blueprint({
    id: 'hyb_toproll_8w',
    segment: 'hybrid',
    title: 'Гибрид: топролл + платформа (8 нед)',
    subtitle: 'Топролл и хват',
    discipline: 'hybrid',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['pronators', 'risers', 'grip_support'],
      benchmarkKeys: ['pronHoldSec', 'pinchKg'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['гибрид', 'hybrid', 'toproll', 'топролл', 'стол', 'хват', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Топролл-стол + техника + fat bar/блины + поддержка',
    sessions: [hybTableToproll(), hybPlatformSupport(), hybTableTech(), hybSupport()],
  }),
  // 4
  blueprint({
    id: 'hyb_press_6w',
    segment: 'hybrid',
    title: 'Гибрид: пресс + щипок (6 нед)',
    subtitle: 'Пресс и щипок',
    discipline: 'hybrid',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['press'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['saxon_bar'],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['side_pressure', 'wrist_flexors', 'grip_pinch'],
      benchmarkKeys: ['sideKg', 'pinchKg'],
    },
    contraindications: ['shoulder', 'humerus', 'elbow'],
    tags: ['гибрид', 'hybrid', 'press', 'пресс', 'щипок', 'средний', 'масса', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Боковое ремнём + Saxon-щипок + база стола; боковые сеты в пределах капа',
    sessions: [hybTablePress(), hybPlatformPinch(), hybSupport(), hybArmBase()],
  }),
  // 5
  blueprint({
    id: 'hyb_peaking_6w',
    segment: 'hybrid',
    title: 'Гибрид: подводка к старту по армрестлингу (6 нед)',
    subtitle: 'Пик с поддержкой хвата',
    discipline: 'hybrid',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'pronators', 'grip_support'],
      benchmarkKeys: ['wristCurlLb', 'pronHoldSec'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['гибрид', 'hybrid', 'стол', 'хват', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PROJECT,
    focus: '3 дня: соревновательный стол, техника и лёгкая платформенная поддержка',
    sessions: [hybCompTable(), hybTableTech(), hybPlatformLite()],
  }),
  // 6
  blueprint({
    id: 'hyb_hypertrophy_8w',
    segment: 'hybrid',
    title: 'Гибрид: объём стола и хвата (8 нед, 5 дн)',
    subtitle: 'Гипертрофия + хват',
    discipline: 'hybrid',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: ['coc_bullet'],
    requires: {
      minLevel: 'intermediate',
      workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'grip_support', 'grip_crush'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['гибрид', 'hybrid', 'стол', 'хват', 'средний', 'масса', '5 дней', '8 недель'],
    provenance: PROV_PROJECT,
    focus: '5 дней: база стола, хук-акцент, техника, платформа и дробление',
    sessions: [hybTableHeavy(), hybTableHook(), hybTableTech(), hybPlatformSupport(), hybPlatformCrush()],
  }),
  // 7
  blueprint({
    id: 'hyb_endurance_8w',
    segment: 'hybrid',
    title: 'Гибрид: выносливость стола и хвата (8 нед)',
    subtitle: 'Длинные матчи + хват',
    discipline: 'hybrid',
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: [],
    requires: { minLevel: 'intermediate', workMaxKeys: ['wrist_flexors', 'pronators', 'supinators', 'grip_support'] },
    contraindications: ['elbow', 'wrist', 'shoulder'],
    tags: ['гибрид', 'hybrid', 'стол', 'хват', 'средний', 'выносливость', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Высокоповторная база стола + техника + лёгкая платформа + поддержка',
    sessions: [hybEnduranceBase(), hybTableTech(), hybPlatformLite(), hybSupport()],
  }),
  // 8
  blueprint({
    id: 'hyb_enhanced_12w',
    segment: 'hybrid',
    title: 'Гибрид: 12-недельный блок повышенного объёма',
    subtitle: 'Стол + Axle + CoC',
    discipline: 'hybrid',
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: ['apollon_axle', 'coc_bullet'],
    requires: {
      minLevel: 'advanced',
      workMaxKeys: ['wrist_flexors', 'pronators', 'grip_support', 'grip_crush'],
      benchmarkKeys: ['wristCurlLb', 'axleKg', 'cocLevel'],
    },
    contraindications: ['elbow', 'wrist', 'shoulder', 'tendon'],
    tags: ['гибрид', 'hybrid', 'стол', 'хват', 'продвинутый', 'enhanced', '5 дней', '12 недель'],
    provenance: PROV_PRACTICE,
    focus: '5 дней: 3 столовых + Axle и CoC, длинная периодизация на 12 недель',
    sessions: [hybTableHeavy(), hybTableToproll(), hybTableTech(), hybPlatformAxle(), hybPlatformCrush()],
  }),
];
