/**
 * RiskMatrix.test.tsx — guard: вложенный mechanismDetail toCompatibleResult
 * ({ cardio: { 1: cell } }) и плоские ключи (sys_m1) читаются, без NaN,
 * легенда/цвета на шкале 25/50/75.
 */
import { describe, expect, it, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { RiskMatrix } from '../RiskMatrix';
import type { RiskResult } from '../../../../core/types';

afterEach(() => cleanup());

const base = (mechanismDetail: any): RiskResult => ({
  overallRaw: 30,
  overallNet: 20,
  systemBreakdown: {},
  mechanismDetail,
});

describe('RiskMatrix mechanismDetail shapes', () => {
  it('вложенный toCompatibleResult { cardio: { 1: cell } } рендерится без NaN', () => {
    const { container } = render(
      <RiskMatrix
        riskResult={base({
          cardio: { 1: { raw: 30, net: 20, coverage: 0, contributors: [], mitigations: [] } },
        })}
      />,
    );
    const txt = container.textContent ?? '';
    expect(txt).toContain('20%');
    expect(txt).not.toContain('NaN');
    expect(txt).toContain('25');
    expect(txt).toContain('75');
  });

  it('плоский ключ neuro_toxicity_m1 (system с подчёркиванием) рендерится', () => {
    const { container } = render(
      <RiskMatrix
        riskResult={base({
          neuro_toxicity_m1: { raw: 55, net: 55, coverage: 0, contributors: [], mitigations: [] },
        })}
      />,
    );
    const txt = container.textContent ?? '';
    expect(txt).toContain('55%');
    expect(txt).not.toContain('NaN');
  });
});
