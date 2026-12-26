/**
 * combat-g12-ui-guards.test.tsx — G12: печать ОДНОЙ сессии из плана.
 *
 * Source-guard: кнопка `cb-plan-print-sess` (44px) стоит в теле сессии сразу
 * после «▶ Выполнить», зовёт `printCombatSessionPlan` и уважает `blocked`.
 * Экспорт-грид и существующие `cb-plan-*` маркеры не тронуты, браузерных
 * `window.print`/`a.download` нет. DOM-guard: кнопка реально отрисована.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, cleanup } from '@testing-library/react';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { CombatPlanView } from '../CombatPlanView';

const ROOT = resolve(__dirname, '../../../../..');
const PLAN_VIEW = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatPlanView.tsx'), 'utf8');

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

describe('G12 source-guard: кнопка печати сессии', () => {
  it('стоит в теле сессии сразу после «▶ Выполнить» и зовёт printCombatSessionPlan', () => {
    expect(PLAN_VIEW).toContain('printCombatSessionPlan');
    expect(PLAN_VIEW).toContain('className="cb-plan-print-sess"');
    expect(PLAN_VIEW).toContain('data-cb="cb-plan-print-sess"');
    // P2-5: те же неделя/день, опционально QR-блок карточки дня.
    expect(PLAN_VIEW).toMatch(/printCombatSessionPlan\(shown, wk\.week, sess\.day(?:,\s*qr)?\)/);

    const start = PLAN_VIEW.indexOf('▶ Выполнить');
    const btn = PLAN_VIEW.indexOf('cb-plan-print-sess');
    const firstEx = PLAN_VIEW.indexOf('{sess.exercises.map((ex, exIdx) => (');
    expect(start).toBeGreaterThan(0);
    expect(btn).toBeGreaterThan(start);
    expect(firstEx).toBeGreaterThan(btn);

    // кнопка 44px и заблокирована вместе с остальным экспортом
    const btnSlice = PLAN_VIEW.slice(btn, firstEx);
    expect(btnSlice).toContain('minHeight: 44');
    expect(btnSlice).toContain('disabled={blocked}');
    // тост через существующий паттерн печати
    expect(btnSlice).toContain('doMsg');
  });

  it('экспорт-грид и маркеры cb-plan-* не переименованы; браузерных API нет', () => {
    for (const marker of [
      'cb-plan-export',
      'cb-plan-start-sess',
      'data-cb="cb-plan-start"',
      'cb-plan-warmup',
      'cb-plan-ex',
      'cb-plan-exgrid',
    ]) {
      expect(PLAN_VIEW, marker).toContain(marker);
    }
    expect(PLAN_VIEW).not.toContain('window.print');
    expect(PLAN_VIEW).not.toContain('a.download');
  });
});

describe('G12 DOM: отрисованный план', () => {
  const noop = () => undefined;
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    cleanup();
  });

  it('первая сессия показывает доступную кнопку печати и блок разминки', () => {
    const plan = mkPlan();
    const { container } = render(
      <CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />,
    );
    const btn = container.querySelector('.cb-plan-print-sess') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(false);
    expect(btn!.textContent).toContain('Печать сессии');
    expect(container.querySelector('[data-cb="cb-plan-warmup"]')).toBeTruthy();
  });
});
