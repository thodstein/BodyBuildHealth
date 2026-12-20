/**
 * program-types-mrv.test.ts — легаси-хелпер getPerMuscleMrvFromLevel:
 * по умолчанию популяционные ориентиры; MEV-калибровка — только opts.useCalibration
 * (гейт направления — на вызывающем). Курс/labMult к MRV сохраняются.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getPerMuscleMrvFromLevel } from '../program-types';
import {
  clearMEVCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';

const MEV_KEY = 'he_bb_mev_calibration';
const CAL: MEVCalibration = {
  id: 'mev-program-types',
  level: 'intermediate',
  startedAt: '2026-01-01T00:00:00.000Z',
  startSetsByMuscle: { chest: 6, back: 8 },
  weeks: [],
  resolvedAt: '2026-01-08T00:00:00.000Z',
  userMevByMuscle: { chest: 4 },
  userMrvByMuscle: { chest: 16 },
};

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
});

afterEach(() => {
  clearMEVCalibration();
  localStorage.removeItem(MEV_KEY);
});

describe('getPerMuscleMrvFromLevel — MEV-калибровка', () => {
  it('без флага: сохранённая калибровка не применяется (популяционные 8/14/20)', () => {
    saveMEVCalibration(CAL);
    expect(getPerMuscleMrvFromLevel('intermediate', 'chest', false, 'moderate', 1)).toEqual({
      mev: 8,
      mav: 14,
      mrv: 20,
    });
  });

  it('useCalibration=true: персональные 4/7/16 из localStorage', () => {
    saveMEVCalibration(CAL);
    expect(getPerMuscleMrvFromLevel('intermediate', 'chest', false, 'moderate', 1, { useCalibration: true })).toEqual({
      mev: 4,
      mav: 7,
      mrv: 16,
    });
  });

  it('явный cal: null при useCalibration=true → популяционные ориентиры', () => {
    saveMEVCalibration(CAL);
    expect(
      getPerMuscleMrvFromLevel('intermediate', 'chest', false, 'moderate', 1, {
        useCalibration: true,
        cal: null,
      }),
    ).toEqual({ mev: 8, mav: 14, mrv: 20 });
  });

  it('некалиброванная мышца — популяционная (back 10/16/24)', () => {
    expect(
      getPerMuscleMrvFromLevel('intermediate', 'back', false, 'moderate', 1, {
        useCalibration: true,
        cal: CAL,
      }),
    ).toEqual({ mev: 10, mav: 16, mrv: 24 });
  });

  it('курс/labMult сохраняются поверх персонального MRV', () => {
    // heavy 1.3: 16 * 1.3 = 20.8 → 21; множитель только к MRV.
    expect(
      getPerMuscleMrvFromLevel('intermediate', 'chest', true, 'heavy', 1, { useCalibration: true, cal: CAL }),
    ).toEqual({
      mev: 4,
      mav: 7,
      mrv: 21,
    });
    // lab 0.9: 16 * 0.9 = 14.4 → 14.
    expect(
      getPerMuscleMrvFromLevel('intermediate', 'chest', false, 'moderate', 0.9, {
        useCalibration: true,
        cal: CAL,
      }),
    ).toEqual({ mev: 4, mav: 7, mrv: 14 });
    // Популяционный путь: 20 * 1.3 = 26.
    expect(getPerMuscleMrvFromLevel('intermediate', 'chest', true, 'heavy', 1)).toEqual({
      mev: 8,
      mav: 14,
      mrv: 26,
    });
  });

  it('неизвестная мышца → fallback {6,10,15} (и с флагом калибровки)', () => {
    expect(
      getPerMuscleMrvFromLevel('intermediate', 'nope_xyz', false, 'moderate', 1, {
        useCalibration: true,
        cal: CAL,
      }),
    ).toEqual({ mev: 6, mav: 10, mrv: 15 });
  });
});
