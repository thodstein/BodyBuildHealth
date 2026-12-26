/**
 * arm-weight-cut-preview-2026-12.test.tsx — P2: превью «Сгонка» в конструкторе
 * передаёт в planWeightCut те же safety-поля, что builder (ageYears из формы/профиля):
 * <18 без наблюдения видит blocked-строку, взрослый — обычный расчёт.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => cleanup());

function openAthlete() {
  const { container } = render(<ArmAutoConstructor />);
  const pill = container.querySelector('.ad-step[aria-label*="Атлет"]') as HTMLElement | null;
  expect(pill, 'нет пилюли шага «Атлет»').toBeTruthy();
  fireEvent.click(pill!);
  return container;
}

function fillCutFields(age: string) {
  fireEvent.change(screen.getByPlaceholderText('84'), { target: { value: '86' } });
  fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: age } });
  fireEvent.change(screen.getByPlaceholderText('85'), { target: { value: '83' } });
  fireEvent.change(screen.getByLabelText('Дата старта'), {
    target: { value: shiftIsoDate(localIsoDate(), 56) },
  });
}

function cutTip(container: HTMLElement): string {
  const tip = Array.from(container.querySelectorAll('.ad-tip')).find((d) =>
    (d.textContent || '').startsWith('Сгонка:'),
  );
  expect(tip, 'нет превью «Сгонка»').toBeTruthy();
  return tip!.textContent || '';
}

describe('ArmAutoConstructor: превью сгонки учитывает ageYears (<18 safety-гейт)', () => {
  it('<18 без наблюдения → в превью blocked-строка (как у planWeightCut)', () => {
    const container = openAthlete();
    fillCutFields('16');
    const text = cutTip(container);
    expect(text).toMatch(/заблокирована/i);
    expect(text).toMatch(/<18|наблюдени/i);
  });

  it('взрослый (25) без наблюдения → сгонка не заблокирована', () => {
    const container = openAthlete();
    fillCutFields('25');
    const text = cutTip(container);
    expect(text).not.toMatch(/заблокирована/i);
    expect(text).toMatch(/Сгонка 3 кг за 8 нед/);
  });
});
