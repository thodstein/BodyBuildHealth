/**
 * manual-volume-warmup-hybrid.test.ts — консистентность объёма/качества ручного конструктора:
 *  - разминочные активаторы (`warmupActivator`) не входят в объём/MRV/кэш (как в validateProgram);
 *  - hybrid формы (2) (`plInBbWeeks:false`, сила в `plRef.sourceCycleId`) учитывает
 *    ПЛ-дни LMS-цикла, а embedded-гибрид (форма 1) не разворачивает цикл повторно.
 */
import { describe, expect, it } from 'vitest';
import type { UserProgram, UserWeek, UserSession, UserBlock, UserSet } from '../../user-program/user-program.types';
import { createBlank, validateProgram } from '../../user-program/program-store';
import { analyzeManualVolume } from '../manual-volume.engine';
import { computePlanQualityFor } from '../manual-quality.engine';

function sets(count: number, overrides: Partial<UserSet> = {}): UserSet[] {
  return Array.from({ length: count }, () => ({ reps: 8, rir: 2, weight: 100, restSec: 120, ...overrides }));
}

function block(
  id: string,
  muscle: string,
  exerciseName: string,
  setCount: number,
  extra: Partial<UserBlock> = {},
): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName,
    muscle,
    role: 'primary',
    sets: sets(setCount),
    ...extra,
  };
}

function session(id: string, blocks: UserBlock[], focus = ''): UserSession {
  return { id, name: `День ${id}`, focus, dayOfWeek: 0, blocks };
}

function week(n: number, sessions: UserSession[], overrides: Partial<UserWeek> = {}): UserWeek {
  return { week: n, phase: 'accumulation', deload: false, sessions, ...overrides };
}

/** ББ-программа 1×1: обычные блоки + опциональный блок-активатор (по умолчанию 20 сетов груди). */
function makeWarmupBbProgram(opts: { withActivator: boolean; activatorActive?: boolean }): UserProgram {
  const program = createBlank('bb');
  program.meta.id = opts.activatorActive === false ? 'bb-warmup-counted' : 'bb-warmup';
  program.meta.title = 'Проверка активатора';
  program.meta.level = 'intermediate';
  program.meta.weeks = 1;
  program.meta.daysPerWeek = 1;
  const blocks: UserBlock[] = [
    block('b-chest', 'chest', 'Жим штанги лёжа', 5),
    block('b-back', 'back', 'Тяга штанги в наклоне', 4),
    block('b-quads', 'quads', 'Приседания со штангой', 4),
  ];
  if (opts.withActivator) {
    blocks.unshift(
      block('b-act', 'chest', 'Разминка плеч', 20, {
        type: 'accessory',
        role: 'accessory',
        warmupActivator: opts.activatorActive === false ? false : true,
        sets: sets(20, { reps: 15, rir: 4, weight: 20 }),
      }),
    );
  }
  program.bb!.weeks = [week(1, [session('s1', blocks)])];
  return program;
}

describe('warmupActivator не входит в объём/лимиты/качество', () => {
  it('analyzeManualVolume: активатор не меняет peak/perMuscle/session-счётчики', () => {
    const base = analyzeManualVolume(makeWarmupBbProgram({ withActivator: false }), 'intermediate');
    const active = analyzeManualVolume(makeWarmupBbProgram({ withActivator: true }), 'intermediate');

    expect(active.peakEffective).toEqual(base.peakEffective);
    expect(active.peakDirect).toEqual(base.peakDirect);
    expect(active.avgEffective).toEqual(base.avgEffective);
    expect(active.weeks[0].totals).toEqual(base.weeks[0].totals);
    expect(active.issues).toEqual(base.issues);
    expect(active.weeks[0].sessions[0]).toMatchObject({
      directSets: base.weeks[0].sessions[0].directSets,
      effectiveSets: base.weeks[0].sessions[0].effectiveSets,
      exerciseCount: base.weeks[0].sessions[0].exerciseCount,
    });
    // Контроль: тот же блок без флага действительно считается (5 + 20 = 25 сетов груди).
    expect(active.peakEffective.chest).toBe(5);
    const counted = analyzeManualVolume(
      makeWarmupBbProgram({ withActivator: true, activatorActive: false }),
      'intermediate',
    );
    expect(counted.peakEffective.chest).toBe(25);
  });

  it('computePlanQualityFor и validateProgram согласованы: активатор не вызывает MRV_EXCEED', () => {
    const baseProgram = makeWarmupBbProgram({ withActivator: false });
    const activeProgram = makeWarmupBbProgram({ withActivator: true });

    const qBase = computePlanQualityFor(baseProgram, 'intermediate');
    const qActive = computePlanQualityFor(activeProgram, 'intermediate');
    expect(qActive.perMuscle).toEqual(qBase.perMuscle);
    expect(qActive.score).toBe(qBase.score);
    expect(qActive.issues).toEqual(qBase.issues);
    // V2 (session-кап/RIR-профиль, CalcQualityTab) тоже не видит активатор.
    const qV2Base = computePlanQualityFor(baseProgram, 'intermediate', { enableV2: true });
    const qV2Active = computePlanQualityFor(activeProgram, 'intermediate', { enableV2: true });
    expect(qV2Active).toEqual(qV2Base);

    // 20 сетов активатора > MRV груди (20) если бы считались — а с флагом их нет.
    expect(validateProgram(activeProgram).filter((i) => i.code === 'MRV_EXCEED')).toEqual([]);

    // Контроль: без флага те же 20 сетов дают MRV_EXCEED и перегруз груди в качестве.
    const countedProgram = makeWarmupBbProgram({ withActivator: true, activatorActive: false });
    expect(validateProgram(countedProgram).some((i) => i.code === 'MRV_EXCEED' && i.muscle === 'chest')).toBe(true);
    const qCounted = computePlanQualityFor(countedProgram, 'intermediate');
    expect(qCounted.perMuscle.find((m) => m.muscle === 'chest')?.status).toBe('over');
  });

  it('in-place переключение warmupActivator ловится кэшем (и обратно), изменение сетов тоже', () => {
    const program = makeWarmupBbProgram({ withActivator: true });
    const wk = program.bb!.weeks[0];
    const act = wk.sessions[0].blocks.find((b) => b.warmupActivator === true)!;
    expect(act).toBeTruthy();

    const first = analyzeManualVolume(program, 'intermediate');
    expect(first.peakEffective.chest).toBe(5);

    // In-place: те же объекты/поля, меняется только флаг активатора.
    act.warmupActivator = false;
    const second = analyzeManualVolume(program, 'intermediate');
    expect(second.peakEffective.chest).toBe(25);

    act.warmupActivator = true;
    const third = analyzeManualVolume(program, 'intermediate');
    expect(third.peakEffective.chest).toBe(5);

    // Изменение числа сетов обычного блока по-прежнему ломает кэш.
    const regular = wk.sessions[0].blocks.find((b) => b.id === 'b-chest')!;
    regular.sets.push({ reps: 8, rir: 2, weight: 100 });
    const fourth = analyzeManualVolume(program, 'intermediate');
    expect(fourth.peakEffective.chest).toBe(6);
  });
});

function hybridBbWeek(weekNumber: number): UserWeek {
  return week(weekNumber, [
    session(`bb-chest-${weekNumber}`, [block(`bb-c-${weekNumber}`, 'chest', 'Жим штанги лёжа', 3)], 'chest'),
    session(`bb-back-${weekNumber}`, [block(`bb-b-${weekNumber}`, 'back', 'Тяга штанги в наклоне', 3)], 'back'),
  ]);
}

/** Hybrid форма (2): bbWeeks — только ББ-дни, ПЛ-сила в plRef.sourceCycleId. */
function makeSplitHybrid(withCycle = true): UserProgram {
  const program = createBlank('hybrid');
  program.meta.id = withCycle ? 'hybrid-split' : 'hybrid-split-bb-only';
  program.meta.title = 'Hybrid split';
  program.meta.level = 'intermediate';
  program.meta.daysPerWeek = 2;
  program.meta.weeks = 2;
  program.hybrid = {
    ...program.hybrid!,
    plRef: { sourceCycleId: withCycle ? 'cycle-01' : '', sessionIndices: [0, 1, 2] },
    bbWeeks: [hybridBbWeek(1), hybridBbWeek(2)],
    workMax: { squat: 150, bench: 100, deadlift: 180 },
    level: 'intermediate',
    weeksOverride: 2,
    plInBbWeeks: false,
  };
  return program;
}

/** Embedded hybrid (форма 1): тяжёлые ПЛ-дни уже внутри bbWeeks (focus 'squat'). */
function makeEmbeddedHybrid(plInBbWeeks: boolean | undefined, cycleId = 'cycle-01'): UserProgram {
  const program = createBlank('hybrid');
  program.meta.id = `hybrid-embedded-${String(plInBbWeeks)}-${cycleId || 'none'}`;
  program.meta.title = 'Hybrid embedded';
  program.meta.level = 'intermediate';
  program.meta.daysPerWeek = 1;
  program.meta.weeks = 1;
  program.hybrid = {
    ...program.hybrid!,
    plRef: { sourceCycleId: cycleId, sessionIndices: [0] },
    bbWeeks: [week(1, [session('emb-squat', [block('emb-b1', 'quads', 'Приседания со штангой', 5)], 'squat')])],
    workMax: { squat: 150, bench: 100, deadlift: 180 },
    level: 'intermediate',
    weeksOverride: 1,
    ...(plInBbWeeks !== undefined ? { plInBbWeeks } : {}),
  };
  return program;
}

describe('hybrid форма (2): объём/качество учитывают ПЛ-часть LMS-цикла', () => {
  it('analyzeManualVolume объединяет bbWeeks с днями цикла и видит грудь/спину/квадрицепсы', () => {
    const withPl = analyzeManualVolume(makeSplitHybrid(true), 'intermediate');
    const bbOnly = analyzeManualVolume(makeSplitHybrid(false), 'intermediate');

    // Недели объединены по номеру: 2 ББ-дня + 3 ПЛ-дня цикла, без дублей недель.
    expect(withPl.weeks).toHaveLength(2);
    expect(withPl.weeks[0].sessions).toHaveLength(5);
    expect(bbOnly.weeks[0].sessions).toHaveLength(2);

    // ПЛ-упражнения цикла дают вклад в грудь (жим), спину (тяга) и квадрицепсы (присед).
    expect(withPl.peakEffective.chest).toBeGreaterThan(bbOnly.peakEffective.chest);
    expect(withPl.peakEffective.back).toBeGreaterThan(bbOnly.peakEffective.back);
    expect(withPl.peakEffective.quads ?? 0).toBeGreaterThan(0);
    expect(bbOnly.peakEffective.quads ?? 0).toBe(0);

    // Никаких выдуманных ключей из LMS-групп (ПР/ЖМ/ТГ/ОФП) в итогах.
    for (const key of Object.keys(withPl.peakEffective)) {
      expect(['пр', 'жм', 'тг', 'офп', 'сфп']).not.toContain(key);
    }
  });

  it('computePlanQualityFor видит ПЛ-вклад: без цикла грудь/квадрицепсы были бы в недоборе', () => {
    const qWith = computePlanQualityFor(makeSplitHybrid(true), 'intermediate');
    const qBb = computePlanQualityFor(makeSplitHybrid(false), 'intermediate');

    const chestWith = qWith.perMuscle.find((m) => m.muscle === 'chest');
    const chestBb = qBb.perMuscle.find((m) => m.muscle === 'chest');
    expect(chestWith?.peakSets ?? 0).toBeGreaterThan(chestBb?.peakSets ?? 0);
    expect(qWith.perMuscle.find((m) => m.muscle === 'quads')?.peakSets ?? 0).toBeGreaterThan(0);
    expect(qBb.perMuscle.find((m) => m.muscle === 'quads')).toBeUndefined();
    // С ПЛ-частью грудь уже не «low» (без цикла 3 сета < MEV 8).
    expect(chestWith?.status).not.toBe('low');
    expect(qWith.issues.some((i) => i.startsWith('⬇ chest'))).toBe(false);
    expect(qBb.issues.some((i) => i.startsWith('⬇ chest'))).toBe(true);
  });

  it('гибрид с пустыми bbWeeks, но валидным циклом оценивается по неделям цикла', () => {
    const program = makeSplitHybrid(true);
    program.hybrid!.bbWeeks = [];
    const ana = analyzeManualVolume(program, 'intermediate');
    expect(ana.weeks).toHaveLength(2);
    expect(ana.weeks[0].sessions).toHaveLength(3);
    expect(ana.peakEffective.chest ?? 0).toBeGreaterThan(0);
    expect(ana.peakEffective.quads ?? 0).toBeGreaterThan(0);

    const q = computePlanQualityFor(program, 'intermediate');
    expect(q.perMuscle.find((m) => m.muscle === 'chest')?.peakSets ?? 0).toBeGreaterThan(0);
    expect(q.issues.some((i) => i.includes('Программа пуста'))).toBe(false);
  });
});

describe('hybrid форма (1) embedded: цикл не считается дважды', () => {
  it('plInBbWeeks:true и старый focus-признак не добавляют недели/объём LMS-цикла', () => {
    for (const flag of [true, undefined] as const) {
      const withCycle = makeEmbeddedHybrid(flag, 'cycle-01');
      const withoutCycle = makeEmbeddedHybrid(flag, '');
      const anaWith = analyzeManualVolume(withCycle, 'intermediate');
      const anaWithout = analyzeManualVolume(withoutCycle, 'intermediate');

      expect(anaWith.weeks).toHaveLength(1);
      expect(anaWith.weeks[0].sessions).toHaveLength(1);
      expect(anaWith.peakEffective).toEqual(anaWithout.peakEffective);
      expect(anaWith.peakEffective.quads).toBe(5);
      expect(anaWith.peakEffective.chest ?? 0).toBe(0);

      const qWith = computePlanQualityFor(withCycle, 'intermediate');
      const qWithout = computePlanQualityFor(withoutCycle, 'intermediate');
      expect(qWith.perMuscle).toEqual(qWithout.perMuscle);
      expect(qWith.score).toBe(qWithout.score);
      expect(qWith.perMuscle.find((m) => m.muscle === 'quads')?.peakSets).toBe(5);
    }
  });
});
