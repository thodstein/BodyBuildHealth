import { describe, expect, it } from 'vitest';
import {
  analyzeReps,
  cameraAngleFromPlaneView,
  getVideoAnalysisProfile,
  identifyVideoContext,
  locateRepAtTime,
  VIDEO_ANALYSIS_PROFILES,
  VIDEO_ANALYSIS_PROFILES_NOTE,
  type AnalyzeRepsInput,
  type RepAnalysisFrameLike,
  type RepVbtRepLike,
} from '../cv-rep-analysis';
import { analyzeVideoSamples, applyManualCorrectionWithFrames, resetCvPipelineCaches } from '../cv-pipeline';
import { generateSquatTrack } from '../synthetic-tracks';
import { getExerciseBySlug } from '../exercises';
import { defaultAnthropometry } from '../anthropometry';

const CYRILLIC = /[А-Яа-яЁё]/;

function rep(overrides: Partial<RepVbtRepLike> & { startMs: number; bottomMs: number; endMs: number }): RepVbtRepLike {
  return { mcvMps: 0.7, pcvMps: 1, romCm: 30, pauseBottomMs: 300, ...overrides };
}

/** Кадр телеметрии с углом локтя/корпусом/тазом (структурный минимум CvTelemetryFrame). */
function frame(
  tMs: number,
  elbow: number | null,
  trunk: number | null,
  hipX?: number | null,
  hipY?: number | null,
): RepAnalysisFrameLike {
  return {
    tMs,
    angles: elbow == null ? undefined : { ELBOW: elbow },
    trunkFromVerticalDeg: trunk,
    ...(hipX !== undefined ? { hipXCm: hipX } : {}),
    ...(hipY !== undefined ? { hipYCm: hipY } : {}),
  };
}

/** Два «хороших» повтора T-Bar Row (все правила pass; у последнего squeeze не измерим → na). */
function goodTwoReps(): AnalyzeRepsInput {
  const reps: RepVbtRepLike[] = [
    rep({ startMs: 0, bottomMs: 1600, endMs: 2400, pauseBottomMs: 300, mcvMps: 0.7, pcvMps: 1.0, romCm: 30 }),
    rep({ startMs: 2800, bottomMs: 4400, endMs: 5200, pauseBottomMs: 300, mcvMps: 0.65, pcvMps: 0.8, romCm: 30 }),
  ];
  const frames: RepAnalysisFrameLike[] = [
    // rep 0: lower [0..1600], stretch [1300..1600], pull [1600..2400], squeeze [2400..2800)
    frame(0, 150, 20, 0, 0),
    frame(1300, 152, 21, 0.5, 0.5),
    frame(1600, 150, 22, 1, 0.5),
    frame(2000, 110, 21, 0.5, 0.5),
    frame(2400, 70, 20, 0, 0),
    frame(2600, 68, 20, 0, 0),
    // rep 1: lower [2800..4400], stretch [4100..4400], pull [4400..5200], squeeze [5200..5200] (0 мс)
    frame(2800, 150, 20, 0, 0),
    frame(4100, 152, 21, 0.5, 0.5),
    frame(4400, 150, 22, 1, 0.5),
    frame(4800, 110, 21, 0.5, 0.5),
    frame(5200, 70, 20, 0, 0),
  ];
  return { vbt: { reps }, frames, profileId: 't_bar_row', exerciseSlug: 't_bar_row', planeView: 'SAGITTAL' };
}

/** Два повтора с провалом lowering 0.5 с (остальные правила pass). */
function lowLoweringTwoReps(): AnalyzeRepsInput {
  const reps: RepVbtRepLike[] = [
    rep({ startMs: 1000, bottomMs: 1500, endMs: 2200, pauseBottomMs: 100, mcvMps: 0.7, pcvMps: 1.0, romCm: 30 }),
    rep({ startMs: 2600, bottomMs: 3100, endMs: 3900, pauseBottomMs: 100, mcvMps: 0.7, pcvMps: 0.9, romCm: 30 }),
  ];
  const frames: RepAnalysisFrameLike[] = [
    frame(1000, 150, 20, 0, 0),
    frame(1400, 150, 20, 0, 0),
    frame(1500, 150, 20, 0, 0),
    frame(1800, 110, 20, 0, 0),
    frame(2200, 70, 20, 0, 0),
    frame(2400, 70, 20, 0, 0),
    frame(2600, 150, 20, 0, 0),
    frame(3100, 150, 20, 0, 0),
    frame(3500, 110, 20, 0, 0),
    frame(3900, 70, 20, 0, 0),
  ];
  return { vbt: { reps }, frames, profileId: 't_bar_row', exerciseSlug: 't_bar_row', planeView: 'SAGITTAL' };
}

function collectNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const v of value) collectNumbers(v, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) collectNumbers(v, out);
  }
  return out;
}

describe('cv-rep-analysis: профили видеоанализа (локальный JSON)', () => {
  it('VIDEO_ANALYSIS_PROFILES: 32 профиля (5 базовых + 27 силовых/ТА/изоляции), t_bar_row 8 правил, бенч — 2 правила паузы с источником', () => {
    expect(Object.keys(VIDEO_ANALYSIS_PROFILES).sort()).toEqual([
      'barbell_back_squat_high_bar',
      'barbell_back_squat_low_bar',
      'barbell_bench_press_flat',
      'barbell_curl_standing',
      'barbell_deadlift_conventional',
      'barbell_row_bent_over',
      'bulgarian_split_squat_dumbbell',
      'clean',
      'decline_bench_press',
      'dumbbell_bench_press_flat',
      'dumbbell_lateral_raise',
      'face_pull_cable',
      'front_squat',
      'goblet_squat',
      'hack_squat_machine',
      'hammer_curl_dumbbell',
      'hip_thrust_barbell',
      'hyperextension_45',
      'incline_bench_press_30_45',
      'lat_pulldown_chest',
      'leg_press_45',
      'overhead_press_standing',
      'parallel_bar_dip',
      'preacher_curl_ez',
      'pull_up_pronated',
      'romanian_deadlift',
      'seated_cable_row',
      'skullcrusher_ez',
      'snatch',
      'sumo_deadlift',
      't_bar_row',
      'triceps_pushdown_cable',
    ]);
    expect(VIDEO_ANALYSIS_PROFILES_NOTE).toContain('иллюстративные');
    expect(VIDEO_ANALYSIS_PROFILES_NOTE).toContain('docs/2');

    const tBar = VIDEO_ANALYSIS_PROFILES.t_bar_row;
    expect(tBar.rules).toHaveLength(8);
    expect(tBar.rules.map((r) => r.id)).toEqual([
      'elbowBottomDeg',
      'elbowTopDeg',
      'handleTravelCm',
      'torsoDeviationDeg',
      'hipsDisplacementCm',
      'pullTimeMs',
      'squeezeMs',
      'loweringMs',
    ]);
    const byId = Object.fromEntries(tBar.rules.map((r) => [r.id, r]));
    expect(byId.elbowBottomDeg.op).toBe('>=');
    expect(byId.elbowBottomDeg.value).toBe(145);
    expect(byId.elbowTopDeg.op).toBe('<=');
    expect(byId.elbowTopDeg.value).toBe(85);
    expect(byId.loweringMs.op).toBe('between');
    expect(byId.loweringMs.min).toBe(1500);
    expect(byId.loweringMs.max).toBe(2000);
    expect(byId.pullTimeMs.op).toBe('between');
    expect(byId.pullTimeMs.min).toBe(500);
    expect(byId.pullTimeMs.max).toBe(2500);

    for (const profile of Object.values(VIDEO_ANALYSIS_PROFILES)) {
      // V-04: пороги T-Bar Row/row-аппроксимации иллюстративны; у профиля жима правила с источником
      // (docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md, pl_profile: 500 мс, 0.02 м/с).
      expect(profile.illustrativeThresholds).toBe(profile.id !== 'barbell_bench_press_flat');
      expect(profile.noteRu.length).toBeGreaterThan(10);
      expect(profile.noteEn.length).toBeGreaterThan(10);
      expect(profile.noteEn).not.toMatch(CYRILLIC);
      expect(profile.titleRu.length).toBeGreaterThan(2);
      expect(profile.titleEn.length).toBeGreaterThan(2);
      expect(profile.titleEn).not.toMatch(CYRILLIC);
      for (const rule of profile.rules) {
        expect(rule.labelRu.length).toBeGreaterThan(2);
        expect(rule.labelEn.length).toBeGreaterThan(2);
        expect(rule.labelEn).not.toMatch(CYRILLIC);
        expect(rule.actionRu.length).toBeGreaterThan(2);
        expect(rule.actionEn.length).toBeGreaterThan(2);
        expect(rule.actionEn).not.toMatch(CYRILLIC);
        expect(rule.weight).toBe(1);
        if (rule.op === 'between') {
          expect(Number.isFinite(rule.min) && (rule.min as number) > 0).toBe(true);
          expect(Number.isFinite(rule.max) && (rule.max as number) > 0).toBe(true);
          expect((rule.max as number) > (rule.min as number)).toBe(true);
        } else {
          expect(Number.isFinite(rule.value) && (rule.value as number) > 0).toBe(true);
        }
      }
    }

    const row = VIDEO_ANALYSIS_PROFILES.barbell_row_bent_over;
    expect(row.rules.map((r) => r.id)).toEqual(tBar.rules.map((r) => r.id));
    expect(row.anchor).toMatchObject({ primary: 'handle', reference: 'hip' });
    expect(row.noteRu).toContain('Аппроксимация');

    for (const key of ['barbell_back_squat_high_bar', 'barbell_deadlift_conventional']) {
      const p = VIDEO_ANALYSIS_PROFILES[key];
      expect(p.anchor).toMatchObject({ primary: 'hip', reference: 'mid_foot' });
      expect(p.rules).toEqual([]);
    }
    expect(VIDEO_ANALYSIS_PROFILES.barbell_deadlift_conventional.aliases).toContain('conventional_deadlift');

    // V-04: профиль жима — только правила с источником (пауза ≥500 мс, скорость паузы ≤0.02 м/с).
    const bench = VIDEO_ANALYSIS_PROFILES.barbell_bench_press_flat;
    expect(bench.rules.map((r) => r.id)).toEqual(['pauseMs', 'pauseVelocityMps']);
    const benchRules = Object.fromEntries(bench.rules.map((r) => [r.id, r]));
    expect(benchRules.pauseMs).toMatchObject({ op: '>=', value: 500, unit: 'ms', weight: 1 });
    expect(benchRules.pauseVelocityMps).toMatchObject({ op: '<=', value: 0.02, unit: 'm/s', weight: 1 });
    expect(bench.illustrativeThresholds).toBe(false);
    expect(bench.noteRu).toContain('BIOMECHANICS-TZ-ADDENDUM-2026-12-27');
    expect(bench.noteEn).toContain('min_bench_pause_ms 500');
    expect(bench.noteEn).not.toMatch(CYRILLIC);
    expect(bench.anchor).toMatchObject({ primary: 'bar', reference: 'chest' });
    expect(bench.aliases).toEqual(expect.arrayContaining(['bench_press', 'competition_bench_press_paused']));
    expect(getVideoAnalysisProfile('barbell_bench_press_flat')).toBe(bench);
    expect(getVideoAnalysisProfile('bench_press')).toBe(bench);

    expect(getVideoAnalysisProfile(' T_BAR_ROW ')).toBe(tBar);
    expect(getVideoAnalysisProfile('conventional_deadlift')?.id).toBe('barbell_deadlift_conventional');
    expect(getVideoAnalysisProfile('nope')).toBeNull();
    expect(getVideoAnalysisProfile(null)).toBeNull();
  });
});

describe('cv-rep-analysis: IDENTIFY (ракурс, упражнение, опорная точка)', () => {
  it('identifyVideoContext и cameraAngleFromPlaneView: SAGITTAL→side_view, FRONTAL→front_view, DIAGONAL→unknown', () => {
    expect(identifyVideoContext({ exerciseSlug: 't_bar_row', planeView: 'SAGITTAL' })).toEqual({
      exerciseId: 't_bar_row',
      cameraAngle: 'side_view',
      anchorPoint: {
        primary: 'handle',
        reference: 'hip',
        labelRu: 'рукоять относительно таза',
        labelEn: 'handle vs hip',
      },
    });
    expect(identifyVideoContext({ exerciseSlug: 't_bar_row', planeView: 'FRONTAL' }).cameraAngle).toBe('front_view');
    expect(identifyVideoContext({ exerciseSlug: 't_bar_row', planeView: 'DIAGONAL' }).cameraAngle).toBe('unknown');
    expect(identifyVideoContext({ exerciseSlug: 't_bar_row', planeView: 'SIDE_FRONT' }).cameraAngle).toBe('unknown');
    expect(cameraAngleFromPlaneView('sagittal')).toBe('side_view');
    expect(cameraAngleFromPlaneView('frontal')).toBe('front_view');
    expect(cameraAngleFromPlaneView(null, 10)).toBe('side_view');
    expect(cameraAngleFromPlaneView(null, 90)).toBe('front_view');
    expect(cameraAngleFromPlaneView(null, 40)).toBe('unknown');
    expect(cameraAngleFromPlaneView('DIAGONAL', 10)).toBe('unknown');
    expect(cameraAngleFromPlaneView(null, null)).toBe('unknown');

    const row = identifyVideoContext({ exerciseSlug: 'barbell_row_bent_over', planeView: 'SAGITTAL' });
    expect(row.exerciseId).toBe('barbell_row_bent_over');
    expect(row.anchorPoint).toMatchObject({ primary: 'handle', reference: 'hip' });

    const squat = identifyVideoContext({ exerciseSlug: 'barbell_back_squat_high_bar', planeView: 'SAGITTAL' });
    expect(squat.anchorPoint).toMatchObject({ primary: 'hip', reference: 'mid_foot' });
    const deadlift = identifyVideoContext({ exerciseSlug: 'barbell_deadlift_conventional', planeView: 'SAGITTAL' });
    expect(deadlift.anchorPoint).toMatchObject({ primary: 'hip', reference: 'mid_foot' });
    const deadliftAlias = identifyVideoContext({ exerciseSlug: 'conventional_deadlift', planeView: 'SAGITTAL' });
    expect(deadliftAlias.anchorPoint).toMatchObject({ primary: 'hip', reference: 'mid_foot' });

    const unknown = identifyVideoContext({});
    expect(unknown.exerciseId).toBe('unknown');
    expect(unknown.cameraAngle).toBe('unknown');
    expect(unknown.anchorPoint.labelRu).toBe('не определены');
    expect(unknown.anchorPoint.labelEn).toBe('not identified');
    expect(unknown.anchorPoint.labelEn).not.toMatch(CYRILLIC);
  });
});

describe('cv-rep-analysis: FIND THE REPS + SCORE + COACH', () => {
  it('без профиля: тайминги и 4 фазы считаются, чек-лист пуст, score/status = null/na (пороги не выдумываются)', () => {
    const input = goodTwoReps();
    const res = analyzeReps({ ...input, profileId: null, exerciseSlug: 'custom_exercise' });
    expect(res.profileId).toBe('generic');
    expect(res.titleRu).toBe('Без профиля повторов');
    expect(res.titleEn).toBe('No rep profile');
    expect(res.cameraAngle).toBe('side_view');
    expect(res.reps).toHaveLength(2);
    for (const r of res.reps) {
      expect(r.checks).toEqual([]);
      expect(r.score).toBeNull();
      expect(r.status).toBe('na');
      expect(r.cueRu).toBeUndefined();
      expect(r.cueEn).toBeUndefined();
    }
    expect(res.averageScore).toBeNull();
    expect(res.mainError).toBeNull();
    expect(res.overallStatus).toBe('na');
    expect(res.illustrativeThresholds).toBe(false);
    expect(res.noteRu).toContain('не задан');
    expect(res.noteEn).toContain('No rep profile');
    expect(res.noteEn).not.toMatch(CYRILLIC);

    const r0 = res.reps[0];
    expect(r0.startMs).toBe(0);
    expect(r0.bottomMs).toBe(1600);
    expect(r0.endMs).toBe(2400);
    expect(r0.phases.map((p) => p.phase)).toEqual(['lower', 'stretch', 'pull', 'squeeze']);
    const spans = Object.fromEntries(r0.phases.map((p) => [p.phase, p]));
    expect(spans.lower).toMatchObject({ startMs: 0, endMs: 1600, durationMs: 1600 });
    expect(spans.stretch).toMatchObject({ startMs: 1300, endMs: 1600, durationMs: 300 });
    expect(spans.pull).toMatchObject({ startMs: 1600, endMs: 2400, durationMs: 800 });
    expect(spans.squeeze).toMatchObject({ startMs: 2400, endMs: 2800, durationMs: 400 });

    expect(r0.timings).toEqual({
      pullMs: 800,
      squeezeMs: 400,
      loweringMs: 1600,
      // V-04: пауза внизу = под-окно stretch (pauseBottomMs 300); кадров с barVyMps нет → null (na).
      pauseMs: 300,
      pauseVelocityMps: null,
      avgSpeedUpMps: 0.7,
      peakSpeedMps: 1,
      peakSpeedVsRep1Pct: 100,
      handleTravelCm: 30,
      elbowBottomDeg: 152,
      elbowTopDeg: 68,
      torsoDeviationDeg: 2,
      hipsDisplacementCm: 1.1,
    });
    // V-04: tempoLabel 4 фаз: lower 1600→1.6, stretch 300→0.3, pull 800→0.8, squeeze 400→0.4.
    expect(r0.tempoLabel).toBe('1.6-0.3-0.8-0.4');
    const r1 = res.reps[1];
    expect(r1.tempoLabel).toBe('1.6-0.3-0.8-0.0');
    expect(r1.timings.pullMs).toBe(800);
    expect(r1.timings.squeezeMs).toBe(0);
    expect(r1.timings.loweringMs).toBe(1600);
    expect(r1.timings.peakSpeedVsRep1Pct).toBe(80);
    const squeeze1 = r1.phases.find((p) => p.phase === 'squeeze');
    expect(squeeze1).toMatchObject({ startMs: 5200, endMs: 5200, durationMs: 0 });
  });

  it('профиль t_bar_row: все правила pass → score 100/green; последний повтор squeeze → na (не штрафует)', () => {
    const res = analyzeReps(goodTwoReps());
    expect(res.profileId).toBe('t_bar_row');
    expect(res.titleRu).toBe('Тяга Т-грифа (T-Bar Row)');
    expect(res.titleEn).toBe('T-Bar Row');
    expect(res.illustrativeThresholds).toBe(true);
    expect(res.noteRu).toMatch(/иллюстративн/i);
    expect(res.noteRu).toContain('не норматив');
    expect(res.noteEn).toMatch(/illustrative/i);
    expect(res.noteEn).toContain('not a standard');
    expect(res.noteEn).not.toMatch(CYRILLIC);

    for (const r of res.reps) {
      expect(r.checks).toHaveLength(8);
      expect(r.score).toBe(100);
      expect(r.status).toBe('green');
      expect(r.cueEn).toBeUndefined();
      expect(r.cueRu).toBeUndefined();
    }
    const first = res.reps[0];
    expect(first.checks.every((c) => c.status === 'pass')).toBe(true);
    const checkById = Object.fromEntries(first.checks.map((c) => [c.ruleId, c]));
    expect(checkById.elbowBottomDeg.actualTextEn).toBe('152°');
    expect(checkById.elbowBottomDeg.targetTextEn).toBe('≥ 145°');
    expect(checkById.elbowTopDeg.targetTextEn).toBe('≤ 85°');
    expect(checkById.handleTravelCm.actualTextEn).toBe('30 cm');
    expect(checkById.handleTravelCm.actualTextRu).toBe('30 см');
    expect(checkById.handleTravelCm.targetTextEn).toBe('≥ 20 cm');
    expect(checkById.loweringMs.actualTextEn).toBe('1.6 s');
    expect(checkById.loweringMs.actualTextRu).toBe('1,6 с');
    expect(checkById.loweringMs.targetTextEn).toBe('1.5 to 2 s');
    expect(checkById.loweringMs.targetTextRu).toBe('1,5–2 с');
    expect(checkById.pullTimeMs.actualTextEn).toBe('0.8 s');
    expect(checkById.pullTimeMs.targetTextEn).toBe('0.5 to 2.5 s');
    expect(checkById.squeezeMs.actualTextEn).toBe('0.4 s');
    expect(checkById.squeezeMs.targetTextEn).toBe('≥ 0.25 s');
    expect(checkById.hipsDisplacementCm.actualTextEn).toBe('1.1 cm');
    expect(checkById.torsoDeviationDeg.actualTextEn).toBe('2°');

    const last = res.reps[1];
    const lastSqueeze = last.checks.find((c) => c.ruleId === 'squeezeMs');
    expect(lastSqueeze).toMatchObject({ status: 'na', actualTextRu: 'нет данных', actualTextEn: 'no data' });
    expect(last.checks.filter((c) => c.status === 'pass')).toHaveLength(7);
    expect(last.score).toBe(100);
    expect(last.status).toBe('green');
    expect(res.averageScore).toBe(100);
    expect(res.overallStatus).toBe('green');
    expect(res.mainError).toBeNull();
    expect(last.cueEn).toBeUndefined();
  });

  it('fail lowering 0.5 с: cue EN «Lower slower: 0.5 s down, aim for 1.5 to 2 s» / RU, score < 100; mainError — самая частая ошибка', () => {
    const res = analyzeReps(lowLoweringTwoReps());
    expect(res.reps).toHaveLength(2);
    for (const r of res.reps) {
      const low = r.checks.find((c) => c.ruleId === 'loweringMs');
      expect(low?.status).toBe('fail');
      expect(low?.actionEn).toBe('Lower slower');
      expect(low?.actionRu).toBe('Опускайте медленнее');
      expect(r.cueEn).toBe('Lower slower: 0.5 s down, aim for 1.5 to 2 s');
      expect(r.cueRu).toBe('Опускайте медленнее: 0,5 с вниз, цель — 1,5–2 с');
      expect(r.score).not.toBeNull();
      expect(r.score as number).toBeLessThan(100);
      expect(r.status).toBe('yellow');
    }
    expect(res.reps[0].score).toBe(88);
    expect(res.reps[1].score).toBe(86);
    expect(res.averageScore).toBe(87);
    expect(res.overallStatus).toBe('yellow');
    expect(res.mainError).toEqual({
      ruleId: 'loweringMs',
      count: 2,
      labelRu: 'Время опускания',
      labelEn: 'Lowering time',
      cueRu: 'Опускайте медленнее: 0,5 с вниз, цель — 1,5–2 с',
      cueEn: 'Lower slower: 0.5 s down, aim for 1.5 to 2 s',
    });
    expect(res.mainError?.cueEn).not.toMatch(CYRILLIC);
  });

  it('lowering слишком медленный (> 2.0 с): cue «Control lowering: …» / RU; красный статус при большинстве fail-правил', () => {
    const slow: AnalyzeRepsInput = {
      vbt: {
        reps: [
          rep({ startMs: 1000, bottomMs: 3600, endMs: 4400, pauseBottomMs: 0, mcvMps: 0.7, pcvMps: 1, romCm: 30 }),
        ],
      },
      frames: [frame(1000, 150, 20), frame(3600, 150, 20), frame(4000, 110, 20), frame(4400, 70, 20)],
      profileId: 't_bar_row',
      planeView: 'SAGITTAL',
    };
    const slowRes = analyzeReps(slow);
    expect(slowRes.reps[0].cueEn).toBe('Control lowering: 2.6 s down, aim for 1.5 to 2 s');
    expect(slowRes.reps[0].cueRu).toBe('Контролируйте опускание: 2,6 с вниз, цель — 1,5–2 с');
    expect(slowRes.reps[0].status).toBe('yellow');

    // Красный: много провалов (локоть внизу/вверху, амплитуда, корпус, тяга, опускание).
    const bad: AnalyzeRepsInput = {
      vbt: {
        reps: [
          rep({ startMs: 1000, bottomMs: 1500, endMs: 4200, pauseBottomMs: 0, mcvMps: 0.2, pcvMps: 0.3, romCm: 5 }),
        ],
      },
      frames: [frame(1000, 60, 10), frame(1500, 60, 40), frame(4200, 130, 10)],
      profileId: 't_bar_row',
      planeView: 'SAGITTAL',
    };
    const badRes = analyzeReps(bad);
    const r = badRes.reps[0];
    expect(r.checks.filter((c) => c.status === 'fail').length).toBeGreaterThanOrEqual(5);
    expect(r.score as number).toBeLessThan(50);
    expect(r.status).toBe('red');
    expect(badRes.overallStatus).toBe('red');
    expect(badRes.mainError).not.toBeNull();
    expect(['elbowBottomDeg', 'elbowTopDeg', 'handleTravelCm', 'torsoDeviationDeg', 'pullTimeMs']).toContain(
      badRes.mainError?.ruleId,
    );
  });

  it('hipsDisplacementCm: null без координат таза → правило na и не штрафует (score 100)', () => {
    const input = goodTwoReps();
    const noHips: AnalyzeRepsInput = {
      ...input,
      frames: (input.frames ?? []).map((f) => ({
        tMs: f.tMs,
        angles: f.angles,
        trunkFromVerticalDeg: f.trunkFromVerticalDeg,
      })),
    };
    const res = analyzeReps(noHips);
    for (const r of res.reps) {
      expect(r.timings.hipsDisplacementCm).toBeNull();
      const hips = r.checks.find((c) => c.ruleId === 'hipsDisplacementCm');
      expect(hips?.status).toBe('na');
      expect(hips?.actualTextEn).toBe('no data');
      expect(r.score).toBe(100);
      expect(r.status).toBe('green');
    }
    expect(res.averageScore).toBe(100);
    expect(res.overallStatus).toBe('green');
  });

  it('граничные случаи: 0 повторов; 1 повтор (squeeze 0 мс в таймингах, правило na); отрицательные/огромные/NaN значения не дают NaN/Infinity', () => {
    const zero = analyzeReps({ vbt: { reps: [] }, frames: [], profileId: 't_bar_row' });
    expect(zero.reps).toEqual([]);
    expect(zero.averageScore).toBeNull();
    expect(zero.mainError).toBeNull();
    expect(zero.overallStatus).toBe('na');
    expect(zero.profileId).toBe('t_bar_row');

    const single: AnalyzeRepsInput = {
      vbt: { reps: [rep({ startMs: 0, bottomMs: 1600, endMs: 2400, pauseBottomMs: 300, romCm: 30 })] },
      frames: [
        frame(0, 150, 20, 0, 0),
        frame(1300, 152, 21, 0.5, 0.5),
        frame(1600, 150, 22, 1, 0.5),
        frame(2400, 70, 20, 0, 0),
      ],
      profileId: 't_bar_row',
    };
    const one = analyzeReps(single);
    expect(one.reps).toHaveLength(1);
    expect(one.reps[0].timings.squeezeMs).toBe(0);
    expect(one.reps[0].checks.find((c) => c.ruleId === 'squeezeMs')?.status).toBe('na');
    expect(one.reps[0].score).toBe(100);
    expect(one.reps[0].status).toBe('green');
    expect(one.averageScore).toBe(100);
    expect(one.overallStatus).toBe('green');

    const weird: AnalyzeRepsInput = {
      vbt: {
        reps: [
          rep({
            startMs: -500,
            bottomMs: 100,
            endMs: 50,
            pauseBottomMs: 99999,
            mcvMps: -3,
            pcvMps: Number.NaN,
            romCm: Number.POSITIVE_INFINITY,
          }),
          rep({
            startMs: 0,
            bottomMs: 1e15,
            endMs: Number.MAX_VALUE,
            pauseBottomMs: Number.NaN,
            mcvMps: 1e9,
            pcvMps: 0,
            romCm: 1e308,
          }),
        ],
      },
      frames: [
        {
          tMs: 10,
          angles: { ELBOW: Number.NaN },
          trunkFromVerticalDeg: Number.NaN,
          hipXCm: Number.POSITIVE_INFINITY,
          hipYCm: 0,
        },
        { tMs: 100, angles: { ELBOW: 99999 }, trunkFromVerticalDeg: -1e9, hipXCm: 0, hipYCm: 0 },
        { tMs: 1e15, angles: { ELBOW: 100 }, trunkFromVerticalDeg: 0, hipXCm: 0, hipYCm: 0 },
      ],
      profileId: 't_bar_row',
    };
    const w = analyzeReps(weird);
    expect(w.reps.length).toBe(2);
    for (const n of collectNumbers(w)) expect(Number.isFinite(n)).toBe(true);
    expect(JSON.stringify(w)).not.toMatch(/NaN|Infinity/);
    const w0 = w.reps[0];
    expect(w0.timings.pullMs).toBeGreaterThanOrEqual(0);
    expect(w0.timings.loweringMs).toBeGreaterThanOrEqual(0);
    expect(w0.timings.squeezeMs).toBeGreaterThanOrEqual(0);
    expect(w0.timings.avgSpeedUpMps).toBe(0);
    expect(w0.timings.peakSpeedMps).toBe(0);
    expect(w0.timings.peakSpeedVsRep1Pct).toBeNull();
    expect(w0.timings.handleTravelCm).toBe(0);
    // 99999° — вне анатомического диапазона (0, 180]: это не данные (na), а не «угол 99999°».
    expect(w0.timings.elbowBottomDeg).toBeNull();
    expect(w0.checks.find((c) => c.ruleId === 'elbowBottomDeg')?.status).toBe('na');
    expect(w.reps[1].timings.peakSpeedVsRep1Pct).toBeNull();
    // 1e308 см: округление переполнило бы double — метрика не превращается в Infinity (0 = нет пригодных данных).
    expect(w.reps[1].timings.handleTravelCm).toBe(0);
    for (const n of collectNumbers(w)) expect(n).not.toBeNaN();

    // Ключи прототипа не являются профилями (только собственные ключи словаря).
    expect(getVideoAnalysisProfile('constructor')).toBeNull();
    expect(getVideoAnalysisProfile('__proto__')).toBeNull();
    expect(getVideoAnalysisProfile('toString')).toBeNull();
    expect(getVideoAnalysisProfile('t_bar_row')?.id).toBe('t_bar_row');
    const proto = analyzeReps({ vbt: { reps: [] }, frames: [], profileId: 'constructor', exerciseSlug: '__proto__' });
    expect(proto.profileId).toBe('generic');

    // ELBOW 0° — вырожденный треугольник (angleAt → 0), не данные: минимум в squeeze не даёт ложный pass «≤ 85°».
    const degenerateFrames = (topElbows: [number, number, number]): RepAnalysisFrameLike[] => [
      frame(0, 150, 20, 0, 0),
      frame(1600, 150, 22, 1, 0.5),
      frame(2400, topElbows[0], 20, 0, 0),
      frame(2500, topElbows[1], 20, 0, 0),
      frame(2600, topElbows[2], 20, 0, 0),
      frame(2800, 150, 20, 0, 0),
      frame(4400, 150, 22, 1, 0.5),
      frame(5200, 70, 20, 0, 0),
    ];
    const degenerateReps = {
      reps: [
        rep({ startMs: 0, bottomMs: 1600, endMs: 2400, pauseBottomMs: 300 }),
        rep({ startMs: 2800, bottomMs: 4400, endMs: 5200, pauseBottomMs: 300 }),
      ],
    };
    const mixed = analyzeReps({ vbt: degenerateReps, frames: degenerateFrames([0, 72, 0]), profileId: 't_bar_row' });
    expect(mixed.reps[0].timings.elbowTopDeg).toBe(72);
    expect(mixed.reps[0].checks.find((c) => c.ruleId === 'elbowTopDeg')?.status).toBe('pass');
    const zeroOnly = analyzeReps({ vbt: degenerateReps, frames: degenerateFrames([0, 0, 0]), profileId: 't_bar_row' });
    expect(zeroOnly.reps[0].timings.elbowTopDeg).toBeNull();
    expect(zeroOnly.reps[0].checks.find((c) => c.ruleId === 'elbowTopDeg')?.status).toBe('na');

    // Переполнение отношения pcv/первый повтор (1e308 / 1e-308) → null, без Infinity в JSON.
    const ratioOverflow = analyzeReps({
      vbt: {
        reps: [
          rep({ startMs: 0, bottomMs: 100, endMs: 200, pcvMps: 1e-308 }),
          rep({ startMs: 300, bottomMs: 400, endMs: 500, pcvMps: 1e308 }),
        ],
      },
      frames: [
        frame(0, 150, 20),
        frame(100, 150, 20),
        frame(200, 70, 20),
        frame(300, 150, 20),
        frame(400, 150, 20),
        frame(500, 70, 20),
      ],
      profileId: 't_bar_row',
    });
    expect(ratioOverflow.reps[1].timings.peakSpeedVsRep1Pct).toBeNull();
    expect(JSON.stringify(ratioOverflow)).not.toMatch(/NaN|Infinity/);
  });

  it('детерминизм (2 вызова deep equal) и вход не мутируется (JSON snapshot)', () => {
    const input = lowLoweringTwoReps();
    const snapshot = JSON.stringify(input);
    const a = analyzeReps(input);
    const b = analyzeReps(input);
    expect(b).toEqual(a);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(input)).toBe(snapshot);

    const inputGood = goodTwoReps();
    const snapGood = JSON.stringify(inputGood);
    expect(analyzeReps(inputGood)).toEqual(analyzeReps(inputGood));
    expect(JSON.stringify(inputGood)).toBe(snapGood);
  });

  it('locateRepAtTime: фазы по времени кадра (lower → stretch → pull → squeeze), вне повторов → null', () => {
    const res = analyzeReps(goodTwoReps());
    const at = (t: number) => locateRepAtTime(res, t);
    expect(at(-1)).toBeNull();
    expect(at(0)).toMatchObject({ repIndex: 0, phase: 'lower' });
    expect(at(1299)).toMatchObject({ repIndex: 0, phase: 'lower' });
    expect(at(1300)).toMatchObject({ repIndex: 0, phase: 'stretch' });
    expect(at(1600)).toMatchObject({ repIndex: 0, phase: 'stretch' });
    expect(at(1601)).toMatchObject({ repIndex: 0, phase: 'pull' });
    expect(at(2400)).toMatchObject({ repIndex: 0, phase: 'pull' });
    expect(at(2401)).toMatchObject({ repIndex: 0, phase: 'squeeze' });
    expect(at(2799)).toMatchObject({ repIndex: 0, phase: 'squeeze' });
    expect(at(2800)).toMatchObject({ repIndex: 1, phase: 'lower' });
    expect(at(4400)).toMatchObject({ repIndex: 1, phase: 'stretch' });
    expect(at(4800)).toMatchObject({ repIndex: 1, phase: 'pull' });
    expect(at(5200)).toMatchObject({ repIndex: 1, phase: 'pull' });
    expect(at(5201)).toBeNull();
    expect(locateRepAtTime(null, 0)).toBeNull();
  });

  it('barbell_row_bent_over — приближение row-профиля: те же 8 правил и cue для lowering', () => {
    const res = analyzeReps({
      ...lowLoweringTwoReps(),
      profileId: 'barbell_row_bent_over',
      exerciseSlug: 'barbell_row_bent_over',
    });
    expect(res.profileId).toBe('barbell_row_bent_over');
    expect(res.reps[0].checks).toHaveLength(8);
    expect(res.reps[0].cueEn).toBe('Lower slower: 0.5 s down, aim for 1.5 to 2 s');
    expect(res.noteRu).toContain('Аппроксимация');
  });
});

describe('cv-pipeline: аддитивные identification/repAnalysis и пересчёт после ручной правки', () => {
  it('analyzeVideoSamples: identification + repAnalysis (t_bar_row), существующие поля на месте; ручная правка локтя обновляет чек-лист', () => {
    resetCvPipelineCaches();
    const squat = getExerciseBySlug('barbell_back_squat_high_bar');
    expect(squat).toBeTruthy();
    const rowExercise = { ...(squat as NonNullable<typeof squat>), slug: 't_bar_row', name_ru: 'T-Bar Row (test)' };
    const anthropometry = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    const opts = {
      exercise: rowExercise,
      anthropometry,
      loadKg: 100,
      discipline: 'BODYBUILDING' as const,
      plane: 'SAGITTAL' as const,
      calibration: { mode: 'height' as const, pixelHeight: 400 },
      side: 'LEFT' as const,
    };
    const base = analyzeVideoSamples(track.frames, opts);
    expect(base.identification).toEqual({
      exerciseId: 't_bar_row',
      cameraAngle: 'side_view',
      anchorPoint: {
        primary: 'handle',
        reference: 'hip',
        labelRu: 'рукоять относительно таза',
        labelEn: 'handle vs hip',
      },
    });
    expect(base.repAnalysis?.profileId).toBe('t_bar_row');
    expect(base.repAnalysis?.cameraAngle).toBe('side_view');
    expect(base.repAnalysis?.reps.length).toBeGreaterThanOrEqual(1);
    expect(base.repAnalysis?.reps.length).toBe(base.vbt.reps.length);
    for (const r of base.repAnalysis?.reps ?? []) expect(r.checks).toHaveLength(8);
    // Существующие поля результата не подменены.
    expect(base.frames.length).toBe(track.frames.length);
    expect(base.score.total).toBeGreaterThan(0);
    expect(base.telemetryRows.length).toBe(base.frames.length);

    const rep0 = base.vbt.reps[0];
    let fi = base.frames.findIndex((f) => Math.abs(f.tMs - rep0.bottomMs) < 1e-6);
    if (fi < 0) {
      let best = Infinity;
      base.frames.forEach((f, i) => {
        const d = Math.abs(f.tMs - rep0.bottomMs);
        if (d < best) {
          best = d;
          fi = i;
        }
      });
    }
    expect(fi).toBeGreaterThanOrEqual(0);
    const raw = track.frames[fi];
    const lms = raw.landmarks ?? [];
    const left = base.detectedSide === 'LEFT';
    const sh = lms[left ? 11 : 12];
    const wr = lms[left ? 15 : 16];
    expect(sh).toBeTruthy();
    expect(wr).toBeTruthy();
    const elbowIdx = left ? 13 : 14;
    const beforeBottom = base.repAnalysis?.reps[0].timings.elbowBottomDeg ?? null;
    const beforeCheck = base.repAnalysis?.reps[0].checks.find((c) => c.ruleId === 'elbowBottomDeg');
    const corrected = applyManualCorrectionWithFrames(track.frames, opts, {
      tMs: raw.tMs,
      toleranceMs: 0.01,
      jointPx: { [elbowIdx]: { x: ((sh.x + wr.x) / 2) * raw.width, y: ((sh.y + wr.y) / 2) * raw.height } },
    });
    expect(corrected.result.frames[fi].manualEdited).toBe(true);
    expect(corrected.result.identification?.exerciseId).toBe('t_bar_row');
    expect(corrected.result.repAnalysis?.profileId).toBe('t_bar_row');
    expect(corrected.result.repAnalysis?.reps.length).toBe(base.repAnalysis?.reps.length);
    const afterBottom = corrected.result.repAnalysis?.reps[0].timings.elbowBottomDeg ?? null;
    const afterCheck = corrected.result.repAnalysis?.reps[0].checks.find((c) => c.ruleId === 'elbowBottomDeg');
    expect(afterBottom).not.toBeNull();
    expect(afterBottom).not.toBe(beforeBottom);
    expect(afterCheck?.actualTextEn).not.toBe(beforeCheck?.actualTextEn);
    // VBT/кадры/существующие блоки остаются посчитанными (не заменены новым слоем).
    expect(corrected.result.vbt.reps.length).toBe(base.vbt.reps.length);
    expect(corrected.result.frames.length).toBe(base.frames.length);
    for (const n of collectNumbers(corrected.result.repAnalysis)) expect(Number.isFinite(n)).toBe(true);
  });

  it('fatigueDrift, fatigueSummary и mainRecurringError считают деградацию скорости, ROM, корпуса и грифа по повторам', () => {
    const reps: RepVbtRepLike[] = [
      rep({ startMs: 0, bottomMs: 1600, endMs: 2400, pauseBottomMs: 250, mcvMps: 0.8, pcvMps: 1.2, romCm: 36 }),
      rep({ startMs: 2800, bottomMs: 4400, endMs: 5400, pauseBottomMs: 250, mcvMps: 0.68, pcvMps: 1.0, romCm: 33 }),
      rep({ startMs: 5800, bottomMs: 7400, endMs: 8600, pauseBottomMs: 250, mcvMps: 0.56, pcvMps: 0.9, romCm: 30 }),
    ];
    const frames: RepAnalysisFrameLike[] = [
      { ...frame(0, 150, 40, 0, 0), barXCm: 0 },
      { ...frame(1600, 152, 41, 0, 0), barXCm: 1 },
      { ...frame(2400, 74, 40, 0, 0), barXCm: 0 },
      { ...frame(2800, 150, 40, 0, 0), barXCm: 0 },
      { ...frame(4400, 152, 45, 0, 0), barXCm: 3 },
      { ...frame(5400, 76, 42, 0, 0), barXCm: 0 },
      { ...frame(5800, 150, 42, 0, 0), barXCm: 0 },
      { ...frame(7400, 150, 49, 0, 0), barXCm: 6 },
      { ...frame(8600, 80, 45, 0, 0), barXCm: 0 },
    ];
    const res = analyzeReps({ vbt: { reps }, frames, profileId: 't_bar_row', planeView: 'SAGITTAL' });
    expect(res.mainRecurringError).toEqual(res.mainError);
    expect(res.fatigueDrift).toHaveLength(3);
    expect(res.fatigueDrift[0].velocityLossPct).toBe(0);
    expect(res.fatigueDrift[0].level).toBe('fresh');
    expect(res.fatigueDrift[1].velocityLossPct).toBeCloseTo(16.7, 1);
    expect(res.fatigueDrift[2].velocityLossPct).toBeCloseTo(25, 1);
    expect(res.fatigueDrift[2].depthDriftCm).toBe(-6);
    expect(res.fatigueDrift[2].torsoLeanDriftDeg).toBe(8);
    expect(res.fatigueDrift[2].barDriftDeltaCm).toBe(5);
    expect(res.fatigueDrift[2].level).toBe('high');
    expect(res.fatigueSummary.degrading).toBe(true);
    expect(res.fatigueSummary.maxVelocityLossPct).toBeCloseTo(25, 1);
    expect(res.fatigueSummary.maxDepthDropCm).toBe(-6);
    expect(res.fatigueSummary.maxTorsoLeanDriftDeg).toBe(8);
    expect(res.fatigueSummary.maxBarDriftDeltaCm).toBe(5);
    expect(res.fatigueSummary.noteEn).not.toMatch(CYRILLIC);
    // V-04: раздельные VL — primary по MCV (first→last) и отдельно по пиковой скорости; старые поля-алиасы целы.
    expect(res.fatigueDrift[0].vlByMcvPct).toBe(res.fatigueDrift[0].avgVelocityLossPct);
    expect(res.fatigueDrift[0].vlByPeakPct).toBe(res.fatigueDrift[0].velocityLossPct);
    expect(res.fatigueDrift[1].vlByMcvPct).toBeCloseTo(15, 1);
    expect(res.fatigueDrift[1].vlByPeakPct).toBeCloseTo(16.7, 1);
    expect(res.fatigueDrift[2].vlByMcvPct).toBeCloseTo(30, 1);
    expect(res.fatigueDrift[2].vlByPeakPct).toBeCloseTo(25, 1);
    expect(res.fatigueSummary.vlByMcvPct).toBeCloseTo(30, 1);
    expect(res.fatigueSummary.vlByPeakPct).toBeCloseTo(25, 1);
    // primary VL по MCV ≠ VL по пику (0.56/0.8 vs 0.9/1.2) — поля не схлопнуты.
    expect(res.fatigueSummary.vlByMcvPct).not.toBe(res.fatigueSummary.vlByPeakPct);
  });

  it('V-04: пустой/одиночный сет — vlByMcvPct и vlByPeakPct = 0; детерминизм', () => {
    const zero = analyzeReps({ vbt: { reps: [] }, frames: [], profileId: 't_bar_row' });
    expect(zero.fatigueSummary.vlByMcvPct).toBe(0);
    expect(zero.fatigueSummary.vlByPeakPct).toBe(0);
    const single = analyzeReps({
      vbt: { reps: [rep({ startMs: 0, bottomMs: 1600, endMs: 2400 })] },
      frames: [],
      profileId: 't_bar_row',
    });
    expect(single.fatigueSummary.vlByMcvPct).toBe(0);
    expect(single.fatigueSummary.vlByPeakPct).toBe(0);
    expect(single.reps[0].tempoLabel).toBe('1.6-0.3-0.8-0.0');
  });
});

/** Кадр с вертикальной скоростью грифа (V-04: скорость на паузе для профиля жима). */
function benchFrame(tMs: number, barVyMps?: number | null): RepAnalysisFrameLike {
  return { tMs, ...(barVyMps !== undefined ? { barVyMps } : {}) };
}

describe('cv-rep-analysis: профиль жима (V-04, источник — docs/BIOMECHANICS-TZ-ADDENDUM)', () => {
  const mkRep = (
    startMs: number,
    bottomMs: number,
    endMs: number,
    pauseBottomMs: number,
    mcvMps: number,
    pcvMps: number,
  ): RepVbtRepLike => ({ startMs, bottomMs, endMs, pauseBottomMs, mcvMps, pcvMps, romCm: 30 });

  function benchInput(
    pauseBottomMs: number,
    vy: number | null | undefined,
    opts?: { omitVy?: boolean },
  ): AnalyzeRepsInput {
    const reps = [mkRep(0, 1600, 2400, pauseBottomMs, 0.5, 0.9), mkRep(3200, 4800, 5600, pauseBottomMs, 0.45, 0.8)];
    const vyAt = vy === undefined ? 0.01 : vy;
    const pauseStart0 = 1600 - pauseBottomMs;
    const pauseStart1 = 4800 - pauseBottomMs;
    const frames: RepAnalysisFrameLike[] = [
      benchFrame(0, 0),
      benchFrame(pauseStart0, opts?.omitVy ? undefined : vyAt),
      benchFrame((pauseStart0 + 1600) / 2, opts?.omitVy ? undefined : vyAt),
      benchFrame(1600, opts?.omitVy ? undefined : 0),
      benchFrame(2400, 0),
      benchFrame(3200, 0),
      benchFrame(pauseStart1, opts?.omitVy ? undefined : vyAt),
      benchFrame((pauseStart1 + 4800) / 2, opts?.omitVy ? undefined : vyAt),
      benchFrame(4800, opts?.omitVy ? undefined : 0),
      benchFrame(5600, 0),
    ];
    return { vbt: { reps }, frames, profileId: 'barbell_bench_press_flat', planeView: 'SAGITTAL' };
  }

  it('пауза 600 мс и |v| ≤ 0.02 м/с → оба правила pass, score 100/green', () => {
    const res = analyzeReps(benchInput(600, 0.015));
    expect(res.profileId).toBe('barbell_bench_press_flat');
    expect(res.titleEn).toBe('Bench press (paused)');
    expect(res.illustrativeThresholds).toBe(false);
    expect(res.noteEn).toContain('min_bench_pause_ms 500');
    for (const r of res.reps) {
      expect(r.checks).toHaveLength(2);
      expect(r.timings.pauseMs).toBe(600);
      expect(r.timings.pauseVelocityMps).toBe(0.015);
      const byId = Object.fromEntries(r.checks.map((c) => [c.ruleId, c]));
      expect(byId.pauseMs.status).toBe('pass');
      expect(byId.pauseVelocityMps.status).toBe('pass');
      expect(byId.pauseMs.targetTextEn).toBe('≥ 0.5 s');
      expect(byId.pauseVelocityMps.targetTextEn).toBe('≤ 0.02 m/s');
      expect(r.score).toBe(100);
      expect(r.status).toBe('green');
    }
    expect(res.averageScore).toBe(100);
    expect(res.overallStatus).toBe('green');
    expect(res.mainError).toBeNull();
  });

  it('пауза 300 мс < 500 мс → fail pauseMs с cue; 0.05 м/с > 0.02 м/с → fail pauseVelocityMps с cue', () => {
    const short = analyzeReps(benchInput(300, 0.005));
    expect(short.reps[0].timings.pauseMs).toBe(300);
    expect(short.reps[0].timings.pauseVelocityMps).toBe(0.005);
    const shortCheck = Object.fromEntries(short.reps[0].checks.map((c) => [c.ruleId, c]));
    expect(shortCheck.pauseMs.status).toBe('fail');
    expect(shortCheck.pauseVelocityMps.status).toBe('pass');
    expect(short.reps[0].score).toBe(50);
    expect(short.reps[0].status).toBe('yellow');
    expect(short.reps[0].cueEn).toBe('Hold the chest pause ≥ 0.5 s: 0.3 s pause, aim for ≥ 0.5 s');
    expect(short.reps[0].cueRu).toBe('Держите паузу ≥ 0,5 с: 0,3 с пауза, цель — ≥ 0,5 с');
    expect(short.mainError?.ruleId).toBe('pauseMs');

    const fast = analyzeReps(benchInput(600, 0.05));
    const fastCheck = Object.fromEntries(fast.reps[0].checks.map((c) => [c.ruleId, c]));
    expect(fast.reps[0].timings.pauseVelocityMps).toBe(0.05);
    expect(fastCheck.pauseMs.status).toBe('pass');
    expect(fastCheck.pauseVelocityMps.status).toBe('fail');
    expect(fast.reps[0].score).toBe(50);
    expect(fast.reps[0].cueEn).toBe('Stop the bar on the chest: bar speed 0.05 m/s, aim for ≤ 0.02 m/s');
    expect(fast.reps[0].cueRu).toBe('Остановите гриф на груди: скорость грифа 0,05 м/с, цель — ≤ 0,02 м/с');
    expect(fast.mainError?.ruleId).toBe('pauseVelocityMps');
  });

  it('нет кадров с barVyMps → pauseVelocityMps = null (na, не штрафует), пауза проверяется отдельно', () => {
    const res = analyzeReps(benchInput(600, undefined, { omitVy: true }));
    for (const r of res.reps) {
      expect(r.timings.pauseMs).toBe(600);
      expect(r.timings.pauseVelocityMps).toBeNull();
      const byId = Object.fromEntries(r.checks.map((c) => [c.ruleId, c]));
      expect(byId.pauseMs.status).toBe('pass');
      expect(byId.pauseVelocityMps.status).toBe('na');
      expect(byId.pauseVelocityMps.actualTextEn).toBe('no data');
      expect(r.score).toBe(100);
    }
    expect(res.averageScore).toBe(100);
  });

  it('детерминизм и неизменность входа для профиля жима', () => {
    const input = benchInput(600, 0.01);
    const snapshot = JSON.stringify(input);
    const a = analyzeReps(input);
    const b = analyzeReps(input);
    expect(a).toEqual(b);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});
