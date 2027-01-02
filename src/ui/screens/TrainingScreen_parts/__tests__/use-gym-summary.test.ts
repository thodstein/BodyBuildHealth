/**
 * use-gym-summary.test.ts — R-06/P3-9: общий источник сводки «Зал и инвентарь»
 * для StudioGymSummaryCard и QualityHub (чистые помощники useGymSummary).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gymEquipmentLine, gymSummaryParts, isDefaultGymProfile, readActiveGym } from '../useGymSummary';
import {
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  defaultGymProfiles,
  saveGymProfile,
  setActiveGymProfile,
  type GymProfile,
} from '../../../../engines/gym-profile.engine';

const CUSTOM: GymProfile = {
  id: 'my-gym',
  name: 'Мой зал',
  barWeightKg: 15,
  platesKg: [20, 10, 5],
  dumbbellStepKg: 4,
  machineStepKg: 8,
  equipment: ['barbell', 'dumbbells'],
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('useGymSummary — чистые помощники (R-06)', () => {
  it('readActiveGym: дефолтный «Зал» на пустом хранилище и кастомный активный зал', () => {
    expect(readActiveGym().name).toBe('Зал');
    saveGymProfile(CUSTOM);
    expect(setActiveGymProfile('my-gym')).toBe(true);
    expect(readActiveGym().name).toBe('Мой зал');
    expect(readActiveGym().barWeightKg).toBe(15);
  });

  it('readActiveGym: битое хранилище → дефолтный «Зал»', () => {
    localStorage.setItem(GYM_PROFILES_KEY, 'not-json{{{');
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'nope');
    expect(readActiveGym().name).toBe('Зал');
    expect(readActiveGym().barWeightKg).toBe(20);
  });

  it('isDefaultGymProfile: дефолт true, кастомный и изменённый дефолт false', () => {
    const def = defaultGymProfiles()[0];
    expect(isDefaultGymProfile(def)).toBe(true);
    expect(isDefaultGymProfile(CUSTOM)).toBe(false);
    expect(isDefaultGymProfile({ ...def, name: 'Зал+' })).toBe(false);
    expect(isDefaultGymProfile({ ...def, equipment: ['barbell'] })).toBe(false);
  });

  it('gymSummaryParts: поля сводки совпадают с профилем', () => {
    expect(gymSummaryParts(CUSTOM)).toEqual({
      name: 'Мой зал',
      barWeightKg: 15,
      plateCount: 3,
      platesText: '20 / 10 / 5',
      dumbbellStepKg: 4,
      machineStepKg: 8,
    });
  });

  it('gymEquipmentLine: строка оборудования или null для пустого/отсутствующего списка', () => {
    expect(gymEquipmentLine(CUSTOM)).toBe('Оборудование: barbell, dumbbells');
    expect(gymEquipmentLine({ ...CUSTOM, equipment: [] })).toBeNull();
    expect(gymEquipmentLine({ ...CUSTOM, equipment: undefined })).toBeNull();
  });
});
