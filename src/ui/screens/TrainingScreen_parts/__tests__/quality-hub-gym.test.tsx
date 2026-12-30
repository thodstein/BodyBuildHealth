/**
 * quality-hub-gym.test.tsx — X-09: Worksheet «Зал и инвентарь» в «Качестве»:
 * сводка активного профиля зала, подсказка «Профиль зала по умолчанию», кнопка
 * открывает GymProfileSheet, смена зала и storage-событие обновляют сводку.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QualityHub } from '../QualityHub';
import {
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  saveGymProfile,
  setActiveGymProfile,
} from '../../../../engines/gym-profile.engine';

function gymSummary(container: HTMLElement): string {
  return (container.querySelector('[data-q="gym-summary"]')?.textContent || '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('QualityHub — Worksheet «Зал и инвентарь» (X-09)', () => {
  it('по умолчанию: сводка «Зал», подсказка «Профиль зала по умолчанию» и честная заметка об аудите оборудования', () => {
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    const summary = gymSummary(container);
    expect(summary).toContain('Зал');
    expect(summary).toContain('гриф 20 кг');
    expect(summary).toContain('блинов: 7');
    expect(summary).toContain('гантели: шаг 2.5 кг');
    expect(summary).toContain('тренажёры: шаг 5 кг');
    expect(container.querySelector('[data-q="gym-default-hint"]')?.textContent).toBe('Профиль зала по умолчанию');
    expect(container.querySelector('[data-q="gym-equipment"]')?.textContent).toContain(
      'Оборудование: barbell, dumbbells, machines',
    );
    expect(container.textContent).toContain(
      'Оборудование зала учитывается в аудите v2 ниже; пустой профиль оборудования не даёт ложных ошибок',
    );
    expect(screen.getByRole('button', { name: 'Зал и инвентарь' })).not.toBeDisabled();
  });

  it('кастомный активный зал: сводка без дефолтной подсказки; кнопка открывает GymProfileSheet, смена зала обновляет сводку', () => {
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
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    expect(gymSummary(container)).toContain('Мой зал');
    expect(gymSummary(container)).toContain('гриф 15 кг');
    expect(gymSummary(container)).toContain('блинов: 3');
    expect(gymSummary(container)).toContain('гантели: шаг 4 кг');
    expect(gymSummary(container)).toContain('тренажёры: шаг 8 кг');
    expect(container.querySelector('[data-q="gym-equipment"]')?.textContent).toContain(
      'Оборудование: barbell, dumbbells',
    );
    expect(container.querySelector('[data-q="gym-default-hint"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Зал и инвентарь' }));
    const dialog = screen.getByRole('dialog', { name: 'Профиль зала' });
    expect(within(dialog).getByRole('tab', { name: 'Мой зал' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Дом' }));
    expect(gymSummary(container)).toContain('Дом');
    expect(gymSummary(container)).toContain('гриф 20 кг');
    expect(gymSummary(container)).toContain('блинов: 5');
    expect(localStorage.getItem(GYM_ACTIVE_PROFILE_KEY)).toBe('home');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
    expect(screen.queryByRole('dialog', { name: 'Профиль зала' })).toBeNull();
  });

  it('storage-событие: смена активного зала в другом окне обновляет сводку', () => {
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    expect(gymSummary(container)).toContain('Зал');

    act(() => {
      localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'home');
      window.dispatchEvent(new StorageEvent('storage', { key: GYM_ACTIVE_PROFILE_KEY }));
    });
    expect(gymSummary(container)).toContain('Дом');
    expect(gymSummary(container)).toContain('блинов: 5');
    expect(container.querySelector('[data-q="gym-default-hint"]')).toBeNull();
  });

  it('битое хранилище профилей → дефолтный «Зал» и подсказка по умолчанию', () => {
    localStorage.setItem(GYM_PROFILES_KEY, 'not-json{{{');
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'nope');
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    expect(gymSummary(container)).toContain('Зал');
    expect(gymSummary(container)).toContain('гриф 20 кг');
    expect(gymSummary(container)).toContain('блинов: 7');
    expect(container.querySelector('[data-q="gym-default-hint"]')?.textContent).toBe('Профиль зала по умолчанию');
  });
});
