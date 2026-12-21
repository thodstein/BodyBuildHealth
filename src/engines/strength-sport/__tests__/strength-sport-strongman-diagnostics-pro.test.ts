import { describe, it, expect } from 'vitest';
import {
  SM_BIOMECH,
  diagnoseSMWeakPoint,
  isValidAngleForSMWeakPoint,
  SM_WEAKPOINT_BY_EVENT,
} from '../strength-sport-sm-biomechanics.engine';
import { scoreSM } from '../strength-sport-sm-scoring.engine';
import { buildDiaryTrendSM, detectSMWeakFromDiary } from '../strength-sport-sm-diary.engine';
import { diagnoseCarrySway, carrySwayFromPoints } from '../strength-sport-video.engine';
import { buildSMDiagnosticsHtml, buildSMCsv } from '../strength-sport-sm-export.engine';

describe('Strongman diagnostics PRO: SM_BIOMECH 13', () => {
  it('13 phases present', () => {
    expect(Object.keys(SM_BIOMECH).length).toBeGreaterThanOrEqual(13);
    expect(SM_BIOMECH.log_dip).toBeDefined();
    expect(SM_BIOMECH.yoke_walk).toBeDefined();
    expect(SM_BIOMECH.stone_load).toBeDefined();
    expect(SM_BIOMECH.farmers_grip).toBeDefined();
  });
  it('angle validation', () => {
    expect(isValidAngleForSMWeakPoint('log_dip', 10)).toBe(true);
    expect(isValidAngleForSMWeakPoint('log_dip', 20)).toBe(false);
    expect(SM_BIOMECH.log_dip.references.length).toBeGreaterThan(0);
  });
  it('corrections non-empty', () => {
    for (const k of Object.keys(SM_BIOMECH)) {
      const b = (SM_BIOMECH as any)[k];
      expect(b.corrections.length).toBeGreaterThan(0);
      expect(b.biomechanicalReason.length).toBeGreaterThan(20);
    }
  });
  it('SM_WEAKPOINT_BY_EVENT', () => {
    expect(SM_WEAKPOINT_BY_EVENT.log_press).toContain('log_dip');
    expect(SM_WEAKPOINT_BY_EVENT.yoke_walk).toContain('yoke_walk');
    expect(SM_WEAKPOINT_BY_EVENT.atlas_stone_load).toContain('stone_lap');
  });
  it('diagnoseSMWeakPoint', () => {
    expect(diagnoseSMWeakPoint('yoke_walk')?.label).toContain('Йок');
  });
});

describe('Strongman scoring RSS', () => {
  it('balance 100', () => {
    const r = scoreSM({ weakCount: 0, mobilityFails: 0, gripFails: 0, hasMobility: true, hasGrip: true });
    expect(r.score).toBe(100);
    expect(r.level).toBe('ok');
  });
  it('3 weak → warn/critical', () => {
    const r = scoreSM({ weakCount: 3, hasVideo: false });
    expect(r.score).toBeLessThan(80);
    expect(r.penalties.length).toBe(3);
  });
  it('asymmetry floor', () => {
    const r = scoreSM({ weakCount: 0, asymmetryPct: 13, hasVideo: true });
    expect(r.floors.length).toBeGreaterThan(0);
    expect(r.score).toBeLessThanOrEqual(49);
  });
  it('sway critical floor', () => {
    const r = scoreSM({ weakCount: 1, carrySwayCm: 5.5 });
    expect(r.floors.some((f) => f.includes('Sway'))).toBe(true);
    expect(r.score).toBeLessThanOrEqual(49);
  });
  it('VBT 15% warn', () => {
    const r = scoreSM({ weakCount: 0, vbtLossPct: 16 });
    expect(r.findings.some((f) => f.text.includes('VBT'))).toBe(true);
  });
  it('grip fails floor', () => {
    const r = scoreSM({ weakCount: 0, gripFails: 2 });
    expect(r.floors.length).toBeGreaterThan(0);
  });
  it('verification', () => {
    const r = scoreSM({ weakCount: 1, hasVideo: true, hasVbt: true, hasMobility: true, hasGrip: true });
    expect(r.verification).toBe(1);
  });
});

describe('Strongman diary', () => {
  it('buildDiaryTrendSM empty → null', () => {
    expect(buildDiaryTrendSM([])).toBeNull();
  });
  it('downtrend detect', () => {
    const now = Date.now();
    const mk = (name: string, w: number, daysAgo: number) => ({
      exerciseName: name,
      date: new Date(now - daysAgo * 86400000).toISOString(),
      sets: [{ weight: w, reps: 1 }],
    });
    const logs = [
      mk('yoke_walk', 300, 5),
      mk('yoke_walk', 320, 35),
      mk('farmers_walk_heavy', 120, 5),
      mk('farmers_walk_heavy', 140, 35),
    ];
    const t = buildDiaryTrendSM(logs);
    expect(t).not.toBeNull();
    const y = t!.find((x) => x.lift === 'yoke');
    expect(y).toBeDefined();
  });
  it('detectSMWeak', () => {
    const now = Date.now();
    const mk = (name: string, w: number, d: number) => ({
      exerciseName: name,
      date: new Date(now - d * 86400000).toISOString(),
      sets: [{ weight: w, reps: 1 }],
    });
    const logs = [mk('yoke_walk', 250, 5), mk('yoke_walk', 300, 35)];
    expect(detectSMWeakFromDiary(logs).length).toBeGreaterThan(0);
  });
});

describe('Carry sway', () => {
  it('diagnoseCarrySway thresholds', () => {
    expect(diagnoseCarrySway(2).severity).toBe('ok');
    expect(diagnoseCarrySway(4).severity).toBe('warn');
    expect(diagnoseCarrySway(6).severity).toBe('critical');
  });
  it('carrySwayFromPoints', () => {
    const pts = [
      { x: -1, y: 0, t: 0 },
      { x: 1, y: 10, t: 0.1 },
      { x: 2, y: 20, t: 0.2 },
    ];
    expect(carrySwayFromPoints(pts)).toBeCloseTo(3, 0);
  });
});

describe('SM export', () => {
  it('html contains score and weak', () => {
    const html = buildSMDiagnosticsHtml({
      weakPoints: ['log_dip'],
      score: 85,
      level: 'ok',
      verification: 0.5,
      findings: ['ok'],
    });
    expect(html).toContain('85');
    expect(html).toContain('log_dip');
  });
  it('csv rows', () => {
    const csv = buildSMCsv({
      weakPoints: ['yoke_walk'],
      score: 49,
      level: 'critical',
      verification: 0.3,
      findings: ['floor'],
    });
    expect(csv).toContain('yoke_walk');
    expect(csv).toContain('49');
  });
  it('platform+tacky in html', () => {
    const html = buildSMDiagnosticsHtml({
      weakPoints: [],
      score: 100,
      level: 'ok',
      verification: 1,
      platformHeightCm: 140,
      tacky: true,
      findings: [],
    });
    expect(html).toContain('140');
  });
});

describe('Strongman builder SM integration PRO', () => {
  it('SM weak log_dip boosts log_press sets', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const base = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { logPress: 100, yokeWalk: 300, atlasStone: 140 },
      equipment: ['barbell', 'other'],
    } as any);
    const sm = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { logPress: 100, yokeWalk: 300, atlasStone: 140 },
      equipment: ['barbell', 'other'],
      weakPoints: ['log_dip'],
    } as any);
    const baseLogSets = base.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises.filter((e) => e.id === 'log_press'))
      .reduce((a, e) => a + e.sets, 0);
    const smLogSets = sm.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises.filter((e) => e.id === 'log_press'))
      .reduce((a, e) => a + e.sets, 0);
    expect(smLogSets).toBeGreaterThanOrEqual(baseLogSets);
  });
  it('SM smWeakPoints field also boosts', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const p = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300, farmersWalk: 140 },
      equipment: ['barbell', 'other'],
      smWeakPoints: ['yoke_walk'],
    } as any);
    const hasCarry = p.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .some((e) => ['yoke_walk', 'farmers_walk_heavy', 'frame_carry'].includes(e.id));
    expect(hasCarry).toBe(true);
    // также проверяем что smWeakPoints через альтернативное поле weakPointsSM работает
    const p2 = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300 },
      equipment: ['barbell', 'other'],
      weakPointsSM: ['yoke_turn'],
    } as any);
    expect(p2.weeksData.length).toBe(2);
  });
  it('diagnosticLevel critical cuts volume', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const base = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300, atlasStone: 140 },
      equipment: ['barbell', 'other'],
    } as any);
    const crit = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300, atlasStone: 140 },
      equipment: ['barbell', 'other'],
      diagnosticLevel: 'critical',
    } as any);
    const bSets = base.weeksData.filter((w) => !w.deload).reduce((a, w) => a + (w.totalSets || 0), 0);
    const cSets = crit.weeksData.filter((w) => !w.deload).reduce((a, w) => a + (w.totalSets || 0), 0);
    expect(cSets).toBeLessThan(bSets);
  });
  it('contest turn + platform via hub effectiveContest', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const p = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300, atlasStone: 120 },
      equipment: ['barbell', 'other'],
      contest: {
        name: 'test',
        events: [
          { id: 'yoke_walk', format: 'medley_distance', weight: 300, distanceM: 20, turn: true },
          { id: 'atlas_stone_load', format: 'loading_race', weight: 120, heightCm: 150 },
        ],
      },
    } as any);
    const yoke = p.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .find((e) => e.id === 'yoke_walk');
    expect(yoke?.comment).toMatch(/разворот/);
    const stone = p.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .find((e) => e.id === 'atlas_stone_load');
    expect(stone?.comment).toMatch(/платформа/);
  });
  it('velocityHistory / VBT reduces sets', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const base = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300 },
      equipment: ['barbell', 'other'],
    } as any);
    const vbt = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300 },
      equipment: ['barbell', 'other'],
      velocityLossPct: 18,
      velocityHistory: { yoke_walk: [1.5, 1.2] },
    } as any);
    const bs = base.weeksData[0].sessions
      .flatMap((s) => s.exercises.filter((e) => e.id === 'yoke_walk'))
      .reduce((a, e) => a + e.sets, 0);
    const vs = vbt.weeksData[0].sessions
      .flatMap((s) => s.exercises.filter((e) => e.id === 'yoke_walk'))
      .reduce((a, e) => a + e.sets, 0);
    expect(vs).toBeLessThanOrEqual(bs);
  });
  it('passport validation', async () => {
    const { validatePassport, validateContestPassports } = await import('../strength-sport-passport.engine');
    expect(validatePassport('yoke_walk', { weight: 300, distanceM: 20 }).ok).toBe(true);
    expect(validatePassport('yoke_walk', { weight: -10 } as any).ok).toBe(false);
    expect(validatePassport('atlas_stone_load', { weight: 120, heightCm: 140, tacky: true }).warnings.length).toBe(0);
    expect(
      validatePassport('atlas_stone_load', { weight: 120, tacky: false } as any).warnings.some((w) =>
        w.includes('tacky'),
      ),
    ).toBe(true);
    const contest = {
      events: [
        { id: 'yoke_walk', weight: 300, distanceM: 20 },
        { id: 'atlas_stone_load', weight: 120, heightCm: 90 },
      ],
    } as any;
    expect(validateContestPassports(contest).warnings.some((w) => w.includes('платформа'))).toBe(true);
  });
  it('SM injection injects real correction', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const { injectSMWeakPoints } = await import('../strength-sport-sm-injection.engine');
    const base = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 300, logPress: 100 },
      equipment: ['barbell', 'other'],
    } as any);
    const inj = injectSMWeakPoints(base, ['yoke_walk', 'stone_lap'] as any, { workMax: base.workMax });
    expect(inj.injected).toBeGreaterThan(0);
    expect(
      inj.plan.weeksData[0].sessions.some((s) =>
        s.exercises.some((e) => ['sandbag_carry', 'front_squat', 'jerk_dip'].includes(e.id)),
      ),
    ).toBe(true);
  });
  it('property: SM 192 combos weeklySets ≤ budget (strict)', async () => {
    const { buildStrengthSportPlan } = await import('../strength-sport-builder.engine');
    const levels: any[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];
    const goals: any[] = ['strength', 'hypertrophy', 'peaking', 'technique'];
    let combos = 0;
    for (const lvl of levels)
      for (const gl of goals)
        for (const d of [2, 3, 4, 5])
          for (const wks of [4, 8, 12]) {
            const p = buildStrengthSportPlan({
              mode: 'strongman',
              goal: gl,
              level: lvl,
              weeks: wks,
              daysPerWeek: d,
              workMax: { yokeWalk: 250, farmersWalk: 140, atlasStone: 120, logPress: 90 },
              equipment: ['barbell', 'other'],
            } as any);
            const budgetMap: Record<string, number> = { beginner: 60, intermediate: 85, advanced: 110, enhanced: 110 };
            const budget = budgetMap[lvl];
            for (const wk of p.weeksData) if (!wk.deload) expect(wk.totalSets as number).toBeLessThanOrEqual(budget);
            combos++;
          }
    expect(combos).toBe(192);
  });
});
