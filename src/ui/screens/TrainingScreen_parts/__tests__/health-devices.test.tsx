/**
 * health-devices.test.tsx — раздел «Устройства» студии «Здоровье» (HS-волна 2, W1+W3):
 * мост/синк, карточки метрик и спарклайны, сон/HRV-база, импорт файлов и сохранение
 * в журнал кардио, обновление по he-wearable-updated/storage.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import React from 'react';
import { StudioHealthDevicesSection } from '../StudioHealthDevicesSection';
import {
  WEARABLE_DAILY_KEY,
  WEARABLE_HISTORY_KEY,
  WEARABLE_UPDATED_EVENT,
} from '../../../../core/health-telemetry-bridge';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { BP_DIARY_KEY, SLEEP_DIARY_KEY } from '../../../../engines/studios/health-devices.engine';
import { CARDIO_LOG_KEY } from '../../../../engines/lms/cardio-diary.engine';

function ruDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

const CSV = 'date,duration,distance,hr,calories,type\n2026-12-29,45,8.2,142,430,run\n2026-12-30,30,,120,210,walk';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('StudioHealthDevicesSection — пустое хранилище', () => {
  it('честный статус моста, EmptyState метрик, карточки базы без данных, поле импорта', () => {
    const { container } = render(<StudioHealthDevicesSection />);
    expect(container.querySelector('.health-devices')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Устройства');

    const text = container.textContent || '';
    expect(text).toContain('Подключение и синхронизация');
    expect(text).toContain('Метрики');
    expect(text).toContain('Сон и HRV база');
    expect(text).toContain('Импорт файлов');
    expect(text).toContain('Веб / Telegram');
    expect(text).toContain('Веб/Telegram режим');
    expect(text).toContain('Синхронизаций ещё не было');
    expect(text).toContain('Данных носимого ещё нет');

    const hrvCard = container.querySelector('[data-baseline="hrv"]') as HTMLElement;
    const sleepCard = container.querySelector('[data-baseline="sleep"]') as HTMLElement;
    expect(hrvCard).toBeTruthy();
    expect(sleepCard).toBeTruthy();
    expect(hrvCard.textContent).toContain('Нет замеров');
    expect(hrvCard.textContent).toContain('нет данных');
    expect(hrvCard.textContent).not.toContain('NaN');
    expect(sleepCard.textContent).toContain('Нет записей сна');
    expect(sleepCard.textContent).toContain('8 ч (ориентир)');
    expect(sleepCard.textContent).toContain('нет данных');

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('accept')).toBe('.fit,.tcx,.gpx,.csv,.json,.zip,.xml');
    expect(screen.getByRole('button', { name: 'Синхронизировать' })).toBeTruthy();
    expect(container.querySelector('[data-devices-status="sync"]')).toBeNull();
  });

  it('кнопка «Синхронизировать» в jsdom не падает и показывает результат в role=status', async () => {
    const { container } = render(<StudioHealthDevicesSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Синхронизировать' }));
    await waitFor(() => expect(container.querySelector('[data-devices-status="sync"]')).toBeTruthy());
    const status = container.querySelector('[data-devices-status="sync"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent || '').toContain('Веб/Telegram режим');
    expect(screen.getByRole('button', { name: 'Синхронизировать' })).toBeTruthy();
  });

  it('onOpenSection вызывается с «pulse» по кнопке перехода к Пульту', () => {
    const onOpenSection = vi.fn();
    render(<StudioHealthDevicesSection onOpenSection={onOpenSection} />);
    fireEvent.click(screen.getByRole('button', { name: /Пульту здоровья/ }));
    expect(onOpenSection).toHaveBeenCalledWith('pulse');
  });
});

describe('StudioHealthDevicesSection — заполненные данные', () => {
  it('карточки метрик, спарклайны и W3-карточки считают реальные значения', () => {
    const today = localIsoDate();
    const d1 = shiftIsoDate(today, -1);
    const d2 = shiftIsoDate(today, -2);

    localStorage.setItem(
      WEARABLE_HISTORY_KEY,
      JSON.stringify([
        { date: d2, morningHRV: 60, restingHR: 57, sleepHours: 7.2, steps: 8000, source: 'health_connect' },
        { date: d1, morningHRV: 62, restingHR: 56, sleepHours: 7.6, steps: 9100, source: 'health_connect' },
      ]),
    );
    localStorage.setItem(
      WEARABLE_DAILY_KEY,
      JSON.stringify({
        date: today,
        morningHRV: 48,
        restingHR: 58,
        sleepHours: 7.6,
        steps: 8450,
        source: 'health_connect',
        syncedAt: `${today}T07:30:00.000Z`,
      }),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.1 }]));
    localStorage.setItem(BP_DIARY_KEY, JSON.stringify([{ date: today, systolic: 122, diastolic: 79 }]));
    localStorage.setItem(
      SLEEP_DIARY_KEY,
      JSON.stringify([
        { date: d1, hours: 7.2, bedtime: '23:00', wakeTime: '07:00' },
        { date: today, hours: 7.6, bedtime: '23:00', wakeTime: '07:00' },
      ]),
    );
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 7.5 }));

    const { container } = render(<StudioHealthDevicesSection />);
    const tile = (id: string) => container.querySelector(`[data-metric="${id}"]`) as HTMLElement;

    // W1: сон/HRV/пульс/шаги/АД/вес — значения из реальных источников
    expect(tile('sleep').textContent).toContain('7.6');
    expect(tile('sleep').textContent).toContain('Health Connect');
    expect(tile('sleep').textContent).toContain(ruDate(today));
    expect(tile('sleep').textContent).toContain('получено');

    expect(tile('hrv').textContent).toContain('48');
    expect(tile('hrv').textContent).toContain('мс');
    expect(tile('hrv').textContent).toContain('личная база: 57 мс');
    expect(tile('hrv').textContent).toContain('-15.8%');
    expect(tile('hrv').textContent).toContain('отклонение от базы');

    expect(tile('rhr').textContent).toContain('58');
    expect(tile('rhr').textContent).toContain('уд/мин');
    expect(tile('steps').textContent).toContain('8450');
    expect(tile('bp').textContent).toContain('122/79');
    expect(tile('bp').textContent).toContain('Дневник давления');
    expect(tile('weight').textContent).toContain('82.1');
    expect(tile('weight').textContent).toContain('кг');
    expect(tile('weight').textContent).toContain('Дневник веса');

    // спарклайн — inline SVG polyline для носимых метрик, без библиотек
    const hrvSpark = tile('hrv').querySelector('svg.health-devices-spark');
    expect(hrvSpark).toBeTruthy();
    const polyline = hrvSpark!.querySelector('polyline');
    expect(polyline).toBeTruthy();
    expect((polyline!.getAttribute('points') || '').split(' ').length).toBe(3);
    expect(hrvSpark!.getAttribute('aria-label')).toContain('HRV утром, 14 дней');
    expect(tile('sleep').querySelector('svg.health-devices-spark polyline')).toBeTruthy();
    expect(tile('weight').querySelector('svg.health-devices-spark')).toBeNull();

    // предупреждение о флаге HRV (не диагноз)
    expect(container.textContent).toContain('не диагноз');

    // W3: HRV-база (усечённое среднее [48,60,62] → 57; 48 vs 57 = -15.8%)
    const hrvCard = container.querySelector('[data-baseline="hrv"]') as HTMLElement;
    expect(hrvCard.textContent).toContain('57 мс');
    expect(hrvCard.textContent).toContain('48 мс');
    expect(hrvCard.textContent).toContain('-15.8%');
    expect(hrvCard.textContent).toContain('отклонение');
    expect(hrvCard.textContent).toContain('Снижение более чем на 15%');

    // W3: сон-база (цель 7.5 ч из he_sleep_goals; avg 7.4; эффективность 92.5; долг 0.3)
    const sleepCard = container.querySelector('[data-baseline="sleep"]') as HTMLElement;
    expect(sleepCard.textContent).toContain('Цель сна');
    expect(sleepCard.textContent).toContain('7.5 ч');
    expect(sleepCard.textContent).toContain('7.4 ч');
    expect(sleepCard.textContent).toContain('92.5 %');
    expect(sleepCard.textContent).toContain('0.3 ч');
    expect(sleepCard.textContent).toContain('σ отбоя 0 мин');

    // последний синк и источник
    expect(container.textContent).toContain('Последняя синхронизация:');
    expect(container.textContent).toContain('источник: Health Connect');
  });

  it('события he-wearable-updated и storage перечитывают данные', () => {
    const { container } = render(<StudioHealthDevicesSection />);
    expect(container.textContent).toContain('Данных носимого ещё нет');

    const today = localIsoDate();
    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: today, steps: 7777, source: 'health_connect' }));
    act(() => {
      window.dispatchEvent(new Event(WEARABLE_UPDATED_EVENT));
    });
    expect(container.querySelector('[data-metric="steps"]')?.textContent).toContain('7777');

    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: today, steps: 8888, source: 'health_connect' }));
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });
    expect(container.querySelector('[data-metric="steps"]')?.textContent).toContain('8888');
  });
});

describe('StudioHealthDevicesSection — импорт файлов', () => {
  it('CSV разбирается, показывает итог и сохраняется в журнал кардио; повтор пропускает дубликаты', async () => {
    const { container } = render(<StudioHealthDevicesSection />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [new File([CSV], 'cardio.csv', { type: 'text/csv' })] } });
    await waitFor(() => expect(container.querySelector('.health-devices-import-preview')).toBeTruthy(), {
      timeout: 5000,
    });
    const preview = container.querySelector('.health-devices-import-preview') as HTMLElement;
    expect(preview.textContent).toContain('cardio.csv');
    expect(preview.textContent).toContain('Формат: CSV');
    expect(preview.textContent).toContain('29.12.2026');
    expect(preview.textContent).toContain('30.12.2026');
    expect(preview.textContent).toContain('75');
    expect(preview.textContent).toContain('640');
    expect(container.querySelector('[data-devices-status="import"]')?.textContent).toContain('Файл разобран');

    fireEvent.click(screen.getByRole('button', { name: 'Импортировать в дневник кардио' }));
    await waitFor(() => expect(container.querySelector('.health-devices-import-preview')).toBeNull());
    const stored = JSON.parse(localStorage.getItem(CARDIO_LOG_KEY) || '[]') as unknown[];
    expect(stored.length).toBe(2);
    expect(container.querySelector('[data-devices-status="import"]')?.textContent).toContain(
      'Импортировано в дневник кардио: 2',
    );

    fireEvent.change(input, { target: { files: [new File([CSV], 'cardio.csv', { type: 'text/csv' })] } });
    await waitFor(() => expect(container.querySelector('.health-devices-import-preview')).toBeTruthy(), {
      timeout: 5000,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать в дневник кардио' }));
    await waitFor(() =>
      expect(container.querySelector('[data-devices-status="import"]')?.textContent).toContain('Новых записей нет'),
    );
    expect(JSON.parse(localStorage.getItem(CARDIO_LOG_KEY) || '[]').length).toBe(2);
  });

  it('пустой и нераспознанный файл дают понятный текст ошибки, без превью', async () => {
    const { container } = render(<StudioHealthDevicesSection />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [new File([], 'empty.csv', { type: 'text/csv' })] } });
    await waitFor(() => expect(container.querySelector('[data-devices-status="import"]')).toBeTruthy());
    expect(container.querySelector('[data-devices-status="import"]')?.textContent).toContain('Файл пуст');

    fireEvent.change(input, { target: { files: [new File(['foo'], 'bad.csv', { type: 'text/csv' })] } });
    await waitFor(
      () =>
        expect(container.querySelector('[data-devices-status="import"]')?.textContent).toContain('Импорт не удался'),
      { timeout: 5000 },
    );
    expect(container.querySelector('.health-devices-import-preview')).toBeNull();
  });
});
