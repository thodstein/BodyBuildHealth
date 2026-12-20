/**
 * plan-quality-score.test.ts — легаси-скоринг S2: по умолчанию популяционные ориентиры;
 * персональная MEV-калибровка подключается только opts.useCalibration (гейт направления — на вызывающем).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { calcQualityScore } from '../plan-quality-score';
import {
  clearMEVCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';

const MEV_KEY = 'he_bb_mev_calibration';
const CAL: MEVCalibration = {
  id: 'mev-quality-score',
  level: 'intermediate',
  startedAt: '2026-01-01T00:00:00.000Z',
  startSetsByMuscle: { chest: 6, back: 8 },
  weeks: [],
  resolvedAt: '2026-01-08T00:00:00.000Z',
  userMevByMuscle: { chest: 4 },
  userMrvByMuscle: { chest: 16 },
};
const days = [{ exercises: [{ role: 'main' }, { role: 'accessory' }, { role: 'accessory' }, { role: 'accessory' }] }];

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
});

afterEach(() => {
  cleanupCalibration();
  localStorage.removeItem(MEV_KEY);
});

function cleanupCalibration() {
  clearMEVCalibration();
}

describe('calcQualityScore — MEV-калибровка', () => {
  it('без флага: сохранённая калибровка не применяется (популяционные 8/14/20)', () => {
    saveMEVCalibration(CAL);
    const res = calcQualityScore(days, { chest: 18 }, 'intermediate', 'mass');
    const chest = res.perMuscle.find((p) => p.muscle === 'chest')!;
    expect([chest.mev, chest.mav, chest.mrv]).toEqual([8, 14, 20]);
    expect(chest.status).toBe('оптимум');
  });

  it('useCalibration=true: персональные 4/7/16, статус «перегруз» и рекомендация к MRV=16', () => {
    saveMEVCalibration(CAL);
    const res = calcQualityScore(days, { chest: 18 }, 'intermediate', 'mass', { useCalibration: true });
    const chest = res.perMuscle.find((p) => p.muscle === 'chest')!;
    expect([chest.mev, chest.mav, chest.mrv]).toEqual([4, 7, 16]);
    expect(chest.status).toBe('перегруз');
    expect(res.recommendations.join('|')).toContain('MRV=16');
    expect(res.score).toBe(84);
  });

  it('useCalibration=true + cal: null → популяционные ориентиры', () => {
    saveMEVCalibration(CAL);
    const res = calcQualityScore(days, { chest: 18 }, 'intermediate', 'mass', {
      useCalibration: true,
      cal: null,
    });
    const chest = res.perMuscle.find((p) => p.muscle === 'chest')!;
    expect([chest.mev, chest.mav, chest.mrv]).toEqual([8, 14, 20]);
  });

  it('некалиброванная мышца — популяционная; неизвестная мышца пропускается (fallback)', () => {
    const res = calcQualityScore(days, { chest: 12, back: 12, unknown_x: 10 }, 'intermediate', 'mass', {
      useCalibration: true,
      cal: CAL,
    });
    const chest = res.perMuscle.find((p) => p.muscle === 'chest')!;
    const back = res.perMuscle.find((p) => p.muscle === 'back')!;
    expect([chest.mev, chest.mav, chest.mrv]).toEqual([4, 7, 16]);
    expect([back.mev, back.mav, back.mrv]).toEqual([10, 16, 24]);
    expect(res.perMuscle.find((p) => p.muscle === 'unknown_x')).toBeUndefined();
  });

  it('множители курса/labMult к MRV сохраняются поверх персональных ориентиров', () => {
    const personal = calcQualityScore(days, { chest: 12 }, 'intermediate', 'mass', {
      useCalibration: true,
      cal: CAL,
      onCourse: true,
      courseIntensity: 'moderate',
      labMult: 0.9,
    });
    const chest = personal.perMuscle.find((p) => p.muscle === 'chest')!;
    expect([chest.mev, chest.mav, chest.mrv]).toEqual([5, 7, 17]);

    const population = calcQualityScore(days, { chest: 12 }, 'intermediate', 'mass', {
      onCourse: true,
      courseIntensity: 'moderate',
      labMult: 0.9,
    });
    const popChest = population.perMuscle.find((p) => p.muscle === 'chest')!;
    expect([popChest.mev, popChest.mav, popChest.mrv]).toEqual([9, 15, 22]);
  });

  it('без калибровки и флага поведение прежнее (популяционная таблица)', () => {
    const res = calcQualityScore(days, { chest: 10 }, 'intermediate', 'mass');
    const chest = res.perMuscle.find((p) => p.muscle === 'chest')!;
    expect([chest.mev, chest.mav, chest.mrv]).toEqual([8, 14, 20]);
  });
});
