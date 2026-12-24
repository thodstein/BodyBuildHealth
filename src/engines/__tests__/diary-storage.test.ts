/**
 * diary-storage.test.ts — единый слой localStorage дневников.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  readDiaryEntries,
  readJSONSafe,
  saveDiaryEntries,
  capEntriesByDate,
  diaryStorageBytes,
  DEFAULT_DIARY_CAP,
} from '../diary-storage';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('diary-storage — чтение', () => {
  it('нет ключа / битый JSON / не-массив → []', () => {
    expect(readDiaryEntries('he_x')).toEqual([]);
    localStorage.setItem('he_x', '{bad json');
    expect(readDiaryEntries('he_x')).toEqual([]);
    localStorage.setItem('he_x', '{"a":1}');
    expect(readDiaryEntries('he_x')).toEqual([]);
  });

  it('readJSONSafe: fallback при ошибке, значение при валидном JSON', () => {
    expect(readJSONSafe('he_goals', { a: 1 })).toEqual({ a: 1 });
    localStorage.setItem('he_goals', '{"b":2}');
    expect(readJSONSafe('he_goals', { a: 1 })).toEqual({ b: 2 });
    localStorage.setItem('he_goals', 'x');
    expect(readJSONSafe('he_goals', { a: 1 })).toEqual({ a: 1 });
  });
});

describe('diary-storage — запись и кап', () => {
  it('saveDiaryEntries пишет массив, read возвращает его', () => {
    expect(saveDiaryEntries('he_x', [{ date: '2026-01-01' }, { date: '2026-01-02' }])).toBe(true);
    expect(readDiaryEntries('he_x').length).toBe(2);
  });

  it('кап 365: остаются НОВЕЙШИЕ по дате (устойчив к любому порядку входа)', () => {
    const many = [];
    for (let i = 0; i < 500; i++) {
      const day = String(i).padStart(3, '0');
      many.push({ date: `2025-01-${day}` });
    }
    many.sort((a, b) => a.date.localeCompare(b.date)); // ASC — как quick-add пути
    saveDiaryEntries('he_x', many);
    const loaded = readDiaryEntries<{ date: string }>('he_x');
    expect(loaded.length).toBe(365);
    expect(loaded[0].date).toBe('2025-01-499');
    expect(loaded[364].date).toBe('2025-01-135');
  });

  it('элементы без date сохраняются в конец (не теряются)', () => {
    saveDiaryEntries('he_x', [{ date: '2026-01-01' }, { note: 'no-date' }]);
    const loaded = readDiaryEntries('he_x');
    expect(loaded.length).toBe(2);
    expect(loaded[1]).toEqual({ note: 'no-date' });
  });

  it('capEntriesByDate — чистый хелпер', () => {
    const out = capEntriesByDate([{ date: '2026-02-01' }, { date: '2026-01-01' }, { date: '2026-03-01' }], 2);
    expect(out.map((e) => e.date)).toEqual(['2026-03-01', '2026-02-01']);
    expect(DEFAULT_DIARY_CAP).toBe(365);
  });

  it('quota-ошибка: возвращает false, не пишет усечённые 90 записей и сохраняет старые данные', () => {
    const old = [{ date: '2025-06-01', marker: 'old' }];
    expect(saveDiaryEntries('he_x', old)).toBe(true);
    const original = localStorage.getItem('he_x');

    const many = [];
    for (let i = 0; i < 200; i++) {
      many.push({ date: `2025-08-${String((i % 28) + 1).padStart(2, '0')}`, i });
    }
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_x') throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    expect(saveDiaryEntries('he_x', many)).toBe(false);
    expect(localStorage.getItem('he_x')).toBe(original);
    expect(readDiaryEntries('he_x')).toEqual(old);
    spy.mockRestore();
  });

  it('quota-ошибка без прежних данных: false и ключ не создаётся', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_new') throw new DOMException('QuotaExceededError');
    });
    expect(
      saveDiaryEntries(
        'he_new',
        Array.from({ length: 120 }, (_, i) => ({ date: `2025-01-${String((i % 28) + 1).padStart(2, '0')}` })),
      ),
    ).toBe(false);
    expect(localStorage.getItem('he_new')).toBeNull();
    spy.mockRestore();
  });

  it('diaryStorageBytes: 0 для отсутствующего ключа, >0 для записанного', () => {
    expect(diaryStorageBytes('he_x')).toBe(0);
    saveDiaryEntries('he_x', [{ date: '2026-01-01', value: 'some text' }]);
    expect(diaryStorageBytes('he_x')).toBeGreaterThan(0);
  });
});
