/**
 * V7OrganMechanisms.test.tsx — guard: механизмы органа в V7RiskDisplay
 * (organSummary.*.mechanisms — массив Object.values, idx 0-based) не должны
 * сдвигаться на 1: первый механизм с P_net 0.2 → 20 усл. ед. и своё название.
 * V7 — эвристический индекс в усл. ед., значения не показываются в процентах.
 */
import { describe, expect, it, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { V7RiskDisplay } from '../V7RiskDisplay';
import { MECHANISM_NAMES } from '../../../../engines/risk-engine-v7-matrix';

afterEach(() => cleanup());

const RESULT = {
  matrix: { systems: {}, overallNet: 40, overallRaw: 45 },
  organSummary: {
    heart: {
      meanS: 0.5,
      acute: 0.1,
      chronic: 0.2,
      fibrosis: 0.1,
      mechanisms: [
        { P_net: 0.2, P_raw: 0.3, geneticMult: 1 },
        { P_net: 0.4, P_raw: 0.5, geneticMult: 1 },
      ],
    },
  },
  globalRiskRaw: 45,
  globalRiskNet: 40,
  globalPEvent: 0.1,
  dataQuality: 0.8,
  organs: {},
  mcResult: null,
  pkTimeSeries: {},
  weeklyOrganData: { heart: [0.4] },
  weeklyGlobalData: [{ raw: 0.4, net: 40 }],
  dailyOrganStates: { heart: [0.4, 0.45] },
} as any;

describe('V7RiskDisplay organ mechanisms', () => {
  it('первый и второй механизмы показываются с правильными именами и значениями в усл. ед.', () => {
    const { container, getByText } = render(<V7RiskDisplay result={RESULT} organWeek={0} onWeekChange={() => {}} />);
    fireEvent.click(getByText(/Сердце/));
    const organ = container.querySelector('[data-v7-organ="heart"]');
    expect(organ).toBeTruthy();
    const txt = organ?.textContent ?? '';
    expect(txt).toContain(MECHANISM_NAMES.cardio[1]);
    expect(txt).toContain(MECHANISM_NAMES.cardio[2]);
    expect(txt).toContain('сырой 30 · с поддержкой 20 усл. ед.');
    expect(txt).toContain('сырой 50 · с поддержкой 40 усл. ед.');
    expect(txt).not.toContain('%');
  });
});
