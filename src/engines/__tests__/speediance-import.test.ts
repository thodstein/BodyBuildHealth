/**
 * speediance-import.test.ts — офлайн-импорт JSON истории Speediance в формат дневника.
 *
 * Синтетические фикстуры повторяют формы ответов Speediance из тестов
 * `labatt/speediance-mcp` (commit 8956b013105edf0eac3e9565261c1b6aad6636e5,
 * MIT License, Copyright (c) 2025 hbui3, Copyright (c) 2026 labatt);
 * значения вымышленные. Сеть в тестах не используется.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SPEEDIANCE_IMPORT_FORMAT,
  SPEEDIANCE_PROVENANCE,
  importSpeedianceToDiary,
  parseSpeedianceExport,
  parseSpeedianceJson,
  resolveSpeedianceExerciseName,
} from '../speediance-import.engine';

const weights = (v: number, n: number): number[] => Array.from({ length: n }, () => v);

// ── Силовые фикстуры (Speediance-формы) ────────────────────────────────────

const LIST_5001 = [
  {
    actionLibraryName: 'Barbell Bent Over Row',
    actionLibraryGroupId: 321,
    completionMethod: 1,
    finishedReps: [
      {
        finishedCount: 12,
        targetCount: 12,
        time: 30,
        maxHeartRate: 142,
        trainingInfoDetail: { weights: weights(30, 12), uuid: 'hr-uuid-5001' },
      },
      { finishedCount: 8, targetCount: 8, time: 25, maxHeartRate: 0, trainingInfoDetail: { weights: weights(50, 8) } },
      { finishedCount: 0, targetCount: 8, time: 0, trainingInfoDetail: { weights: [] } },
    ],
  },
  {
    actionLibraryName: 'Cable Fly',
    actionLibraryGroupId: 500,
    completionMethod: 1,
    finishedReps: [
      {
        finishedCount: 10,
        targetCount: 10,
        time: 30,
        trainingInfoDetail: {
          weights: [48.5, 47.0, 30.5], // derived force, NOT resistance
          leftWeights: [12.0, 12.0],
          rightWeights: [12.5, 12.0, 12.0],
        },
      },
    ],
  },
];

const REC_5001 = {
  trainingId: 5001,
  type: 5,
  courseType: 0,
  title: 'Pull Day',
  calorie: 341,
  totalCapacity: 7745,
  totalEnergy: 0,
  startTime: '2026-08-29 13:13:17',
  trainingTime: 1949,
  mileage: 0,
  notes: 'тяжёлый день',
  exercises: LIST_5001,
};

const REC_6001 = {
  trainingId: 6001,
  type: 1,
  title: 'Free Lift',
  calorie: 120,
  totalCapacity: 2000,
  startTime: '2026-07-20 09:00:00',
  trainingTime: 900,
  actionList: [
    {
      actionLibraryName: 'Seated Barbell Row',
      groupId: 424,
      completionMethod: 1,
      setList: [
        {
          summary: { finishedCount: 10, weight: 100, time: 40, leftRight: 0, maxHeartRate: 0, totalCapacity: 1000 },
          rawRepList: [],
        },
        {
          summary: { finishedCount: 10, weight: 100, time: 40, leftRight: 0, maxHeartRate: 0, totalCapacity: 1000 },
          rawRepList: [],
        },
      ],
    },
  ],
};

const REC_6002 = {
  trainingId: 6002,
  type: 7,
  title: 'Standing Dumbbell Curl',
  calorie: 40,
  totalCapacity: 550,
  startTime: '2026-01-15 09:00:00',
  trainingTime: 300,
  exercises: [
    {
      actionLibraryName: 'Standing Dumbbell Curl',
      actionLibraryGroupId: 950,
      completionMethod: 1,
      finishedReps: [
        { finishedCount: 12, targetCount: 12, time: 20, trainingInfoDetail: { weights: weights(20, 12) } },
        { finishedCount: 10, targetCount: 12, time: 18, trainingInfoDetail: { weights: weights(25, 10) } },
      ],
    },
  ],
};

const ACCESSORY_ACTIONS = [
  {
    actionLibraryName: 'Plank',
    completionMethod: 2,
    finishedReps: [
      { finishedCount: 0, targetCount: 0, time: 45, trainingInfoDetail: {} },
      { finishedCount: 0, targetCount: 0, time: 0, trainingInfoDetail: {} },
    ],
  },
  {
    actionLibraryName: 'Vita Pull',
    completionMethod: 5,
    finishedReps: [{ finishedCount: 13, targetCount: 20, time: 20, level: '12', trainingInfoDetail: {} }],
  },
  {
    actionLibraryName: 'Single Arm Cable Row',
    completionMethod: 1,
    finishedReps: [
      {
        finishedCount: 10,
        targetCount: 10,
        leftRight: 1,
        trainingInfoDetail: { leftWeights: [20, 22], rightWeights: [24, 26] },
      },
    ],
  },
];

const REC_6003 = {
  trainingId: 6003,
  title: 'Accessory Day',
  startTime: '2026-08-25 10:00:00',
  trainingTime: 900,
  exercises: ACCESSORY_ACTIONS,
};

const strengthFixture = {
  weightUnit: 'kg',
  workouts: [REC_5001, REC_6001, REC_6002, REC_6003],
};

// ── Кардио/гребля фикстуры ─────────────────────────────────────────────────

const ROWING_GRAPH_7001 = {
  id: 'row-uuid-7001',
  type: 2,
  pointDataList: [
    ...[0, 3].map((time) => ({
      time,
      spm: 0,
      pace: 590,
      power: 6,
      resistance: 2,
      minSpm: 20,
      maxSpm: 24,
      minResistance: 2,
      maxResistance: 3,
    })),
    ...[6, 9].map((time) => ({
      time,
      spm: 22,
      pace: 250,
      power: 180,
      resistance: 2,
      minSpm: 20,
      maxSpm: 24,
      minResistance: 2,
      maxResistance: 3,
    })),
    ...[12, 15].map((time) => ({
      time,
      spm: 26,
      pace: 215,
      power: 300,
      resistance: 3,
      minSpm: 24,
      maxSpm: 28,
      minResistance: 3,
      maxResistance: 4,
    })),
  ],
};

const REC_7001 = {
  trainingId: 7001,
  type: 2,
  courseType: 2,
  title: 'Rowing Intervals',
  calorie: 161,
  totalCapacity: 0,
  totalEnergy: 29580.29,
  totalDistance: 892.71,
  startTime: '2026-08-08 08:00:00',
  trainingTime: 530,
  mileage: 0,
  completionRate: 29.0,
  rpe: 6,
  existBoatingSkiDataGraph: true,
  uuid: 'row-uuid-7001',
  pointDataList: ROWING_GRAPH_7001.pointDataList,
};

const REC_7002 = {
  trainingId: 7002,
  type: 7,
  courseType: 0,
  title: 'Aerobic Rowing',
  calorie: 150,
  totalDistance: 2000.0,
  totalEnergy: 60000.0,
  startTime: '2026-08-10 08:00:00',
  trainingTime: 600,
  rpe: 5,
  existBoatingSkiDataGraph: true,
  exercises: [
    {
      actionLibraryName: 'Aerobic Rowing',
      actionLibraryGroupId: 900,
      completionMethod: 2,
      finishedReps: [
        {
          finishedCount: 0,
          targetCount: 0,
          time: 300,
          distance: 1000.0,
          pace: 150.0,
          spm: 24,
          trainingInfoDetail: {},
        },
        {
          finishedCount: 0,
          targetCount: 0,
          time: 300,
          distance: 1000.0,
          pace: 150.0,
          spm: 26,
          trainingInfoDetail: {},
        },
      ],
    },
  ],
};

const REC_WALK = {
  trainingId: null,
  title: 'Walk',
  belongUserHealth: 1,
  calorie: 30,
  startTime: '2026-08-20 15:19:05',
  trainingTime: 632,
};

const cardioFixture = { workouts: [REC_7001, REC_7002, REC_WALK] };

afterEach(() => {
  vi.unstubAllGlobals();
});

// ═══════════════════════════════════════════════════════════════════════════

describe('speediance-import: резолвер имён', () => {
  it('сопоставляет английские имена Speediance с каталогом, неизвестные → null', () => {
    expect(resolveSpeedianceExerciseName('Barbell Bent Over Row')?.id).toBe('row_bar');
    expect(resolveSpeedianceExerciseName('Cable Fly')?.id).toBe('cable_fly');
    expect(resolveSpeedianceExerciseName('Seated Barbell Row')?.id).toBe('seated_row');
    expect(resolveSpeedianceExerciseName('Standing Dumbbell Curl')?.id).toBe('curl_db');
    expect(resolveSpeedianceExerciseName('Single Arm Cable Row')?.id).toBe('row_cable_single');
    expect(resolveSpeedianceExerciseName('Bench Press')?.id).toBe('bench_bar');
    expect(resolveSpeedianceExerciseName('Barbell Bench Press')?.id).toBe('bench_bar');
    expect(resolveSpeedianceExerciseName('Plank')?.id).toBe('plank');
    expect(resolveSpeedianceExerciseName('  barbell  bent-over row ')?.id).toBe('row_bar');
    // Неизвестные (Vita-тренажёры и т.п.) не подменяются чужим id.
    expect(resolveSpeedianceExerciseName('Vita Pull')).toBeNull();
    expect(resolveSpeedianceExerciseName('Vita Row')).toBeNull();
    expect(resolveSpeedianceExerciseName('')).toBeNull();
  });
});

describe('speediance-import: силовые тренировки', () => {
  it('список finishedReps (5001): веса/повторы, RIR не выдуман, side-массивы, пропущенный подход', () => {
    const res = parseSpeedianceExport(strengthFixture);
    expect(res.format).toBe(SPEEDIANCE_IMPORT_FORMAT);
    expect(res.errors).toEqual([]);
    expect(res.workouts).toHaveLength(4);

    const w = res.workouts[0];
    expect(w.id).toBe('5001');
    expect(w.date).toBe('2026-08-29');
    expect(w.duration).toBe(32); // 1949 сек → 32 мин
    expect(w.split).toBe('Pull Day');
    expect(w.notes).toBe('тяжёлый день');
    expect(w.source).toBe('import');
    expect(w.provenanceSource).toBe(SPEEDIANCE_PROVENANCE);
    expect(w.overallRPE).toBe(0);
    expect(w.recoveryBefore).toBe(0);
    expect(w.exercises).toHaveLength(2);

    const row = w.exercises[0];
    expect(row.id).toBe('5001:ex:0');
    expect(row.exerciseId).toBe('row_bar');
    expect(row.exerciseName).toBe('Тяга штанги в наклоне (прямой хват)');
    expect(row.source).toBe('import');
    expect(row.provenanceSource).toBe('speediance');
    expect(row.sourceGroupId).toBe(321);
    // Третий (нулевой) подход пропущен и в sets не попадает.
    expect(row.sets).toHaveLength(2);
    expect(row.sets.map((s) => s.weight)).toEqual([30, 50]);
    expect(row.sets.map((s) => s.reps)).toEqual([12, 8]);
    for (const s of row.sets) {
      expect(s.rir).toBe(0);
      expect(s.rirMissing).toBe(true);
      expect(s.rpe).toBeUndefined();
    }
    expect(row.totalVolume).toBe(760); // 30*12 + 50*8
    expect(row.estimated1RM).toBe(63); // epley(50, 8)
    expect(row.note).toContain('Speediance: Barbell Bent Over Row');

    // Cable Fly: side-массивы важнее derived weights; max(left)+max(right) = 12+12.5 = 24.5
    const fly = w.exercises[1];
    expect(fly.exerciseId).toBe('cable_fly');
    expect(fly.sets).toHaveLength(1);
    expect(fly.sets[0].weight).toBe(24.5);
    expect(fly.sets[0].reps).toBe(10);
    expect(fly.sets[0].rirMissing).toBe(true);
    expect(fly.totalVolume).toBe(245);

    expect(res.stats.workouts).toBe(4);
    expect(res.stats.sets).toBeGreaterThanOrEqual(6);
    expect(res.stats.rirMissingSets).toBeGreaterThanOrEqual(6);
    expect(res.stats.skippedSets).toBeGreaterThanOrEqual(2);
  });

  it('freeTraining setList (6001) и quick-сессия (6002): summary.weight и finishedReps', () => {
    const res = parseSpeedianceExport(strengthFixture);
    const free = res.workouts.find((w) => w.id === '6001');
    expect(free).toBeTruthy();
    expect(free!.date).toBe('2026-07-20');
    expect(free!.duration).toBe(15);
    expect(free!.split).toBe('Free Lift');
    expect(free!.weightUnit).toBe('kg');
    expect(free!.exercises).toHaveLength(1);
    expect(free!.exercises[0].exerciseId).toBe('seated_row');
    expect(free!.exercises[0].sets.map((s) => s.weight)).toEqual([100, 100]);
    expect(free!.exercises[0].sets.map((s) => s.reps)).toEqual([10, 10]);
    expect(free!.exercises[0].sets.every((s) => s.rirMissing === true)).toBe(true);
    expect(free!.exercises[0].totalVolume).toBe(2000);

    const quick = res.workouts.find((w) => w.id === '6002');
    expect(quick).toBeTruthy();
    expect(quick!.date).toBe('2026-01-15');
    expect(quick!.duration).toBe(5);
    expect(quick!.exercises[0].exerciseId).toBe('curl_db');
    expect(quick!.exercises[0].sets.map((s) => s.weight)).toEqual([20, 25]);
    expect(quick!.exercises[0].totalVolume).toBe(490);
  });

  it('timed/level/side сохраняются в поля и заметки; неизвестное упражнение — в unmatched', () => {
    const res = parseSpeedianceExport(strengthFixture);
    const w = res.workouts.find((x) => x.id === '6003');
    expect(w).toBeTruthy();
    expect(w!.exercises).toHaveLength(3);

    // Plank: timed-подход → holdSec, reps 0, пропущенный 0-секундный подход отброшен
    const plank = w!.exercises[0];
    expect(plank.exerciseId).toBe('plank');
    expect(plank.kind).toBe('timed');
    expect(plank.sets).toHaveLength(1);
    expect(plank.sets[0].reps).toBe(0);
    expect(plank.sets[0].weight).toBe(0);
    expect(plank.sets[0].holdSec).toBe(45);
    expect(plank.sets[0].notes).toContain('timed 45s');
    expect(plank.sets[0].rirMissing).toBe(true);
    expect(plank.note).toContain('timed');
    expect(plank.note).toContain('пропущено подходов: 1');

    // Vita Pull: level-подход и неизвестное каталогу имя
    const vita = w!.exercises[1];
    expect(vita.exerciseId).toBe('spd_vita_pull');
    expect(vita.exerciseName).toBe('Vita Pull');
    expect(vita.kind).toBe('level');
    expect(vita.sets[0].level).toBe(12);
    expect(vita.sets[0].reps).toBe(13);
    expect(vita.sets[0].notes).toContain('level 12');
    expect(vita.note).toContain('не сопоставлено с каталогом');
    expect(vita.sets[0].rirMissing).toBe(true);

    const unmatchedVita = res.unmatched.find((u) => u.name === 'Vita Pull');
    expect(unmatchedVita).toBeTruthy();
    expect(unmatchedVita!.workoutId).toBe('6003');
    expect(unmatchedVita!.trainingId).toBe('6003');
    expect(unmatchedVita!.exerciseName).toBe('Vita Pull');
    expect(unmatchedVita!.sets).toBe(1);
    expect(unmatchedVita!.kind).toBe('level');
    expect(res.unknownExercises).toContain('Vita Pull');

    // Single Arm Cable Row: закреплённая сторона 1 → только left-массив (max 22)
    const side = w!.exercises[2];
    expect(side.exerciseId).toBe('row_cable_single');
    expect(side.sets[0].side).toBe(1);
    expect(side.sets[0].weight).toBe(22);
    expect(side.sets[0].notes).toContain('side left');
    expect(side.note).toContain('side left');

    expect(res.stats.timedSets).toBe(1);
    expect(res.stats.levelSets).toBe(1);
    expect(res.stats.sideSets).toBe(1);
    expect(res.warnings.some((x) => /Не сопоставлено с каталогом/.test(x))).toBe(true);
  });

  it('неизвестное упражнение с весом не теряется: остаётся в тренировке и в unmatched с объёмом', () => {
    const payload = {
      workouts: [
        {
          trainingId: 6010,
          title: 'Machine Day',
          startTime: '2026-09-01 10:00:00',
          trainingTime: 600,
          exercises: [
            {
              actionLibraryName: 'Vita Row',
              actionLibraryGroupId: 700,
              completionMethod: 1,
              finishedReps: [
                { finishedCount: 10, trainingInfoDetail: { weights: weights(20, 10) } },
                { finishedCount: 10, trainingInfoDetail: { weights: weights(22, 10) } },
              ],
            },
          ],
        },
      ],
    };
    const res = parseSpeedianceExport(payload, { weightUnit: 'kg' });
    expect(res.workouts).toHaveLength(1);
    expect(res.workouts[0].exercises[0].exerciseName).toBe('Vita Row');
    expect(res.workouts[0].exercises[0].exerciseId).toBe('spd_vita_row');
    expect(res.workouts[0].exercises[0].totalVolume).toBe(420);
    expect(res.unmatched).toHaveLength(1);
    expect(res.unmatched[0]).toMatchObject({
      name: 'Vita Row',
      workoutId: '6010',
      trainingId: '6010',
      date: '2026-09-01',
      groupId: 700,
      sets: 2,
      topWeight: 22,
      totalVolume: 420,
    });
  });

  it('явные RIR/RPE из generic-исходника не теряются, отсутствующий RIR → rirMissing', () => {
    const payload = {
      workouts: [
        {
          trainingId: 'rpe-1',
          date: '2026-10-02',
          title: 'RPE test',
          exercises: [
            {
              name: 'Barbell Squat',
              sets: [
                { weight: 100, reps: 5, rir: 2 },
                { weight: 100, reps: 5, rpe: 8 },
                { weight: 100, reps: 5 },
              ],
            },
          ],
        },
      ],
    };
    const res = parseSpeedianceExport(payload, { weightUnit: 'kg' });
    expect(res.errors).toEqual([]);
    const ex = res.workouts[0].exercises[0];
    expect(ex.exerciseId).toBe('squat');
    expect(ex.sets[0].rir).toBe(2);
    expect(ex.sets[0].rirMissing).toBeUndefined();
    expect(ex.sets[0].rpe).toBeUndefined();
    // RPE=8 → RIR=2 (правило CSV-импорта), RPE сохранён
    expect(ex.sets[1].rpe).toBe(8);
    expect(ex.sets[1].rir).toBe(2);
    expect(ex.sets[1].rirMissing).toBeUndefined();
    expect(ex.sets[2].rir).toBe(0);
    expect(ex.sets[2].rirMissing).toBe(true);
    expect(ex.sets[2].rpe).toBeUndefined();
    expect(res.stats.rirMissingSets).toBe(1);
    expect(res.stats.rirFromRpeSets).toBe(1);
  });
});

describe('speediance-import: кардио/гребля', () => {
  it('гребля (7001): sport row, дистанция м→км, мощность из blocks/точек, интервалы', () => {
    const res = parseSpeedianceExport(cardioFixture);
    expect(res.errors).toEqual([]);
    expect(res.workouts).toEqual([]);
    expect(res.cardio).toHaveLength(3);

    const row = res.cardio.find((c) => c.id === '7001');
    expect(row).toBeTruthy();
    expect(row!.date).toBe('2026-08-08');
    expect(row!.sport).toBe('row');
    expect(row!.type).toBe('hiit'); // "Rowing Intervals"
    expect(row!.durationMin).toBe(9); // 530 сек
    expect(row!.distanceKm).toBe(0.89); // 892.71 м
    expect(row!.calories).toBe(161);
    expect(row!.avgHr).toBeUndefined();
    expect(row!.rpe).toBe(6);
    expect(row!.completed).toBe(true);
    expect(row!.source).toBe('import');
    expect(row!.provenanceSource).toBe('speediance');
    expect(row!.notes).toContain('Rowing Intervals');
    expect(row!.avgPowerWatts).toBe(240); // (180*6 + 300*6) / 12
    expect(row!.intervalsPlanned).toBe(2);
    expect(row!.intervalsDone).toBe(2);
    expect(row!.blocks).toHaveLength(2);
    expect(row!.blocks![0]).toMatchObject({
      seconds: 12,
      workSec: 6,
      avgPowerWatts: 180,
      avgStrokeRate: 22,
      targetStrokeRate: '20-24',
      targetResistance: '2-3',
      inTargetPercent: 100,
      done: true,
    });
    expect(row!.blocks![1]).toMatchObject({
      seconds: 6,
      workSec: 6,
      avgPowerWatts: 300,
      targetStrokeRate: '24-28',
      done: true,
    });
  });

  it('интервальная аэробная гребля (7002): интервалы из finishedReps, мощность из totalEnergy', () => {
    const res = parseSpeedianceExport(cardioFixture);
    const row = res.cardio.find((c) => c.id === '7002');
    expect(row).toBeTruthy();
    expect(row!.sport).toBe('row');
    expect(row!.type).toBe('zone2');
    expect(row!.durationMin).toBe(10);
    expect(row!.distanceKm).toBe(2);
    expect(row!.calories).toBe(150);
    expect(row!.rpe).toBe(5);
    expect(row!.avgPowerWatts).toBe(100); // 60000 Дж / 600 с
    expect(row!.intervalsPlanned).toBe(2);
    expect(row!.intervalsDone).toBe(2);
    expect(row!.blocks).toHaveLength(2);
    expect(row!.blocks![0]).toMatchObject({ seconds: 300, distanceM: 1000, avgStrokeRate: 24, done: true });
    expect(row!.blocks![1]).toMatchObject({ seconds: 300, distanceM: 1000, avgStrokeRate: 26, done: true });
  });

  it('walk без trainingId: детерминированный auto-id, длительность из trainingTime, sport other', () => {
    const res = parseSpeedianceExport(cardioFixture);
    const walk = res.cardio.find((c) => c.notes?.includes('Walk'));
    expect(walk).toBeTruthy();
    expect(walk!.id).toMatch(/^speediance:cardio:auto:[0-9a-f]{8}$/);
    expect(walk!.date).toBe('2026-08-20');
    expect(walk!.durationMin).toBe(11); // 632 сек
    expect(walk!.calories).toBe(30);
    expect(walk!.sport).toBe('other');
    expect(walk!.type).toBe('zone2');
    expect(walk!.completed).toBe(true);
    expect(res.stats.cardio).toBe(3);
  });

  it('generic cardio: sport из type: row и кардио-действие с distance без time', () => {
    const payload = {
      workouts: [
        {
          trainingId: 7200,
          date: '2026-09-06',
          type: 'row',
          title: 'Erg session',
          durationMin: 20,
          blocks: [
            { durationSec: 120, avgPowerWatts: 150 },
            { durationSec: 180, avgPowerWatts: 200 },
          ],
          exercises: [{ name: 'Rowing', sets: [{ distance: 1000 }] }],
        },
      ],
    };
    const res = parseSpeedianceExport(payload);
    expect(res.errors).toEqual([]);
    expect(res.workouts).toEqual([]);
    expect(res.cardio).toHaveLength(1);
    const c = res.cardio[0];
    expect(c.id).toBe('7200');
    expect(c.sport).toBe('row');
    expect(c.durationMin).toBe(20);
    expect(c.avgPowerWatts).toBe(180); // (150*120 + 200*180) / 300
    expect(c.intervalsPlanned).toBe(2);
    expect(c.intervalsDone).toBe(2);
  });

  it('явные blocks/avgHr/avgPowerWatts/sport/type из generic JSON', () => {
    const payload = {
      sessions: [
        {
          trainingId: 7100,
          title: 'Easy Bike',
          startTime: '2026-09-05T07:30:00',
          durationMin: 30,
          distanceKm: 12.5,
          avgHr: 132,
          calories: 280,
          sport: 'bike',
          type: 'recovery',
          blocks: [
            { seconds: 300, avgPowerWatts: 120, avgHr: 125, distanceKm: 2 },
            { seconds: 600, avgPowerWatts: 180, avgHr: 140, distanceKm: 5 },
          ],
        },
      ],
    };
    const res = parseSpeedianceExport(payload);
    expect(res.cardio).toHaveLength(1);
    const c = res.cardio[0];
    expect(c.id).toBe('7100');
    expect(c.date).toBe('2026-09-05');
    expect(c.durationMin).toBe(30);
    expect(c.distanceKm).toBe(12.5);
    expect(c.avgHr).toBe(132);
    expect(c.calories).toBe(280);
    expect(c.sport).toBe('bike');
    expect(c.type).toBe('recovery');
    // weighted by seconds: (120*300 + 180*600) / 900 = 160
    expect(c.avgPowerWatts).toBe(160);
    expect(c.intervalsPlanned).toBe(2);
    expect(c.intervalsDone).toBe(2);
  });
});

describe('speediance-import: варианты обёрток и generic sets', () => {
  const record = {
    trainingId: 'g1',
    date: '2026-10-01',
    durationMin: 45,
    title: 'Upper',
    exercises: [
      {
        exerciseName: 'Bench Press',
        sets: [
          { weight: 80, reps: 8 },
          { weight: 85, reps: 6 },
        ],
      },
    ],
  };

  it('принимает workouts / history / sessions / records / data.workouts / корневой массив', () => {
    const variants: unknown[] = [
      { workouts: [record] },
      { history: [record] },
      { sessions: [record] },
      { records: [record] },
      { data: { workouts: [record] } },
      [record],
      record,
    ];
    for (const variant of variants) {
      const res = parseSpeedianceExport(variant, { weightUnit: 'kg' });
      expect(res.errors).toEqual([]);
      expect(res.workouts).toHaveLength(1);
      const w = res.workouts[0];
      expect(w.id).toBe('g1');
      expect(w.date).toBe('2026-10-01');
      expect(w.duration).toBe(45);
      expect(w.exercises[0].exerciseId).toBe('bench_bar');
      expect(w.exercises[0].sets.map((s) => s.weight)).toEqual([80, 85]);
      expect(w.exercises[0].sets.every((s) => s.rirMissing === true)).toBe(true);
      expect(w.exercises[0].totalVolume).toBe(1150);
      expect(w.exercises[0].estimated1RM).toBe(102);
    }
  });

  it('алиас parseSpeedianceJson возвращает тот же результат', () => {
    const a = parseSpeedianceExport({ workouts: [record] }, { weightUnit: 'kg' });
    const b = parseSpeedianceJson({ workouts: [record] }, { weightUnit: 'kg' });
    expect(b).toEqual(a);
  });
});

describe('speediance-import: единицы веса', () => {
  const lbRecord = (unit?: unknown) => ({
    weightUnit: unit,
    workouts: [
      {
        trainingId: 'lb-1',
        date: '2026-10-03',
        title: 'LB',
        exercises: [{ name: 'Bench Press', sets: [{ weight: 100, reps: 5 }] }],
      },
    ],
  });

  it('явный lb: пересчёт в кг + предупреждение и счётчик', () => {
    const res = parseSpeedianceExport(lbRecord('lb'));
    expect(res.errors).toEqual([]);
    expect(res.workouts[0].exercises[0].sets[0].weight).toBe(45.36);
    expect(res.workouts[0].weightUnit).toBe('lb');
    expect(res.stats.weightUnit).toBe('lb');
    expect(res.stats.convertedFromLbSets).toBe(1);
    expect(res.warnings.some((w) => /lb.*кг|пересчитан/i.test(w))).toBe(true);
  });

  it('числовой weightUnit (код Speediance) не угадывается: unknown + вес как есть', () => {
    const res = parseSpeedianceExport(lbRecord(0));
    expect(res.workouts[0].exercises[0].sets[0].weight).toBe(100);
    expect(res.workouts[0].weightUnit).toBe('unknown');
    expect(res.stats.weightUnit).toBe('unknown');
    expect(res.stats.convertedFromLbSets).toBe(0);
    expect(res.warnings.some((w) => /Единица веса в JSON не указана/.test(w))).toBe(true);
  });

  it('без единицы: вес не конвертируется молча, warning + unknown; opts.weightUnit переопределяет', () => {
    const noUnit = lbRecord(undefined);
    const auto = parseSpeedianceExport(noUnit);
    expect(auto.workouts[0].exercises[0].sets[0].weight).toBe(100);
    expect(auto.stats.weightUnit).toBe('unknown');
    expect(auto.warnings.some((w) => /Единица веса в JSON не указана/.test(w))).toBe(true);

    const kg = parseSpeedianceExport(noUnit, { weightUnit: 'kg' });
    expect(kg.workouts[0].exercises[0].sets[0].weight).toBe(100);
    expect(kg.stats.weightUnit).toBe('kg');
    expect(kg.warnings.some((w) => /Единица веса в JSON не указана/.test(w))).toBe(false);

    const lb = parseSpeedianceExport(noUnit, { weightUnit: 'lb' });
    expect(lb.workouts[0].exercises[0].sets[0].weight).toBe(45.36);
    expect(lb.stats.weightUnit).toBe('lb');
  });
});

describe('speediance-import: id, дедупликация, детерминизм', () => {
  it('стабильные id: trainingId, иначе детерминированный хэш; два вызова совпадают', () => {
    const a = parseSpeedianceExport(strengthFixture);
    const b = parseSpeedianceExport(strengthFixture);
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.workouts.map((w) => w.id)).toEqual(['5001', '6001', '6002', '6003']);

    const c1 = parseSpeedianceExport(cardioFixture);
    const c2 = parseSpeedianceExport(cardioFixture);
    expect(c1).toEqual(c2);
    expect(c1.cardio.map((c) => c.id).slice(0, 2)).toEqual(['7001', '7002']);
    expect(c1.cardio[2].id).toMatch(/^speediance:cardio:auto:/);

    // Без trainingId id тренировки тоже детерминирован между вызовами.
    const generic = {
      workouts: [{ date: '2026-10-10', title: 'No id', exercises: [{ name: 'Plank', sets: [{ time: 30 }] }] }],
    };
    const g1 = parseSpeedianceExport(generic);
    const g2 = parseSpeedianceExport(generic);
    expect(g1.workouts[0].id).toMatch(/^speediance:auto:[0-9a-f]{8}$/);
    expect(g1.workouts[0].id).toBe(g2.workouts[0].id);
  });

  it('дубли внутри файла по trainingId пропускаются и считаются', () => {
    const res = parseSpeedianceExport({ workouts: [REC_5001, REC_5001] });
    expect(res.workouts).toHaveLength(1);
    expect(res.stats.duplicateRecords).toBe(1);
    expect(res.stats.duplicates).toBe(1);
    expect(res.warnings.some((w) => /Дублей пропущено: 1/.test(w))).toBe(true);

    const dupeCardio = parseSpeedianceExport({ workouts: [REC_7001, REC_7001] });
    expect(dupeCardio.cardio).toHaveLength(1);
    expect(dupeCardio.stats.duplicateRecords).toBe(1);
  });

  it('дубли против существующего дневника (existingWorkouts/existingCardio) не дублируются', () => {
    const firstStrength = parseSpeedianceExport(strengthFixture);
    const againStrength = parseSpeedianceExport(strengthFixture, { existingWorkouts: firstStrength.workouts });
    expect(againStrength.workouts).toEqual([]);
    expect(againStrength.stats.duplicateWorkouts).toBe(4);
    expect(againStrength.stats.duplicateRecords).toBe(0);

    const firstCardio = parseSpeedianceExport(cardioFixture);
    const againCardio = parseSpeedianceExport(cardioFixture, { existingCardio: firstCardio.cardio });
    expect(againCardio.cardio).toEqual([]);
    expect(againCardio.stats.duplicateCardio).toBe(3);

    // Дедуп по trainingId даже если id существующей записи обёрнут иначе.
    const existingPrefixed = firstStrength.workouts.map((w) => ({ ...w, id: `speediance:${w.id}` }));
    const prefixedAgain = parseSpeedianceExport(strengthFixture, { existingWorkouts: existingPrefixed });
    expect(prefixedAgain.workouts).toEqual([]);
    expect(prefixedAgain.stats.duplicateWorkouts).toBe(4);
  });

  it('importSpeedianceToDiary — чистый merge существующего дневника с новыми записями', () => {
    const first = parseSpeedianceExport(strengthFixture);
    const diary = { workouts: first.workouts };
    const again = importSpeedianceToDiary(strengthFixture, diary);
    expect(again.workouts).toEqual([]);
    expect(again.stats.duplicateWorkouts).toBe(4);
    expect(again.mergedWorkouts).toHaveLength(first.workouts.length);
    expect(again.mergedWorkouts[0].id).toBe('5001');

    const fresh = importSpeedianceToDiary(strengthFixture, { workouts: [], cardio: [] });
    expect(fresh.workouts).toHaveLength(4);
    expect(fresh.mergedWorkouts).toHaveLength(4);
    expect(fresh.mergedCardio).toEqual([]);
  });
});

describe('speediance-import: невалидный вход и устойчивость', () => {
  it('пустой/невалидный JSON и отсутствие массива → пустой результат + errors, без throw', () => {
    const cases: unknown[] = [
      '',
      '   ',
      'not json {',
      '{}',
      '{"workouts": "nope"}',
      '{"foo": [1,2,3]}',
      null,
      undefined,
      123,
      true,
    ];
    for (const input of cases) {
      let res: ReturnType<typeof parseSpeedianceExport> | undefined;
      expect(() => {
        res = parseSpeedianceExport(input);
      }).not.toThrow();
      expect(res!.workouts).toEqual([]);
      expect(res!.cardio).toEqual([]);
      expect(res!.unmatched).toEqual([]);
      expect(res!.format).toBe(SPEEDIANCE_IMPORT_FORMAT);
      expect(res!.errors.length).toBeGreaterThan(0);
    }
  });

  it('пустой массив — не ошибка, а предупреждение', () => {
    for (const input of ['[]', { workouts: [] }, { history: [] }]) {
      const res = parseSpeedianceExport(input);
      expect(res.errors).toEqual([]);
      expect(res.workouts).toEqual([]);
      expect(res.cardio).toEqual([]);
      expect(res.warnings.length).toBeGreaterThan(0);
      expect(res.stats.records).toBe(0);
    }
  });

  it('битые/неполные записи пропускаются поштучно, остальные импортируются', () => {
    const payload = {
      workouts: [
        null,
        7,
        'строка',
        { trainingId: 1, title: 'No date', exercises: [{ name: 'Plank', sets: [{ time: 30 }] }] },
        {
          trainingId: 2,
          startTime: '2026-13-99',
          title: 'Bad date',
          exercises: [{ name: 'Plank', sets: [{ time: 30 }] }],
        },
        { trainingId: 3, startTime: '2026-09-01', title: 'Pull Day', trainingTime: 1800 },
        { trainingId: 4, startTime: '2026-09-02', title: 'Empty sets', exercises: [{ name: 'Plank', sets: [] }] },
        REC_5001,
      ],
    };
    const res = parseSpeedianceExport(payload, { weightUnit: 'kg' });
    expect(res.workouts).toHaveLength(1);
    expect(res.workouts[0].id).toBe('5001');
    expect(res.stats.skippedRecords).toBe(7);
    expect(res.errors.length).toBeGreaterThanOrEqual(5);
    expect(res.warnings.some((w) => /Пропущено записей: 7/.test(w))).toBe(true);
  });

  it('не падает на неожиданных типах полей и циклических ссылках', () => {
    const cyclic: Record<string, unknown> = {
      trainingId: 'cyc',
      startTime: '2026-09-03',
      title: { bad: true },
      exercises: [
        {
          actionLibraryName: 42,
          completionMethod: 'x',
          finishedReps: [
            null,
            'bad',
            { finishedCount: '10', time: '30', leftRight: 'x', trainingInfoDetail: { weights: '20, 25' } },
          ],
        },
      ],
    };
    cyclic.self = cyclic;
    expect(() => parseSpeedianceExport(cyclic)).not.toThrow();
    const res = parseSpeedianceExport(cyclic);
    expect(res.workouts).toHaveLength(1);
    expect(res.workouts[0].id).toBe('cyc');
    // weights "20, 25" → max 25, reps 10
    expect(res.workouts[0].exercises[0].sets[0].weight).toBe(25);
    expect(res.workouts[0].exercises[0].sets[0].reps).toBe(10);
  });
});

describe('speediance-import: отсутствие сети', () => {
  it('не вызывает fetch/XMLHttpRequest', () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('network forbidden')));
    const xhrSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('XMLHttpRequest', xhrSpy);

    const res = parseSpeedianceExport(strengthFixture);
    const cardio = parseSpeedianceExport(cardioFixture);
    const bad = parseSpeedianceExport('not json');
    expect(res.workouts.length).toBe(4);
    expect(cardio.cardio.length).toBe(3);
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });
});
