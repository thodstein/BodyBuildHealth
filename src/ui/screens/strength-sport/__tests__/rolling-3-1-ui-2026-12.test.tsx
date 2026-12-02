/**
 * rolling-3-1-ui-2026-12.test.tsx — граница «Rolling 3/1» в UI.
 *
 * Цикл 3 тренировки → 1 отдых = 4 дня. Подпись «3×/нед» для него неверна:
 * среднее 5.25 сессий/нед, а в календарной неделе бывает 6 сессий (сдвиг дат).
 * UI обязан показывать «3 / 4 дня», 7-дневный preview со сдвигом и честное
 * предупреждение, что 6 сессий — не ошибка слайдера.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import {
  getStrengthSportPattern,
  isRollingPattern,
  weeklySessionEquivalent,
} from '../../../../engines/strength-sport/strength-sport-split-patterns';

beforeEach(() => {
  localStorage.clear();
});

function goToSplit(container: HTMLElement) {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
  expect(container.textContent).toContain('Интернет-цикл');
}

describe('сплит-паттерны: helpers rolling 3/1', () => {
  it('isRollingPattern отличает 4-дневный цикл от недельного', () => {
    expect(isRollingPattern(getStrengthSportPattern('wl_3')!)).toBe(false);
    expect(isRollingPattern(getStrengthSportPattern('wl_rolling_3_1')!)).toBe(true);
    expect(isRollingPattern(getStrengthSportPattern('sm_rolling_3_1')!)).toBe(true);
  });

  it('weeklySessionEquivalent считает среднее за неделю, а не за цикл', () => {
    expect(weeklySessionEquivalent(getStrengthSportPattern('wl_rolling_3_1')!)).toBe(5.25);
    expect(weeklySessionEquivalent(getStrengthSportPattern('wl_3')!)).toBe(3);
  });
});

describe('конструктор: карточка Rolling 3/1', () => {
  it('подписана «3 / 4 дня», показывает сдвиг по неделям и предупреждение о 6 сессиях', () => {
    const { container } = render(<StrengthSportConstructor />);
    goToSplit(container);

    const list = container.querySelector('[data-ss="split-list"]') as HTMLElement;
    expect(list).toBeTruthy();
    const card = within(list).getByText('ТА Rolling 3/1').closest('button') as HTMLElement;
    expect(card).toBeTruthy();

    fireEvent.click(card);

    // Подпись частоты — за цикл, а не «3×/нед».
    expect(within(card).getByText('3 / 4 дня')).toBeTruthy();
    expect(within(card).queryByText('3×/нед')).toBeNull();

    // Preview — 7 дней: 4-дневный цикл повторён, виден сдвиг и день отдыха.
    expect(within(card).getByText('snat · clea · stre · отд · snat · clea · stre')).toBeTruthy();

    const hint = card.querySelector('[data-ss="rolling-hint"]') as HTMLElement;
    expect(hint).toBeTruthy();
    expect(hint.textContent).toContain('3 тренировки → 1 отдых, цикл 4 дня');
    expect(hint.textContent).toContain('≈5.25 сессий/нед');
    expect(hint.textContent).toContain('6 сессий');
    expect(hint.textContent).toContain('не ошибка слайдера');
    expect(hint.textContent).toContain('Даты сессий сдвигаются через неделю');
  });

  it('обычный wl_3 по-прежнему подписан «3×/нед» и не получает rolling-hint', () => {
    const { container } = render(<StrengthSportConstructor />);
    goToSplit(container);

    const list = container.querySelector('[data-ss="split-list"]') as HTMLElement;
    const card = within(list).getByText('ТА 3×/нед — база').closest('button') as HTMLElement;
    expect(within(card).getByText('3×/нед')).toBeTruthy();
    expect(card.querySelector('[data-ss="rolling-hint"]')).toBeNull();
  });
});
