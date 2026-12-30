import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, fireEvent, cleanup, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    scheduleLocalNotificationAt: vi.fn(),
    cancelLocalNotification: vi.fn(),
  };
});

import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../../core/native-bridge';
import { WeeklyDigestCard } from '../WeeklyDigestCard';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import type { WorkoutLog } from '../../../../core/types';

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

afterEach(() => {
  cleanup();
  localStorage.removeItem('he_profile_v2');
  localStorage.removeItem('he_notify_prefs_v1');
  localStorage.removeItem('he_weekly_digest_pref_v1');
  localStorage.removeItem('he_weekly_digest_scheduled_v1');
  vi.mocked(scheduleLocalNotificationAt).mockReset();
  vi.mocked(cancelLocalNotification).mockReset();
  _resetProfileModuleStateForTests();
});

function mk(date: string, estimated1RM = 100): WorkoutLog {
  return {
    id: date,
    date,
    duration: 60,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${date}_ex`,
        date,
        exerciseId: 'bench',
        exerciseName: 'Жим штанги лёжа',
        sets: [{ weight: 80, reps: 8, rir: 2 }],
        totalVolume: 640,
        estimated1RM: estimated1RM,
        isCompound: true,
      },
    ] as any,
  };
}

describe('WeeklyDigestCard', () => {
  it('пустая неделя — честный текст и нет NaN', () => {
    const { container } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    expect(container.textContent).toContain('Неделя в цифрах');
    expect(container.textContent).toContain('Тренировки');
    expect(container.textContent).toContain('0/4');
    expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
    expect(container.querySelectorAll('[data-pl="weekly-digest"]').length).toBe(1);
    cleanup();
  });

  it('показывает тренировки, тоннаж, дельту, PR-прирост и открывает итоги', () => {
    const onOpen = vi.fn();
    const { container, getByRole } = render(
      <WeeklyDigestCard
        historyWorkouts={[mk('2026-12-08', 100), mk('2026-12-15', 105), mk('2026-12-17', 105)]}
        goalSessionsPerWeek={4}
        todayIso="2026-12-20"
        onOpenResults={onOpen}
      />,
    );
    expect(container.textContent).toContain('2/4');
    expect(container.textContent).toContain('Жим штанги лёжа: +5 кг e1RM');
    expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
    fireEvent.click(getByRole('button', { name: /Итоги/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('империал: тоннаж и прирост e1RM в lb с явными подписями, без кг', () => {
    seedProfile('imperial');
    const { container } = render(
      <WeeklyDigestCard
        historyWorkouts={[mk('2026-12-08', 100), mk('2026-12-15', 105), mk('2026-12-17', 105)]}
        goalSessionsPerWeek={4}
        todayIso="2026-12-20"
      />,
    );
    const text = container.textContent || '';
    // 1280 кг тоннажа → 2 822 lb; прирост e1RM 5 кг → +11 lb.
    expect(text).toContain('2 822 lb');
    expect(text).toContain('Жим штанги лёжа: +11 lb e1RM');
    expect(text).not.toContain('кг');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('империал: пустая неделя — честный 0 lb без выдуманных приростов', () => {
    seedProfile('imperial');
    const { container } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    const text = container.textContent || '';
    expect(text).toContain('0 lb');
    expect(text).toContain('0/4');
    expect(text).not.toContain('e1RM');
    expect(text).not.toContain('PR');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe('WeeklyDigestCard — напоминание и тихие часы', () => {
  it('напоминание: понедельник 09:00 ставится и сохраняется в he_weekly_digest_scheduled_v1', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(true);
    localStorage.setItem('he_weekly_digest_pref_v1', JSON.stringify({ enabled: true }));
    render(<WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />);
    await waitFor(() => expect(scheduleLocalNotificationAt).toHaveBeenCalledTimes(1));
    const call = vi.mocked(scheduleLocalNotificationAt).mock.calls[0];
    expect(call[0]).toBe(8905);
    expect(call[1]).toBe('Неделя в цифрах');
    const at = new Date(call[3]);
    expect(at.getDay()).toBe(1);
    expect(at.getHours()).toBe(9);
    expect(at.getMinutes()).toBe(0);
    await waitFor(() => expect(localStorage.getItem('he_weekly_digest_scheduled_v1')).toBe(String(call[3])));
    await waitFor(() => expect(screen.getByRole('button', { name: /Напомним пн 09:00/ })).toBeInTheDocument());
  });

  it('тихие часы: 09:00 в окне 08:00–10:00 сдвигается на 10:00 понедельника', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(true);
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({
        version: 1,
        notes: false,
        tasks: false,
        quietEnabled: true,
        quietStart: '08:00',
        quietEnd: '10:00',
      }),
    );
    localStorage.setItem('he_weekly_digest_pref_v1', JSON.stringify({ enabled: true }));
    const { getByRole } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    await waitFor(() => expect(scheduleLocalNotificationAt).toHaveBeenCalledTimes(1));
    const atMs = vi.mocked(scheduleLocalNotificationAt).mock.calls[0][3];
    const d = new Date(atMs);
    expect(d.getDay()).toBe(1);
    expect(d.getHours()).toBe(10);
    expect(d.getMinutes()).toBe(0);
    await waitFor(() => expect(localStorage.getItem('he_weekly_digest_scheduled_v1')).toBe(String(atMs)));
    expect(getByRole('button', { name: /Напомним пн 10:00/ })).toBeInTheDocument();
  });

  it('включение кнопкой учитывает тихие часы: сообщение и сохранённое время — 10:00', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(true);
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({
        version: 1,
        notes: false,
        tasks: false,
        quietEnabled: true,
        quietStart: '08:00',
        quietEnd: '10:00',
      }),
    );
    const { getByRole } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    fireEvent.click(getByRole('button', { name: /Напомнить пн 10:00/ }));
    await waitFor(() => expect(screen.getByText('Напомним пн 10:00')).toBeInTheDocument());
    const atMs = vi.mocked(scheduleLocalNotificationAt).mock.calls[0][3];
    expect(new Date(atMs).getHours()).toBe(10);
    expect(localStorage.getItem('he_weekly_digest_pref_v1')).toBe(JSON.stringify({ enabled: true }));
    await waitFor(() => expect(localStorage.getItem('he_weekly_digest_scheduled_v1')).toBe(String(atMs)));
    await waitFor(() => expect(getByRole('button', { name: /Напомним пн 10:00/ })).toBeInTheDocument());
  });

  it('сдвиг из тихих часов на следующие сутки: подпись и сообщение по фактическому дню (вт 08:00, не «пн»)', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(true);
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({
        version: 1,
        notes: false,
        tasks: false,
        quietEnabled: true,
        quietStart: '09:00',
        quietEnd: '08:00',
      }),
    );
    const { getByRole } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    const btn = getByRole('button', { name: /Напомнить вт 08:00/ });
    expect(btn.textContent).not.toContain('пн');
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByText('Напомним вт 08:00')).toBeInTheDocument());
    const at = new Date(vi.mocked(scheduleLocalNotificationAt).mock.calls[0][3]);
    expect(at.getDay()).toBe(2);
    expect(at.getHours()).toBe(8);
    expect(at.getMinutes()).toBe(0);
    await waitFor(() => expect(getByRole('button', { name: /Напомним вт 08:00/ })).toBeInTheDocument());
  });

  it('изменение he_notify_prefs_v1 + storage-событие перезапускает эффект с новым временем', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(true);
    localStorage.setItem('he_weekly_digest_pref_v1', JSON.stringify({ enabled: true }));
    const { getByRole } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    await waitFor(() => expect(scheduleLocalNotificationAt).toHaveBeenCalledTimes(1));
    const firstMs = vi.mocked(scheduleLocalNotificationAt).mock.calls[0][3];
    expect(new Date(firstMs).getHours()).toBe(9);
    await waitFor(() => expect(getByRole('button', { name: /Напомним пн 09:00/ })).toBeInTheDocument());

    act(() => {
      localStorage.setItem(
        'he_notify_prefs_v1',
        JSON.stringify({
          version: 1,
          notes: false,
          tasks: false,
          quietEnabled: true,
          quietStart: '08:00',
          quietEnd: '10:00',
        }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_notify_prefs_v1' }));
    });

    await waitFor(() => expect(scheduleLocalNotificationAt).toHaveBeenCalledTimes(2));
    const secondMs = vi.mocked(scheduleLocalNotificationAt).mock.calls[1][3];
    expect(secondMs).not.toBe(firstMs);
    const d = new Date(secondMs);
    expect(d.getDay()).toBe(1);
    expect(d.getHours()).toBe(10);
    expect(d.getMinutes()).toBe(0);
    await waitFor(() => expect(getByRole('button', { name: /Напомним пн 10:00/ })).toBeInTheDocument());
  });

  it('web/отказ: при schedule=false честное сообщение и преф не сохраняется', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(false);
    const { getByRole } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    fireEvent.click(getByRole('button', { name: /Напомнить/ }));
    await waitFor(() =>
      expect(screen.getByText('Не удалось поставить — напоминания доступны в APK')).toBeInTheDocument(),
    );
    expect(localStorage.getItem('he_weekly_digest_pref_v1')).toBeNull();
    expect(localStorage.getItem('he_weekly_digest_scheduled_v1')).toBeNull();
  });
});
