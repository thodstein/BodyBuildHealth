/**
 * combat-pro8-diary-ru.test.ts — плеер пишет в дневник РУССКОЕ имя упражнения
 * ('Жим лёжа'), а группировка трендов понимала только английские id. Из-за этого
 * buildDiaryTrendCB возвращал null, и авторегуляция по дневнику молча не работала.
 * Плюс: разминка лёгких весов больше не схлопывается в один вес.
 */
import { describe, it, expect } from 'vitest';
import { combatDiaryGroupFor, buildDiaryTrendCB } from '../combat-diary.engine';
import { rescaleWarmup } from '../../../ui/screens/combat/combat-edit-guard';

const dayAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

describe('PRO-8: дневник понимает русские имена упражнений', () => {
  it('группы распознаются по RU-имени', () => {
    expect(combatDiaryGroupFor('Жим лёжа')).toBe('push');
    expect(combatDiaryGroupFor('Присед')).toBe('legs');
    expect(combatDiaryGroupFor('Мёртвый жук')).toBe('core');
    expect(combatDiaryGroupFor('Шея с упряжью (разгибание)')).toBe('neck');
    expect(combatDiaryGroupFor('Щипок блинов')).toBe('grip');
    expect(combatDiaryGroupFor('Лэндмайн ротация')).toBe('rotational');
    expect(combatDiaryGroupFor('Подтягивания')).toBe('pull');
  });

  it('тренд строится по RU-именам (раньше — пусто)', () => {
    const logs = [
      { date: dayAgo(10), exerciseName: 'Жим лёжа', sets: [{ weight: 85, reps: 6 }] },
      { date: dayAgo(40), exerciseName: 'Жим лёжа', sets: [{ weight: 80, reps: 6 }] },
    ];
    const trend = buildDiaryTrendCB(logs);
    expect(trend).toBeTruthy();
    expect(trend!.some((t) => t.group === 'push' && t.changePct > 0)).toBe(true);
  });
});

describe('PRO-8: разминка лёгких весов остаётся лестницей', () => {
  it('25 кг: рамп не схлопывается в один вес', () => {
    const sets = [40, 60, 75, 85].map((w) => ({ reps: 5, rir: 4, weight: w }));
    const out = rescaleWarmup(100, 25, sets as any)!;
    const weights = out.map((s) => s.weight);
    expect(weights.every((w) => w <= 25)).toBe(true);
    expect(weights[0]).toBeLessThan(weights[weights.length - 1]);
    expect(new Set(weights).size).toBeGreaterThan(1);
  });

  it('тяжёлый вес по-прежнему не ниже 20 кг', () => {
    const sets = [40, 60, 75, 85].map((w) => ({ reps: 5, rir: 4, weight: w }));
    const out = rescaleWarmup(100, 90, sets as any)!;
    expect(out[0].weight).toBeGreaterThanOrEqual(20);
  });
});
