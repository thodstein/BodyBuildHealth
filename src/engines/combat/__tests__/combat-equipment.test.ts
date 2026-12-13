/**
 * combat-equipment.test.ts — G8: карта снаряда и допуск по оборудованию.
 *
 * Дефект (закрыт): оборудование гейтило только кабель и санки — гантельный зал
 * получал `bench_bar`/`squat`, а гиря допускалась при одних гантелях.
 * G8-fix: класс `other` (блин/упряжь/медбол/кувалда/канат) больше не протекает
 * в явный список без чипа «Прочее»; пустой список по-прежнему «всё».
 */
import { describe, it, expect } from 'vitest';
import {
  CB_EQUIPMENT,
  cbEquipmentOf,
  equipmentAllows,
  isBandCombatId,
  isBarbellCombatId,
  isCableCombatId,
  isSledCombatId,
  type CombatEquipmentClass,
} from '../combat-equipment';
import { CB_ANGLE_CLASSES, CB_STRICT_GROUPS } from '../combat-selection';
import { NECK_IDS } from '../combat-neck.engine';

const CLASSES: CombatEquipmentClass[] = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'sled',
  'band',
  'kettlebell',
  'bodyweight',
  'other',
];

describe('G8: карта снаряда', () => {
  it('каждый id пулов/STRICT-групп/шеи имеет класс из канона', () => {
    const ids = new Set<string>();
    for (const classes of Object.values(CB_ANGLE_CLASSES))
      for (const list of Object.values(classes)) for (const id of list) ids.add(id);
    for (const list of Object.values(CB_STRICT_GROUPS)) for (const id of list) ids.add(id);
    for (const id of NECK_IDS) ids.add(id);
    // core/neck/grip-пулы живут не только в angle-классах
    for (const id of [
      'deadbug',
      'hollow_hold',
      'side_plank',
      'ab_wheel',
      'copenhagen_plank',
      'suitcase_carry',
      'farmer_carry',
      'med_ball_rot_throw',
      'med_ball_slam',
      'sledge_hammer',
      'battle_rope',
      'landmine_rotation',
      'landmine_180',
      'pallof_rotation_press',
      'wrist_flexion',
      'wrist_extension',
    ])
      ids.add(id);
    expect(ids.size).toBeGreaterThan(50);
    for (const id of ids) expect(CB_EQUIPMENT[id], id).toBeTruthy();
    for (const cls of Object.values(CB_EQUIPMENT)) expect(CLASSES, cls).toContain(cls);
  });

  it('базовые классы совпадают с каталогом и прежними списками', () => {
    expect(cbEquipmentOf('bench_bar')).toBe('barbell');
    expect(cbEquipmentOf('squat')).toBe('barbell');
    expect(cbEquipmentOf('rdl')).toBe('barbell');
    expect(cbEquipmentOf('trap_bar_dead')).toBe('barbell');
    expect(cbEquipmentOf('single_arm_row')).toBe('dumbbell');
    expect(cbEquipmentOf('calf_raise')).toBe('machine');
    expect(cbEquipmentOf('face_pull')).toBe('cable');
    expect(cbEquipmentOf('rope_climb')).toBe('cable');
    expect(cbEquipmentOf('kb_swing')).toBe('kettlebell');
    expect(cbEquipmentOf('sled_push')).toBe('sled');
    expect(cbEquipmentOf('deadbug')).toBe('bodyweight');
    expect(cbEquipmentOf('neck_isometric_side')).toBe('bodyweight');
  });

  it('пустой список = всё; "other" в списке пользователя = всё', () => {
    for (const id of ['bench_bar', 'sled_push', 'kb_swing', 'face_pull', 'pallof_rotation_press']) {
      expect(equipmentAllows(id, []), id).toBe(true);
      expect(equipmentAllows(id, undefined), id).toBe(true);
      expect(equipmentAllows(id, ['other']), id).toBe(true);
    }
  });

  it('гантельный зал: штанга/кабель/санки/тренажёр/гиря недоступны, свой вес и гантели — да', () => {
    for (const id of [
      'bench_bar',
      'squat',
      'row_bar',
      'trap_bar_dead',
      'landmine_rotation',
      'calf_raise',
      'sled_push',
      'sled_pull',
      'kb_swing',
      'face_pull',
      'pallof_rotation_press',
      'band_pull_apart',
    ])
      expect(equipmentAllows(id, ['dumbbell']), id).toBe(false);
    for (const id of ['pushup', 'pullup', 'deadbug', 'single_arm_row', 'suitcase_carry', 'bench_db'])
      expect(equipmentAllows(id, ['dumbbell']), id).toBe(true);
  });

  it('класс «other» требует явного «other»: блин/медбол/кувалда/канат не приходят с гантелями', () => {
    const otherIds = [
      'plate_pinch',
      'wrist_roller',
      'med_ball_throw',
      'sledge_hammer',
      'battle_rope',
      'bulgarian_split_heavy',
    ];
    for (const id of otherIds) {
      expect(cbEquipmentOf(id), id).toBe('other');
      // любой явный список без «Прочее» — снаряд недоступен
      expect(equipmentAllows(id, ['dumbbell']), id).toBe(false);
      expect(equipmentAllows(id, ['barbell', 'machine', 'cable', 'sled', 'kettlebell', 'band']), id).toBe(false);
      // «Прочее» или пустой список (канон «пусто = всё») — доступен
      expect(equipmentAllows(id, ['dumbbell', 'other']), id).toBe(true);
      expect(equipmentAllows(id, []), id).toBe(true);
    }
    // bodyweight не гейтится списком: свой вес остаётся при любом наборе
    expect(equipmentAllows('pushup', ['dumbbell'])).toBe(true);
    expect(equipmentAllows('neck_isometric_side', ['barbell'])).toBe(true);
  });

  it('динамика шеи — семья band/cable/other; гантельный зал остаётся на изометрии', () => {
    const dynamicNeck = [
      'neck_harness_ext',
      'neck_harness_rotation',
      'neck_lateral_flex',
      'neck_flexion',
      'neck_rotation',
    ];
    for (const id of dynamicNeck) {
      expect(cbEquipmentOf(id), id).toBe('band');
      // в конкретном гантельном зале динамики нет — честный fallback на изометрию
      expect(equipmentAllows(id, ['dumbbell']), id).toBe(false);
      // упряжь/резинка/блок/«Прочее» возвращают динамику
      expect(equipmentAllows(id, ['dumbbell', 'band']), id).toBe(true);
      expect(equipmentAllows(id, ['dumbbell', 'cable']), id).toBe(true);
      expect(equipmentAllows(id, ['dumbbell', 'other']), id).toBe(true);
      expect(equipmentAllows(id, []), id).toBe(true);
    }
    // изометрия шеи — свой вес: доступна в любом зале (fallback не выдуман)
    for (const id of ['neck_isometric_front', 'neck_isometric_back', 'neck_isometric_side'])
      expect(equipmentAllows(id, ['dumbbell']), id).toBe(true);
  });

  it('гиря не заменяется гантелью молча: нужен kettlebell или other', () => {
    expect(equipmentAllows('kb_swing', ['dumbbell'])).toBe(false);
    expect(equipmentAllows('kb_swing', ['barbell'])).toBe(false);
    expect(equipmentAllows('kb_swing', ['kettlebell'])).toBe(true);
    expect(equipmentAllows('kb_swing', ['dumbbell', 'kettlebell'])).toBe(true);
    expect(equipmentAllows('kb_swing', ['dumbbell', 'other'])).toBe(true);
  });

  it('резинки: band или cable (в UI конструктора нет чипа «резинки»)', () => {
    expect(equipmentAllows('band_pull_apart', ['band'])).toBe(true);
    expect(equipmentAllows('band_pull_apart', ['cable'])).toBe(true);
    expect(equipmentAllows('band_pull_apart', ['dumbbell'])).toBe(false);
    expect(equipmentAllows('band_external_rotation', ['machine', 'cable'])).toBe(true);
  });

  it('хелперы выведены из карты (не дублируют списки)', () => {
    expect(isBarbellCombatId('bench_bar')).toBe(true);
    expect(isBarbellCombatId('squat')).toBe(true);
    expect(isBarbellCombatId('single_arm_row')).toBe(false);
    expect(isCableCombatId('pallof_rotation_press')).toBe(true);
    expect(isCableCombatId('band_pull_apart')).toBe(false);
    expect(isBandCombatId('band_pull_apart')).toBe(true);
    // динамика шеи — та же семья «постоянного натяжения»
    expect(isBandCombatId('neck_harness_ext')).toBe(true);
    expect(isCableCombatId('neck_harness_ext')).toBe(false);
    expect(isSledCombatId('sled_push')).toBe(true);
    expect(isSledCombatId('sled_pull')).toBe(true);
    expect(isSledCombatId('deadbug')).toBe(false);
    expect(isBarbellCombatId('nope_x')).toBe(false);
  });
});
