/**
 * body-track.test.tsx — D-17 (BodyTrack): профили тела в карточке замеров
 * (создание/переключение/переименование/удаление, пустое состояние нового
 * профиля) и конфигурируемые метрики (скрытие/показ, перестановка, «Показать
 * все», минимум одна видимая, сохранение в localStorage, пустые значения «—»).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MeasurementsDiary, type MeasurementEntry } from '../StudioWeeklyExtras';
import {
  BODY_METRICS,
  BODY_METRICS_CONFIG_KEY,
  type BodyMetricsConfig,
} from '../../../../engines/studios/body-metrics-config';
import {
  BODY_PROFILES_ACTIVE_KEY,
  BODY_PROFILES_KEY,
  listBodyProfiles,
} from '../../../../engines/studios/body-profiles';

const ENTRIES: MeasurementEntry[] = [
  {
    date: '2026-12-01',
    weightKg: 82.5,
    waistCm: 82,
    hipsCm: 95,
    chestCm: 100,
    neckCm: 38,
    armCm: 36,
    thighCm: 58,
    bfPercent: 18.4,
  },
  {
    date: '2026-12-15',
    weightKg: 80.2,
    waistCm: 81,
    hipsCm: 94,
    chestCm: 99,
    neckCm: 38,
    armCm: 36,
    thighCm: 57,
    calfCm: 38.5,
    bfPercent: 17.8,
  },
];

function clearStorage(): void {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
}

beforeEach(clearStorage);

afterEach(() => {
  cleanup();
  clearStorage();
});

function bodytrack(): HTMLElement {
  const el = document.querySelector('[data-bodytrack]');
  if (!el) throw new Error('Нет блока [data-bodytrack]');
  return el as HTMLElement;
}

function bodyMetrics(): HTMLElement {
  const el = document.querySelector('[data-body-metrics]');
  if (!el) throw new Error('Нет блока [data-body-metrics]');
  return el as HTMLElement;
}

function visibleList(): HTMLElement {
  return within(bodyMetrics()).getByRole('list', { name: 'Видимые метрики тела' });
}

function visibleIds(): string[] {
  return Array.from(visibleList().querySelectorAll('[data-metric-id]')).map(
    (el) => el.getAttribute('data-metric-id') || '',
  );
}

describe('BodyTrack — профили тела', () => {
  it('по умолчанию показывает активный профиль «Я» и не пишет в хранилище до действия', () => {
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    const block = bodytrack();
    const chip = within(block).getByRole('button', { name: 'Я' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(within(block).getByRole('button', { name: 'Удалить профиль' })).toBeDisabled();
    expect(localStorage.getItem(BODY_PROFILES_KEY)).toBeNull();
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBeNull();
  });

  it('создаёт профиль через поле и кнопку «+ Профиль», валидирует имя и лимит 5', () => {
    render(<MeasurementsDiary entries={ENTRIES} />);
    const block = bodytrack();
    const input = within(block).getByLabelText('Новый профиль') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(within(block).getByRole('button', { name: '+ Профиль' }));
    expect(within(block).getByRole('alert').textContent).toContain('Имя профиля не может быть пустым');
    expect(block.querySelectorAll('.tstudio-weekly-profile-chip')).toHaveLength(1);

    fireEvent.change(input, { target: { value: '  Зал  ' } });
    fireEvent.click(within(block).getByRole('button', { name: '+ Профиль' }));
    const zall = within(block).getByRole('button', { name: 'Зал' });
    expect(zall.getAttribute('aria-pressed')).toBe('false');
    expect(within(block).getByRole('button', { name: 'Я' }).getAttribute('aria-pressed')).toBe('true');
    expect(input.value).toBe('');
    expect(JSON.parse(localStorage.getItem(BODY_PROFILES_KEY) || '[]')).toHaveLength(2);

    for (const name of ['Дом', 'Дача', 'Офис']) {
      fireEvent.change(input, { target: { value: name } });
      fireEvent.click(within(block).getByRole('button', { name: '+ Профиль' }));
    }
    expect(block.querySelectorAll('.tstudio-weekly-profile-chip')).toHaveLength(5);
    fireEvent.change(input, { target: { value: 'Шестой' } });
    fireEvent.click(within(block).getByRole('button', { name: '+ Профиль' }));
    expect(within(block).getByRole('alert').textContent).toContain('5');
    expect(block.querySelectorAll('.tstudio-weekly-profile-chip')).toHaveLength(5);
    expect(listBodyProfiles()).toHaveLength(5);
  });

  it('переключение профиля: новый профиль пуст, возврат к «Я» показывает замеры', () => {
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    const block = bodytrack();
    const input = within(block).getByLabelText('Новый профиль');
    fireEvent.change(input, { target: { value: 'Зал' } });
    fireEvent.click(within(block).getByRole('button', { name: '+ Профиль' }));

    fireEvent.click(within(block).getByRole('button', { name: 'Зал' }));
    expect(within(block).getByRole('button', { name: 'Зал' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(block).getByRole('button', { name: 'Я' }).getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_2');

    const metrics = bodyMetrics();
    expect(within(metrics).getAllByText('Замеров для профиля пока нет').length).toBeGreaterThan(0);
    expect(screen.queryByRole('list', { name: 'Записи замеров' })).toBeNull();
    expect(metrics.textContent).toContain('Профиль «Зал»');
    const weightRow = visibleList().querySelector('[data-metric-id="weightKg"]');
    expect(weightRow?.textContent).toContain('—');
    expect(visibleList().querySelector('[data-metric-id="weightKg"]')?.textContent).not.toContain('80,2');

    fireEvent.click(within(block).getByRole('button', { name: 'Я' }));
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_1');
    const list = screen.getByRole('list', { name: 'Записи замеров' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(visibleList().querySelector('[data-metric-id="weightKg"]')?.textContent).toContain('80,2');
  });

  it('переименование инлайн-полем: ошибка пустого имени, сохранение и отмена', () => {
    render(<MeasurementsDiary entries={ENTRIES} />);
    const block = bodytrack();

    fireEvent.click(within(block).getByRole('button', { name: 'Переименовать' }));
    const renameInput = within(block).getByLabelText('Новое имя') as HTMLInputElement;
    expect(renameInput.value).toBe('Я');

    fireEvent.change(renameInput, { target: { value: '   ' } });
    fireEvent.click(within(block).getByRole('button', { name: 'Сохранить' }));
    expect(within(block).getByRole('alert').textContent).toContain('Имя профиля не может быть пустым');
    expect(within(block).getByRole('button', { name: 'Я' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.change(renameInput, { target: { value: '  Основной  ' } });
    fireEvent.click(within(block).getByRole('button', { name: 'Сохранить' }));
    expect(within(block).getByRole('button', { name: 'Основной' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(block).queryByLabelText('Новое имя')).toBeNull();
    expect(listBodyProfiles()[0].name).toBe('Основной');
    expect(bodyMetrics().textContent).toContain('Профиль «Основной»');

    fireEvent.click(within(block).getByRole('button', { name: 'Переименовать' }));
    fireEvent.change(within(block).getByLabelText('Новое имя'), { target: { value: 'Другое' } });
    fireEvent.click(within(block).getByRole('button', { name: 'Отмена' }));
    expect(within(block).queryByLabelText('Новое имя')).toBeNull();
    expect(listBodyProfiles()[0].name).toBe('Основной');
  });

  it('удаление активного профиля переключает на первый оставшийся; последний удалить нельзя', () => {
    render(<MeasurementsDiary entries={ENTRIES} />);
    const block = bodytrack();
    const input = within(block).getByLabelText('Новый профиль');
    fireEvent.change(input, { target: { value: 'Зал' } });
    fireEvent.click(within(block).getByRole('button', { name: '+ Профиль' }));
    fireEvent.click(within(block).getByRole('button', { name: 'Зал' }));
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_2');

    fireEvent.click(within(block).getByRole('button', { name: 'Удалить профиль' }));
    expect(listBodyProfiles().map((profile) => profile.name)).toEqual(['Я']);
    expect(within(block).getByRole('button', { name: 'Я' }).getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_1');
    expect(within(block).getByRole('button', { name: 'Удалить профиль' })).toBeDisabled();
    expect(screen.getByRole('list', { name: 'Записи замеров' })).toBeInTheDocument();
  });
});

describe('BodyTrack — конфигурируемые метрики тела', () => {
  it('показывает видимые метрики с последними значениями, производными и «—» без данных', () => {
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    const metrics = bodyMetrics();
    expect(visibleIds()).toEqual(BODY_METRICS.map((metric) => metric.id));

    const read = (id: string) => metrics.querySelector(`[data-metric-id="${id}"]`)?.textContent || '';
    expect(read('weightKg')).toContain('Вес');
    expect(read('weightKg')).toContain('80,2');
    expect(read('weightKg')).toContain('кг');
    expect(read('waistCm')).toContain('81');
    expect(read('hipsCm')).toContain('94');
    expect(read('chestCm')).toContain('99');
    expect(read('neckCm')).toContain('38');
    expect(read('armCm')).toContain('36');
    expect(read('thighCm')).toContain('57');
    expect(read('calfCm')).toContain('38,5');
    expect(read('bodyFatPct')).toContain('17,8');
    expect(read('bodyFatPct')).toContain('%');
    expect(read('fatMassKg')).toContain('14,3');
    expect(read('leanMassKg')).toContain('65,9');
    expect(read('bmi')).toContain('24,8');
    expect(localStorage.getItem(BODY_METRICS_CONFIG_KEY)).toBeNull();
  });

  it('пустые замеры: список метрик с «—» и пустые состояния', () => {
    render(<MeasurementsDiary entries={[]} />);
    const metrics = bodyMetrics();
    expect(within(metrics).getAllByText('Замеров для профиля пока нет').length).toBeGreaterThan(0);
    expect(screen.getByText('Замеров пока нет')).toBeInTheDocument();
    expect(visibleIds()).toEqual(BODY_METRICS.map((metric) => metric.id));
    for (const metric of BODY_METRICS) {
      expect(metrics.querySelector(`[data-metric-id="${metric.id}"]`)?.textContent).toContain('—');
    }
  });

  it('скрытие/показ метрики с aria-pressed сохраняется в localStorage между монтированиями, «Показать все»', () => {
    const first = render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    let metrics = bodyMetrics();
    const hideWaist = within(metrics).getByRole('button', { name: 'Скрыть метрику «Талия»' });
    expect(hideWaist.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(hideWaist);

    expect(visibleIds()).not.toContain('waistCm');
    let hiddenList = within(metrics).getByRole('list', { name: 'Скрытые метрики тела' });
    expect(hiddenList.querySelector('[data-metric-id="waistCm"]')).not.toBeNull();
    const showWaist = within(hiddenList).getByRole('button', { name: 'Показать метрику «Талия»' });
    expect(showWaist.getAttribute('aria-pressed')).toBe('false');
    expect((JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || '{}') as BodyMetricsConfig).hidden).toEqual([
      'waistCm',
    ]);

    fireEvent.click(within(metrics).getByRole('button', { name: 'Скрыть метрику «Голень»' }));
    expect((JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || '{}') as BodyMetricsConfig).hidden).toEqual([
      'waistCm',
      'calfCm',
    ]);

    first.unmount();
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    metrics = bodyMetrics();
    expect(visibleIds()).not.toContain('waistCm');
    expect(visibleIds()).not.toContain('calfCm');
    hiddenList = within(metrics).getByRole('list', { name: 'Скрытые метрики тела' });
    expect(hiddenList.querySelectorAll('[data-metric-id]')).toHaveLength(2);

    fireEvent.click(within(hiddenList).getByRole('button', { name: 'Показать метрику «Талия»' }));
    expect(visibleIds()).toContain('waistCm');
    expect(visibleIds()[1]).toBe('waistCm');
    expect((JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || '{}') as BodyMetricsConfig).hidden).toEqual([
      'calfCm',
    ]);

    fireEvent.click(within(metrics).getByRole('button', { name: 'Показать все' }));
    expect(within(metrics).queryByRole('list', { name: 'Скрытые метрики тела' })).toBeNull();
    expect(visibleIds()).toEqual(BODY_METRICS.map((metric) => metric.id));
    expect((JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || '{}') as BodyMetricsConfig).hidden).toEqual([]);
  });

  it('перестановка «Выше/Ниже» меняет порядок видимых метрик и сохраняет его', () => {
    const first = render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    const metrics = bodyMetrics();
    expect(within(metrics).getByRole('button', { name: 'Поднять метрику «Вес» выше' })).toBeDisabled();

    fireEvent.click(within(metrics).getByRole('button', { name: 'Опустить метрику «Вес» ниже' }));
    expect(visibleIds().slice(0, 2)).toEqual(['waistCm', 'weightKg']);
    expect(
      (JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || '{}') as BodyMetricsConfig).order.slice(0, 2),
    ).toEqual(['waistCm', 'weightKg']);

    fireEvent.click(within(metrics).getByRole('button', { name: 'Поднять метрику «Вес» выше' }));
    expect(visibleIds().slice(0, 2)).toEqual(['weightKg', 'waistCm']);
    expect(within(metrics).getByRole('button', { name: 'Поднять метрику «Вес» выше' })).toBeDisabled();

    first.unmount();
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);
    expect(visibleIds().slice(0, 2)).toEqual(['weightKg', 'waistCm']);
  });

  it('не даёт скрыть последнюю видимую метрику и очищает ошибку после действия', () => {
    const hiddenAllButWeight = BODY_METRICS.slice(1).map((metric) => metric.id);
    localStorage.setItem(
      BODY_METRICS_CONFIG_KEY,
      JSON.stringify({ order: BODY_METRICS.map((metric) => metric.id), hidden: hiddenAllButWeight }),
    );
    render(<MeasurementsDiary entries={ENTRIES} />);
    const metrics = bodyMetrics();
    expect(visibleIds()).toEqual(['weightKg']);

    fireEvent.click(within(metrics).getByRole('button', { name: 'Скрыть метрику «Вес»' }));
    expect(within(metrics).getByRole('alert').textContent).toBe('Должна остаться хотя бы одна видимая метрика');
    expect(visibleIds()).toEqual(['weightKg']);
    expect(
      (JSON.parse(localStorage.getItem(BODY_METRICS_CONFIG_KEY) || '{}') as BodyMetricsConfig).hidden,
    ).toHaveLength(hiddenAllButWeight.length);

    fireEvent.click(within(metrics).getByRole('button', { name: 'Показать все' }));
    expect(visibleIds()).toHaveLength(BODY_METRICS.length);
    expect(within(metrics).queryByRole('alert')).toBeNull();
  });
});
