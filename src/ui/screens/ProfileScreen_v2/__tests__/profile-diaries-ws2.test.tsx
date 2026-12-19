/**
 * profile-diaries-ws2.test.tsx — регрессии волны WS2:
 * 1) quota-сбой quick-add модалки и импорта виден через toastStore (без window.showToast),
 *    модалка/подтверждение остаются, state/undo не меняются;
 * 2) импорт: валидация + двухшаговое подтверждение без window.confirm, честные ошибки записи;
 * 3) экспорт: daily_metrics/архив/алерты/заметки отчёта и полное кардио (без капа 500);
 * 4) quick-jump скроллит контейнер .profile-body по data-diary;
 * 5) snackbar учитывает nav-height/safe-area и отступ под FAB;
 * 6) сброс — двухшаговый без window.confirm.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  outcome: 'saved' as string,
  calls: [] as { name: string; text: string; mime?: string }[],
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
      shareState.calls.push({ name, text, mime });
      return shareState.outcome;
    }),
    printHtmlApk: vi.fn(async () => 'saved'),
  };
});

import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { toastStore, type Toast } from '../../../../core/toast';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

let toasts: Toast[] = [];
let unsubToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shareState.outcome = 'saved';
  shareState.calls = [];
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  delete (window as any).showToast;
  toasts = [];
  unsubToasts = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsubToasts?.();
  unsubToasts = null;
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

const failSetItemForKey = (keyToFail: string) => {
  const orig = localStorage.setItem.bind(localStorage);
  const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === keyToFail) throw new Error('QuotaExceededError');
    orig(key, value);
  });
  return spy;
};

const openQuickAdd = (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
  const menu = screen.getByRole('group', { name: 'Быстрое добавление записи' });
  fireEvent.click(within(menu).getByRole('button', { name: label }));
};

const openDataAndChooseFile = (payload: unknown, fileName = 'diaries.json') => {
  render(<ProfileDiariesTab />);
  fireEvent.click(screen.getByText('Данные'));
  const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  const file = new File([typeof payload === 'string' ? payload : JSON.stringify(payload)], fileName, {
    type: 'application/json',
  });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};

describe('ProfileDiariesTab WS2 — quota-честность и toastStore', () => {
  it('сон: quota-сбой показывает ошибку в toastStore, модалка и ввод остаются, undo нет', async () => {
    render(<ProfileDiariesTab />);
    openQuickAdd('Сон');
    expect(screen.getByRole('dialog', { name: 'Запись сна' })).toBeTruthy();
    const hours = screen.getByDisplayValue('7.5') as HTMLInputElement;
    fireEvent.change(hours, { target: { value: '6' } });
    const spy = failSetItemForKey('he_sleep_diary');

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить запись/);
    expect(screen.getByRole('dialog', { name: 'Запись сна' })).toBeTruthy();
    expect((screen.getByDisplayValue('6') as HTMLInputElement).value).toBe('6');
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    expect(localStorage.getItem('he_sleep_diary')).toBeNull();
    spy.mockRestore();
  });

  it('здоровье: quota-сбой не двигает рутинг/state и показывает ошибку', async () => {
    render(<ProfileDiariesTab />);
    openQuickAdd('Здоровье');
    fireEvent.click(screen.getByRole('tab', { name: /Нейро/ }));
    fireEvent.click(screen.getByRole('button', { name: /Тревожность/ }));
    const spy = failSetItemForKey('he_health_diary');

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить запись/.test(t.message))).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Запись здоровья' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('he_health_diary') || '[]')).toEqual([]);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('snackbar: bottom учитывает nav-height/safe-area, right — отступ под FAB', async () => {
    render(<ProfileDiariesTab />);
    openQuickAdd('Кардио');
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('Кардио-сессия добавлена');
    expect(status.style.bottom).toContain('var(--nav-height, 68px)');
    expect(status.style.bottom).toContain('env(safe-area-inset-bottom, 0px)');
    expect(status.style.bottom).toContain('var(--tg-safe-bottom, 0px)');
    expect(status.style.right).toContain('64px');
  });
});

describe('ProfileDiariesTab WS2 — импорт: валидация, подтверждение, честный сбой', () => {
  it('битая структура отклоняется: ошибка в toastStore, подтверждения и записи нет', async () => {
    openDataAndChooseFile({ diaries: { he_sleep_diary: 'oops' } });
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toMatch(/должно быть массивом/);
    expect(screen.queryByRole('alertdialog', { name: 'Подтверждение импорта дневников' })).toBeNull();
    expect(localStorage.getItem('he_sleep_diary')).toBeNull();
  });

  it('quota-сбой импорта: откат, ошибка без успеха, данные не тронуты, подтверждение открыто', async () => {
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: '2020-01-01', hours: 7, quality: 4 }]));
    openDataAndChooseFile({
      diaries: {
        he_sleep_diary: [{ date: '2026-09-01', hours: 8, quality: 5 }],
        he_daily_metrics: [{ date: '2026-09-01', weightKg: 80 }],
      },
    });
    const confirmBtn = await screen.findByRole('button', { name: 'Импортировать' });
    const spy = failSetItemForKey('he_sleep_diary');
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    const messages = toasts.map((t) => t.message).join(' ');
    expect(messages).toMatch(/Импорт не выполнен/);
    expect(messages).toMatch(/сон/);
    expect(toasts.some((t) => /Дневники импортированы/.test(t.message))).toBe(false);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toEqual([
      { date: '2020-01-01', hours: 7, quality: 4 },
    ]);
    // Частичная запись daily_metrics откатана (транзакционность).
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    expect(screen.getByRole('alertdialog', { name: 'Подтверждение импорта дневников' })).toBeTruthy();
    spy.mockRestore();
  });

  it('импорт сна/АД не режет экспортированные массивы до 365 и переносит архив сна', async () => {
    const sleep = Array.from({ length: 450 }, (_, i) => ({
      date: `2024-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
      hours: 7,
      quality: 4,
      awakenings: 1,
      bedtime: '23:00',
      wakeTime: '06:00',
    }));
    const bp = Array.from({ length: 420 }, (_, i) => ({
      id: `bp${i}`,
      date: `2024-01-${String((i % 28) + 1).padStart(2, '0')}`,
      timestamp: 1700000000000 + i,
      systolic: 120,
      diastolic: 80,
      hr: 70,
    }));
    const sleepArchive = [
      { date: '2019-01-01', hours: 6, quality: 3, awakenings: 2, bedtime: '00:00', wakeTime: '06:00' },
    ];
    openDataAndChooseFile({
      diaries: {
        he_sleep_diary: sleep,
        he_sleep_diary_archive: sleepArchive,
        he_bp_diary: bp,
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(toasts.some((t) => /Дневники импортированы/.test(t.message))).toBe(true));
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(450);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary_archive') || '[]')).toEqual(sleepArchive);
    expect(JSON.parse(localStorage.getItem('he_bp_diary') || '[]')).toHaveLength(420);
  });

  it('успешный импорт пишет новые ключи и кардио целиком', async () => {
    const cardio = Array.from({ length: 520 }, (_, i) => ({
      id: `c${i}`,
      date: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`,
      durationMin: 30,
      completed: true,
    }));
    openDataAndChooseFile({
      diaries: {
        he_daily_metrics: [{ date: '2026-09-01', weightKg: 80 }],
        he_weight_log_archive: [{ date: '2020-01-01', weight: 70 }],
        he_bp_alerts_dismissed: ['crisis-2026-01-01'],
        he_comprehensive_report_notes: 'Заметка врачу',
        he_cardio_sessions: cardio,
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(toasts.some((t) => /Дневники импортированы/.test(t.message))).toBe(true));
    expect(JSON.parse(localStorage.getItem('he_daily_metrics') || '[]')).toEqual([
      { date: '2026-09-01', weightKg: 80 },
    ]);
    expect(JSON.parse(localStorage.getItem('he_weight_log_archive') || '[]')).toEqual([
      { date: '2020-01-01', weight: 70 },
    ]);
    expect(JSON.parse(localStorage.getItem('he_bp_alerts_dismissed') || '[]')).toEqual(['crisis-2026-01-01']);
    expect(localStorage.getItem('he_comprehensive_report_notes')).toBe('Заметка врачу');
    const storedCardio = JSON.parse(localStorage.getItem('he_cardio_sessions') || '[]');
    const storedCardioArchive = JSON.parse(localStorage.getItem('he_cardio_sessions_archive') || '[]');
    // Движок держит live ≤500, остальные 20 — в архиве (без молчаливой потери).
    expect(storedCardio).toHaveLength(500);
    expect(storedCardioArchive).toHaveLength(20);
    expect(storedCardio.length + storedCardioArchive.length).toBe(520);
  });
});

describe('ProfileDiariesTab WS2 — экспорт полный', () => {
  it('включает архив сна и честную подпись печати/HTML вместо PDF', async () => {
    localStorage.setItem(
      'he_sleep_diary_archive',
      JSON.stringify([
        { date: '2019-01-01', hours: 6, quality: 3, awakenings: 2, bedtime: '00:00', wakeTime: '06:00' },
      ]),
    );
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    expect(screen.getByRole('button', { name: /Печать \/ HTML \(PDF через печать\)/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Экспорт всех дневников \(PDF\)/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Экспорт всех дневников \(JSON\)/ }));

    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const exported = JSON.parse(shareState.calls[0].text);
    expect(exported.diaries.he_sleep_diary_archive).toEqual([
      { date: '2019-01-01', hours: 6, quality: 3, awakenings: 2, bedtime: '00:00', wakeTime: '06:00' },
    ]);
  });

  it('включает daily_metrics/архив/алерты/заметки и всё кардио без молчаливого капа 500', async () => {
    localStorage.setItem('he_daily_metrics', JSON.stringify([{ date: '2026-09-01', weightKg: 81 }]));
    localStorage.setItem('he_weight_log_archive', JSON.stringify([{ date: '2020-01-01', weight: 70 }]));
    localStorage.setItem('he_bp_alerts_dismissed', JSON.stringify(['high-2026-09-01']));
    localStorage.setItem('he_comprehensive_report_notes', 'Заметка врачу');
    const cardio = Array.from({ length: 600 }, (_, i) => ({
      id: `c${i}`,
      date: '2026-09-01',
      durationMin: 30,
      completed: true,
    }));
    localStorage.setItem('he_cardio_sessions', JSON.stringify(cardio));
    localStorage.setItem(
      'he_cardio_sessions_archive',
      JSON.stringify([{ id: 'old-c', date: '2020-01-01', durationMin: 20, completed: true }]),
    );
    localStorage.setItem(
      'he_bp_diary_archive',
      JSON.stringify([{ id: 'old-bp', date: '2020-01-01', systolic: 120, diastolic: 80 }]),
    );

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт всех дневников \(JSON\)/ }));

    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const exported = JSON.parse(shareState.calls[0].text);
    expect(exported.diaries.he_daily_metrics).toEqual([{ date: '2026-09-01', weightKg: 81 }]);
    expect(exported.diaries.he_weight_log_archive).toEqual([{ date: '2020-01-01', weight: 70 }]);
    expect(exported.diaries.he_bp_alerts_dismissed).toEqual(['high-2026-09-01']);
    expect(exported.diaries.he_comprehensive_report_notes).toBe('Заметка врачу');
    // Live нормализован до 500, остальные 100 + seeded архив ушли в архив — без потерь.
    expect(exported.diaries.he_cardio_sessions).toHaveLength(500);
    const cardioArchive = exported.diaries.he_cardio_sessions_archive as unknown[];
    expect(cardioArchive.length).toBeGreaterThanOrEqual(100);
    expect(500 + cardioArchive.length).toBe(601);
    expect(exported.diaries.he_bp_diary_archive).toHaveLength(1);
  });
});

describe('ProfileDiariesTab WS2 — quick-jump и сброс', () => {
  it('quick-jump скроллит .profile-body к карточке по data-diary', () => {
    const { container } = render(
      <div className="profile-body" style={{ overflowY: 'auto' }}>
        <ProfileDiariesTab />
      </div>,
    );
    const scroller = container.querySelector('.profile-body') as HTMLElement;
    const target = container.querySelector('[data-diary="sleep"]') as HTMLElement;
    expect(target).toBeTruthy();
    scroller.scrollTop = 100;
    const rect = (top: number) =>
      ({
        top,
        bottom: top + 100,
        left: 0,
        right: 300,
        width: 300,
        height: 100,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(rect(0));
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(rect(250));
    fireEvent.click(screen.getByRole('button', { name: 'Перейти к дневнику Сон' }));
    expect(scroller.scrollTop).toBe(338);
  });

  it('сброс: первый клик только раскрывает подтверждение, нативный confirm не вызывается', () => {
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: '2026-09-01', hours: 7, quality: 4 }]));
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
    expect(window.confirm).not.toHaveBeenCalled();
    const alert = screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' });
    expect(alert.hasAttribute('aria-modal')).toBe(false);
    expect(alert.getAttribute('aria-describedby')).toBeTruthy();
    const confirmBtn = screen.getByRole('button', { name: /Подтвердить сброс/ });
    const cancelBtn = screen.getByRole('button', { name: 'Отмена сброса' });
    expect(parseFloat(confirmBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(cancelBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1);
    fireEvent.click(cancelBtn);
    expect(screen.getByRole('button', { name: /Сбросить всё/ })).toBeTruthy();
    expect(window.confirm).not.toHaveBeenCalled();
  });
});

describe('ProfileDiariesTab WS2 — очистка цели веса не воскресает из stale state', () => {
  it('очистка в WeightDiary → закрытие → TodayCheckin без цели → повторное открытие не создаёт цель', async () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: 't1',
        role: 'user',
        settings: {
          personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 },
          training: {},
          goals: { targetWeight: 77, startWeight: 79.5, createdAt: '2026-12-01' },
        },
      }),
    );
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({
        sleepHours: 8,
        weightKg: 77,
        startWeight: 79.5,
        createdAt: '2026-12-01',
        systolicTarget: 120,
      }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -2), weight: 80 },
        { date: today, weight: 79.5 },
      ]),
    );
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть дневник Вес и замеры' }));
    const input = (await screen.findByLabelText('Целевой вес')) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('77.0'));

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    await waitFor(() => {
      const dg = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
      expect('weightKg' in dg).toBe(false);
      expect('startWeight' in dg).toBe(false);
      expect('createdAt' in dg).toBe(false);
    });
    const profileAfterClear = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect('targetWeight' in (profileAfterClear.settings.goals || {})).toBe(false);
    expect('startWeight' in (profileAfterClear.settings.goals || {})).toBe(false);

    // Закрытие дневника → TodayCheckin получает свежие цели и не видит stale target.
    fireEvent.click(screen.getByRole('button', { name: 'Назад к дневникам' }));
    await waitFor(() => expect(screen.queryByLabelText('Целевой вес')).toBeNull());
    await waitFor(() =>
      expect(document.querySelector('.pf-checkin-goal')?.textContent).toContain('Цель по весу не задана'),
    );

    // Повторное открытие не пересоздаёт цель из stale props родителя.
    fireEvent.click(screen.getByRole('button', { name: 'Открыть дневник Вес и замеры' }));
    const reopened = (await screen.findByLabelText('Целевой вес')) as HTMLInputElement;
    await waitFor(() => expect(reopened.value).toBe(''));
    await waitFor(() => {
      const after = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
      expect('weightKg' in after).toBe(false);
      expect('startWeight' in after).toBe(false);
      expect('createdAt' in after).toBe(false);
    });
    const profileReopened = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect('targetWeight' in (profileReopened.settings.goals || {})).toBe(false);
  });
});
