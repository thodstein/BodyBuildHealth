/**
 * combat-variants-ui-2026-12-26.test.tsx — P1-7: сводная таблица метрик A/B
 * и всех вариантов в CbVariants.
 *
 * Проверяем: таблица появляется для выбранных A/B, изменения подсвечены и
 * имеют направление, отсутствующие поля честно показывают «нет данных»/«—»,
 * существующие кнопки вернуть/удалить и diff не сломаны.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { CbVariants } from '../cb-variants';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { addCombatVariant, loadCombatVariants } from '../../../../engines/combat/combat-variants';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

beforeEach(() => {
  cleanup();
  localStorage.clear();
});
afterEach(() => cleanup());

const mkPlan = (over: any = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

describe('P1-7 UI — сводная таблица метрик A/B', () => {
  it('показывает все группы метрик, подсвечивает изменения и направление', () => {
    const p1 = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const p2 = mkPlan({ weeks: 8, daysPerWeek: 4 });
    addCombatVariant(p1, 'База');
    addCombatVariant(p2, 'Дольше');
    render(<CbVariants plan={p1} onRestore={() => {}} />);

    fireEvent.click(screen.getByLabelText('Сравнить База как A'));
    fireEvent.click(screen.getByLabelText('Сравнить Дольше как B'));

    const metrics = document.querySelector('[data-cb="variant-metrics"]') as HTMLElement;
    expect(metrics).toBeTruthy();

    for (const key of [
      'weeks',
      'sessions',
      'sets',
      'tonnage',
      'phases',
      'deloadWeeks',
      'taperWeeks',
      'impactJumpSets',
      'impactPlyoSets',
      'impactHardSpar',
      'startDate',
      'fightDate',
      'fightStyle',
      'styleVariant',
      'discipline',
      'goal',
      'level',
    ]) {
      expect(metrics.querySelector(`[data-metric="${key}"]`), `нет строки ${key}`).toBeTruthy();
    }

    const weeksRow = metrics.querySelector('[data-metric="weeks"]') as HTMLElement;
    expect(weeksRow.getAttribute('data-changed')).toBe('true');
    expect(weeksRow.getAttribute('data-direction')).toBe('more');
    expect(weeksRow.textContent).toContain('6');
    expect(weeksRow.textContent).toContain('8');
    expect(weeksRow.textContent).toContain('больше');

    const sessionsRow = metrics.querySelector('[data-metric="sessions"]') as HTMLElement;
    expect(sessionsRow.getAttribute('data-changed')).toBe('true');

    // Существующий diff и его заголовки не сломаны.
    expect(document.querySelector('[data-cb="variant-diff"]')).toBeTruthy();
    expect(screen.getByText(/A: База/)).toBeTruthy();
    expect(screen.getByText(/Дней\/нед/)).toBeTruthy();
  });

  it('честные «нет данных»: отсутствующий impactLoad и даты не превращаются в 0', () => {
    const baseWith = mkPlan({ weeks: 5 });
    const withImpact: CombatPlan = {
      ...baseWith,
      impactLoad: { jumpSets: 10, plyoSets: 6, hardSparSessions: 1, perWeek: [1, 1, 1, 1, 1] },
    };
    const baseWithout = mkPlan({ weeks: 4 });
    const withoutImpact: CombatPlan = { ...baseWithout, impactLoad: null };
    addCombatVariant(withImpact, 'С ударной');
    addCombatVariant(withoutImpact, 'Без сводки');
    render(<CbVariants plan={withImpact} onRestore={() => {}} />);

    // До выбора A/B таблица всех вариантов тоже честно показывает «нет данных».
    const allTable = document.querySelector('[data-cb="variant-metrics-all"]') as HTMLElement;
    expect(allTable).toBeTruthy();
    expect(allTable.textContent).toContain('нет данных');

    fireEvent.click(screen.getByLabelText('Сравнить С ударной как A'));
    fireEvent.click(screen.getByLabelText('Сравнить Без сводки как B'));

    const metrics = document.querySelector('[data-cb="variant-metrics"]') as HTMLElement;
    expect(metrics).toBeTruthy();
    const jumpRow = metrics.querySelector('[data-metric="impactJumpSets"]') as HTMLElement;
    expect(jumpRow.getAttribute('data-missing')).toBe('true');
    expect(jumpRow.getAttribute('data-direction')).toBe('none');
    expect(jumpRow.textContent).toContain('10');
    expect(jumpRow.textContent).toContain('—');
    expect(jumpRow.textContent).toContain('нет данных');

    const startRow = metrics.querySelector('[data-metric="startDate"]') as HTMLElement;
    expect(startRow.getAttribute('data-missing')).toBe('true');
    expect(startRow.textContent).toContain('—');
    expect(startRow.textContent).toContain('нет данных');
  });

  it('без выбора A/B показывает сводку всех вариантов; кнопка выбирает пару A/B', () => {
    const p1 = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const p2 = mkPlan({ weeks: 5, daysPerWeek: 2 });
    addCombatVariant(p1, 'Первый');
    addCombatVariant(p2, 'Второй');
    render(<CbVariants plan={p1} onRestore={() => {}} />);

    const allTable = document.querySelector('[data-cb="variant-metrics-all"]') as HTMLElement;
    expect(allTable).toBeTruthy();
    const weeksCells = Array.from(
      allTable.querySelectorAll('[data-cb="variant-metric-all-cell"][data-metric="weeks"]'),
    );
    expect(weeksCells.length).toBe(2);
    expect(weeksCells.some((c) => c.getAttribute('data-changed') === 'true')).toBe(true);
    expect(weeksCells.some((c) => c.getAttribute('data-changed') === 'false')).toBe(true);

    const compareBtn = screen.getByRole('button', { name: /Сравнить метрики A\/B/ });
    fireEvent.click(compareBtn);

    expect(screen.getByLabelText('Сравнить Первый как A').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Сравнить Второй как B').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-cb="variant-metrics"]')).toBeTruthy();
    expect(document.querySelector('[data-cb="variant-metrics-all"]')).toBeFalsy();
  });

  it('существующие кнопки «Вернуть» и «Удалить» работают рядом со сводкой', () => {
    const p1 = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const p2 = mkPlan({ weeks: 5, daysPerWeek: 2 });
    addCombatVariant(p1, 'Альфа');
    addCombatVariant(p2, 'Бета');
    const onRestore = vi.fn();
    render(<CbVariants plan={p1} onRestore={onRestore} />);

    fireEvent.click(screen.getByLabelText('Вернуть Альфа'));
    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(onRestore.mock.calls[0][0]).toMatchObject({ name: 'Альфа' });

    fireEvent.click(screen.getByLabelText('Удалить вариант Бета'));
    expect(loadCombatVariants().map((v) => v.name)).toEqual(['Альфа']);
  });
});
