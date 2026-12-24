/**
 * ss-plan-first-ui-2026-12-25.test.tsx — source-guard «план превыше PRO-отчётов»:
 *  - в Конструкторе TaAuditCards живёт внутри свёрнутой карточки «Аналитика плана (PRO)» (без lazyBody,
 *    чтобы e2e-селекторы оставались attached), поэтому первым на шаге «План» виден сам план;
 *  - в PlanView есть быстрые действия «Тренировка» и «Старт» (если ТА) с aria-label и minHeight 44;
 *  - калькуляторы нагрузки смонтированы в PlanView и в шаге «Инструменты» (PRO);
 *  - bodyweight-упражнения показывают «свой вес», а не «0 кг».
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const CTOR = readFileSync(resolve(DIR, 'StrengthSportConstructor.tsx'), 'utf8');
const VIEW = readFileSync(resolve(DIR, 'StrengthSportPlanView.tsx'), 'utf8');
const TOOLS = readFileSync(resolve(DIR, 'StrengthSportToolsStep.tsx'), 'utf8');
const CALC = readFileSync(resolve(DIR, 'StrengthLoadCalculatorCard.tsx'), 'utf8');

describe('ss-plan-first-ui-2026-12-25', () => {
  it('аналитика плана — свёрнутая карточка без lazyBody, TaAuditCards остаётся attached', () => {
    const start = CTOR.indexOf("title={L('Аналитика плана (PRO)'");
    expect(start).toBeGreaterThan(0);
    const snippet = CTOR.slice(start, start + 900);
    expect(snippet).toContain('collapsible');
    expect(snippet).toContain('defaultOpen={false}');
    expect(snippet).toContain('<div data-ss="plan-analytics">');
    expect(snippet).toContain('<TaAuditCards plan={plan} />');
    expect(snippet).not.toContain('lazyBody');
    expect(CTOR.indexOf("title={L('Аналитика плана (PRO)'")).toBeLessThan(CTOR.indexOf('<StrengthSportPlanView'));
  });

  it('PlanView: быстрые «Тренировка»/«Старт» — кнопки с aria-label и minHeight ≥44', () => {
    for (const marker of ['plan-runner-open', 'plan-meet-open']) {
      const idx = VIEW.indexOf(`data-ss="${marker}"`);
      expect(idx, marker).toBeGreaterThan(0);
      const tag = VIEW.slice(VIEW.lastIndexOf('<button', idx), idx + 400);
      expect(tag).toContain('type="button"');
      expect(tag).toMatch(/aria-label=/);
      expect(tag).toMatch(/minHeight:\s*44/);
    }
    expect(VIEW).toContain('setRunnerOpen(true)');
    expect(VIEW).toContain('setMeetOpen(true)');
    expect(VIEW).toContain('<StrengthLoadCalculatorCard plan={plan} />');
  });

  it('Инструменты PRO содержат калькуляторы нагрузки; bodyweight показывает «свой вес»', () => {
    expect(TOOLS).toContain('<StrengthLoadCalculatorCard plan={plan} />');
    expect(VIEW).toContain("L('свой вес', 'bodyweight')");
    expect(VIEW).toContain('Number(ex.weight) > 0');
    expect(CALC).toContain('data-ss="load-calc-weight"');
    expect(CALC).toContain('data-ss="load-calc-reps"');
    expect(CALC).not.toMatch(/<select[\s>]/);
    expect(CALC).not.toMatch(/navigator\s*\.\s*clipboard/);
  });
});
