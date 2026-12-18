/**
 * ss-wave15-calibration-closed-loop.test.ts — волна 15 (WS-E3): ТА/стронг-планировщик.
 * Проверяет:
 *  - strength-sport-pm-calibration.engine.ts: калибровка ПМ по журналу (advisory, без автоприменения):
 *    canonicalPlanLogs, made/положительная нагрузка, маппинг exerciseId→workMax, клампы ×0.85..×1.15,
 *    шаг 0.5 кг, отсутствие ложных изменений, applyWorkMaxSuggestions (клон, workMax + snapshot, недели не тронуты);
 *  - strength-sport-closed-loop.engine.ts: advisories sessionLogAnalytics → items/blockers/canScaleUp,
 *    чек-ин через существующий scoreCheckin, пустой журнал, note, отсутствие мутаций входа.
 */
import { describe, expect, it } from 'vitest';
import {
  applyWorkMaxSuggestions,
  calibrateWorkMaxFromLogs,
  type CalibrationSuggestionSS,
} from '../strength-sport-pm-calibration.engine';
import { buildClosedLoopAdvice } from '../strength-sport-closed-loop.engine';
import { sessionLogAnalytics, type SSessionSetLog } from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

function calPlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-cal',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [{ weight: 80, reps: 3, rir: 2, pct: 80 }],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 150, frontSquat: 120, deadlift: 180, overheadPress: 70 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 150, frontSquat: 120, deadlift: 180, overheadPress: 70 },
      userWorkMaxKeys: ['snatch'],
    },
    ...over,
  } as any;
}

function calLog(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'cal-log',
    planId: 'p-cal',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1000,
    ...over,
  } as any;
}

function loopPlan(): StrengthSportPlan {
  return {
    id: 'p-loop',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 6,
                reps: '1',
                rir: 1,
                weight: 80,
                workSets: Array.from({ length: 6 }, () => ({ weight: 80, reps: 1, rir: 1, pct: 80 })),
              },
              {
                id: 'cleanJerk',
                name: 'Толчок',
                group: 'legs',
                pattern: 'hinge',
                role: 'primary',
                character: 'тяж',
                sets: 4,
                reps: '1',
                rir: 1,
                weight: 95,
                workSets: Array.from({ length: 4 }, () => ({ weight: 95, reps: 1, rir: 1, pct: 95 })),
              },
              {
                id: 'backSquat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 120,
                workSets: [{ weight: 120, reps: 5, rir: 2, pct: 70 }],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 1,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    },
  } as any;
}

function loopLog(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'loop-log',
    planId: 'p-loop',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 1,
    actualWeightKg: 50,
    actualReps: 1,
    missedReps: 0,
    made: true,
    ts: NOW - 2 * DAY,
    ...over,
  } as any;
}

describe('wave15: калибровка ПМ по журналу', () => {
  it('базово: лучший made e1RM / текущий ПМ → suggestion, basis (до 2 лучших), детерминизм; вход не мутирован', () => {
    const plan = calPlan();
    const logs = [
      calLog({ id: 'a', setIndex: 0, week: 1, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      calLog({ id: 'b', setIndex: 0, week: 2, actualWeightKg: 90, actualReps: 3, ts: 2000 }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = calibrateWorkMaxFromLogs(plan, logs);

    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    expect(r.warnings).toEqual([]);
    expect(r.suggestions).toEqual([
      {
        key: 'snatch',
        currentMaxKg: 100,
        suggestedMaxKg: 99,
        factor: 0.99,
        clamped: false,
        basis: [
          { exerciseId: 'snatch', exerciseName: 'Рывок', weightKg: 90, reps: 3, week: 2, e1rmKg: 99 },
          { exerciseId: 'snatch', exerciseName: 'Рывок', weightKg: 80, reps: 3, week: 1, e1rmKg: 88 },
        ],
      },
    ]);
    expect(r.note).toContain('эвристика приложения');
    expect(r.note).toContain('не норма');
    expect(r.note).toContain('применить явно');
    expect(r.note).toContain('0.5');
    expect(calibrateWorkMaxFromLogs(plan, logs)).toEqual(r);
  });

  it('canonicalPlanLogs: сырой дубль слота не завышает e1RM/basis (побеждает более свежий ts)', () => {
    const plan = calPlan();
    const logs = [
      calLog({ id: 'dup-old', setIndex: 0, actualWeightKg: 100, actualReps: 1, ts: 1000 }),
      calLog({ id: 'dup-new', setIndex: 0, actualWeightKg: 90, actualReps: 3, ts: 2000 }),
    ];
    const r = calibrateWorkMaxFromLogs(plan, logs);
    expect(r.suggestions).toHaveLength(1);
    const s = r.suggestions[0];
    expect(s.suggestedMaxKg).toBe(99);
    expect(s.basis).toHaveLength(1);
    expect(s.basis[0]).toMatchObject({ weightKg: 90, reps: 3, e1rmKg: 99 });
  });

  it('made=false и нулевые/нечисловые нагрузки игнорируются; нет засчитанных подходов → пустые suggestions + warning', () => {
    const plan = calPlan();
    const logs = [
      calLog({ id: 'miss', made: false, actualWeightKg: 120, actualReps: 1 }),
      calLog({ id: 'zero-w', setIndex: 1, made: true, actualWeightKg: 0, actualReps: 3 }),
      calLog({ id: 'zero-r', setIndex: 2, made: true, actualWeightKg: 90, actualReps: 0 }),
      calLog({ id: 'nan', setIndex: 3, made: true, actualWeightKg: Number.NaN, actualReps: 3 }),
    ];
    const r = calibrateWorkMaxFromLogs(plan, logs);
    expect(r.suggestions).toEqual([]);
    expect(r.warnings.some((w) => w.includes('нет засчитанных подходов'))).toBe(true);
  });

  it('клампы ×0.85..×1.15 (clamped=true) и opts clampMin/clampMax', () => {
    const plan = calPlan();
    const high = calibrateWorkMaxFromLogs(plan, [
      calLog({ id: 'hi', actualWeightKg: 130, actualReps: 1 }), // e1RM 134.3 / 100 = 1.343 > 1.15
    ]);
    expect(high.suggestions).toHaveLength(1);
    expect(high.suggestions[0]).toMatchObject({
      key: 'snatch',
      currentMaxKg: 100,
      suggestedMaxKg: 115,
      factor: 1.15,
      clamped: true,
    });
    expect(high.suggestions[0].basis[0].e1rmKg).toBe(134.3);

    const low = calibrateWorkMaxFromLogs(plan, [
      calLog({ id: 'lo', actualWeightKg: 70, actualReps: 1 }), // 72.3 / 100 = 0.723 < 0.85
    ]);
    expect(low.suggestions).toHaveLength(1);
    expect(low.suggestions[0]).toMatchObject({
      key: 'snatch',
      suggestedMaxKg: 85,
      factor: 0.85,
      clamped: true,
    });

    const custom = calibrateWorkMaxFromLogs(
      plan,
      [calLog({ id: 'mid', actualWeightKg: 85, actualReps: 3 })], // e1RM 93.5 → 0.935 < 0.95
      { clampMin: 0.95, clampMax: 1.05 },
    );
    expect(custom.suggestions).toHaveLength(1);
    expect(custom.suggestions[0]).toMatchObject({
      suggestedMaxKg: 95,
      factor: 0.95,
      clamped: true,
    });
  });

  it('шаг 0.5 кг и отсутствие ложных изменений (<0.5 кг — не предлагаем)', () => {
    const plan = calPlan();
    const round = calibrateWorkMaxFromLogs(plan, [
      calLog({ id: 'r', actualWeightKg: 93, actualReps: 3 }), // e1RM 102.3 → 102.5 (шаг 0.5)
    ]);
    expect(round.suggestions).toHaveLength(1);
    expect(round.suggestions[0].suggestedMaxKg).toBe(102.5);
    expect(round.suggestions[0].factor).toBe(1.023);
    expect(round.suggestions[0].clamped).toBe(false);

    const nearPlan = calPlan({
      workMax: { snatch: 100.2 },
      inputSnapshot: {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 2,
        workMax: { snatch: 100.2 },
      },
    });
    // 97×1 → e1RM 100.23; округление до 0.5 = 100.0; |100.0 − 100.2| = 0.2 < 0.5 → пропуск.
    const near = calibrateWorkMaxFromLogs(nearPlan, [calLog({ id: 'near', actualWeightKg: 97, actualReps: 1 })]);
    expect(near.suggestions).toEqual([]);
    expect(near.warnings).toEqual([]);
  });

  it('маппинг exerciseId→workMax (алиасы + прямой ключ + слияние по ключу), неизвестный id → warning; алфавитный порядок', () => {
    const plan = calPlan({
      workMax: {
        snatch: 100,
        cleanJerk: 120,
        backSquat: 150,
        frontSquat: 120,
        deadlift: 180,
        overheadPress: 70,
        bench: 0,
      },
      inputSnapshot: {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 2,
        workMax: {
          snatch: 100,
          cleanJerk: 120,
          backSquat: 150,
          frontSquat: 120,
          deadlift: 180,
          overheadPress: 70,
          bench: 100,
        },
        userWorkMaxKeys: [],
      },
    });
    const logs = [
      calLog({ id: 'cj', exerciseId: 'clean_and_jerk', exerciseName: 'Толчок', actualWeightKg: 100, actualReps: 1 }),
      calLog({ id: 'bs1', exerciseId: 'back_squat', exerciseName: 'Присед', actualWeightKg: 130, actualReps: 1 }),
      calLog({ id: 'bs2', exerciseId: 'squat', exerciseName: 'Присед (алиас)', actualWeightKg: 120, actualReps: 1 }),
      calLog({
        id: 'fs1',
        exerciseId: 'front_squat_clean_grip',
        exerciseName: 'Фронт',
        actualWeightKg: 100,
        actualReps: 1,
      }),
      calLog({
        id: 'fs2',
        exerciseId: 'front_squat',
        exerciseName: 'Фронт классика',
        actualWeightKg: 95,
        actualReps: 1,
      }),
      calLog({ id: 'dl', exerciseId: 'deadlift', exerciseName: 'Становая', actualWeightKg: 150, actualReps: 1 }),
      calLog({ id: 'ohp', exerciseId: 'ohp', exerciseName: 'Жим', actualWeightKg: 60, actualReps: 1 }),
      calLog({ id: 'press', exerciseId: 'press', exerciseName: 'Жим (алиас)', actualWeightKg: 61, actualReps: 1 }),
      calLog({ id: 'sn', exerciseId: 'snatch', exerciseName: 'Рывок', actualWeightKg: 80, actualReps: 3 }),
      calLog({ id: 'bench', exerciseId: 'bench', exerciseName: 'Жим лёжа', actualWeightKg: 90, actualReps: 1 }),
      calLog({ id: 'unk', exerciseId: 'cable_fly', exerciseName: 'Кроссовер', actualWeightKg: 50, actualReps: 10 }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = calibrateWorkMaxFromLogs(plan, logs);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    expect(r.suggestions.map((s) => s.key)).toEqual([
      'backSquat',
      'bench',
      'cleanJerk',
      'deadlift',
      'frontSquat',
      'overheadPress',
      'snatch',
    ]);
    const byKey = new Map(r.suggestions.map((s) => [s.key, s]));
    expect(byKey.get('backSquat')).toMatchObject({
      currentMaxKg: 150,
      suggestedMaxKg: 134.5,
      clamped: false,
    });
    expect(byKey.get('backSquat')!.basis.map((b) => b.exerciseId)).toEqual(['back_squat', 'squat']);
    expect(byKey.get('frontSquat')!.basis.map((b) => b.exerciseId)).toEqual(['front_squat_clean_grip', 'front_squat']);
    expect(byKey.get('cleanJerk')!.suggestedMaxKg).toBe(103.5);
    expect(byKey.get('deadlift')!.suggestedMaxKg).toBe(155);
    expect(byKey.get('overheadPress')!.basis.map((b) => b.exerciseId)).toEqual(['press', 'ohp']);
    expect(byKey.get('overheadPress')!.suggestedMaxKg).toBe(63);
    expect(byKey.get('snatch')!.suggestedMaxKg).toBe(88);
    // Прямой ключ bench: в plan.workMax 0, берём inputSnapshot.workMax (100) → 93.
    expect(byKey.get('bench')).toMatchObject({ currentMaxKg: 100, suggestedMaxKg: 93, clamped: false });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('cable_fly');
    expect(r.warnings[0]).toContain('workMax');
  });

  it('стронг/жим: реальные id (log_press, bench_bar, yoke_walk, farmers_walk_heavy, atlas_stone_load, sandbag_load, keg_toss, car_deadlift_18, axle_press, circus_db_press, ohp_seated, axle_deadlift, deadlift_max, frame_carry, husafell_carry) → ключи workMax; applyWorkMaxSuggestions обновляет ключи и userWorkMaxKeys', () => {
    const workMax = {
      logPress: 100,
      bench: 120,
      yokeWalk: 300,
      farmersWalk: 140,
      atlasStone: 120,
      sandbagLoad: 110,
      kegToss: 90,
      carDeadlift: 220,
      axlePress: 90,
      circusDbPress: 80,
      overheadPress: 70,
      axleDeadlift: 200,
      deadlift: 180,
      frameCarry: 130,
      husafellCarry: 150,
    };
    const plan = calPlan({
      workMax,
      inputSnapshot: {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 3,
        workMax: { ...workMax },
        userWorkMaxKeys: [],
      },
    });
    const logs = [
      calLog({ id: 'lp', exerciseId: 'log_press', exerciseName: 'Лог-пресс', actualWeightKg: 100, actualReps: 1 }),
      calLog({ id: 'bb', exerciseId: 'bench_bar', exerciseName: 'Жим лёжа', actualWeightKg: 120, actualReps: 1 }),
      calLog({ id: 'yw', exerciseId: 'yoke_walk', exerciseName: 'Йок', actualWeightKg: 300, actualReps: 1 }),
      calLog({
        id: 'fw',
        exerciseId: 'farmers_walk_heavy',
        exerciseName: 'Фермер тяжёлый',
        actualWeightKg: 140,
        actualReps: 1,
      }),
      calLog({
        id: 'as',
        exerciseId: 'atlas_stone_load',
        exerciseName: 'Атлас-камень',
        actualWeightKg: 120,
        actualReps: 1,
      }),
      calLog({
        id: 'sb',
        exerciseId: 'sandbag_load',
        exerciseName: 'Загрузка мешка',
        actualWeightKg: 110,
        actualReps: 1,
      }),
      calLog({ id: 'kt', exerciseId: 'keg_toss', exerciseName: 'Бросок бочки', actualWeightKg: 90, actualReps: 1 }),
      calLog({
        id: 'cd',
        exerciseId: 'car_deadlift_18',
        exerciseName: 'Автодедлифт 18″',
        actualWeightKg: 220,
        actualReps: 1,
      }),
      calLog({ id: 'ap', exerciseId: 'axle_press', exerciseName: 'Аксель-пресс', actualWeightKg: 90, actualReps: 1 }),
      calLog({
        id: 'cdp',
        exerciseId: 'circus_db_press',
        exerciseName: 'Цирковой жим',
        actualWeightKg: 80,
        actualReps: 1,
      }),
      calLog({ id: 'ohps', exerciseId: 'ohp_seated', exerciseName: 'Жим сидя', actualWeightKg: 70, actualReps: 1 }),
      calLog({
        id: 'ad',
        exerciseId: 'axle_deadlift',
        exerciseName: 'Становая аксель',
        actualWeightKg: 200,
        actualReps: 1,
      }),
      calLog({ id: 'dm', exerciseId: 'deadlift_max', exerciseName: 'Тяга макс', actualWeightKg: 180, actualReps: 1 }),
      calLog({ id: 'fc', exerciseId: 'frame_carry', exerciseName: 'Рама', actualWeightKg: 130, actualReps: 1 }),
      calLog({ id: 'hc', exerciseId: 'husafell_carry', exerciseName: 'Хусафелл', actualWeightKg: 150, actualReps: 1 }),
    ];
    const planBefore = JSON.stringify(plan);
    const r = calibrateWorkMaxFromLogs(plan, logs);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(r.warnings).toEqual([]);
    expect(r.suggestions.map((s) => s.key)).toEqual([
      'atlasStone',
      'axleDeadlift',
      'axlePress',
      'bench',
      'carDeadlift',
      'circusDbPress',
      'deadlift',
      'farmersWalk',
      'frameCarry',
      'husafellCarry',
      'kegToss',
      'logPress',
      'overheadPress',
      'sandbagLoad',
      'yokeWalk',
    ]);
    const byKey = new Map(r.suggestions.map((s) => [s.key, s]));
    expect(byKey.get('logPress')).toMatchObject({ currentMaxKg: 100, suggestedMaxKg: 103.5, clamped: false });
    expect(byKey.get('bench')!.suggestedMaxKg).toBe(124);
    expect(byKey.get('yokeWalk')!.suggestedMaxKg).toBe(310);
    expect(byKey.get('farmersWalk')!.suggestedMaxKg).toBe(144.5);
    expect(byKey.get('atlasStone')!.suggestedMaxKg).toBe(124);
    expect(byKey.get('sandbagLoad')!.suggestedMaxKg).toBe(113.5);
    expect(byKey.get('kegToss')!.suggestedMaxKg).toBe(93);
    expect(byKey.get('carDeadlift')!.suggestedMaxKg).toBe(227.5);
    expect(byKey.get('axlePress')!.suggestedMaxKg).toBe(93);
    expect(byKey.get('circusDbPress')!.suggestedMaxKg).toBe(82.5);
    expect(byKey.get('overheadPress')!.suggestedMaxKg).toBe(72.5);
    expect(byKey.get('axleDeadlift')!.suggestedMaxKg).toBe(206.5);
    expect(byKey.get('deadlift')!.suggestedMaxKg).toBe(186);
    expect(byKey.get('frameCarry')!.suggestedMaxKg).toBe(134.5);
    expect(byKey.get('husafellCarry')!.suggestedMaxKg).toBe(155);
    // В basis остаётся исходный id (видно, по какому факту предложение).
    expect(byKey.get('logPress')!.basis[0]).toMatchObject({ exerciseId: 'log_press', weightKg: 100, reps: 1 });
    expect(byKey.get('farmersWalk')!.basis[0]).toMatchObject({ exerciseId: 'farmers_walk_heavy' });
    expect(byKey.get('overheadPress')!.basis[0]).toMatchObject({ exerciseId: 'ohp_seated' });
    expect(byKey.get('deadlift')!.basis[0]).toMatchObject({ exerciseId: 'deadlift_max' });

    const applied = applyWorkMaxSuggestions(plan, r.suggestions);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(applied).not.toBe(plan);
    expect(applied.workMax.logPress).toBe(103.5);
    expect(applied.workMax.bench).toBe(124);
    expect(applied.workMax.yokeWalk).toBe(310);
    expect(applied.workMax.farmersWalk).toBe(144.5);
    expect(applied.workMax.atlasStone).toBe(124);
    expect(applied.workMax.sandbagLoad).toBe(113.5);
    expect(applied.workMax.kegToss).toBe(93);
    expect(applied.workMax.carDeadlift).toBe(227.5);
    expect(applied.workMax.axlePress).toBe(93);
    expect(applied.workMax.circusDbPress).toBe(82.5);
    expect(applied.workMax.overheadPress).toBe(72.5);
    expect(applied.workMax.axleDeadlift).toBe(206.5);
    expect(applied.workMax.deadlift).toBe(186);
    expect(applied.workMax.frameCarry).toBe(134.5);
    expect(applied.workMax.husafellCarry).toBe(155);
    expect(applied.inputSnapshot!.workMax.logPress).toBe(103.5);
    expect(applied.inputSnapshot!.workMax.yokeWalk).toBe(310);
    expect(applied.inputSnapshot!.userWorkMaxKeys).toEqual(r.suggestions.map((s) => s.key));
  });

  it('маппинг алиасов ТА/стронга: все id ведут к реальным ключам StrengthSportWorkMax (свой ПМ 100 → 103.5)', () => {
    const cases: Array<[string, string]> = [
      // рывок
      ['snatch', 'snatch'],
      ['hang_snatch', 'snatch'],
      ['power_snatch', 'snatch'],
      ['high_hang_snatch', 'snatch'],
      ['muscle_snatch', 'snatch'],
      ['deficit_snatch', 'snatch'],
      ['block_snatch', 'snatch'],
      ['pause_snatch', 'snatch'],
      ['snatch_balance', 'snatch'],
      ['snatch_pull', 'snatch'],
      ['overhead_squat_v2', 'snatch'],
      // толчок
      ['clean_and_jerk', 'cleanJerk'],
      ['hang_clean', 'cleanJerk'],
      ['power_clean', 'cleanJerk'],
      ['muscle_clean', 'cleanJerk'],
      ['deficit_clean', 'cleanJerk'],
      ['block_clean', 'cleanJerk'],
      ['low_block_clean', 'cleanJerk'],
      ['pause_clean', 'cleanJerk'],
      ['clean_pull', 'cleanJerk'],
      ['power_jerk', 'cleanJerk'],
      ['push_jerk', 'cleanJerk'],
      ['split_jerk', 'cleanJerk'],
      ['pause_jerk', 'cleanJerk'],
      ['behind_neck_jerk', 'cleanJerk'],
      ['jerk_dip', 'cleanJerk'],
      ['jerk_recovery', 'cleanJerk'],
      // приседы
      ['back_squat', 'backSquat'],
      ['squat', 'backSquat'],
      ['hack_squat', 'backSquat'],
      ['pause_squat', 'backSquat'],
      ['tempo_squat', 'backSquat'],
      ['front_squat', 'frontSquat'],
      ['front_squat_clean_grip', 'frontSquat'],
      // тяги
      ['deadlift', 'deadlift'],
      ['sumo_dl', 'deadlift'],
      ['rdl', 'deadlift'],
      ['deficit_pull', 'deadlift'],
      ['pause_pull', 'deadlift'],
      ['deadlift_max', 'deadlift'],
      ['axle_deadlift', 'axleDeadlift'],
      ['car_deadlift_18', 'carDeadlift'],
      ['car_deadlift_side', 'carDeadlift'],
      // жимы
      ['bench_bar', 'bench'],
      ['ohp', 'overheadPress'],
      ['press', 'overheadPress'],
      ['ohp_seated', 'overheadPress'],
      ['push_press', 'overheadPress'],
      ['db_press', 'overheadPress'],
      ['pin_press', 'overheadPress'],
      ['log_press', 'logPress'],
      ['axle_press', 'axlePress'],
      ['viking_press', 'axlePress'],
      ['circus_db_press', 'circusDbPress'],
      ['circus_db_medley', 'circusDbPress'],
      // стронгмен
      ['yoke_walk', 'yokeWalk'],
      ['farmers_walk_heavy', 'farmersWalk'],
      ['frame_carry', 'frameCarry'],
      ['husafell_carry', 'husafellCarry'],
      ['atlas_stone_load', 'atlasStone'],
      ['atlas_stone_over_bar', 'atlasStone'],
      ['natural_stone_shoulder', 'atlasStone'],
      ['stone_lift', 'atlasStone'],
      ['sandbag_load', 'sandbagLoad'],
      ['sandbag_over_bar', 'sandbagLoad'],
      ['sandbag_shoulder', 'sandbagLoad'],
      ['keg_toss', 'kegToss'],
      ['keg_over_bar', 'kegToss'],
      ['keg_load', 'kegToss'],
      ['sandbag_toss', 'kegToss'],
      ['tire_flip', 'tire'],
      ['sled_push_sprint', 'sled'],
      ['sled_drag', 'sled'],
      ['sled_push', 'sled'],
    ];
    for (const [exerciseId, key] of cases) {
      const plan = calPlan({ workMax: { [key]: 100 } });
      const r = calibrateWorkMaxFromLogs(plan, [
        calLog({ id: `case-${exerciseId}`, exerciseId, exerciseName: exerciseId, actualWeightKg: 100, actualReps: 1 }),
      ]);
      expect(r.warnings, exerciseId).toEqual([]);
      expect(r.suggestions, exerciseId).toHaveLength(1);
      expect(r.suggestions[0].key, exerciseId).toBe(key);
      expect(r.suggestions[0].currentMaxKg, exerciseId).toBe(100);
      expect(r.suggestions[0].suggestedMaxKg, exerciseId).toBe(103.5);
      expect(r.suggestions[0].basis[0].exerciseId, exerciseId).toBe(exerciseId);
    }
  });

  it('id без ключа workMax (изоляция/аксессуар/переноска без поля) и неизвестный id → warning и пропуск', () => {
    const plan = calPlan();
    for (const id of ['lateral_raise', 'face_pull', 'conan_wheel', 'truck_pull', 'unknown_custom_lift']) {
      const r = calibrateWorkMaxFromLogs(plan, [
        calLog({ id: `unk-${id}`, exerciseId: id, exerciseName: id, actualWeightKg: 80, actualReps: 3 }),
      ]);
      expect(r.suggestions, id).toEqual([]);
      expect(
        r.warnings.some((w) => w.includes(id) && w.includes('workMax')),
        id,
      ).toBe(true);
    }
    // Прототипные имена не считаются алиасами (защита от __proto__/constructor).
    const proto = calibrateWorkMaxFromLogs(plan, [
      calLog({ id: 'proto', exerciseId: '__proto__', exerciseName: '__proto__', actualWeightKg: 80, actualReps: 3 }),
    ]);
    expect(proto.suggestions).toEqual([]);
    expect(proto.warnings.some((w) => w.includes('__proto__'))).toBe(true);
  });

  it('нулевой/отсутствующий текущий ПМ → warning и пропуск; пустой/чужой журнал → warning без suggestions', () => {
    const zeroPlan = calPlan({
      workMax: { snatch: 0 },
      inputSnapshot: {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 2,
        workMax: {},
      },
    });
    const zero = calibrateWorkMaxFromLogs(zeroPlan, [calLog({ id: 'z', actualWeightKg: 80, actualReps: 3 })]);
    expect(zero.suggestions).toEqual([]);
    expect(zero.warnings.some((w) => w.includes('snatch') && w.includes('ПМ'))).toBe(true);

    const empty = calibrateWorkMaxFromLogs(calPlan(), []);
    expect(empty.suggestions).toEqual([]);
    expect(empty.warnings.length).toBeGreaterThan(0);
    expect(empty.warnings[0]).toContain('журнал');
    expect(empty.note).toContain('применить явно');

    const foreign = calibrateWorkMaxFromLogs(calPlan(), [
      calLog({ planId: 'other', actualWeightKg: 80, actualReps: 3 }),
    ]);
    expect(foreign.suggestions).toEqual([]);
    expect(foreign.warnings.some((w) => w.includes('журнал'))).toBe(true);
  });

  it('applyWorkMaxSuggestions: клон, workMax + snapshot.workMax + дедуп userWorkMaxKeys, недели не тронуты', () => {
    const plan = calPlan();
    const logs = [
      calLog({ id: 'sn', exerciseId: 'snatch', exerciseName: 'Рывок', actualWeightKg: 90, actualReps: 3 }),
      calLog({ id: 'bs', exerciseId: 'back_squat', exerciseName: 'Присед', actualWeightKg: 130, actualReps: 1 }),
    ];
    const suggestions = calibrateWorkMaxFromLogs(plan, logs).suggestions;
    expect(suggestions.map((s) => s.key)).toEqual(['backSquat', 'snatch']);
    const planBefore = JSON.stringify(plan);
    const result = applyWorkMaxSuggestions(plan, suggestions);

    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(result).not.toBe(plan);
    expect(result.workMax.backSquat).toBe(134.5);
    expect(result.workMax.snatch).toBe(99);
    expect(result.inputSnapshot!.workMax.backSquat).toBe(134.5);
    expect(result.inputSnapshot!.workMax.snatch).toBe(99);
    expect(result.inputSnapshot!.userWorkMaxKeys).toEqual(['snatch', 'backSquat']);
    // Веса недель не пересчитываются (ответственность replan/ручной правки).
    expect(result.weeksData).toEqual(plan.weeksData);
    expect(JSON.stringify(result.weeksData)).toBe(JSON.stringify(plan.weeksData));
  });

  it('applyWorkMaxSuggestions: пустой список → клон без изменений; невалидные пропускаются; создаёт snapshot-поля', () => {
    const plan = calPlan();
    const emptyClone = applyWorkMaxSuggestions(plan, []);
    expect(emptyClone).not.toBe(plan);
    expect(emptyClone).toEqual(plan);

    const bad = [
      { key: 'snatch', suggestedMaxKg: Number.NaN },
      { key: 'backSquat', suggestedMaxKg: 0 },
      { key: 'frontSquat', suggestedMaxKg: -10 },
      { key: '', suggestedMaxKg: 99 },
      { key: '__proto__', suggestedMaxKg: 99 },
    ] as unknown as CalibrationSuggestionSS[];
    const badResult = applyWorkMaxSuggestions(plan, bad);
    expect(badResult).toEqual(plan);
    expect((badResult.workMax as any).snatch).toBe(100);
    expect(({} as any).polluted).toBeUndefined();

    // inputSnapshot без workMax/userWorkMaxKeys → создаются.
    const barePlan = calPlan({
      inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 2, daysPerWeek: 2 },
    });
    const bare = applyWorkMaxSuggestions(barePlan, [
      { key: 'snatch', currentMaxKg: 100, suggestedMaxKg: 99, factor: 0.99, clamped: false, basis: [] },
    ]);
    expect(bare.workMax.snatch).toBe(99);
    expect(bare.inputSnapshot!.workMax.snatch).toBe(99);
    expect(bare.inputSnapshot!.userWorkMaxKeys).toEqual(['snatch']);

    // inputSnapshot отсутствует → создаётся минимальный с workMax/userWorkMaxKeys.
    const noSnap = calPlan({ inputSnapshot: undefined });
    const created = applyWorkMaxSuggestions(noSnap, [
      { key: 'snatch', currentMaxKg: 100, suggestedMaxKg: 99, factor: 0.99, clamped: false, basis: [] },
    ]);
    expect(created.workMax.snatch).toBe(99);
    expect(created.inputSnapshot!.workMax.snatch).toBe(99);
    expect(created.inputSnapshot!.userWorkMaxKeys).toEqual(['snatch']);
  });
});

describe('wave15: замкнутый цикл (свод советов)', () => {
  it('advisories sessionLogAnalytics → items/blockers/canScaleUp; volume_drop — info без блокировки; вход не мутирован', () => {
    const plan = loopPlan();
    const logs: SSessionSetLog[] = [
      // 6 промахов snatch (pct 80) → backoff_snatch.
      ...Array.from({ length: 6 }, (_, i) =>
        loopLog({
          id: `sn-${i}`,
          setIndex: i,
          exerciseId: 'snatch',
          exerciseName: 'Рывок',
          made: false,
          missedReps: 1,
          actualWeightKg: 50,
          actualReps: 1,
          ts: NOW - 2 * DAY,
        }),
      ),
      // 4 попытки cleanJerk в зоне ≥90%, 1/4 made → top_band.
      ...[true, false, false, false].map((made, i) =>
        loopLog({
          id: `cj-${i}`,
          setIndex: i,
          exerciseId: 'cleanJerk',
          exerciseName: 'Толчок',
          made,
          missedReps: made ? 0 : 1,
          actualWeightKg: 50,
          actualReps: 1,
          targetWeightKg: 95,
          ts: NOW - 2 * DAY,
        }),
      ),
      // Прошлая неделя: объём 1000 кг против 500 кг за 7д → volume_drop.
      loopLog({
        id: 'sq-prev',
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        setIndex: 0,
        made: true,
        targetWeightKg: 200,
        targetReps: 5,
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 10 * DAY,
      }),
    ];
    const analytics = sessionLogAnalytics(plan, logs, { nowMs: NOW });
    expect(analytics.advisories.map((a) => a.id)).toEqual(['backoff_snatch', 'top_band', 'volume_drop']);

    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const report = buildClosedLoopAdvice(plan, logs, { nowMs: NOW });
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    expect(report.items.map((i) => i.id)).toEqual(['backoff_snatch', 'top_band', 'volume_drop']);
    expect(report.items[0]).toMatchObject({
      id: 'backoff_snatch',
      kind: 'warn',
      action: 'replan',
      text: analytics.advisories[0].text,
    });
    expect(report.items[1]).toMatchObject({
      id: 'top_band',
      kind: 'warn',
      action: 'technique',
      text: analytics.advisories[1].text,
    });
    expect(report.items[2]).toMatchObject({
      id: 'volume_drop',
      kind: 'info',
      text: analytics.advisories[2].text,
    });
    expect(report.items[2].action).toBeUndefined();
    expect(report.blockers).toEqual(['backoff_snatch', 'top_band']);
    expect(report.canScaleUp).toBe(false);
    expect(report.note).toContain('РКИ в ТА нет');
    expect(report.note).toContain('не медрекомендация');
    expect(report.note).toContain('решение за пользователем/тренером');
    expect(buildClosedLoopAdvice(plan, logs, { nowMs: NOW })).toEqual(report);
  });

  it('только volume_drop → info, blockers пуст, canScaleUp=true', () => {
    const plan = loopPlan();
    const logs: SSessionSetLog[] = [
      loopLog({
        id: 'recent',
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        setIndex: 0,
        made: true,
        actualWeightKg: 20,
        actualReps: 1,
        ts: NOW - 1 * DAY,
      }),
      loopLog({
        id: 'prev',
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        setIndex: 1,
        made: true,
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 10 * DAY,
      }),
    ];
    const analytics = sessionLogAnalytics(plan, logs, { nowMs: NOW });
    expect(analytics.advisories.map((a) => a.id)).toEqual(['volume_drop']);
    const report = buildClosedLoopAdvice(plan, logs, { nowMs: NOW });
    expect(report.items).toHaveLength(1);
    expect(report.items[0]).toMatchObject({ id: 'volume_drop', kind: 'info', text: analytics.advisories[0].text });
    expect(report.items[0].action).toBeUndefined();
    expect(report.blockers).toEqual([]);
    expect(report.canScaleUp).toBe(true);
  });

  it('чек-ин: порог существующего scoreCheckin (score <= 2) → warn/deload и блокировка scale-up; выше порога — нет', () => {
    const plan = loopPlan();
    const low = buildClosedLoopAdvice(plan, [], { checkinScore: 2 });
    // scoreCheckin: 2 ≤ 2 → suggestDeload; пустой журнал не даёт log-advices, но чек-ин — сигнал.
    expect(low.items).toHaveLength(1);
    expect(low.items[0].id).toBe('checkin_deload');
    expect(low.items[0].kind).toBe('warn');
    expect(low.items[0].action).toBe('deload');
    expect(low.items[0].text).toContain('чек-ин');
    expect(low.items[0].text).toContain('2/5');
    expect(low.items[0].text).toContain('рассмотрите разгрузку');
    expect(low.blockers).toEqual(['checkin_deload']);
    expect(low.canScaleUp).toBe(false);
    expect(low.note).toContain('журнала пока нет');

    for (const score of [2.5, 3, 5]) {
      const ok = buildClosedLoopAdvice(plan, [], { checkinScore: score });
      expect(ok.items).toEqual([]);
      expect(ok.blockers).toEqual([]);
      expect(ok.canScaleUp).toBe(true);
    }
    const nullScore = buildClosedLoopAdvice(plan, [], { checkinScore: null });
    expect(nullScore.items).toEqual([]);
    expect(nullScore.canScaleUp).toBe(true);

    // Хороший журнал (без advisories), но низкий чек-ин → блокирует scale-up.
    const goodLogs = [loopLog({ id: 'ok', made: true, actualWeightKg: 80, actualReps: 1, ts: NOW - 1 * DAY })];
    const good = buildClosedLoopAdvice(plan, goodLogs, { nowMs: NOW, checkinScore: 4 });
    expect(good.items).toEqual([]);
    expect(good.canScaleUp).toBe(true);
    expect(good.note).toContain('не медрекомендация');
    const lowWithGoodLogs = buildClosedLoopAdvice(plan, goodLogs, { nowMs: NOW, checkinScore: 1 });
    expect(lowWithGoodLogs.items.map((i) => i.id)).toEqual(['checkin_deload']);
    expect(lowWithGoodLogs.blockers).toEqual(['checkin_deload']);
    expect(lowWithGoodLogs.canScaleUp).toBe(false);
  });

  it('пустой журнал без чек-ина → items [], canScaleUp=true, note о пустом журнале; вход не мутирован', () => {
    const plan = loopPlan();
    const logs: SSessionSetLog[] = [];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const report = buildClosedLoopAdvice(plan, logs);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    expect(report.items).toEqual([]);
    expect(report.blockers).toEqual([]);
    expect(report.canScaleUp).toBe(true);
    expect(report.note).toContain('журнала пока нет — сигналов нет');
    expect(report.note).toContain('не медрекомендация');
    expect(report.note).toContain('решение за пользователем/тренером');
  });
});
