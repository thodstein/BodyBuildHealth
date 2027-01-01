import { beforeEach, describe, expect, it } from 'vitest';
import {
  STACK_IMPORTANCE_KEY,
  getStackImportance,
  rankStack,
  setStackImportance,
  stackImportanceSummary,
} from '../supplement-timeline.engine';

beforeEach(() => {
  localStorage.clear();
});

describe('stack importance: set/get, клэмп и мусор', () => {
  it('сохраняет уровень и читает по нормализованному id', () => {
    expect(getStackImportance('creatine')).toBeNull();
    expect(setStackImportance('creatine', 4)).toBe(4);
    expect(getStackImportance('creatine')).toBe(4);
    expect(JSON.parse(localStorage.getItem(STACK_IMPORTANCE_KEY)!)).toEqual({ creatine: 4 });

    expect(setStackImportance('Vitamin-C', 3)).toBe(3);
    expect(getStackImportance('vitamin_c')).toBe(3);
  });

  it('клэмп 1..5 и округление', () => {
    expect(setStackImportance('a', 0)).toBe(1);
    expect(getStackImportance('a')).toBe(1);
    expect(setStackImportance('a', 99)).toBe(5);
    expect(getStackImportance('a')).toBe(5);
    expect(setStackImportance('a', 3.4)).toBe(3);
    expect(setStackImportance('a', 2.6)).toBe(3);
    expect(setStackImportance('a', -5)).toBe(1);
  });

  it('мусорный уровень/id игнорируется и не портит сохранённое', () => {
    setStackImportance('creatine', 2);
    const garbage: unknown[] = ['5', null, undefined, NaN, Infinity, -Infinity, {}, []];
    for (const bad of garbage) {
      expect(setStackImportance('creatine', bad)).toBeNull();
      expect(getStackImportance('creatine')).toBe(2);
    }
    expect(setStackImportance('', 4)).toBeNull();
    expect(setStackImportance('   ', 4)).toBeNull();
    expect(setStackImportance(123, 4)).toBeNull();
    expect(getStackImportance('')).toBeNull();
    expect(getStackImportance(null)).toBeNull();
  });

  it('битое хранилище не роняет чтение и игнорируется', () => {
    localStorage.setItem(STACK_IMPORTANCE_KEY, '{broken');
    expect(getStackImportance('creatine')).toBeNull();
    expect(rankStack([{ id: 'creatine', name: 'Креатин' }])).toHaveLength(1);

    localStorage.setItem(STACK_IMPORTANCE_KEY, JSON.stringify(['x', 5]));
    expect(getStackImportance('creatine')).toBeNull();

    localStorage.setItem(
      STACK_IMPORTANCE_KEY,
      JSON.stringify({
        creatine: 4,
        caffeine: '5',
        zinc: 99,
        magnesium: 0,
        bad: null,
        '': 3,
        vitamin_c: 2.6,
      }),
    );
    expect(getStackImportance('creatine')).toBe(4);
    expect(getStackImportance('caffeine')).toBeNull();
    expect(getStackImportance('zinc')).toBeNull();
    expect(getStackImportance('magnesium')).toBeNull();
    expect(getStackImportance('vitamin_c')).toBe(3);

    // Запись поверх битого сохраняет только валидные значения.
    setStackImportance('zinc', 2);
    expect(JSON.parse(localStorage.getItem(STACK_IMPORTANCE_KEY)!)).toEqual({
      creatine: 4,
      vitamin_c: 3,
      zinc: 2,
    });
  });
});

describe('stack importance: rankStack', () => {
  const items = [
    { id: 'citrulline', name: 'Цитруллин' },
    { id: 'creatine', name: 'Креатин' },
    { id: 'caffeine', name: 'Кофеин' },
    { id: 'zinc', name: 'Цинк' },
  ];

  it('возвращает копию, не мутирует вход; без оценок порядок исходный', () => {
    const snapshot = items.map((i) => i.id);
    const ranked = rankStack(items);
    expect(ranked).not.toBe(items);
    expect(ranked.map((i) => i.id)).toEqual(snapshot);
    expect(items.map((i) => i.id)).toEqual(snapshot);
  });

  it('выше — важнее, без оценки в конце, tie-break по исходному порядку', () => {
    setStackImportance('caffeine', 5);
    setStackImportance('zinc', 2);
    setStackImportance('creatine', 2);
    const ranked = rankStack(items);
    expect(ranked.map((i) => i.id)).toEqual(['caffeine', 'creatine', 'zinc', 'citrulline']);
    expect(items.map((i) => i.id)).toEqual(['citrulline', 'creatine', 'caffeine', 'zinc']);
  });
});

describe('stack importance: stackImportanceSummary', () => {
  const items = [{ id: 'creatine', name: 'Креатин' }, { id: 'caffeine', name: 'Кофеин' }, { id: 'zinc' }];

  it('пусто и без оценок', () => {
    expect(stackImportanceSummary([])).toEqual({ total: 0, rated: 0, unrated: 0, average: null, top: null });
    expect(stackImportanceSummary(items)).toEqual({ total: 3, rated: 0, unrated: 3, average: null, top: null });
  });

  it('считает оценённые, среднюю и верхнюю позицию', () => {
    setStackImportance('creatine', 4);
    setStackImportance('caffeine', 5);
    const s = stackImportanceSummary(items);
    expect(s.total).toBe(3);
    expect(s.rated).toBe(2);
    expect(s.unrated).toBe(1);
    expect(s.average).toBe(4.5);
    expect(s.top).toEqual({ id: 'caffeine', name: 'Кофеин', level: 5 });

    setStackImportance('zinc', 3);
    const s2 = stackImportanceSummary(items);
    expect(s2.rated).toBe(3);
    expect(s2.unrated).toBe(0);
    expect(s2.average).toBe(4);
    expect(s2.top).toEqual({ id: 'caffeine', name: 'Кофеин', level: 5 });
  });
});
