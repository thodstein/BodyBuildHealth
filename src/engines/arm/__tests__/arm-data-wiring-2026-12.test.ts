/**
 * arm-data-wiring-2026-12.test.ts — волна 20: ранее display-only данные хаба
 * реально участвуют в сборке ARM-плана (`buildArmPlan` / `finalizeArmPlan`).
 *
 * Покрывает:
 *  1) painMonitor (arm-pain-monitor): stop/deload → разгрузка недели 1; caution/no_data — строка;
 *     ok/отсутствие — тихо;
 *  2) acwrDangerMuscles: канонизация и ×0.8 первые 2 недели (как diary-перегрузка);
 *  3) mevCalibration: нижний клэмп цели/MEV-floor/диагностики (arm-mev-calibration);
 *  4) adaptiveTaper: множители объёма/интенсивности к хвосту тейпера (arm-adaptive-taper);
 *  5) workMaxByExercise: точечный вес по exerciseId;
 *  6) effectiveArmWorkMax: порядок слияния бенчи → явный workMax → калибровка в пустые ключи.
 *
 * Все числа — из движков/практики (эвристика), не медицинские нормы; без Date.now/Math.random.
 */
import { describe, expect, it } from 'vitest';
import {
  applyArmReturnToLoadCapsToPlan,
  buildArmPlan,
  effectiveArmWorkMax,
  armMevCalibrationOverrides,
} from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { calibrateArmMevFromFact } from '../arm-mev-calibration.engine';
import type { ArmPlan } from '../arm-types';

const BASE = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'toproll',
  weeks: 8,
  workMax: { wrist_flexors: 80, grip_support: 80, pronators: 60 },
};

const make = (extra: Record<string, unknown> = {}): ArmPlan => buildArmPlan({ ...BASE, ...extra } as any);

function flatWeek(plan: ArmPlan, weekNo: number) {
  const wk = plan.weeks.find((w) => w.week === weekNo);
  return (wk?.sessions || []).flatMap((s) => s.exercises || []);
}

function weekTotalSets(plan: ArmPlan, weekNo: number): number {
  return flatWeek(plan, weekNo).reduce((a, e) => a + (Number(e.sets) || 0), 0);
}

function weekMuscleSets(plan: ArmPlan, weekNo: number, muscle: string): number {
  return flatWeek(plan, weekNo)
    .filter((e) => e.muscle === muscle)
    .reduce((a, e) => a + (Number(e.sets) || 0), 0);
}

function maxWeightInWeek(plan: ArmPlan, weekNo: number): number {
  let max = 0;
  for (const e of flatWeek(plan, weekNo))
    for (const ws of e.workSets || []) max = Math.max(max, Number(ws.weight) || 0);
  return max;
}

/** Синтетический план из одной недели/сессии для проверки MEV-floor финализатора. */
function finalizeMevFixture(sets: number, mevCalibration?: unknown, mrvByMuscle: Record<string, number> = {}): ArmPlan {
  const exercises = [
    {
      muscle: 'wrist_flexors',
      name: 'fixture_wrist_flexors',
      role: 'primary',
      character: 'тяж',
      sets,
      repsRange: [8, 12],
      rir: 2,
      workSets: Array.from({ length: sets }, () => ({ reps: 10, rir: 2, weight: 0 })),
      movementPattern: 'cupping',
    },
  ];
  const plan: any = {
    pattern: { id: 'fixture' },
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        weekMult: 1,
        sessions: [{ day: 1, weekOffset: 0, character: 'тяж', sessionTag: 'TableHeavy', exercises }],
      },
    ],
    rotationMuscleVolume: {},
    rationale: [],
    level: 'intermediate',
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
    inputSnapshot: mevCalibration ? { mevCalibration } : {},
    mrvByMuscle,
    volumeTargets: {},
  };
  return finalizeArmPlan(plan, { level: 'intermediate', tableRatio: 0 });
}

describe('волна 20 · painMonitor: вердикт движка влияет на неделю 1 и rationale', () => {
  it('stop и deload → первая неделя разгрузочная, как readiness red; baseline не тронут', () => {
    const base = make();
    expect(base.weeks[0].phase).not.toBe('deload');
    expect(base.rationale.some((l) => l.includes('Боль-монитор'))).toBe(false);

    const stop = make({ painMonitor: { nightPain: true } });
    expect(stop.weeks[0].phase).toBe('deload');
    expect(stop.weeks[0].deload).toBe(true);
    expect(weekTotalSets(stop, 1)).toBeLessThan(weekTotalSets(base, 1));
    const stopLine = stop.rationale.find((l) => l.includes('🩹 Боль-монитор'));
    expect(stopLine).toBeTruthy();
    expect(stopLine).toContain('Silbernagel');
    expect(stopLine).toContain('стоп-нагрузка');
    expect(stopLine).toContain('Неделя 1 — разгрузка');
    expect(stopLine).not.toMatch(/\b(?:stop|deload|caution|no_data)\b/);

    const deload = make({ painMonitor: { painDuring: 7 } });
    expect(deload.weeks[0].phase).toBe('deload');
    expect(deload.weeks[0].deload).toBe(true);
    expect(weekTotalSets(deload, 1)).toBeLessThan(weekTotalSets(base, 1));
    const deloadLine = deload.rationale.find((l) => l.includes('🩹 Боль-монитор'));
    expect(deloadLine).toBeTruthy();
    expect(deloadLine).toContain('разгрузка');
    expect(deloadLine).toContain('боль во время 7/10');
    expect(deloadLine).toContain('Неделя 1 — разгрузка');
    expect(deloadLine).not.toMatch(/\b(?:stop|deload|caution|no_data)\b/);
  });

  it('caution → только честная строка, недели/сеты байт-в-байт с baseline', () => {
    const base = make();
    const caution = make({ painMonitor: { painBefore: 2, painNextMorning: 3 } });
    expect(caution.weeks[0].phase).toBe(base.weeks[0].phase);
    expect(JSON.stringify(caution.weeks)).toBe(JSON.stringify(base.weeks));
    const line = caution.rationale.find((l) => l.includes('🩹 Боль-монитор'));
    expect(line).toBeTruthy();
    expect(line).toContain('осторожно');
    expect(line).toContain('Изменений в плане нет');
    expect(line).not.toContain('Неделя 1 — разгрузка');
    expect(line).not.toMatch(/\b(?:stop|deload|caution|no_data)\b/);
  });

  it('ok — тихо (без строки); no_data при переданном объекте — честная строка; отсутствие — без изменений', () => {
    const base = make();
    const ok = make({ painMonitor: { painBefore: 2, painDuring: 3, painNextMorning: 2 } });
    expect(ok.rationale.some((l) => l.includes('Боль-монитор'))).toBe(false);
    expect(JSON.stringify(ok.weeks)).toBe(JSON.stringify(base.weeks));

    const noData = make({ painMonitor: {} });
    const ndLine = noData.rationale.find((l) => l.includes('🩹 Боль-монитор'));
    expect(ndLine).toBeTruthy();
    expect(ndLine).toContain('нет данных');
    expect(JSON.stringify(noData.weeks)).toBe(JSON.stringify(base.weeks));

    expect(base.rationale.some((l) => l.includes('Боль-монитор'))).toBe(false);
  });

  it('короткий план (<3 нед) не получает разгрузку, строка честно говорит об этом', () => {
    const short = make({ weeks: 2, painMonitor: { nightPain: true } });
    expect(short.weeks[0].phase).not.toBe('deload');
    const line = short.rationale.find((l) => l.includes('🩹 Боль-монитор'));
    expect(line).toBeTruthy();
    expect(line).toContain('План короче 3 нед');
  });

  it('независим от readiness red: обе строки, одна разгрузка недели 1, без дубля строки', () => {
    const both = make({ readinessStatus: 'red', painMonitor: { nightPain: true } });
    expect(both.weeks[0].phase).toBe('deload');
    expect(both.rationale.filter((l) => l.includes('🩹 Боль-монитор')).length).toBe(1);
    expect(both.rationale.filter((l) => l.includes('Готовность красная')).length).toBe(1);
  });
});

describe('волна 20 · acwrDangerMuscles: канон + ×0.8 первые 2 недели', () => {
  it('wrist_flexors: недели 1–2 меньше baseline, недели 3–4 равны; строка rationale/warning', () => {
    const base = make();
    const danger = make({ acwrDangerMuscles: ['wrist_flexors'] });

    for (const w of [1, 2]) {
      expect(weekMuscleSets(danger, w, 'wrist_flexors'), `Н${w}`).toBeLessThan(
        weekMuscleSets(base, w, 'wrist_flexors'),
      );
    }
    for (const w of [3, 4]) {
      expect(weekMuscleSets(danger, w, 'wrist_flexors'), `Н${w}`).toBe(weekMuscleSets(base, w, 'wrist_flexors'));
    }
    // Другие мышцы не затронуты.
    expect(weekMuscleSets(danger, 1, 'pronators')).toBe(weekMuscleSets(base, 1, 'pronators'));
    expect(weekMuscleSets(danger, 2, 'pronators')).toBe(weekMuscleSets(base, 2, 'pronators'));

    const line = danger.rationale.find((l) => l.includes('ACWR danger (хаб)'));
    expect(line).toBeTruthy();
    expect(line).toContain('wrist_flexors');
    expect(line).toContain('×0.8');
    expect(line).toContain('2 недели');
    expect((danger.safetyWarnings || []).join(' ')).toContain('ACWR danger по мышцам');
  });

  it('алиас biceps_short канонизируется в biceps_long; пустой/битый список — без изменений', () => {
    const base = make();
    const alias = make({ acwrDangerMuscles: ['biceps_short'] });
    expect(weekMuscleSets(alias, 1, 'biceps_long')).toBeLessThan(weekMuscleSets(base, 1, 'biceps_long'));
    const line = alias.rationale.find((l) => l.includes('ACWR danger (хаб)'));
    expect(line).toContain('[biceps_long]');
    expect(line).not.toContain('biceps_short]');

    const invalid = make({ acwrDangerMuscles: ['chest', '', 42, null] });
    expect(JSON.stringify(invalid.weeks)).toBe(JSON.stringify(base.weeks));
    expect(invalid.rationale.some((l) => l.includes('ACWR danger (хаб)'))).toBe(false);

    const empty = make({ acwrDangerMuscles: [] });
    expect(JSON.stringify(empty.weeks)).toBe(JSON.stringify(base.weeks));
    expect(empty.rationale.some((l) => l.includes('ACWR danger (хаб)'))).toBe(false);
  });
});

describe('волна 20 · mevCalibration: цель/MEV-floor/диагностика по эффективному MEV', () => {
  const raised = {
    perMuscle: [
      {
        muscle: 'wrist_flexors',
        rows: 4,
        ahead: 4,
        behind: 0,
        missed: 0,
        onTrack: 0,
        status: 'raised',
        deltaSets: 1,
        mevBase: 8,
        mevSuggested: 13,
        note: 'fixture',
      },
    ],
    summary: [],
    rationale: [],
  } as any;
  const lowered = {
    perMuscle: [
      {
        muscle: 'wrist_flexors',
        rows: 4,
        ahead: 0,
        behind: 3,
        missed: 1,
        onTrack: 0,
        status: 'lowered',
        deltaSets: -1,
        mevBase: 8,
        mevSuggested: 5,
        note: 'fixture',
      },
    ],
    summary: [],
    rationale: [],
  } as any;

  it('armMevCalibrationOverrides: канон, кламп [0; MRV], только целые конечные ≥0; битый → {}', () => {
    expect(armMevCalibrationOverrides(null, 'intermediate')).toEqual({});
    expect(armMevCalibrationOverrides({ perMuscle: [] } as any, 'intermediate')).toEqual({});
    expect(armMevCalibrationOverrides(raised, 'intermediate')).toEqual({ wrist_flexors: 13 });
    // Кламп [0; mrv=16].
    expect(
      armMevCalibrationOverrides({ perMuscle: [{ muscle: 'wrist_flexors', mevSuggested: 99 }] } as any, 'intermediate'),
    ).toEqual({ wrist_flexors: 16 });
    // Алиас канонизируется.
    expect(
      armMevCalibrationOverrides({ perMuscle: [{ muscle: 'biceps_short', mevSuggested: 7 }] } as any, 'intermediate'),
    ).toEqual({ biceps_long: 7 });
    // Битые значения/чужие мышцы пропускаются.
    expect(
      armMevCalibrationOverrides(
        {
          perMuscle: [
            { muscle: 'wrist_flexors', mevSuggested: -1 },
            { muscle: 'wrist_flexors', mevSuggested: 8.5 },
            { muscle: 'wrist_flexors', mevSuggested: '9' },
            { muscle: 'wrist_flexors', mevSuggested: null },
            { muscle: 'chest', mevSuggested: 5 },
            null,
          ],
        } as any,
        'intermediate',
      ),
    ).toEqual({});
  });

  it('билдер: raised поднимает MEV/цель, lowered хранит сниженный MEV (цель та же); absent — как раньше', () => {
    const base = make();
    const baseVt = (base.volumeTargets as any).wrist_flexors;
    expect(baseVt.mev).toBe(8);
    expect(baseVt.targetSets).toBe(11);

    const raisedPlan = make({ mevCalibration: raised });
    const raisedVt = (raisedPlan.volumeTargets as any).wrist_flexors;
    expect(raisedVt.mev).toBe(13);
    expect(raisedVt.targetSets).toBe(13);
    expect(raisedVt.targetSets).toBeGreaterThan(baseVt.targetSets);

    const loweredPlan = make({ mevCalibration: lowered });
    const loweredVt = (loweredPlan.volumeTargets as any).wrist_flexors;
    expect(loweredVt.mev).toBe(5);
    expect(loweredVt.targetSets).toBe(baseVt.targetSets);

    // Пустая/битая калибровка не меняет volumeTargets.
    const dirty = make({ mevCalibration: { perMuscle: [{ muscle: 'chest', mevSuggested: 5 }] } as any });
    expect(JSON.stringify(dirty.volumeTargets)).toBe(JSON.stringify(base.volumeTargets));
  });

  it('реальный calibrateArmMevFromFact доезжает до volumeTargets (8→9)', () => {
    const rows = [
      { muscle: 'wrist_flexors', status: 'ahead', week: 1 },
      { muscle: 'wrist_flexors', status: 'ahead', week: 2 },
    ] as any;
    const cal = calibrateArmMevFromFact(rows);
    expect(cal.perMuscle[0]?.mevSuggested).toBe(9);
    const plan = make({ mevCalibration: cal });
    expect((plan.volumeTargets as any).wrist_flexors.mev).toBe(9);
  });

  it('финализатор: ensureMevFloor и below-MEV диагностика читают inputSnapshot.mevCalibration', () => {
    const plain = finalizeMevFixture(4);
    const plainSets = weekMuscleSets(plain, 1, 'wrist_flexors');
    expect(plainSets).toBe(8); // floor = landmark MEV 8
    expect(plain.rationale.some((l) => l.startsWith('wrist_flexors:') && l.includes('ниже MEV'))).toBe(false);

    const absent = finalizeMevFixture(4, undefined);
    expect(weekMuscleSets(absent, 1, 'wrist_flexors')).toBe(plainSets);

    // Сниженный MEV 5 → floor ниже: добор только до 5 (cap упражнения 5).
    const loweredFinal = finalizeMevFixture(4, lowered);
    expect(weekMuscleSets(loweredFinal, 1, 'wrist_flexors')).toBe(5);
    expect(weekMuscleSets(loweredFinal, 1, 'wrist_flexors')).toBeLessThan(plainSets);
    expect(loweredFinal.rationale.some((l) => l.startsWith('wrist_flexors:') && l.includes('ниже MEV'))).toBe(false);

    // Поднятый MEV 13 → floor 13: добор упирается в капы (10 < 13) и диагностика честно пишет «ниже MEV».
    const raisedFinal = finalizeMevFixture(4, raised);
    expect(weekMuscleSets(raisedFinal, 1, 'wrist_flexors')).toBeGreaterThan(plainSets);
    expect(weekMuscleSets(raisedFinal, 1, 'wrist_flexors')).toBeLessThan(13);
    expect(raisedFinal.rationale.some((l) => l.startsWith('wrist_flexors:') && l.includes('ниже MEV'))).toBe(true);
  });

  it('review: калиброванный MEV клампится эффективным MRV плана — билдер и финализатор (raised + сниженный MRV)', () => {
    // Билдер: техника balanced без тех-буста, плохое восстановление → MRV < лендмарка (16).
    const raisedHigh = { perMuscle: [{ muscle: 'wrist_flexors', mevSuggested: 999 }] } as any;
    const reduced = make({
      technique: 'balanced',
      sleepHours: 4,
      stressLevel: 9,
      bodyFat: 30,
      mevCalibration: raisedHigh,
    });
    const mrv = Number(reduced.mrvByMuscle!.wrist_flexors);
    expect(mrv).toBeLessThan(16);
    const vt = (reduced.volumeTargets as any).wrist_flexors;
    expect(vt.mev).toBe(mrv);
    expect(vt.mev).toBeLessThanOrEqual(mrv);
    expect(vt.targetSets).toBeLessThanOrEqual(mrv);
    // Контроль: без сниженного восстановления MRV выше, и MEV тоже клампится эффективным MRV.
    const normal = make({ technique: 'balanced', mevCalibration: raisedHigh });
    const normalMrv = Number(normal.mrvByMuscle!.wrist_flexors);
    expect(mrv).toBeLessThan(normalMrv);
    expect((normal.volumeTargets as any).wrist_flexors.mev).toBeLessThanOrEqual(normalMrv);

    // Финализатор: ниже-MEV диагностика не ругается, если сетов ≥ эффективного (клампнутого) MEV.
    const reducedMrvFinal = finalizeMevFixture(4, raised, { wrist_flexors: 2 });
    expect(weekMuscleSets(reducedMrvFinal, 1, 'wrist_flexors')).toBe(2);
    expect(reducedMrvFinal.rationale.some((l) => l.startsWith('wrist_flexors:') && l.includes('ниже MEV'))).toBe(false);
  });
});

describe('волна 20 · adaptiveTaper: множители к хвостовому окну тейпера', () => {
  it('red + хвост [deload, peaking]: tail Н7–Н8 режется по weekMult/сетам/весу; Н1–Н6 byte-identical', () => {
    const base = make({ goal: 'peaking', readinessStatus: 'red' });
    const adaptive = make({ goal: 'peaking', readinessStatus: 'red', adaptiveTaper: true });
    expect(base.weeks[6].phase).toBe('deload');
    expect(base.weeks[7].phase).toBe('peaking');

    expect(JSON.stringify(adaptive.weeks.slice(0, 6))).toBe(JSON.stringify(base.weeks.slice(0, 6)));
    // Волна 20 (review): weekMult хранит БАЗОВЫЙ фазовый срез (0.6 делод / 0.45 пик) —
    // адаптивный объём применяется к цели отдельно, чтобы годовая классическая
    // нормализация (÷weekMult) не отменяла его; интенсивность — к весу (weekLoadMult).
    expect(adaptive.weeks[6].weekMult!).toBe(base.weeks[6].weekMult!);
    expect(adaptive.weeks[7].weekMult!).toBe(base.weeks[7].weekMult!);
    expect(adaptive.weeks[6].weekMult!).toBeCloseTo(0.6, 3);
    expect(adaptive.weeks[7].weekMult!).toBeCloseTo(0.45, 3);
    // Exact-value: адаптивный множитель объёма применён к цели поверх фазового
    // среза (weekMult хвоста остаётся базовым 0.6/0.45), интенсивность ×0.6
    // применена к весу (weekLoadMult). Числа фиксируют это поведение.
    expect(weekTotalSets(base, 7)).toBe(58);
    expect(weekTotalSets(adaptive, 7)).toBe(44);
    expect(weekTotalSets(base, 8)).toBe(51);
    expect(weekTotalSets(adaptive, 8)).toBe(32);
    expect(maxWeightInWeek(base, 7)).toBe(52);
    expect(maxWeightInWeek(adaptive, 7)).toBe(31);
    expect(maxWeightInWeek(base, 8)).toBe(48);
    expect(maxWeightInWeek(adaptive, 8)).toBe(29);

    const line = adaptive.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('практика/эвристика, не медицинская норма');
    expect(line).toContain('режим «удержание»');
    expect(line).toContain('объём ×0.5');
    expect(line).toContain('интенсивность ×0.6');
    expect(line).toContain('Н7–Н8');
    expect(line).toContain('поверх фазового среза');
    expect(line).not.toMatch(/\b(?:standard|deload|hold|extended|red|green|yellow)\b/);
    expect(base.rationale.some((l) => l.includes('Адаптивный тейпер'))).toBe(false);
  });

  it('green/standard (1/1) и adaptiveTaper:false оставляют числа байт-в-байт', () => {
    const baseGreen = make({ goal: 'peaking', readinessStatus: 'green' });
    const adaptiveGreen = make({ goal: 'peaking', readinessStatus: 'green', adaptiveTaper: true });
    expect(JSON.stringify(adaptiveGreen.weeks)).toBe(JSON.stringify(baseGreen.weeks));
    const gline = adaptiveGreen.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(gline).toBeTruthy();
    expect(gline).toContain('режим «стандартный»');
    expect(gline).toContain('объём ×1');
    expect(gline).toContain('интенсивность ×1');

    const baseRed = make({ goal: 'peaking', readinessStatus: 'red' });
    const off = make({ goal: 'peaking', readinessStatus: 'red', adaptiveTaper: false });
    expect(JSON.stringify(off.weeks)).toBe(JSON.stringify(baseRed.weeks));
    expect(off.rationale.some((l) => l.includes('Адаптивный тейпер'))).toBe(false);
  });

  it('acwrRatio 1.6 при неизвестной готовности → разгрузочный режим (×0.85/×0.95) на хвосте', () => {
    const base = make({ goal: 'peaking' });
    const adaptive = make({ goal: 'peaking', adaptiveTaper: true, acwrRatio: 1.6 });
    // weekMult — базовый фазовый срез; адаптивный объём виден в сетах хвоста.
    expect(adaptive.weeks[6].weekMult!).toBe(base.weeks[6].weekMult!);
    expect(adaptive.weeks[7].weekMult!).toBe(base.weeks[7].weekMult!);
    // ×0.85 поверх фазового среза: на Н8 (пик 0.45) разница видна в сетах; на Н7
    // (делод 0.6) целочисленное округление цели может съесть долю — проверяем сумму хвоста.
    const b7 = weekTotalSets(base, 7);
    const b8 = weekTotalSets(base, 8);
    const a7 = weekTotalSets(adaptive, 7);
    const a8 = weekTotalSets(adaptive, 8);
    expect(a7 + a8).toBeLessThan(b7 + b8);
    expect(a8).toBeLessThan(b8);
    const line = adaptive.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('режим «разгрузочный»');
    expect(line).toContain('объём ×0.85');
    expect(line).toContain('интенсивность ×0.95');
    expect(line).toContain('практика/эвристика, не медицинская норма');
  });

  it('нет хвоста тейпера → множители не применяются, числа не меняются, честная строка', () => {
    // goal hypertrophy: последняя неделя intensification → хвоста deload/peaking нет.
    const base = make({ goal: 'hypertrophy', readinessStatus: 'red' });
    const adaptive = make({ goal: 'hypertrophy', readinessStatus: 'red', adaptiveTaper: true });
    expect(JSON.stringify(adaptive.weeks)).toBe(JSON.stringify(base.weeks));
    const line = adaptive.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('хвостового окна тейпера в конце плана нет');
    expect(line).toContain('не применялись');
    expect(line).toContain('практика/эвристика, не медицинская норма');
  });

  it('weeksUntilMeet из competitionDateIso/planStartWeek: 1 нед до старта ужимает окно до последней недели хвоста', () => {
    const common = {
      goal: 'peaking',
      readinessStatus: 'red',
      planStartWeek: '2027-01-04',
      competitionDateIso: '2027-01-11',
    };
    const base = make(common);
    const adaptive = make({ ...common, adaptiveTaper: true });
    // Окно ужато с 2 до 1 нед → множители только на Н8, Н7 (deload) не тронут.
    expect(adaptive.weeks[6].weekMult!).toBe(base.weeks[6].weekMult!);
    expect(weekTotalSets(adaptive, 7)).toBe(weekTotalSets(base, 7));
    expect(weekTotalSets(adaptive, 8)).toBeLessThan(weekTotalSets(base, 8));
    const line = adaptive.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toContain('Н8 (1 нед');
    expect(line).not.toContain('Н7');
  });

  it('non-classic пресет цикла: адаптивный объём не примешивается к кривой цикла (без двойного среза)', () => {
    // tableready_12 → taperPreset tableready_deload (non-classic): хвост режет finalize-кривая.
    const cycleOnly = make({ goal: 'peaking', readinessStatus: 'red', cycleId: 'tableready_12', cycleConsent: true });
    const withAdaptive = make({
      goal: 'peaking',
      readinessStatus: 'red',
      cycleId: 'tableready_12',
      cycleConsent: true,
      adaptiveTaper: true,
    });
    expect(JSON.stringify(withAdaptive.weeks)).toBe(JSON.stringify(cycleOnly.weeks));
    const line = withAdaptive.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('хвост управляется пресетом цикла');
    expect(line).toContain('не применялись');
  });

  it('расширенный режим (green + ACWR caution): множители 1/1, в rationale — фактически применённые недели и пометка о нерасширении', () => {
    const adaptive = make({ goal: 'peaking', readinessStatus: 'green', acwrRatio: 1.4, adaptiveTaper: true });
    const line = adaptive.rationale.find((l) => l.includes('Адаптивный тейпер'));
    expect(line).toBeTruthy();
    expect(line).toContain('режим «расширенный»');
    expect(line).toContain('объём ×1');
    expect(line).toContain('интенсивность ×1');
    expect(line).toContain('окно в плане не расширяется');
    expect(line).toContain('Н7–Н8 (2 нед');
  });

  it('прошедшая дата старта не клампится в 0/1 нед: окно остаётся базовым (2 нед), обе недели хвоста режутся', () => {
    const common = {
      goal: 'peaking',
      readinessStatus: 'red',
      planStartWeek: '2027-01-04',
      competitionDateIso: '2026-12-01',
    };
    const base = make(common);
    const adaptive = make({ ...common, adaptiveTaper: true });
    expect(weekTotalSets(adaptive, 7)).toBeLessThan(weekTotalSets(base, 7));
    expect(weekTotalSets(adaptive, 8)).toBeLessThan(weekTotalSets(base, 8));
    expect(adaptive.weeks[6].weekMult!).toBe(base.weeks[6].weekMult!);
    expect(adaptive.weeks[7].weekMult!).toBe(base.weeks[7].weekMult!);
  });
});

describe('волна 20 · workMaxByExercise: точечный вес по exerciseId', () => {
  it('перекрывает базу только у выбранного упражнения; остальные веса и структура не меняются', () => {
    const plain = make();
    const target = flatWeek(plain, 1).find((e) => e.exerciseId && Number(e.workSets[0]?.weight) > 0);
    expect(target).toBeTruthy();
    const targetId = String(target!.exerciseId);
    const over = make({ workMaxByExercise: { [targetId]: 200 } });

    let targeted = 0;
    for (let wi = 0; wi < plain.weeks.length; wi++) {
      const baseWk = plain.weeks[wi];
      const overWk = over.weeks[wi];
      expect(overWk.sessions.length).toBe(baseWk.sessions.length);
      for (let si = 0; si < baseWk.sessions.length; si++) {
        const bExs = baseWk.sessions[si].exercises;
        const oExs = overWk.sessions[si].exercises;
        expect(oExs.length).toBe(bExs.length);
        for (let ei = 0; ei < bExs.length; ei++) {
          const b = bExs[ei];
          const o = oExs[ei];
          expect(o.exerciseId).toBe(b.exerciseId);
          expect(o.muscle).toBe(b.muscle);
          if (b.exerciseId === targetId) {
            targeted++;
            expect(o.workSets[0].weight, `${b.name} Н${wi + 1}`).toBeGreaterThan(Number(b.workSets[0].weight));
          } else {
            expect(
              o.workSets.map((ws) => ws.weight),
              `${b.name} Н${wi + 1}`,
            ).toEqual(b.workSets.map((ws) => ws.weight));
          }
        }
      }
    }
    expect(targeted).toBeGreaterThan(0);
  });

  it('отсутствие, пустая карта и невалидные значения (0/−10/NaN/Infinity/чужой id) — без изменений', () => {
    const plain = make();
    const target = flatWeek(plain, 1).find((e) => e.exerciseId && Number(e.workSets[0]?.weight) > 0)!;
    const id = String(target.exerciseId);
    expect(JSON.stringify(make({ workMaxByExercise: {} }).weeks)).toBe(JSON.stringify(plain.weeks));
    for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(JSON.stringify(make({ workMaxByExercise: { [id]: bad } }).weeks), `value ${String(bad)}`).toBe(
        JSON.stringify(plain.weeks),
      );
    }
    expect(JSON.stringify(make({ workMaxByExercise: { unknown_exercise_xyz: 200 } }).weeks)).toBe(
      JSON.stringify(plain.weeks),
    );
  });
});

describe('волна 20 · effectiveArmWorkMax: порядок слияния', () => {
  it('бенчи → явный workMax → калибровка только в пустые ключи; пустой/битый → {}', () => {
    const bench = { sideKg: 40, wristCurlLb: 100 };
    const benchOnly = effectiveArmWorkMax({ bench });
    expect(benchOnly.side_pressure).toBe(40);
    expect(benchOnly.wrist_flexors).toBe(45.5); // round(100×0.4536×2)/2

    const explicit = effectiveArmWorkMax({ bench, workMax: { side_pressure: 55, wrist_flexors: 70 } });
    expect(explicit.side_pressure).toBe(55);
    expect(explicit.wrist_flexors).toBe(70);

    const calibration = [
      { exercise: 'side_press', weightKg: 70, reps: 1, rir: 0 }, // side_pressure = 70
      { exercise: 'wrist_curl', weightKg: 40, reps: 6, rir: 2 }, // wrist_flexors > 0
      { exercise: 'pronation_hold', weightKg: 15, holdSec: 10 }, // pronators = 15
    ] as any;

    const calOnly = effectiveArmWorkMax({ calibration });
    expect(calOnly.side_pressure).toBe(70);
    expect(calOnly.wrist_flexors).toBeGreaterThan(0);
    expect(calOnly.pronators).toBe(15);

    // Бенч важнее калибровки там, где ключ уже есть; калибровка добивает только пустые ключи.
    const benchPlusCal = effectiveArmWorkMax({ bench, calibration });
    expect(benchPlusCal.side_pressure).toBe(40);
    expect(benchPlusCal.wrist_flexors).toBe(benchOnly.wrist_flexors);
    expect(benchPlusCal.pronators).toBe(15);

    // Явный workMax важнее и бенча, и калибровки.
    const explicitPlusCal = effectiveArmWorkMax({ workMax: { side_pressure: 55 }, calibration });
    expect(explicitPlusCal.side_pressure).toBe(55);
    expect(explicitPlusCal.pronators).toBe(15);

    expect(effectiveArmWorkMax({})).toEqual({});
    expect(effectiveArmWorkMax({ workMax: { side_pressure: -5, wrist_flexors: 0, pronators: Number.NaN } })).toEqual(
      {},
    );
    expect(effectiveArmWorkMax({ bench: {} })).toEqual({});
  });
});

describe('волна 21 · hubKg в bench (канон hub → grip_pinch)', () => {
  it('effectiveArmWorkMax: hubKg и pinchKg делят grip_pinch через min', () => {
    expect(effectiveArmWorkMax({ bench: { hubKg: 28 } }).grip_pinch).toBe(28);
    expect(effectiveArmWorkMax({ bench: { pinchKg: 35, hubKg: 28 } }).grip_pinch).toBe(28);
    expect(effectiveArmWorkMax({ bench: { pinchKg: 25, hubKg: 28 } }).grip_pinch).toBe(25);
  });
  it('buildArmPlan с bench.hubKg сохраняет bench в inputSnapshot', () => {
    const p = make({ workMax: {}, bench: { hubKg: 28 } });
    expect((p as any).inputSnapshot?.bench?.hubKg).toBe(28);
  });
});

describe('волна 20 · детерминизм с новыми входами', () => {
  it('повторная сборка с painMonitor/acwrDangerMuscles/mevCalibration/adaptiveTaper/workMaxByExercise совпадает', () => {
    const mevCalibration = {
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
          note: 'fixture',
        },
      ],
      summary: [],
      rationale: [],
    } as any;
    const input = {
      ...BASE,
      goal: 'peaking',
      readinessStatus: 'yellow',
      painMonitor: { painBefore: 2, painDuring: 3, painNextMorning: 2 },
      acwrDangerMuscles: ['wrist_flexors'],
      mevCalibration,
      adaptiveTaper: true,
      acwrRatio: 1.2,
      workMaxByExercise: { wrist_curl_bb: 120 },
    };
    const a = buildArmPlan(input as any);
    const b = buildArmPlan(input as any);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('волна 20 · review: return-to-load caps учитывают workMaxByExercise', () => {
  const RTL = {
    phase: 'isometric',
    allowed: true,
    maxLoadPct: 25,
    minRir: 3,
    maxHoldSeconds: 20,
  } as any;

  function weightsForId(plan: ArmPlan, id: string): number[] {
    const out: number[] = [];
    for (const w of plan.weeks) {
      for (const s of w.sessions || []) {
        for (const e of s.exercises || []) {
          if (String(e.exerciseId) !== id) continue;
          for (const ws of e.workSets || []) out.push(Number(ws.weight) || 0);
        }
      }
    }
    return out;
  }

  it('profile-only workMaxByExercise (мышцевой базы нет): упражнение получает потолок 25% от своего max', () => {
    const probe = make({ workMax: {} });
    const target = flatWeek(probe, 1).find(
      (e) =>
        e.exerciseId &&
        e.loadMode !== 'bodyweight' &&
        e.loadMode !== 'band' &&
        Array.isArray(e.workSets) &&
        e.workSets.length > 0,
    );
    expect(target).toBeTruthy();
    const id = String(target!.exerciseId);
    // Контроль невхолостую: без caps exercise-вес > 10 кг (25% от 40 = 10).
    const uncappedMax = Math.max(0, ...weightsForId(make({ workMax: {}, workMaxByExercise: { [id]: 40 } }), id));
    expect(uncappedMax).toBeGreaterThan(10);
    const capped = make({
      workMax: {},
      workMaxByExercise: { [id]: 40 },
      returnToLoad: RTL,
    });
    const weights = weightsForId(capped, id);
    expect(weights.length).toBeGreaterThan(0);
    expect(weights.some((w) => w > 0)).toBe(true);
    for (const w of weights) expect(w).toBeLessThanOrEqual(10);
    expect(capped.returnToLoadApplied).toEqual({ ...RTL, applied: true });

    // Финализатор переприменяет caps идемпотентно (читает workMaxByExercise из снапшота).
    const finalized = finalizeArmPlan(capped, { level: 'intermediate' } as any);
    const finWeights = weightsForId(finalized, id);
    expect(finWeights.length).toBeGreaterThan(0);
    for (const w of finWeights) expect(w).toBeLessThanOrEqual(10);
  });

  it('exercise max приоритетнее мышцевой базы: 40 → ≤10 кг, хотя мышца имеет 80', () => {
    const plain = make();
    const target = flatWeek(plain, 1).find(
      (e) => e.exerciseId && e.loadMode !== 'bodyweight' && e.loadMode !== 'band' && Number(e.workSets[0]?.weight) > 0,
    );
    expect(target).toBeTruthy();
    const id = String(target!.exerciseId);
    const muscle = String(target!.muscle);
    const plan = make({
      workMax: { [muscle]: 80 },
      workMaxByExercise: { [id]: 40 },
      returnToLoad: RTL,
    });
    const weights = weightsForId(plan, id);
    expect(weights.length).toBeGreaterThan(0);
    for (const w of weights) expect(w).toBeLessThanOrEqual(10);
  });

  it('review: bench-only снимок (workMax пуст, bench в inputSnapshot) задаёт потолок post-injection caps', () => {
    const plan = make({ workMax: {}, bench: { wristCurlLb: 100 } });
    const snap: any = (plan as any).inputSnapshot;
    expect(snap.workMax).toEqual({});
    expect(snap.bench).toEqual({ wristCurlLb: 100 });
    const ex = flatWeek(plan, 1).find(
      (e) => e.muscle === 'wrist_flexors' && e.loadMode !== 'bodyweight' && e.loadMode !== 'band',
    );
    expect(ex).toBeTruthy();
    // Эмулируем пост-builder инъекцию тяжёлого сета: 40 кг выше потолка.
    (ex as any).workSets[0].weight = 40;
    applyArmReturnToLoadCapsToPlan(plan, RTL);
    // bench wristCurlLb 100 → 45.5 кг; 25% → floor_to_0.5(11.375) = 11 кг.
    for (const ws of ex!.workSets || []) expect(Number(ws.weight)).toBeLessThanOrEqual(11);
  });
});

describe('волна 20 · review: wEstimated не врёт при per-exercise workMax', () => {
  it('profile-only workMaxByExercise снимает «вес ориентир» у целевого упражнения', () => {
    const noMax = make({ workMax: {} });
    const target = flatWeek(noMax, 1).find((e) => e.exerciseId && String(e.comment || '').includes('вес ориентир'));
    expect(target).toBeTruthy();
    const id = String(target!.exerciseId);
    const withEx = make({ workMax: {}, workMaxByExercise: { [id]: 40 } });
    const targeted = flatWeek(withEx, 1).filter((e) => String(e.exerciseId) === id);
    expect(targeted.length).toBeGreaterThan(0);
    expect(targeted.some((e) => Number(e.workSets?.[0]?.weight) > 0)).toBe(true);
    for (const e of targeted) {
      expect(String(e.comment || '')).not.toContain('вес ориентир');
    }
  });
});
