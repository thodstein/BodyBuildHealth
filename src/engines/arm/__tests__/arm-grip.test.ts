import { describe, it, expect } from 'vitest';
import { GRIP_IMPLEMENTS, getGripSpec, gripVolumeFor, gripProgression, estimateGripMax } from '../arm-grip.engine';
import { holdE1RM } from '../arm-load-quant.engine';

describe('arm-grip', () => {
  it('Rolling Thunder spec', () => {
    const rt = GRIP_IMPLEMENTS.rolling_thunder;
    expect(rt.diameterMm).toBe(60);
    expect(rt.rotating).toBe(true);
    expect(rt.allowedGrips).toEqual(['DOH']);
    expect(rt.strapsAllowed).toBe(false);
  });
  it('Axle 51mm (2") DOH no straps', () => {
    // 26.10.2026 было→стало: диаметр Apollon's Axle был 58 мм. IronMind: «two-inch
    // diameter bar between the inside collars» = 51 мм (историческая ось Uni 1.93″).
    const ax = GRIP_IMPLEMENTS.apollon_axle;
    expect(ax.diameterMm).toBe(51);
    expect(ax.strapsAllowed).toBe(false);
  });
  it('Saxon pinch', () => {
    const s = GRIP_IMPLEMENTS.saxon_bar;
    expect(s.gripType).toBe('pinch');
  });
  it('getGripSpec', () => {
    expect(getGripSpec('rolling_thunder')?.name).toMatch(/Rolling Thunder/);
    expect(getGripSpec('unknown')).toBeUndefined();
  });
  it('volumeFor: support vs pinch', () => {
    const sup = gripVolumeFor('rolling_thunder','intermediate');
    const pinch = gripVolumeFor('saxon_bar','intermediate');
    expect(sup.sets).toBeGreaterThanOrEqual(pinch.sets);
  });
  it('progression: +2.5%/нед', () => {
    const w1 = gripProgression(1,100,'rolling_thunder');
    const w3 = gripProgression(3,100,'rolling_thunder');
    expect(w3).toBeGreaterThan(w1);
    expect(w1).toBe(100);
  });
  it('estimateGripMax: 10с = вес, >10с — рост оценки с полом 0.7', () => {
    expect(estimateGripMax(100,10,'rolling_thunder')).toBe(100);
    expect(estimateGripMax(100,20,'rolling_thunder')).toBeGreaterThan(100);
    expect(estimateGripMax(100,30,'rolling_thunder')).toBeGreaterThan(estimateGripMax(100,20,'rolling_thunder'));
    // пол 0.7: дальше 40с фактор не падает — оценка упирается в weight / 0.7 (округление до 0.5 кг)
    expect(estimateGripMax(100,200,'rolling_thunder')).toBe(Math.round((100 / 0.7) * 2) / 2);
    expect(estimateGripMax(100,500,'saxon_bar')).toBe(estimateGripMax(100,200,'saxon_bar'));
  });
  it('estimateGripMax согласован с holdE1RM (единый канон)', () => {
    for (const [w, h] of [[60, 10], [100, 20], [84, 45], [120, 200]] as const) {
      expect(estimateGripMax(w,h,'rolling_thunder')).toBe(holdE1RM(w,h));
    }
  });
});
