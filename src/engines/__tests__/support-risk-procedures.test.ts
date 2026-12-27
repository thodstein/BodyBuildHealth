/**
 * support-risk-procedures.test.ts — процедуры (эритроцитаферез/флеботомия)
 * считаются поддержкой в `calculateSupportTZ`, но их id терялись при записи
 * `he_support_risk` из SupportScreen (писал только Calc.mapper). В итоге
 * вкладка «Риски» (RiskSpecMethod) и TZ-карточка анализов (LabsScreen) после
 * расчёта через SupportScreen считали без процедурного снижения HCT.
 * Контракт: движок отдаёт `procedures`, SupportScreen пишет их в `he_support_risk`,
 * `readSupportIds()` подхватывает subs + procedures.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { calculateSupportTZ } from '../support-plan/engine';
import { readSupportIds } from '../risk-course-drug';
import { DEFAULT_STATE } from '../../ui/screens/Calculator/Calc.types';
import type { CalculatorState } from '../support-plan/types';

function stateWithAas(hct: string): CalculatorState {
  return {
    ...DEFAULT_STATE,
    pharma: {
      ...DEFAULT_STATE.pharma,
      phase: 'course' as const,
      aas: [
        { id: 'test_enan', doseMgWeek: 250, weeks: 12 },
        { id: 'tren_enan', doseMgWeek: 250, weeks: 12 },
      ],
    },
    labs: {
      ...DEFAULT_STATE.labs,
      fullPanel: { date: '2026-01-01', panelHematology: { HCT: hct } } as any,
    },
  } as CalculatorState;
}

describe('support-risk: процедуры доходят до he_support_risk', () => {
  it('HCT 55 → процедуры эритроцитафереза/флеботомии в результате движка', () => {
    const res = calculateSupportTZ(stateWithAas('55'));
    expect(res.procedures && res.procedures.length).toBeGreaterThan(0);
    expect(res.procedures).toContain('erythrocytapheresis');
    // Процедуры — не вещества поддержки: в selectedSubstances их быть не должно.
    expect(res.selectedSubstances).not.toContain('erythrocytapheresis');
    expect(res.selectedSubstances).not.toContain('phlebotomy');
  });

  it('HCT 45 → процедур нет (не выдумываем вмешательство без показания)', () => {
    const res = calculateSupportTZ(stateWithAas('45'));
    expect(res.procedures || []).toEqual([]);
  });

  it('SupportScreen пишет procedures в he_support_risk (паритет с Calc.mapper)', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/SupportScreen.tsx'), 'utf8');
    const idx = src.search(/['"]he_support_risk['"]/);
    expect(idx).toBeGreaterThan(0);
    const block = src.slice(idx, idx + 1400);
    expect(block).toContain('procedures: tzResult.procedures || []');
    // И тот же ридер поддержки, что у RiskSpecMethod/LabsScreen.
    const merged = readSupportIds(JSON.stringify({ subs: ['tudca'], procedures: ['phlebotomy'] }));
    expect(merged).toEqual(['tudca', 'phlebotomy']);
  });
});
