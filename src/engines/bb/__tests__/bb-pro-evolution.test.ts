/**
 * bb-pro-evolution.test.ts — Юнит- и интеграционные тесты Waves A–E:
 *  - Wave A: `bb-volume-pipeline.engine.ts` + `femaleAdjust()` интеграция в `buildBBPlan` / `convertCycleToBBPlan`
 *  - Wave B: `bb-personal-sfr.engine.ts` + `sfrOf`, `calibrateFromCompletedMesocycles`, `bb-closed-loop.engine.ts`
 *  - Wave C: `health-telemetry-bridge.ts` + персональный HRV baseline ratio в `bb-wearable.engine.ts`
 *  - Wave D: `bb-prep-checkin-visual.engine.ts` (пропорции категорий, BlazePose симметрия, тренд, persistence)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  enforceSessionWorkingSetCap,
  reapplyRampWeeklyCaps,
  runPostMutationVolumePipeline,
} from '../bb-volume-pipeline.engine';
import { convertCycleToBBPlan } from '../cycle-to-plan';
import { LMS_CYCLES } from '../../../data/lms-cycles/lms-cycle-index';
import { clearPersonalSfrStore, computeBlendedSfr, recordPersonalSfrObservation } from '../bb-personal-sfr.engine';
import { sfrOf } from '../bb-sfr-db';
import {
  calibrateFromCompletedMesocycles,
  clearMEVCalibration,
  loadMEVCalibration,
} from '../bb-mev-calibration.engine';
import {
  applyClosedLoopToRuntime,
  evaluateClosedLoopAdaptation,
  persistClosedLoopRuntime,
} from '../bb-closed-loop.engine';
import {
  computePersonalHrvBaseline,
  getHealthBridgeAvailability,
  parseWearableImportText,
  saveWearableDaily,
  syncNativeHealthTelemetry,
} from '../../../core/health-telemetry-bridge';
import { EXCLUDED_KEYS, EXCLUDED_PREFIXES } from '../../../core/cloud-kv';
import { buildBBPlan, applyLateMethodologyEnforcement, enforceMaxSessionMinutes } from '../bb-builder.engine';
import {
  buildContestPrepPrintHtml,
  buildPrepCheckinsCsv,
  buildPrepIcs,
  postShowRecoveryDiet,
  prepTrainingCompliance,
  resolveStageWeightKg,
} from '../bb-contest-prep.engine';
import { wearableRecoveryFactor } from '../bb-wearable.engine';
import {
  analyzePrepVisualCheckin,
  deletePrepVisualCheckin,
  loadPrepVisualCheckins,
  savePrepVisualCheckin,
} from '../bb-prep-checkin-visual.engine';
import { PL_RUNTIME_KEY } from '../../../core/pl-runtime-events';

beforeEach(() => {
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

afterEach(() => {
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

describe('Wave A: bb-volume-pipeline & femaleAdjust', () => {
  it('enforceSessionWorkingSetCap режет лишние сеты до потолка, не опускаясь ниже 2 и не трогая FST-7', () => {
    const plan = {
      pattern: { id: 'fullbody_3' },
      weeks: [
        {
          phase: 'accumulation',
          sessions: [
            {
              exercises: [
                { role: 'primary', sets: 6, workSets: [1, 2, 3, 4, 5, 6] },
                { role: 'accessory', optional: true, sets: 6, workSets: [1, 2, 3, 4, 5, 6] },
                {
                  role: 'accessory',
                  schemeAssignedSets: 7,
                  comment: 'FST-7 (7×10-12)',
                  sets: 7,
                  workSets: [1, 2, 3, 4, 5, 6, 7],
                },
              ],
            },
          ],
        },
      ],
    };

    const trimmed = enforceSessionWorkingSetCap(plan, 15, 'fullbody_3');
    expect(trimmed).toBe(4);
    expect(plan.weeks[0].sessions[0].exercises[1].sets).toBe(2);
    expect(plan.weeks[0].sessions[0].exercises[2].sets).toBe(7);
  });

  it('reapplyRampWeeklyCaps и runPostMutationVolumePipeline пропускают taper/peakWeek', () => {
    const calls: number[] = [];
    const plan = {
      pattern: { id: 'fullbody_3' },
      weeks: [
        { week: 1, rampCap: { chest: 12 }, sessions: [{ exercises: [{ role: 'accessory', sets: 6 }] }] },
        {
          week: 2,
          rampCap: { chest: 10 },
          peakWeek: true,
          sessions: [{ exercises: [{ role: 'accessory', sets: 6 }] }],
        },
      ],
    };
    const count = reapplyRampWeeklyCaps(plan.weeks, (sessions) => {
      calls.push(sessions.length);
    });
    expect(count).toBe(1);
    expect(calls).toHaveLength(1);

    runPostMutationVolumePipeline(plan, { maxWorkingSets: 20, patternId: 'fullbody_3' });
  });

  it('femaleAdjust интегрирован в buildBBPlan и convertCycleToBBPlan', () => {
    const male = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      sex: 'male',
      weeks: 4,
      workMax: { chest: 100, back: 100, quads: 120, hamstrings: 100, glutes: 110 },
    });
    const female = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      sex: 'female',
      weeks: 4,
      workMax: { chest: 60, back: 70, quads: 100, hamstrings: 80, glutes: 110 },
    });
    expect(female.rationale.some((l) => /femaleAdjust/i.test(l))).toBe(true);
    expect(female.mrvByMuscle!.chest).toBeGreaterThanOrEqual(male.mrvByMuscle!.chest);

    const cyc = LMS_CYCLES.find((c) => c.meta.direction === 'bodybuilding' || c.meta.weeks >= 4) ?? LMS_CYCLES[0];
    const femCyc = convertCycleToBBPlan({
      cycle: cyc,
      mode: 'adapt',
      sex: 'female',
      level: 'intermediate',
      goal: 'mass',
      workMax: { chest: 60, back: 70, quads: 100, hamstrings: 80, glutes: 110 },
    });
    expect(femCyc.weeks.length).toBeGreaterThan(0);
    expect(femCyc.validation?.valid).toBe(true);
  });
});

describe('Wave B: personal SFR, cross-meso MEV, closed-loop', () => {
  it('computeBlendedSfr / sfrOf плавно смешивает популяционный SFR с личными наблюдениями', () => {
    clearPersonalSfrStore();
    const base = sfrOf({ id: 'bench_bar', name: 'Жим штанги лёжа' });
    expect(base).toBeTypeOf('number');
    expect(computeBlendedSfr({ id: 'bench_bar' }, base)).toBe(base);

    for (let i = 0; i < 4; i++) {
      recordPersonalSfrObservation({
        exerciseKey: 'bench_bar',
        exerciseName: 'Жим штанги лёжа',
        pumpScore: 2,
        sorenessScore: 5,
        jointDiscomfort: 3,
        performanceDelta: -1,
        observedAt: `2026-12-0${i + 1}`,
      });
    }
    const afterPain = sfrOf({ id: 'bench_bar', name: 'Жим штанги лёжа' })!;
    expect(afterPain).toBeLessThan(base!);
  });

  it('calibrateFromCompletedMesocycles анализирует 2 мезоцикла и сохраняет калибровку', () => {
    clearMEVCalibration();
    const baseMs = Date.now() - 60 * 86400000;
    const sessions = Array.from({ length: 16 }, (_, idx) => {
      const d = new Date(baseMs + idx * 4 * 86400000).toISOString().slice(0, 10);
      return {
        date: d,
        exercises: [
          {
            id: 'bench_bar',
            muscle: 'chest',
            sets: Array.from({ length: 4 }, () => ({
              weightKg: 80 + idx * 1.25,
              reps: 10,
              rir: 2,
            })),
          },
          {
            id: 'pulldown',
            muscle: 'back',
            sets: Array.from({ length: 4 }, () => ({
              weightKg: 70 + idx,
              reps: 12,
              rir: 2,
            })),
          },
        ],
      };
    });

    const res = calibrateFromCompletedMesocycles(sessions, 'intermediate', { persist: true });
    expect(res.mesocyclesAnalyzed).toBeGreaterThanOrEqual(2);
    expect(res.recentSessionsAnalyzed).toBe(16);
    expect(res.confidence).toBe('high');
    expect(res.persisted).toBe(true);
    expect(res.adjustedLandmarks.chest.mev).toBeLessThan(res.adjustedLandmarks.chest.mav);
    expect(res.adjustedLandmarks.chest.mav).toBeLessThan(res.adjustedLandmarks.chest.mrv);
    expect(loadMEVCalibration()?.userMevByMuscle?.chest).toBeTypeOf('number');
  });

  it('evaluateClosedLoopAdaptation, applyClosedLoopToRuntime и persistClosedLoopRuntime работают согласованно', () => {
    const lowRecoveryReport = evaluateClosedLoopAdaptation({
      sessions: [
        {
          sessionId: 's1',
          date: '2026-12-10',
          startTime: '10:00',
          endTime: '11:00',
          durationMin: 60,
          mesocycleWeek: 1,
          focus: 'Push',
          exercises: [
            {
              exerciseId: 'incline_db',
              exerciseName: 'Жим гантелей на наклонной',
              pattern: 'horizontal_push',
              muscleGroup: 'chest',
              order: 1,
              sets: [
                { setNumber: 1, weightKg: 34, reps: 8, rpe: 10, rir: 0, plannedRir: 2, isPR: false, notes: '' },
                { setNumber: 2, weightKg: 34, reps: 7, rpe: 10, rir: 0, plannedRir: 2, isPR: false, notes: '' },
              ],
              totalVolume: 510,
              best1RM: 43,
              avgRPE: 10,
            },
          ],
          totalVolume: 510,
          totalSets: 2,
          totalReps: 15,
          avgIntensity: 10,
          prCount: 0,
          notes: '',
        },
      ],
      wearable: { morningHRV: 40, hrvBaseline: 70, sleepHours: 5.2, restingHR: 76 },
    });
    expect(lowRecoveryReport.needsAction).toBe(true);
    expect(lowRecoveryReport.recommendations.some((r) => r.kind === 'deload_trigger')).toBe(true);

    const rt = {
      track: 'bb',
      startDate: '2026-12-01',
      days: [{ label: 'Push', exercises: [{ name: 'Жим гантелей на наклонной', weight: 40, sets: 4, rir: 2 }] }],
    };
    const adapted = applyClosedLoopToRuntime(rt, lowRecoveryReport.recommendations)!;
    expect(adapted.days[0].exercises[0].weight).toBe(36);
    expect(adapted.days[0].exercises[0].sets).toBeLessThan(4);

    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify(rt));
    expect(persistClosedLoopRuntime(adapted)).toBe(true);
  });
});

describe('Wave C: health-telemetry-bridge & HRV baseline', () => {
  it('парсит CSV/JSON, вычисляет персональный HRV baseline и оценивает относительное падение HRV', () => {
    const csv = [
      'date,hrv,rhr,sleep,steps',
      '2026-12-06,74,52,8.0,9200',
      '2026-12-07,76,51,8.1,10100',
      '2026-12-08,75,53,7.9,8800',
      '2026-12-09,52,64,6.4,6000',
    ].join('\n');

    const parsed = parseWearableImportText(csv);
    expect(parsed.importedDays).toHaveLength(4);
    expect(parsed.daily?.morningHRV).toBe(52);

    for (const row of parsed.importedDays) saveWearableDaily(row, { appendHistory: true });
    const baseline = computePersonalHrvBaseline(parsed.importedDays);
    expect(baseline).toBeGreaterThanOrEqual(65);

    // Тот же абсолютный HRV=55мс: для атлета с базой 80мс (<80% от базы) — резкое падение;
    // для атлета с базой 50мс (+10% к базе) — высокий тонус.
    const dropFactor = wearableRecoveryFactor({ morningHRV: 55, hrvBaseline: 80 });
    const peakFactor = wearableRecoveryFactor({ morningHRV: 55, hrvBaseline: 50 });
    expect(dropFactor).toBeLessThan(peakFactor);
    expect(dropFactor).toBeLessThan(0.92);
    expect(peakFactor).toBeGreaterThan(1.0);
  });
});

describe('Wave D: bb-prep-checkin-visual proportions & tracker', () => {
  it('анализирует пропорции Classic Physique и Bikini, учитывает BlazePose симметрию и хранит чек-ины', () => {
    const classic = analyzePrepVisualCheckin(
      {
        id: 'c1',
        date: '2026-12-10',
        weeksOut: 6,
        weightKg: 88,
        waistCm: 80,
        shoulderCm: 118, // 1.475 < target 1.64 -> needs_focus
        thighCm: 62,
        armCm: 43,
        conditioningScore: 3,
        fullnessScore: 4,
        symmetryScore: 3,
        poseSummary: {
          pelvicDropLevel: 'notable',
          pelvicDropPct: 9.2,
          hipShiftLevel: 'none',
          valgusLevel: 'none',
        } as any,
      },
      'classic_physique',
    );
    expect(classic.weakestProportions).toContain('shoulders');
    expect(classic.weakestProportions).toContain('back');
    expect(classic.weakestProportions).toContain('glutes');
    expect(classic.coachingNotes.some((n) => /BlazePose/i.test(n))).toBe(true);

    const bikini = analyzePrepVisualCheckin(
      {
        id: 'b1',
        date: '2026-12-03',
        weeksOut: 8,
        weightKg: 57,
        waistCm: 68,
        hipCm: 92, // WHR = 0.74 > 0.67 * 1.10 -> needs_focus
        shoulderCm: 98,
        conditioningScore: 4,
        fullnessScore: 4,
        symmetryScore: 5,
      },
      'bikini',
    );
    expect(bikini.weakestProportions).toContain('glutes');
    expect(bikini.recommendedSpecTargets).toContain('glutes');

    savePrepVisualCheckin({
      id: 'b1',
      date: '2026-12-03',
      weeksOut: 8,
      weightKg: 57,
      conditioningScore: 4,
      fullnessScore: 4,
      symmetryScore: 5,
    });
    expect(loadPrepVisualCheckins()).toHaveLength(1);
    deletePrepVisualCheckin('b1');
    expect(loadPrepVisualCheckins()).toHaveLength(0);
  });
});

describe('Waves H–I: native Health plugins, cloud sync eligibility & modular re-exports', () => {
  it('syncNativeHealthTelemetry читает HealthConnect (readRecords) и CapacitorHealthkit (queryHKitSampleType)', async () => {
    const prevCap = (window as any).Capacitor;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        Plugins: {
          HealthConnect: {
            readRecords: async ({ type }: { type: string }) => {
              if (type === 'HeartRateVariabilityRmssd') return { records: [{ heartRateVariabilityMillis: 67 }] };
              if (type === 'RestingHeartRate') return { records: [{ beatsPerMinute: 55 }] };
              if (type === 'SleepSession') {
                return { records: [{ startTime: '2026-12-11T23:00:00Z', endTime: '2026-12-12T07:00:00Z' }] };
              }
              if (type === 'Steps') return { records: [{ count: 8400 }] };
              return { records: [] };
            },
          },
        },
      };
      const hc = await syncNativeHealthTelemetry();
      expect(hc.ok).toBe(true);
      expect(hc.source).toBe('health_connect');
      expect(hc.data?.morningHRV).toBe(67);
      expect(hc.data?.restingHR).toBe(55);
      expect(hc.data?.sleepHours).toBe(8);
      expect(hc.data?.steps).toBe(8400);

      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: {
          CapacitorHealthkit: {
            queryHKitSampleType: async ({ sampleName }: { sampleName: string }) => {
              if (sampleName === 'heartRateVariabilitySDNN') return { resultData: [{ quantity: 72 }] };
              if (sampleName === 'restingHeartRate') return { resultData: [{ quantity: 52 }] };
              if (sampleName === 'sleepAnalysis') return { resultData: [{ duration: 7.5 }] };
              if (sampleName === 'stepCount') return { resultData: [{ quantity: 9100 }] };
              return { resultData: [] };
            },
          },
        },
      };
      const hk = await syncNativeHealthTelemetry();
      expect(hk.ok).toBe(true);
      expect(hk.source).toBe('apple_health');
      expect(hk.data?.morningHRV).toBe(72);
      expect(hk.data?.sleepHours).toBe(7.5);
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }
  });

  it('новые ключи he_* совместимы с cloud-kv и реэкспорты Wave I работают', () => {
    const newKeys = [
      'he_bb_personal_sfr_v1',
      'he_wearable_history_v1',
      'he_wearable_daily',
      'he_bb_prep_visual_checkins_v1',
    ];
    for (const k of newKeys) {
      expect(k.startsWith('he_')).toBe(true);
      expect(EXCLUDED_KEYS.has(k)).toBe(false);
      expect(EXCLUDED_PREFIXES.some((p) => k.startsWith(p))).toBe(false);
    }

    const plan = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      weeks: 4,
      workMax: { chest: 100, back: 100, quads: 120, hamstrings: 100 },
    });
    expect(typeof applyLateMethodologyEnforcement(plan, 'smh_lengthened')).toBe('boolean');
    expect(typeof enforceMaxSessionMinutes(plan, 60, 'smh_lengthened')).toBe('boolean');

    const csv = buildPrepCheckinsCsv([{ week: 1, date: '2026-12-01', weightAvg: 80, waistCm: 76 }]);
    expect(csv).toContain('weightAvg');
    const ics = buildPrepIcs({
      id: 'p1',
      showDate: '2026-12-30',
      category: 'classic_physique',
      sex: 'male',
      phases: [],
    } as any);
    expect(ics).toContain('BEGIN:VCALENDAR');
  });

  it('Wave L & Wave N: Capacitor.isPluginAvailable(Health) + readSamples и пост-шоу реэкспорты', async () => {
    const prevCap = (window as any).Capacitor;
    let authCalled = false;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        isPluginAvailable: (name: string) => name === 'Health',
        Plugins: {
          Health: {
            requestAuthorization: async (opts: { read?: string[] }) => {
              authCalled = Array.isArray(opts.read) && opts.read.includes('heartRateVariability');
              return { readAuthorized: opts.read ?? [] };
            },
            readSamples: async ({ dataType }: { dataType: string }) => {
              if (dataType === 'heartRateVariability') return { samples: [{ value: 68 }] };
              if (dataType === 'restingHeartRate') return { samples: [{ value: 53 }] };
              if (dataType === 'sleep') return { samples: [{ value: 450 }] };
              if (dataType === 'steps') return { samples: [{ value: 9300 }] };
              return { samples: [] };
            },
          },
        },
      };
      const avail = getHealthBridgeAvailability();
      expect(avail.available).toBe(true);
      expect(avail.pluginName).toBe('Health');

      const res = await syncNativeHealthTelemetry();
      expect(authCalled).toBe(true);
      expect(res.ok).toBe(true);
      expect(res.source).toBe('health_connect');
      expect(res.data?.morningHRV).toBe(68);
      expect(res.data?.restingHR).toBe(53);
      expect(res.data?.sleepHours).toBe(7.5);
      expect(res.data?.steps).toBe(9300);
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }

    expect(typeof resolveStageWeightKg).toBe('function');
    expect(typeof postShowRecoveryDiet).toBe('function');
    expect(typeof prepTrainingCompliance).toBe('function');
    expect(typeof buildContestPrepPrintHtml).toBe('function');
  });

  it('syncNativeHealthTelemetry: Huawei Health в readSamples → source huawei_health, значения распарсены', async () => {
    const prevCap = (window as any).Capacitor;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        isPluginAvailable: (name: string) => name === 'Health',
        Plugins: {
          Health: {
            requestAuthorization: async () => ({ readAuthorized: [] }),
            readSamples: async ({ dataType }: { dataType: string }) => {
              const huaweiMeta = {
                sourceName: 'Huawei Health',
                sourceId: 'com.huawei.health',
                deviceType: 'watch',
              };
              if (dataType === 'heartRateVariability') return { samples: [{ value: 64, ...huaweiMeta }] };
              if (dataType === 'restingHeartRate') return { samples: [{ value: 52, ...huaweiMeta }] };
              if (dataType === 'sleep') return { samples: [{ value: 420, ...huaweiMeta }] };
              if (dataType === 'steps') return { samples: [{ value: 8100, ...huaweiMeta }] };
              return { samples: [] };
            },
          },
        },
      };
      const res = await syncNativeHealthTelemetry();
      expect(res.ok).toBe(true);
      expect(res.source).toBe('huawei_health');
      expect(res.data?.source).toBe('huawei_health');
      expect(res.data?.morningHRV).toBe(64);
      expect(res.data?.restingHR).toBe(52);
      expect(res.data?.sleepHours).toBe(7);
      expect(res.data?.steps).toBe(8100);
      expect(res.message).toContain('Huawei Health');
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }
  });

  it('syncNativeHealthTelemetry: legacy readRecords с Huawei (sourceName / metadata) → huawei_health', async () => {
    const prevCap = (window as any).Capacitor;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        Plugins: {
          HealthConnect: {
            readRecords: async ({ type }: { type: string }) => {
              // Не- Huawei источники для HRV/сна: единственное доказательство Huawei —
              // вложенный metadata.manufacturer у RHR (иначе тест маскирует ветку metadata).
              if (type === 'HeartRateVariabilityRmssd')
                return {
                  records: [
                    {
                      heartRateVariabilityMillis: 66,
                      sourceName: 'Garmin Connect',
                      sourceId: 'com.garmin.android.apps.connectmobile',
                    },
                  ],
                };
              if (type === 'RestingHeartRate')
                return { records: [{ beatsPerMinute: 56, metadata: { manufacturer: 'HUAWEI' } }] };
              if (type === 'SleepSession') {
                return {
                  records: [
                    {
                      startTime: '2026-12-11T23:00:00Z',
                      endTime: '2026-12-12T07:00:00Z',
                      sourceName: 'Sleep App',
                      sourceId: 'com.example.sleep',
                    },
                  ],
                };
              }
              if (type === 'Steps') return { records: [{ count: 7000, sourceId: 'com.android.healthconnect' }] };
              return { records: [] };
            },
          },
        },
      };
      const res = await syncNativeHealthTelemetry();
      expect(res.ok).toBe(true);
      expect(res.source).toBe('huawei_health');
      expect(res.data?.source).toBe('huawei_health');
      expect(res.data?.morningHRV).toBe(66);
      expect(res.data?.restingHR).toBe(56);
      expect(res.data?.sleepHours).toBe(8);
      expect(res.data?.steps).toBe(7000);
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }
  });

  it('syncNativeHealthTelemetry: Huawei-телефон с чужим sourceId не красит данные как huawei_health', async () => {
    const prevCap = (window as any).Capacitor;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        isPluginAvailable: (name: string) => name === 'Health',
        Plugins: {
          Health: {
            requestAuthorization: async () => ({ readAuthorized: [] }),
            readSamples: async ({ dataType }: { dataType: string }) => {
              // Плагин подставляет в sourceName производителя+модель (HUAWEI …),
              // но dataOrigin/sourceId — чужое приложение.
              const foreignOnHuaweiPhone = {
                sourceName: 'HUAWEI WATCH 4',
                sourceId: 'com.garmin.android.apps.connectmobile',
                deviceType: 'watch',
              };
              if (dataType === 'heartRateVariability') return { samples: [{ value: 62, ...foreignOnHuaweiPhone }] };
              if (dataType === 'restingHeartRate') return { samples: [{ value: 54, ...foreignOnHuaweiPhone }] };
              if (dataType === 'sleep') return { samples: [{ value: 450, ...foreignOnHuaweiPhone }] };
              if (dataType === 'steps') return { samples: [{ value: 6100, ...foreignOnHuaweiPhone }] };
              return { samples: [] };
            },
          },
        },
      };
      const res = await syncNativeHealthTelemetry();
      expect(res.ok).toBe(true);
      expect(res.source).toBe('health_connect');
      expect(res.data?.source).toBe('health_connect');
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }
  });

  it('syncNativeHealthTelemetry: iOS + Huawei-метаданные всё равно apple_health', async () => {
    const prevCap = (window as any).Capacitor;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        isPluginAvailable: (name: string) => name === 'Health',
        Plugins: {
          Health: {
            requestAuthorization: async () => ({ readAuthorized: [] }),
            readSamples: async ({ dataType }: { dataType: string }) => {
              const huaweiMeta = { sourceName: 'Huawei Health', sourceId: 'com.huawei.health' };
              if (dataType === 'heartRateVariability') return { samples: [{ value: 71, ...huaweiMeta }] };
              if (dataType === 'restingHeartRate') return { samples: [{ value: 52, ...huaweiMeta }] };
              if (dataType === 'sleep') return { samples: [{ value: 420, ...huaweiMeta }] };
              if (dataType === 'steps') return { samples: [{ value: 8800, ...huaweiMeta }] };
              return { samples: [] };
            },
          },
        },
      };
      const res = await syncNativeHealthTelemetry();
      expect(res.ok).toBe(true);
      expect(res.source).toBe('apple_health');
      expect(res.data?.source).toBe('apple_health');
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }
  });

  it('syncNativeHealthTelemetry: deviceType "watch" без Huawei-метаданных остаётся health_connect', async () => {
    const prevCap = (window as any).Capacitor;
    try {
      (window as any).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        isPluginAvailable: (name: string) => name === 'Health',
        Plugins: {
          Health: {
            requestAuthorization: async () => ({ readAuthorized: [] }),
            readSamples: async ({ dataType }: { dataType: string }) => {
              if (dataType === 'heartRateVariability') return { samples: [{ value: 61, deviceType: 'watch' }] };
              if (dataType === 'restingHeartRate')
                return { samples: [{ value: 54, sourceName: 'Garmin Connect', deviceType: 'watch' }] };
              if (dataType === 'sleep') return { samples: [{ value: 450, deviceType: 'watch' }] };
              if (dataType === 'steps') return { samples: [{ value: 6000, deviceType: 'watch' }] };
              return { samples: [] };
            },
          },
        },
      };
      const res = await syncNativeHealthTelemetry();
      expect(res.ok).toBe(true);
      expect(res.source).toBe('health_connect');
      expect(res.data?.source).toBe('health_connect');
      expect(res.data?.restingHR).toBe(54);
    } finally {
      if (prevCap === undefined) delete (window as any).Capacitor;
      else (window as any).Capacitor = prevCap;
    }
  });
});
