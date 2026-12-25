/**
 * ss-plan-weeks-first-2026-12-25.test.ts — source-guard план-первого экрана:
 * в StrengthSportPlanView блок недель (accordion `data-ss="week"`) идёт сразу после сводки/
 * калькулятора нагрузки, ДО методики/Gantt/визуала/встреч, а сравнение недель и экспорт — после.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const VIEW = readFileSync(resolve(__dirname, '..', 'StrengthSportPlanView.tsx'), 'utf8');

describe('ss-plan-weeks-first-2026-12-25', () => {
  it('недели идут после сводки/калькулятора и до методики, Gantt, визуала и карточек встречи', () => {
    const weeksAt = VIEW.indexOf('{/* Недели — collapsible Apple accordion */}');
    expect(weeksAt).toBeGreaterThan(0);
    expect(VIEW.indexOf('<StrengthLoadCalculatorCard plan={plan} />')).toBeGreaterThan(0);
    expect(VIEW.indexOf('<StrengthLoadCalculatorCard plan={plan} />')).toBeLessThan(weeksAt);
    for (const after of [
      "L('Методика тренинга тяжёлой атлетики'",
      '<StrengthGantt weeks={plan.weeksData}',
      '<StrengthPlanVisualsCard plan={plan} />',
      '<PlanWlMeetCard plan={plan}',
    ]) {
      const at = VIEW.indexOf(after);
      expect(at, after).toBeGreaterThan(weeksAt);
    }
    expect(VIEW.indexOf('{plan.weeksData.map((wk, wkIdx) => {')).toBeGreaterThan(weeksAt);
    expect(VIEW.indexOf('<PlanWeeksCompareCard')).toBeGreaterThan(weeksAt);
    expect(VIEW.indexOf('data-ss="exports"')).toBeGreaterThan(weeksAt);
  });
});
