import { describe, expect, it } from 'vitest';
import { getRiskColor } from '../utils/risk-colors';

describe('getRiskColor: единая шкала категорий риска (25/50/75)', () => {
  it('порог 25: 24 зелёный, 25 жёлтый', () => {
    expect(getRiskColor(0)).toBe('#22c55e');
    expect(getRiskColor(24.9)).toBe('#22c55e');
    expect(getRiskColor(25)).toBe('#eab308');
  });

  it('порог 50: 49 жёлтый, 50 оранжевый', () => {
    expect(getRiskColor(49.9)).toBe('#eab308');
    expect(getRiskColor(50)).toBe('#f97316');
  });

  it('порог 75: 74 оранжевый, 75 красный', () => {
    expect(getRiskColor(74.9)).toBe('#f97316');
    expect(getRiskColor(75)).toBe('#ef4444');
    expect(getRiskColor(100)).toBe('#ef4444');
  });
});
