/**
 * combat-readiness-history-2026-12-26.test.ts — история чек-инов готовности
 * (P1/P2-остаток «история не хранится»).
 *
 * Проверяем: save пишет запись истории в ТОТ ЖЕ storage (не в глобальный
 * localStorage); та же дата заменяется; порядок по возрастанию даты; хвост
 * ≤ 60 с отбросом самых ранних; битые записи/чужие зоны/вне диапазона — чистятся;
 * clear сегодняшнего чек-ина историю не стирает; сбой записи истории не ломает
 * основное сохранение.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  COMBAT_READINESS_KEY,
  COMBAT_READINESS_HISTORY_KEY,
  COMBAT_READINESS_HISTORY_CAP,
  clearCombatReadiness,
  evaluateCombatReadiness,
  loadCombatReadinessHistory,
  readCombatReadiness,
  saveCombatReadiness,
  type CombatReadinessCheckin,
  type CombatReadinessStorage,
} from '../combat-readiness.engine';
import { shiftIsoDate } from '../../../core/local-date';

const DATE = '2026-12-13';

const good: CombatReadinessCheckin = {
  date: DATE,
  sleepHours: 8,
  soreness010: 0,
  energy010: 8,
  stress010: 0,
};
const yellowSleep: CombatReadinessCheckin = { ...good, sleepHours: 6.5, soreness010: 6 };
const redMixed: CombatReadinessCheckin = { ...good, sleepHours: 5.5, soreness010: 8, stress010: 8 };

const mkStorage = (opts: { failHistory?: boolean } = {}) => {
  const map = new Map<string, string>();
  const storage: CombatReadinessStorage & {
    map: Map<string, string>;
    setItem: (k: string, v: string) => void;
    removeItem: (k: string) => void;
  } = {
    map,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      if (opts.failHistory && k === COMBAT_READINESS_HISTORY_KEY) throw new Error('history write boom');
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
  return storage;
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

afterEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

describe('история чек-инов · save → запись с баллом и зоной', () => {
  it('save добавляет запись {date, score, level} в переданный storage, а не в глобальный', () => {
    const s = mkStorage();
    const rec = saveCombatReadiness(good, s, DATE);
    expect(rec).toEqual(good);
    const verdict = evaluateCombatReadiness(good);
    expect(verdict.level).toBe('green');
    expect(verdict.score).toBe(100);

    const hist = loadCombatReadinessHistory(s);
    expect(hist).toEqual([{ date: DATE, score: verdict.score, level: verdict.level }]);
    expect(JSON.parse(s.map.get(COMBAT_READINESS_HISTORY_KEY)!)).toEqual(hist);
    expect(s.map.has(COMBAT_READINESS_KEY)).toBe(true);
    // Глобальный localStorage не тронут: история пишется только в переданный storage.
    expect(localStorage.getItem(COMBAT_READINESS_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_READINESS_HISTORY_KEY)).toBeNull();
  });

  it('жёлтая и красная зоны сохраняют свой балл и уровень', () => {
    const s = mkStorage();
    saveCombatReadiness({ ...yellowSleep, date: '2026-12-11' }, s, '2026-12-11');
    saveCombatReadiness({ ...redMixed, date: '2026-12-12' }, s, '2026-12-12');
    const hist = loadCombatReadinessHistory(s);
    expect(hist).toEqual([
      { date: '2026-12-11', score: evaluateCombatReadiness(yellowSleep).score, level: 'yellow' },
      { date: '2026-12-12', score: evaluateCombatReadiness(redMixed).score, level: 'red' },
    ]);
  });

  it('та же дата обновляет запись (upsert), а не дублирует', () => {
    const s = mkStorage();
    saveCombatReadiness(good, s, DATE);
    saveCombatReadiness({ ...redMixed, date: DATE }, s, DATE);
    let hist = loadCombatReadinessHistory(s);
    expect(hist).toHaveLength(1);
    expect(hist[0]).toEqual({
      date: DATE,
      score: evaluateCombatReadiness(redMixed).score,
      level: 'red',
    });

    saveCombatReadiness({ ...yellowSleep, date: DATE }, s, DATE);
    hist = loadCombatReadinessHistory(s);
    expect(hist).toHaveLength(1);
    expect(hist[0]).toEqual({
      date: DATE,
      score: evaluateCombatReadiness(yellowSleep).score,
      level: 'yellow',
    });
  });

  it('разные даты хранятся по возрастанию независимо от порядка сохранения', () => {
    const s = mkStorage();
    saveCombatReadiness({ ...yellowSleep, date: '2026-12-13' }, s, '2026-12-13');
    saveCombatReadiness({ ...good, date: '2026-12-11' }, s, '2026-12-11');
    saveCombatReadiness({ ...redMixed, date: '2026-12-12' }, s, '2026-12-12');

    const hist = loadCombatReadinessHistory(s);
    expect(hist.map((e) => e.date)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
    expect(hist.map((e) => e.level)).toEqual(['green', 'red', 'yellow']);
    expect((JSON.parse(s.map.get(COMBAT_READINESS_HISTORY_KEY)!) as { date: string }[]).map((e) => e.date)).toEqual([
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
  });

  it(`кап ${COMBAT_READINESS_HISTORY_CAP}: 70 дат → 60 записей, самые ранние отброшены`, () => {
    expect(COMBAT_READINESS_HISTORY_CAP).toBe(60);
    const s = mkStorage();
    const base = '2026-01-01';
    for (let i = 0; i < 70; i++) {
      const d = shiftIsoDate(base, i);
      saveCombatReadiness({ ...good, date: d }, s, d);
    }
    const hist = loadCombatReadinessHistory(s);
    expect(hist).toHaveLength(60);
    expect(hist[0].date).toBe(shiftIsoDate(base, 10));
    expect(hist[59].date).toBe(shiftIsoDate(base, 69));
    expect(hist.some((e) => e.date === shiftIsoDate(base, 0))).toBe(false);
    expect(hist.some((e) => e.date === shiftIsoDate(base, 9))).toBe(false);
    expect(JSON.parse(s.map.get(COMBAT_READINESS_HISTORY_KEY)!)).toHaveLength(60);
    // Порядок по возрастанию сохранён.
    for (let i = 1; i < hist.length; i++) expect(hist[i - 1].date < hist[i].date).toBe(true);
  });
});

describe('история чек-инов · loadCombatReadinessHistory', () => {
  it('отбрасывает битые записи и чужие зоны, клампит балл 0..100, дубли дат — последняя побеждает', () => {
    const s = mkStorage();
    const raw = [
      null,
      'oops',
      42,
      {},
      { date: '2026-02-31', score: 80, level: 'green' }, // несуществующая дата
      { date: 'not-a-date', score: 80, level: 'green' },
      { date: '2026-01-05', score: null, level: 'green' },
      { date: '2026-01-05', score: '80', level: 'green' },
      { date: '2026-01-05', score: 80, level: 'blue' },
      { date: '2026-01-05', score: 80 },
      { date: '2026-01-02', score: 150, level: 'green' }, // кламп → 100
      { date: '2026-01-03', score: -5, level: 'red' }, // кламп → 0
      { date: '2026-01-04', score: 70, level: 'yellow' },
      { date: '2026-01-04', score: 75, level: 'green' }, // дубль: побеждает последняя
      { date: '2026-01-01', score: 88, level: 'green' },
    ];
    s.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify(raw));
    expect(loadCombatReadinessHistory(s)).toEqual([
      { date: '2026-01-01', score: 88, level: 'green' },
      { date: '2026-01-02', score: 100, level: 'green' },
      { date: '2026-01-03', score: 0, level: 'red' },
      { date: '2026-01-04', score: 75, level: 'green' },
    ]);
  });

  it('load тоже режет хвост до 60 (оставляя последние даты)', () => {
    const s = mkStorage();
    const base = '2026-03-01';
    const raw = Array.from({ length: 70 }, (_, i) => ({
      date: shiftIsoDate(base, i),
      score: 50 + (i % 50),
      level: 'green',
    }));
    s.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify(raw));
    const hist = loadCombatReadinessHistory(s);
    expect(hist).toHaveLength(60);
    expect(hist[0].date).toBe(shiftIsoDate(base, 10));
    expect(hist[59].date).toBe(shiftIsoDate(base, 69));
  });

  it('битый JSON / не-массив / пусто / null / бросающее хранилище → [] без падения', () => {
    const s = mkStorage();
    expect(loadCombatReadinessHistory(s)).toEqual([]);

    s.setItem(COMBAT_READINESS_HISTORY_KEY, '{oops');
    expect(() => loadCombatReadinessHistory(s)).not.toThrow();
    expect(loadCombatReadinessHistory(s)).toEqual([]);

    s.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify({ date: DATE, score: 50, level: 'green' }));
    expect(loadCombatReadinessHistory(s)).toEqual([]);

    s.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify('nope'));
    expect(loadCombatReadinessHistory(s)).toEqual([]);

    s.setItem(COMBAT_READINESS_HISTORY_KEY, JSON.stringify(null));
    expect(loadCombatReadinessHistory(s)).toEqual([]);

    expect(loadCombatReadinessHistory(null)).toEqual([]);
    const throwing = {
      getItem: () => {
        throw new Error('boom');
      },
    };
    expect(() => loadCombatReadinessHistory(throwing)).not.toThrow();
    expect(loadCombatReadinessHistory(throwing)).toEqual([]);
  });
});

describe('история чек-инов · clear и best-effort', () => {
  it('clearCombatReadiness убирает сегодняшний чек-ин, но НЕ стирает историю', () => {
    const s = mkStorage();
    saveCombatReadiness({ ...redMixed, date: '2026-12-12' }, s, '2026-12-12');
    saveCombatReadiness(good, s, DATE);
    expect(readCombatReadiness(s, DATE)).toEqual(good);

    clearCombatReadiness(s);
    expect(readCombatReadiness(s, DATE)).toBeNull();
    expect(s.map.has(COMBAT_READINESS_KEY)).toBe(false);
    expect(s.map.has(COMBAT_READINESS_HISTORY_KEY)).toBe(true);
    expect(loadCombatReadinessHistory(s).map((e) => e.date)).toEqual(['2026-12-12', DATE]);
  });

  it('сбой записи истории не валит основное сохранение чек-ина', () => {
    const s = mkStorage({ failHistory: true });
    const rec = saveCombatReadiness(good, s, DATE);
    expect(rec).toEqual(good);
    expect(readCombatReadiness(s, DATE)).toEqual(good);
    expect(s.map.get(COMBAT_READINESS_KEY)).toBe(JSON.stringify(good));
    expect(s.map.has(COMBAT_READINESS_HISTORY_KEY)).toBe(false);
    expect(loadCombatReadinessHistory(s)).toEqual([]);
  });
});
