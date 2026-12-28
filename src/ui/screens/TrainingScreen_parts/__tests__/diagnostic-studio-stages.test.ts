import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  emptyDynamics,
  emptySnapshot,
  isoDay,
  normalizeConfidence,
  numOf,
  readJsonArray,
  readJsonRecord,
  strOf,
} from '../diagnostic-studio-stages';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});
afterEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('diagnostic-studio-stages: контракт снимка и безопасные помощники', () => {
  it('numOf: пустое/отсутствующее значение → null (никогда не 0 по умолчанию)', () => {
    expect(numOf(null)).toBeNull();
    expect(numOf(undefined)).toBeNull();
    expect(numOf('')).toBeNull();
    expect(numOf('   ')).toBeNull();
    expect(numOf('abc')).toBeNull();
    expect(numOf(NaN)).toBeNull();
    expect(numOf(Infinity)).toBeNull();
    expect(numOf({})).toBeNull();
    // честный ноль — это ноль
    expect(numOf('0')).toBe(0);
    expect(numOf(0)).toBe(0);
    expect(numOf('1,25')).toBe(1.25);
    expect(numOf('12.5')).toBe(12.5);
    expect(numOf(7)).toBe(7);
  });

  it('strOf: только строки, тримминг; числа/объекты → пустая строка', () => {
    expect(strOf('  hello  ')).toBe('hello');
    expect(strOf('')).toBe('');
    expect(strOf(42 as unknown)).toBe('');
    expect(strOf(null)).toBe('');
  });

  it('normalizeConfidence: движковые шкалы → low/medium/high', () => {
    expect(normalizeConfidence('high')).toBe('high');
    expect(normalizeConfidence('ВЫСОКАЯ')).toBe('high');
    expect(normalizeConfidence('med')).toBe('medium');
    expect(normalizeConfidence('medium')).toBe('medium');
    expect(normalizeConfidence('средняя')).toBe('medium');
    expect(normalizeConfidence('low')).toBe('low');
    expect(normalizeConfidence(undefined)).toBe('low');
    expect(normalizeConfidence('что-то')).toBe('low');
  });

  it('emptySnapshot/emptyDynamics: валидная пустая форма с заметкой', () => {
    const now = new Date('2026-12-29T01:00:00.000Z');
    const s = emptySnapshot('armlift', now, 'нет данных');
    expect(s.direction).toBe('armlift');
    expect(s.builtAt).toBe('2026-12-29T01:00:00.000Z');
    expect(s.note).toBe('нет данных');
    expect(s.facts).toEqual([]);
    expect(s.hypotheses).toEqual([]);
    expect(s.technique).toBeNull();
    expect(s.dynamics).toEqual({ series: [], deltas: [], retests: [] });
    expect(s.dynamics.note).toBeUndefined();
    expect(emptyDynamics('n').note).toBe('n');
    const noNote = emptySnapshot('bb', now);
    expect('note' in noNote).toBe(false);
  });

  it('readJsonRecord/readJsonArray: битый/чужой JSON → безопасный пустой результат', () => {
    localStorage.setItem('rec', JSON.stringify({ a: 1 }));
    localStorage.setItem('arr', JSON.stringify([1, 2]));
    localStorage.setItem('bad', '{oops');
    expect(readJsonRecord('rec')).toEqual({ a: 1 });
    expect(readJsonRecord('arr')).toBeNull(); // массив — не запись
    expect(readJsonRecord('bad')).toBeNull();
    expect(readJsonRecord('missing')).toBeNull();
    expect(readJsonArray('arr')).toEqual([1, 2]);
    expect(readJsonArray('rec')).toEqual([]); // объект — не массив
    expect(readJsonArray('bad')).toEqual([]);
    expect(readJsonArray('missing')).toEqual([]);
  });

  it('isoDay: локальная дата YYYY-MM-DD без UTC-сдвига', () => {
    expect(isoDay(new Date(2026, 11, 29, 0, 30))).toBe('2026-12-29');
    expect(isoDay(new Date(2027, 0, 1, 23, 59))).toBe('2027-01-01');
  });
});
