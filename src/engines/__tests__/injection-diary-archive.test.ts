/**
 * injection-diary-archive.test.ts — overflow >365 не теряется молча:
 * live хранит 365 свежих, старшие уходят в he_injection_diary_archive
 * (merge без дублей, ASC), запись атомарна с откатом при quota/read-back,
 * очистка чистит и live, и архив; битый архив читается безопасно.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
  };
})();
vi.stubGlobal('localStorage', localStorageMock);

import {
  INJECTION_DIARY_ARCHIVE_KEY,
  INJECTION_DIARY_CAP,
  addInjection,
  clearInjectionDiary,
  clearInjectionDiaryChecked,
  getInjectionDiary,
  getInjectionDiaryArchived,
  replaceInjectionDiary,
  replaceInjectionDiaryChecked,
  type InjectionEntry,
} from '../injection-diary.engine';

const STORAGE_KEY = 'he_injection_diary';

const entry = (id: string, date: string, overrides: Partial<InjectionEntry> = {}): InjectionEntry => ({
  id,
  date,
  substance: 'Тестостерон энантат',
  dose: '250 мг',
  zone: 'glute_dorsal',
  side: 'left',
  volumeMl: 1,
  needleGauge: '23G',
  technique: 'im',
  painLevel: 0,
  pipLevel: 0,
  swelling: 0,
  redness: false,
  lump: false,
  bruise: false,
  notes: '',
  ...overrides,
});

const dateOf = (index: number): string => {
  const d = new Date(2024, 0, 1 + index);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const makeSeries = (count: number, start = 0): InjectionEntry[] =>
  Array.from({ length: count }, (_, i) => entry(`e${start + i}`, dateOf(start + i), { dose: `${start + i} мг` }));

beforeEach(() => {
  localStorageMock.clear();
  vi.restoreAllMocks();
});

describe('injection-diary — архив overflow >365', () => {
  it('replace 400 записей: live хранит 365 свежих, архив — 35 старых (ASC), без потерь', () => {
    const all = makeSeries(400);
    const stored = replaceInjectionDiaryChecked(all);
    expect(stored).toHaveLength(INJECTION_DIARY_CAP);

    const live = getInjectionDiary();
    const archive = getInjectionDiaryArchived();
    expect(live).toHaveLength(365);
    expect(archive).toHaveLength(35);
    expect(live[0].id).toBe('e35');
    expect(live[live.length - 1].id).toBe('e399');
    expect(archive[0].id).toBe('e0');
    expect(archive[archive.length - 1].id).toBe('e34');
    expect(archive.map((e) => e.date)).toEqual([...archive.map((e) => e.date)].sort());
    expect(new Set([...live, ...archive].map((e) => e.id)).size).toBe(400);
  });

  it('add поверх 365 вытесняет самую старую запись в архив, свежая остаётся в live', () => {
    const initial = makeSeries(365);
    replaceInjectionDiary(initial);
    expect(getInjectionDiaryArchived()).toEqual([]);

    const { id: _ignoredId, ...draft } = entry('ignored', dateOf(365), { dose: '999 мг' });
    const updated = addInjection(draft);
    expect(updated).toHaveLength(365);
    expect(getInjectionDiary()).toHaveLength(365);
    expect(getInjectionDiary()[364].dose).toBe('999 мг');
    expect(getInjectionDiary()[364].id).toMatch(/^inj_/);
    expect(getInjectionDiary()[0].id).toBe('e1');
    const archive = getInjectionDiaryArchived();
    expect(archive).toHaveLength(1);
    expect(archive[0].id).toBe('e0');
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toContain('"e0"');
  });

  it('raw live >365 с готовыми id нормализуется при чтении: overflow уходит в архив', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeSeries(370)));
    const live = getInjectionDiary();
    const archive = getInjectionDiaryArchived();
    expect(live).toHaveLength(365);
    expect(live[0].id).toBe('e5');
    expect(archive).toHaveLength(5);
    expect(archive.map((e) => e.id)).toEqual(['e0', 'e1', 'e2', 'e3', 'e4']);
  });

  it('merge с существующим архивом: без дублей по id (побеждает overflow) и с fallback-ключом без id', () => {
    const oldDate = '2019-01-01';
    const legacyRaw = {
      date: '2018-01-01',
      substance: 'Legacy',
      dose: '100 мг',
      zone: 'glute_dorsal',
      side: 'left',
      volumeMl: 1,
      needleGauge: '23G',
      technique: 'im',
      painLevel: 0,
      pipLevel: 0,
      swelling: 0,
      redness: false,
      lump: false,
      bruise: false,
    };
    localStorage.setItem(
      INJECTION_DIARY_ARCHIVE_KEY,
      JSON.stringify([
        { ...legacyRaw },
        { ...legacyRaw },
        entry('dup', oldDate, { notes: 'старое' }),
        entry('keep', '2019-01-02'),
      ]),
    );
    // 367 записей: overflow = 2 (dup с обновлённой заметкой + fresh), live = 365.
    const fresh = makeSeries(365, 2);
    const batch = [entry('dup', '2020-01-01', { notes: 'новое' }), entry('fresh', '2020-01-02'), ...fresh];
    const result = replaceInjectionDiaryChecked(batch);
    expect(result).toHaveLength(365);
    const archive = getInjectionDiaryArchived();
    expect(archive.map((e) => e.id ?? e.substance).sort()).toEqual(['Legacy', 'dup', 'fresh', 'keep']);
    expect(archive.filter((e) => e.substance === 'Legacy')).toHaveLength(1);
    expect(archive.find((e) => e.id === 'dup')?.notes).toBe('новое');
    expect(archive.map((e) => e.date)).toEqual([...archive.map((e) => e.date)].sort());
  });

  it('merge не схлопывает id-less записи одной даты/вещества/дозы в разных зонах', () => {
    const legacyBase = {
      date: '2018-01-01',
      substance: 'Legacy',
      dose: '100 мг',
      side: 'left',
      volumeMl: 1,
      needleGauge: '23G',
      technique: 'im',
      painLevel: 0,
      pipLevel: 0,
      swelling: 0,
      redness: false,
      lump: false,
      bruise: false,
    };
    localStorage.setItem(
      INJECTION_DIARY_ARCHIVE_KEY,
      JSON.stringify([
        { ...legacyBase, zone: 'glute_dorsal' },
        { ...legacyBase, zone: 'deltoid_l' },
      ]),
    );
    // 366 свежих записей → одна уходит в overflow и триггерит merge с архивом.
    replaceInjectionDiaryChecked(makeSeries(366));
    const legacy = getInjectionDiaryArchived().filter((e) => e.substance === 'Legacy');
    expect(legacy).toHaveLength(2);
    expect(legacy.map((e) => e.zone).sort()).toEqual(['deltoid_l', 'glute_dorsal']);
  });

  it('битый/не-массив архив читается безопасно как []', () => {
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, '{bad json');
    expect(getInjectionDiaryArchived()).toEqual([]);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify({ nope: true }));
    expect(getInjectionDiaryArchived()).toEqual([]);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([null, 42, { date: '2020-01-01' }]));
    expect(getInjectionDiaryArchived()).toEqual([]);
  });
});

describe('injection-diary — атомарность архива и quota', () => {
  it('quota на live: пишется архив, но live падает → оба ключа откатываются, return null', () => {
    const prevLiveRaw = JSON.stringify([entry('old-live', '2020-01-01')]);
    const prevArchiveRaw = JSON.stringify([entry('old-archive', '2019-01-01')]);
    localStorage.setItem(STORAGE_KEY, prevLiveRaw);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    const batch = [...makeSeries(365, 10), entry('overflow-1', '2018-01-01'), entry('overflow-2', '2018-01-02')];
    expect(replaceInjectionDiaryChecked(batch)).toBeNull();
    expect(spy).toHaveBeenCalledWith(INJECTION_DIARY_ARCHIVE_KEY, expect.any(String));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
    expect(getInjectionDiary().map((e) => e.id)).toEqual(['old-live']);
    expect(getInjectionDiaryArchived().map((e) => e.id)).toEqual(['old-archive']);
  });

  it('quota на архиве: live не трогается, снимок обоих ключей цел', () => {
    const prevLiveRaw = JSON.stringify([entry('old-live', '2020-01-01')]);
    const prevArchiveRaw = JSON.stringify([entry('old-archive', '2019-01-01')]);
    localStorage.setItem(STORAGE_KEY, prevLiveRaw);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === INJECTION_DIARY_ARCHIVE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    const batch = [...makeSeries(365, 10), entry('overflow-1', '2018-01-01')];
    expect(replaceInjectionDiaryChecked(batch)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
  });

  it('read-back расхождение (запись молча проигнорирована) → false и откат обоих ключей', () => {
    const prevLiveRaw = JSON.stringify([entry('old-live', '2020-01-01')]);
    const prevArchiveRaw = JSON.stringify([entry('old-archive', '2019-01-01')]);
    localStorage.setItem(STORAGE_KEY, prevLiveRaw);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, prevArchiveRaw);
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) return; // молча не пишет live
      origSetItem(key, value);
    });

    const batch = [...makeSeries(365, 10), entry('overflow-1', '2018-01-01')];
    expect(replaceInjectionDiaryChecked(batch)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
  });
});

describe('injection-diary — очистка чистит live и архив', () => {
  it('clearInjectionDiaryChecked стирает live и архив', () => {
    replaceInjectionDiary(makeSeries(368));
    expect(getInjectionDiary()).toHaveLength(365);
    expect(getInjectionDiaryArchived()).toHaveLength(3);
    expect(clearInjectionDiaryChecked()).toEqual([]);
    expect(getInjectionDiary()).toEqual([]);
    expect(getInjectionDiaryArchived()).toEqual([]);
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBeNull();
  });

  it('clearInjectionDiary (unchecked) тоже чистит архив', () => {
    replaceInjectionDiary(makeSeries(368));
    expect(clearInjectionDiary()).toEqual([]);
    expect(getInjectionDiaryArchived()).toEqual([]);
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBeNull();
  });

  it('quota на live при очистке откатывает и live, и архив', () => {
    replaceInjectionDiary(makeSeries(368));
    const prevLiveRaw = localStorage.getItem(STORAGE_KEY);
    const prevArchiveRaw = localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY);
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    expect(clearInjectionDiaryChecked()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(prevLiveRaw);
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBe(prevArchiveRaw);
    expect(getInjectionDiary()).toHaveLength(365);
    expect(getInjectionDiaryArchived()).toHaveLength(3);
  });
});
