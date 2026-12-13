import { describe, it, expect } from 'vitest';
import { formatDose, statusOf, unitLabel, unitOfWindow, unitStep, type DoseStatusInput } from '../dose-units';

const noWindow: DoseStatusInput = {
  dose: 0,
  min: 0,
  max: 0,
  ul: null,
  ulKind: '',
  hasData: false,
  unit: 'mg',
};

describe('dose-units', () => {
  it('unitOfWindow maps DB unit strings', () => {
    expect(unitOfWindow({ hasData: true, unit: 'МЕ' })).toBe('IU');
    expect(unitOfWindow({ hasData: true, unit: 'мкг' })).toBe('mcg');
    expect(unitOfWindow({ hasData: true, unit: 'млрд КОЕ' })).toBe('billion_cfu');
    expect(unitOfWindow({ hasData: true, unit: 'мг' })).toBe('mg');
    expect(unitOfWindow({ hasData: false, unit: 'мкг' })).toBe('mg');
  });

  it('unitLabel and unitStep are stable', () => {
    expect(unitLabel('mg')).toBe('мг');
    expect(unitLabel('mcg')).toBe('мкг');
    expect(unitLabel('IU')).toBe('МЕ');
    expect(unitLabel('billion_cfu')).toBe('млрд КОЕ');
    expect(unitStep('mg')).toBe(10);
    expect(unitStep('mcg')).toBe(1);
    expect(unitStep('IU')).toBe(100);
    expect(unitStep('billion_cfu')).toBe(1);
  });

  it('D3: window 400–4000 IU — 5000 is above, 4000 is in range', () => {
    const d3: DoseStatusInput = { dose: 0, min: 400, max: 4000, ul: null, ulKind: '', hasData: true, unit: 'IU' };
    expect(statusOf({ ...d3, dose: 5000 }).kind).toBe('above');
    expect(statusOf({ ...d3, dose: 4000 }).kind).toBe('in_range');
    expect(statusOf({ ...d3, dose: 4000, ul: 4000, ulKind: 'UL' }).kind).toBe('in_range');
    expect(statusOf({ ...d3, dose: 5000, ul: 4000, ulKind: 'UL' }).kind).toBe('over_limit');
  });

  it('mg above UL and below minimum', () => {
    const mg: DoseStatusInput = { dose: 400, min: 100, max: 600, ul: 350, ulKind: 'UL', hasData: true, unit: 'mg' };
    expect(statusOf(mg).kind).toBe('over_limit');
    expect(statusOf({ ...mg, dose: 200, min: 300, ul: null }).kind).toBe('below');
    expect(statusOf({ ...mg, dose: 200, min: 300, ul: null }).text).toContain('мг');
  });

  it('no window means no evaluation', () => {
    expect(statusOf(noWindow).kind).toBe('no_window');
    expect(statusOf({ ...noWindow, dose: 5000 }).kind).toBe('no_window');
  });

  it('limit kinds render their own wording', () => {
    const base: DoseStatusInput = {
      dose: 5000,
      min: 400,
      max: 4000,
      ul: 4000,
      ulKind: 'UL',
      hasData: true,
      unit: 'IU',
    };
    expect(statusOf({ ...base, ulKind: 'SafeLevel' }).kind).toBe('above_safe_level');
    expect(statusOf({ ...base, ulKind: 'ClinicalGuidance' }).kind).toBe('above_clinical');
    expect(statusOf({ ...base, ulKind: 'NotEstablished' }).kind).toBe('no_limit');
    expect(statusOf(base).text).toContain('МЕ');
    expect(statusOf({ ...base, ulKind: 'SafeLevel' }).text).toContain('безопасный уровень');
  });

  it('formatDose prints the unit label, never a hardcoded mg', () => {
    const text = formatDose(5000, 'IU');
    expect(text).toContain('МЕ');
    expect(text).not.toContain('мг');
    expect(formatDose(500, 'mg')).toBe('500 мг');
  });
});
