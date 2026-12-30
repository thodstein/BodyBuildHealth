/**
 * studio-gym-summary.test.tsx — X-09/L-V5: переиспользуемая сводка активного
 * профиля зала «Зал и инвентарь» (StudioGymSummaryCard): дефолтный профиль с
 * подсказкой, кастомный зал без подсказки, открытие GymProfileSheet, storage-
 * события ключей профиля, битое хранилище → дефолтный «Зал», режим без Worksheet.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StudioGymSummaryCard } from '../StudioGymSummaryCard';
import {
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  saveGymProfile,
  setActiveGymProfile,
} from '../../../../engines/gym-profile.engine';

function gymSummary(container: HTMLElement): string {
  return (container.querySelector('[data-gym="summary"]')?.textContent || '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('StudioGymSummaryCard — сводка зала «Зал и инвентарь» (X-09)', () => {
  it('по умолчанию: Worksheet «Зал и инвентарь», сводка «Зал», подсказка и открытие GymProfileSheet', () => {
    const { container } = render(<StudioGymSummaryCard />);

    expect(container.querySelector('.tstudio-worksheet')).not.toBeNull();
    expect(container.querySelector('.tstudio-worksheet-label-n')?.textContent).toBe('Зал и инвентарь');
    const summary = gymSummary(container);
    expect(summary).toContain('Зал');
    expect(summary).toContain('гриф 20 кг');
    expect(summary).toContain('блинов: 7');
    expect(summary).toContain('гантели: шаг 2.5 кг');
    expect(summary).toContain('тренажёры: шаг 5 кг');
    expect(container.querySelector('[data-gym="equipment"]')?.textContent).toContain(
      'Оборудование: barbell, dumbbells, machines',
    );
    expect(container.querySelector('[data-gym="default-hint"]')?.textContent).toBe('Профиль зала по умолчанию');

    const openBtn = screen.getByRole('button', { name: 'Зал и инвентарь' });
    expect(openBtn).not.toBeDisabled();
    fireEvent.click(openBtn);
    const dialog = screen.getByRole('dialog', { name: 'Профиль зала' });
    expect(within(dialog).getByRole('tab', { name: 'Зал' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
    expect(screen.queryByRole('dialog', { name: 'Профиль зала' })).toBeNull();
  });

  it('кастомный активный зал: имя/гриф/блины/шаги без дефолтной подсказки; смена зала в шите обновляет сводку', () => {
    saveGymProfile({
      id: 'my-gym',
      name: 'Мой зал',
      barWeightKg: 15,
      platesKg: [20, 10, 5],
      dumbbellStepKg: 4,
      machineStepKg: 8,
      equipment: ['barbell', 'dumbbells'],
    });
    expect(setActiveGymProfile('my-gym')).toBe(true);
    const { container } = render(<StudioGymSummaryCard />);

    const summary = gymSummary(container);
    expect(summary).toContain('Мой зал');
    expect(summary).toContain('гриф 15 кг');
    expect(summary).toContain('блинов: 3');
    expect(summary).toContain('гантели: шаг 4 кг');
    expect(summary).toContain('тренажёры: шаг 8 кг');
    expect(container.querySelector('[data-gym="equipment"]')?.textContent).toContain(
      'Оборудование: barbell, dumbbells',
    );
    expect(container.querySelector('[data-gym="default-hint"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Зал и инвентарь' }));
    const dialog = screen.getByRole('dialog', { name: 'Профиль зала' });
    expect(within(dialog).getByRole('tab', { name: 'Мой зал' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Дом' }));
    expect(gymSummary(container)).toContain('Дом');
    expect(gymSummary(container)).toContain('гриф 20 кг');
    expect(gymSummary(container)).toContain('блинов: 5');
    expect(container.querySelector('[data-gym="default-hint"]')).toBeNull();
    expect(localStorage.getItem(GYM_ACTIVE_PROFILE_KEY)).toBe('home');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
  });

  it('storage-событие: смена активного зала и профилей в другом окне обновляет сводку', () => {
    const { container } = render(<StudioGymSummaryCard />);
    expect(gymSummary(container)).toContain('Зал');

    act(() => {
      localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'home');
      window.dispatchEvent(new StorageEvent('storage', { key: GYM_ACTIVE_PROFILE_KEY }));
    });
    expect(gymSummary(container)).toContain('Дом');
    expect(gymSummary(container)).toContain('блинов: 5');
    expect(container.querySelector('[data-gym="default-hint"]')).toBeNull();

    act(() => {
      localStorage.setItem(
        GYM_PROFILES_KEY,
        JSON.stringify([
          {
            id: 'other',
            name: 'Другой зал',
            barWeightKg: 12,
            platesKg: [15, 5],
            dumbbellStepKg: 3,
            machineStepKg: 6,
            equipment: ['dumbbells'],
          },
        ]),
      );
      localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'other');
      window.dispatchEvent(new StorageEvent('storage', { key: GYM_PROFILES_KEY }));
    });
    expect(gymSummary(container)).toContain('Другой зал');
    expect(gymSummary(container)).toContain('гриф 12 кг');
    expect(gymSummary(container)).toContain('блинов: 2');
    expect(container.querySelector('[data-gym="equipment"]')?.textContent).toContain('Оборудование: dumbbells');
  });

  it('битое хранилище профилей → дефолтный «Зал» и подсказка по умолчанию', () => {
    localStorage.setItem(GYM_PROFILES_KEY, 'not-json{{{');
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'nope');
    const { container } = render(<StudioGymSummaryCard />);

    expect(gymSummary(container)).toContain('Зал');
    expect(gymSummary(container)).toContain('гриф 20 кг');
    expect(gymSummary(container)).toContain('блинов: 7');
    expect(container.querySelector('[data-gym="default-hint"]')?.textContent).toBe('Профиль зала по умолчанию');
  });

  it('asWorksheet={false}: только содержимое без обёртки Worksheet', () => {
    const { container } = render(<StudioGymSummaryCard asWorksheet={false} />);

    expect(container.querySelector('.tstudio-worksheet')).toBeNull();
    expect(container.querySelector('[data-gym="card"]')).not.toBeNull();
    expect(gymSummary(container)).toContain('Зал');
    expect(screen.getByRole('button', { name: 'Зал и инвентарь' })).not.toBeDisabled();
  });
});
