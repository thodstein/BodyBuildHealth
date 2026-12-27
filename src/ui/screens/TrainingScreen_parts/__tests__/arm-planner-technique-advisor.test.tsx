/**
 * arm-planner-technique-advisor.test.tsx — интеграция подсказки техники в ArmPlannerV2:
 * чипы слабых/сильных зон (сильная блокируется слабой), рекомендация техники по профилю,
 * кнопка «Применить» ставит технику, Pro-вкладка данных тоже содержит блок, EN-режим без кириллицы.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { setLocale } from '../../../../data/interactions-labels';

const CYRILLIC = /[А-Яа-яЁё]/;

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  setLocale('ru');
  cleanup();
});

function strongChip(container: HTMLElement, muscle: string): HTMLButtonElement {
  return container.querySelector(`[data-arm="rule-strong-chip"][data-muscle="${muscle}"]`) as HTMLButtonElement;
}
function weakChip(container: HTMLElement, muscle: string): HTMLButtonElement {
  return container.querySelector(`[data-arm="rule-weak-chip"][data-muscle="${muscle}"]`) as HTMLButtonElement;
}

describe('ArmPlannerV2: подсказка техники и сильные/слабые зоны', () => {
  it('standard: сильные pronators+risers → совет toproll → «Применить» фиксирует технику', () => {
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-standard"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));

    expect(container.querySelector('[data-arm="rule-weak-zones"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="rule-strong-zones"]')).toBeTruthy();
    const chips = container.querySelectorAll('[data-arm="rule-strong-chip"]');
    expect(chips.length).toBe(18);
    // без данных рекомендации нет
    expect(container.querySelector('[data-arm="technique-advisor"]')?.getAttribute('data-recommended')).toBe('');
    expect(container.querySelector('[data-arm="technique-advisor-summary"]')?.textContent).toContain(
      'Недостаточно данных',
    );

    fireEvent.click(strongChip(container, 'pronators'));
    fireEvent.click(strongChip(container, 'risers'));
    expect(strongChip(container, 'pronators').getAttribute('aria-pressed')).toBe('true');
    const advisor = container.querySelector('[data-arm="technique-advisor"]')!;
    expect(advisor.getAttribute('data-recommended')).toBe('toproll');
    expect(container.querySelector('[data-arm="technique-advisor-summary"]')?.textContent).toContain(
      'Рекомендуется техника',
    );

    const apply = container.querySelector('[data-arm="technique-advisor-apply"]') as HTMLButtonElement;
    expect(apply.textContent).toContain('Применить');
    fireEvent.click(apply);
    // после применения текущая техника = toproll → кнопка заблокирована
    const applyAfter = container.querySelector('[data-arm="technique-advisor-apply"]') as HTMLButtonElement;
    expect(applyAfter.disabled).toBe(true);
    expect(applyAfter.textContent).toContain('Техника уже выбрана');
  });

  it('слабая зона блокирует одноимённую сильную и снимает её выбор', () => {
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    fireEvent.click(strongChip(container, 'pronators'));
    expect(strongChip(container, 'pronators').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(weakChip(container, 'pronators'));
    expect(weakChip(container, 'pronators').getAttribute('aria-pressed')).toBe('true');
    expect(strongChip(container, 'pronators').disabled).toBe(true);
    expect(strongChip(container, 'pronators').getAttribute('aria-pressed')).toBe('false');
    // снятие слабой зоны разблокирует сильную
    fireEvent.click(weakChip(container, 'pronators'));
    expect(strongChip(container, 'pronators').disabled).toBe(false);
  });

  it('Pro → данные: блок зон и подсказка техники присутствуют и применяют технику', () => {
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="rule-weak-zones"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="technique-advisor"]')).toBeTruthy();
    // сильные зоны supinators + wrist_flexors → hook
    fireEvent.click(strongChip(container, 'supinators'));
    fireEvent.click(strongChip(container, 'wrist_flexors'));
    expect(container.querySelector('[data-arm="technique-advisor"]')?.getAttribute('data-recommended')).toBe('hook');
  });

  it('EN-режим: блоки зон и подсказка без кириллицы', () => {
    setLocale('en');
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const weakBlock = container.querySelector('[data-arm="rule-weak-zones"]')!;
    const strongBlock = container.querySelector('[data-arm="rule-strong-zones"]')!;
    fireEvent.click(strongChip(container, 'pronators'));
    fireEvent.click(strongChip(container, 'risers'));
    const advisor = container.querySelector('[data-arm="technique-advisor"]')!;
    expect(advisor.getAttribute('data-recommended')).toBe('toproll');
    for (const el of [weakBlock, strongBlock, advisor]) {
      expect(el.textContent || '').not.toMatch(CYRILLIC);
    }
    expect(strongBlock.textContent).toContain('Strong points');
    expect(advisor.textContent).toContain('Recommended technique');
    expect(container.querySelector('[data-arm="technique-advisor-apply"]')?.textContent).toContain('Apply: Toproll');
  });
});
