/**
 * manual-engines-audit-fixes.test.ts — регрессии по итогам аудита движков ручного
 * планировщика: phase (tempo/rest), draft (>16 недель), quality (PL/LMS),
 * autoreg (insertDeloadWeek / hybrid weeksOverride).
 */
import { describe, expect, it } from 'vitest';
import { applyPhaseModulation } from '../manual-phase.engine';
import { autodraftBBPlan } from '../manual-draft.engine';
import { computePlanQualityFor } from '../manual-quality.engine';
import { insertDeloadWeek } from '../manual-autoreg.engine';
import { bulkProgressWeeks } from '../manual-progression.engine';
import { applyTaperToProgram } from '../manual-periodization-pro.engine';
import { createBlank, validateProgram } from '../../user-program/program-store';
import type { UserProgram, UserWeek } from '../../user-program/user-program.types';

function makePhaseWeek(): UserWeek[] {
  return [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's1',
          name: 'День 1',
          focus: 'chest',
          blocks: [
            {
              id: 'b1',
              type: 'compound',
              exerciseName: 'Test chest',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 8, rir: 2, weight: 100, restSec: 60, tempo: '4-1-1-0' },
                { reps: 8, rir: 2, weight: 100 },
              ],
            },
          ],
        },
      ],
    },
  ];
}

describe('applyPhaseModulation — пользовательский темп/отдых приоритетнее фазы', () => {
  it('сохраняет явные tempo сетов и restSec 60, пустой tempo получает фазовый', () => {
    const out = applyPhaseModulation(makePhaseWeek(), {
      goal: 'mass',
      level: 'intermediate',
      weeksTotal: 4,
    });
    const block = out[0].sessions[0].blocks[0];
    const withTempo = block.sets[0];
    const emptyTempo = block.sets[1];
    expect(withTempo.tempo).toBe('4-1-1-0');
    expect(withTempo.restSec).toBe(60);
    // Фаза накопления (mass) — 3-1-1-0; пустой tempo заполняется фазовым.
    expect(emptyTempo.tempo).toBe('3-1-1-0');
    expect(block.tempoSpec).toBe('3-1-1-0');
    expect(emptyTempo.restSec).toBeGreaterThan(0);
  });

  it('сохраняет явный tempoSpec блока и не перезаписывает его фазой', () => {
    const weeks = makePhaseWeek();
    weeks[0].sessions[0].blocks[0].tempoSpec = '4-1-1-0';
    weeks[0].sessions[0].blocks[0].sets[1].tempo = '';
    const out = applyPhaseModulation(weeks, { goal: 'mass', level: 'intermediate', weeksTotal: 4 });
    const block = out[0].sessions[0].blocks[0];
    expect(block.tempoSpec).toBe('4-1-1-0');
    expect(block.sets[1].tempo).toBe('4-1-1-0');
  });
});

describe('autodraftBBPlan — циклическое продление >16 недель', () => {
  it('недели 17+ повторяют исходный 16-недельный цикл фаз/делодов, а не неделю 1', () => {
    const plan = autodraftBBPlan({
      level: 'intermediate',
      goal: 'mass',
      daysPerWeek: 4,
      weeks: 20,
    });
    expect(plan.weeks).toHaveLength(20);
    const cycle = plan.weeks.slice(0, 16).map((w) => `${w.phase}|${w.deload}`);
    for (let w = 17; w <= 20; w++) {
      expect(`${plan.weeks[w - 1].phase}|${plan.weeks[w - 1].deload}`).toBe(cycle[(w - 1) % 16]);
    }
    const tail = plan.weeks.slice(16).map((w) => `${w.phase}|${w.deload}`);
    expect(new Set(tail).size).toBeGreaterThan(1);
  });
});

function makePlCustomProgram(weeksCount = 4): UserProgram {
  const week = (n: number) => ({
    week: n,
    phase: 'accumulation' as const,
    deload: false,
    days: [
      {
        name: 'Присед',
        exercises: [
          {
            name: 'Приседания',
            lift: 'squat' as const,
            muscle: 'legs',
            sets: [{ pct: 0.75, reps: 5, sets: 10, rir: 2 }],
          },
        ],
      },
      {
        name: 'Жим',
        exercises: [
          {
            name: 'Жим лёжа',
            lift: 'bench' as const,
            muscle: 'chest',
            sets: [{ pct: 0.75, reps: 5, sets: 10, rir: 2 }],
          },
        ],
      },
      {
        name: 'Тяга',
        exercises: [
          {
            name: 'Становая тяга',
            lift: 'dead' as const,
            muscle: 'back',
            sets: [{ pct: 0.75, reps: 5, sets: 10, rir: 2 }],
          },
        ],
      },
    ],
  });
  return {
    meta: {
      id: 'pl-custom-q',
      title: 'PL custom',
      author: '',
      goal: 'pl_strength',
      level: 'intermediate',
      daysPerWeek: 3,
      weeks: weeksCount,
      direction: 'pl',
      createdAt: '',
      updatedAt: '',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: Array.from({ length: weeksCount }, (_, i) => week(i + 1)),
    },
  };
}

function makeLmsProgram(cycleId: string): UserProgram {
  return {
    meta: {
      id: `pl-lms-${cycleId}`,
      title: 'PL LMS',
      author: '',
      goal: 'pl_strength',
      level: 'intermediate',
      daysPerWeek: 3,
      weeks: 12,
      direction: 'pl',
      createdAt: '',
      updatedAt: '',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: cycleId,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: { squat: 150, bench: 100, dead: 180 },
    },
  };
}

describe('computePlanQualityFor — PL custom и LMS без ложного недогруза', () => {
  it('кастомная PL-программа с нормальным объёмом получает средние и не low', () => {
    const q = computePlanQualityFor(makePlCustomProgram(), 'intermediate');
    const byMuscle = Object.fromEntries(q.perMuscle.map((m) => [m.muscle, m]));
    expect(byMuscle.legs?.avgSets).toBe(10);
    expect(byMuscle.chest?.avgSets).toBe(10);
    expect(byMuscle.back?.avgSets).toBe(10);
    expect(q.perMuscle.some((m) => m.status === 'low')).toBe(false);
    expect(q.issues.some((i) => i.includes('недогруз'))).toBe(false);
    expect(q.score).toBeGreaterThanOrEqual(95);
  });

  it('кастомная PL-программа без muscle восстанавливает группы по lift', () => {
    const prog = makePlCustomProgram(1);
    for (const d of prog.pl!.customWeeks![0].days) {
      for (const ex of d.exercises) delete ex.muscle;
    }
    const q = computePlanQualityFor(prog, 'intermediate');
    expect(q.perMuscle.map((m) => m.muscle).sort()).toEqual(['back', 'chest', 'legs']);
    expect(q.perMuscle.some((m) => m.status === 'low')).toBe(false);
    expect(q.score).toBeGreaterThanOrEqual(95);
  });

  it('PL LMS-цикл не получает ложный low/недогруз', () => {
    const q = computePlanQualityFor(makeLmsProgram('cycle-01'), 'intermediate');
    expect(q.perMuscle.length).toBeGreaterThan(0);
    expect(q.perMuscle.some((m) => m.status === 'low')).toBe(false);
    expect(q.issues.some((i) => i.includes('недогруз'))).toBe(false);
    expect(q.issues.join(' ')).not.toContain('Программа пуста');
    expect(q.score).toBeGreaterThanOrEqual(90);
  });

  it('LMS без найденного цикла — нейтральное «не оценено», без штрафа и ложных low', () => {
    const q = computePlanQualityFor(makeLmsProgram('missing-cycle'), 'intermediate');
    expect(q.perMuscle.some((m) => m.status === 'low')).toBe(false);
    expect(q.issues.join(' ')).not.toContain('недогруз');
    expect(q.issues.join(' ')).not.toContain('Программа пуста');
    expect(q.issues.some((i) => i.includes('не оценён'))).toBe(true);
    expect(q.score).toBe(100);
  });
});

function makeSimpleBbWeek(weekNumber: number): UserWeek {
  return {
    week: weekNumber,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `s${weekNumber}`,
        name: 'День 1',
        focus: 'chest',
        blocks: [
          {
            id: `b${weekNumber}`,
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: Array.from({ length: 4 }, () => ({ reps: 8, rir: 2, weight: 100, restSec: 120 })),
          },
        ],
      },
    ],
  };
}

describe('bulkProgressWeeks — пирамиды/бэкофф не выравниваются', () => {
  it('double progression прогрессирует каждый сет от своих значений, сохраняя пирамиду', () => {
    const prog = createBlank('bb');
    prog.meta.weeks = 2;
    const pyramid = [
      { reps: 10, rir: 2, weight: 60, restSec: 120 },
      { reps: 8, rir: 2, weight: 80, restSec: 120 },
      { reps: 6, rir: 2, weight: 100, restSec: 120 },
    ];
    prog.bb!.weeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's1',
            name: 'День 1',
            focus: 'chest',
            blocks: [
              {
                id: 'b1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: pyramid.map((s) => ({ ...s })),
              },
            ],
          },
        ],
      },
      { week: 2, phase: 'accumulation', deload: false, sessions: [] },
    ];
    const res = bulkProgressWeeks(prog, 1, 1, {
      strategy: 'double_progression',
      totalWeeks: 2,
    });
    expect(res.changedBlocks).toBe(1);
    const sets = res.program.bb!.weeks[0].sessions[0].blocks[0].sets;
    expect(sets.map((s) => s.weight)).toEqual([60, 80, 100]);
    expect(sets.map((s) => s.reps)).toEqual([11, 9, 7]);
    expect(sets.map((s) => s.rir)).toEqual([1, 1, 1]);
    // Гетерогенность пирамиды сохранена (не три одинаковых сета).
    expect(new Set(sets.map((s) => `${s.weight}|${s.reps}`)).size).toBe(3);
  });
});

describe('applyTaperToProgram — флаги, идемпотентность, пустые блоки', () => {
  function taperProgram(): UserProgram {
    const mkWeek = (n: number, deload = false): UserWeek => ({
      week: n,
      phase: deload ? 'deload' : 'accumulation',
      deload,
      ...(deload ? { deloadApplied: true } : {}),
      sessions: [
        {
          id: `s${n}`,
          name: 'День 1',
          focus: 'chest',
          blocks: [
            {
              id: `b${n}`,
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: Array.from({ length: 4 }, () => ({ reps: 8, rir: 2, weight: 100, restSec: 120 })),
            },
            {
              id: `empty${n}`,
              type: 'isolation',
              exerciseName: 'Разводка',
              muscle: 'chest',
              role: 'accessory',
              sets: [],
            },
          ],
        },
      ],
    });
    return {
      meta: {
        id: 'taper-test',
        title: 'Taper',
        author: '',
        goal: 'hypertrophy',
        level: 'intermediate',
        daysPerWeek: 1,
        weeks: 4,
        direction: 'bb',
        createdAt: '',
        updatedAt: '',
        source: 'custom',
      },
      bb: {
        direction: 'bb',
        microcycleTemplate: { daySlots: [] },
        volumeBudget: {},
        progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
        constraints: { equipment: [] },
        weeks: [mkWeek(1), mkWeek(2), mkWeek(3), mkWeek(4, true)],
      },
    };
  }

  it('последняя deload-неделя становится peaking с deload=false; пустой блок не получает {}', () => {
    const out = applyTaperToProgram(taperProgram(), { weeks: 1, mode: 'classic', volumeMultLast: 0.5, rirAddLast: 2 });
    const last = out.bb!.weeks[3];
    expect(last.phase).toBe('peaking');
    expect(last.deload).toBe(false);
    expect(last.deloadApplied).toBeUndefined();
    expect(last.sessions[0].blocks[0].sets).toHaveLength(2);
    expect(last.sessions[0].blocks[0].sets[0].rir).toBe(4);
    const empty = last.sessions[0].blocks[1];
    expect(empty.sets).toEqual([]);
  });

  it('повторный taper не режет подходы и не добавляет {} второй раз', () => {
    const once = applyTaperToProgram(taperProgram(), {
      weeks: 2,
      mode: 'classic',
      volumeMultLast: 0.5,
      rirAddLast: 2,
    });
    // Повторный проход должен снять deloadApplied, даже если он снова оказался на неделе.
    const onceWithDeloadFlag: UserProgram = {
      ...once,
      bb: {
        ...once.bb!,
        weeks: once.bb!.weeks.map((w, index) => (index === 3 ? { ...w, deloadApplied: true } : w)),
      },
    };
    const twice = applyTaperToProgram(onceWithDeloadFlag, {
      weeks: 2,
      mode: 'classic',
      volumeMultLast: 0.5,
      rirAddLast: 2,
    });
    const last1 = once.bb!.weeks[3];
    const last2 = twice.bb!.weeks[3];
    expect(last1.sessions[0].blocks[0].sets).toHaveLength(2);
    expect(last2.sessions[0].blocks[0].sets).toHaveLength(2);
    expect(last2.sessions[0].blocks[0].sets[0].rir).toBe(4);
    expect(last2.sessions[0].blocks[1].sets).toEqual([]);
    expect((last1 as any).taperApplied).toBe(true);
    expect((last2 as any).taperApplied).toBe(true);
    expect(last2.deloadApplied).toBeUndefined();
    expect(last2.phase).toBe('peaking');
    expect(last2.deload).toBe(false);
  });
});

describe('insertDeloadWeek — deloadApplied и hybrid weeksOverride', () => {
  it('BB: вставленная неделя получает deloadApplied: true', () => {
    const prog = createBlank('bb');
    prog.meta.weeks = 2;
    prog.bb!.weeks = [makeSimpleBbWeek(1), makeSimpleBbWeek(2)];
    const out = insertDeloadWeek(prog, 1);
    expect(out.bb!.weeks).toHaveLength(3);
    expect(out.bb!.weeks[1]).toMatchObject({
      week: 2,
      phase: 'deload',
      deload: true,
      deloadApplied: true,
    });
    expect(out.bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(2);
    expect(out.bb!.weeks[1].sessions[0].blocks[0].sets[0].weight).toBe(60);
  });

  it('Hybrid: синхронизирует weeksOverride и meta.weeks (валидация без mismatch)', () => {
    const prog = createBlank('hybrid');
    prog.meta.weeks = 2;
    prog.hybrid!.bbWeeks = [makeSimpleBbWeek(1), makeSimpleBbWeek(2)];
    prog.hybrid!.weeksOverride = 2;
    const out = insertDeloadWeek(prog, 1);
    expect(out.hybrid!.bbWeeks).toHaveLength(3);
    expect(out.hybrid!.bbWeeks[1]).toMatchObject({ phase: 'deload', deload: true, deloadApplied: true });
    expect(out.hybrid!.weeksOverride).toBe(3);
    expect(out.meta.weeks).toBe(3);
    expect(validateProgram(out).filter((i) => i.level === 'error' && i.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);
  });
});
