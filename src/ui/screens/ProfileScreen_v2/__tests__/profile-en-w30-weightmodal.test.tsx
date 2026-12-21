/**
 * profile-en-w30-weightmodal.test.tsx — wave 30: EN-локализация модалок веса
 * и замеров тела (AddWeightModal / AddBodyMeasurementsModal).
 *
 * Проверяем:
 *  • RU — дефолт (строки/даты/единицы байт-в-байт прежние);
 *  • setLocale('en') на лету переводит заголовки/поля/пресеты/подсказки/ошибки/
 *    aria/фото/даты (Intl), не трогая канон кг/см и конвертацию wave26/27;
 *  • обратный switch на ru возвращает RU-строки;
 *  • данные пользователя (даты записей, имена файлов) не переводятся.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../../../data/interactions-labels';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { AddBodyMeasurementsModal, AddWeightModal } from '../body-measurements-modal';

const noop = () => {};

function seedProfile(preferredUnits: 'metric' | 'imperial' = 'metric') {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Test',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        training: {},
        pharma: {},
        health: {},
        nutrition: {},
        lifestyle: {},
        system: { preferredUnits },
        goals: {},
        labs: { summary: [] },
        symptoms: { recent: [] },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setLocale('ru');
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
  document.body.style.overflow = '';
});

describe('AddWeightModal — RU default → EN live switch → RU', () => {
  it('переводит заголовок, подписи, дельту, ошибку и заметку', () => {
    seedProfile('metric');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    render(<AddWeightModal open onClose={noop} onSave={noop} />);

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Быстрый ввод веса');
    expect(screen.getByText('Только вес, дата, время, заметка')).toBeTruthy();
    expect(screen.getByText('Дата')).toBeTruthy();
    expect(screen.getByText('Время')).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌅 Утро' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌙 Вечер' })).toBeTruthy();
    const input = screen.getByLabelText('Вес (кг)') as HTMLInputElement;
    expect(input.value).toBe('80');
    expect((screen.getByLabelText('Заметка') as HTMLInputElement).placeholder).toBe('Комментарий...');

    fireEvent.change(input, { target: { value: '82.5' } });
    expect(screen.getByText('+2.5 кг от прошлого замера')).toBeTruthy();

    fireEvent.change(input, { target: { value: '0' } });
    expect(screen.getByRole('alert').textContent).toContain('Вес обязателен — введите число больше 0');

    act(() => {
      setLocale('en');
    });

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Quick weight entry');
    expect(screen.getByText('Weight, date, time and note only')).toBeTruthy();
    expect(screen.getByText('Date')).toBeTruthy();
    expect(screen.getByText('Time')).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌅 Morning' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌙 Evening' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Weight is required — enter a number greater than 0');

    fireEvent.change(screen.getByLabelText(/Weight \(kg\)/), { target: { value: '82.5' } });
    expect(screen.getByText('+2.5 kg from the previous measurement')).toBeTruthy();
    expect((screen.getByLabelText('Note') as HTMLInputElement).placeholder).toBe('Comment...');
    expect(screen.getByRole('button', { name: /Save/ })).toBeTruthy();

    act(() => {
      setLocale('ru');
    });

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Быстрый ввод веса');
    expect(screen.getByText('Только вес, дата, время, заметка')).toBeTruthy();
    expect(screen.getByLabelText('Вес (кг)')).toBeTruthy();
    expect(screen.getByText('+2.5 кг от прошлого замера')).toBeTruthy();
    expect((screen.getByLabelText('Заметка') as HTMLInputElement).placeholder).toBe('Комментарий...');
  });
});

describe('AddBodyMeasurementsModal — RU default → EN live switch → RU', () => {
  function seedMetricDraftAndLog() {
    seedProfile('metric');
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date: '2026-12-20', weight: 82.5, waistCm: 82, muscleMass: 36.3, bodyFat: 15 }]),
    );
    sessionStorage.setItem(
      'he_draft_weight',
      JSON.stringify({
        date: '2026-12-20',
        values: { weight: '80', waistCm: '82', muscleMass: '36.3', bodyFat: '15' },
        notes: '',
        photos: ['data:image/jpeg;base64,AAAA'],
        timeOfDay: 'morning',
        units: 'metric',
      }),
    );
  }

  it('RU-дефолт байт-в-байт; EN переводит группы/поля/пресеты/подсказки/баннер/фото/aria/даты', () => {
    seedMetricDraftAndLog();
    const { container } = render(<AddBodyMeasurementsModal open onClose={noop} onSave={noop} />);

    // RU default.
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Вес и замеры тела');
    expect(screen.getByText('Прошлые значения подсказывают, что измерять')).toBeTruthy();
    expect(screen.getByText('Набор:')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Полный' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Состав' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Минимум' })).toBeTruthy();
    expect(screen.getAllByText('Торс').length).toBe(2); // секция + пресет
    expect(screen.getByText('Состав тела')).toBeTruthy();
    expect(screen.getByText('Заметка и фото')).toBeTruthy();
    expect(screen.getByText('Дата')).toBeTruthy();
    expect(screen.getByText('Время')).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌅 Утро' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌙 Вечер' })).toBeTruthy();
    expect((screen.getByLabelText('Вес, кг') as HTMLInputElement).value).toBe('80');
    for (const ruLabel of [
      'Талия',
      'Грудь',
      'Бёдра',
      'Плечи',
      'Шея',
      'Бицепс L',
      'Бицепс R',
      'Предплечье L',
      'Предплечье R',
      'Бедро L',
      'Бедро R',
      'Икра L',
      'Икра R',
      'Жир',
      'Мышцы',
      'Вода',
    ]) {
      expect(screen.getByLabelText(new RegExp(ruLabel))).toBeTruthy();
    }
    expect((screen.getByLabelText(/Талия/) as HTMLInputElement).closest('label')?.textContent).toContain('см');
    expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).closest('label')?.textContent).toContain('кг');
    expect((screen.getByLabelText(/Жир/) as HTMLInputElement).closest('label')?.textContent).toContain('%');
    expect(container.textContent).toContain('было 82');
    expect(container.textContent).toContain('было 36.3');
    expect(container.textContent).toContain('было 15');
    expect(container.textContent).toContain('Прошлый вес: 82.5 кг · 2026-12-20');
    expect(screen.getByRole('status').textContent).toContain(
      'Запись за 2026-12-20 уже есть: 82.5 кг — при сохранении будет заменена',
    );
    expect(screen.getByRole('button', { name: /Повторить прошлые замеры \(2026-12-20\)/ })).toBeTruthy();
    expect(screen.getByText('📷 Фото (1/5, до 2Мб каждое)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Удалить фото' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Заметка')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Вес, кг'), { target: { value: '0' } });
    expect(screen.getByRole('alert').textContent).toContain('Вес обязателен — введите число больше 0');

    // EN live switch.
    act(() => {
      setLocale('en');
    });

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Weight and body measurements');
    expect(screen.getByText('Previous values show what to measure')).toBeTruthy();
    expect(screen.getByText('Preset:')).toBeTruthy();
    for (const enPreset of ['Full', 'Torso', 'Arms', 'Legs', 'Body comp', 'Minimum']) {
      expect(screen.getByRole('button', { name: enPreset })).toBeTruthy();
    }
    expect(screen.getAllByText('Torso').length).toBe(2);
    expect(screen.getByText('Body composition')).toBeTruthy();
    expect(screen.getByText('Note and photos')).toBeTruthy();
    expect(screen.getByText('Date')).toBeTruthy();
    expect(screen.getByText('Time')).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌅 Morning' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '🌙 Evening' })).toBeTruthy();
    expect(screen.getByLabelText('Weight, kg')).toBeTruthy();
    for (const enLabel of [
      'Waist',
      'Chest',
      'Hips',
      'Shoulders',
      'Neck',
      'Bicep L',
      'Bicep R',
      'Forearm L',
      'Forearm R',
      'Thigh L',
      'Thigh R',
      'Calf L',
      'Calf R',
      'Fat',
      'Muscle',
      'Water',
    ]) {
      expect(screen.getByLabelText(new RegExp(enLabel))).toBeTruthy();
    }
    expect((screen.getByLabelText(/Waist/) as HTMLInputElement).closest('label')?.textContent).toContain('cm');
    expect((screen.getByLabelText(/Muscle/) as HTMLInputElement).closest('label')?.textContent).toContain('kg');
    expect((screen.getByLabelText(/Fat/) as HTMLInputElement).closest('label')?.textContent).toContain('%');
    expect(container.textContent).toContain('was 82');
    expect(container.textContent).toContain('was 36.3');
    expect(container.textContent).toContain('was 15');
    expect(container.textContent).toContain('Previous weight: 82.5 kg · 12/20/2026');
    expect(screen.getByRole('status').textContent).toContain(
      'An entry for 12/20/2026 already exists: 82.5 kg — it will be replaced on save',
    );
    expect(screen.getByRole('button', { name: /Repeat previous measurements \(12\/20\/2026\)/ })).toBeTruthy();
    expect(screen.getByText('📷 Photos (1/5, up to 2 MB each)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Note')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Weight is required — enter a number greater than 0');
    // RU-единицы не протекают в EN-режиме.
    expect(container.textContent).not.toMatch(/кг|см|дюйм|Фото|Заметка|Вес/);

    // Back to RU.
    act(() => {
      setLocale('ru');
    });

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Вес и замеры тела');
    expect(screen.getByText('Набор:')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Полный' })).toBeTruthy();
    expect(screen.getByLabelText('Вес, кг')).toBeTruthy();
    expect((screen.getByLabelText(/Талия/) as HTMLInputElement).closest('label')?.textContent).toContain('см');
    expect(container.textContent).toContain('было 82');
    expect(container.textContent).toContain('Прошлый вес: 82.5 кг · 2026-12-20');
    expect(screen.getByRole('status').textContent).toContain('Запись за 2026-12-20 уже есть: 82.5 кг');
    expect(screen.getByText('📷 Фото (1/5, до 2Мб каждое)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Удалить фото' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Заметка')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Вес обязателен — введите число больше 0');
  });
});

describe('Imperial units — RU/EN сохраняют конвертацию wave26/27', () => {
  it('AddBodyMeasurementsModal: lb/дюйм (RU) → lb/in (EN), канон и aria не ломаются', () => {
    seedProfile('imperial');
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date: '2020-01-01', weight: 80, waistCm: 82, muscleMass: 36.3, bodyFat: 15 }]),
    );
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={noop} />);

    expect((screen.getByLabelText('Вес, lb') as HTMLInputElement).value).toBe('176.4');
    expect(screen.getByText(/Прошлый вес: 176\.4 lb · 2020-01-01/)).toBeTruthy();
    expect((screen.getByLabelText(/Талия/) as HTMLInputElement).closest('label')?.textContent).toContain('дюйм');
    expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).closest('label')?.textContent).toContain('lb');
    expect(screen.getByRole('button', { name: /Повторить прошлые замеры \(2020-01-01\)/ })).toBeTruthy();
    expect(screen.getByText(/было 32\.3/)).toBeTruthy();
    expect(screen.getByText(/было 80/)).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect((screen.getByLabelText('Weight, lb') as HTMLInputElement).value).toBe('176.4');
    expect(screen.getByText(/Previous weight: 176\.4 lb · 01\/01\/2020/)).toBeTruthy();
    expect((screen.getByLabelText(/Waist/) as HTMLInputElement).closest('label')?.textContent).toContain('in');
    expect((screen.getByLabelText(/Waist/) as HTMLInputElement).closest('label')?.textContent).not.toContain('дюйм');
    expect((screen.getByLabelText(/Muscle/) as HTMLInputElement).closest('label')?.textContent).toContain('lb');
    expect(screen.getByRole('button', { name: /Repeat previous measurements \(01\/01\/2020\)/ })).toBeTruthy();
    expect(screen.getByText(/was 32\.3/)).toBeTruthy();
    expect(screen.getByText(/was 80/)).toBeTruthy();

    act(() => {
      setLocale('ru');
    });

    expect((screen.getByLabelText('Вес, lb') as HTMLInputElement).value).toBe('176.4');
    expect((screen.getByLabelText(/Талия/) as HTMLInputElement).closest('label')?.textContent).toContain('дюйм');
    expect(screen.getByRole('button', { name: /Повторить прошлые замеры \(2020-01-01\)/ })).toBeTruthy();
  });

  it('AddWeightModal: imperial-дельта в lb и переключение подписи/единицы', () => {
    seedProfile('imperial');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    render(<AddWeightModal open onClose={noop} onSave={noop} />);

    const input = screen.getByLabelText('Вес (lb)') as HTMLInputElement;
    expect(input.value).toBe('176.4');
    fireEvent.change(input, { target: { value: '174.2' } });
    expect(screen.getByText('-2.2 lb от прошлого замера')).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect(screen.getByLabelText('Weight (lb)')).toBeTruthy();
    expect(screen.getByText('-2.2 lb from the previous measurement')).toBeTruthy();

    act(() => {
      setLocale('ru');
    });

    expect(screen.getByLabelText('Вес (lb)')).toBeTruthy();
    expect(screen.getByText('-2.2 lb от прошлого замера')).toBeTruthy();
  });
});
