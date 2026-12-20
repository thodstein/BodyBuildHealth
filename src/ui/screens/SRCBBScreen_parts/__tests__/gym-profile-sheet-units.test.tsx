/**
 * gym-profile-sheet-units.test.tsx — единицы профиля (metric/imperial) в
 * GymProfileSheet: подписи/поля/плейсхолдер в lb с 2 знаками, канон хранения —
 * кг, метрика байт-в-байт прежняя, переключение профиля зала синхронизирует поля.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { GymProfileSheet } from '../session-player/GymProfileSheet';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { getProfileUnits } from '../../../../core/profile-units';
import { GYM_PROFILES_KEY, type GymProfile } from '../../../../engines/gym-profile.engine';

function seedProfile(units: 'metric' | 'imperial'): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        system: { preferredUnits: units },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

const input = (id: string): HTMLInputElement => document.querySelector(`#${id}`) as HTMLInputElement;

const label = (forId: string): string => (document.querySelector(`label[for="${forId}"]`)?.textContent || '').trim();

const click = (selector: string): void => {
  fireEvent.click(document.querySelector(selector) as HTMLElement);
};

const savedProfiles = (): Array<Record<string, unknown>> => JSON.parse(localStorage.getItem(GYM_PROFILES_KEY) || '[]');

function renderSheet() {
  const onProfileChanged = vi.fn();
  const utils = render(<GymProfileSheet open onClose={() => {}} onProfileChanged={onProfileChanged} />);
  return { ...utils, onProfileChanged };
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  _resetProfileModuleStateForTests();
});

describe('GymProfileSheet: единицы профиля', () => {
  it('метрика: подписи кг, сырые кг в полях, правка 22 сохраняет 22 кг', () => {
    seedProfile('metric');
    const { onProfileChanged } = renderSheet();
    expect(getProfileUnits()).toBe('metric');

    expect(label('gym-profile-bar')).toBe('Вес грифа, кг');
    expect(label('gym-profile-db')).toBe('Шаг гантелей, кг');
    expect(label('gym-profile-machine')).toBe('Шаг тренажёров/блоков, кг');
    expect(label('gym-profile-plates')).toBe('Блины (кг на сторону, через запятую)');

    expect(input('gym-profile-bar').value).toBe('20');
    expect(input('gym-profile-db').value).toBe('2.5');
    expect(input('gym-profile-machine').value).toBe('5');
    expect(input('gym-profile-plates').value).toBe('25, 20, 15, 10, 5, 2.5, 1.25');
    expect(input('gym-profile-plates').placeholder).toBe('25, 20, 15, 10, 5, 2.5, 1.25');

    fireEvent.change(input('gym-profile-bar'), { target: { value: '22' } });
    click('[data-act="gym-profile-save"]');
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
    const saved = (onProfileChanged.mock.calls[0] as unknown[])[0] as GymProfile;
    expect(saved.barWeightKg).toBe(22);
    expect(saved.platesKg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    const stored = savedProfiles().find((p) => p.id === 'gym');
    expect(stored?.barWeightKg).toBe(22);
    expect(input('gym-profile-bar').value).toBe('22');
  });

  it('империал: подписи и поля в lb (2 знака), правка 55 lb и блинов пишет канонические кг', () => {
    seedProfile('imperial');
    const { onProfileChanged } = renderSheet();
    expect(getProfileUnits()).toBe('imperial');

    expect(label('gym-profile-bar')).toBe('Вес грифа, lb');
    expect(label('gym-profile-db')).toBe('Шаг гантелей, lb');
    expect(label('gym-profile-machine')).toBe('Шаг тренажёров/блоков, lb');
    expect(label('gym-profile-plates')).toBe('Блины (lb на сторону, через запятую)');

    expect(input('gym-profile-bar').value).toBe('44.09');
    expect(input('gym-profile-db').value).toBe('5.51');
    expect(input('gym-profile-machine').value).toBe('11.02');
    expect(input('gym-profile-plates').value).toBe('55.12, 44.09, 33.07, 22.05, 11.02, 5.51, 2.76');
    expect(input('gym-profile-plates').placeholder).toBe('55.12, 44.09, 33.07, 22.05, 11.02, 5.51, 2.76');

    fireEvent.change(input('gym-profile-bar'), { target: { value: '55' } });
    click('[data-act="gym-profile-save"]');
    const first = (onProfileChanged.mock.calls[0] as unknown[])[0] as GymProfile;
    expect(first.barWeightKg).toBeCloseTo(24.95, 2);
    expect(first.barWeightKg).not.toBe(55);
    const storedFirst = savedProfiles().find((p) => p.id === 'gym');
    expect(Number(storedFirst?.barWeightKg)).toBeCloseTo(24.95, 2);
    // после сохранения поле снова показывает lb, а не канонические кг
    expect(input('gym-profile-bar').value).not.toBe('24.95');

    fireEvent.change(input('gym-profile-plates'), { target: { value: '55.12, 44.09' } });
    click('[data-act="gym-profile-save"]');
    const second = (onProfileChanged.mock.calls[1] as unknown[])[0] as GymProfile;
    expect(second.platesKg).toEqual([25, 20]);
    const storedSecond = savedProfiles().find((p) => p.id === 'gym');
    expect(storedSecond?.platesKg).toEqual([25, 20]);
  });

  it('империал: сохранение без правок возвращает те же канонические кг (roundtrip 2 знака)', () => {
    seedProfile('imperial');
    const { onProfileChanged } = renderSheet();

    click('[data-act="gym-profile-save"]');
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
    const saved = (onProfileChanged.mock.calls[0] as unknown[])[0] as GymProfile;
    expect(saved.barWeightKg).toBe(20);
    expect(saved.dumbbellStepKg).toBe(2.5);
    expect(saved.machineStepKg).toBe(5);
    expect(saved.platesKg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    const stored = savedProfiles().find((p) => p.id === 'gym');
    expect(stored?.barWeightKg).toBe(20);
    expect(stored?.dumbbellStepKg).toBe(2.5);
    expect(stored?.machineStepKg).toBe(5);
    expect(stored?.platesKg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
  });

  it('переключение таба профиля обновляет поля в lb, активный профиль сохраняется', () => {
    seedProfile('imperial');
    const { onProfileChanged } = renderSheet();

    const homeTab = document.querySelector('[data-act="gym-profile-pick"][data-profile-id="home"]') as HTMLElement;
    expect(homeTab).toBeTruthy();
    fireEvent.click(homeTab);

    expect(onProfileChanged).toHaveBeenCalledTimes(1);
    const picked = (onProfileChanged.mock.calls[0] as unknown[])[0] as GymProfile;
    expect(picked.id).toBe('home');
    expect(picked.platesKg).toEqual([20, 10, 5, 2.5, 1.25]);
    expect(input('gym-profile-bar').value).toBe('44.09');
    expect(input('gym-profile-db').value).toBe('5.51');
    expect(input('gym-profile-machine').value).toBe('11.02');
    expect(input('gym-profile-plates').value).toBe('44.09, 22.05, 11.02, 5.51, 2.76');
    expect(localStorage.getItem('he_gym_active_profile_id_v1')).toBe('home');
  });

  it('новый зал и удаление синхронизируют поля в lb, а не показывают кг', () => {
    seedProfile('imperial');
    const { onProfileChanged } = renderSheet();

    click('[data-act="gym-profile-add"]');
    const created = (onProfileChanged.mock.calls[0] as unknown[])[0] as GymProfile;
    expect(created.barWeightKg).toBe(20);
    expect(created.platesKg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(input('gym-profile-bar').value).toBe('44.09');
    expect(input('gym-profile-plates').value).toBe('55.12, 44.09, 33.07, 22.05, 11.02, 5.51, 2.76');

    click('[data-act="gym-profile-delete"]');
    expect(input('gym-profile-bar').value).toBe('44.09');
    expect(input('gym-profile-plates').value).toBe('55.12, 44.09, 33.07, 22.05, 11.02, 5.51, 2.76');
  });

  it('ошибка пустых блинов: метрический пример прежний, империал — в lb', () => {
    seedProfile('metric');
    renderSheet();
    fireEvent.change(input('gym-profile-plates'), { target: { value: '' } });
    click('[data-act="gym-profile-save"]');
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      'Укажите хотя бы один блин (через запятую), например: 25, 20, 10, 5, 2.5',
    );

    cleanup();
    localStorage.clear();
    _resetProfileModuleStateForTests();
    seedProfile('imperial');
    renderSheet();
    fireEvent.change(input('gym-profile-plates'), { target: { value: '' } });
    click('[data-act="gym-profile-save"]');
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      'Укажите хотя бы один блин (через запятую), например: 55.12, 44.09, 22.05, 11.02, 5.51',
    );
  });
});
