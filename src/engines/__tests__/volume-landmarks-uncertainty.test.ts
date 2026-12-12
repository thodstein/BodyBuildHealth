import { describe, expect, it } from 'vitest';
import { volumeStatusOf, volumeStatusWithUncertainty } from '../volume-landmarks.engine';

describe('volumeStatusWithUncertainty: зона ±2 сета', () => {
  const lm = { mev: 8, mav: 14, mrv: 20 };

  it('точный канон остаётся доступным без зоны', () => {
    expect(volumeStatusOf(7, lm)).toBe('below_mev');
    expect(volumeStatusOf(15, lm)).toBe('approaching_mrv');
    expect(volumeStatusOf(21, lm)).toBe('exceeding_mrv');
  });

  it('MEV−1 внутри зоны не считается недотреном', () => {
    expect(volumeStatusWithUncertainty(7, lm)).toBe('optimal');
    expect(volumeStatusWithUncertainty(5, lm)).toBe('below_mev');
  });

  it('optimal тянется до MAV+2', () => {
    expect(volumeStatusWithUncertainty(16, lm)).toBe('optimal');
    expect(volumeStatusWithUncertainty(17, lm)).toBe('approaching_mrv');
  });

  it('approaching_mrv тянется до MRV+2', () => {
    expect(volumeStatusWithUncertainty(22, lm)).toBe('approaching_mrv');
    expect(volumeStatusWithUncertainty(23, lm)).toBe('exceeding_mrv');
  });

  it('MEV>0 не делает 0 сетов «optimal»; MEV=0 — optimal до MAV', () => {
    expect(volumeStatusWithUncertainty(0, lm)).toBe('below_mev');
    expect(volumeStatusWithUncertainty(0, { mev: 0, mav: 4, mrv: 8 })).toBe('optimal');
    expect(volumeStatusWithUncertainty(10, { mev: 0, mav: 4, mrv: 8 })).toBe('approaching_mrv');
    expect(volumeStatusWithUncertainty(11, { mev: 0, mav: 4, mrv: 8 })).toBe('exceeding_mrv');
  });
});
