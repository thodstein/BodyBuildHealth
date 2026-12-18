/**
 * cardiodiary-panel-undo-archive.test.tsx — undo панели дневника кардио:
 * снимок raw обоих ключей (live + архив), восстановление без дублей после
 * переполнения архива (CARDIO_LOG_CAP=500).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CardioDiaryPanel } from '../CardioDiaryPanel';
import {
  CARDIO_LOG_ARCHIVE_KEY,
  CARDIO_LOG_CAP,
  CARDIO_LOG_EVENT,
  CARDIO_LOG_KEY,
  loadCardioLog,
  type CardioLogEntry,
} from '../../../../engines/lms/cardio-diary.engine';

const makeDate = (offset: number): string => new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(0, 10);

const makeEntry = (id: string, date: string, over: Partial<CardioLogEntry> = {}): CardioLogEntry => ({
  id,
  date,
  type: 'zone2',
  durationMin: 30,
  completed: true,
  sport: 'run',
  source: 'manual',
  ...over,
});

const seedFullLog = () => {
  const live = Array.from({ length: CARDIO_LOG_CAP }, (_, i) =>
    makeEntry(`live-${i}`, makeDate(CARDIO_LOG_CAP - 1 - i), { calories: 200 }),
  );
  const archive = [makeEntry('arch-old', '2019-01-01', { calories: 150 })];
  localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify(live));
  localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify(archive));
  return { live, archive };
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('CardioDiaryPanel — undo с архивом', () => {
  it('добавление сверх лимита + undo возвращает оба ключа raw без дублей', () => {
    const { live, archive } = seedFullLog();
    render(<CardioDiaryPanel cycle={null} />);
    const beforeLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    const beforeArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);

    // Дата в будущем — новая запись точно вытесняет самую старую live-запись в архив.
    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2030-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Записать/ }));

    expect(loadCardioLog()).toHaveLength(CARDIO_LOG_CAP);
    const archiveAfterAdd = JSON.parse(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY) || '[]') as CardioLogEntry[];
    expect(archiveAfterAdd.some((e) => e.id === live[live.length - 1].id)).toBe(true);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).not.toBe(beforeArchiveRaw);

    fireEvent.click(screen.getByRole('button', { name: /Отменить последнее изменение/ }));

    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(beforeLiveRaw);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(beforeArchiveRaw);
    expect(screen.queryByRole('button', { name: /Отменить последнее изменение/ })).toBeNull();

    const liveAfter = JSON.parse(localStorage.getItem(CARDIO_LOG_KEY) || '[]') as CardioLogEntry[];
    const archiveAfter = JSON.parse(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY) || '[]') as CardioLogEntry[];
    expect(liveAfter).toEqual(live);
    expect(archiveAfter).toEqual(archive);
    const allIds = [...liveAfter, ...archiveAfter].map((e) => e.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('удаление + undo возвращает live и не теряет архив', () => {
    const { live, archive } = seedFullLog();
    render(<CardioDiaryPanel cycle={null} />);
    const beforeLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    const beforeArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);

    fireEvent.click(screen.getByLabelText(`Удалить ${live[0].date}`));
    expect(loadCardioLog()).toHaveLength(CARDIO_LOG_CAP - 1);
    fireEvent.click(screen.getByRole('button', { name: /Отменить последнее изменение/ }));

    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(beforeLiveRaw);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(beforeArchiveRaw);
    expect(loadCardioLog()).toHaveLength(CARDIO_LOG_CAP);
    expect(JSON.parse(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY) || '[]')).toEqual(archive);
  });

  it('undo после удаления возвращает оба ключа и шлёт CARDIO_LOG_EVENT', () => {
    const { live } = seedFullLog();
    const beforeLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    const beforeArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);
    render(<CardioDiaryPanel cycle={null} />);
    fireEvent.click(screen.getByLabelText(`Удалить ${live[0].date}`));
    expect(localStorage.getItem(CARDIO_LOG_KEY)).not.toBe(beforeLiveRaw);

    let events = 0;
    const onEvent = () => {
      events++;
    };
    window.addEventListener(CARDIO_LOG_EVENT, onEvent);
    try {
      fireEvent.click(screen.getByRole('button', { name: /Отменить последнее изменение/ }));
      expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(beforeLiveRaw);
      expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(beforeArchiveRaw);
      expect(events).toBe(1);
      expect(screen.getByText(/Отменено/)).toBeTruthy();
    } finally {
      window.removeEventListener(CARDIO_LOG_EVENT, onEvent);
    }
  });

  it('сбой записи undo: ключи откатываются к состоянию до undo, ошибка показана, события нет', () => {
    const { live } = seedFullLog();
    const beforeAddLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    const beforeAddArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);
    render(<CardioDiaryPanel cycle={null} />);
    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2030-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Записать/ }));
    const afterAddLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    const afterAddArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);
    expect(afterAddArchiveRaw).not.toBe(beforeAddArchiveRaw);

    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      // Падает только запись live-снимка undo; откат baseline-значений проходит.
      if (key === CARDIO_LOG_KEY && value === beforeAddLiveRaw) throw new Error('QuotaExceededError');
      realSetItem(key, value);
    });
    let events = 0;
    const onEvent = () => {
      events++;
    };
    window.addEventListener(CARDIO_LOG_EVENT, onEvent);
    try {
      fireEvent.click(screen.getByRole('button', { name: /Отменить последнее изменение/ }));
      expect(screen.getByText(/Не удалось отменить изменение/)).toBeTruthy();
      expect(screen.queryByText(/Отменено/)).toBeNull();
      expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(afterAddLiveRaw);
      expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(afterAddArchiveRaw);
      expect(events).toBe(0);
    } finally {
      window.removeEventListener(CARDIO_LOG_EVENT, onEvent);
      spy.mockRestore();
    }
    // После снятия сбоя undo остаётся доступным и доводит откат до конца.
    fireEvent.click(screen.getByRole('button', { name: /Отменить последнее изменение/ }));
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(beforeAddLiveRaw);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(beforeAddArchiveRaw);
    expect(loadCardioLog()).toHaveLength(live.length);
  });
});

describe('CardioDiaryPanel — quota при записи/удалении', () => {
  it('quota при добавлении: ошибка, без успеха/undo/события, журнал и родитель не тронуты', () => {
    const seed = [makeEntry('keep-1', '2026-01-10')];
    const seedRaw = JSON.stringify(seed);
    localStorage.setItem(CARDIO_LOG_KEY, seedRaw);
    const onLogChanged = vi.fn();
    let events = 0;
    const onEvent = () => {
      events++;
    };
    window.addEventListener(CARDIO_LOG_EVENT, onEvent);
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === CARDIO_LOG_KEY) throw new Error('QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      render(<CardioDiaryPanel cycle={null} onLogChanged={onLogChanged} />);
      fireEvent.click(screen.getByRole('button', { name: /Записать/ }));

      expect(screen.getByText(/Не удалось сохранить запись/)).toBeTruthy();
      expect(screen.queryByText(/Сессия записана/)).toBeNull();
      expect(screen.queryByRole('button', { name: /Отменить последнее изменение/ })).toBeNull();
      expect(events).toBe(0);
      expect(onLogChanged).not.toHaveBeenCalled();
      expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(seedRaw);
      expect(loadCardioLog()).toHaveLength(1);
      expect(screen.getByLabelText('Удалить 2026-01-10')).toBeTruthy();
    } finally {
      spy.mockRestore();
      window.removeEventListener(CARDIO_LOG_EVENT, onEvent);
    }
  });

  it('quota при удалении: ошибка, запись остаётся, без undo/события/родителя', () => {
    const seed = [makeEntry('keep-1', '2026-01-10')];
    const seedRaw = JSON.stringify(seed);
    localStorage.setItem(CARDIO_LOG_KEY, seedRaw);
    const onLogChanged = vi.fn();
    let events = 0;
    const onEvent = () => {
      events++;
    };
    window.addEventListener(CARDIO_LOG_EVENT, onEvent);
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === CARDIO_LOG_KEY) throw new Error('QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      render(<CardioDiaryPanel cycle={null} onLogChanged={onLogChanged} />);
      fireEvent.click(screen.getByLabelText('Удалить 2026-01-10'));

      expect(screen.getByText(/Не удалось удалить запись/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Отменить последнее изменение/ })).toBeNull();
      expect(events).toBe(0);
      expect(onLogChanged).not.toHaveBeenCalled();
      expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(seedRaw);
      expect(loadCardioLog()).toHaveLength(1);
      expect(screen.getByLabelText('Удалить 2026-01-10')).toBeTruthy();
    } finally {
      spy.mockRestore();
      window.removeEventListener(CARDIO_LOG_EVENT, onEvent);
    }
  });
});
