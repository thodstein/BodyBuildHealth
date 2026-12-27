/**
 * TzSnapshotRefresh.test.tsx — guard на баг: снапшот калькулятора читался
 * через useMemo([]) один раз при монтировании. Калькулятор, сохранивший
 * свежий снапшот ПОЗЖЕ, игнорировался (а снапшот приоритетнее живых данных).
 * После фикса — state + storage/focus слушатели, подпись курса — той же
 * формулой, что пишет Calc.mapper (doseMgWeek = доза × частота).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

const stableProfile = { settings: {} };
const stableLabs: any[] = [];
let mockCourse: any[] = [];

vi.mock('../../../../core/data-link', () => ({
  useDataLink: () => ({
    profile: stableProfile,
    labs: stableLabs,
    course: mockCourse,
  }),
  notifyDataChange: () => {},
}));

import { RiskSpecMethod } from '../RiskSpecMethod';
import { courseToTzDrugs, tzDrugListSignature } from '../../../../engines/risk-course-drug';

const SNAP_INPUT = {
  drugClass: 'aas',
  drugName: 'test_enan',
  dose: 500,
  duration: 12,
  form: 'inject',
  combinations: 1,
  labCoverage: 0.5,
  labValues: {},
  supportSubstances: [],
  drugs: [{ drugClass: 'aas', drugName: 'test_enan', dose: 500, form: 'inject' }],
};

beforeEach(() => {
  mockCourse = [{ substanceId: 'test_enan', doseValue: 500, startWeek: 0, endWeek: 12 }];
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('RiskSpecMethod snapshot refresh', () => {
  it('1. без снапшота — предупреждение о невыбранной поддержке', () => {
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).toContain('Поддержка не выбрана');
  });

  it('2. снапшот, сохранённый после монтирования, подхватывается по focus', () => {
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).toContain('Поддержка не выбрана');
    localStorage.setItem('he_calc_tz_input', JSON.stringify({ input: SNAP_INPUT, ts: Date.now() }));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.textContent).toContain('Цифры идентичны калькулятору');
  });

  it('3. пустой курс — подписанный снапшот старого состава отвергается', () => {
    mockCourse = [];
    const sig = tzDrugListSignature([{ drugName: 'test_enan', dose: 500 }]);
    localStorage.setItem('he_calc_tz_input', JSON.stringify({ input: SNAP_INPUT, ts: Date.now(), sig }));
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).not.toContain('Цифры идентичны калькулятору');
  });

  it('4. подпись — каноническая TZ-доза courseToTzDrugs (250 мг 2x/wk → 500), сырая не принимается', () => {
    mockCourse = [{ substanceId: 'test_enan', doseValue: 250, frequency: '2x/wk', startWeek: 1, endWeek: 12 }];
    // Канон AAS: 250 мг × 2/нед = 500 мг/нед — подпись по фактическому списку модели.
    expect(courseToTzDrugs(mockCourse as any)[0].dose).toBe(500);
    const goodSig = tzDrugListSignature(courseToTzDrugs(mockCourse as any));
    localStorage.setItem('he_calc_tz_input', JSON.stringify({ input: SNAP_INPUT, ts: Date.now(), sig: goodSig }));
    const first = render(<RiskSpecMethod />);
    expect(first.container.textContent).toContain('Цифры идентичны калькулятору');
    cleanup();

    // Старая (сырая) подпись по doseValue=250 больше не принимается.
    const rawSig = tzDrugListSignature([{ drugName: 'test_enan', dose: 250 }]);
    localStorage.setItem('he_calc_tz_input', JSON.stringify({ input: SNAP_INPUT, ts: Date.now(), sig: rawSig }));
    const second = render(<RiskSpecMethod />);
    expect(second.container.textContent).not.toContain('Цифры идентичны калькулятору');
  });

  it('5. GLP-1 в курсе: подпись калькулятора без GLP-1 отвергается (живая ветка)', () => {
    mockCourse = [
      { substanceId: 'test_enan', doseValue: 500, doseUnit: 'mg/wk', frequency: '1x/wk', startWeek: 1, endWeek: 12 },
      { substanceId: 'semaglutide', doseValue: 1, doseUnit: 'mg/wk', frequency: '1x/wk', startWeek: 1, endWeek: 12 },
    ];
    // Калькулятор моделирует только AAS-строки (GLP-1 в deriveCourseLinkPatch не попадает),
    // а живой расчёт «Рисков» — оба препарата: подписи не совпадают → снапшот отвергнут.
    const calcSig = tzDrugListSignature([{ drugName: 'test_enan', dose: 500 }]);
    localStorage.setItem('he_calc_tz_input', JSON.stringify({ input: SNAP_INPUT, ts: Date.now(), sig: calcSig }));
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).not.toContain('Цифры идентичны калькулятору');
  });

  it('6. только GLP-1: подписанный снапшот чужого состава отвергается', () => {
    mockCourse = [{ substanceId: 'semaglutide', doseValue: 1, doseUnit: 'mg/wk', frequency: '1x/wk', startWeek: 1, endWeek: 12 }];
    const staleSig = tzDrugListSignature([{ drugName: 'test_enan', dose: 500 }]);
    localStorage.setItem('he_calc_tz_input', JSON.stringify({ input: SNAP_INPUT, ts: Date.now(), sig: staleSig }));
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).not.toContain('Цифры идентичны калькулятору');
  });
});
