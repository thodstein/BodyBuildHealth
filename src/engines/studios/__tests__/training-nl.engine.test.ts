import { describe, it, expect } from 'vitest';
import { parseSetLine, parseSetLines } from '../training-nl.engine';

describe('training-nl.engine — shorthand ввод подходов (X-05)', () => {
  it('100x8@9 → вес 100, 8 повторов, RPE 9', () => {
    expect(parseSetLine('100x8@9')).toEqual({
      exerciseName: null,
      weightKg: 100,
      reps: 8,
      rpe: 9,
      rir: undefined,
    });
  });

  it('поддерживает пробелы, запятую, кг, RPE/RIR и регистр', () => {
    expect(parseSetLine('102,5 кг x 5 @ RPE 8.5')).toMatchObject({ weightKg: 102.5, reps: 5, rpe: 8.5 });
    expect(parseSetLine('80*10 @ RIR 2')).toMatchObject({ weightKg: 80, reps: 10, rir: 2 });
    expect(parseSetLine('100 X 8 @ 9')).toMatchObject({ weightKg: 100, reps: 8, rpe: 9 });
  });

  it('выделяет название упражнения перед числами', () => {
    expect(parseSetLine('Жим лёжа 100x8@9')).toMatchObject({
      exerciseName: 'Жим лёжа',
      weightKg: 100,
      reps: 8,
      rpe: 9,
    });
    expect(parseSetLine('Присед 140 x 5 @ 8')).toMatchObject({
      exerciseName: 'Присед',
      weightKg: 140,
      reps: 5,
      rpe: 8,
    });
  });

  it('без веса: повторы и RPE/имя', () => {
    expect(parseSetLine('x10@8')).toMatchObject({ weightKg: null, reps: 10, rpe: 8 });
    expect(parseSetLine('Подтягивания x10@8')).toMatchObject({
      exerciseName: 'Подтягивания',
      weightKg: null,
      reps: 10,
      rpe: 8,
    });
    expect(parseSetLine('брусья 10')).toMatchObject({ exerciseName: 'брусья', weightKg: null, reps: 10 });
  });

  it('невалидные/пустые строки → null/[]', () => {
    expect(parseSetLine('')).toBeNull();
    expect(parseSetLine('   ')).toBeNull();
    expect(parseSetLine('жим лёжа')).toBeNull();
    expect(parseSetLine('100x0@9')).toBeNull();
    expect(parseSetLine('100x200@9')).toBeNull();
    expect(parseSetLine('-10x5@9')).toBeNull();
  });

  it('RPE вне 1–10 игнорируется, reps/weight остаются', () => {
    const r = parseSetLine('100x8@15');
    expect(r).toMatchObject({ weightKg: 100, reps: 8 });
    expect(r?.rpe).toBeUndefined();
  });

  it('пакетный разбор строк/; / |', () => {
    const out = parseSetLines('Жим 100x8@9\nПрисед 140x5@8; тяга 180x3 | мусор');
    expect(out).toHaveLength(3);
    expect(out.map((x) => x.exerciseName)).toEqual(['Жим', 'Присед', 'тяга']);
    expect(out.map((x) => x.weightKg)).toEqual([100, 140, 180]);
  });
});
