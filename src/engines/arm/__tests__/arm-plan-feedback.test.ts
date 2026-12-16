import { describe, it, expect } from 'vitest';
import {
  armFactFeedback,
  applyFactProgression,
  factRateFor,
  armPlanCompliance,
  armFactE1RM,
  armPerMuscleLoadAlerts,
} from '../arm-plan-feedback.engine';
import type { ArmPlan, ArmDiarySessionFact } from '../arm-types';

function planOneMuscle(weight = 50, reps = 8): ArmPlan {
  return {
    pattern: {} as any,
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            weekOffset: 0,
            character: 'тяж',
            sessionTag: 'TableHeavy',
            exercises: [
              {
                muscle: 'pronators',
                name: 'Пронация на блоке (90)',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                repsRange: [reps, reps],
                rir: 2,
                workSets: [{ reps, rir: 2, weight }],
              },
            ],
          },
        ],
      },
    ],
    rotationMuscleVolume: {},
    rationale: [],
  } as ArmPlan;
}

function session(date: string, weight: number, reps = 8, name = 'Пронация на блоке (90)'): ArmDiarySessionFact {
  return { date, exercises: [{ exerciseName: name, sets: [{ weightKg: weight, reps }] }] };
}

describe('arm-plan-feedback: e1RM', () => {
  it('Epley-база', () => {
    expect(armFactE1RM(50, 8)).toBeCloseTo(63.33, 1);
    expect(armFactE1RM(0, 8)).toBe(0);
    expect(armFactE1RM(50, 0)).toBe(50);
  });
});

describe('arm-plan-feedback: факт vs план', () => {
  it('beat: факт выше плана на ≥2% → наращиваем', () => {
    const r = armFactFeedback(planOneMuscle(), [session('2026-09-10', 55)]);
    expect(r.muscles[0].status).toBe('beat');
    expect(r.muscles[0].action).toBe('increase');
    expect(r.beats).toContain('pronators');
  });
  it('on_track: факт в коридоре −5…+2% → держим', () => {
    const r = armFactFeedback(planOneMuscle(), [session('2026-09-10', 50)]);
    expect(r.muscles[0].status).toBe('on_track');
    expect(r.muscles[0].action).toBe('hold');
  });
  it('stalled: факт ниже плана на ≥5% → −2% и проверка', () => {
    const r = armFactFeedback(planOneMuscle(), [session('2026-09-10', 44)]);
    expect(r.muscles[0].status).toBe('stalled');
    expect(r.muscles[0].action).toBe('back_off');
    expect(r.stalled).toContain('pronators');
    expect(r.summary).toContain('stalled 1');
  });
  it('нет факта по мышце → no_data (без выдумок)', () => {
    const r = armFactFeedback(planOneMuscle(), [session('2026-09-10', 60, 8, 'Другое упражнение')]);
    const f = r.muscles.find((x) => x.muscle === 'pronators')!;
    expect(f.status).toBe('no_data');
    expect(f.action).toBe('none');
  });
  it('окно 28 дней: старая запись не учитывается', () => {
    const r = armFactFeedback(planOneMuscle(), [session('2026-07-01', 99), session('2026-09-10', 50)]);
    expect(r.muscles[0].status).toBe('on_track');
  });
  it('пустой дневник/план — честный дефолт', () => {
    expect(armFactFeedback(null, []).muscles).toEqual([]);
    expect(armFactFeedback(planOneMuscle(), []).muscles).toEqual([]);
  });
});

describe('arm-plan-feedback: per-muscle ставка следующей мезы', () => {
  const facts = [
    {
      muscle: 'pronators',
      status: 'beat' as const,
      action: 'increase' as const,
      plannedTopKg: 0,
      plannedE1rmKg: 0,
      factTopKg: 0,
      factE1rmKg: 0,
      deltaPct: 5,
      note: '',
    },
    {
      muscle: 'wrist_flexors',
      status: 'stalled' as const,
      action: 'back_off' as const,
      plannedTopKg: 0,
      plannedE1rmKg: 0,
      factTopKg: 0,
      factE1rmKg: 0,
      deltaPct: -10,
      note: '',
    },
  ];
  it('factRateFor: beat → ставка, on_track → 1.0, stalled → 0.98, нет → ставка', () => {
    expect(factRateFor('pronators', facts, 1.025)).toBe(1.025);
    expect(factRateFor('supinators', facts, 1.025)).toBe(1.025); // нет в факте → плановая ставка
    expect(factRateFor('wrist_flexors', facts, 1.025)).toBe(0.98);
    expect(factRateFor('x', [...facts, { ...facts[0], muscle: 'x', status: 'on_track', action: 'hold' }], 1.025)).toBe(
      1,
    );
  });
  it('applyFactProgression: веса по per-muscle фактору + ноты', () => {
    const out = applyFactProgression({ pronators: 50, wrist_flexors: 40, supinators: 30 }, facts, 1.025);
    expect(out.factors.pronators).toBe(1.025);
    expect(out.workMax.pronators).toBe(51); // 51.25 (float) → шаг 0.5 вниз
    expect(out.workMax.wrist_flexors).toBe(39); // 39.2 → 39.0
    expect(out.workMax.supinators).toBe(30.5); // 30.75 (float) → 30.5
    expect(out.notes.join(' ')).toContain('Плато по факту');
    expect(out.notes.join(' ')).toContain('Факт превысил план');
  });
});

describe('arm-plan-feedback: per-muscle нагрузка (P1-7)', () => {
  const day = (offset: number, sets: number) => ({
    date: new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10),
    exercises: [
      {
        exerciseName: 'Пронация',
        muscle: 'pronators',
        sets: Array.from({ length: sets }, () => ({ weightKg: 30, reps: 8 })),
      },
    ],
  });
  it('ratio ≥1.5 → мышца в алертах; спокойная база — нет', () => {
    const hot = armPerMuscleLoadAlerts([day(0, 12), day(8, 3), day(15, 3), day(22, 3)]);
    expect(hot.map((a) => a.muscle)).toContain('pronators');
    expect(hot[0].ratio).toBeGreaterThanOrEqual(1.5);
    const calm = armPerMuscleLoadAlerts([day(0, 3), day(8, 3), day(15, 3), day(22, 3)]);
    expect(calm).toEqual([]);
  });
  it('мало данных (<3 сетов/нед в среднем) — без алертов', () => {
    expect(armPerMuscleLoadAlerts([day(0, 2), day(15, 1)])).toEqual([]);
  });
  it('короткий дневник (8 дней): среднее по покрытым неделям, без ложного alert', () => {
    // 28.11.2026 было→стало: weeklyAvg = sets28/4 при 8 днях данных — 6 сетов за
    // последнюю неделю читались как «3/нед» и давали alert (план резал ×0.8).
    expect(armPerMuscleLoadAlerts([day(7, 8), day(0, 6)])).toEqual([]);
    // ровно сценарий из отчёта: 4 сета в последнюю неделю на 8-дневном дневнике
    expect(armPerMuscleLoadAlerts([day(7, 4), day(0, 4)])).toEqual([]);
  });
  it('28 дней истории: 16 сетов за последнюю неделю → alert', () => {
    const hot = armPerMuscleLoadAlerts([day(27, 4), day(20, 4), day(13, 4), day(0, 16)]);
    expect(hot.map((a) => a.muscle)).toContain('pronators');
    expect(hot[0].ratio).toBeGreaterThanOrEqual(1.5);
    expect(hot[0].weeklyAvg).toBe(7);
  });
});

describe('arm-plan-feedback: выполнение плана', () => {
  const plan: ArmPlan = {
    pattern: {} as any,
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [{ exercises: [{ name: 'Пронация на блоке (90)', muscle: 'pronators', sets: 3 }] }],
      } as any,
      {
        week: 2,
        phase: 'intensification',
        sessions: [{ exercises: [{ name: 'Пронация на блоке (90)', muscle: 'pronators', sets: 4 }] }],
      } as any,
    ],
    rotationMuscleVolume: {},
    rationale: [],
  } as ArmPlan;
  it('недели: done / upcoming / missed считаются по датам', () => {
    const sessions: ArmDiarySessionFact[] = [
      {
        date: '2026-09-02',
        exercises: [
          {
            exerciseName: 'Пронация на блоке (90)',
            sets: [
              { weightKg: 50, reps: 8 },
              { weightKg: 50, reps: 8 },
              { weightKg: 50, reps: 8 },
            ],
          },
        ],
      },
    ];
    const c = armPlanCompliance(plan, sessions, '2026-09-01', '2026-09-10')!;
    expect(c.weeks[0].status).toBe('done');
    expect(c.weeks[0].pct).toBe(100);
    expect(c.weeks[1].status).toBe('upcoming'); // неделя ещё не кончилась
    expect(c.overallPct).toBe(100);
  });
  it('warmup-сеты не считаются выполнением; чужие упражнения игнорируются', () => {
    const sessions: ArmDiarySessionFact[] = [
      {
        date: '2026-09-02',
        exercises: [
          { exerciseName: 'Пронация на блоке (90)', sets: [{ weightKg: 20, reps: 10, isWarmup: true }] },
          { exerciseName: 'Чужое упражнение', sets: [{ weightKg: 50, reps: 8 }] },
        ],
      },
    ];
    const c = armPlanCompliance(plan, sessions, '2026-09-01', '2026-09-10')!;
    expect(c.weeks[0].factSets).toBe(0);
    expect(c.weeks[0].status).toBe('missed');
  });
  it('нет недели-1 или пустой план → null', () => {
    expect(armPlanCompliance(null, [], '2026-09-01')).toBeNull();
    expect(armPlanCompliance(plan, [], 'nope')).toBeNull();
  });
});

describe('arm-plan-feedback: глубина план↔факт (тоннаж/RIR/adherence/unmatched)', () => {
  const planDepth: ArmPlan = {
    pattern: {} as any,
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [{ exercises: [{ name: 'Пронация на блоке (90)', muscle: 'pronators', sets: 3 }] }],
      } as any,
      {
        week: 2,
        phase: 'intensification',
        sessions: [{ exercises: [{ name: 'Пронация на блоке (90)', muscle: 'pronators', sets: 4 }] }],
      } as any,
    ],
    rotationMuscleVolume: {},
    rationale: [],
  } as ArmPlan;

  it('тоннаж по факту: weightKg/weight, warmup и чужие исключены, без веса → 0', () => {
    const sessions: ArmDiarySessionFact[] = [
      {
        date: '2026-09-02',
        exercises: [
          {
            exerciseName: 'Пронация на блоке (90)',
            sets: [
              { weightKg: 50, reps: 8, rir: 2 }, // 400
              { weight: 40, reps: 10, rpe: 8 }, // 400 (алиас weight, RIR 10−8=2)
              { weightKg: 20, reps: 10, isWarmup: true, rpe: 5 }, // warmup — мимо
            ],
          },
        ],
      },
      {
        date: '2026-09-03',
        exercises: [
          {
            exerciseName: 'пронация на блоке 90', // та же нормализация имени
            sets: [{ weightKg: 60, reps: 5, rir: 1 }], // 300
          },
        ],
      },
      {
        date: '2026-09-05',
        exercises: [
          {
            exerciseName: 'Пронация на блоке (90)',
            sets: [{ reps: 8, rir: 3 }], // bodyweight/без веса: тоннаж 0, RIR 3
          },
        ],
      },
      {
        date: '2026-09-04',
        exercises: [{ exerciseName: 'Чужое упражнение', sets: [{ weightKg: 100, reps: 10, rir: 0 }] }],
      },
    ];
    const c = armPlanCompliance(planDepth, sessions, '2026-09-01', '2026-09-20')!;
    expect(c.tonnageKg).toBe(1100);
    expect(c.avgRir).toBe(2); // (2 + 2 + 1 + 3) / 4
    expect(c.weeks[0].factSets).toBe(4);
    // неделя 1: min(4, 3) = 3 из плановых 3/4 по всему плану → 3/7 ≈ 43%
    expect(c.adherencePct).toBe(43);
    expect(c.unmatchedSessions).toBe(1); // чужое упражнение в окне плана
  });

  it('RIR 0 — валидный отказ; rirMissing игнорирует заполнитель; пустые RIR/RPE → null', () => {
    const plan: ArmPlan = {
      pattern: {} as any,
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [{ exercises: [{ name: 'Пронация на блоке (90)', muscle: 'pronators', sets: 2 }] }],
        } as any,
      ],
      rotationMuscleVolume: {},
      rationale: [],
    } as ArmPlan;
    const withZero: ArmDiarySessionFact[] = [
      {
        date: '2026-09-02',
        exercises: [
          {
            exerciseName: 'Пронация на блоке (90)',
            sets: [
              { weightKg: 50, reps: 8, rir: 0, rpe: 10 }, // явный отказ: RIR 0 + RPE 10
              { weightKg: 50, reps: 8, rpe: 8 }, // 10−8 = 2
            ],
          },
        ],
      },
    ];
    const cZero = armPlanCompliance(plan, withZero, '2026-09-01', '2026-09-20')!;
    expect(cZero.avgRir).toBe(1); // (0 + 2) / 2 — явный отказ RIR 0 учтён
    expect(cZero.tonnageKg).toBe(800);
    expect(cZero.adherencePct).toBe(100);

    const noScores: ArmDiarySessionFact[] = [
      {
        date: '2026-09-02',
        exercises: [
          {
            exerciseName: 'Пронация на блоке (90)',
            sets: [
              { weightKg: 30, reps: 10, rpe: 0 }, // RPE 0 — не измерение
              { weightKg: 30, reps: 10, rir: 0 }, // legacy-заглушка RIR 0 без RPE → null (канон)
              { weightKg: 30, reps: 10 },
            ],
          },
        ],
      },
    ];
    const cNone = armPlanCompliance(plan, noScores, '2026-09-01', '2026-09-20')!;
    expect(cNone.avgRir).toBeNull();
    expect(cNone.tonnageKg).toBe(900);

    const ignoredPlaceholder: ArmDiarySessionFact[] = [
      {
        date: '2026-09-02',
        exercises: [
          {
            exerciseName: 'Пронация на блоке (90)',
            sets: [
              { reps: 10, rir: 0, rpe: 7, rirMissing: true } as any, // rirMissing → null (не отказ)
              { reps: 10, rir: 1 },
              { reps: 10, rir: 0, rpe: 7 }, // RIR 0 + RPE 7 → RIR 3 (канон)
            ],
          },
        ],
      },
    ];
    expect(armPlanCompliance(plan, ignoredPlaceholder, '2026-09-01', '2026-09-20')!.avgRir).toBe(2);
  });

  it('пустые/плановые нули: adherencePct null при 0 плановых сетов; пустой дневник → 0/null', () => {
    const zeroPlan: ArmPlan = {
      pattern: {} as any,
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [{ exercises: [{ name: 'Пронация на блоке (90)', muscle: 'pronators', sets: 0 }] }],
        } as any,
      ],
      rotationMuscleVolume: {},
      rationale: [],
    } as ArmPlan;
    const empty = armPlanCompliance(planDepth, [], '2026-09-01', '2026-09-20')!;
    expect(empty.tonnageKg).toBe(0);
    expect(empty.avgRir).toBeNull();
    expect(empty.adherencePct).toBe(0);
    expect(empty.unmatchedSessions).toBe(0);

    const zero = armPlanCompliance(zeroPlan, [], '2026-09-01', '2026-09-20')!;
    expect(zero.adherencePct).toBeNull();
    expect(zero.avgRir).toBeNull();
    expect(zero.tonnageKg).toBe(0);
  });

  it('unmatchedSessions: вне окна недель или без упражнений плана; сессия с именем плана — matched', () => {
    const sessions: ArmDiarySessionFact[] = [
      {
        date: '2026-08-31',
        exercises: [{ exerciseName: 'Пронация на блоке (90)', sets: [{ weightKg: 50, reps: 8 }] }],
      },
      {
        date: '2026-09-15',
        exercises: [{ exerciseName: 'Пронация на блоке (90)', sets: [{ weightKg: 50, reps: 8 }] }],
      },
      { date: '2026-09-03', exercises: [{ exerciseName: 'Чужое упражнение', sets: [{ weightKg: 50, reps: 8 }] }] },
      {
        date: '2026-09-02',
        exercises: [{ exerciseName: 'Пронация на блоке (90)', sets: [{ weightKg: 50, reps: 8 }] }],
      },
      {
        date: '2026-09-04',
        exercises: [{ exerciseName: 'Пронация на блоке (90)', sets: [{ weightKg: 20, reps: 10, isWarmup: true }] }],
      },
      {
        date: '2026-09-09',
        exercises: [{ exerciseName: 'Пронация на блоке (90)', sets: [{ weightKg: 55, reps: 6 }] }],
      },
    ];
    const c = armPlanCompliance(planDepth, sessions, '2026-09-01', '2026-09-20')!;
    expect(c.unmatchedSessions).toBe(3);
    expect(c.weeks[0].factSets).toBe(1); // только рабочий сет 02.09 (warmup не сет)
    expect(c.weeks[1].factSets).toBe(1);
  });
});
