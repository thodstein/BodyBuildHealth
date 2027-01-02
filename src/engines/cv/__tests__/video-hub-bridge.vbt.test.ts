/**
 * video-hub-bridge.vbt.test.ts — V-02/V-04: set-level VBT-отчёт в видео-хабе.
 * Проверяем: вывод MPV/e1RM(метод,r²)/VL(MCV и пик)/tempo/trackQuality из CV-разбора,
 * честные null при отсутствии данных, сохранение формульной e1rmKg рядом со скоростной,
 * совместимый журнал he_cv_reports и реальный поток analyzeVideoSamples → derive.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  VIDEO_HUB_LATEST_KEY,
  VIDEO_HUB_RESULT_EVENT,
  deriveVideoHubVbtFields,
  publishVideoHubResult,
  readLatestVideoHubResult,
  vlQualityFromTrackQuality,
  type VideoHubSyncedResult,
} from '../video-hub-bridge';
import { analyzeVideoSamples } from '../../biomechanics/cv-pipeline';
import { generateSquatTrack } from '../../biomechanics/synthetic-tracks';
import { getExerciseBySlug } from '../../biomechanics/exercises';
import { defaultAnthropometry } from '../../biomechanics/anthropometry';

const TQ = {
  detectionRate: 0.95,
  occludedPct: 2,
  meanConfidence: 0.9,
  spreadPct: 3.5,
  sourceMix: { LK: 0.8, TEMPLATE: 0.2 },
  gapCount: 0,
};

describe('V-04 · video-hub-bridge: VL quality gate', () => {
  it('vlQualityFromTrackQuality: ≥0.7 ok, <0.7 low, нет данных unknown', () => {
    expect(vlQualityFromTrackQuality({ detectionRate: 1 })).toBe('ok');
    expect(vlQualityFromTrackQuality({ detectionRate: 0.7 })).toBe('ok');
    expect(vlQualityFromTrackQuality({ detectionRate: 0.69 })).toBe('low');
    expect(vlQualityFromTrackQuality(null)).toBe('unknown');
    expect(vlQualityFromTrackQuality(undefined)).toBe('unknown');
    expect(vlQualityFromTrackQuality({ detectionRate: Number.NaN })).toBe('unknown');
  });
});

describe('V-02/V-04 · deriveVideoHubVbtFields', () => {
  it('выводит MPV, e1RM + метод/r², VL по MCV и по пику, tempo и trackQuality', () => {
    const fields = deriveVideoHubVbtFields({
      vbt: {
        mpvMps: 0.71,
        mpvFirstMps: 0.74,
        estimated1RMKg: 135.4,
        estimateMethod: 'LVP',
        estimateR2: 0.9823,
        velocityLossPct: 18.4,
        trackQuality: TQ,
      },
      repAnalysis: {
        reps: [
          {
            tempoLabel: '1.6-0.3-0.8-0.4',
            phases: [
              { phase: 'lower', durationMs: 1600 },
              { phase: 'stretch', durationMs: 300 },
              { phase: 'pull', durationMs: 800 },
              { phase: 'squeeze', durationMs: 400 },
            ],
          },
        ],
        fatigueSummary: { vlByMcvPct: 18.4, vlByPeakPct: 12.6, maxAvgVelocityLossPct: 18.4, maxVelocityLossPct: 12.6 },
      },
    });
    expect(fields.mpvMps).toBe(0.71);
    expect(fields.e1rmVelocityKg).toBe(135.4);
    expect(fields.e1rmVelocityMethod).toBe('LVP');
    expect(fields.e1rmVelocityR2).toBe(0.982);
    expect(fields.e1rmKg).toBe(135.4);
    expect(fields.e1rmMethod).toBe('LVP');
    expect(fields.tempoLabel).toBe('1.6-0.3-0.8-0.4');
    expect(fields.vlByMcvPct).toBe(18.4);
    expect(fields.vlByPeakPct).toBe(12.6);
    expect(fields.trackQuality).toEqual(TQ);
    expect(fields.vlQuality).toBe('ok');
  });

  it('fallback: MPV из повторов, tempo из фаз/VBT, VL peak из max, низкое качество → low', () => {
    const fromPhases = deriveVideoHubVbtFields({
      vbt: {
        reps: [
          { mcvMps: 0.6, pcvMps: 0.9, mpvMps: 0.62 },
          { mcvMps: 0.5, pcvMps: 0.8, mpvMps: 0.52 },
          { mcvMps: 0.4, pcvMps: 0.7, mpvMps: 0.41, unanalyzed: true },
        ],
      },
      oneRmEstimateKg: 110,
      oneRmEstimateMethod: 'VELOCITY_SINGLE',
      trackQuality: { ...TQ, detectionRate: 0.5 },
      repAnalysis: {
        reps: [
          {
            phases: [
              { phase: 'lower', durationMs: 2000 },
              { phase: 'pull', durationMs: 1200 },
            ],
          },
        ],
        fatigueSummary: { maxVelocityLossPct: 21.5 },
      },
    });
    expect(fromPhases.mpvMps).toBe(0.57); // среднее по валидным (unanalyzed исключён): (0.62+0.52)/2
    expect(fromPhases.e1rmVelocityKg).toBe(110); // VbtSummary приоритетнее oneRmEstimateKg
    expect(fromPhases.e1rmVelocityMethod).toBe('VELOCITY_SINGLE');
    expect(fromPhases.e1rmVelocityR2).toBeNull();
    expect(fromPhases.tempoLabel).toBe('2.0-0.0-1.2-0.0');
    expect(fromPhases.vlByPeakPct).toBe(21.5);
    expect(fromPhases.vlByMcvPct).toBeNull(); // нет vbt.velocityLossPct и fatigue vlByMcvPct/reps
    expect(fromPhases.vlQuality).toBe('low');

    const fromVbtTempo = deriveVideoHubVbtFields({
      vbt: { mpvMps: 0.5, reps: [{ tempoLabel: '1.6s - 0.3s - 0.8s' }], estimateMethod: 'NONE' },
    });
    expect(fromVbtTempo.tempoLabel).toBe('1.6s - 0.3s - 0.8s');
    expect(fromVbtTempo.e1rmVelocityKg).toBeNull();
    expect(fromVbtTempo.e1rmMethod).toBe('NONE');
    expect(fromVbtTempo.vlQuality).toBe('unknown');
    expect(fromVbtTempo.vlByPeakPct).toBeNull();
  });

  it('пустой разбор → честные null/undefined/NONE/unknown', () => {
    const empty = deriveVideoHubVbtFields({});
    expect(empty).toEqual({
      mpvMps: null,
      e1rmVelocityKg: null,
      e1rmVelocityMethod: 'NONE',
      e1rmVelocityR2: null,
      e1rmKg: null,
      e1rmMethod: 'NONE',
      tempoLabel: null,
      vlByMcvPct: null,
      vlByPeakPct: null,
      vlQuality: 'unknown',
    });
    expect(empty.trackQuality).toBeUndefined();
  });
});

describe('V-02/V-04 · publishVideoHubResult', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('cvAnalysis заполняет поля хаба и he_cv_reports; формульный e1rmKg не перетирается', () => {
    const events: VideoHubSyncedResult[] = [];
    const onRes = (e: Event) => events.push((e as CustomEvent<VideoHubSyncedResult>).detail);
    window.addEventListener(VIDEO_HUB_RESULT_EVENT, onRes);
    publishVideoHubResult({
      sport: 'pl',
      lift: 'bench',
      measured: true,
      ts: 1735400000000,
      e1rmKg: 128.6, // формульная оценка из истории — должна остаться
      cvAnalysis: {
        vbt: {
          mpvMps: 0.55,
          estimated1RMKg: 135.4,
          estimateMethod: 'LVP',
          estimateR2: 0.97,
          velocityLossPct: 17.2,
          trackQuality: TQ,
        },
        repAnalysis: {
          reps: [{ tempoLabel: '1.6-0.3-0.8-0.4' }],
          fatigueSummary: { vlByMcvPct: 17.2, vlByPeakPct: 11.9 },
        },
      },
    });
    window.removeEventListener(VIDEO_HUB_RESULT_EVENT, onRes);

    const stored = readLatestVideoHubResult('pl')!;
    expect(stored.e1rmKg).toBe(128.6);
    expect(stored.e1rmVelocityKg).toBe(135.4);
    expect(stored.e1rmVelocityMethod).toBe('LVP');
    expect(stored.e1rmVelocityR2).toBe(0.97);
    // Формульная e1rmKg без явного метода не получает ложный скоростной метод.
    expect(stored.e1rmMethod).toBeUndefined();
    expect(stored.mpvMps).toBe(0.55);
    expect(stored.vlByMcvPct).toBe(17.2);
    expect(stored.vlByPeakPct).toBe(11.9);
    expect(stored.tempoLabel).toBe('1.6-0.3-0.8-0.4');
    expect(stored.trackQuality).toEqual(TQ);
    expect(stored.vlQuality).toBe('ok');
    expect(events).toHaveLength(1);
    expect(events[0].mpvMps).toBe(0.55);

    const legacy = JSON.parse(localStorage.getItem('he_cv_reports') || '[]');
    expect(legacy[0].result.mpvMps).toBe(0.55);
    expect(legacy[0].result.e1rmVelocityKg).toBe(135.4);
    expect(legacy[0].result.e1rmKg).toBe(128.6);
    expect(legacy[0].result.vlByMcvPct).toBe(17.2);
    expect(legacy[0].result.vlByPeakPct).toBe(11.9);
    expect(legacy[0].result.tempoLabel).toBe('1.6-0.3-0.8-0.4');
    expect(legacy[0].result.trackQuality.detectionRate).toBe(0.95);
  });

  it('без cvAnalysis новые поля не выдумываются (undefined); e1rmKg без метода = скоростная e1RM + метод', () => {
    publishVideoHubResult({ sport: 'vbt', lift: 'squat', measured: true, ts: 1, barVelocity: 0.6 });
    const bare = readLatestVideoHubResult('vbt')!;
    expect(bare.mpvMps).toBeUndefined();
    expect(bare.e1rmKg).toBeUndefined();
    expect(bare.vlByMcvPct).toBeUndefined();

    publishVideoHubResult({
      sport: 'vbt',
      lift: 'squat',
      measured: true,
      ts: 2,
      cvAnalysis: { vbt: { estimated1RMKg: 120, estimateMethod: 'VELOCITY_SINGLE' } },
    });
    const derived = readLatestVideoHubResult('vbt')!;
    expect(derived.e1rmKg).toBe(120);
    expect(derived.e1rmMethod).toBe('VELOCITY_SINGLE');
    expect(derived.e1rmVelocityKg).toBe(120);
    expect(derived.e1rmVelocityR2).toBeNull();
    expect(localStorage.getItem(VIDEO_HUB_LATEST_KEY)).toBeTruthy();
  });

  it('реальный поток analyzeVideoSamples → derive: MPV, e1RM, VL MCV/пик, tempo, trackQuality', () => {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: squat,
      anthropometry: defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' }),
      loadKg: 100,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
      side: 'LEFT',
    });
    const fields = deriveVideoHubVbtFields(res);
    expect(fields.mpvMps).not.toBeNull();
    expect(fields.mpvMps!).toBeGreaterThan(0);
    expect(fields.e1rmVelocityKg).toBe(res.vbt.estimated1RMKg);
    expect(fields.e1rmVelocityMethod).toBe(res.vbt.estimateMethod);
    expect(fields.e1rmVelocityR2).toBeNull(); // одиночная по таблице — без регрессии
    expect(fields.e1rmKg).toBe(res.vbt.estimated1RMKg);
    expect(fields.tempoLabel).toMatch(/^\d+\.\d-\d+\.\d-\d+\.\d-\d+\.\d$/);
    expect(fields.trackQuality?.detectionRate).toBe(1);
    expect(fields.vlQuality).toBe('ok');
    expect(fields.vlByMcvPct).toBe(res.vbt.velocityLossPct);
    expect(fields.vlByPeakPct).not.toBeNull();
  });
});
