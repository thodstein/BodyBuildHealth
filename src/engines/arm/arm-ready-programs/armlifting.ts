/**
 * arm-ready-programs/armlifting.ts — 22 готовые программы армлифтинга:
 * Rolling Thunder, Apollon Axle, Saxon/Pinch, Hub, IronMind Block, CoC,
 * Silver Bullet и комбинированные; база 4–6 нед, сила 8–12, пик 4–8; 2–5 дней.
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

const PROV_PRACTICE: ArmProgramProvenance = {
  kind: 'practice',
  checkedAt: '2026-12-21',
  note: 'Практика армлифтинга: снарядные протоколы и тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.',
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

// ── Rolling Thunder ──

const rtBase = (): ArmBlueprintSession =>
  S('SupportGrip', 'Rolling Thunder — база', 'Поддержка хвата на вращающейся ручке и предплечье', [
    bex('rolling_thunder', 3, [5, 6], 2, { pct: 76 }),
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('reverse_ez_curl', 3, [10, 12], 2, { pct: 66 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const rtHeavy = (): ArmBlueprintSession =>
  S('SupportGrip', 'Rolling Thunder — тяжёлая', 'Тяга RT на 3–5 повторов, RIR 1–2', [
    bex('rolling_thunder', 4, [3, 5], 1, { pct: 88 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 76 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const rtSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Толстый гриф + поддержка', 'Fat bar, фермер и предплечье для общей базы хвата', [
    bex('fat_bar_deadlift', 3, [6, 8], 2, { pct: 78 }),
    bex('farmer_walk_fat', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_curl_bb', 3, [8, 10], 2, { pct: 72 }),
    bex('reverse_ez_curl', 3, [10, 12], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const rtTech = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Хват — техника', 'RT в техническом режиме, разгибатели и containment', [
    bex('rolling_thunder', 3, [5, 5], 3, { pct: 68 }),
    bex('wrist_curl_db', 3, [12, 15], 3, { pct: 62 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

const rtEndurance = (): ArmBlueprintSession =>
  S('SupportGrip', 'Rolling Thunder — выносливость', 'Длинные подходы RT, ролик и containment', [
    bex('rolling_thunder', 3, [8, 10], 2, { pct: 62 }),
    bex('wrist_roller', 3, [15, 20], 2, { pct: 55 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('finger_containment_hold', 2, { holdSec: 25 }, 2),
    bex('external_rotation_band', 2, [15, 20], 3),
  ]);

// ── Apollon Axle ──

const axleBase = (): ArmBlueprintSession =>
  S('SupportGrip', 'Apollon Axle — база', 'Толстый гриф 2″ без лямок, умеренные повторы', [
    bex('apollon_axle', 3, [5, 6], 2, { pct: 72 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const axleHeavy = (): ArmBlueprintSession =>
  S('SupportGrip', 'Apollon Axle — тяжёлая', 'Axle 3–5 повторов + fat bar как объёмная база', [
    bex('apollon_axle', 4, [3, 5], 1, { pct: 88 }),
    bex('fat_bar_deadlift', 3, [6, 8], 2, { pct: 78 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('hammer_curl_thick', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const axleSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Axle — поддержка', 'Толстый гриф, фермер и сгибатели локтя', [
    bex('fat_bar_deadlift', 3, [6, 8], 2, { pct: 76 }),
    bex('farmer_walk_fat', 3, [8, 10], 2, { pct: 70 }),
    bex('wrist_curl_bb', 3, [10, 12], 2, { pct: 68 }),
    bex('reverse_ez_curl', 3, [10, 12], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const axleTech = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Axle — техника', 'Технические подходы на 2″ грифе и разгибатели', [
    bex('apollon_axle', 3, [5, 5], 3, { pct: 65 }),
    bex('wrist_curl_db', 3, [12, 15], 3, { pct: 62 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

// ── Pinch (Saxon / Pinch Block) ──

const pinchSaxonBase = (): ArmBlueprintSession =>
  S('PinchGrip', 'Щипок — база', 'Saxon bar и удержание блинов в умеренном объёме', [
    bex('saxon_bar', 3, [4, 6], 2, { pct: 74 }),
    bex('plate_pinch_hold', 2, { holdSec: 12 }, 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const pinchSaxonHeavy = (): ArmBlueprintSession =>
  S('PinchGrip', 'Щипок — Saxon тяжёлый', 'Saxon bar на 3–5 повторов + удержание блинов', [
    bex('saxon_bar', 4, [3, 5], 1, { pct: 88 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 74 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const pinchBlockHeavy = (): ArmBlueprintSession =>
  S('PinchGrip', 'Щипок — блок 80мм', 'Pinch Block 80 мм и удержание, контроль пальцев', [
    bex('pinch_block_80', 4, [3, 5], 1, { pct: 88 }),
    bex('plate_pinch_hold', 3, { holdSec: 15 }, 2, { pct: 72 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

const pinchSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Щипок — поддержка', 'Удержание блинов, предплечье и большой палец', [
    bex('plate_pinch_hold', 3, { holdSec: 15 }, 2, { pct: 70 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 66 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

// ── Hub ──

const hubBase = (): ArmBlueprintSession =>
  S('HubPinch', 'Hub — база', 'Hub-щипок и блины, умеренные холды', [
    bex('hub_pinch', 3, { holdSec: 8 }, 2, { pct: 76 }),
    bex('plate_pinch_hold', 2, { holdSec: 12 }, 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hubHeavy = (): ArmBlueprintSession =>
  S('HubPinch', 'Hub — тяжёлый', 'Hub и Little Big Horn: холды максимальной плотности', [
    bex('hub_pinch', 4, { holdSec: 10 }, 2, { pct: 86 }),
    bex('little_big_horn', 3, { holdSec: 10 }, 2, { pct: 78 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const hubSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Hub — поддержка', 'Anvil Hub, предплечье и сгибатель локтя', [
    bex('anvil_hub', 3, { holdSec: 15 }, 2, { pct: 70 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 64 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

const hubEndurance = (): ArmBlueprintSession =>
  S('HubPinch', 'Hub — выносливость', 'Длинные холды Hub/блинов, гиря и ролик', [
    bex('hub_pinch', 3, { holdSec: 20 }, 2, { pct: 66 }),
    bex('plate_pinch_hold', 3, { holdSec: 25 }, 2, { pct: 60 }),
    bex('kettlebell_hold', 3, { holdSec: 30 }, 2, { pct: 65 }),
    bex('wrist_roller', 3, [15, 20], 3, { pct: 55 }),
    bex('finger_containment_hold', 2, { holdSec: 20 }, 3),
  ]);

// ── IronMind Block ──

const blockBase = (): ArmBlueprintSession =>
  S('PinchGrip', 'IronMind Block — база', 'Country Crush и Blockbuster в базовом объёме', [
    bex('country_crush_2', 3, [5, 7], 2, { pct: 74 }),
    bex('blockbuster_pinch', 2, { holdSec: 12 }, 2, { pct: 68 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const blockHeavy = (): ArmBlueprintSession =>
  S('PinchGrip', 'IronMind Block — тяжёлый', 'Pinch Block 80 и Blockbuster на плотный щипок', [
    bex('pinch_block_80', 4, [3, 5], 1, { pct: 88 }),
    bex('blockbuster_pinch', 3, { holdSec: 12 }, 2, { pct: 76 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
  ]);

const blockSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'IronMind Block — поддержка', 'Блины, предплечье, сгибатель локтя и большой палец', [
    bex('plate_pinch_hold', 3, { holdSec: 15 }, 2, { pct: 70 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 66 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('thumb_opposition_band', 2, [12, 15], 3),
  ]);

// ── CoC / Silver Bullet ──

const cocHeavy = (level: 'base' | 'int' | 'adv'): ArmBlueprintSession => {
  if (level === 'base') {
    return S('CrushGrip', 'CoC — база', 'CoC Trainer, предплечье и разгибатели без отказа', [
      bex('coc_trainer', 4, [5, 8], 2, { pct: 76 }),
      bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
      bex('wrist_ext_band', 2, [12, 15], 3),
      bex('preacher_hammer', 3, [10, 12], 2, { pct: 66 }),
      bex('external_rotation_band', 2, [12, 20], 2),
    ]);
  }
  if (level === 'int') {
    return S('CrushGrip', 'CoC — сила дробления', 'CoC Gripper на 3–5 повторов + брахиорадиалис', [
      bex('coc_gripper', 4, [3, 5], 1, { pct: 82 }),
      bex('wrist_curl_belt', 3, [8, 10], 2, { pct: 74 }),
      bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
      bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
      bex('external_rotation_band', 2, [12, 20], 2),
    ]);
  }
  return S('CrushGrip', 'CoC — тяжёлый', 'CoC No.1.5/No.2 и Gripper: сила дробления', [
    bex('coc_no1_5', 4, [3, 5], 1, { pct: 86 }),
    bex('coc_gripper', 3, [5, 6], 2, { pct: 78 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
  ]);
};

const cocSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'CoC — поддержка', 'CoC Trainer, предплечье и плечо без перегруза локтя', [
    bex('coc_trainer', 3, [8, 10], 2, { pct: 68 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 66 }),
    bex('wrist_ext_band', 2, [15, 20], 3),
    bex('hammer_curl_thick', 3, [10, 12], 2, { pct: 66 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const silverBulletSession = (): ArmBlueprintSession =>
  S('CrushGrip', 'Silver Bullet — холд', 'Silver Bullet hold и CoC Gripper для плотности хвата', [
    bex('silver_bullet_hold', 4, { holdSec: 10 }, 2, { pct: 78 }),
    bex('coc_gripper', 3, [5, 6], 2, { pct: 76 }),
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 70 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

// ── Комбинированные (medley) ──

const comboSupport = (): ArmBlueprintSession =>
  S('SupportGrip', 'Medley — поддержка (RT)', 'Rolling Thunder и тяга в позиции стола', [
    bex('rolling_thunder', 4, [3, 5], 1, { pct: 88 }),
    bex('wrist_curl_belt', 3, [6, 8], 2, { pct: 78 }),
    bex('lat_drag_belt', 3, [6, 8], 2, { pct: 76 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const comboPinch = (): ArmBlueprintSession =>
  S('PinchGrip', 'Medley — щипок (Saxon)', 'Saxon bar и удержание блинов', [
    bex('saxon_bar', 4, [3, 5], 1, { pct: 88 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 74 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const comboCrush = (): ArmBlueprintSession =>
  S('CrushGrip', 'Medley — дробление (CoC)', 'CoC Gripper, предплечье и разгибатели', [
    bex('coc_gripper', 4, [3, 5], 1, { pct: 84 }),
    bex('wrist_curl_bb', 3, [8, 10], 2, { pct: 74 }),
    bex('reverse_ez_curl', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const comboHub = (): ArmBlueprintSession =>
  S('HubPinch', 'Medley — Hub', 'Hub и блины: щипок и большой палец', [
    bex('hub_pinch', 4, { holdSec: 10 }, 2, { pct: 84 }),
    bex('plate_pinch_hold', 2, { holdSec: 12 }, 2, { pct: 72 }),
    bex('wrist_ext_db', 2, [12, 15], 3, { pct: 60 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const comboBase = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Medley — база и кор', 'Axle, тяга, молот и кор для общей базы', [
    bex('apollon_axle', 3, [5, 6], 2, { pct: 78 }),
    bex('lat_drag_belt', 3, [8, 10], 2, { pct: 72 }),
    bex('hammer_curl_thick', 3, [8, 10], 2, { pct: 72 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('anti_rotation_hold', 2, { holdSec: 20 }, 3, { pct: 55 }),
  ]);

// ── Home/минимум (гантели/резинки) ──

const alHomeGripBase = (): ArmBlueprintSession =>
  S('SupportGrip', 'Дом — хват-база', 'Fat Gripz, фермер и предплечье без спецснарядов', [
    bex('farmer_walk_fat', 4, [6, 8], 2, { pct: 74 }),
    bex('wrist_curl_db', 3, [8, 10], 2, { pct: 72 }),
    bex('preacher_hammer', 3, [10, 12], 2, { pct: 66 }),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const alHomeSupport = (): ArmBlueprintSession =>
  S('ArmLiftingBase', 'Дом — поддержка', 'Fat Gripz-сгибания, фермер, блины и предплечье', [
    bex('fat_gripz_curl', 3, [8, 10], 2, { pct: 70 }),
    bex('farmer_walk_fat', 3, [8, 10], 2, { pct: 70 }),
    bex('plate_pinch_hold', 3, { holdSec: 12 }, 2, { pct: 68 }),
    bex('wrist_curl_db', 3, [10, 12], 2, { pct: 68 }),
    bex('external_rotation_band', 2, [12, 20], 2),
  ]);

const alHomePinch = (): ArmBlueprintSession =>
  S('PinchGrip', 'Дом — щипок', 'Блины, палец, разгибатели и containment резинкой', [
    bex('plate_pinch_hold', 4, { holdSec: 15 }, 2, { pct: 70 }),
    bex('thumb_opposition_band', 2, [12, 15], 3),
    bex('wrist_ext_band', 2, [12, 15], 3),
    bex('finger_containment_hold', 2, { holdSec: 15 }, 3),
    bex('fat_gripz_curl', 2, [10, 12], 2, { pct: 66 }),
  ]);

const blueprint = (spec: ArmReadyProgramBlueprint): ArmReadyProgram => buildArmReadyProgram(spec);

export const ARM_READY_PROGRAMS_ARMLIFTING: ArmReadyProgram[] = [
  // 1
  blueprint({
    id: 'al_rt_base_4w',
    segment: 'armlifting',
    title: 'Rolling Thunder: база (4 нед)',
    subtitle: 'RT — старт',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['rolling_thunder'],
    requires: { minLevel: 'beginner', benchmarkKeys: ['rtKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'rolling_thunder', 'rt', 'новичок', 'сила', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'Вход в Rolling Thunder: техника вращающейся ручки и база предплечья',
    sessions: [rtBase(), rtSupport(), rtTech()],
  }),
  // 2
  blueprint({
    id: 'al_rt_strength_8w',
    segment: 'armlifting',
    title: 'Rolling Thunder: силовой блок (8 нед)',
    subtitle: 'RT — сила',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['rolling_thunder'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['rtKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'rolling_thunder', 'rt', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлый RT + толстый гриф, техника и щипок как поддержка',
    sessions: [rtHeavy(), rtSupport(), rtTech(), pinchSaxonBase()],
  }),
  // 3
  blueprint({
    id: 'al_rt_peaking_6w',
    segment: 'armlifting',
    title: 'Rolling Thunder: подводка к старту (6 нед)',
    subtitle: 'RT — пик',
    discipline: 'armlifting',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['rolling_thunder'],
    requires: { minLevel: 'advanced', benchmarkKeys: ['rtKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'rolling_thunder', 'rt', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: '6-недельная подводка RT: объём, разгрузка и пиковая неделя',
    sessions: [rtHeavy(), rtSupport(), rtTech()],
  }),
  // 4
  blueprint({
    id: 'al_home_minimal_6w',
    segment: 'armlifting',
    title: 'Дом/минимум: армлифтинг без спецснарядов (6 нед)',
    subtitle: 'Домашний минимум',
    discipline: 'armlifting',
    goals: ['hypertrophy'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['home_minimal', 'full_gym'],
    implements: ['farmer_handles', 'fat_gripz'],
    requires: { minLevel: 'beginner', workMaxKeys: ['grip_support', 'grip_pinch'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'home', 'дом', 'минимум', 'масса', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Только гантели и резинки: поддержка, щипок и предплечье без RT/Axle/CoC',
    sessions: [alHomeGripBase(), alHomeSupport(), alHomePinch()],
  }),
  // 5
  blueprint({
    id: 'al_rt_endurance_8w',
    segment: 'armlifting',
    title: 'Rolling Thunder: выносливость (8 нед)',
    subtitle: 'RT — длинные подходы',
    discipline: 'armlifting',
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['rolling_thunder'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['rtKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'rolling_thunder', 'rt', 'средний', 'выносливость', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Длинные подходы RT, ролик и containment для ёмкости хвата',
    sessions: [rtEndurance(), rtBase(), rtTech()],
  }),
  // 6
  blueprint({
    id: 'al_axle_base_4w',
    segment: 'armlifting',
    title: 'Apollon Axle: база (4 нед)',
    subtitle: 'Axle — старт',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['apollon_axle'],
    requires: { minLevel: 'beginner', benchmarkKeys: ['axleKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'axle', 'apollon_axle', 'новичок', 'сила', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'Толстый гриф 2″: умеренные повторы, техника и база предплечья',
    sessions: [axleBase(), axleSupport(), axleTech()],
  }),
  // 7
  blueprint({
    id: 'al_axle_strength_8w',
    segment: 'armlifting',
    title: 'Apollon Axle: силовой блок (8 нед)',
    subtitle: 'Axle — сила',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['apollon_axle'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['axleKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'axle', 'apollon_axle', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлый Axle и fat bar + техника + щипок как вспомогательный объём',
    sessions: [axleHeavy(), axleBase(), axleTech(), pinchSupport()],
  }),
  // 8
  blueprint({
    id: 'al_axle_peaking_6w',
    segment: 'armlifting',
    title: 'Apollon Axle: подводка к старту (6 нед)',
    subtitle: 'Axle — пик',
    discipline: 'armlifting',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['apollon_axle'],
    requires: { minLevel: 'advanced', benchmarkKeys: ['axleKg'], workMaxKeys: ['grip_support', 'wrist_flexors'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'axle', 'apollon_axle', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: '6-недельная подводка Axle: объём, разгрузка и пик',
    sessions: [axleHeavy(), axleSupport(), axleTech()],
  }),
  // 9
  blueprint({
    id: 'al_axle_hypertrophy_6w',
    segment: 'armlifting',
    title: 'Apollon Axle: объём и щипок (6 нед)',
    subtitle: 'Axle — гипертрофия',
    discipline: 'armlifting',
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['apollon_axle', 'saxon_bar'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['axleKg'], workMaxKeys: ['grip_support', 'grip_pinch'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'axle', 'apollon_axle', 'средний', 'масса', '6 недель'],
    provenance: PROV_PROJECT,
    focus: 'Axle, техника и щипок: объём хвата и предплечья без перегруза',
    sessions: [axleHeavy(), axleTech(), pinchSupport(), pinchSaxonBase()],
  }),
  // 10
  blueprint({
    id: 'al_pinch_base_4w',
    segment: 'armlifting',
    title: 'Щипок: Saxon и блины — база (4 нед)',
    subtitle: 'Pinch — старт',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['saxon_bar', 'pinch_block'],
    requires: { minLevel: 'beginner', benchmarkKeys: ['pinchKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'pinch', 'щипок', 'saxon', 'новичок', 'сила', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'База щипка: Saxon bar, удержание блинов, палец и разгибатели',
    sessions: [pinchSaxonBase(), pinchSupport(), rtBase()],
  }),
  // 11
  blueprint({
    id: 'al_pinch_strength_8w',
    segment: 'armlifting',
    title: 'Щипок: силовой блок (8 нед)',
    subtitle: 'Pinch — сила',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['saxon_bar', 'pinch_block'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['pinchKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'pinch', 'щипок', 'saxon', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлый Saxon + поддержка + Axle/техника без зашкала объёма щипка',
    sessions: [pinchSaxonHeavy(), pinchSupport(), axleBase(), rtTech()],
  }),
  // 12
  blueprint({
    id: 'al_pinch_peaking_6w',
    segment: 'armlifting',
    title: 'Щипок: подводка к старту (6 нед)',
    subtitle: 'Pinch — пик',
    discipline: 'armlifting',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['saxon_bar', 'pinch_block'],
    requires: { minLevel: 'advanced', benchmarkKeys: ['pinchKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'pinch', 'щипок', 'saxon', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Пик щипка: Saxon + блок 80 мм, разгрузка и пиковая неделя',
    sessions: [pinchSaxonHeavy(), pinchBlockHeavy(), axleBase(), rtTech()],
  }),
  // 13
  blueprint({
    id: 'al_hub_base_4w',
    segment: 'armlifting',
    title: 'IronMind Hub: база (4 нед)',
    subtitle: 'Hub — старт',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['hub'],
    requires: { minLevel: 'beginner', benchmarkKeys: ['hubKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'hub', 'hub_pinch', 'новичок', 'сила', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'Hub-щипок с умеренными холдами, палец и предплечье',
    sessions: [hubBase(), hubSupport(), rtBase()],
  }),
  // 14
  blueprint({
    id: 'al_hub_strength_8w',
    segment: 'armlifting',
    title: 'IronMind Hub: силовой блок (8 нед)',
    subtitle: 'Hub — сила',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['hub'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['hubKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'hub', 'hub_pinch', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Hub + Little Big Horn, поддержка и база хвата',
    sessions: [hubHeavy(), hubSupport(), axleBase(), rtTech()],
  }),
  // 15
  blueprint({
    id: 'al_hub_endurance_6w',
    segment: 'armlifting',
    title: 'IronMind Hub: выносливость (6 нед, 2 дн)',
    subtitle: 'Hub — длинные холды',
    discipline: 'armlifting',
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 2,
    equipmentProfiles: ['full_gym'],
    implements: ['hub'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['hubKg'], workMaxKeys: ['grip_pinch', 'grip_support'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'hub', 'hub_pinch', 'средний', 'выносливость', '2 дня', '6 недель'],
    provenance: PROV_PROJECT,
    focus: '2 дня в неделю: длинные холды Hub/блинов, гиря и ролик',
    sessions: [hubEndurance(), pinchSupport()],
  }),
  // 16
  blueprint({
    id: 'al_block_base_6w',
    segment: 'armlifting',
    title: 'IronMind Block: база (6 нед)',
    subtitle: 'Block — старт',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['ironmind_block', 'pinch_block'],
    requires: { minLevel: 'beginner', benchmarkKeys: ['pinchKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'block', 'ironmind_block', 'pinch', 'новичок', 'сила', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Блочный щипок: Country Crush, Blockbuster и удержание блинов',
    sessions: [blockBase(), blockSupport(), rtBase()],
  }),
  // 17
  blueprint({
    id: 'al_block_strength_8w',
    segment: 'armlifting',
    title: 'IronMind Block: силовой блок (8 нед)',
    subtitle: 'Block — сила',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['ironmind_block', 'pinch_block'],
    requires: { minLevel: 'advanced', benchmarkKeys: ['pinchKg'], workMaxKeys: ['grip_pinch', 'thumb'] },
    contraindications: ['elbow', 'wrist', 'hand'],
    tags: ['армлифтинг', 'block', 'ironmind_block', 'pinch', 'продвинутый', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Тяжёлый блок 80 мм + Blockbuster, поддержка и Axle-техника',
    sessions: [blockHeavy(), blockSupport(), axleBase(), rtTech()],
  }),
  // 18
  blueprint({
    id: 'al_coc_base_4w',
    segment: 'armlifting',
    title: 'CoC: база дробления (4 нед)',
    subtitle: 'CoC — старт',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['balanced'],
    weeks: 4,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['coc_bullet'],
    requires: { minLevel: 'beginner', benchmarkKeys: ['cocLevel'], workMaxKeys: ['grip_crush', 'brachioradialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'coc', 'crush', 'дробление', 'новичок', 'сила', '4 недели'],
    provenance: PROV_PRACTICE,
    focus: 'CoC Trainer и база предплечья: техника закрытия без отказа',
    sessions: [cocHeavy('base'), cocSupport(), rtBase()],
  }),
  // 19
  blueprint({
    id: 'al_coc_strength_8w',
    segment: 'armlifting',
    title: 'CoC: силовой блок (8 нед)',
    subtitle: 'CoC — сила дробления',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    weeks: 8,
    daysPerWeek: 4,
    equipmentProfiles: ['full_gym'],
    implements: ['coc_bullet'],
    requires: { minLevel: 'intermediate', benchmarkKeys: ['cocLevel'], workMaxKeys: ['grip_crush', 'brachioradialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'coc', 'crush', 'дробление', 'средний', 'сила', '8 недель'],
    provenance: PROV_PRACTICE,
    focus: 'CoC Gripper + поддержка предплечья и щипок для баланса',
    sessions: [cocHeavy('int'), cocSupport(), rtBase(), pinchSupport()],
  }),
  // 20
  blueprint({
    id: 'al_coc_peaking_6w',
    segment: 'armlifting',
    title: 'CoC: подводка к старту (6 нед)',
    subtitle: 'CoC — пик',
    discipline: 'armlifting',
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['coc_bullet'],
    requires: { minLevel: 'advanced', benchmarkKeys: ['cocLevel'], workMaxKeys: ['grip_crush', 'brachioradialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'coc', 'crush', 'дробление', 'продвинутый', 'пик', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Подводка CoC: тяжёлые закрытия, техника и разгрузка',
    sessions: [cocHeavy('adv'), cocSupport(), rtTech()],
  }),
  // 21
  blueprint({
    id: 'al_silver_bullet_6w',
    segment: 'armlifting',
    title: 'Silver Bullet: холд и дробление (6 нед)',
    subtitle: 'Silver Bullet — специализация',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['advanced'],
    techniques: ['balanced'],
    weeks: 6,
    daysPerWeek: 3,
    equipmentProfiles: ['full_gym'],
    implements: ['coc_bullet'],
    requires: { minLevel: 'advanced', benchmarkKeys: ['cocLevel'], workMaxKeys: ['grip_crush', 'brachioradialis'] },
    contraindications: ['elbow', 'wrist', 'tendon'],
    tags: ['армлифтинг', 'silver_bullet', 'coc', 'crush', 'продвинутый', 'сила', '6 недель'],
    provenance: PROV_PRACTICE,
    focus: 'Silver Bullet hold как основной стимул, CoC Gripper и база',
    sessions: [silverBulletSession(), cocSupport(), rtTech()],
  }),
  // 22
  blueprint({
    id: 'al_combo_medley_12w',
    segment: 'armlifting',
    title: 'Medley: RT + Axle + щипок + Hub + CoC (12 нед)',
    subtitle: 'Комбинированная подготовка',
    discipline: 'armlifting',
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    weeks: 12,
    daysPerWeek: 5,
    equipmentProfiles: ['full_gym'],
    implements: ['rolling_thunder', 'apollon_axle', 'saxon_bar', 'hub', 'coc_bullet'],
    requires: {
      minLevel: 'advanced',
      benchmarkKeys: ['rtKg', 'axleKg', 'pinchKg', 'hubKg', 'cocLevel'],
      workMaxKeys: ['grip_support', 'grip_pinch', 'grip_crush'],
    },
    contraindications: ['elbow', 'wrist', 'hand', 'tendon'],
    tags: [
      'армлифтинг',
      'medley',
      'комбинированная',
      'rolling_thunder',
      'axle',
      'pinch',
      'hub',
      'coc',
      'продвинутый',
      'enhanced',
      '5 дней',
      '12 недель',
    ],
    provenance: PROV_PROJECT,
    focus: '5 снарядных дней: RT, Saxon-щипок, CoC, Hub и общая база — подготовка к medley',
    sessions: [comboSupport(), comboPinch(), comboCrush(), comboHub(), comboBase()],
  }),
];
