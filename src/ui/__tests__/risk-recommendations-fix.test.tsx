/**
 * risk-recommendations-fix.test.tsx — P0: RISK_SYSTEM_MAP без liver/heart/kidney → рекомендации 0
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { RISK_SYSTEM_MAP, RECOMMENDATIONS_DB } from '../../data/support-category-data';
import {
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_INDIVIDUAL,
  MEDICAL_NO_DATA,
  MEDICAL_SOURCE_NONE,
} from '../../data/medical-protocol-meta';
import { RiskOverview } from '../screens/RiskScreen_parts/RiskOverview';

function mapRiskSystem(s: string): string {
  return (RISK_SYSTEM_MAP as any)[s] || s;
}

describe('Risk recommendations P0 fix', () => {
  it('liver → hepatic, kidney → renal, heart → cardio', () => {
    expect(mapRiskSystem('liver')).toBe('hepatic');
    expect(mapRiskSystem('kidney')).toBe('renal');
    expect(mapRiskSystem('heart')).toBe('cardio');
  });

  it('hepatic риск HIGH должен находить рекомендацию LIVER_*', () => {
    const sys = 'hepatic';
    const level = 'HIGH';
    const ms = mapRiskSystem(sys.toLowerCase());
    const match = RECOMMENDATIONS_DB.find(
      (r) =>
        r.type === 'RISK' && mapRiskSystem((r.riskId || '').split('_')[0].toLowerCase()) === ms && r.level === level,
    );
    expect(match).toBeDefined();
    expect(match!.riskId).toContain('LIVER');
  });

  it('до фикса liver не маппился → 0 рекомендаций', () => {
    const oldMap: Record<string, string> = {
      metabolic: 'metabolic',
      structural: 'hepatic',
    };
    const oldMapFn = (s: string) => (oldMap as any)[s] || s;
    expect(oldMapFn('liver')).toBe('liver');
    const sys = 'hepatic';
    const ms = oldMapFn(sys);
    const match = RECOMMENDATIONS_DB.find(
      (r) => r.type === 'RISK' && oldMapFn((r.riskId || '').split('_')[0].toLowerCase()) === ms && r.level === 'HIGH',
    );
    expect(match).toBeUndefined();
  });
});

describe('RiskOverview: медицинский блок под рекомендациями', () => {
  const riskResult: any = {
    overallRaw: 80,
    overallNet: 80,
    systemBreakdown: {
      cardio: { raw: 80, net: 80 },
      hepatic: { raw: 80, net: 80 },
    },
    coverageMap: {},
  };

  it('data-rec-medical: Rx-запись и дефолты для не-Rx записи; полный набор полей', () => {
    const { container } = render(
      <RiskOverview riskResult={riskResult} globalNoLabs={false} noLabsSystems={[]} labRiskContributions={null} />,
    );
    const blocks = Array.from(container.querySelectorAll('[data-rec-medical]'));
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const block of blocks) {
      const text = block.textContent || '';
      for (const label of [
        'Показание:',
        'Статус:',
        'Противопоказания:',
        'Мониторинг:',
        'Доказательность:',
        'Источник:',
        'Дисклеймер:',
      ]) {
        expect(text).toContain(label);
      }
      expect(text).toContain(MEDICAL_DISCLAIMER_RU);
    }
    // hepatic HIGH → REC_LIVER_FATTY_HIGH с УДХК, Rx-статус из данных
    const rxBlock = blocks.find((b) => b.getAttribute('data-rec-medical') === 'rx');
    expect(rxBlock).toBeTruthy();
    expect(rxBlock!.textContent).toContain('Rx — только по назначению врача');
    expect(container.textContent).toContain('Срочно снижать углеводы');
    expect(container.textContent).toContain('УДХК');
    // cardio HIGH → REC_HEART_HYPERTENSION_HIGH (без мед-полей): дефолты UI
    const refBlock = blocks.find((b) => b.getAttribute('data-rec-medical') === 'reference');
    expect(refBlock).toBeTruthy();
    expect(refBlock!.textContent).toContain('Справочно, не назначение');
    expect(refBlock!.textContent).toContain(`Противопоказания: ${MEDICAL_INDIVIDUAL}`);
    expect(refBlock!.textContent).toContain(`Доказательность: ${MEDICAL_NO_DATA}`);
    expect(refBlock!.textContent).toContain(`Источник: ${MEDICAL_SOURCE_NONE}`);
  });
});
