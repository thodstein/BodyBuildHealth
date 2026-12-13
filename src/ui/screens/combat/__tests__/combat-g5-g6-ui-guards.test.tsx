/**
 * combat-g5-g6-ui-guards.test.tsx — G5/G6: поверхности плана.
 *
 * Source-guard: разминка и раздельные «техника/статус» обязаны быть в
 * CombatPlanView (иначе движковые данные не видны), а существующие
 * `cb-plan-*` маркеры (APK-дизайн/тесты) — не переименованы.
 * DOM-guard: реально отрисованный план показывает разминку и подсказку.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, cleanup } from '@testing-library/react';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { cbTechniqueFor } from '../../../../engines/combat/combat-builder.engine';
import { CombatPlanView } from '../CombatPlanView';

const ROOT = resolve(__dirname, '../../../../..');
const PLAN_VIEW = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatPlanView.tsx'), 'utf8');
const CONSTRUCTOR = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');

const mkPlan = () =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      bodyweight: 80,
      startDate: '2026-01-05',
    } as any),
  );

describe('G5/G6 source-guard: CombatPlanView', () => {
  it('использует канон техники/статуса и формат разминки', () => {
    expect(PLAN_VIEW).toContain('combatCue');
    expect(PLAN_VIEW).toContain('combatStatus');
    expect(PLAN_VIEW).toContain('formatCombatWarmup');
    // импорт из движков, а не локальная копия словаря
    expect(PLAN_VIEW).toMatch(/from '\.\.\/\.\.\/\.\.\/engines\/combat\/combat-builder\.engine'/);
    expect(PLAN_VIEW).toMatch(/from '\.\.\/\.\.\/\.\.\/engines\/combat\/combat-warmup\.engine'/);
  });

  it('разминка — текст без контролов, после «▶ Выполнить»', () => {
    expect(PLAN_VIEW).toContain('data-cb="cb-plan-warmup"');
    const start = PLAN_VIEW.indexOf('▶ Выполнить');
    const warm = PLAN_VIEW.indexOf('cb-plan-warmup');
    const firstEx = PLAN_VIEW.indexOf('{sess.exercises.map((ex, exIdx) => (');
    expect(start).toBeGreaterThan(0);
    expect(warm).toBeGreaterThan(start);
    expect(firstEx).toBeGreaterThan(warm);
    // блока разминки касаются только текст/стили — никаких input/кнопок
    const warmSlice = PLAN_VIEW.slice(warm, firstEx);
    expect(warmSlice).not.toContain('<input');
    expect(warmSlice).not.toContain('<button');
  });

  it('техника и статус — разные строки, бейджи по-прежнему читают comment', () => {
    expect(PLAN_VIEW).toContain('🧭 {combatCue(ex)}');
    expect(PLAN_VIEW).toContain('⚑ {combatStatus(ex)}');
    expect(PLAN_VIEW).toContain("ex.comment?.includes('Тапер')");
    expect(PLAN_VIEW).toContain("ex.comment?.includes('Весогонка')");
  });

  it('копирование недели несёт разминку, технику и статус', () => {
    expect(PLAN_VIEW).toContain('formatCombatWarmup(s.warmup)');
    expect(PLAN_VIEW).toContain('warm.text');
    expect(PLAN_VIEW).toContain('combatCue(e)');
    expect(PLAN_VIEW).toContain('combatStatus(e)');
  });

  it('существующие cb-plan-* маркеры не переименованы', () => {
    for (const marker of [
      'cb-plan-actions',
      'cb-plan-undo',
      'cb-plan-msg',
      'cb-plan-summary',
      'cb-plan-stats',
      'cb-plan-errors',
      'cb-plan-week',
      'cb-plan-weekhead',
      'cb-plan-weeknum',
      'cb-plan-weektitle',
      'cb-plan-weekchev',
      'cb-plan-weekchips',
      'cb-plan-weekbody',
      'cb-plan-copyweek',
      'cb-plan-sess',
      'cb-plan-sesshead-btn',
      'cb-plan-start-sess',
      'data-cb="cb-plan-start"',
      'cb-plan-ex',
      'cb-plan-exgrid',
      'cb-plan-move',
      'cb-plan-export',
    ]) {
      expect(PLAN_VIEW, marker).toContain(marker);
    }
  });
});

describe('G5/G6 source-guard: CombatConstructor замена', () => {
  it('после смены id техника берётся из канона движка, след замены — в статусе', () => {
    expect(CONSTRUCTOR).toContain('cbTechniqueFor');
    expect(CONSTRUCTOR).toMatch(/ex\.technique = cbTechniqueFor\(newId\)/);
    expect(CONSTRUCTOR).toContain('↻ Замена');
  });
});

describe('G5/G6 DOM: отрисованный план', () => {
  const noop = () => undefined;
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    cleanup();
  });

  it('первая сессия показывает блок разминки и строку техники', () => {
    const plan = mkPlan();
    const { container } = render(
      <CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />,
    );
    const warm = container.querySelector('[data-cb="cb-plan-warmup"]');
    expect(warm).toBeTruthy();
    expect(warm!.textContent).toContain('Разминка');
    expect(warm!.textContent).toContain('мобилити');
    // техника рисуется отдельной строкой, а не как comment
    const cue = container.querySelector('.cb-plan-cue');
    expect(cue).toBeTruthy();
    expect(cue!.textContent).toContain(cbTechniqueFor('bench_bar'));
    // существующие маркеры на месте
    expect(container.querySelector('.cb-plan-sess')).toBeTruthy();
    expect(container.querySelector('[data-cb="cb-plan-start"]')).toBeTruthy();
    expect(container.querySelector('.cb-plan-ex')).toBeTruthy();
  });
});
