/**
 * bp-hr-data-archive.test.ts — overflow >1000 не теряется молча:
 * live хранит 1000 свежих, старшие уходят в he_bp_diary_archive
 * (merge без дублей, DESC), запись атомарна с откатом при quota/read-back,
 * очистка чистит и live, и архив; битый архив читается безопасно.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  BP_DIARY_ARCHIVE_KEY,
  BP_DIARY_CAP,
  clearBpDiary,
  clearBpDiaryChecked,
  commitBpEntries,
  commitBpEntriesChecked,
  deleteBpEntry,
  getBpEntries,
  getBpEntriesArchived,
  saveBpEntry,
  type BPEntry,
} from '../bp-hr-data';

const STORAGE_KEY = 'he_bp_diary';

const base = (over: Partial<BPEntry> = {}): BPEntry => ({
  id: 'x',
  date: '2024-01-01',
  timestamp: 0,
  systolic: 120,
  diastolic: 80,
  hr: 70,
  ...over,
});

const dateOf = (index: number): string => new Date(Date.UTC(2024, 0, 1 + index)).toISOString().slice(0, 10);

const makeSeries = (count: number, start = 0): BPEntry[] =>
  Array.from({ length: count }, (_, i) =>
    base({
      id: `e${start + i}`,
      date: dateOf(start + i),
      timestamp: 100000 + (start + i) * 1000,
      systolic: 100 + ((start + i) % 50),
    }),
  );

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('bp-hr-data — архив overflow >1000', () => {
  it('commit 1005 записей: live хранит 1000 свежих, архив — 5 старых (DESC), без потерь', () => {
    const all = makeSeries(1005);
    const stored = commitBpEntriesChecked(all);
    expect(stored).toHaveLength(BP_DIARY_CAP);
    expect(stored![0].id).toBe('e1004');
    expect(stored![BP_DIARY_CAP - 1].id).toBe('e5');

    const live = getBpEntries();
    const archive = getBpEntriesArchived();
    expect(live).toHaveLength(1000);
    expect(archive).toHaveLength(5);
    expect(live[0].id).toBe('e1004');
    expect(live[live.length - 1].id).toBe('e5');
    expect(archive.map((e) => e.id)).toEqual(['e4', 'e3', 'e2', 'e1', 'e0']);
    expect(archive.map((e) => e.timestamp!)).toEqual([...archive.map((e) => e.timestamp!)].sort((a, b) => b - a));
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toContain('"e0"');
    expect(new Set([...live, ...archive].map((e) => e.id)).size).toBe(1005);
  });

  it('saveBpEntry поверх 1000 вытесняет самую старую запись в архив, свежая остаётся в live', () => {
    commitBpEntriesChecked(makeSeries(1000));
    expect(getBpEntriesArchived()).toEqual([]);

    const saved = saveBpEntry(
      base({ id: 'new', date: dateOf(1000), timestamp: 2_000_000, systolic: 130, diastolic: 85, hr: 72 }),
    );
    expect(saved).toBe(true);
    const live = getBpEntries();
    expect(live).toHaveLength(1000);
    expect(live[0].id).toBe('new');
    expect(live[live.length - 1].id).toBe('e1');
    const archive = getBpEntriesArchived();
    expect(archive).toHaveLength(1);
    expect(archive[0].id).toBe('e0');
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toContain('"e0"');
  });

  it('commitBpEntries (unchecked) тоже архивирует overflow', () => {
    commitBpEntries(makeSeries(1002));
    expect(getBpEntries()).toHaveLength(1000);
    expect(getBpEntriesArchived().map((e) => e.id)).toEqual(['e1', 'e0']);
  });

  it('raw live >1000 нормализуется при чтении: overflow уходит в архив', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeSeries(1005)));
    const live = getBpEntries();
    expect(live).toHaveLength(1000);
    expect(live[0].id).toBe('e1004');
    expect(live[live.length - 1].id).toBe('e5');

    const archive = getBpEntriesArchived();
    expect(archive.map((e) => e.id)).toEqual(['e4', 'e3', 'e2', 'e1', 'e0']);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toHaveLength(1000);
    expect(JSON.parse(localStorage.getItem(BP_DIARY_ARCHIVE_KEY) || '[]')).toHaveLength(5);

    // Повторное чтение ничего не теряет и не дублирует.
    expect(getBpEntries()).toHaveLength(1000);
    expect(getBpEntriesArchived()).toHaveLength(5);
  });

  it('merge с существующим архивом: без дублей по id и fallback-ключу (id-less legacy)', () => {
    const legacyRaw = {
      date: '2018-01-01',
      timeOfDay: 'morning',
      timestamp: 1000,
      systolic: 120,
      diastolic: 80,
      hr: 70,
      notes: 'legacy',
    };
    localStorage.setItem(
      BP_DIARY_ARCHIVE_KEY,
      JSON.stringify([
        { ...legacyRaw },
        { ...legacyRaw },
        { ...legacyRaw, timeOfDay: 'evening' },
        base({ id: 'dup', date: '2019-01-01', timestamp: 2000, notes: 'старое' }),
        base({ id: 'keep', date: '2019-01-02', timestamp: 3000 }),
      ]),
    );
    const fresh = makeSeries(1000, 100);
    const batch = [
      base({ id: 'dup', date: '2020-01-01', timestamp: 4000, notes: 'новое' }),
      base({ id: 'fresh', date: '2020-01-02', timestamp: 5000 }),
      ...fresh,
    ];
    expect(commitBpEntriesChecked(batch)).toHaveLength(1000);

    const archive = getBpEntriesArchived();
    expect(archive).toHaveLength(5);
    expect(archive.find((e) => e.id === 'dup')?.notes).toBe('новое');
    expect(archive.find((e) => e.id === 'fresh')).toBeTruthy();
    expect(archive.find((e) => e.id === 'keep')).toBeTruthy();
    const legacy = archive.filter((e) => !e.id && e.date === '2018-01-01');
    expect(legacy).toHaveLength(2);
    expect(legacy.map((e) => e.timeOfDay).sort()).toEqual(['evening', 'morning']);
    expect(archive.map((e) => e.timestamp!)).toEqual([...archive.map((e) => e.timestamp!)].sort((a, b) => b - a));
  });

  it('getBpEntriesArchived: дедупликация по стабильной идентичности и терпимость к битому сырью', () => {
    const legacyRaw = {
      date: '2018-01-01',
      timeOfDay: 'morning',
      timestamp: 123,
      systolic: 120,
      diastolic: 80,
      hr: 70,
    };
    localStorage.setItem(
      BP_DIARY_ARCHIVE_KEY,
      JSON.stringify([legacyRaw, { ...legacyRaw }, { ...legacyRaw, timeOfDay: 'evening' }]),
    );
    expect(getBpEntriesArchived()).toHaveLength(2);

    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, '{bad json');
    expect(getBpEntriesArchived()).toEqual([]);
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify({ nope: true }));
    expect(getBpEntriesArchived()).toEqual([]);
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([null, 42, { date: '2020-01-01' }]));
    expect(getBpEntriesArchived()).toEqual([]);
  });
});

describe('bp-hr-data — атомарность архива и quota', () => {
  it('quota на live: архив пишется первым, но live падает → оба ключа откатываются, return null', () => {
    const prevLiveRaw = JSON.stringify([base({ id: 'old-live', date: '2020-01-01', timestamp: 1 })]);
    const prevArchiveRaw = JSON.stringify([base({ id: 'old-archive', date: '2019-01-01', timestamp: 0 })]);
    localStorage.setItem(STORAGE_KEY, prevLiveRaw);
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    const batch = [
      ...makeSeries(1000, 10),
      base({ id: 'overflow-1', date: '2018-01-01', timestamp: 1 }),
      base({ id: 'overflow-2', date: '2018-01-02', timestamp: 2 }),
    ];
    expect(commitBpEntriesChecked(batch)).toBeNull();
    expect(spy).toHaveBeenCalledWith(BP_DIARY_ARCHIVE_KEY, expect.any(String));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
    expect(getBpEntries().map((e) => e.id)).toEqual(['old-live']);
    expect(getBpEntriesArchived().map((e) => e.id)).toEqual(['old-archive']);
  });

  it('quota на архиве: live не трогается, снимок обоих ключей цел', () => {
    const prevLiveRaw = JSON.stringify([base({ id: 'old-live', date: '2020-01-01', timestamp: 1 })]);
    const prevArchiveRaw = JSON.stringify([base({ id: 'old-archive', date: '2019-01-01', timestamp: 0 })]);
    localStorage.setItem(STORAGE_KEY, prevLiveRaw);
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BP_DIARY_ARCHIVE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    const batch = [...makeSeries(1000, 10), base({ id: 'overflow-1', date: '2018-01-01', timestamp: 1 })];
    expect(commitBpEntriesChecked(batch)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
  });

  it('read-back расхождение (запись live молча проигнорирована) → null и откат обоих ключей', () => {
    const prevLiveRaw = JSON.stringify([base({ id: 'old-live', date: '2020-01-01', timestamp: 1 })]);
    const prevArchiveRaw = JSON.stringify([base({ id: 'old-archive', date: '2019-01-01', timestamp: 0 })]);
    localStorage.setItem(STORAGE_KEY, prevLiveRaw);
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) return; // молча не пишет live
      origSetItem(key, value);
    });

    const batch = [...makeSeries(1000, 10), base({ id: 'overflow-1', date: '2018-01-01', timestamp: 1 })];
    expect(commitBpEntriesChecked(batch)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
  });
});

describe('bp-hr-data — очистка чистит live и архив', () => {
  it('clearBpDiaryChecked стирает live и архив', () => {
    commitBpEntriesChecked(makeSeries(1005));
    expect(getBpEntries()).toHaveLength(1000);
    expect(getBpEntriesArchived()).toHaveLength(5);
    expect(clearBpDiaryChecked()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toEqual([]);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBeNull();
    expect(getBpEntries()).toEqual([]);
    expect(getBpEntriesArchived()).toEqual([]);
  });

  it('clearBpDiary (unchecked) тоже чистит архив', () => {
    commitBpEntriesChecked(makeSeries(1005));
    expect(clearBpDiary()).toEqual([]);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBeNull();
    expect(getBpEntriesArchived()).toEqual([]);
  });

  it('quota на live при очистке откатывает и live, и архив', () => {
    commitBpEntriesChecked(makeSeries(1005));
    const prevLiveRaw = localStorage.getItem(STORAGE_KEY);
    const prevArchiveRaw = localStorage.getItem(BP_DIARY_ARCHIVE_KEY);
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    expect(clearBpDiaryChecked()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
    expect(getBpEntries()).toHaveLength(1000);
    expect(getBpEntriesArchived()).toHaveLength(5);
  });

  it('удаление live-записей не стирает архив', () => {
    commitBpEntriesChecked(makeSeries(1003));
    expect(getBpEntriesArchived()).toHaveLength(3);
    expect(deleteBpEntry('e500')).toBe(true);
    expect(getBpEntries()).toHaveLength(999);
    expect(getBpEntriesArchived()).toHaveLength(3);
  });
});
