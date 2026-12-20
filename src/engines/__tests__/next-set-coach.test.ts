import { describe, it, expect } from 'vitest';
import { suggestNextSet } from '../next-set-coach.engine';

describe('next-set-coach.engine: единая рекомендация следующего подхода', () => {
  it('без прошлого подхода возвращает план и не выдумывает RIR', () => {
    const s = suggestNextSet({ target: { weight: 80, reps: 8, rir: null } });
    expect(s.weight).toBe(80);
    expect(s.reps).toBe(8);
    expect(s.rir).toBeNull();
    expect(s.label).toContain('RIR —');
    expect(s.actionable).toBe(false);
    expect(s.source).toBe('plan');
  });

  it('RPE выше цели на 2+ → снижает вес на шаг профиля', () => {
    const s = suggestNextSet({
      target: { weight: 82.5, reps: 8, rir: 2 },
      lastSet: { weight: 82.5, reps: 8, rpe: 10 },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(80);
    expect(s.reps).toBe(8);
    expect(s.source).toBe('rpe');
    expect(s.actionable).toBe(true);
    expect(s.reason).toContain('−2.5');
  });

  it('RPE ниже цели на 2+ → повышает вес; шаг берётся из профиля (1 кг)', () => {
    const s = suggestNextSet({
      target: { weight: 81, reps: 8, rir: 2 },
      lastSet: { weight: 81, reps: 8, rpe: 6 },
      stepKg: 1,
    });
    expect(s.weight).toBe(82);
    expect(s.source).toBe('rpe');
  });

  it('RIR ниже цели → снижает; RIR выше цели на 2+ → повышает', () => {
    const low = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 8, rir: 0 },
      stepKg: 2.5,
    });
    expect(low.weight).toBe(77.5);
    expect(low.source).toBe('rir');
    const high = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 8, rir: 4 },
      stepKg: 2.5,
    });
    expect(high.weight).toBe(82.5);
    expect(high.source).toBe('rir');
  });

  it('без оценки нагрузки повторяет факт и добирает плановые повторы', () => {
    const s = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 6, rpe: 0, rir: 0, rirMissing: true },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(80);
    expect(s.reps).toBe(8);
    expect(s.source).toBe('repeat');
    expect(s.reason).toContain('Без оценки');
  });

  it('разминочный прошлый подход не меняет рабочий вес', () => {
    const s = suggestNextSet({
      target: { weight: 100, reps: 5, rir: 2 },
      lastSet: { weight: 60, reps: 5, rpe: 10, setType: 'warmup' },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(100);
    expect(s.reps).toBe(5);
    expect(s.source).toBe('plan');
  });

  it('VBT-совет применяется и объясняется', () => {
    const s = suggestNextSet({
      target: { weight: 100, reps: 5, rir: 2 },
      lastSet: { weight: 100, reps: 5, rpe: 8 },
      vbt: { nextWeight: 95, reason: 'Потеря скорости 18% — снизить вес', actionable: true },
    });
    expect(s.weight).toBe(95);
    expect(s.source).toBe('vbt');
    expect(s.reason).toContain('Потеря скорости');
  });

  it('красная готовность запрещает повышение веса', () => {
    const s = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 8, rpe: 6 },
      stepKg: 2.5,
      readinessLevel: 'red',
    });
    expect(s.weight).toBe(80);
    expect(s.source).toBe('readiness');
    expect(s.reason).toContain('красная');
  });

  it('вес не уходит в минус и RIR сохраняется назначенный', () => {
    const s = suggestNextSet({
      target: { weight: 2.5, reps: 10, rir: 2 },
      lastSet: { weight: 2.5, reps: 10, rpe: 10 },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(0);
    expect(s.rir).toBe(2);
  });
});
