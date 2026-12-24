/**
 * ss-wave14-io-cloud-misc.test.ts — волна 14 (P2/P3 из TA-PLANNER-PRO-HARDENING-2026-12 §4):
 * 1) convertPlanWeights конвертирует ВСЕ весовые кг-поля плана/снапшота (roundtrip kg→lb→kg),
 *    exportPlanJson('lb') → importPlanJson возвращает кг без двойной конвертации;
 * 2) SS_CLOUD_SYNC_KEYS — полный список ключей данных зоны ТА/стронга без sync-meta/дублей,
 *    syncStrengthSportToCloud передаёт его в touchKvKeys и сохраняет статусы queued/unavailable.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const cloudState = vi.hoisted(() => ({
  enabled: false,
  configured: true,
  status: 'off' as string | undefined,
  touched: [] as string[][],
}));

vi.mock('../../../core/cloud-kv', () => ({
  isKvSyncEnabled: () => cloudState.enabled,
  getKvSyncState: () => (cloudState.status === undefined ? null : { status: cloudState.status }),
  isKvCloudConfigured: () => cloudState.configured,
  touchKvKeys: (keys: string[]) => {
    cloudState.touched.push(keys);
  },
}));

import { kgToLb, convertPlanWeights, exportPlanJson, importPlanJson } from '../strength-sport-plan-io.engine';
import { SS_CLOUD_SYNC_KEYS, syncStrengthSportToCloud } from '../strength-sport-storage';
import type { StrengthSportPlan } from '../strength-sport.types';

function makeMeetPlan(): any {
  return {
    strategy: 'balanced',
    snatch: {
      opener: 80,
      second: 85,
      third: 90,
      target: 90,
      warmup: [
        { pct: 0.5, weight: 40, reps: 3 },
        { pct: 0.75, weight: 60, reps: 2 },
      ],
    },
    cleanJerk: {
      opener: 100,
      second: 105,
      third: 110,
      target: 110,
      warmup: [
        { pct: 0.5, weight: 50, reps: 3 },
        { pct: 0.75, weight: 75, reps: 2 },
      ],
    },
    total: 200,
    sinclair: 300.5,
  };
}

function makeRichPlan(): StrengthSportPlan {
  const plan: any = {
    id: 'wave14-plan',
    mode: 'hybrid',
    goal: 'peaking',
    level: 'intermediate',
    weeks: 1,
    patternId: 'wave14',
    workMax: { snatch: 100, cleanJerk: 125, backSquat: 180, yokeWalk: 300 },
    rationale: [],
    validation: { ok: true, warnings: [], errors: [] },
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        taper: false,
        totalSets: 2,
        totalTonnage: 1000,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'event_day',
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
                reps: '3x3',
                rir: 2,
                weight: 80,
                workSets: [{ reps: 3, rir: 2, weight: 80, pct: 80 }],
                warmupSets: [{ reps: 3, rir: 4, weight: 40, pct: 40 }],
              },
            ],
          },
        ],
      },
    ],
    inputSnapshot: {
      mode: 'hybrid',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 3,
      bodyweight: 80,
      leanMass: 68,
      workMax: { snatch: 100, cleanJerk: 125 },
      wlCategoryKg: 89,
      entryTotalKg: 220,
      weightCutKg: 4,
      weightCutProtocolSS: {
        targetLossKg: 4,
        weeksOut: 6,
        startWeightKg: 82,
        targetWeightKg: 78,
        waterMode: 'stable',
        sodiumMode: 'stable',
        carbMode: 'stable',
        fiberGPerDay: 10,
        orsSodiumMmolPerDl: 65,
      },
      weightCutProtocol: {
        targetLossKg: 3,
        weeksOut: 5,
        startWeightKg: 80,
        targetWeightKg: 77,
        waterMode: 'stable',
        sodiumMode: 'stable',
        carbMode: 'stable',
      },
      contest: {
        name: 'Test Contest',
        date: '2027-01-01',
        events: [
          {
            id: 'yoke_walk',
            format: 'medley_distance',
            weight: 300,
            distanceM: 20,
            timeCapS: 60,
            ladderWeights: [280, 300, 320],
          },
          { id: 'atlas_stone_load', format: 'ladder', ladderWeights: [100, 110, 120] },
        ],
        weightClass: '<105',
      },
      wlMeetPlan: makeMeetPlan(),
    },
    wlMeetPlan: makeMeetPlan(),
    forecast: {
      projectedMax: { snatch: 105, cleanJerk: 130 },
      totalRange: [229.5, 241.5],
      noisePct: 2.5,
      note: 'прогноз',
      source: 'source',
    },
    mockMeet: {
      strategy: 'balanced',
      week: 1,
      snatch: [95, 102, 107],
      cleanJerk: [118, 125, 130],
      total: 237,
      warnings: ['w'],
      note: 'mock',
      snatchWarmup: [{ pct: 0.5, weight: 47, reps: 3 }],
      cleanJerkWarmup: [{ pct: 0.5, weight: 59, reps: 3 }],
    },
    strongmanMock: {
      strategy: 'balanced',
      week: 1,
      events: [
        {
          id: 'yoke_walk',
          label: 'Йок',
          kind: 'carry',
          pm: 300,
          weight: 270,
          reps: 1,
          pct: 90,
          distanceM: 20,
          timeCapS: 60,
        },
        {
          id: 'log_press',
          label: 'Лог',
          kind: 'max',
          pm: 110,
          attempts: [100, 105, 112],
          weight: 112,
          pct: 102,
        },
        {
          id: 'atlas_stone_load',
          label: 'Камень',
          kind: 'ladder',
          pm: 140,
          weight: 130,
          ladder: [100, 120, 130],
          pct: 90,
        },
        {
          id: 'medley_day_1',
          label: 'Медли',
          kind: 'medley',
          medley: {
            events: [{ id: 'yoke_walk', weight: 270, distanceM: 20, timeCapS: 60 }],
            totalTimeS: 0,
            timeCapS: 0,
          },
        },
      ],
      totalLoadKg: 512,
      note: 'mock',
      warnings: [],
    },
    weightCutProtocol: {
      targetLossKg: 4,
      weeksOut: 6,
      startWeightKg: 82,
      targetWeightKg: 78,
      waterMode: 'stable',
      sodiumMode: 'stable',
      carbMode: 'stable',
    },
    ratioWarnings: [{ id: 'r', label: 'l', value: 0.8, band: [0.7, 0.9], text: 't', source: 's' }],
    volumeAudit: { weeks: [], highWeeks: [], lowWeeks: [], note: 'n' },
    inolAudit: { weeks: [], note: 'n', source: 's' },
  };
  return plan as StrengthSportPlan;
}

/** Все кг-поля rich-плана и их исходные значения (кг). */
const RICH_WEIGHT_PATHS: Array<[string, number]> = [
  ['workMax.snatch', 100],
  ['workMax.cleanJerk', 125],
  ['workMax.backSquat', 180],
  ['workMax.yokeWalk', 300],
  ['inputSnapshot.bodyweight', 80],
  ['inputSnapshot.leanMass', 68],
  ['inputSnapshot.workMax.cleanJerk', 125],
  ['inputSnapshot.wlCategoryKg', 89],
  ['inputSnapshot.entryTotalKg', 220],
  ['inputSnapshot.weightCutKg', 4],
  ['inputSnapshot.weightCutProtocolSS.targetLossKg', 4],
  ['inputSnapshot.weightCutProtocolSS.startWeightKg', 82],
  ['inputSnapshot.weightCutProtocolSS.targetWeightKg', 78],
  ['inputSnapshot.weightCutProtocol.targetLossKg', 3],
  ['inputSnapshot.weightCutProtocol.startWeightKg', 80],
  ['inputSnapshot.weightCutProtocol.targetWeightKg', 77],
  ['inputSnapshot.contest.events.0.weight', 300],
  ['inputSnapshot.contest.events.0.ladderWeights.0', 280],
  ['inputSnapshot.contest.events.0.ladderWeights.2', 320],
  ['inputSnapshot.contest.events.1.ladderWeights.1', 110],
  ['inputSnapshot.wlMeetPlan.snatch.opener', 80],
  ['inputSnapshot.wlMeetPlan.snatch.warmup.0.weight', 40],
  ['inputSnapshot.wlMeetPlan.total', 200],
  ['wlMeetPlan.snatch.opener', 80],
  ['wlMeetPlan.snatch.second', 85],
  ['wlMeetPlan.snatch.third', 90],
  ['wlMeetPlan.snatch.target', 90],
  ['wlMeetPlan.snatch.warmup.0.weight', 40],
  ['wlMeetPlan.cleanJerk.opener', 100],
  ['wlMeetPlan.cleanJerk.third', 110],
  ['wlMeetPlan.cleanJerk.warmup.0.weight', 50],
  ['wlMeetPlan.total', 200],
  ['weeksData.0.totalTonnage', 1000],
  ['weeksData.0.sessions.0.exercises.0.weight', 80],
  ['weeksData.0.sessions.0.exercises.0.workSets.0.weight', 80],
  ['weeksData.0.sessions.0.exercises.0.warmupSets.0.weight', 40],
  ['forecast.projectedMax.snatch', 105],
  ['forecast.projectedMax.cleanJerk', 130],
  ['forecast.totalRange.0', 229.5],
  ['forecast.totalRange.1', 241.5],
  ['mockMeet.snatch.0', 95],
  ['mockMeet.snatch.1', 102],
  ['mockMeet.snatch.2', 107],
  ['mockMeet.cleanJerk.0', 118],
  ['mockMeet.cleanJerk.1', 125],
  ['mockMeet.cleanJerk.2', 130],
  ['mockMeet.total', 237],
  ['mockMeet.snatchWarmup.0.weight', 47],
  ['mockMeet.cleanJerkWarmup.0.weight', 59],
  ['strongmanMock.events.0.pm', 300],
  ['strongmanMock.events.0.weight', 270],
  ['strongmanMock.events.1.pm', 110],
  ['strongmanMock.events.1.attempts.0', 100],
  ['strongmanMock.events.1.attempts.1', 105],
  ['strongmanMock.events.1.attempts.2', 112],
  ['strongmanMock.events.1.weight', 112],
  ['strongmanMock.events.2.pm', 140],
  ['strongmanMock.events.2.weight', 130],
  ['strongmanMock.events.2.ladder.0', 100],
  ['strongmanMock.events.2.ladder.1', 120],
  ['strongmanMock.events.2.ladder.2', 130],
  ['strongmanMock.events.3.medley.events.0.weight', 270],
  ['strongmanMock.totalLoadKg', 512],
  ['weightCutProtocol.targetLossKg', 4],
  ['weightCutProtocol.startWeightKg', 82],
  ['weightCutProtocol.targetWeightKg', 78],
];

function atPath(obj: any, path: string): any {
  return path.split('.').reduce((cur, key) => {
    if (cur == null) return undefined;
    const idx = Number(key);
    return Number.isInteger(idx) && String(idx) === key ? cur[idx] : cur[key];
  }, obj);
}

function expectKgPaths(plan: any, digits = 6): void {
  for (const [path, kg] of RICH_WEIGHT_PATHS) {
    expect(atPath(plan, path), path).toBeCloseTo(kg, digits);
  }
}

function expectLbPaths(plan: any): void {
  for (const [path, kg] of RICH_WEIGHT_PATHS) {
    expect(atPath(plan, path), path).toBeCloseTo(kgToLb(kg), 6);
  }
}

function expectNonWeightFields(plan: any): void {
  const ex = plan.weeksData[0].sessions[0].exercises[0];
  expect(ex.workSets[0]).toMatchObject({ reps: 3, rir: 2, pct: 80 });
  expect(ex.warmupSets[0]).toMatchObject({ reps: 3, rir: 4, pct: 40 });
  expect(ex.reps).toBe('3x3');
  expect(plan.weeksData[0].totalSets).toBe(2);
  expect(plan.wlMeetPlan.sinclair).toBe(300.5);
  expect(plan.wlMeetPlan.snatch.warmup[0]).toMatchObject({ pct: 0.5, reps: 3 });
  expect(plan.inputSnapshot.weightCutProtocolSS.weeksOut).toBe(6);
  expect(plan.inputSnapshot.weightCutProtocolSS.fiberGPerDay).toBe(10);
  expect(plan.inputSnapshot.weightCutProtocolSS.orsSodiumMmolPerDl).toBe(65);
  expect(plan.inputSnapshot.weightCutProtocolSS.waterMode).toBe('stable');
  expect(plan.inputSnapshot.contest.events[0]).toMatchObject({ distanceM: 20, timeCapS: 60 });
  expect(plan.inputSnapshot.contest.events[1].format).toBe('ladder');
  expect(plan.forecast.noisePct).toBe(2.5);
  expect(plan.mockMeet.snatchWarmup[0]).toMatchObject({ pct: 0.5, reps: 3 });
  expect(plan.strongmanMock.events[0].distanceM).toBe(20);
  expect(plan.strongmanMock.events[1].pct).toBe(102);
  expect(plan.strongmanMock.events[3].medley.events[0]).toMatchObject({ distanceM: 20, timeCapS: 60 });
  expect(plan.weightCutProtocol.weeksOut).toBe(6);
  expect(plan.ratioWarnings[0].value).toBe(0.8);
}

describe('convertPlanWeights: все весовые поля плана/снапшота', () => {
  it('kg→lb конвертирует все кг-поля, не мутирует вход и не трогает не-веса', () => {
    const plan = makeRichPlan();
    const before = JSON.stringify(plan);
    const lb = convertPlanWeights(plan, 'lb');
    expect(JSON.stringify(plan)).toBe(before);
    expect(lb).not.toBe(plan);
    expectLbPaths(lb);
    expectNonWeightFields(lb);
    // Строки/проценты/коэффициенты остались прежними.
    expect(lb.forecast!.note).toBe('прогноз');
    expect(lb.strongmanMock!.events[0].pct).toBe(90);
    expect(lb.mockMeet!.note).toBe('mock');
  });

  it('двойной проход kg→lb→kg восстанавливает все конвертируемые числа', () => {
    const plan = makeRichPlan();
    const before = JSON.stringify(plan);
    const back = convertPlanWeights(convertPlanWeights(plan, 'lb'), 'kg');
    expect(JSON.stringify(plan)).toBe(before);
    expectKgPaths(back, 6);
    expectNonWeightFields(back);
  });

  it('undefined/нечисловые веса и null-блоки остаются как есть (без NaN/throw)', () => {
    const plan = makeRichPlan();
    const weird: any = {
      ...plan,
      workMax: { snatch: 100, cleanJerk: undefined, backSquat: 'нет' },
      forecast: { ...(plan as any).forecast, projectedMax: { snatch: 105, cleanJerk: 'x' }, totalRange: [229.5, null] },
      mockMeet: null,
      strongmanMock: null,
      inputSnapshot: {
        ...plan.inputSnapshot,
        leanMass: undefined,
        weightCutKg: undefined,
        weightCutProtocolSS: null,
        weightCutProtocol: 'bad',
        contest: null,
        wlMeetPlan: null,
      },
    };
    const out: any = convertPlanWeights(weird, 'lb');
    expect(out.workMax.snatch).toBeCloseTo(kgToLb(100), 6);
    expect(out.workMax.cleanJerk).toBeUndefined();
    expect(out.workMax.backSquat).toBe('нет');
    expect(out.forecast.projectedMax.snatch).toBeCloseTo(kgToLb(105), 6);
    expect(out.forecast.projectedMax.cleanJerk).toBe('x');
    expect(out.forecast.totalRange[0]).toBeCloseTo(kgToLb(229.5), 6);
    expect(out.forecast.totalRange[1]).toBeNull();
    expect(out.mockMeet).toBeNull();
    expect(out.strongmanMock).toBeNull();
    expect(out.inputSnapshot.leanMass).toBeUndefined();
    expect(out.inputSnapshot.weightCutKg).toBeUndefined();
    expect(out.inputSnapshot.weightCutProtocolSS).toBeNull();
    expect(out.inputSnapshot.weightCutProtocol).toBe('bad');
    expect(out.inputSnapshot.contest).toBeNull();
    expect(out.inputSnapshot.wlMeetPlan).toBeNull();

    // Нечисловой leanMass не превращается в NaN/число и остаётся как есть.
    const weirdStr: any = convertPlanWeights(
      { ...plan, inputSnapshot: { ...plan.inputSnapshot, leanMass: 'много' } } as unknown as StrengthSportPlan,
      'lb',
    );
    expect(weirdStr.inputSnapshot.leanMass).toBe('много');
    expect(weirdStr.inputSnapshot.bodyweight).toBeCloseTo(kgToLb(80), 6);
  });
});

describe('exportPlanJson(unit=lb) → importPlanJson: возврат в кг без двойной конвертации', () => {
  it('экспорт пишет lb во все весовые поля, импорт возвращает исходные кг', () => {
    const plan = makeRichPlan();
    const before = JSON.stringify(plan);
    const raw = exportPlanJson(plan, { unit: 'lb', exportedAt: '2026-12-18T00:00:00.000Z' });
    expect(JSON.stringify(plan)).toBe(before);
    const payload = JSON.parse(raw);
    expect(payload.unit).toBe('lb');
    expect(payload.plan.workMax.snatch).toBeCloseTo(kgToLb(100), 4);
    expect(payload.plan.weeksData[0].totalTonnage).toBeCloseTo(kgToLb(1000), 4);
    expect(payload.plan.forecast.projectedMax.snatch).toBeCloseTo(kgToLb(105), 4);
    expect(payload.plan.forecast.totalRange[0]).toBeCloseTo(kgToLb(229.5), 4);
    expect(payload.plan.mockMeet.snatch[0]).toBeCloseTo(kgToLb(95), 4);
    expect(payload.plan.mockMeet.total).toBeCloseTo(kgToLb(237), 4);
    expect(payload.plan.strongmanMock.totalLoadKg).toBeCloseTo(kgToLb(512), 4);
    expect(payload.plan.strongmanMock.events[1].attempts[2]).toBeCloseTo(kgToLb(112), 4);
    expect(payload.plan.inputSnapshot.wlCategoryKg).toBeCloseTo(kgToLb(89), 4);
    expect(payload.plan.inputSnapshot.leanMass).toBeCloseTo(kgToLb(68), 4);
    expect(payload.plan.inputSnapshot.weightCutProtocolSS.targetLossKg).toBeCloseTo(kgToLb(4), 4);
    expect(payload.plan.inputSnapshot.contest.events[0].weight).toBeCloseTo(kgToLb(300), 4);
    expect(payload.plan.inputSnapshot.wlMeetPlan.snatch.opener).toBeCloseTo(kgToLb(80), 4);
    expect(payload.plan.weightCutProtocol.targetLossKg).toBeCloseTo(kgToLb(4), 4);

    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.error);
    const back: any = res.plan;
    expectKgPaths(back, 4);
    expectNonWeightFields(back);
    // Явно: нет двойной конвертации (иначе было бы ~45.36 / ~0.45).
    expect(back.workMax.snatch).toBeCloseTo(100, 4);
    expect(back.forecast.projectedMax.snatch).toBeCloseTo(105, 4);
    expect(back.weeksData[0].totalTonnage).toBeCloseTo(1000, 4);
    expect(back.strongmanMock.totalLoadKg).toBeCloseTo(512, 4);
  });
});

describe('SS_CLOUD_SYNC_KEYS + syncStrengthSportToCloud', () => {
  const REQUIRED_KEYS = [
    'he_strength_sport_plan_v1',
    'he_strength_sport_plans_v1',
    'he_strength_annual_v1',
    'he_ta_annual_sync_v1',
    'he_sm_annual_sync_v1',
    'he_lv_profile_ss_v1',
    'he_lv_sm_v1',
    'he_hrv_log',
    'he_grip_profile_v1',
    'he_vbt_ss_v1',
    'he_ss_checkin_v1',
    'he_ss_pro_weightclass',
    'he_ss_pro_rpecap',
    'he_ss_pro_grip',
    'he_ss_pro_block',
    'he_ss_pro_autodeload',
    'he_ss_pro_condday',
    'he_ss_session_log_v1',
    'he_ss_event_goals_v1',
    'he_ss_meet_day_session_v1',
    'he_ss_pain_log_v1',
    'he_ss_pelvic_log_v1',
    'he_ss_attempt_log_v1',
    'he_ss_reminder_ids_v1',
    'he_ss_season_plan_v1',
    'he_ta_ohs_hist_v1',
    'he_ta_bar_tracking_v1',
    'he_ta_phase_hist_v1',
    'he_ta_progress_hist_v1',
    'he_ta_pullpower_hist_v1',
    'he_ta_lvp_calib_meta_v1',
    'he_ta_split_jerk_hist',
    'he_wl_diagnostics_hub_v1',
    'he_sm_grip_hist_v1',
    'he_sm_inject_prev_v1',
    'he_sm_ohs_hist_v1',
    'he_sm_progress_hist_v1',
    'he_sm_preferred_corr_v1',
    'he_strongman_diagnostics_hub_v1',
    'he_ss_wizard_draft_v1',
    'he_ss_wizard_state_v1',
    'he_ss_demo_ack_v1',
    'he_ss_gym_profiles_v1',
    'he_ss_annual_cycles_v1',
    'he_ss_attempts_forecast_v1',
    'he_ss_beginner_ready_v1',
    'he_ss_cycle_consent_v1',
    'he_ss_cycle_mode_v1',
    'he_ss_cycle_v1',
    'he_ss_entry_total_v1',
    'he_ss_female_screen_v1',
    'he_ss_ortho_mobility',
    'he_ss_prog_hash_v1',
    'he_ss_season_gpp',
    'he_ss_season_trans',
    'he_strength_sport_plan_prev_v1',
    'he_last_strength_program',
    'he_strength_sport_mode',
    'he_strength_nutrition_payload',
  ];

  beforeEach(() => {
    cloudState.enabled = false;
    cloudState.configured = true;
    cloudState.status = 'off';
    cloudState.touched.length = 0;
  });

  it('константа содержит все ключи зоны, без дублей и без sync-meta/migrated-флага', () => {
    const keys = [...SS_CLOUD_SYNC_KEYS];
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of REQUIRED_KEYS) expect(keys, key).toContain(key);
    for (const key of keys) {
      expect(key, key).not.toContain('migrated_v3');
      expect(key.startsWith('he_'), key).toBe(true);
    }
    // Годовые overlay-ключи ТА/стронга — данные (их читают loadTAAnnualOverlay/loadSMAnnualOverlay).
    expect(keys).toContain('he_ta_annual_sync_v1');
    expect(keys).toContain('he_sm_annual_sync_v1');
    // Вспомогательная сводка he_strength_annual_sync_v1 никем не читается — sync-meta, не синкаем.
    expect(keys).not.toContain('he_strength_annual_sync_v1');
    expect(keys).not.toContain('he_strength_sport_migrated_v3');
  });

  it('status idle → queued: touchKvKeys получает все ключи константы', async () => {
    cloudState.status = 'idle';
    cloudState.enabled = true;
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'queued' });
    expect(cloudState.touched).toHaveLength(1);
    expect(cloudState.touched[0]).toEqual([...SS_CLOUD_SYNC_KEYS]);
    for (const key of REQUIRED_KEYS) expect(cloudState.touched[0]).toContain(key);
  });

  it('status syncing и фолбэк isKvSyncEnabled → queued', async () => {
    cloudState.status = 'syncing';
    cloudState.enabled = true;
    expect(await syncStrengthSportToCloud()).toEqual({ status: 'queued' });
    expect(cloudState.touched).toHaveLength(1);

    cloudState.touched.length = 0;
    cloudState.status = undefined;
    cloudState.enabled = true;
    expect(await syncStrengthSportToCloud()).toEqual({ status: 'queued' });
    expect(cloudState.touched).toHaveLength(1);
    expect(cloudState.touched[0]).toEqual([...SS_CLOUD_SYNC_KEYS]);
  });

  it('unavailable: no-account / not-configured / error сохраняются, touch не вызывается', async () => {
    cloudState.status = 'off';
    expect(await syncStrengthSportToCloud()).toEqual({ status: 'unavailable', reason: 'no-account' });
    expect(cloudState.touched).toHaveLength(0);

    cloudState.configured = false;
    expect(await syncStrengthSportToCloud()).toEqual({ status: 'unavailable', reason: 'not-configured' });
    expect(cloudState.touched).toHaveLength(0);

    cloudState.configured = true;
    cloudState.status = 'error';
    expect(await syncStrengthSportToCloud()).toEqual({ status: 'unavailable', reason: 'error' });
    expect(cloudState.touched).toHaveLength(0);

    cloudState.status = undefined;
    cloudState.enabled = false;
    expect(await syncStrengthSportToCloud()).toEqual({ status: 'unavailable', reason: 'no-account' });
    expect(cloudState.touched).toHaveLength(0);
  });
});
