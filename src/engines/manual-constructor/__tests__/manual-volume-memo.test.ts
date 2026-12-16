/**
 * manual-volume-memo.test.ts — кэш analyzeManualVolume по неделям.
 *
 * 52-недельная программа: при иммутабельной замене одной недели движок должен
 * пересчитывать только её (indirect-вклад остальных недель берётся из кэша),
 * а in-place мутация недели обязана ломать кэш (сигнатура содержимого), а не
 * давать устаревший результат.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { UserProgram, UserWeek, UserSession, UserBlock } from '../../user-program/user-program.types';

const counters = vi.hoisted(() => ({ indirect: 0 }));

vi.mock('../../bb/bb-volume.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../bb/bb-volume.engine')>();
  return {
    ...actual,
    indirectMuscleContributions: (exercise: Parameters<typeof actual.indirectMuscleContributions>[0]) => {
      counters.indirect += 1;
      return actual.indirectMuscleContributions(exercise);
    },
  };
});

import { analyzeManualVolume } from '../manual-volume.engine';

const EXERCISES: Array<{ name: string; muscle: string; type: 'compound' | 'isolation' }> = [
  { name: 'Жим штанги лёжа', muscle: 'chest', type: 'compound' },
  { name: 'Тяга верхнего блока', muscle: 'back', type: 'compound' },
  { name: 'Приседания со штангой', muscle: 'quads', type: 'compound' },
  { name: 'Жим гантелей сидя', muscle: 'shoulders', type: 'compound' },
  { name: 'Подъём штанги на бицепс', muscle: 'biceps', type: 'isolation' },
];

let programSeq = 0;

function makeWeek(wi: number, tag: number): UserWeek {
  const sessions: UserSession[] = Array.from({ length: 4 }, (_, si) => {
    const blocks: UserBlock[] = EXERCISES.map((ex, bi) => ({
      id: `b-${tag}-${wi}-${si}-${bi}`,
      type: ex.type,
      exerciseName: ex.name,
      muscle: ex.muscle,
      role: bi === 0 ? 'primary' : 'accessory',
      // Разное число подходов по неделям — сигнатуры недель различаются, кэш cold-start честный.
      sets: Array.from({ length: 4 + (wi % 3) }, () => ({ reps: 8, rir: 2, weight: 80, restSec: 120 })),
    }));
    return {
      id: `s-${tag}-${wi}-${si}`,
      name: `День ${si + 1} · Н${wi + 1} · #${tag}`,
      focus: '',
      dayOfWeek: si,
      blocks,
    };
  });
  return {
    week: wi + 1,
    phase: wi % 5 === 4 ? 'deload' : 'accumulation',
    deload: wi % 5 === 4,
    sessions,
  };
}

function makeProgram(weeksCount = 52): UserProgram {
  const tag = ++programSeq;
  const weeks = Array.from({ length: weeksCount }, (_, wi) => makeWeek(wi, tag));
  return {
    meta: {
      id: 'volume-memo',
      title: 'Большая программа',
      author: '',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 4,
      weeks: weeksCount,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      weeks,
      microcycleTemplate: { daySlots: [] },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: [] },
      constraints: { equipment: [] },
    },
  } as UserProgram;
}

beforeEach(() => {
  counters.indirect = 0;
});

describe('analyzeManualVolume: кэш по неделям', () => {
  it('иммутабельная замена одной недели пересчитывает только её, не все 52', () => {
    const program = makeProgram();
    const first = analyzeManualVolume(program, 'intermediate');
    expect(counters.indirect).toBeGreaterThan(500);

    // Меняем одну неделю (10-ю): +1 подход в первом блоке первой сессии.
    const weeks = program.bb!.weeks.slice();
    const target = weeks[9];
    weeks[9] = {
      ...target,
      sessions: target.sessions.map((s, si) =>
        si === 0
          ? { ...s, blocks: s.blocks.map((b, bi) => (bi === 0 ? { ...b, sets: [...b.sets, { reps: 8, rir: 2 }] } : b)) }
          : s,
      ),
    };
    const updated: UserProgram = { ...program, bb: { ...program.bb!, weeks } };

    counters.indirect = 0;
    const second = analyzeManualVolume(updated, 'intermediate');

    // 1 неделя = 4 сессии × 4 compound-блока с indirect = 16 вызовов (не 52×16).
    expect(counters.indirect).toBeGreaterThan(0);
    expect(counters.indirect).toBeLessThanOrEqual(40);
    // Результат изменившейся недели обновился.
    expect(second.weeks[9].sessions[0].directSets).toBe(first.weeks[9].sessions[0].directSets + 1);
    expect(second.weeks[8].sessions[0].directSets).toBe(first.weeks[8].sessions[0].directSets);
  });

  it('in-place мутация недели обнаруживается сигнатурой (устаревший кэш не возвращается)', () => {
    const program = makeProgram();
    const first = analyzeManualVolume(program, 'intermediate');
    const before = first.weeks[20].sessions[0].directSets;

    counters.indirect = 0;
    // Мутация «как снаружи»: тот же объект недели/сессий/блока, push сета.
    program.bb!.weeks[20].sessions[0].blocks[0].sets.push({ reps: 8, rir: 2 });
    const second = analyzeManualVolume(program, 'intermediate');

    expect(counters.indirect).toBeGreaterThan(0);
    expect(counters.indirect).toBeLessThanOrEqual(40);
    expect(second.weeks[20].sessions[0].directSets).toBe(before + 1);
  });

  it('возвращённые объекты не разделяются с кэшем (мутация результата не портит следующий вызов)', () => {
    const program = makeProgram(6);
    const a = analyzeManualVolume(program, 'intermediate');
    const freshTotals = JSON.parse(JSON.stringify(a.weeks[0].totals));
    const freshPeak = { ...a.peakEffective };
    a.weeks[0].totals.chest = { direct: 9999, effective: 9999 };
    a.weeks[0].sessions[0].directSets = 9999;
    a.peakEffective.chest = 9999;

    const b = analyzeManualVolume(program, 'intermediate');
    expect(b.weeks[0].totals).toEqual(freshTotals);
    expect(b.weeks[0].sessions[0].directSets).not.toBe(9999);
    expect(b.peakEffective).toEqual(freshPeak);
  });
});
