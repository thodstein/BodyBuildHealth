/**
 * sleep-diary-save.test.tsx — честность сохранения дневника сна:
 * - ошибка квоты не меняет state/undo и показывает ошибку через toastStore;
 * - история не режется до 365: лимит 2000, переполнение уходит в архив;
 * - очистка/удаление — app-диалог (не window.confirm);
 * - Android Back закрывает форму записи; звёзды качества — 44px hit area.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { SleepDiary, SLEEP_DIARY_ARCHIVE_KEY, SLEEP_DIARY_CAP, saveSleepEntries } from '../SleepDiary';
import { defaultGoals } from '../../../diary-helpers';
import { toastStore } from '../../../../../../core/toast';
import { runBackInterceptors } from '../../../../../../core/native-bridge';
import { localIsoDate } from '../../../../../../core/local-date';

const KEY = 'he_sleep_diary';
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

const makeEntries = (count: number) => {
  const start = new Date(2020, 0, 1);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start.getTime());
    d.setDate(start.getDate() + i);
    return sleepRow(localIsoDate(d));
  });
};

const collectToasts = () => {
  const toasts: { message: string; type?: string }[] = [];
  const unsub = toastStore.subscribe((t) => toasts.push({ message: t.message, type: t.type }));
  return { toasts, unsub };
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SleepDiary — квота и сохранение', () => {
  it('quota-ошибка: state/undo не меняются, показывается toastStore.error', async () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    renderDiary();
    const { toasts, unsub } = collectToasts();
    const originalSetItem = window.localStorage.setItem;
    const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === KEY) throw new DOMException('QuotaExceededError');
      return originalSetItem.call(window.localStorage, key, value);
    });

    fireEvent.click(screen.getByRole('button', { name: '+ Записать' }));
    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2026-12-11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(toasts.some((t) => t.message.includes('Не удалось сохранить дневник'))).toBe(true));
    expect(setSpy).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /↩/ })).toBeNull();
    unsub();
  });

  it('атомарность: overflow + quota на live-ключе — оба ключа остаются как были', () => {
    const prevLiveRaw = JSON.stringify([sleepRow('2026-12-10')]);
    const prevArchiveRaw = JSON.stringify([sleepRow('2019-01-01')]);
    localStorage.setItem(KEY, prevLiveRaw);
    localStorage.setItem(SLEEP_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const { toasts, unsub } = collectToasts();
    const originalSetItem = window.localStorage.setItem;
    const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === KEY) throw new DOMException('QuotaExceededError');
      return originalSetItem.call(window.localStorage, key, value);
    });

    // 2005 записей: 2000 live + 5 overflow — архив пишется первым, live падает по квоте.
    expect(saveSleepEntries(makeEntries(2005) as never)).toBe(false);
    expect(setSpy).toHaveBeenCalledWith(SLEEP_DIARY_ARCHIVE_KEY, expect.any(String));
    expect(localStorage.getItem(KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(SLEEP_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
    expect(toasts.some((t) => t.message.includes('Не удалось сохранить дневник'))).toBe(true);
    unsub();
  });

  it('read-only звёзды качества — span, не кнопки и не tabbable', () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow(localIsoDate(), { quality: 4 })]));
    renderDiary();
    expect(screen.queryByRole('button', { name: /Качество \d из 5/ })).toBeNull();
    const rating = screen.getByRole('img', { name: 'Качество 4 из 5' });
    expect(rating.querySelectorAll('button')).toHaveLength(0);
    const stars = Array.from(rating.querySelectorAll('span')).filter((el) => el.textContent === '★');
    expect(stars).toHaveLength(5);
    for (const star of stars) {
      expect(star.getAttribute('tabindex')).toBeNull();
    }
  });

  it('хранит историю больше 365 записей и архивирует переполнение свыше 2000', () => {
    expect(SLEEP_DIARY_CAP).toBe(2000);
    const entries400 = makeEntries(400);
    expect(saveSleepEntries(entries400 as never)).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(400);

    localStorage.clear();
    const entries = makeEntries(2005);
    expect(saveSleepEntries(entries as never)).toBe(true);
    const live = JSON.parse(localStorage.getItem(KEY) || '[]');
    expect(live).toHaveLength(2000);
    expect(live[0].date).toBe(entries[2004].date);
    const archive = JSON.parse(localStorage.getItem(SLEEP_DIARY_ARCHIVE_KEY) || '[]');
    expect(archive).toHaveLength(5);
    expect(archive.map((e: { date: string }) => e.date).sort()).toEqual(
      entries
        .slice(0, 5)
        .map((e) => e.date)
        .sort(),
    );
  });

  it('архив сна читается безопасно, показан счётчик; очистка чистит архив, undo возвращает его', async () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    const archive = [sleepRow('2019-01-01'), sleepRow('2019-01-02')];
    localStorage.setItem(SLEEP_DIARY_ARCHIVE_KEY, JSON.stringify(archive));
    renderDiary();
    const counter = document.querySelector('[data-sleep-archive-count]') as HTMLElement;
    expect(counter).not.toBeNull();
    expect(counter.getAttribute('data-sleep-archive-count')).toBe('2');

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0));
    expect(localStorage.getItem(SLEEP_DIARY_ARCHIVE_KEY)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /↩/ }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem(SLEEP_DIARY_ARCHIVE_KEY) || '[]')).toHaveLength(2);
  });

  it('битый архив сна не роняет дневник', () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    localStorage.setItem(SLEEP_DIARY_ARCHIVE_KEY, '{bad json');
    renderDiary();
    expect(document.querySelector('.sleep-window')).not.toBeNull();
    expect(document.querySelector('[data-sleep-archive-count]')).toBeNull();
  });

  it('очистка идёт через app-диалог, а не window.confirm', async () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderDiary();
    const { toasts, unsub } = collectToasts();

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    expect(screen.getByText(/Очистить дневник сна\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Очистить дневник сна\?/)).toBeNull());
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(toasts.some((t) => t.message.includes('Дневник очищен'))).toBe(true);
    unsub();
  });

  it('Android Back закрывает форму записи; звёзды имеют hit area 44px', () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '+ Записать' }));
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeTruthy();
    const star = screen.getByRole('button', { name: 'Качество 1 из 5' });
    expect(star.style.width).toBe('44px');
    expect(star.style.height).toBe('44px');
    expect(star.style.minWidth).toBe('44px');
    expect(star.style.minHeight).toBe('44px');

    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull();
  });
});
