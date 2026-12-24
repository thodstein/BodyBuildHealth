import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import {
  workMaxFromArmPlan,
  progressedArmWorkMaxFromPlan,
  armPlanToUserWeeks,
  buildArmBlock,
  nextArmWorkMax,
} from '../arm-annual';

describe('workMaxFromArmPlan (годовая автосборка)', () => {
  it('восстанавливает максимум из рабочего веса последней рабочей недели', () => {
    const plan: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'toproll',
        weeks: 8,
        workMax: { wrist_flexors: 80, pronators: 60 },
      } as any),
      { level: 'intermediate' },
    );
    const wm = workMaxFromArmPlan(plan);
    expect(wm.wrist_flexors).toBeGreaterThan(0);
    expect(wm.pronators).toBeGreaterThan(0);
    // Восстановление через % дня не должно давать фантастический максимум.
    expect(wm.wrist_flexors!).toBeLessThanOrEqual(160);
    expect(wm.pronators!).toBeLessThanOrEqual(120);
  });

  it('без весов и без плана — пусто, без исключения', () => {
    expect(workMaxFromArmPlan(null)).toEqual({});
    expect(progressedArmWorkMaxFromPlan(null)).toEqual({});
    const plan: any = {
      weeks: [{ week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', workSets: [{ weight: 0 }] }] }] }],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({});
    expect(progressedArmWorkMaxFromPlan(plan)).toEqual({});
  });

  it('явный workMax блока не завышается инференсом (синглы/weekLoad)', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist_flexors: 100 } },
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 96.6 }, { weight: 92 }] }],
            },
          ],
        },
      ],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({ wrist_flexors: 100 });
  });

  it('без явного максимума инференс по весу работает', () => {
    const plan: any = {
      weeks: [
        { week: 1, sessions: [{ exercises: [{ muscle: 'pronators', character: 'тяж', workSets: [{ weight: 82 }] }] }] },
      ],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({ pronators: 100 });
  });

  it('инференс различает памп 68% и лёгкое 65%', () => {
    const mk = (character: string, weight: number): any => ({
      weeks: [{ week: 1, sessions: [{ exercises: [{ muscle: 'pronators', character, workSets: [{ weight }] }] }] }],
    });
    expect(workMaxFromArmPlan(mk('памп', 68))).toEqual({ pronators: 100 });
    expect(workMaxFromArmPlan(mk('лёг', 65))).toEqual({ pronators: 100 });
  });

  it('синглы/изометрия не дают обратный максимум (завышение 0.92/0.82)', () => {
    const plan: any = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'pronators',
                  character: 'тяж',
                  workSets: [
                    { weight: 92, reps: 1 },
                    { weight: 80, reps: 1, technique: 'stress_single' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({});
  });

  it('exact-ключ важнее legacy-алиаса (wrist_flexors 60 vs wrist 70)', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist: 70, wrist_flexors: 60 } },
      weeks: [{ week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', workSets: [{ weight: 49 }] }] }] }],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({ wrist_flexors: 60 });
    const reversed: any = { ...plan, inputSnapshot: { workMax: { wrist_flexors: 60, wrist: 70 } } };
    expect(workMaxFromArmPlan(reversed)).toEqual({ wrist_flexors: 60 });
    expect(nextArmWorkMax(null, { wrist_flexors: 60, wrist: 70 } as any)).toEqual({ wrist_flexors: 60 });
  });

  it('legacy-алиас канонизируется, без дубля wrist + wrist_flexors', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist: 70 } },
      weeks: [
        {
          week: 1,
          sessions: [{ exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 57 }] }] }],
        },
      ],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({ wrist_flexors: 70 });
    expect(nextArmWorkMax(null, { wrist: 70, grip: 90 } as any)).toEqual({ wrist_flexors: 70, grip_support: 90 });
  });

  it('AMRAP и внешняя изометрия не дают обратный максимум (инференс без snapshot)', () => {
    const plan: any = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'pronators',
                  character: 'тяж',
                  loadMode: 'isometric',
                  workSets: [{ weight: 82, reps: 8, technique: 'none' }],
                },
                {
                  muscle: 'wrist_flexors',
                  character: 'тяж',
                  workSets: [
                    { weight: 120, reps: 'AMRAP' },
                    { weight: 82, reps: 8 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({ wrist_flexors: 100 });
  });

  it('auto-перенос прогрессирует от факта прошлого блока, но не выше +15%/блок', () => {
    // Мульти-блочная годовая сборка (parity #10): auto-наследование берёт
    // прогрессию от фактических весов последней рабочей недели прошлого блока
    // с безопасным капом +15%/блок. Явный snapshot остаётся точным.
    const level = 'intermediate';
    const first = buildArmBlock(
      { blockKey: 'arm-a', weeks: 4, phase: 'base' },
      {
        discipline: 'armwrestling',
        level,
        goal: 'strength',
        technique: 'balanced',
        workMax: { wrist_flexors: 80 },
      } as any,
      { level },
    );
    // Явный максимум в плане не переписывается инференсом.
    expect(workMaxFromArmPlan(first.armPlan)).toEqual({ wrist_flexors: 80 });
    const progressed = progressedArmWorkMaxFromPlan(first.armPlan);
    expect(progressed.wrist_flexors).toBeGreaterThan(80);
    expect(progressed.wrist_flexors).toBeLessThanOrEqual(80 * 1.15 + 1e-9);
    // nextArmWorkMax по умолчанию использует прогрессию прошлого блока.
    expect(nextArmWorkMax(first.armPlan, {})).toEqual(progressed);

    // Downstream с workMax из переноса (явный в config) держит его точно.
    const second = buildArmBlock(
      { blockKey: 'arm-b', weeks: 4, phase: 'strength' },
      {
        discipline: 'armwrestling',
        level,
        goal: 'strength',
        technique: 'balanced',
        workMax: progressed,
      } as any,
      { level },
    );
    const wm = (second.armPlan as any)?.inputSnapshot?.workMax || {};
    expect(wm.wrist_flexors).toBe(progressed.wrist_flexors);

    // Явный workMax downstream-блока остаётся точным даже при высоком факте прошлого.
    const explicit = buildArmBlock(
      { blockKey: 'arm-c', weeks: 4, phase: 'strength' },
      {
        discipline: 'armwrestling',
        level,
        goal: 'strength',
        technique: 'balanced',
        workMax: { wrist_flexors: 65 },
      } as any,
      { level },
    );
    expect((explicit.armPlan as any)?.inputSnapshot?.workMax?.wrist_flexors).toBe(65);
  });

  it('progressed: кап +15%/блок ограничивает высокий факт; опция maxGrowthPct и база без snapshot', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist_flexors: 100 } },
      weeks: [
        {
          week: 1,
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 110, reps: 5 }] }] },
          ],
        },
      ],
    };
    // Явный snapshot остаётся точным.
    expect(workMaxFromArmPlan(plan)).toEqual({ wrist_flexors: 100 });
    const prog = progressedArmWorkMaxFromPlan(plan);
    expect(prog.wrist_flexors).toBeGreaterThan(100);
    expect(prog.wrist_flexors).toBeLessThanOrEqual(115);
    // Явный maxGrowthPct сужает кап.
    const tight = progressedArmWorkMaxFromPlan(plan, { maxGrowthPct: 5 });
    expect(tight.wrist_flexors).toBeGreaterThan(100);
    expect(tight.wrist_flexors).toBeLessThanOrEqual(105);
    // Базы нет (snapshot отсутствует) — берётся фактический кандидат: 110 / 0.82 → 134.
    const noSnap: any = { weeks: plan.weeks };
    expect(progressedArmWorkMaxFromPlan(noSnap).wrist_flexors).toBeCloseTo(134, 1);
  });

  it('progressed: факт ниже базы не опускает максимум (авто-делода нет)', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist_flexors: 100 } },
      weeks: [
        {
          week: 1,
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 65, reps: 6 }] }] },
          ],
        },
      ],
    };
    expect(progressedArmWorkMaxFromPlan(plan).wrist_flexors).toBe(100);
  });

  it('progressed: ключи без пригодных весов сохраняют базу (фильтры как у инференса)', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist_flexors: 100, pronators: 60, supinators: 50 } },
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'wrist_flexors',
                  character: 'тяж',
                  loadMode: 'isometric',
                  workSets: [{ weight: 110, reps: 5 }],
                },
                {
                  muscle: 'wrist_flexors',
                  character: 'тяж',
                  workSets: [
                    { weight: 120, reps: 'AMRAP' },
                    { weight: 110, reps: 1 },
                  ],
                },
                {
                  muscle: 'pronators',
                  character: 'памп',
                  workSets: [{ weight: 60, reps: 15, technique: 'stress_single' }],
                },
                {
                  muscle: 'supinators',
                  character: 'техник',
                  workSets: [{ weight: 0, reps: 10 }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(progressedArmWorkMaxFromPlan(plan)).toEqual({
      wrist_flexors: 100,
      pronators: 60,
      supinators: 50,
    });
  });

  it('progressed: берёт последнюю рабочую неделю, а не deload/peaking', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist_flexors: 100 } },
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 110, reps: 5 }] }] },
          ],
        },
        {
          week: 2,
          phase: 'deload',
          deload: true,
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 70, reps: 5 }] }] },
          ],
        },
        {
          week: 3,
          phase: 'peaking',
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 60, reps: 5 }] }] },
          ],
        },
      ],
    };
    // Рабочая неделя 1 даёт кандидат 134 → кап 115; deload/peaking игнорируются.
    expect(progressedArmWorkMaxFromPlan(plan).wrist_flexors).toBe(115);
  });

  it('progressed: legacy-алиас канонизируется в мышцу, без дубля ключей', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist: 80 } },
      weeks: [
        {
          week: 1,
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 66, reps: 6 }] }] },
          ],
        },
      ],
    };
    const prog = progressedArmWorkMaxFromPlan(plan);
    expect(prog.wrist).toBeUndefined();
    expect(prog.wrist_flexors).toBeGreaterThan(80);
    expect(prog.wrist_flexors).toBeLessThanOrEqual(92);
  });

  it('nextArmWorkMax: явные положительные значения важнее прогрессии, алиасы канонизируются', () => {
    const plan: any = {
      inputSnapshot: { workMax: { wrist_flexors: 100, pronators: 60 } },
      weeks: [
        {
          week: 1,
          sessions: [
            { exercises: [{ muscle: 'wrist_flexors', character: 'тяж', workSets: [{ weight: 110, reps: 5 }] }] },
          ],
        },
      ],
    };
    const inherited = progressedArmWorkMaxFromPlan(plan);
    expect(nextArmWorkMax(plan)).toEqual(inherited);
    const merged = nextArmWorkMax(plan, { wrist: 70, pronators: 65, chest: 200, grip_pinch: 0 } as any);
    expect(merged).toEqual({ ...inherited, wrist_flexors: 70, pronators: 65 });
    expect(merged.chest).toBeUndefined();
    expect(merged.grip_pinch).toBeUndefined();
  });
});

describe('goal блока из фазы года', () => {
  const baseConfig = { discipline: 'armwrestling', level: 'intermediate', technique: 'balanced' } as any;

  it('accumulation/hypertrophy без config.goal → hypertrophy, intensification/strength → strength', () => {
    const acc = buildArmBlock({ blockKey: 'arm-acc', weeks: 4, phase: 'accumulation' }, baseConfig);
    expect((acc.armPlan as any).goal).toBe('hypertrophy');
    // ARM-макрос использует phase 'hypertrophy' (arm-macrocycle.engine.ts).
    const hyp = buildArmBlock({ blockKey: 'arm-hyp', weeks: 4, phase: 'hypertrophy' }, baseConfig);
    expect((hyp.armPlan as any).goal).toBe('hypertrophy');
    const intens = buildArmBlock({ blockKey: 'arm-int', weeks: 4, phase: 'intensification' }, baseConfig);
    expect((intens.armPlan as any).goal).toBe('strength');
    const str = buildArmBlock({ blockKey: 'arm-str', weeks: 4, phase: 'strength' }, baseConfig);
    expect((str.armPlan as any).goal).toBe('strength');
  });

  it('явная цель важнее фазы', () => {
    const res = buildArmBlock({ blockKey: 'arm-end', weeks: 4, phase: 'accumulation' }, {
      ...baseConfig,
      goal: 'endurance',
    } as any);
    expect((res.armPlan as any).goal).toBe('endurance');
  });

  it('PL-фазы peak/competition → peaking, endurance → endurance; BB-goal не протекает', () => {
    const peak = buildArmBlock({ blockKey: 'arm-peak', weeks: 4, phase: 'peak' }, baseConfig);
    expect((peak.armPlan as any).goal).toBe('peaking');
    const comp = buildArmBlock({ blockKey: 'arm-comp', weeks: 4, phase: 'competition' }, baseConfig);
    expect((comp.armPlan as any).goal).toBe('peaking');
    const end = buildArmBlock({ blockKey: 'arm-endu', weeks: 4, phase: 'endurance' }, baseConfig);
    expect((end.armPlan as any).goal).toBe('endurance');
    const bb = buildArmBlock({ blockKey: 'arm-bb', weeks: 4, phase: 'accumulation' }, {
      ...baseConfig,
      goal: 'mass',
    } as any);
    expect((bb.armPlan as any).goal).toBe('hypertrophy');
  });

  it('opts: injuries/mobility/equipment/sex/workMax доезжают как fallback', () => {
    const res = buildArmBlock({ blockKey: 'arm-prof', weeks: 4, phase: 'accumulation' }, baseConfig, {
      level: 'intermediate',
      injuries: [{ muscle: 'wrist_flexors', volumePct: 50, weightPct: 50 }],
      mobilityRestrictions: ['wrist-flexion'],
      equipment: ['gym'],
      sex: 'female',
      workMax: { wrist_flexors: 70 },
    });
    const snap: any = res.armPlan!.inputSnapshot;
    expect(snap.injuries?.[0]?.muscle).toBe('wrist_flexors');
    expect(snap.mobilityRestrictions).toContain('wrist-flexion');
    expect(snap.equipment).toContain('gym');
    expect(snap.sex).toBe('female');
    expect(snap.workMax?.wrist_flexors).toBe(70);
  });

  it('opts: favorites/excluded доезжают, BB-ключи workMax в ARM не протекают', () => {
    const res = buildArmBlock({ blockKey: 'arm-fav', weeks: 4, phase: 'accumulation' }, baseConfig, {
      level: 'intermediate',
      favoriteExercises: ['wrist_curl_db'],
      excludedExercises: ['wrist_ext_bb'],
      // Профиль общий для ББ и ARM: чужие ключи не должны попасть в снапшот ARM.
      workMax: { wrist_flexors: 70, chest: 120, back: 150 } as any,
    });
    const snap: any = res.armPlan!.inputSnapshot;
    expect(snap.favoriteExercises).toEqual(['wrist_curl_db']);
    expect(snap.excludedExercises).toEqual(['wrist_ext_bb']);
    expect(snap.workMax?.wrist_flexors).toBe(70);
    expect(snap.workMax?.chest).toBeUndefined();
    expect(snap.workMax?.back).toBeUndefined();
  });
});

describe('профиль восстановления в годовом блоке (аудит 2026-12)', () => {
  it('buildArmBlock переносит сон/стресс/возраст/дни в ArmBuilderInput', () => {
    const res = buildArmBlock(
      { blockKey: 'arm-1', weeks: 4, phase: 'base' },
      {
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        sleepHours: 5,
        stressLevel: 9,
        ageYears: 55,
        daysPerWeek: 4,
      } as any,
      { level: 'intermediate' },
    );
    const plan: any = res.armPlan;
    expect(plan.recoveryMult).toBeLessThan(1);
    expect(plan.inputSnapshot.sleepHours).toBe(5);
    expect(plan.inputSnapshot.ageYears).toBe(55);
    expect(plan.inputSnapshot.daysPerWeek).toBe(4);
  });
  it('годовой блок несёт safety-входы конструктора (ось/кап/тест/частота)', () => {
    const res = buildArmBlock(
      { blockKey: 'arm-1', weeks: 4, phase: 'base' },
      {
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'hook',
        axisCheck: { trunkRotatedTowardAttack: true, wristBehindShoulder: true, wristExtendedDorsally: true },
        warmupDone: true,
        elbowPain: 4,
        hookCapSets: 8,
        testWeekEvery: 8,
        coveragePriority: true,
      } as any,
      { level: 'intermediate' },
    );
    const snap: any = res.armPlan!.inputSnapshot;
    expect(snap.axisCheck?.trunkRotatedTowardAttack).toBe(true);
    expect(snap.warmupDone).toBe(true);
    expect(snap.elbowPain).toBe(4);
    expect(snap.hookCapSets).toBe(8);
    expect(snap.testWeekEvery).toBe(8);
    expect(snap.coveragePriority).toBe(true);
    const weeks = res.armPlan!.weeks as any[];
    expect(
      weeks.some((w) =>
        w.sessions.some((s: any) =>
          s.exercises.some((e: any) => e.muscle === 'side_pressure' && e.character === 'тяж'),
        ),
      ),
    ).toBe(false);
  });

  it('годовой блок: дата старта включает losing-gate (без stress-недель)', () => {
    const res = buildArmBlock(
      {
        blockKey: 'arm-lg',
        weeks: 4,
        phase: 'base',
      } as any,
      {
        discipline: 'armwrestling',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        planStartWeek: '2026-01-05',
        competitionDate: '2026-01-19',
        axisCheck: { fightingFromDefense: true },
      } as any,
      { level: 'intermediate' },
    );
    const weeks = res.armPlan!.weeks as any[];
    expect(weeks.some((w) => Number(w.weekMult) === 0.55)).toBe(false);
    expect(res.armPlan!.rationale.join(' | ')).toContain('старт ≤2');
  });
});

describe('armPlanToUserWeeks: разминка не теряется при переносе', () => {
  it('warmupSets упражнения доезжают до UserBlock', () => {
    const plan: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'toproll',
        weeks: 4,
        workMax: { wrist_flexors: 80, pronators: 60 },
      } as any),
      { level: 'intermediate' },
    );
    const withWarmup = plan.weeks
      .flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises))
      .filter((e: any) => Array.isArray(e.warmupSets) && e.warmupSets.length);
    expect(withWarmup.length).toBeGreaterThan(0);
    const weeks = armPlanToUserWeeks(plan);
    const blocks = weeks.flatMap((w: any) => w.sessions.flatMap((s: any) => s.blocks));
    expect(blocks.some((b: any) => Array.isArray(b.warmupSets) && b.warmupSets.length > 0)).toBe(true);
    for (const b of blocks) {
      if (!b.warmupSets) continue;
      for (const ws of b.warmupSets) {
        expect(Number.isFinite(ws.load)).toBe(true);
        expect(ws.reps).toBeGreaterThan(0);
      }
    }
  });
});
