/**
 * cardio-diary-archive.test.ts — архив переполнения кардио-журнала:
 * live хранит 500 новейших сессий, старшие уходят в he_cardio_sessions_archive
 * (merge + dedupe, DESC), запись атомарная с откатом обоих ключей при quota,
 * очистка чистит live+архив, чтение нормализует legacy live >500.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CARDIO_LOG_KEY,
  CARDIO_LOG_ARCHIVE_KEY,
  CARDIO_LOG_CAP,
  loadCardioLog,
  getCardioLogArchived,
  saveCardioLogEntryChecked,
  removeCardioLogEntryChecked,
  clearCardioLog,
  clearCardioLogChecked,
  replaceCardioLogChecked,
  importCardioEntriesChecked,
  type CardioLogEntry,
} from '../cardio-diary.engine';

const makeDate = (offset: number): string => new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(0, 10);

const makeEntry = (i: number, over: Partial<CardioLogEntry> = {}): CardioLogEntry => ({
  id: `e${i}`,
  date: makeDate(i),
  type: 'zone2',
  durationMin: 30,
  distanceKm: 5,
  completed: true,
  ...over,
});

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('cardio diary — архив переполнения', () => {
  it('read normalization: raw live >500 → live 500 новейших, overflow старших в архив (merge, без дублей)', () => {
    const entries = Array.from({ length: 505 }, (_, i) => makeEntry(i));
    const oldArchive = makeEntry(999, { id: 'arch-old', date: '2019-01-01' });
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify(entries));
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([oldArchive]));

    const live = loadCardioLog();
    expect(live).toHaveLength(CARDIO_LOG_CAP);
    expect(live[0].id).toBe('e504');
    expect(live[live.length - 1].id).toBe('e5');

    const archive = getCardioLogArchived();
    expect(archive).toHaveLength(6);
    expect(archive.slice(0, 5).map((e) => e.id)).toEqual(['e4', 'e3', 'e2', 'e1', 'e0']);
    expect(archive[5].id).toBe('arch-old');

    expect((JSON.parse(localStorage.getItem(CARDIO_LOG_KEY) || '[]') as unknown[]).length).toBe(CARDIO_LOG_CAP);
    expect((JSON.parse(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY) || '[]') as unknown[]).length).toBe(6);
    expect(new Set([...live, ...archive].map((e) => e.id)).size).toBe(506);

    // Повторное чтение не плодит дубли в архиве.
    expect(loadCardioLog()).toHaveLength(CARDIO_LOG_CAP);
    expect(getCardioLogArchived()).toHaveLength(6);
  });

  it('save сверх лимита: live — 500 новейших, вытесненная старейшая вливается в существующий архив', () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify(Array.from({ length: 500 }, (_, i) => makeEntry(i + 1))));
    const oldArchive = makeEntry(999, { id: 'arch-old', date: '2019-01-01' });
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([oldArchive]));

    const fresh = makeEntry(1000, { id: 'fresh', date: '2030-01-01' });
    const live = saveCardioLogEntryChecked(fresh);
    expect(live).not.toBeNull();
    expect(live).toHaveLength(CARDIO_LOG_CAP);
    expect(live![0].id).toBe('fresh');
    expect(live!.some((e) => e.id === 'e1')).toBe(false);

    const archive = getCardioLogArchived();
    expect(archive.map((e) => e.id)).toEqual(['e1', 'arch-old']);
  });

  it('getCardioLogArchived: терпимое чтение, дедуп по id и по date+type+duration+distance+timestamp, DESC', () => {
    localStorage.setItem(
      CARDIO_LOG_ARCHIVE_KEY,
      JSON.stringify([
        { id: 'dup', date: '2024-01-02', type: 'zone2', durationMin: 30, distanceKm: 5, notes: 'first' },
        { id: 'dup', date: '2024-01-02', type: 'zone2', durationMin: 30, distanceKm: 5, notes: 'second' },
        {
          date: '2024-01-01',
          type: 'hiit',
          durationMin: 20,
          distanceKm: 2,
          timestamp: 111,
          completed: true,
          notes: 'ts111-a',
        },
        {
          date: '2024-01-01',
          type: 'hiit',
          durationMin: 20,
          distanceKm: 2,
          timestamp: 111,
          completed: true,
          notes: 'ts111-b',
        },
        {
          date: '2024-01-01',
          type: 'hiit',
          durationMin: 20,
          distanceKm: 2,
          timestamp: 222,
          completed: true,
          notes: 'ts222',
        },
        { date: 'broken' },
        null,
        'junk',
      ]),
    );

    const archive = getCardioLogArchived();
    expect(archive.map((e) => e.notes)).toEqual(['second', 'ts111-b', 'ts222']);
    expect(archive[0].date).toBe('2024-01-02');

    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, '{bad');
    expect(getCardioLogArchived()).toEqual([]);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, '{"not":"array"}');
    expect(getCardioLogArchived()).toEqual([]);
  });

  it('quota при записи архива или live: оба ключа откатываются к raw-снимку, checked → null', () => {
    const seeded = Array.from({ length: 500 }, (_, i) => makeEntry(i + 1));
    const liveRaw = JSON.stringify(seeded);
    const archiveRaw = JSON.stringify([makeEntry(999, { id: 'arch-old', date: '2019-01-01' })]);
    localStorage.setItem(CARDIO_LOG_KEY, liveRaw);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, archiveRaw);
    const fresh = makeEntry(1000, { id: 'fresh', date: '2030-01-01' });

    const origSet = localStorage.setItem.bind(localStorage);
    const failArchive = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === CARDIO_LOG_ARCHIVE_KEY) throw new DOMException('QuotaExceededError');
      origSet(key, value);
    });
    expect(saveCardioLogEntryChecked(fresh)).toBeNull();
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(archiveRaw);
    failArchive.mockRestore();

    const failLive = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === CARDIO_LOG_KEY) throw new DOMException('QuotaExceededError');
      origSet(key, value);
    });
    expect(saveCardioLogEntryChecked(fresh)).toBeNull();
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(archiveRaw);
    failLive.mockRestore();

    expect(loadCardioLog().map((e) => e.id)).toContain('e1');
  });

  it('clearCardioLogChecked / clearCardioLog очищают live и архив; сбой → оба ключа целы', () => {
    const liveRaw = JSON.stringify([makeEntry(2)]);
    const archiveRaw = JSON.stringify([makeEntry(1)]);
    localStorage.setItem(CARDIO_LOG_KEY, liveRaw);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, archiveRaw);

    const origRemove = localStorage.removeItem.bind(localStorage);
    const failLive = vi.spyOn(localStorage, 'removeItem').mockImplementation((key: string) => {
      if (key === CARDIO_LOG_KEY) throw new DOMException('QuotaExceededError');
      origRemove(key);
    });
    expect(clearCardioLogChecked()).toBe(false);
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(archiveRaw);
    failLive.mockRestore();

    expect(clearCardioLogChecked()).toBe(true);
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBeNull();
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBeNull();
    expect(loadCardioLog()).toEqual([]);
    expect(getCardioLogArchived()).toEqual([]);

    localStorage.setItem(CARDIO_LOG_KEY, liveRaw);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, archiveRaw);
    clearCardioLog();
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBeNull();
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBeNull();

    localStorage.setItem(CARDIO_LOG_KEY, liveRaw);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, archiveRaw);
    expect(replaceCardioLogChecked([])).toEqual([]);
    expect(localStorage.getItem(CARDIO_LOG_KEY)).toBeNull();
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBeNull();
  });

  it('replace/import сверх лимита: overflow уходит в архив, live — 500 новейших', () => {
    const many = Array.from({ length: 503 }, (_, i) => makeEntry(i));
    const replaced = replaceCardioLogChecked(many);
    expect(replaced).toHaveLength(CARDIO_LOG_CAP);
    expect(replaced![0].id).toBe('e502');
    expect(replaced![replaced!.length - 1].id).toBe('e3');
    expect(getCardioLogArchived().map((e) => e.id)).toEqual(['e2', 'e1', 'e0']);

    localStorage.clear();
    const imported = importCardioEntriesChecked(many.slice(0, 502));
    expect(imported).toHaveLength(CARDIO_LOG_CAP);
    expect(getCardioLogArchived().map((e) => e.id)).toEqual(['e1', 'e0']);
    // Повторный импорт уже архивных записей не возвращает их в live и не плодит дубли.
    expect(importCardioEntriesChecked(many.slice(0, 502))).toHaveLength(CARDIO_LOG_CAP);
    expect(getCardioLogArchived().map((e) => e.id)).toEqual(['e1', 'e0']);
  });

  it('удаление live-записи не трогает архив', () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([makeEntry(2), makeEntry(1)]));
    const archiveRaw = JSON.stringify([makeEntry(0)]);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, archiveRaw);

    const next = removeCardioLogEntryChecked('e2');
    expect(next).not.toBeNull();
    expect(next).toHaveLength(1);
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(archiveRaw);
    expect(getCardioLogArchived().map((e) => e.id)).toEqual(['e0']);
  });
});
