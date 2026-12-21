/**
 * combat-plan-explanations-ui.test.tsx — UI-слой «Почему так» в плане единоборств.
 *
 * Проверяем: сворачиваемая карточка пояснений в сводке (группы, активные
 * пункты, ПЕД-дисклеймер, «Нет данных»), аккордеон в карточке упражнения
 * (Зачем/Дозировка/Почему так/Прогрессия/Альтернативы), отсутствие
 * undefined/[object Object] в этих блоках и source-guard по нативным контролам.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { COMBAT_PED_DISCLAIMER } from '../../../../engines/combat/combat-explanations';
import { CombatPlanView } from '../CombatPlanView';

const ROOT = resolve(__dirname, '../../../../..');
const WHY_SRC = readFileSync(resolve(ROOT, 'src/ui/screens/combat/cb-why-panel.tsx'), 'utf8');

const mkPlan = (over: Record<string, unknown> = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      ...over,
    } as any),
  );

const noop = () => undefined;

const renderWithPlan = (plan: any) =>
  render(<CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />);

const renderPlanView = (over: Record<string, unknown> = {}) => renderWithPlan(mkPlan(over));

describe('«Почему так»: сводка плана', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('collapsed по умолчанию → expanded показывает группы, пункты, ПЕД-дисклеймер и «Нет данных»', () => {
    const { container } = renderPlanView();
    const toggle = container.querySelector('[data-cb="why-toggle"]') as HTMLButtonElement | null;
    expect(toggle).toBeTruthy();
    expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    expect(toggle!.textContent).toContain('Почему так');

    const panel = container.querySelector('.cb-why-panel');
    expect(panel).toBeTruthy();

    fireEvent.click(toggle!);
    expect(toggle!.getAttribute('aria-expanded')).toBe('true');

    const bodyId = toggle!.getAttribute('aria-controls');
    expect(bodyId).toBeTruthy();
    expect(document.getElementById(bodyId!)).toBeTruthy();

    expect(panel!.textContent).toContain('Основа плана');
    expect(panel!.textContent).toContain('Дисциплина');
    expect(panel!.textContent).toContain('ПЕД / фарма-контекст');
    expect(panel!.textContent).toContain(COMBAT_PED_DISCLAIMER);

    const gap = panel!.querySelector('.cb-why-gap');
    expect(gap).toBeTruthy();
    expect(gap!.textContent).toContain('Нет данных');

    // Неприменённые/граничные пункты тоже видны (не скрыты фильтром active).
    expect(panel!.textContent).toContain('не применено');
    expect(panel!.textContent).toContain('ПЕД-контекст');
    expect(panel!.querySelector('[data-why-id="pedNone"]')).toBeTruthy();
    expect(panel!.querySelector('[data-why-id="pedNone"]')!.getAttribute('data-why-active')).toBe('false');

    expect(panel!.textContent).not.toMatch(/undefined|\[object Object\]/);
  }, 30000);

  it('legacy-план без снимка и «На курсе» без веществ показывают честные неприменённые пункты', () => {
    const renderOf = (plan: any) =>
      render(
        <CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />,
      );

    const legacy = { ...mkPlan(), inputSnapshot: undefined };
    const a = renderOf(legacy);
    const t1 = a.container.querySelector('[data-cb="why-toggle"]') as HTMLButtonElement;
    fireEvent.click(t1);
    const panel1 = a.container.querySelector('.cb-why-panel')!;
    expect(panel1.textContent).toContain('Снимок параметров');
    expect(panel1.textContent).toContain('не сохранён');
    expect(panel1.textContent).toContain('не применено');
    a.unmount();
    cleanup();

    cleanup();
    const enhanced = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'enhanced',
        weeks: 6,
        daysPerWeek: 3,
      } as any),
    );
    const b = renderOf(enhanced);
    fireEvent.click(b.container.querySelector('[data-cb="why-toggle"]')!);
    const panel2 = b.container.querySelector('.cb-why-panel')!;
    expect(panel2.textContent).toContain('вещества не указаны');
    expect(panel2.querySelector('[data-why-id="enhancedNoList"]')!.getAttribute('data-why-active')).toBe('false');
    b.unmount();
    cleanup();
  }, 30000);
});

describe('«Почему так»: карточка упражнения', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('раскрывает Зачем / Дозировка / Почему так / Прогрессия / Альтернативы без undefined', () => {
    const { container } = renderPlanView();
    const btns = container.querySelectorAll('[data-cb="ex-why"]');
    expect(btns.length).toBeGreaterThan(0);

    const first = btns[0] as HTMLButtonElement;
    expect(first.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(first);
    expect(first.getAttribute('aria-expanded')).toBe('true');

    const body = container.querySelector('.cb-ex-why-body');
    expect(body).toBeTruthy();
    for (const label of ['Зачем', 'Дозировка', 'Почему так', 'Прогрессия', 'Альтернативы']) {
      expect(body!.textContent, label).toContain(label);
    }
    expect(body!.textContent).not.toMatch(/undefined|\[object Object\]/);
  }, 30000);
});

describe('«Почему так»: неприменённые пункты и старые планы видны, а не скрыты', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('«На курсе» без веществ показывает «вещества не указаны» и пометку «не применено»', () => {
    const { container } = renderPlanView({ level: 'enhanced' });
    const toggle = container.querySelector('[data-cb="why-toggle"]') as HTMLButtonElement;
    fireEvent.click(toggle);
    const panel = container.querySelector('.cb-why-panel')!;
    expect(panel.textContent).toContain('вещества не указаны');
    expect(panel.textContent).toContain('не применено');
    expect(panel.querySelector('[data-why-id="enhancedNoList"]')?.getAttribute('data-why-active')).toBe('false');
  }, 30000);

  it('старый план без inputSnapshot честно показывает «Снимок параметров не сохранён»', () => {
    const legacy = { ...mkPlan(), inputSnapshot: undefined };
    const { container } = renderWithPlan(legacy);
    const toggle = container.querySelector('[data-cb="why-toggle"]') as HTMLButtonElement;
    fireEvent.click(toggle);
    const panel = container.querySelector('.cb-why-panel')!;
    expect(panel.textContent).toContain('Снимок параметров');
    expect(panel.querySelector('[data-why-id="noSnapshot"]')?.getAttribute('data-why-active')).toBe('false');
  }, 30000);
});

describe('«Почему так»: source-guard', () => {
  it('нет нативных контролов и браузерных API, aria-атрибуты на месте', () => {
    expect(WHY_SRC).not.toContain('<select');
    expect(WHY_SRC).not.toContain('type="checkbox"');
    expect(WHY_SRC).not.toContain("type='checkbox'");
    expect(WHY_SRC).not.toContain('window.print');
    expect(WHY_SRC).toContain('aria-expanded');
    expect(WHY_SRC).toContain('aria-controls');
  });
});
