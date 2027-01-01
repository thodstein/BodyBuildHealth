/**
 * sleep-diary-d14.test.tsx — D-14: окно пробуждения (эвристика 90-мин циклов)
 * и импорт Whoop CSV в дневнике сна (предпросмотр, честные ошибки, запись в носимые).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SleepDiary } from '../SleepDiary';
import { defaultGoals } from '../../../diary-helpers';
import { localIsoDate } from '../../../../../../core/local-date';

const SLEEP_KEY = 'he_sleep_diary';
const GOALS_KEY = 'he_sleep_goals';
const HISTORY_KEY = 'he_wearable_history_v1';
const DAILY_KEY = 'he_wearable_daily';
const noop = () => {};

const sleepRow = (date: string, over: Record<string, unknown> = {}) => ({
  date,
  hours: 7.5,
  quality: 4,
  awakenings: 1,
  bedtime: '23:00',
  wakeTime: '07:00',
  notes: '',
  latency: 20,
  caffeineCutoff: '14:00',
  alcohol: false,
  screenTime: 30,
  stressLevel: 5,
  exerciseTiming: '',
  ...over,
});

const renderDiary = () =>
  render(<SleepDiary open onClose={noop} diaryKey="sleep" goals={defaultGoals()} onDataChange={noop} />);

const SLEEP_CSV = [
  'Date,Sleep Onset,Wake Onset,Asleep Duration,REM Duration,Deep (SWS) Duration,Light Sleep Duration,Awake Duration',
  '2026-01-10,2026-01-09 23:15:00,2026-01-10 07:05:00,7:30:00,1:45:00,1:20:00,4:25:00,0:20:00',
  '2026-01-11,2026-01-10 23:40:00,2026-01-11 07:00:00,7:05:00,1:30:00,1:10:00,4:25:00,0:15:00',
].join('\n');

const RECOVERY_CSV = [
  'Date,Recovery,HRV (ms),RHR (bpm)',
  '2026-01-10,72%,45 ms,58 bpm',
  '2026-01-11,64,48,55',
  '2026-01-12,81 %,52 ms,54 bpm',
].join('\n');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SleepDiary — окно пробуждения (эвристика 90-мин циклов)', () => {
  it('показывает окно 06:30–07:00 и границу цикла при сегодняшней записи 23:00–07:00', () => {
    localStorage.setItem(
      SLEEP_KEY,
      JSON.stringify([sleepRow(localIsoDate(), { bedtime: '23:00', wakeTime: '07:00' })]),
    );
    renderDiary();
    const el = document.querySelector('[data-sleep-wake-window]') as HTMLElement | null;
    expect(el).not.toBeNull();
    expect(el!.textContent).toContain('Окно пробуждения: 06:30–07:00 (эвристика 90-мин циклов)');
    expect(el!.textContent).toContain('граница цикла 06:30 (5 цикл.)');
    expect(el!.getAttribute('title')).toContain('не медицинская рекомендация');
  });

  it('цель времени подъёма из he_sleep_goals приоритетнее времени записи (07:15 → окно 06:45–07:15)', () => {
    localStorage.setItem(GOALS_KEY, JSON.stringify({ targetWakeTime: '07:15' }));
    localStorage.setItem(
      SLEEP_KEY,
      JSON.stringify([sleepRow(localIsoDate(), { bedtime: '23:00', wakeTime: '07:00' })]),
    );
    renderDiary();
    const el = document.querySelector('[data-sleep-wake-window]') as HTMLElement | null;
    expect(el).not.toBeNull();
    expect(el!.textContent).toContain('Окно пробуждения: 06:45–07:15 (эвристика 90-мин циклов)');
    expect(el!.textContent).not.toContain('граница цикла');
  });

  it('пусто → окна нет, в целях честная подсказка; задание цели показывает окно и сохраняется', () => {
    renderDiary();
    expect(document.querySelector('[data-sleep-wake-window]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Настроить' }));
    expect(screen.getByText(/Укажите время подъёма/)).toBeTruthy();
    const input = screen.getByLabelText('Время подъёма (цель)');
    fireEvent.change(input, { target: { value: '07:00' } });
    const goalWindow = document.querySelector('[data-sleep-goal-wake-window]') as HTMLElement | null;
    expect(goalWindow).not.toBeNull();
    expect(goalWindow!.textContent).toContain('Окно пробуждения: 06:30–07:00 (эвристика 90-мин циклов)');
    expect(JSON.parse(localStorage.getItem(GOALS_KEY) || '{}').targetWakeTime).toBe('07:00');
  });
});

describe('SleepDiary — импорт Whoop CSV', () => {
  it('предпросмотр сон+восстановление, диапазон дат, применение в he_wearable_history_v1 без потери существующего', async () => {
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([{ date: '2026-01-05', morningHRV: 55, steps: 9000, source: 'health_connect' }]),
    );
    renderDiary();
    const input = document.querySelector('input[data-sleep-whoop-input]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.type).toBe('file');
    expect(input!.accept).toContain('.csv');
    expect(screen.getByRole('button', { name: 'Импорт Whoop CSV' })).toBeTruthy();

    fireEvent.change(input!, {
      target: {
        files: [
          new File([SLEEP_CSV], 'sleeps.csv', { type: 'text/csv' }),
          new File([RECOVERY_CSV], 'recovery.csv', { type: 'text/csv' }),
        ],
      },
    });
    await waitFor(() => expect(document.querySelector('[data-sleep-whoop-preview]')).not.toBeNull());
    const preview = document.querySelector('[data-sleep-whoop-preview]') as HTMLElement;
    expect(preview.textContent).toContain('sleeps.csv (сон)');
    expect(preview.textContent).toContain('recovery.csv (восстановление)');
    expect(preview.textContent).toContain('Валидных записей: 3 из 5 строк');
    expect(preview.textContent).toContain('диапазон: 2026-01-10 — 2026-01-12');
    expect(localStorage.getItem(HISTORY_KEY)).toContain('2026-01-05');

    fireEvent.click(screen.getByRole('button', { name: 'Применить импорт' }));
    await waitFor(() => expect(document.querySelector('[data-sleep-whoop-preview]')).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('Whoop CSV импортирован');
    expect(screen.getByRole('status').textContent).toContain('2026-01-10 — 2026-01-12');

    const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') as Array<Record<string, unknown>>;
    expect(history.map((r) => r.date)).toEqual(['2026-01-05', '2026-01-10', '2026-01-11', '2026-01-12']);
    expect(history[0]).toMatchObject({ date: '2026-01-05', morningHRV: 55, steps: 9000, source: 'health_connect' });
    expect(history[1]).toMatchObject({
      date: '2026-01-10',
      morningHRV: 45,
      restingHR: 58,
      sleepHours: 7.5,
      source: 'garmin_import',
    });
    expect(history[1].whoop).toMatchObject({
      asleepMin: 450,
      remMin: 105,
      deepMin: 80,
      lightMin: 265,
      awakeMin: 20,
      recoveryPct: 72,
      hrvMs: 45,
      rhrBpm: 58,
    });
    expect(history[3]).toMatchObject({ date: '2026-01-12', morningHRV: 52, restingHR: 54 });
    expect(history[3].whoop).toMatchObject({ recoveryPct: 81 });

    const daily = JSON.parse(localStorage.getItem(DAILY_KEY) || '{}') as Record<string, unknown>;
    expect(daily).toMatchObject({ date: '2026-01-12', morningHRV: 52, restingHR: 54, hrvBaseline: 50 });
    expect(typeof daily.syncedAt).toBe('string');
  });

  it('не тот CSV → честная ошибка в alert, хранилище не трогается', async () => {
    renderDiary();
    const input = document.querySelector('input[data-sleep-whoop-input]') as HTMLInputElement | null;
    fireEvent.change(input!, {
      target: { files: [new File(['a,b\n1,2'], 'not-whoop.csv', { type: 'text/csv' })] },
    });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Не удалось распознать CSV Whoop');
    expect(document.querySelector('[data-sleep-whoop-preview]')).toBeNull();
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(localStorage.getItem(DAILY_KEY)).toBeNull();
  });

  it('пустой файл → сообщение о пустом CSV, без записи', async () => {
    renderDiary();
    const input = document.querySelector('input[data-sleep-whoop-input]') as HTMLInputElement | null;
    fireEvent.change(input!, { target: { files: [new File([''], 'empty.csv', { type: 'text/csv' })] } });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Файл Whoop пуст');
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
  });

  it('битые строки не роняют импорт: предпросмотр показывает счётчик пропущенных', async () => {
    const csv = ['Date,Recovery,HRV (ms),RHR (bpm)', 'not-a-date,70,40,55', '2026-02-01,72,46,57'].join('\n');
    renderDiary();
    const input = document.querySelector('input[data-sleep-whoop-input]') as HTMLInputElement | null;
    fireEvent.change(input!, { target: { files: [new File([csv], 'recovery.csv', { type: 'text/csv' })] } });
    await waitFor(() => expect(document.querySelector('[data-sleep-whoop-preview]')).not.toBeNull());
    const preview = document.querySelector('[data-sleep-whoop-preview]') as HTMLElement;
    expect(preview.textContent).toContain('Валидных записей: 1');
    expect(preview.textContent).toContain('пропущено: 1');
  });
});
