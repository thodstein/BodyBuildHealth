/**
 * combat-presets.test.ts — C-P2-5: пресеты оборудования, инвентаря и методик.
 *
 * Смысл:
 *  - пресеты покрывают заявленные id и проходят validateCombatPresets();
 *  - equipment-пресеты реально фильтруют пул по семантике equipmentAllows
 *    (пусто/`other` = всё, поэтому минимум не кодируется ими);
 *  - plate-пресеты нормализуются normalizeCombatInventory и не являются нормативом;
 *  - method-пресеты меняют только методические поля CombatInput и не трогают
 *    дисциплину/цель/уровень.
 */
import { describe, it, expect } from 'vitest';
import {
  COMBAT_EQUIPMENT_PRESETS,
  COMBAT_METHOD_PRESETS,
  COMBAT_PLATE_PRESETS,
  COMBAT_PRESET_NOTE,
  applyCombatEquipmentPreset,
  applyCombatMethodPreset,
  applyCombatPlatePreset,
  getCombatPresetCatalog,
  listCombatEquipmentPresets,
  validateCombatPresets,
} from '../combat-presets';
import { equipmentAllows } from '../combat-equipment';
import { normalizeCombatInventory } from '../combat-inventory';

const EQUIPMENT_IDS = ['barbell', 'dumbbell', 'machine', 'cable', 'sled', 'kettlebell', 'band', 'other'];

const METHOD_KEYS = [
  'methodology',
  'dupMode',
  'intensityTech',
  'periodizationModel',
  'conditioningMode',
  'volumeGoal',
  'volumeRamp',
  'volumeWave',
  'progressionStrategy',
  'deloadType',
  'maxSessionMinutes',
];

const METHOD_VALUES: Record<string, string[]> = {
  methodology: ['compound_first', 'pre_exhaust', 'post_exhaust'],
  dupMode: ['off', 'power_endurance', 'heavy_light', 'conjugate'],
  intensityTech: ['none', 'rest_pause', 'myo_reps', 'cluster', 'contrast'],
  periodizationModel: ['atr_10', 'linear_12', 'conjugate', 'camp_8', 'linear'],
  conditioningMode: ['auto', 'off', 'alactic', 'lactic', 'aerobic'],
  volumeGoal: ['mev', 'mav', 'mrv'],
  volumeRamp: ['off', 'linear', 'step'],
  volumeWave: ['off', 'weekly', 'biweekly'],
  progressionStrategy: ['standard', 'double', 'wave', 'block'],
  deloadType: ['standard', 'pump', 'neural', 'full_rest', 'mini'],
};

describe('C-P2-5: каталог пресетов валиден', () => {
  it('validateCombatPresets() не находит ошибок; обязательные id на месте', () => {
    expect(validateCombatPresets()).toEqual([]);
    const eqIds = COMBAT_EQUIPMENT_PRESETS.map((p) => p.id);
    for (const id of ['full_gym', 'home_dumbbell', 'garage_barbell', 'bodyweight_band', 'travel_minimal']) {
      expect(eqIds).toContain(id);
      expect(applyCombatEquipmentPreset(id)).not.toBeNull();
    }
    const plateIds = COMBAT_PLATE_PRESETS.map((p) => p.id);
    for (const id of ['standard_gym', 'home_small', 'dumbbell_set', 'kettlebell_set']) {
      expect(plateIds).toContain(id);
      expect(applyCombatPlatePreset(id)).not.toBeNull();
    }
    const methodIds = COMBAT_METHOD_PRESETS.map((p) => p.id);
    for (const id of ['power_base', 'fight_camp', 'minimal_time', 'grappling_strength', 'striking_speed']) {
      expect(methodIds).toContain(id);
      expect(applyCombatMethodPreset(id)).not.toBeNull();
    }
  });

  it('у всех пресетов уникальные id, непустые label/desc; неизвестный id → null', () => {
    const ids = [
      ...COMBAT_EQUIPMENT_PRESETS.map((p) => p.id),
      ...COMBAT_PLATE_PRESETS.map((p) => p.id),
      ...COMBAT_METHOD_PRESETS.map((p) => p.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of [...COMBAT_EQUIPMENT_PRESETS, ...COMBAT_PLATE_PRESETS, ...COMBAT_METHOD_PRESETS]) {
      expect(p.label.trim().length).toBeGreaterThan(0);
      expect(p.desc.trim().length).toBeGreaterThan(0);
    }
    expect(applyCombatEquipmentPreset('nope')).toBeNull();
    expect(applyCombatEquipmentPreset(null)).toBeNull();
    expect(applyCombatPlatePreset('nope')).toBeNull();
    expect(applyCombatMethodPreset('nope')).toBeNull();
  });

  it('getCombatPresetCatalog отдаёт копии и честную оговорку', () => {
    const catalog = getCombatPresetCatalog();
    expect(catalog.equipment.map((p) => p.id)).toEqual(COMBAT_EQUIPMENT_PRESETS.map((p) => p.id));
    expect(catalog.plates.map((p) => p.id)).toEqual(COMBAT_PLATE_PRESETS.map((p) => p.id));
    expect(catalog.methods.map((p) => p.id)).toEqual(COMBAT_METHOD_PRESETS.map((p) => p.id));
    expect(catalog.note).toBe(COMBAT_PRESET_NOTE);
    expect(catalog.note).toContain('шаг веса снаряда, не норматив');
    expect(catalog.note).toContain('планировочный ориентир');

    // копии: правка каталога не меняет константы
    catalog.equipment[0].equipment.push('mutated');
    catalog.methods[0].patch.conditioningMode = 'off';
    expect(COMBAT_EQUIPMENT_PRESETS[0].equipment).not.toContain('mutated');
    expect(COMBAT_METHOD_PRESETS[0].patch.conditioningMode).toBe('auto');

    const listed = listCombatEquipmentPresets();
    expect(listed.map((p) => p.id)).toEqual(COMBAT_EQUIPMENT_PRESETS.map((p) => p.id));
    listed[0].equipment.push('mutated');
    expect(COMBAT_EQUIPMENT_PRESETS[0].equipment).not.toContain('mutated');
  });
});

describe('C-P2-5: пресеты оборудования реально фильтруют упражнения', () => {
  it('каждый пресет использует только известные id и не пустой', () => {
    for (const p of COMBAT_EQUIPMENT_PRESETS) {
      expect(p.equipment.length).toBeGreaterThan(0);
      for (const eq of p.equipment) expect(EQUIPMENT_IDS, `${p.id}:${eq}`).toContain(eq);
    }
    // Пустой список и ['other'] в equipmentAllows значат «доступно всё» —
    // минимальные пресеты не должны случайно их использовать.
    expect(equipmentAllows('bench_bar', [])).toBe(true);
    expect(equipmentAllows('bench_bar', ['other'])).toBe(true);
    for (const id of ['home_dumbbell', 'garage_barbell', 'bodyweight_band', 'travel_minimal']) {
      const res = applyCombatEquipmentPreset(id)!;
      expect(res.ok).toBe(true);
      expect(res.equipment).not.toContain('other');
      expect(res.equipment.length).toBeGreaterThan(0);
    }
  });

  it('full_gym: доступно всё, включая штангу, сани, гирю, кабель и спецснаряд', () => {
    const { equipment } = applyCombatEquipmentPreset('full_gym')!;
    for (const id of [
      'bench_bar',
      'bench_db',
      'box_jump',
      'kb_swing',
      'face_pull',
      'sled_push',
      'med_ball_throw',
      'band_pull_apart',
    ]) {
      expect(equipmentAllows(id, equipment), id).toBe(true);
    }
  });

  it('home_dumbbell: гантели/резинки/свой вес да, штанга/кабель/гиря/сани/спецснаряд нет', () => {
    const { equipment } = applyCombatEquipmentPreset('home_dumbbell')!;
    for (const id of ['bench_db', 'row_db', 'pushup', 'box_jump', 'pullup', 'band_pull_apart']) {
      expect(equipmentAllows(id, equipment), id).toBe(true);
    }
    for (const id of ['bench_bar', 'squat', 'kb_swing', 'face_pull', 'sled_push', 'med_ball_throw', 'calf_raise']) {
      expect(equipmentAllows(id, equipment), id).toBe(false);
    }
  });

  it('garage_barbell: штанга/гантели/резинки/свой вес да; тренажёр/кабель/сани/гиря/other нет', () => {
    const { equipment } = applyCombatEquipmentPreset('garage_barbell')!;
    for (const id of ['bench_bar', 'squat', 'rdl', 'bench_db', 'pushup', 'box_jump', 'band_pull_apart']) {
      expect(equipmentAllows(id, equipment), id).toBe(true);
    }
    for (const id of ['calf_raise', 'face_pull', 'sled_push', 'kb_swing', 'plate_pinch']) {
      expect(equipmentAllows(id, equipment), id).toBe(false);
    }
  });

  it('bodyweight_band/travel_minimal: только свой вес и резинки; штанга/гантели/кабель/сани/other нет', () => {
    for (const presetId of ['bodyweight_band', 'travel_minimal']) {
      const { equipment } = applyCombatEquipmentPreset(presetId)!;
      for (const id of [
        'pushup',
        'pullup',
        'box_jump',
        'deadbug',
        'neck_isometric_side',
        'band_pull_apart',
        'neck_harness_ext',
      ]) {
        expect(equipmentAllows(id, equipment), `${presetId}:${id}`).toBe(true);
      }
      for (const id of [
        'bench_bar',
        'bench_db',
        'squat',
        'kb_swing',
        'face_pull',
        'sled_push',
        'med_ball_throw',
        'calf_raise',
      ]) {
        expect(equipmentAllows(id, equipment), `${presetId}:${id}`).toBe(false);
      }
    }
  });

  it('applyCombatEquipmentPreset возвращает копию массива', () => {
    const first = applyCombatEquipmentPreset('bodyweight_band')!;
    first.equipment.push('barbell');
    const second = applyCombatEquipmentPreset('bodyweight_band')!;
    expect(second.equipment).toEqual(['band']);
  });
});

describe('C-P2-5: пресеты плит/инвентаря', () => {
  it('каждый пресет нормализуется normalizeCombatInventory и идемпотентен', () => {
    for (const p of COMBAT_PLATE_PRESETS) {
      const applied = applyCombatPlatePreset(p.id)!;
      const normalized = normalizeCombatInventory(p.inventory)!;
      expect(applied).not.toBeNull();
      expect(applied).toEqual(normalized);
      expect(normalizeCombatInventory(applied)).toEqual(applied);
    }
  });

  it('состав пресетов: стандартный зал, домашний набор, гантели, гири', () => {
    const gym = applyCombatPlatePreset('standard_gym')!;
    expect(gym.barWeight).toBe(20);
    expect(gym.platePairs?.['25']).toBeGreaterThan(0);
    expect(gym.platePairs?.['1.25']).toBeGreaterThan(0);
    expect(gym.dbSteps?.length).toBeGreaterThan(0);
    expect(gym.kbWeights).toEqual([8, 16, 24, 32]);

    const home = applyCombatPlatePreset('home_small')!;
    expect(home.barWeight).toBe(20);
    expect(home.platePairs).toEqual({ '10': 2, '5': 2, '2.5': 2 });

    const db = applyCombatPlatePreset('dumbbell_set')!;
    expect(db.dbSteps?.length).toBeGreaterThan(0);
    expect(db.dbSteps).toEqual([...db.dbSteps!].sort((a, b) => a - b));
    expect(db.barWeight).toBeUndefined();

    const kb = applyCombatPlatePreset('kettlebell_set')!;
    expect(kb.kbWeights).toEqual([8, 16, 24, 32]);
    expect(kb.barWeight).toBeUndefined();
  });

  it('пресеты плит — шаг веса снаряда, не норматив', () => {
    expect(COMBAT_PRESET_NOTE).toContain('шаг веса снаряда, не норматив');
    for (const p of COMBAT_PLATE_PRESETS) {
      expect(p.desc).toContain('не норматив');
    }
  });

  it('applyCombatPlatePreset возвращает независимую копию', () => {
    const first = applyCombatPlatePreset('standard_gym')!;
    first.platePairs!['25'] = 99;
    first.dbSteps!.push(999);
    const second = applyCombatPlatePreset('standard_gym')!;
    expect(second.platePairs!['25']).toBe(2);
    expect(second.dbSteps).not.toContain(999);
  });
});

describe('C-P2-5: методические пресеты меняют только методические поля', () => {
  it('все patch-ключи и значения допустимы для CombatInput; цель/дисциплина не тронуты', () => {
    const forbidden = ['discipline', 'goal', 'level', 'weeks', 'daysPerWeek', 'injuries', 'weightCutProtocol', 'peds'];
    for (const p of COMBAT_METHOD_PRESETS) {
      const keys = Object.keys(p.patch);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(METHOD_KEYS, `${p.id}:${key}`).toContain(key);
        expect(forbidden, `${p.id}:${key}`).not.toContain(key);
        const value = (p.patch as Record<string, unknown>)[key];
        if (key === 'maxSessionMinutes') {
          // null — осознанный сброс лимита сессии (пресет не наследует чужой лимит).
          expect(value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0)).toBe(true);
        } else {
          expect(METHOD_VALUES[key], `${p.id}:${key}`).toContain(value);
        }
      }
    }
  });

  it('applyCombatMethodPreset возвращает точный patch-копию; правка копии не меняет пресет', () => {
    for (const p of COMBAT_METHOD_PRESETS) {
      const before = JSON.stringify(p.patch);
      const res = applyCombatMethodPreset(p.id)!;
      expect(res.ok).toBe(true);
      expect(res.patch).toEqual(p.patch);
      res.patch.conditioningMode = 'off';
      res.patch.volumeGoal = 'mrv';
      expect(JSON.stringify(p.patch)).toBe(before);
    }
  });

  it('заявленные значения пресетов на месте', () => {
    expect(applyCombatMethodPreset('power_base')!.patch).toMatchObject({
      methodology: 'compound_first',
      periodizationModel: 'atr_10',
      volumeGoal: 'mav',
      progressionStrategy: 'standard',
    });
    expect(applyCombatMethodPreset('fight_camp')!.patch).toMatchObject({
      periodizationModel: 'camp_8',
      conditioningMode: 'auto',
      deloadType: 'mini',
      progressionStrategy: 'standard',
    });
    expect(applyCombatMethodPreset('minimal_time')!.patch).toMatchObject({
      conditioningMode: 'off',
      volumeGoal: 'mev',
      volumeRamp: 'off',
      volumeWave: 'off',
      maxSessionMinutes: 45,
      progressionStrategy: 'double',
    });
    expect(applyCombatMethodPreset('grappling_strength')!.patch).toMatchObject({
      dupMode: 'heavy_light',
      volumeGoal: 'mav',
      volumeRamp: 'linear',
      deloadType: 'pump',
    });
    expect(applyCombatMethodPreset('striking_speed')!.patch).toMatchObject({
      dupMode: 'power_endurance',
      intensityTech: 'none',
      conditioningMode: 'alactic',
      volumeWave: 'weekly',
    });
  });
});
