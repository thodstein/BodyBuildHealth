import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildAutoregApplyPayload,
  buildClosedLoopContract,
  buildVolumeApplyPayload,
  BUNDLE_GROUP_TO_PLANNER_MUSCLE,
  CLOSED_LOOP_CONTRACT_KEY,
  closedLoopSummaryLines,
  readClosedLoopContract,
  saveClosedLoopContract,
} from '../closed-loop';
import { FULL_BODY_MUSCLES } from '../full-body';
import { LiveVbtTracker, liveGuardState, mergeThermalStatus, thermalStatusFromLatency } from '../live';
import { mapAndroidThermalStatus, readThermalStatus } from '../../../core/thermal-native';
import { estimateRootOffsetModel, modelLandmarksFromWorld } from '../kinematics';
import { defaultAnthropometry } from '../anthropometry';
import { sampleVideoWithWorldLandmarks, mapRawLandmarks } from '../video-capture';
import { analyzeVideoSamples } from '../cv-pipeline';
import { generateSquatTrack } from '../synthetic-tracks';
import { getExerciseBySlug } from '../exercises';
import type { BiomechLoopSummary } from '../store';

describe('Closed-Loop planner contract (ТЗ 7.8)', () => {
  beforeEach(() => localStorage.clear());

  const summary: BiomechLoopSummary = {
    weeklyBundleTonnageKg: {
      vastus_lateralis: 500,
      gluteus_maximus_superior: 200,
      pectoralis_major_sternocostalis: 100,
    },
    sessionsCount: 2,
    avgScore: 82,
    scoreTrend: [80, 84],
    velocityTrend: [0.6, 0.58],
    goldenSessionId: null,
    autoregulation: { recommendedLoadKg: 102.5, recommendedRir: 2, deltaPct: 2.5, note: 'целевой коридор' },
  };

  it('maps muscle bundles to planner muscles, shares, equivalent sets and persists offline', () => {
    const c = buildClosedLoopContract(summary);
    expect(c.perMuscleTonnageKg.legs).toBe(700);
    expect(c.perMuscleTonnageKg.chest).toBe(100);
    expect(c.muscleSharePct.legs).toBeCloseTo(87.5, 1);
    expect(c.muscleSharePct.chest).toBeCloseTo(12.5, 1);
    expect(c.equivalentWeeklySets.legs).toBeGreaterThanOrEqual(4);
    expect(c.equivalentWeeklySets.legs).toBeLessThanOrEqual(18);
    expect(c.equivalentWeeklySets.chest).toBeGreaterThanOrEqual(4);
    expect(c.recommendedLoadKg).toBe(102.5);
    expect(saveClosedLoopContract(c)).toBe(true);
    expect(readClosedLoopContract()?.schemaVersion).toBe(1);
    expect(localStorage.getItem(CLOSED_LOOP_CONTRACT_KEY)).toBeTruthy();
    expect(closedLoopSummaryLines(c).length).toBeGreaterThanOrEqual(2);
  });

  it('derives pri payload from latest VBT Velocity Loss and volume payload from actual bundles', () => {
    localStorage.setItem(
      'he_biomech_video_sessions_v1',
      JSON.stringify([
        {
          id: 's1',
          exercise_id: 'ex',
          workout_log_id: null,
          video_local_uri: 'local://v',
          secondary_video_local_uri: null,
          plane: 'SAGITTAL',
          discipline_profile: 'BODYBUILDING',
          is_lengthened_partials: 0,
          load_weight_kg: 120,
          total_score: 84,
          sub_scores_json: '{}',
          pose_track_json: '[]',
          detected_errors_json: '[]',
          vbt_summary_json: JSON.stringify({
            velocityLossPct: 28,
            estimated1RMKg: 150,
            meanConcentricVelocityMps: 0.45,
          }),
          muscle_load_summary_json: '{}',
          discipline_metrics_json: null,
          equipment_json: null,
          manual_overrides_json: null,
          frame_timestamps_mode: 'PTS_VFR',
          created_at: Date.now(),
          sync_status: 'LOCAL_ONLY',
          is_golden_reference: 0,
          bilateral_asymmetry_json: null,
          cop_balance_json: null,
          coach_verdict_json: '{"plus":"ok","loss":"vl","cue":"pause"}',
        },
      ]),
    );
    const c = buildClosedLoopContract(summary);
    expect(c.latestVelocityLossPct).toBe(28);
    expect(c.latestEstimated1RMKg).toBe(150);
    expect(c.volumeMult).toBe(0.92);
    expect(c.rirShift).toBe(1);
    const pri = buildAutoregApplyPayload(c);
    expect(pri.kind).toBe('pri');
    expect(pri.data).toEqual({ volumeMult: 0.92, rirShift: 1 });
    expect(pri.label).toMatch(/VL 28/);
    const vol = buildVolumeApplyPayload(c);
    expect(vol?.kind).toBe('volume');
    expect(vol?.data.sets.legs).toBeGreaterThanOrEqual(4);
    expect(vol?.data.sets.chest).toBeGreaterThanOrEqual(4);
    // Пустой контракт — volume payload не отправляется.
    const empty = buildClosedLoopContract({
      ...summary,
      weeklyBundleTonnageKg: {},
      autoregulation: null,
    });
    expect(buildVolumeApplyPayload(empty)).toBeNull();
  });

  it('покрывает все 28 групп полного тела (вкл. proposed) и не сваливает новые группы в core', () => {
    const groups = new Set(FULL_BODY_MUSCLES.map((m) => m.groupId));
    expect(groups.size).toBe(28);
    for (const g of groups) {
      expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE[g], `group ${g}`).toBeTruthy();
    }
    const allowed = new Set(['legs', 'chest', 'back', 'shoulders', 'arms', 'triceps', 'calves', 'core']);
    for (const target of Object.values(BUNDLE_GROUP_TO_PLANNER_MUSCLE)) expect(allowed.has(target)).toBe(true);
    expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE.forearm).toBe('arms');
    expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE.rotator_cuff).toBe('shoulders');
    expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE.deep_spine).toBe('back');
    expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE.hip_flexors).toBe('legs');
    expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE.lower_leg).toBe('calves');
    expect(BUNDLE_GROUP_TO_PLANNER_MUSCLE.abdominals).toBe('core');

    // Новые пучки (proposed-группы) из каталога полного тела распределяются по целевым мышцам планировщика.
    const newGroups: BiomechLoopSummary = {
      ...summary,
      weeklyBundleTonnageKg: {
        rectus_abdominis: 80, // abdominals → core
        multifidus: 40, // deep_spine → back
        supraspinatus: 60, // rotator_cuff → shoulders
        brachioradialis: 30, // forearm → arms
        iliopsoas: 50, // hip_flexors → legs
        fibularis_longus: 20, // lower_leg → calves
        masseter: 10, // mastication → core
      },
      autoregulation: null,
    };
    const c = buildClosedLoopContract(newGroups);
    expect(c.perMuscleTonnageKg).toEqual({
      core: 90,
      back: 40,
      shoulders: 60,
      arms: 30,
      legs: 50,
      calves: 20,
    });
    expect(c.muscleSharePct.core).toBeCloseTo(31.0, 1);
    expect(c.muscleSharePct.shoulders).toBeCloseTo(20.7, 1);
    expect(c.muscleSharePct.legs).toBeCloseTo(17.2, 1);
    for (const sets of Object.values(c.equivalentWeeklySets)) {
      expect(sets).toBeGreaterThanOrEqual(4);
      expect(sets).toBeLessThanOrEqual(18);
    }
  });
});

describe('LiveVbtTracker & thermal guard (ТЗ 5.6)', () => {
  it('detects repetitions from live samples, computes MCV/VL and triggers stop cue', () => {
    const tracker = new LiveVbtTracker({ targetVelocityLossPct: 20, minVelocityMps: 0.05 });
    let t = 0;
    const push = (yCm: number) => tracker.push({ tMs: t, xCm: 0, yCm });
    const lastUpdate = () => {
      let u = tracker.push({ tMs: t, xCm: 0, yCm: 100 });
      return u;
    };
    void lastUpdate;
    const runRep = (bottomCm: number, topCm: number) => {
      // Спуск 0.8 с до bottomCm.
      for (let i = 0; i < 24; i++) {
        t += 33;
        push(140 - ((140 - bottomCm) * i) / 23);
      }
      // Пауза 0.4 с.
      for (let i = 0; i < 12; i++) {
        t += 33;
        push(bottomCm);
      }
      // Подъём 1.0 с до topCm.
      let last: ReturnType<LiveVbtTracker['push']> | null = null;
      for (let i = 0; i < 30; i++) {
        t += 33;
        last = push(bottomCm + ((topCm - bottomCm) * i) / 29);
      }
      // Верхняя пауза 0.3 с.
      for (let i = 0; i < 9; i++) {
        t += 33;
        last = push(topCm);
      }
      return last;
    };
    const u1 = runRep(90, 140);
    expect(tracker.getReps().length).toBeGreaterThanOrEqual(1);
    const rep1 = tracker.getReps()[0];
    expect(rep1.mcvMps).toBeGreaterThan(0.35);
    expect(rep1.mcvMps).toBeLessThan(0.65);
    expect(rep1.romCm).toBeGreaterThan(35);
    expect(tracker.getCuePlan().cues[0].spoken).toMatch(/0\.\d\d/);
    void u1;
    // Второй повтор с меньшей амплитудой → Velocity Loss растёт.
    const u2 = runRep(90, 135);
    expect(tracker.getReps().length).toBeGreaterThanOrEqual(2);
    const lastUpdate2 = tracker.push({ tMs: t + 33, xCm: 0, yCm: 135 });
    expect(lastUpdate2.velocityLossPct).toBeGreaterThan(0);
    // Третий повтор значительно медленнее/короче → отсечка stop.
    runRep(95, 125);
    const after3 = tracker.push({ tMs: t + 66, xCm: 0, yCm: 125 });
    const plan = tracker.getCuePlan();
    expect(tracker.getReps().length).toBeGreaterThanOrEqual(3);
    expect(after3.stop || plan.stopAtRep != null).toBe(true);
    expect(plan.cues.some((cue) => cue.spoken.includes('стоп'))).toBe(true);
    tracker.reset();
    expect(tracker.getReps().length).toBe(0);
  });

  it('thermal latency classifier and guard throttle consistently', () => {
    expect(thermalStatusFromLatency(20, 22)).toBe('NONE');
    expect(thermalStatusFromLatency(20, 50)).toBe('MODERATE');
    expect(thermalStatusFromLatency(20, 90)).toBe('SEVERE');
    const g = liveGuardState({ cameraActive: true, thermalStatus: thermalStatusFromLatency(20, 50) });
    expect(g.inferenceFps).toBe(20);
    expect(g.render3dActive).toBe(false);
    expect(g.lightweightHud).toBe(true);
  });

  it('native PowerManager thermalStatus mapping + merge with latency heuristic (graceful web fallback)', async () => {
    expect(mapAndroidThermalStatus(0)).toBe('NONE');
    expect(mapAndroidThermalStatus(1)).toBe('LIGHT');
    expect(mapAndroidThermalStatus(2)).toBe('MODERATE');
    expect(mapAndroidThermalStatus(3)).toBe('SEVERE');
    expect(mapAndroidThermalStatus(4)).toBe('CRITICAL');
    expect(mapAndroidThermalStatus(6)).toBe('SHUTDOWN');
    expect(mergeThermalStatus('NONE', 'MODERATE')).toBe('MODERATE');
    expect(mergeThermalStatus('SEVERE', 'MODERATE')).toBe('SEVERE');
    expect(mergeThermalStatus('SHUTDOWN', 'NONE')).toBe('SHUTDOWN');
    // В jsdom плагина нет — честный null без исключения.
    expect(await readThermalStatus()).toBeNull();
  });
});

describe('Retargeting в CV-пайплайне и video-capture mapper', () => {
  it('world_landmarks → модельные координаты + root offset', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 1000, fps: 5 });
    const world = track.frames[0].worldLandmarks!;
    const model = modelLandmarksFromWorld(world);
    expect(model[27].x).toBeCloseTo(world[27].z, 6);
    expect(model[27].y).toBeCloseTo(-world[27].y, 6);
    expect(model[27].z).toBeCloseTo(world[27].x, 6);
    const off = estimateRootOffsetModel(model, defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82 }));
    expect(Number.isFinite(off.x) && Number.isFinite(off.y) && Number.isFinite(off.z)).toBe(true);
    expect(Math.abs(off.y)).toBeLessThan(0.9);
    const smoothed = estimateRootOffsetModel(
      model,
      defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82 }),
      { x: 0, y: 0, z: 0 },
      0.35,
    );
    expect(smoothed.y).not.toBe(0);
  });

  it('CV pipeline attaches SLERP-smoothed joint quaternions + rootOffset per frame with world landmarks', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 2000, fps: 8 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: getExerciseBySlug('barbell_back_squat_high_bar')!,
      anthropometry: defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82 }),
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const withRetarget = res.frames.filter((f) => f.retarget);
    expect(withRetarget.length).toBe(res.frames.length);
    const q = withRetarget[0].retarget!.quaternions;
    expect(Object.keys(q).length).toBeGreaterThanOrEqual(12);
    for (const qq of Object.values(q)) {
      const n = Math.hypot(qq.x, qq.y, qq.z, qq.w);
      expect(n).toBeCloseTo(1, 4);
      expect(Number.isFinite(qq.w)).toBe(true);
    }
    expect(withRetarget[0].retarget!.rootOffset).toBeTruthy();
    // Кватернионы соседних кадров меняются (SLERP применяется, но не заморожены).
    const qMid = withRetarget[Math.floor(withRetarget.length / 2)].retarget!.quaternions;
    const diff = Object.keys(q).reduce((acc, k) => acc + Math.abs((q[k]?.x ?? 0) - (qMid[k]?.x ?? 0)), 0);
    expect(diff).toBeGreaterThan(0.001);
  });

  it('mapRawLandmarks pads to 33 points and keeps visibility; sampleVideoWithWorldLandmarks safely returns empty without MediaPipe', async () => {
    const raw = [{ x: 0.5, y: 0.25, z: -0.1, visibility: 0.8 }];
    const mapped = mapRawLandmarks(raw);
    expect(mapped.length).toBe(33);
    expect(mapped[0]).toMatchObject({ x: 0.5, y: 0.25, z: -0.1, visibility: 0.8 });
    expect(mapped[10].visibility).toBe(0);
    // В jsdom нет валидного видео/MediaPipe — функция обязана вернуть пустой результат без исключения.
    const fakeVideo = {
      duration: 0,
      addEventListener: (name: string, cb: (...args: unknown[]) => void) => {
        if (name === 'error') setTimeout(() => cb(new Event('error')), 0);
      },
      removeEventListener: () => undefined,
    } as unknown as HTMLVideoElement;
    const res = await sampleVideoWithWorldLandmarks(fakeVideo, { maxFrames: 5 });
    expect(res.frames).toEqual([]);
    expect(res.sampled).toBe(0);
  });
});
