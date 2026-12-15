/**
 * combat-pro6-impact-gate-ui.test.tsx — PRO-6 impact-gate на поверхностях.
 *
 * Source-guard: лист замены в CombatPlanView фильтрует id тем же admit-гейтом,
 * swapEx в конструкторе гейтит до мутации, сводка пересчитывается после правок,
 * а карточка разведки выводит impactLoad под хуком data-cb="impact-load".
 * DOM: CbCampIntelCard на плане с impactLoad содержит «Ударных сетов»,
 * без impactLoad строки нет.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { CbCampIntelCard } from '../cb-camp-intel';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

const PLAN_VIEW = read('src/ui/screens/combat/CombatPlanView.tsx');
const CONSTRUCTOR = read('src/ui/screens/combat/CombatConstructor.tsx');
const INTEL = read('src/ui/screens/combat/cb-camp-intel.tsx');

const mkPlan = (over: any = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      bodyweight: 80,
      fightStyle: 'striker',
      ...over,
    } as any),
  );

beforeEach(() => localStorage.clear());

describe('PRO-6 impact-gate: source-guard', () => {
  it('CombatPlanView: импорт admitCombatExercise и фильтрация options', () => {
    expect(PLAN_VIEW).toContain('admitCombatExercise');
    expect(PLAN_VIEW).toMatch(/admitCombatExercise\(id, admitCtx\)/);
    // контекст строится из снимка показанного плана, а не из ничего
    expect(PLAN_VIEW).toContain('shown.inputSnapshot');
    expect(PLAN_VIEW).toContain('lowImpactMode: snap.lowImpactMode');
  });

  it('CombatConstructor: гейт в swapEx до мутации и recomputeImpactLoad после правок', () => {
    expect(CONSTRUCTOR).toContain('admitCombatExercise(newId');
    expect(CONSTRUCTOR).toContain('lowImpactMode: snap.lowImpactMode');
    expect(CONSTRUCTOR).toContain('Упражнение недоступно при текущих ограничениях');
    // три правки (updateEx/moveEx/swapEx) пересчитывают сводку перед валидацией/сохранением
    const calls =
      CONSTRUCTOR.match(
        /recomputeImpactLoad\(copy\);[\s\S]{0,220}?saveCombatPlan\(copy(?:, \{ archive: false \})?\);/g,
      ) || [];
    expect(calls.length).toBeGreaterThanOrEqual(3);
  });

  it('cb-camp-intel: строка impactLoad под data-cb-хуком', () => {
    expect(INTEL).toContain("dataCb: 'impact-load'");
    expect(INTEL).toContain('data-cb={r.dataCb}');
    expect(INTEL).toContain('Ударных сетов');
    expect(INTEL).toContain('без порога (нет валидированной метрики)');
  });
});

describe('PRO-6 impact-gate: карточка разведки', () => {
  it('план с impactLoad: строка «Ударных сетов» и хук data-cb="impact-load"', () => {
    const plan = mkPlan();
    expect(plan.impactLoad).toBeTruthy();
    const html = renderToStaticMarkup(<CbCampIntelCard plan={plan} />);
    expect(html).toContain('data-cb="impact-load"');
    expect(html).toContain('Ударных сетов');
    expect(html).toContain('без порога');
  });

  it('без impactLoad: строки нет (не выводим пустую метрику)', () => {
    const plan = { ...mkPlan(), impactLoad: null } as CombatPlan;
    const html = renderToStaticMarkup(<CbCampIntelCard plan={plan} />);
    expect(html).not.toContain('data-cb="impact-load"');
    expect(html).not.toContain('Ударных сетов');
  });
});
