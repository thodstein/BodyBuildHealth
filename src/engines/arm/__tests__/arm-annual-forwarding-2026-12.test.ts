/**
 * arm-annual-forwarding-2026-12.test.ts — волна 20: годовой ARM-блок
 * (`buildArmBlock`) больше не теряет live-поля `ArmBuilderInput`.
 *
 * Контракт:
 *  1) поля контекста/профиля/стола/факт-контура из config доезжают до
 *     `plan.inputSnapshot`; для live-полей (bench/diary/diarySessions/
 *     workMaxByExercise/painMonitor/mevCalibration/bouts/previousPlan/
 *     bodyWeightKg/targetWeightKg/adaptiveTaper/acwrRatio/acwrDangerMuscles)
 *     opts — фолбэк, config важнее;
 *  2) уже читаемые движком поля дают структурный эффект (сгонка в заметках
 *     недель, дневниковая перегрузка мышцы);
 *  3) обратная совместимость: без новых полей план детерминирован и
 *     байт-в-байт равен базовому вызову (никаких новых дефолтов/даты «сегодня»).
 *
 * Все вызовы — с фиксированным `planStartWeek`, без Date.now/random.
 */
import { describe, expect, it } from 'vitest';
import { buildArmBlock } from '../arm-annual';
import type { ArmMevCalibrationResult } from '../arm-mev-calibration.engine';

const BLOCK = { blockKey: 'b1', weeks: 8, phase: 'accumulation' } as const;
const BASE_CONFIG = {
  discipline: 'armwrestling',
  level: 'intermediate',
  technique: 'balanced',
  planStartWeek: '2026-01-05',
} as const;
const OPTS = { level: 'intermediate' } as const;

type Overrides = Record<string, unknown>;

function build(overrides: Overrides = {}, opts: Record<string, unknown> = OPTS) {
  return buildArmBlock(BLOCK as any, { ...BASE_CONFIG, ...overrides } as any, opts as any);
}

function snapshotOf(overrides: Overrides = {}, opts: Record<string, unknown> = OPTS): any {
  return (build(overrides, opts).armPlan as any)?.inputSnapshot;
}

const MEV_CAL: ArmMevCalibrationResult = {
  perMuscle: [
    {
      muscle: 'wrist_flexors',
      rows: 2,
      ahead: 2,
      behind: 0,
      missed: 0,
      onTrack: 0,
      status: 'raised',
      deltaSets: 1,
      mevBase: 8,
      mevSuggested: 9,
      note: 'тест: 2 ahead',
    },
  ],
  summary: ['wrist_flexors: MEV +1'],
  rationale: ['эвристика теста'],
};

const DIARY_SESSIONS = [
  {
    date: '2025-12-01',
    exercises: [{ exerciseName: 'Пронация', muscle: 'pronators', sets: [{ weightKg: 30, reps: 8 }] }],
  },
];

const PREV_PLAN = { weeks: [], inputSnapshot: { workMax: {} } };

describe('buildArmBlock (волна 20): config → inputSnapshot', () => {
  const CASES: Array<[string, unknown]> = [
    ['bodyWeightKg', 92],
    ['targetWeightKg', 84],
    ['dominantArm', 'left'],
    ['paraClass', 'PIU'],
    ['supermatch', true],
    ['strapExpected', true],
    ['explosivePct', 62],
    ['fastPct', 48],
    ['slowIndex', 1.8],
    ['cnsCheck', true],
    ['heavyGripThisWeek', 2],
    ['plannedHeavy', true],
    ['hoursSinceHeavyPull', 36],
    ['bouts', [{ fouls: 2, slip: true, strap: true, centerHoldSec: 14, win: true, finishSec: 9 }]],
    ['foulIds', ['early_start', 'strap_grab']],
    ['tableSession', true],
    ['tendonFuel', true],
    ['specializationSchedule', [{ id: 'spec-1', weekStart: 2, weekEnd: 4, targets: ['wrist_flexors'] }]],
    ['calStartIso', '2026-03-02'],
    ['calPriority', 'A'],
    ['calSeries', 'waf_worlds'],
    ['painMonitor', { nightPain: true, painDuring: 3 }],
    ['acwrDangerMuscles', ['pronators', 'wrist_flexors']],
    ['adaptiveTaper', true],
    ['acwrRatio', 1.42],
    ['workMaxByExercise', { wrist_curl_db: 34 }],
    ['diarySessions', DIARY_SESSIONS],
    ['previousPlan', PREV_PLAN],
  ];

  it.each(CASES)('%s доезжает из config в inputSnapshot', (field, value) => {
    expect(snapshotOf({ [field]: value })[field]).toEqual(value);
  });

  it('mevCalibration доезжает из config в inputSnapshot', () => {
    expect(snapshotOf({ mevCalibration: MEV_CAL }).mevCalibration).toEqual(MEV_CAL);
  });

  it('уже проброшенные поля (calibration/bench/diary/профиль/weightClass) остаются в снимке', () => {
    const CAL = [{ exercise: 'wrist_curl', weightKg: 40, reps: 6, rir: 2 }];
    const BENCH = { sideKg: 40, wristCurlLb: 60 };
    const DIARY = [{ dateIso: '2025-12-01', srpe: 5, elbowPain: 1 }];
    const snap = snapshotOf({
      calibration: CAL,
      bench: BENCH,
      diary: DIARY,
      equipment: ['gym'],
      injuries: [{ muscle: 'elbow', volumePct: 50 }],
      mobilityRestrictions: ['wrist-flexion'],
      favoriteExercises: ['wrist_curl_db'],
      excludedExercises: ['wrist_ext_bb'],
      weightClass: '85',
    });
    expect(snap.calibration).toEqual(CAL);
    expect(snap.bench).toEqual(BENCH);
    expect(snap.diary).toEqual(DIARY);
    expect(snap.equipment).toEqual(['gym']);
    expect(snap.injuries).toEqual([{ muscle: 'elbow', volumePct: 50 }]);
    expect(snap.mobilityRestrictions).toEqual(['wrist-flexion']);
    expect(snap.favoriteExercises).toEqual(['wrist_curl_db']);
    expect(snap.excludedExercises).toEqual(['wrist_ext_bb']);
    expect(snap.weightClass).toBe('85');
  });

  it('остальные сквозные поля ArmBuilderInput (tableTimeRatio/ped/course/humerus/arm/track/grip) тоже доезжают', () => {
    const snap = snapshotOf({
      tableTimeRatio: 0.4,
      pedDoses: { testosterone: 100 },
      courseIntensity: 'mild',
      enableHumerusGuard: false,
      arm: 'left',
      trackCsv: 't,x\n0,1',
      gripWeek: 2,
      gripAuto: true,
    });
    expect(snap.tableTimeRatio).toBe(0.4);
    expect(snap.pedDoses).toEqual({ testosterone: 100 });
    expect(snap.courseIntensity).toBe('mild');
    expect(snap.enableHumerusGuard).toBe(false);
    expect(snap.arm).toBe('left');
    expect(snap.trackCsv).toBe('t,x\n0,1');
    expect(snap.gripWeek).toBe(2);
    expect(snap.gripAuto).toBe(true);
  });

  it('config важнее opts; opts — фолбэк для live-полей', () => {
    const FALLBACK: Array<[string, unknown, unknown]> = [
      ['bench', { sideKg: 40 }, { sideKg: 55 }],
      ['diary', [{ dateIso: '2025-12-01', srpe: 5 }], [{ dateIso: '2025-12-02', srpe: 7 }]],
      ['diarySessions', [{ date: '2025-12-01', exercises: [] }], [{ date: '2025-12-08', exercises: [] }]],
      ['workMaxByExercise', { wrist_curl_db: 34 }, { wrist_curl_db: 44 }],
      ['painMonitor', { painDuring: 2 }, { nightPain: true }],
      ['mevCalibration', MEV_CAL, { ...MEV_CAL, summary: ['opts'] }],
      ['bouts', [{ fouls: 1 }], [{ fouls: 3 }]],
      ['previousPlan', PREV_PLAN, { weeks: [{ week: 1, sessions: [] }] }],
      ['bodyWeightKg', 92, 80],
      ['targetWeightKg', 84, 79],
    ];
    for (const [field, cfgVal, optVal] of FALLBACK) {
      // opts-фолбэк при пустом config
      const fromOpts = snapshotOf({}, { ...OPTS, [field]: optVal });
      expect(fromOpts[field], `${field} из opts`).toEqual(optVal);
      // config важнее opts
      const cfgWins = snapshotOf({ [field]: cfgVal }, { ...OPTS, [field]: optVal });
      expect(cfgWins[field], `${field}: config важнее opts`).toEqual(cfgVal);
    }
  });

  it('wave-20 live-фолбэки adaptiveTaper/acwrRatio/acwrDangerMuscles из opts', () => {
    const snap = snapshotOf({}, { ...OPTS, adaptiveTaper: true, acwrRatio: 1.42, acwrDangerMuscles: ['pronators'] });
    expect(snap.adaptiveTaper).toBe(true);
    expect(snap.acwrRatio).toBe(1.42);
    expect(snap.acwrDangerMuscles).toEqual(['pronators']);
  });
});

describe('buildArmBlock (волна 20): структурные эффекты уже читаемых полей', () => {
  it('bodyWeightKg + targetWeightKg + competitionDate в будущем → заметки недель со сгонкой', () => {
    const base = build();
    const cut = build({
      bodyWeightKg: 92,
      targetWeightKg: 84,
      competitionDate: '2026-03-02',
      competitionPriority: 'B',
    });
    const snap: any = (cut.armPlan as any).inputSnapshot;
    expect(snap.bodyWeightKg).toBe(92);
    expect(snap.targetWeightKg).toBe(84);
    expect(snap.competitionDateIso).toBe('2026-03-02');

    const cutNotes = (cut.armPlan as any).weeks.map((w: any) => String(w.note || ''));
    expect(cutNotes.some((n: string) => n.includes('⚖️ вес ≤'))).toBe(true);
    expect(((cut.armPlan as any).rationale as string[]).join('\n')).toContain('Сгонка к старту');

    const baseNotes = (base.armPlan as any).weeks.map((w: any) => String(w.note || ''));
    expect(baseNotes.some((n: string) => n.includes('⚖️ вес ≤'))).toBe(false);
  });

  it('diarySessions → локальная перегрузка мышцы (алерт + срез объёма первых недель)', () => {
    // Фиксированные даты: 16 сетов в последнюю неделю против 4/нед в базе →
    // ratio ≥ 1.5 (armPerMuscleLoadAlerts), без привязки к сегодня.
    const hotDiary = [
      {
        date: '2026-01-01',
        exercises: [
          {
            exerciseName: 'Пронация',
            muscle: 'pronators',
            sets: Array.from({ length: 16 }, () => ({ weightKg: 30, reps: 8 })),
          },
        ],
      },
      {
        date: '2025-12-25',
        exercises: [
          {
            exerciseName: 'Пронация',
            muscle: 'pronators',
            sets: Array.from({ length: 4 }, () => ({ weightKg: 30, reps: 8 })),
          },
        ],
      },
      {
        date: '2025-12-18',
        exercises: [
          {
            exerciseName: 'Пронация',
            muscle: 'pronators',
            sets: Array.from({ length: 4 }, () => ({ weightKg: 30, reps: 8 })),
          },
        ],
      },
      {
        date: '2025-12-11',
        exercises: [
          {
            exerciseName: 'Пронация',
            muscle: 'pronators',
            sets: Array.from({ length: 4 }, () => ({ weightKg: 30, reps: 8 })),
          },
        ],
      },
    ];
    const muscleSetsWeek1 = (plan: any): number =>
      (plan.weeks[0].sessions as any[])
        .flatMap((s: any) => s.exercises as any[])
        .filter((e: any) => e.muscle === 'pronators')
        .reduce((a: number, e: any) => a + Number(e.sets || 0), 0);

    const base = build();
    const hot = build({ diarySessions: hotDiary });
    const snap: any = (hot.armPlan as any).inputSnapshot;
    expect(snap.diarySessions).toEqual(hotDiary);
    const rationale = ((hot.armPlan as any).rationale as string[]).join('\n');
    expect(rationale).toContain('Локальная перегрузка дневника');
    expect(rationale).toContain('pronators');
    expect(muscleSetsWeek1(hot.armPlan)).toBeLessThan(muscleSetsWeek1(base.armPlan));
  });

  it('painMonitor nightPain (нед ≥ 3) → первая неделя deload + строка «Боль-монитор»', () => {
    const base = build();
    const pain = build({ painMonitor: { nightPain: true } });
    expect((base.armPlan as any).weeks[0].phase).not.toBe('deload');
    expect((pain.armPlan as any).weeks[0].phase).toBe('deload');
    const rationale = ((pain.armPlan as any).rationale as string[]).join('\n');
    expect(rationale).toContain('Боль-монитор');
    expect(rationale).toContain('стоп-нагрузка');
    expect((pain.armPlan as any).inputSnapshot.painMonitor).toEqual({ nightPain: true });
  });

  it('acwrDangerMuscles → объём мышцы ×0.8 первые 2 недели (как diary-перегрузка)', () => {
    const muscleSetsWeek1 = (plan: any): number =>
      (plan.weeks[0].sessions as any[])
        .flatMap((s: any) => s.exercises as any[])
        .filter((e: any) => e.muscle === 'pronators')
        .reduce((a: number, e: any) => a + Number(e.sets || 0), 0);
    const base = build();
    const danger = build({ acwrDangerMuscles: ['pronators'] });
    expect((danger.armPlan as any).inputSnapshot.acwrDangerMuscles).toEqual(['pronators']);
    expect(muscleSetsWeek1(danger.armPlan)).toBeLessThan(muscleSetsWeek1(base.armPlan));
  });

  it('mevCalibration меняет MEV цели (mevSuggested) и остаётся в снимке', () => {
    const base = build();
    const cal = build({ mevCalibration: MEV_CAL });
    expect((base.armPlan as any).volumeTargets.wrist_flexors.mev).toBe(8);
    expect((cal.armPlan as any).volumeTargets.wrist_flexors.mev).toBe(9);
    expect((cal.armPlan as any).inputSnapshot.mevCalibration).toEqual(MEV_CAL);
  });

  it('workMaxByExercise перекрывает вес конкретного exerciseId', () => {
    const weightsFor = (plan: any, exerciseId: string): number[] =>
      (plan.weeks as any[])
        .flatMap((w: any) => w.sessions as any[])
        .flatMap((s: any) => s.exercises as any[])
        .filter((e: any) => e.exerciseId === exerciseId)
        .flatMap((e: any) => (e.workSets || []).map((ws: any) => Number(ws.weight) || 0));
    const base = build();
    const byEx = build({ workMaxByExercise: { wrist_curl_belt: 40 } });
    const baseWeights = weightsFor(base.armPlan, 'wrist_curl_belt');
    const exWeights = weightsFor(byEx.armPlan, 'wrist_curl_belt');
    expect(baseWeights.length).toBeGreaterThan(0);
    expect(baseWeights.every((w) => w === 0)).toBe(true);
    expect(exWeights.some((w) => w > 0)).toBe(true);
    expect((byEx.armPlan as any).inputSnapshot.workMaxByExercise).toEqual({ wrist_curl_belt: 40 });
  });

  it('adaptiveTaper + acwrRatio применяют адаптивный тейпер к хвосту (строка в rationale)', () => {
    const res = buildArmBlock(
      { blockKey: 'peak-1', weeks: 8, phase: 'peaking' } as any,
      { ...BASE_CONFIG, adaptiveTaper: true, acwrRatio: 1.6 } as any,
      OPTS as any,
    );
    const rationale = ((res.armPlan as any).rationale as string[]).join('\n');
    expect(rationale).toContain('Адаптивный тейпер');
    expect((res.armPlan as any).inputSnapshot.adaptiveTaper).toBe(true);
    expect((res.armPlan as any).inputSnapshot.acwrRatio).toBe(1.6);
  });
});

describe('buildArmBlock (волна 20): обратная совместимость без новых полей', () => {
  const NEW_FIELDS = [
    'bodyWeightKg',
    'targetWeightKg',
    'dominantArm',
    'paraClass',
    'supermatch',
    'strapExpected',
    'explosivePct',
    'fastPct',
    'slowIndex',
    'cnsCheck',
    'heavyGripThisWeek',
    'plannedHeavy',
    'hoursSinceHeavyPull',
    'bouts',
    'diarySessions',
    'previousPlan',
    'specializationSchedule',
    'calStartIso',
    'calPriority',
    'calSeries',
    'foulIds',
    'tableSession',
    'tendonFuel',
    'painMonitor',
    'acwrDangerMuscles',
    'mevCalibration',
    'adaptiveTaper',
    'acwrRatio',
    'workMaxByExercise',
  ];

  // `program.meta` (createBlank) несёт id/createdAt/updatedAt текущего момента —
  // он вне plan-сборки; байт-в-байт сравниваем детерминированную часть результата.
  const stableJson = (res: ReturnType<typeof build>): string =>
    JSON.stringify({
      blockKey: res.blockKey,
      kind: res.kind,
      weeks: res.weeks,
      armPlan: res.armPlan,
      warnings: res.warnings,
      taperApplied: res.taperApplied,
      peakApplied: res.peakApplied,
    });

  it('базовый вызов детерминирован и байт-в-байт равен повторному (byte-equal JSON)', () => {
    const a = buildArmBlock(BLOCK as any, BASE_CONFIG as any);
    const b = buildArmBlock(BLOCK as any, BASE_CONFIG as any);
    expect(stableJson(a)).toBe(stableJson(b));

    const withOpts = buildArmBlock(BLOCK as any, BASE_CONFIG as any, OPTS as any);
    expect(stableJson(withOpts)).toBe(stableJson(a));

    const snap: any = (a.armPlan as any).inputSnapshot;
    for (const field of NEW_FIELDS) {
      expect(snap[field], `${field} отсутствует без входа`).toBeUndefined();
    }
  });

  it('явные undefined в config/opts не добавляют дефолтов — JSON байт-в-байт', () => {
    const base = buildArmBlock(BLOCK as any, BASE_CONFIG as any, OPTS as any);
    const undefCfg: Record<string, unknown> = { ...BASE_CONFIG };
    const undefOpts: Record<string, unknown> = { ...OPTS };
    for (const field of NEW_FIELDS) {
      undefCfg[field] = undefined;
      undefOpts[field] = undefined;
    }
    const same = buildArmBlock(BLOCK as any, undefCfg as any, undefOpts as any);
    expect(stableJson(same)).toBe(stableJson(base));

    // JSON-сериализация снимка не содержит новых ключей (undefined выпадают).
    const snapJson = JSON.parse(JSON.stringify((base.armPlan as any).inputSnapshot));
    for (const field of NEW_FIELDS) {
      expect(Object.prototype.hasOwnProperty.call(snapJson, field)).toBe(false);
    }
  });
});

describe('buildArmBlock (волна 20): review — adaptiveTaper + годовая классическая нормализация', () => {
  const PEAK = { blockKey: 'peak-w20-review', weeks: 8, phase: 'peaking' } as const;

  function weekSets(plan: any, weekNo: number): number {
    const wk = (plan?.weeks as any[] | undefined)?.find((w) => Number(w?.week) === weekNo);
    let sum = 0;
    for (const s of wk?.sessions || []) {
      for (const e of s?.exercises || []) sum += Number(e?.sets) || 0;
    }
    return sum;
  }

  it('классический тейпер не гасит adaptive volumeMult: хвост с red-hold меньше базового', () => {
    const base = buildArmBlock(
      PEAK as any,
      { ...BASE_CONFIG, taperEnabled: true, taperWeeks: 2, readinessStatus: 'red' } as any,
      OPTS as any,
    );
    const adaptive = buildArmBlock(
      PEAK as any,
      {
        ...BASE_CONFIG,
        taperEnabled: true,
        taperWeeks: 2,
        readinessStatus: 'red',
        adaptiveTaper: true,
      } as any,
      OPTS as any,
    );
    const line = ((adaptive.armPlan as any).rationale as string[]).find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('режим «удержание»');
    // Нормализация классического тейпера (÷weekMult) применяется к хвосту; adaptive
    // объём применён отдельно к цели и не сокращается вместе с фазовым множителем.
    const tail = (plan: any) => weekSets(plan, 7) + weekSets(plan, 8);
    expect(tail(adaptive.armPlan)).toBeLessThan(tail(base.armPlan));
  });

  it('non-classic пресет цикла: адаптивный объём не примешивается к кривой цикла (нет двойного среза)', () => {
    const cycleOnly = buildArmBlock(
      PEAK as any,
      {
        ...BASE_CONFIG,
        taperEnabled: true,
        taperWeeks: 2,
        readinessStatus: 'red',
        cycleId: 'tableready_12',
        cycleConsent: true,
      } as any,
      OPTS as any,
    );
    const adaptive = buildArmBlock(
      PEAK as any,
      {
        ...BASE_CONFIG,
        taperEnabled: true,
        taperWeeks: 2,
        readinessStatus: 'red',
        cycleId: 'tableready_12',
        cycleConsent: true,
        adaptiveTaper: true,
      } as any,
      OPTS as any,
    );
    expect(JSON.stringify(adaptive.armPlan!.weeks)).toBe(JSON.stringify(cycleOnly.armPlan!.weeks));
    expect(JSON.stringify(adaptive.weeks)).toBe(JSON.stringify(cycleOnly.weeks));
    const line = ((adaptive.armPlan as any).rationale as string[]).find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('хвост управляется пресетом цикла');
  });
});
