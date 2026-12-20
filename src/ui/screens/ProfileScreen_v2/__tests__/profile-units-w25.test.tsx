/**
 * profile-units-w25.test.tsx — единицы профиля metric/imperial:
 * канон хранения кг/см, пересчёт только на отображении/вводе; «Основное»,
 * «Цели» и hero показывают вес/рост в выбранных единицах.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import {
  KG_PER_LB,
  cmToIn,
  formatHeight,
  formatSetReps,
  formatTonnage,
  formatWeight,
  formatWeightDelta,
  heightInputUnitLabel,
  inToCm,
  kgToLb,
  lbToKg,
  lengthFromDisplay,
  lengthToDisplay,
  normalizeProfileUnits,
  weightFromDisplay,
  weightNumber,
  weightToDisplay,
  weightUnitLabel,
} from '../../../../core/profile-units';
import { UserPersonalSection } from '../sections/UserPersonalSection';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { _resetSectionStateSnapshotThrottleForTests } from '../hooks/useSectionState';

const baseProfile = (preferredUnits: 'metric' | 'imperial') => ({
  name: 'Тест',
  id: 't1',
  role: 'user',
  settings: {
    personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
    training: {},
    pharma: {},
    health: {},
    nutrition: {},
    lifestyle: {},
    system: { preferredUnits },
    goals: { targetWeight: 90 },
    labs: { summary: [] },
    symptoms: { recent: [] },
  },
});

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  _resetSectionStateSnapshotThrottleForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('profile-units: конвертация metric/imperial', () => {
  it('normalize: только imperial включает имперские, прочее → metric', () => {
    expect(normalizeProfileUnits('imperial')).toBe('imperial');
    expect(normalizeProfileUnits('metric')).toBe('metric');
    expect(normalizeProfileUnits('')).toBe('metric');
    expect(normalizeProfileUnits(undefined)).toBe('metric');
    expect(normalizeProfileUnits('stone')).toBe('metric');
  });

  it('вес: кг ↔ lb (точный коэффициент), туда-обратно без дрейфа', () => {
    expect(kgToLb(1)).toBeCloseTo(1 / KG_PER_LB, 6);
    expect(lbToKg(kgToLb(80))).toBeCloseTo(80, 6);
    expect(weightToDisplay(80, 'metric')).toBe(80);
    expect(weightToDisplay(80, 'imperial')).toBe(176.4);
    expect(weightFromDisplay(176.4, 'imperial')).toBe(80);
    expect(weightFromDisplay(80, 'metric')).toBe(80);
    expect(weightUnitLabel('metric')).toBe('кг');
    expect(weightUnitLabel('imperial')).toBe('lb');
    expect(formatWeight(80, 'metric')).toBe('80 кг');
    expect(formatWeight(80, 'imperial')).toBe('176.4 lb');
    expect(formatWeightDelta(1.5, 'metric')).toBe('+1.5 кг');
    expect(formatWeightDelta(1.5, 'imperial')).toBe('+3.3 lb');
  });

  it('составные хелперы дневника/виджетов: число, подход, тоннаж, единица ввода', () => {
    expect(weightNumber(80, 'metric')).toBe('80');
    expect(weightNumber(80, 'imperial')).toBe('176.4');
    expect(weightNumber(NaN, 'metric')).toBe('—');
    expect(formatSetReps(80, 8, 'metric')).toBe('80×8');
    expect(formatSetReps(80, 8, 'imperial')).toBe('176.4×8');
    expect(formatSetReps(0, 10, 'metric')).toBe('×10');
    expect(formatSetReps(0, 0, 'metric')).toBe('—');
    expect(formatSetReps(60, 0, 'imperial')).toBe('132.3 lb');
    expect(formatTonnage(850, 'metric')).toBe('850 кг');
    expect(formatTonnage(12400, 'metric')).toBe('12.4 т');
    expect(formatTonnage(12400, 'imperial')).toMatch(/27\s337 lb/);
    expect(formatTonnage(0, 'metric')).toBe('0 кг');
    expect(formatTonnage(-5, 'imperial')).toBe('0 lb');
  });

  it('рост/длины: см ↔ дюймы и формат ft/in', () => {
    expect(cmToIn(2.54)).toBeCloseTo(1, 6);
    expect(inToCm(1)).toBeCloseTo(2.54, 6);
    expect(lengthToDisplay(180, 'metric')).toBe(180);
    expect(lengthToDisplay(180, 'imperial')).toBe(70.9);
    expect(lengthFromDisplay(70.9, 'imperial')).toBe(180.1);
    expect(heightInputUnitLabel('metric')).toBe('см');
    expect(heightInputUnitLabel('imperial')).toBe('дюйм');
    expect(formatHeight(180, 'metric')).toBe('180 см');
    expect(formatHeight(180, 'imperial')).toBe('5 ft 10.9 in');
    // Округление 12.0 in переносится в футы (182.8 см ≈ 71.97 in).
    expect(formatHeight(182.8, 'imperial')).toBe('6 ft 0 in');
    expect(formatHeight(0, 'imperial')).toBe('—');
  });

  it('«Основное» в imperial: рост/вес/антропометрия/тощая масса показываются в lb и дюймах', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify(baseProfile('imperial')));
    const { container } = render(<UserPersonalSection />);
    const text = container.textContent || '';
    expect(text).toContain('176.4');
    expect(text).toContain('lb');
    expect(text).toContain('70.9');
    expect(text).toContain('дюйм');
    // Тощая масса 80*(1-0.15)=68 кг → 149.9 lb.
    expect(text).toContain('149.9 lb');
    expect(text).not.toContain('68 кг');
  });

  it('«Основное» в metric сохраняет кг/см (регресс)', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify(baseProfile('metric')));
    const { container } = render(<UserPersonalSection />);
    const text = container.textContent || '';
    expect(text).toContain('80');
    expect(text).toContain('кг');
    expect(text).toContain('180');
    expect(text).toContain('см');
    expect(text).toContain('68 кг');
  });
});
