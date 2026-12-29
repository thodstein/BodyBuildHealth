import { describe, expect, it } from 'vitest';
import {
  WHATIF_ERROR_RULES,
  WHATIF_SCHEMA,
  applyWhatIfPreset,
  buildWhatIfRetarget,
  buildWhatIfTargetCueJson,
  clampVideoWhatIfEdits,
  classifyWhatIfExercise,
  computeJointDragEdit,
  computeVideoWhatIf,
  computeWhatIfSetProfile,
  defaultBarPathNodes,
  effectiveEditsAt,
  emptyVideoWhatIfEdits,
  isWhatIfEdited,
  parseWhatIfTargetCueJson,
  sampleBarPathNodes,
  solveTwoBoneIk2D,
  temporalWeight,
  whatIfEditCount,
  whatIfPresets,
  type WhatIfDragJointKind,
  type WhatIfFrameContext,
  type WhatIfPosePoint,
  type VideoWhatIfEdits,
} from '../video-whatif';
import { syntheticRetargetWorldLandmarks } from '../synthetic-tracks';

// ── Синтетические позы (нормированные 0..1, 33 точки MediaPipe) ──────────────

function blankPose(): WhatIfPosePoint[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
}

function put(pose: WhatIfPosePoint[], index: number, x: number, y: number): void {
  pose[index] = { x, y, visibility: 0.99 };
}

/** Жим лёжа (вид сбоку, лицом вправо): плечи/локти над корпусом, предплечье вертикально; flare ≈ 90°. */
function benchPose(): WhatIfPosePoint[] {
  const p = blankPose();
  put(p, 0, 0.54, 0.32);
  put(p, 1, 0.535, 0.31);
  put(p, 2, 0.53, 0.31);
  put(p, 3, 0.53, 0.31);
  put(p, 4, 0.53, 0.31);
  put(p, 5, 0.53, 0.31);
  put(p, 6, 0.52, 0.32);
  put(p, 7, 0.52, 0.32);
  put(p, 8, 0.52, 0.32);
  put(p, 9, 0.51, 0.32);
  put(p, 10, 0.51, 0.32);
  for (const s of [
    { sh: 11, el: 13, wr: 15, pk: 17, ix: 19, th: 21 },
    { sh: 12, el: 14, wr: 16, pk: 18, ix: 20, th: 22 },
  ]) {
    put(p, s.sh, 0.46, 0.36);
    put(p, s.el, 0.46, 0.22);
    put(p, s.wr, 0.47, 0.08);
    put(p, s.pk, 0.465, 0.07);
    put(p, s.ix, 0.471, 0.03);
    put(p, s.th, 0.46, 0.06);
  }
  put(p, 23, 0.32, 0.38);
  put(p, 24, 0.32, 0.38);
  put(p, 25, 0.22, 0.38);
  put(p, 26, 0.22, 0.38);
  put(p, 27, 0.14, 0.42);
  put(p, 28, 0.14, 0.42);
  put(p, 29, 0.12, 0.44);
  put(p, 30, 0.12, 0.44);
  put(p, 31, 0.17, 0.44);
  put(p, 32, 0.17, 0.44);
  return p;
}

/** Присед (вид сбоку, лицом вправо): глубокий сед (сгибание колена >100°), руки держат гриф у плеч. */
function squatPose(): WhatIfPosePoint[] {
  const p = blankPose();
  put(p, 0, 0.56, 0.24);
  put(p, 1, 0.555, 0.24);
  put(p, 2, 0.55, 0.24);
  put(p, 3, 0.55, 0.24);
  put(p, 4, 0.55, 0.24);
  put(p, 5, 0.55, 0.24);
  put(p, 6, 0.54, 0.24);
  put(p, 7, 0.54, 0.24);
  put(p, 8, 0.54, 0.24);
  put(p, 9, 0.53, 0.24);
  put(p, 10, 0.53, 0.24);
  for (const s of [
    { sh: 11, el: 13, wr: 15, pk: 17, ix: 19, th: 21 },
    { sh: 12, el: 14, wr: 16, pk: 18, ix: 20, th: 22 },
  ]) {
    put(p, s.sh, 0.5, 0.32);
    put(p, s.el, 0.54, 0.42);
    put(p, s.wr, 0.58, 0.32);
    put(p, s.pk, 0.585, 0.31);
    put(p, s.ix, 0.6, 0.28);
    put(p, s.th, 0.59, 0.3);
  }
  put(p, 23, 0.44, 0.46);
  put(p, 24, 0.44, 0.46);
  put(p, 25, 0.64, 0.5);
  put(p, 26, 0.64, 0.5);
  put(p, 27, 0.54, 0.7);
  put(p, 28, 0.54, 0.7);
  put(p, 29, 0.51, 0.75);
  put(p, 30, 0.51, 0.75);
  put(p, 31, 0.6, 0.75);
  put(p, 32, 0.6, 0.75);
  return p;
}

function ctx(landmarks: WhatIfPosePoint[] | null, overrides: Partial<WhatIfFrameContext> = {}): WhatIfFrameContext {
  return {
    frameIndex: 10,
    totalFrames: 60,
    tMs: 1000,
    phasePct: 50,
    width: 1000,
    height: 1000,
    cmPerPx: 0.25,
    barPx: { x: 470, y: 80 },
    landmarks,
    ...overrides,
  };
}

function edits(partial: Partial<VideoWhatIfEdits>): VideoWhatIfEdits {
  return clampVideoWhatIfEdits({ ...emptyVideoWhatIfEdits(), ...partial });
}

function muscle<T extends { bundleId: string }>(rows: T[], id: string): T | undefined {
  return rows.find((r) => r.bundleId === id);
}

// ── Тесты ───────────────────────────────────────────────────────────────────

describe('video-whatif: слой правок, лимиты, пресеты', () => {
  it('emptyVideoWhatIfEdits/clampVideoWhatIfEdits: дефолты, клампинг, NaN, сортировка узлов сплайна', () => {
    const e = emptyVideoWhatIfEdits();
    expect(e.elbowFlexDeg).toBe(0);
    expect(e.gripWidthRatio).toBe(1);
    expect(e.romPct).toBe(100);
    expect(e.barPathNodes).toBeNull();
    expect(isWhatIfEdited(e)).toBe(false);
    expect(whatIfEditCount(e)).toBe(0);

    const raw = clampVideoWhatIfEdits({
      elbowFlexDeg: 999,
      kneeFlexDeg: -999,
      heelLiftCm: 7,
      barWeightKg: -500,
      gripWidthRatio: 5,
      benchAngleDeg: 120,
      romPct: 10,
      tempoSec: 20,
      pauseSec: -3,
      elbowFlareDeg: Number.NaN,
      barPathNodes: [
        { phasePct: 80, dxCm: 100, dyCm: -100 },
        { phasePct: 20, dxCm: -2.55, dyCm: 1.24 },
        { phasePct: Number.NaN, dxCm: 1, dyCm: 1 },
        { phasePct: 50, dxCm: 0, dyCm: 0 },
      ],
    });
    expect(raw.elbowFlexDeg).toBe(110);
    expect(raw.kneeFlexDeg).toBe(-90);
    expect(raw.heelLiftCm).toBe(3.5);
    expect(raw.barWeightKg).toBe(-200);
    expect(raw.gripWidthRatio).toBe(1.4);
    expect(raw.benchAngleDeg).toBe(75);
    expect(raw.romPct).toBe(50);
    expect(raw.tempoSec).toBe(12);
    expect(raw.pauseSec).toBe(0);
    expect(raw.elbowFlareDeg).toBe(0);
    expect(raw.barPathNodes?.map((n) => n.phasePct)).toEqual([20, 50, 80]);
    expect(raw.barPathNodes?.map((n) => n.dxCm)).toEqual([-2.6, 0, 30]);
    expect(raw.barPathNodes?.map((n) => n.dyCm)).toEqual([1.2, 0, -30]);
    expect(isWhatIfEdited(raw)).toBe(true);
    expect(whatIfEditCount(raw)).toBeGreaterThan(5);

    const edited = edits({ elbowFlareDeg: -25 });
    expect(isWhatIfEdited(edited)).toBe(true);
    expect(whatIfEditCount(edited)).toBe(1);
    expect(clampVideoWhatIfEdits(null).elbowFlareDeg).toBe(0);
  });

  it('пресеты: список, применение и клампинг', () => {
    const presets = whatIfPresets();
    expect(presets.length).toBeGreaterThanOrEqual(8);
    expect(presets.some((p) => p.id === 'elbows_tucked')).toBe(true);
    expect(presets.some((p) => p.id === 'neutral_wrist')).toBe(true);

    const tucked = applyWhatIfPreset(emptyVideoWhatIfEdits(), 'elbows_tucked');
    expect(tucked.elbowFlareDeg).toBe(-25);
    const merged = applyWhatIfPreset(edits({ kneeFlexDeg: 5 }), 'bench_incline_30');
    expect(merged.benchAngleDeg).toBe(30);
    expect(merged.kneeFlexDeg).toBe(5);
    const unknown = applyWhatIfPreset(edits({ hipShiftCm: 3 }), 'no_such_preset');
    expect(unknown.hipShiftCm).toBe(3);
    const spine = applyWhatIfPreset(edits({ lumbarDeltaDeg: 12, pelvicTiltDeg: 4 }), 'neutral_spine');
    expect(spine.lumbarDeltaDeg).toBe(-7.5);
    expect(spine.pelvicTiltDeg).toBe(0);
  });

  it('classifyWhatIfExercise: присед/тяга/жим/тяга к поясу/сгибание/ТА/общее', () => {
    expect(classifyWhatIfExercise('barbell_back_squat_high_bar')).toBe('SQUAT');
    expect(classifyWhatIfExercise('barbell_deadlift')).toBe('HINGE');
    expect(classifyWhatIfExercise('barbell_bench_press_flat')).toBe('PRESS');
    expect(classifyWhatIfExercise('barbell_bent_over_row')).toBe('PULL');
    expect(classifyWhatIfExercise('barbell_curl')).toBe('CURL');
    expect(classifyWhatIfExercise('lying_leg_curl')).toBe('HINGE');
    expect(classifyWhatIfExercise('power_clean')).toBe('OLYMPIC');
    expect(classifyWhatIfExercise('hanging_leg_raise')).toBe('GENERAL');
    expect(classifyWhatIfExercise(undefined)).toBe('GENERAL');
  });
});

describe('video-whatif: Gaussian Temporal Blending', () => {
  it('temporalWeight: формула w(t)=exp(-((t-t0)^2)/(2σ^2)), симметрия, затухание', () => {
    const sigma = 0.6;
    expect(temporalWeight(0, sigma)).toBe(1);
    expect(temporalWeight(0.6, sigma)).toBeCloseTo(Math.exp(-0.5), 6);
    expect(temporalWeight(-0.6, sigma)).toBeCloseTo(temporalWeight(0.6, sigma), 9);
    expect(temporalWeight(3, sigma)).toBeLessThan(0.001);
    expect(temporalWeight(1, 0)).toBe(0);
    expect(temporalWeight(Number.NaN, sigma)).toBe(0);
  });

  it('effectiveEditsAt: режимы кадр / фаза (σ=0.25·T_phase) / весь подход', () => {
    const base = edits({ elbowFlexDeg: 20, barWeightKg: 10, gripWidthRatio: 1.2, romPct: 80 });
    // Кадр
    const same = effectiveEditsAt(base, { scope: 'frame', frameIndex: 10, anchorFrameIndex: 10 });
    expect(same.weight).toBe(1);
    expect(same.edits.elbowFlexDeg).toBe(20);
    const other = effectiveEditsAt(base, { scope: 'frame', frameIndex: 11, anchorFrameIndex: 10 });
    expect(other.weight).toBe(0);
    expect(isWhatIfEdited(other.edits)).toBe(false);

    // Фаза: T_phase = 2.4 c → σ = 0.6 c; Δt = 0.3 c → w = exp(-0.09 / 0.72) ≈ 0.8825
    const phased = effectiveEditsAt(base, {
      scope: 'phase',
      frameIndex: 12,
      anchorFrameIndex: 10,
      tMs: 1300,
      anchorTMs: 1000,
      phaseDurationSec: 2.4,
    });
    expect(phased.weight).toBeCloseTo(Math.exp(-0.09 / 0.72), 4);
    expect(phased.edits.elbowFlexDeg).toBeCloseTo(20 * Math.exp(-0.09 / 0.72), 0);
    expect(phased.edits.gripWidthRatio).toBeGreaterThan(1);
    expect(phased.edits.gripWidthRatio).toBeLessThan(1.2);
    expect(phased.edits.romPct).toBeGreaterThan(80);
    expect(phased.edits.romPct).toBeLessThan(100);

    const anchor = effectiveEditsAt(base, {
      scope: 'phase',
      frameIndex: 10,
      anchorFrameIndex: 10,
      tMs: 1000,
      anchorTMs: 1000,
      phaseDurationSec: 2.4,
    });
    expect(anchor.weight).toBe(1);
    expect(anchor.edits.elbowFlexDeg).toBe(20);

    const far = effectiveEditsAt(base, {
      scope: 'phase',
      frameIndex: 60,
      anchorFrameIndex: 10,
      tMs: 6000,
      anchorTMs: 1000,
      phaseDurationSec: 2.4,
    });
    expect(far.weight).toBe(0);
    expect(isWhatIfEdited(far.edits)).toBe(false);

    // Весь подход
    const whole = effectiveEditsAt(base, { scope: 'set', frameIndex: 50, anchorFrameIndex: 10 });
    expect(whole.weight).toBe(1);
    expect(whole.edits.elbowFlexDeg).toBe(20);
  });
});

describe('video-whatif: сплайн траектории грифа', () => {
  it('sampleBarPathNodes: узлы проходятся точно, интерполяция плавная и детерминированная', () => {
    const nodes = [
      { phasePct: 10, dxCm: 0, dyCm: 0 },
      { phasePct: 50, dxCm: 4, dyCm: -2 },
      { phasePct: 90, dxCm: 1, dyCm: 3 },
    ];
    expect(sampleBarPathNodes(nodes, 10)).toEqual({ dxCm: 0, dyCm: 0 });
    expect(sampleBarPathNodes(nodes, 50)).toEqual({ dxCm: 4, dyCm: -2 });
    expect(sampleBarPathNodes(nodes, 90)).toEqual({ dxCm: 1, dyCm: 3 });
    expect(sampleBarPathNodes(nodes, 0)).toEqual({ dxCm: 0, dyCm: 0 });
    expect(sampleBarPathNodes(nodes, 100)).toEqual({ dxCm: 1, dyCm: 3 });
    const mid = sampleBarPathNodes(nodes, 30);
    expect(mid.dxCm).toBeGreaterThan(0);
    expect(mid.dxCm).toBeLessThan(4);
    expect(sampleBarPathNodes(nodes, 30)).toEqual(mid);
    expect(sampleBarPathNodes(null, 50)).toEqual({ dxCm: 0, dyCm: 0 });
    expect(sampleBarPathNodes([], 50)).toEqual({ dxCm: 0, dyCm: 0 });
    expect(defaultBarPathNodes().length).toBe(3);
    expect(defaultBarPathNodes().every((n) => n.dxCm === 0 && n.dyCm === 0)).toBe(true);
  });
});

describe('video-whatif: интерактивная правка жима (DoD-11 сценарий 1)', () => {
  it('факт: импинджмент локтей (flare >75°), правка −30° снимает ошибку; forearm stack остаётся нейтральным', () => {
    const pose = benchPose();
    const snapshot = JSON.stringify(pose);
    const fact = computeVideoWhatIf({
      frame: ctx(pose),
      edits: emptyVideoWhatIfEdits(),
      scope: 'frame',
      exerciseSlug: 'barbell_bench_press_flat',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 100,
    });
    expect(fact.feasible).toBe(true);
    expect(fact.edited).toBe(false);
    expect(fact.angles.fact.elbowFlareLeft).toBeGreaterThan(75);
    expect(fact.errors.activeFact).toContain('elbow_flare_impingement');
    expect(fact.errors.activeFact).not.toContain('forearm_stack');
    expect(fact.errors.activeFact).not.toContain('wrist_extension');
    expect(fact.summaryRu).toMatch(/Правок нет/);
    // Мышцы: грудные/дельты/трицепс присутствуют, доли суммируются к 100%.
    const shareSum = fact.muscles.reduce((s, m) => s + m.afterPct, 0);
    expect(shareSum).toBeGreaterThan(99.9);
    expect(shareSum).toBeLessThan(100.1);
    expect(muscle(fact.muscles, 'pectoralis_major_sternocostalis')).toBeTruthy();
    expect(muscle(fact.muscles, 'deltoideus_anterior')).toBeTruthy();
    expect(muscle(fact.muscles, 'triceps_brachii_longum')).toBeTruthy();

    const edit = edits({ elbowFlareDeg: -30 });
    const editSnapshot = JSON.stringify(edit);
    const frameForEdit = ctx(pose);
    const frameSnapshot = JSON.stringify(frameForEdit);
    const edited = computeVideoWhatIf({
      frame: frameForEdit,
      edits: edit,
      scope: 'frame',
      exerciseSlug: 'barbell_bench_press_flat',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 100,
    });
    // Слой правок и контекст кадра не мутируются.
    expect(JSON.stringify(edit)).toBe(editSnapshot);
    expect(JSON.stringify(frameForEdit)).toBe(frameSnapshot);
    expect(edited.edited).toBe(true);
    expect(edited.feasible).toBe(true);
    expect(edited.angles.edited.elbowFlareLeft).toBeLessThan(75);
    expect(edited.angles.edited.elbowFlareLeft).toBeCloseTo((edited.angles.fact.elbowFlareLeft as number) - 30, 0);
    expect(edited.errors.activeEdited).not.toContain('elbow_flare_impingement');
    expect(edited.errors.resolved.map((e) => e.code)).toContain('elbow_flare_impingement');
    expect(edited.errors.introduced).toEqual([]);
    // OriginalTrack неизменен (вход не мутирован), editedPose отличается от факта.
    expect(JSON.stringify(pose)).toBe(snapshot);
    expect(JSON.stringify(edited.factPose)).toBe(JSON.stringify(fact.factPose));
    expect(JSON.stringify(edited.editedPose)).not.toBe(JSON.stringify(fact.factPose));
    // Доли пучков после правки: Σ = 100%, топ-4 отсортированы по |Δ|.
    const sum = edited.muscles.reduce((s, m) => s + m.afterPct, 0);
    expect(sum).toBeGreaterThan(99.9);
    expect(sum).toBeLessThan(100.1);
    expect(edited.topMuscles.length).toBe(4);
    for (let i = 1; i < edited.muscles.length; i++) {
      expect(Math.abs(edited.muscles[i - 1].deltaPct)).toBeGreaterThanOrEqual(Math.abs(edited.muscles[i].deltaPct));
    }
    expect(edited.summaryRu).toMatch(/Факт → Правка/);
    expect(edited.summaryRu).toMatch(/снято ошибок/i);
    expect(edited.noteRu).toMatch(/не диагноз/);
    // Детерминизм.
    const again = computeVideoWhatIf({
      frame: ctx(pose),
      edits: edit,
      scope: 'frame',
      exerciseSlug: 'barbell_bench_press_flat',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 100,
    });
    expect(again).toEqual(edited);
  });

  it('ROM-клампинг: чрезмерное сгибание колена/ТБС ограничивается анатомическим пределом, длины звеньев сохранены', () => {
    const res = computeVideoWhatIf({
      frame: ctx(squatPose(), { barPx: { x: 500, y: 300 } }),
      edits: edits({ kneeFlexDeg: 110, hipFlexDeg: 100 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 120,
    });
    expect(res.romClamped.some((c) => c.startsWith('KNEE_'))).toBe(true);
    expect(res.romClamped.some((c) => c.startsWith('HIP_'))).toBe(true);
    expect(res.angles.edited.kneeLeft).toBeGreaterThanOrEqual(4.5);
    expect(res.angles.edited.kneeLeft as number).toBeLessThan(res.angles.fact.kneeLeft as number);
    expect(res.angles.edited.hipLeft).toBeGreaterThanOrEqual(4.5);
    // Длины звеньев сохранены при повороте (жёсткий поворот вокруг сустава).
    const f = res.factPose;
    const e = res.editedPose;
    // Выходные точки нормализованы и округлены до 0.001 (≈1 px при ширине 1000) — допуск 1 px.
    const dist = (a: WhatIfPosePoint, b: WhatIfPosePoint) => Math.hypot(a.x - b.x, a.y - b.y) * 1000;
    expect(Math.abs(dist(e[23], e[25]) - dist(f[23], f[25]))).toBeLessThan(1);
    expect(Math.abs(dist(e[25], e[27]) - dist(f[25], f[27]))).toBeLessThan(1);
  });

  it('кисть и предплечье: wristExtension вводит залом, пресет neutral_wrist снимает', () => {
    const bad = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ wristExtDeg: 30 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(bad.errors.introduced.map((e) => e.code)).toContain('wrist_extension');
    const fixed = applyWhatIfPreset(edits({ wristExtDeg: 30 }), 'neutral_wrist');
    const res = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: fixed,
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(res.errors.activeEdited).not.toContain('wrist_extension');
    expect(res.angles.edited.wristDeviationLeft).toBeLessThan(WHATIF_ERROR_RULES.wrist_extension_max_deg);
  });
});

describe('video-whatif: интерактивная правка приседа (DoD-11 сценарий 3)', () => {
  const squatCtx = (over: Partial<WhatIfFrameContext> = {}) => ctx(squatPose(), { barPx: { x: 500, y: 300 }, ...over });

  it('факт приседа: квадрицепс/ягодичные/разгибатели в топе; Butt Wink вводится и снимается пресетом', () => {
    const fact = computeVideoWhatIf({
      frame: squatCtx(),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 120,
    });
    expect(fact.feasible).toBe(true);
    expect(fact.angles.fact.kneeLeft).toBeLessThan(100);
    expect(fact.angles.fact.kneeLeft).toBeGreaterThan(30);
    const groupSum = (g: string) => fact.muscles.filter((m) => m.groupId === g).reduce((s, m) => s + m.afterPct, 0);
    expect(groupSum('quadriceps')).toBeGreaterThan(groupSum('chest'));
    expect(groupSum('glutes')).toBeGreaterThan(groupSum('chest'));
    expect(groupSum('spinal_erectors')).toBeGreaterThan(0);
    expect(fact.errors.activeFact).not.toContain('butt_wink');

    const wink = computeVideoWhatIf({
      frame: squatCtx(),
      edits: edits({ lumbarDeltaDeg: 10 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 120,
    });
    expect(wink.errors.activeEdited).toContain('butt_wink');
    expect(wink.errors.introduced.map((e) => e.code)).toContain('butt_wink');
    const winkItem = wink.errors.introduced.find((e) => e.code === 'butt_wink');
    expect(winkItem?.thresholdRu).toMatch(/7\.5/);
    expect(winkItem?.threshold).toBe(WHATIF_ERROR_RULES.butt_wink_delta_deg);

    const fixed = computeVideoWhatIf({
      frame: squatCtx(),
      edits: applyWhatIfPreset(edits({ lumbarDeltaDeg: 10 }), 'neutral_spine'),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      sex: 'MALE',
      bodyMassKg: 80,
      loadKg: 120,
    });
    expect(fixed.errors.activeEdited).not.toContain('butt_wink');
  });

  it('пятка (heel_lift), вальгус (knee_valgus), наклон таза и кифоз дают ErrorDiff по единым порогам', () => {
    const heel = computeVideoWhatIf({
      frame: squatCtx(),
      edits: edits({ heelLiftCm: 2.5 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(heel.errors.activeEdited).toContain('heel_lift');
    const heelResolved = computeVideoWhatIf({
      frame: squatCtx(),
      edits: applyWhatIfPreset(edits({ heelLiftCm: 2.5 }), 'heels_down'),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(heelResolved.errors.activeEdited).not.toContain('heel_lift');

    const valgus = computeVideoWhatIf({
      frame: squatCtx({ phasePct: 50 }),
      edits: edits({ kneeValgusDeg: 8 }),
      scope: 'set',
      plane: 'FRONTAL',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(valgus.errors.activeEdited).toContain('knee_valgus');

    const spine = computeVideoWhatIf({
      frame: squatCtx(),
      edits: edits({ thoracicDeltaDeg: 12, pelvicTiltDeg: 12, cervicalDeltaDeg: 25 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(spine.errors.activeEdited).toEqual(
      expect.arrayContaining(['thoracic_kyphosis', 'pelvic_tilt', 'cervical_hyperextension']),
    );
  });

  it('L4–L5 инвариантен к нижним сегментам: правки колена/ТБС/голеностопа не меняют момент LUMBAR', () => {
    const base = computeVideoWhatIf({
      frame: squatCtx(),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      bodyMassKg: 80,
      loadKg: 120,
    });
    const lumbarBefore = base.joints.find((j) => j.joint === 'LUMBAR')?.momentFactNm;
    expect(typeof lumbarBefore).toBe('number');
    for (const partial of [{ kneeFlexDeg: 10 }, { hipFlexDeg: 10 }, { ankleFlexDeg: 10 }, { heelLiftCm: 2 }]) {
      const res = computeVideoWhatIf({
        frame: squatCtx(),
        edits: edits(partial),
        scope: 'set',
        exerciseSlug: 'barbell_back_squat_high_bar',
        bodyMassKg: 80,
        loadKg: 120,
      });
      const lumbarAfter = res.joints.find((j) => j.joint === 'LUMBAR')?.momentEditedNm;
      expect(lumbarAfter).toBeCloseTo(lumbarBefore as number, 1);
    }
    // А правка наклона корпуса меняет момент LUMBAR (верхние сегменты).
    const lean = computeVideoWhatIf({
      frame: squatCtx(),
      edits: edits({ torsoLeanDeg: 15 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      bodyMassKg: 80,
      loadKg: 120,
    });
    const lumbarLean = lean.joints.find((j) => j.joint === 'LUMBAR')?.momentEditedNm as number;
    expect(Math.abs(lumbarLean - (lumbarBefore as number))).toBeGreaterThan(0.5);
  });

  it('инвентарь/параметры: вес грифа, хват, скамья, постановка, сплайн и смещение грифа меняют расчёт', () => {
    const baseBench = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      bodyMassKg: 80,
      loadKg: 100,
    });
    const heavier = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ barWeightKg: 40 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      bodyMassKg: 80,
      loadKg: 100,
    });
    const shBefore = baseBench.joints.find((j) => j.joint === 'SHOULDER')?.momentFactNm as number;
    const shAfter = heavier.joints.find((j) => j.joint === 'SHOULDER')?.momentEditedNm as number;
    expect(shAfter).toBeGreaterThan(shBefore);
    expect(heavier.parameters.barWeightKg).toBe(140);
    expect(heavier.summaryRu).toMatch(/вес грифа \+40 кг/);

    // Узкий хват → больше доля трицепса; широкий → грудных.
    const narrow = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ gripWidthRatio: 0.85 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const wide = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ gripWidthRatio: 1.15 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const tri = (r: typeof narrow) =>
      r.muscles.filter((m) => m.groupId === 'triceps').reduce((s, m) => s + m.afterPct, 0);
    expect(tri(narrow)).toBeGreaterThan(tri(baseBench));
    expect(tri(wide)).toBeLessThan(tri(narrow));

    // Скамья 30° → доля ключичной грудной растёт.
    const incline = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: applyWhatIfPreset(emptyVideoWhatIfEdits(), 'bench_incline_30'),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const clavBefore = muscle(baseBench.muscles, 'pectoralis_major_clavicularis')?.afterPct ?? 0;
    const clavAfter = muscle(incline.muscles, 'pectoralis_major_clavicularis')?.afterPct ?? 0;
    expect(clavAfter).toBeGreaterThan(clavBefore);
    expect(incline.parameters.benchAngleDeg).toBe(30);

    // Ширина постановки (присед) → доля аддукторов растёт (geometry_modifiers).
    const sq = (edit: Partial<VideoWhatIfEdits>) =>
      computeVideoWhatIf({
        frame: squatCtx(),
        edits: edits(edit),
        scope: 'set',
        exerciseSlug: 'barbell_back_squat_high_bar',
        loadKg: 100,
      });
    const add = (r: ReturnType<typeof sq>) => muscle(r.muscles, 'adductor_magnus')?.afterPct ?? 0;
    expect(add(sq({ stanceWidthCm: 12 }))).toBeGreaterThan(add(sq({})));
    expect(add(sq({ stanceWidthCm: -12 }))).toBeLessThan(add(sq({})));

    // Смещение грифа по X меняет плечо и моменты; сплайн — тоже.
    const shifted = computeVideoWhatIf({
      frame: ctx(benchPose(), { barPx: { x: 460, y: 80 } }),
      edits: edits({ barOffsetXCm: 10 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(shifted.barEditedPx?.x).toBe(460 + 10 / 0.25);
    expect(shifted.parameters.barOffsetCm).toEqual({ x: 10, y: 0 });
    const spline = computeVideoWhatIf({
      frame: ctx(benchPose(), { phasePct: 50 }),
      edits: edits({
        barPathNodes: [
          { phasePct: 20, dxCm: 0, dyCm: 0 },
          { phasePct: 50, dxCm: 6, dyCm: 0 },
          { phasePct: 85, dxCm: 0, dyCm: 0 },
        ],
      }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(spline.barEditedPx?.x).toBeCloseTo(470 + 6 / 0.25, 1);
    expect(spline.parameters.barOffsetCm.x).toBeCloseTo(6, 1);

    // Параметры повтора (темп/пауза/ROM).
    const tempo = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: applyWhatIfPreset(edits({ romPct: 90 }), 'tempo_3_1'),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(tempo.parameters.tempoSec).toBe(3);
    expect(tempo.parameters.pauseSec).toBe(1);
    expect(tempo.parameters.timeUnderTensionSec).toBe(4);
    expect(tempo.parameters.romPct).toBe(90);
  });

  it('область правки «фаза» масштабирует эффективные правки на кадре (Gaussian)', () => {
    const pose = squatPose();
    const edit = edits({ kneeFlexDeg: 10 });
    const anchor = computeVideoWhatIf({
      frame: ctx(pose, { frameIndex: 10, tMs: 1000, barPx: { x: 500, y: 300 } }),
      edits: edit,
      scope: 'phase',
      anchorFrameIndex: 10,
      anchorTMs: 1000,
      phaseDurationSec: 2.4,
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    const neighbor = computeVideoWhatIf({
      frame: ctx(pose, { frameIndex: 13, tMs: 1300, barPx: { x: 500, y: 300 } }),
      edits: edit,
      scope: 'phase',
      anchorFrameIndex: 10,
      anchorTMs: 1000,
      phaseDurationSec: 2.4,
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(anchor.weight).toBe(1);
    expect(neighbor.weight).toBeGreaterThan(0);
    expect(neighbor.weight).toBeLessThan(1);
    const kneeDelta = (r: typeof anchor) =>
      Math.abs((r.angles.edited.kneeLeft as number) - (r.angles.fact.kneeLeft as number));
    expect(kneeDelta(anchor)).toBeGreaterThan(kneeDelta(neighbor));
    expect(kneeDelta(neighbor)).toBeGreaterThan(0);

    // frame-охват: на другом кадре правка не применяется.
    const off = computeVideoWhatIf({
      frame: ctx(pose, { frameIndex: 13, barPx: { x: 500, y: 300 } }),
      edits: edit,
      scope: 'frame',
      anchorFrameIndex: 10,
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(off.weight).toBe(0);
    expect(off.angles.edited.kneeLeft).toBe(off.angles.fact.kneeLeft);
    expect(off.summaryRu).toMatch(/не применяется/);
  });
});

describe('video-whatif: целевой ориентир JSON и устойчивость', () => {
  it('buildWhatIfTargetCueJson/parseWhatIfTargetCueJson: round-trip, клампинг, ошибки', () => {
    const edit = edits({ elbowFlareDeg: -25 });
    const res = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edit,
      scope: 'phase',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const json = buildWhatIfTargetCueJson({
      edits: edit,
      scope: 'phase',
      anchorFrameIndex: 7,
      anchorTMs: 700,
      exerciseSlug: 'barbell_bench_press_flat',
      result: res,
    });
    const parsed = JSON.parse(json);
    expect(parsed.schema).toBe(WHATIF_SCHEMA);
    expect(parsed.scope).toBe('phase');
    expect(parsed.edits.elbowFlareDeg).toBe(-25);
    expect(parsed.derived.topMuscles.length).toBeLessThanOrEqual(4);
    expect(json).not.toMatch(/https?:\/\//);
    const back = parseWhatIfTargetCueJson(json);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.value.edits.elbowFlareDeg).toBe(-25);
      expect(back.value.scope).toBe('phase');
      expect(back.value.anchorFrameIndex).toBe(7);
      expect(back.value.anchorTMs).toBe(700);
      expect(back.value.exerciseSlug).toBe('barbell_bench_press_flat');
      expect(back.value.derived.editCount).toBe(1);
    }
    expect(parseWhatIfTargetCueJson('not json').ok).toBe(false);
    expect(parseWhatIfTargetCueJson('{"schema":"other"}').ok).toBe(false);
    const bad = parseWhatIfTargetCueJson(
      JSON.stringify({ schema: WHATIF_SCHEMA, edits: { heelLiftCm: 99, elbowFlareDeg: -999 } }),
    );
    expect(bad.ok).toBe(true);
    if (bad.ok) {
      expect(bad.value.edits.heelLiftCm).toBe(3.5);
      expect(bad.value.edits.elbowFlareDeg).toBe(-60);
      expect(bad.value.scope).toBe('frame');
    }
  });

  it('битые/пустые данные: не бросает, feasible=false, без выдуманных чисел', () => {
    const inputs: Array<WhatIfFrameContext> = [
      ctx(null),
      ctx([]),
      ctx(Array.from({ length: 33 }, () => ({ x: Number.NaN, y: Number.NaN, visibility: 0 }) as WhatIfPosePoint)),
      ctx(blankPose().slice(0, 5)),
    ];
    for (const frame of inputs) {
      const res = computeVideoWhatIf({ frame, edits: edits({ elbowFlareDeg: -20 }), scope: 'set' });
      expect(res.feasible).toBe(false);
      expect(res.muscles).toEqual([]);
      expect(res.topMuscles).toEqual([]);
      expect(res.joints).toEqual([]);
      expect(res.errors.resolved).toEqual([]);
      expect(res.summaryRu).toMatch(/Недостаточно данных/);
      expect(res.noteRu).toMatch(/не диагноз/);
    }
    const weird = computeVideoWhatIf({
      frame: ctx(benchPose(), { width: 0, height: -5, cmPerPx: Number.NaN, barPx: null, landmarks: benchPose() }),
      edits: {
        ...emptyVideoWhatIfEdits(),
        elbowFlareDeg: Number.NaN,
        barPathNodes: [{ phasePct: Number.NaN, dxCm: 1, dyCm: 1 }],
      } as VideoWhatIfEdits,
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
    });
    expect(weird.feasible).toBe(true);
    expect(Number.isFinite(weird.summaryRu.length)).toBe(true);
    // barPx=null → fallback точки грифа по запястьям (barSource='wrists'), а не выдуманный ноль.
    expect(weird.barSource).toBe('wrists');
    expect(weird.barFactPx).not.toBeNull();
    expect(weird.barEditedPx).not.toBeNull();
  });

  it('производительность: пересчёт кадра укладывается в бюджет ≤16 мс (цель DoD-11)', () => {
    const pose = benchPose();
    const frame = ctx(pose);
    const edit = edits({ elbowFlareDeg: -25, barWeightKg: 20, kneeFlexDeg: 5 });
    const args = {
      frame,
      edits: edit,
      scope: 'set' as const,
      exerciseSlug: 'barbell_bench_press_flat',
      sex: 'MALE' as const,
      bodyMassKg: 80,
      loadKg: 100,
    };
    for (let i = 0; i < 10; i++) computeVideoWhatIf(args);
    // Медиана времени вызова устойчива к GC-всплескам под параллельной нагрузкой (цель DoD-11 ≤16 мс).
    const times: number[] = [];
    const N = 60;
    for (let i = 0; i < N; i++) {
      const t0 = performance.now();
      computeVideoWhatIf(args);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(N / 2)];
    expect(median).toBeLessThan(16);
  });
});

describe('video-whatif: прямой солвер drag, live 3D retarget и ROM-профиль подхода', () => {
  it('computeJointDragEdit: все 8 манипуляторов работают детерминированно, без мутации входа и < 2 мс', () => {
    const pose = squatPose();
    const poseSnap = JSON.stringify(pose);
    const startEdits = emptyVideoWhatIfEdits();
    const editSnap = JSON.stringify(startEdits);
    const dims = { width: 640, height: 480, cmPerPx: 0.25, barFactPx: { x: 371, y: 154 }, plane: 'SAGITTAL' as const };
    const kinds: Array<{ kind: WhatIfDragJointKind; x: number; y: number }> = [
      { kind: 'shoulder', x: 0.62, y: 0.34 },
      { kind: 'elbow', x: 0.62, y: 0.38 },
      { kind: 'wrist', x: 0.65, y: 0.25 },
      { kind: 'hip', x: 0.38, y: 0.52 },
      { kind: 'knee', x: 0.72, y: 0.56 },
      { kind: 'ankle', x: 0.54, y: 0.66 },
      { kind: 'torso', x: 0.64, y: 0.3 },
      { kind: 'bar', x: 0.68, y: 0.26 },
    ];
    for (const c of kinds) {
      const r1 = computeJointDragEdit(pose, startEdits, c.kind, 'L', c.x, c.y, dims);
      const r2 = computeJointDragEdit(pose, startEdits, c.kind, 'L', c.x, c.y, dims);
      expect(r2).toEqual(r1);
      expect(Number.isFinite(r1.beforeDeg)).toBe(true);
      expect(Number.isFinite(r1.afterDeg)).toBe(true);
      expect(r1.deltaDeg).toBeCloseTo(r1.afterDeg - r1.beforeDeg, 1);
      expect(r1.labelRu.length).toBeGreaterThan(2);
      expect(r1.labelEn.length).toBeGreaterThan(2);
      expect(isWhatIfEdited(r1.edits)).toBe(true);
    }
    // Вход не мутируется.
    expect(JSON.stringify(pose)).toBe(poseSnap);
    expect(JSON.stringify(startEdits)).toBe(editSnap);

    // 100-drag бенчмарк (цель: медиана < 2 мс, даже вместе с computeVideoWhatIf < 16 мс).
    const dragTimes: number[] = [];
    for (let i = 0; i < 100; i++) {
      const tx = 0.56 + (i % 10) * 0.01;
      const t0 = performance.now();
      computeJointDragEdit(pose, startEdits, 'torso', 'center', tx, 0.32, dims);
      dragTimes.push(performance.now() - t0);
    }
    dragTimes.sort((a, b) => a - b);
    expect(dragTimes[50]).toBeLessThan(2);

    // Фронтальный drag колена меняет kneeValgusDeg.
    const frontal = blankPose();
    put(frontal, 23, 0.44, 0.48);
    put(frontal, 24, 0.56, 0.48);
    put(frontal, 25, 0.42, 0.65);
    put(frontal, 26, 0.58, 0.65);
    put(frontal, 27, 0.42, 0.82);
    put(frontal, 28, 0.58, 0.82);
    put(frontal, 11, 0.4, 0.3);
    put(frontal, 12, 0.6, 0.3);
    const valgusDrag = computeJointDragEdit(frontal, startEdits, 'knee', 'left', 0.49, 0.65, {
      width: 640,
      height: 480,
      plane: 'FRONTAL',
    });
    expect(valgusDrag.edits.kneeValgusDeg).toBeGreaterThan(5);
  });

  it('buildWhatIfRetarget: отдаёт валидные 3D кватернионы (ghost vs edited) и карту активаций 0..1', () => {
    const pose = squatPose();
    const fact = computeVideoWhatIf({
      frame: ctx(pose, { barPx: { x: 500, y: 300 } }),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    const world = syntheticRetargetWorldLandmarks(110);
    const same = buildWhatIfRetarget(fact, world);
    expect(same.editedRetarget).not.toBeNull();
    expect(same.ghostRetarget).not.toBeNull();
    expect(same.editedRetarget).toEqual(same.ghostRetarget);
    expect(Object.keys(same.editedRetarget!.quaternions).length).toBeGreaterThanOrEqual(10);
    const vals = Object.values(same.muscleActivations);
    expect(vals.length).toBeGreaterThan(5);
    expect(vals.every((v) => v >= 0 && v <= 1 && Number.isFinite(v))).toBe(true);
    expect(Math.max(...vals)).toBeCloseTo(1, 3);

    const edited = computeVideoWhatIf({
      frame: ctx(pose, { barPx: { x: 500, y: 300 } }),
      edits: edits({ torsoLeanDeg: 25, kneeFlexDeg: 15 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    const diff = buildWhatIfRetarget(edited, world);
    expect(diff.editedRetarget).not.toEqual(diff.ghostRetarget);
    expect(diff.editedRetarget!.quaternions.Spine).not.toEqual(diff.ghostRetarget!.quaternions.Spine);
    // Фолбэк без worldLandmarks.
    const noWorld = buildWhatIfRetarget(edited, null);
    expect(noWorld.editedRetarget).not.toBeNull();
    expect(noWorld.ghostRetarget).not.toBeNull();
    // Недостаточно точек.
    const broken = computeVideoWhatIf({ frame: ctx(null), edits: emptyVideoWhatIfEdits() });
    expect(buildWhatIfRetarget(broken)).toEqual({
      editedRetarget: null,
      ghostRetarget: null,
      muscleActivations: {},
    });
  });

  it('computeWhatIfSetProfile: Bottom/Mid/Top ROM зоны (Σ=100±0.1) и кривые Bottom→Top', () => {
    const pose = squatPose();
    const frames: WhatIfFrameContext[] = [0, 15, 30, 45, 55, 70, 85, 100].map((phasePct, i) => ({
      frameIndex: i,
      totalFrames: 8,
      tMs: i * 400,
      phasePct,
      width: 1000,
      height: 1000,
      cmPerPx: 0.25,
      barPx: { x: 500 + (phasePct === 55 ? 20 : 0), y: 300 },
      landmarks: pose,
    }));
    const profile = computeWhatIfSetProfile(frames, edits({ torsoLeanDeg: 15, barWeightKg: 20 }), {
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
      bodyMassKg: 80,
      sex: 'MALE',
    });
    expect(profile.schema).toBe(WHATIF_SCHEMA);
    expect(profile.framesUsed).toBe(8);
    expect(profile.romCurvePoints).toHaveLength(8);
    expect(profile.romCurvePoints[0].phasePct).toBe(0);
    expect(profile.romCurvePoints[7].phasePct).toBe(100);
    for (const zone of [profile.romZones.bottom, profile.romZones.mid, profile.romZones.top]) {
      const sum = Object.values(zone).reduce((s, v) => s + v, 0);
      expect(sum).toBeGreaterThan(99.9);
      expect(sum).toBeLessThan(100.1);
    }
    expect(profile.topBundles.length).toBeGreaterThan(0);
    expect(Object.keys(profile.peaks).length).toBeGreaterThan(5);
  });
});

describe('video-whatif: регрессии ревью (плечо/ТБС, вальгус, fallback грифа, устойчивость)', () => {
  it('сгибание плеча УВЕЛИЧИВАЕТ угол hip–shoulder–elbow; разгибание за пределы ROM клампится', () => {
    const pose = benchPose();
    const fact = computeVideoWhatIf({
      frame: ctx(pose),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const sh0 = fact.angles.fact.shoulderLeft as number;
    const flexed = computeVideoWhatIf({
      frame: ctx(pose),
      edits: edits({ shoulderFlexDeg: 20 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(flexed.angles.edited.shoulderLeft as number).toBeGreaterThan(sh0 + 10);
    const extended = computeVideoWhatIf({
      frame: ctx(pose),
      edits: edits({ shoulderFlexDeg: -90 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(extended.angles.edited.shoulderLeft as number).toBeLessThan(sh0);
    expect(extended.angles.edited.shoulderLeft as number).toBeGreaterThanOrEqual(0);
    // Гиперфлексия за 180° клампится до 180° (а не перескакивает через 0).
    const maxFlex = computeVideoWhatIf({
      frame: ctx(pose),
      edits: edits({ shoulderFlexDeg: 110 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(maxFlex.romClamped.some((c) => c.startsWith('SHOULDER_'))).toBe(true);
    expect(maxFlex.angles.edited.shoulderLeft as number).toBeGreaterThan(170);
    expect(maxFlex.angles.edited.shoulderLeft as number).toBeLessThanOrEqual(180);
  });

  it('разгибание ТБС за 180° клампится (без перескока угла) и помечается ROM-клампом', () => {
    const res = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ hipFlexDeg: -30 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    // В позе жима угол ТБС ≈171°: разгибание -30° упирается в 180°, а не перескакивает на 141°.
    expect(res.romClamped.some((c) => c.startsWith('HIP_'))).toBe(true);
    expect(res.angles.edited.hipLeft as number).toBeLessThanOrEqual(180);
    expect(res.angles.edited.hipLeft as number).toBeGreaterThanOrEqual((res.angles.fact.hipLeft as number) - 1);
  });

  it('вальгус во фронтальной проекции двигает колени К ЦЕНТРУ; в сагиттальной — не формирует ошибку', () => {
    // Фронтальная стойка: колени изначально разведены наружу.
    const frontal = blankPose();
    for (const s of [
      { sh: 11, el: 13, wr: 15, pk: 17, ix: 19, th: 21, hip: 23, kn: 25, an: 27, heel: 29, toe: 31 },
      { sh: 12, el: 14, wr: 16, pk: 18, ix: 20, th: 22, hip: 24, kn: 26, an: 28, heel: 30, toe: 32 },
    ]) {
      const side = s.sh === 11 ? -1 : 1;
      put(frontal, s.sh, 0.5 + 0.05 * side, 0.32);
      put(frontal, s.el, 0.5 + 0.1 * side, 0.45);
      put(frontal, s.wr, 0.5 + 0.12 * side, 0.56);
      put(frontal, s.pk, 0.5 + 0.12 * side, 0.55);
      put(frontal, s.ix, 0.5 + 0.12 * side, 0.58);
      put(frontal, s.th, 0.5 + 0.1 * side, 0.56);
      put(frontal, s.hip, 0.5 + 0.04 * side, 0.48);
      put(frontal, s.kn, 0.5 + 0.2 * side, 0.62);
      put(frontal, s.an, 0.5 + 0.08 * side, 0.76);
      put(frontal, s.heel, 0.5 + 0.06 * side, 0.79);
      put(frontal, s.toe, 0.5 + 0.13 * side, 0.79);
    }
    put(frontal, 0, 0.5, 0.2);
    const fact = computeVideoWhatIf({
      frame: ctx(frontal, { barPx: null }),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      plane: 'FRONTAL',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    const leftKnee0 = Math.abs((fact.factPose[25].x as number) - 0.5);
    const rightKnee0 = Math.abs((fact.factPose[26].x as number) - 0.5);
    const valgus = computeVideoWhatIf({
      frame: ctx(frontal, { barPx: null }),
      edits: edits({ kneeValgusDeg: 8 }),
      scope: 'set',
      plane: 'FRONTAL',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(valgus.errors.activeEdited).toContain('knee_valgus');
    // Колени сместились к центру (модуль x-отклонения от середины таза уменьшился).
    expect(Math.abs((valgus.editedPose[25].x as number) - 0.5)).toBeLessThan(leftKnee0);
    expect(Math.abs((valgus.editedPose[26].x as number) - 0.5)).toBeLessThan(rightKnee0);
    // Сагиттальная плоскость: визуального вальгуса нет, ошибка не формируется, note честный.
    const sag = computeVideoWhatIf({
      frame: ctx(squatPose(), { barPx: { x: 500, y: 300 } }),
      edits: edits({ kneeValgusDeg: 8 }),
      scope: 'set',
      plane: 'SAGITTAL',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(sag.errors.activeEdited).not.toContain('knee_valgus');
    expect(sag.noteRu).toMatch(/фронтальной\/диагональной проекции/);
    expect(sag.editedPose[25]).toEqual(sag.factPose[25]);
  });

  it('без barPx (реальный MP4): fallback точки грифа по запястьям — вес/смещение работают, barSource=wrists', () => {
    const pose = benchPose();
    const noBar = computeVideoWhatIf({
      frame: ctx(pose, { barPx: null }),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      bodyMassKg: 80,
      loadKg: 100,
    });
    expect(noBar.feasible).toBe(true);
    expect(noBar.barSource).toBe('wrists');
    expect(noBar.barFactPx).toBeTruthy();
    // Точка — середина запястий (15/16) в пикселях кадра (width=1000).
    const expectedX = ((pose[15].x + pose[16].x) / 2) * 1000;
    expect(noBar.barFactPx?.x).toBeCloseTo(expectedX, 1);
    expect(noBar.noteRu).toMatch(/середине запястий/);
    const sh0 = noBar.joints.find((j) => j.joint === 'SHOULDER')?.momentFactNm as number;
    expect(sh0).toBeGreaterThan(0);
    const heavier = computeVideoWhatIf({
      frame: ctx(pose, { barPx: null }),
      edits: edits({ barWeightKg: 40, barOffsetXCm: 10 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      bodyMassKg: 80,
      loadKg: 100,
    });
    expect(heavier.barSource).toBe('wrists');
    expect(heavier.barEditedPx?.x).toBeCloseTo((noBar.barFactPx?.x as number) + 10 / 0.25, 1);
    const sh1 = heavier.joints.find((j) => j.joint === 'SHOULDER')?.momentEditedNm as number;
    expect(sh1).toBeGreaterThan(sh0);
  });

  it('feasible=false: torso-правка не формирует introduced-ошибок; классификация и парсер устойчивы', () => {
    const broken = computeVideoWhatIf({
      frame: ctx(null),
      edits: edits({ thoracicDeltaDeg: 15, cervicalDeltaDeg: 25, kneeValgusDeg: 10 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
    });
    expect(broken.feasible).toBe(false);
    expect(broken.errors).toEqual({ activeFact: [], activeEdited: [], resolved: [], introduced: [] });

    // Парсер: массив вместо edits, огромный текст, длинные строки.
    expect(parseWhatIfTargetCueJson(JSON.stringify({ schema: WHATIF_SCHEMA, edits: [] })).ok).toBe(false);
    expect(parseWhatIfTargetCueJson('x'.repeat(200001)).ok).toBe(false);
    const long = parseWhatIfTargetCueJson(
      JSON.stringify({
        schema: WHATIF_SCHEMA,
        exerciseSlug: 's'.repeat(500),
        edits: { elbowFlareDeg: -10 },
        derived: {
          resolved: ['a'.repeat(200)],
          summaryRu: 'y'.repeat(1000),
          topMuscles: [{ bundleId: 'b'.repeat(200) }],
        },
      }),
    );
    expect(long.ok).toBe(true);
    if (long.ok) {
      expect((long.value.exerciseSlug as string).length).toBeLessThanOrEqual(120);
      expect(long.value.derived.resolved[0].length).toBeLessThanOrEqual(48);
      expect(long.value.derived.topMuscles[0].bundleId.length).toBeLessThanOrEqual(80);
    }

    // Gaussian масштабирует и узлы сплайна.
    const nodes = [{ phasePct: 50, dxCm: 10, dyCm: -4 }];
    const scaled = effectiveEditsAt(edits({ barPathNodes: nodes }), {
      scope: 'phase',
      frameIndex: 0,
      anchorFrameIndex: 0,
      tMs: 500,
      anchorTMs: 0,
      phaseDurationSec: 2.4,
    });
    expect(scaled.weight).toBeGreaterThan(0);
    expect(scaled.weight).toBeLessThan(1);
    expect(Math.abs(scaled.edits.barPathNodes?.[0].dxCm ?? 0)).toBeLessThan(10);
    expect(Math.abs(scaled.edits.barPathNodes?.[0].dxCm ?? 0)).toBeGreaterThan(0);
  });
});

describe('video-whatif: регрессии второго ревью (точной носки, плоскость/таз, geometry_modifiers, Y-сдвиг)', () => {
  it('голеностоп без видимого носка → null (не выдуманный 0°), с носком — угол', () => {
    const noToe = benchPose();
    noToe[31] = { x: 0, y: 0, visibility: 0 };
    const res = computeVideoWhatIf({
      frame: ctx(noToe),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(res.angles.fact.ankleLeft).toBeNull();
    expect(res.angles.fact.ankleRight).not.toBeNull();
  });

  it('наклон скамьи (bench_incline_30) не меняет доли пучков приседа — geometry_modifiers только для жима', () => {
    const squatCtx = () => ctx(squatPose(), { barPx: { x: 500, y: 300 } });
    const fact = computeVideoWhatIf({
      frame: squatCtx(),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 120,
    });
    const incline = computeVideoWhatIf({
      frame: squatCtx(),
      edits: applyWhatIfPreset(emptyVideoWhatIfEdits(), 'bench_incline_30'),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 120,
    });
    expect(incline.parameters.benchAngleDeg).toBe(30);
    const clav = (r: typeof fact) => muscle(r.muscles, 'pectoralis_major_clavicularis')?.afterPct ?? 0;
    expect(clav(incline)).toBeCloseTo(clav(fact), 6);
    // Жим: пресет по-прежнему поднимает ключичную грудную (модификатор работает для PRESS).
    const pressFact = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const pressIncline = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: applyWhatIfPreset(emptyVideoWhatIfEdits(), 'bench_incline_30'),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(clav(pressIncline)).toBeGreaterThan(clav(pressFact));
  });

  it('смещение грифа вверх (+см) уменьшает y-пиксель на totalDy·pxPerCm; Node-сдвиг сплайна — тот же знак', () => {
    const base = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const up = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ barOffsetYCm: 10 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(up.parameters.barOffsetCm).toEqual({ x: 0, y: 10 });
    expect(up.barEditedPx?.y).toBeCloseTo((base.barFactPx?.y as number) - 10 / 0.25, 1);
    const node = computeVideoWhatIf({
      frame: ctx(benchPose(), { phasePct: 50 }),
      edits: edits({ barPathNodes: [{ phasePct: 50, dxCm: 0, dyCm: 8 }] }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(node.barEditedPx?.y).toBeCloseTo((base.barFactPx?.y as number) - 8 / 0.25, 1);
  });

  it('NaN visibility отбрасывает точку (без ложного угла); все NaN visibility → feasible=false', () => {
    const weird = benchPose();
    weird[15] = { ...weird[15], visibility: Number.NaN };
    const res = computeVideoWhatIf({
      frame: ctx(weird),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(res.feasible).toBe(true);
    expect(res.angles.fact.elbowLeft).toBeNull();
    expect(res.angles.fact.elbowRight).not.toBeNull();

    const allBad = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: Number.NaN }));
    const broken = computeVideoWhatIf({
      frame: ctx(allBad),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(broken.feasible).toBe(false);
  });

  it('Gaussian далеко от якоря (охват phase): weight=0 и summary честно про «вне области действия»', () => {
    const far = computeVideoWhatIf({
      frame: ctx(benchPose(), { tMs: 3000 }),
      edits: edits({ elbowFlexDeg: 10 }),
      scope: 'phase',
      anchorFrameIndex: 10,
      anchorTMs: 0,
      phaseDurationSec: 2.4,
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(far.weight).toBe(0);
    expect(far.summaryRu).toMatch(/вне области действия/);
    expect(far.summaryRu).not.toMatch(/только выбранный кадр/);
  });

  it('плечо: правка и отчёт в фронтальной позе с разведёнными тазобедренными согласованы (ипсилатеральный таз)', () => {
    const frontal = benchPose();
    // Раздвигаем таз в стороны: hipL/hipR не совпадают с серединой (как во фронтальном ракурсе).
    put(frontal, 23, 0.26, 0.38);
    put(frontal, 24, 0.38, 0.38);
    const fact = computeVideoWhatIf({
      frame: ctx(frontal),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const flexed = computeVideoWhatIf({
      frame: ctx(frontal),
      edits: edits({ shoulderFlexDeg: 20 }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const deltaL = (flexed.angles.edited.shoulderLeft as number) - (fact.angles.fact.shoulderLeft as number);
    const deltaR = (flexed.angles.edited.shoulderRight as number) - (fact.angles.fact.shoulderRight as number);
    expect(deltaL).toBeGreaterThan(15);
    expect(deltaL).toBeLessThan(25);
    expect(deltaR).toBeGreaterThan(15);
    expect(deltaR).toBeLessThan(25);
  });
});

describe('video-whatif: замкнутая цепь (Two-Bone IK, closedChainIk)', () => {
  function normToPx(p: WhatIfPosePoint, width = 1000, height = 1000): { x: number; y: number } {
    return { x: p.x * width, y: p.y * height };
  }
  function distPx(a: WhatIfPosePoint, b: WhatIfPosePoint, width = 1000, height = 1000): number {
    return Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  }

  it('closedChainIk=false по умолчанию: поведение и результат прежние, IK не вмешивается', () => {
    expect(emptyVideoWhatIfEdits().closedChainIk).toBe(false);
    const defaultEdit = edits({ elbowFlexDeg: 30 });
    const explicitOff = edits({ elbowFlexDeg: 30, closedChainIk: false });
    expect(defaultEdit).toEqual(explicitOff);
    expect(defaultEdit.closedChainIk).toBe(false);
    const common = {
      scope: 'set' as const,
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    };
    const a = computeVideoWhatIf({ frame: ctx(benchPose()), edits: defaultEdit, ...common });
    const b = computeVideoWhatIf({ frame: ctx(benchPose()), edits: explicitOff, ...common });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.closedChain).toEqual({ enabled: false, armsSolved: 0, legsSolved: 0, residualCm: 0, reachClamped: false });
    // Сгибание локтя без замкнутой цепи уводит кисть с грифа — IK не подтягивает её обратно.
    const wrist = normToPx(a.editedPose[15]);
    const bar = a.barEditedPx as { x: number; y: number };
    expect(Math.hypot(wrist.x - bar.x, wrist.y - bar.y) * 0.25).toBeGreaterThan(5);
    expect(a.summaryRu).not.toMatch(/Замкнутая цепь/);
    expect(a.noteRu).not.toMatch(/Two-Bone IK/);
  });

  it('closedChainIk=true + наклон корпуса: кисти на цели грифа, длины звеньев сохранены', () => {
    const res = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ torsoLeanDeg: -6, closedChainIk: true }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(res.closedChain.enabled).toBe(true);
    expect(res.closedChain.armsSolved).toBe(2);
    expect(res.closedChain.legsSolved).toBe(2);
    expect(res.closedChain.reachClamped).toBe(false);
    expect(res.closedChain.residualCm).toBe(0);
    const bar = res.barEditedPx as { x: number; y: number };
    for (const wrIdx of [15, 16]) {
      const p = normToPx(res.editedPose[wrIdx]);
      expect(Math.hypot(p.x - bar.x, p.y - bar.y) * 0.25).toBeLessThan(0.5);
    }
    // Выход округлён до 0.001 нормированных (≈1 px при 1000 px): длины совпадают в пределах округления.
    for (const [shIdx, elIdx, wrIdx] of [
      [11, 13, 15],
      [12, 14, 16],
    ] as const) {
      const f1 = distPx(res.factPose[shIdx], res.factPose[elIdx]);
      const f2 = distPx(res.factPose[elIdx], res.factPose[wrIdx]);
      const e1 = distPx(res.editedPose[shIdx], res.editedPose[elIdx]);
      const e2 = distPx(res.editedPose[elIdx], res.editedPose[wrIdx]);
      expect(Math.abs(e1 - f1)).toBeLessThan(1.5);
      expect(Math.abs(e2 - f2)).toBeLessThan(1.5);
    }
    // Точная арифметика решателя: длины звеньев сохраняются <1e-6, цель достигнута.
    const exact = solveTwoBoneIk2D({ x: 457.142, y: 345.476 }, { x: 470, y: 80 }, 140, 140.356, {
      x: 442.509,
      y: 206.243,
    });
    expect(exact).not.toBeNull();
    if (exact) {
      expect(Math.abs(Math.hypot(exact.mid.x - 457.142, exact.mid.y - 345.476) - 140)).toBeLessThan(1e-6);
      expect(Math.abs(Math.hypot(exact.end.x - exact.mid.x, exact.end.y - exact.mid.y) - 140.356)).toBeLessThan(1e-6);
      expect(exact.end.x).toBeCloseTo(470, 9);
      expect(exact.end.y).toBeCloseTo(80, 9);
      expect(exact.reachClamped).toBe(false);
    }
    expect(res.summaryRu).toMatch(/Замкнутая цепь \(Two-Bone IK\): руки 2, ноги 2, невязка 0\.0 см/);
    expect(res.noteRu).toMatch(/Two-Bone IK, 2D/);
    expect(res.noteRu).toMatch(/не моделирует 3D/i);
  });

  it('closedChainIk=true + сгибание колена: стопы на опоре, длины бедра и голени сохранены', () => {
    const res = computeVideoWhatIf({
      frame: ctx(squatPose(), { barPx: { x: 500, y: 300 } }),
      edits: edits({ kneeFlexDeg: 30, closedChainIk: true }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(res.closedChain.enabled).toBe(true);
    expect(res.closedChain.legsSolved).toBe(2);
    expect(res.closedChain.armsSolved).toBe(2);
    expect(res.closedChain.reachClamped).toBe(false);
    expect(res.closedChain.residualCm).toBe(0);
    for (const anIdx of [27, 28]) {
      expect(distPx(res.editedPose[anIdx], res.factPose[anIdx]) * 0.25).toBeLessThan(0.5);
    }
    for (const [hipIdx, knIdx, anIdx] of [
      [23, 25, 27],
      [24, 26, 28],
    ] as const) {
      const f1 = distPx(res.factPose[hipIdx], res.factPose[knIdx]);
      const f2 = distPx(res.factPose[knIdx], res.factPose[anIdx]);
      const e1 = distPx(res.editedPose[hipIdx], res.editedPose[knIdx]);
      const e2 = distPx(res.editedPose[knIdx], res.editedPose[anIdx]);
      expect(Math.abs(e1 - f1)).toBeLessThan(1.5);
      expect(Math.abs(e2 - f2)).toBeLessThan(1.5);
    }
    const exact = solveTwoBoneIk2D({ x: 440, y: 460 }, { x: 540, y: 700 }, 203.961, 223.607, {
      x: 600,
      y: 520,
    });
    expect(exact).not.toBeNull();
    if (exact) {
      expect(Math.abs(Math.hypot(exact.mid.x - 440, exact.mid.y - 460) - 203.961)).toBeLessThan(1e-6);
      expect(Math.abs(Math.hypot(exact.end.x - exact.mid.x, exact.end.y - exact.mid.y) - 223.607)).toBeLessThan(1e-6);
      expect(exact.end.x).toBeCloseTo(540, 9);
      expect(exact.end.y).toBeCloseTo(700, 9);
      expect(exact.reachClamped).toBe(false);
    }
  });

  it('недостижимый гриф (+30 см): reachClamped, невязка >0, кисть на пределе досягаемости вдоль shoulder→target', () => {
    const res = computeVideoWhatIf({
      frame: ctx(benchPose()),
      edits: edits({ barOffsetXCm: 30, closedChainIk: true }),
      scope: 'set',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(res.closedChain.enabled).toBe(true);
    expect(res.closedChain.reachClamped).toBe(true);
    expect(res.closedChain.residualCm).toBeGreaterThan(0);
    expect(res.closedChain.armsSolved).toBe(2);
    expect(res.barEditedPx?.x).toBeCloseTo(590, 3);
    const sh = normToPx(res.editedPose[11]);
    const wr = normToPx(res.editedPose[15]);
    const target = res.barEditedPx as { x: number; y: number };
    const l1 = distPx(res.factPose[11], res.factPose[13]);
    const l2 = distPx(res.factPose[13], res.factPose[15]);
    const toT = { x: target.x - sh.x, y: target.y - sh.y };
    const tLen = Math.hypot(toT.x, toT.y);
    const ux = toT.x / tLen;
    const uy = toT.y / tLen;
    const rel = { x: wr.x - sh.x, y: wr.y - sh.y };
    const along = rel.x * ux + rel.y * uy;
    const lateral = Math.abs(rel.x * uy - rel.y * ux);
    const maxReach = l1 + l2 - 1e-3;
    expect(Math.abs(along - maxReach)).toBeLessThan(2);
    expect(lateral).toBeLessThan(2);
    expect(Math.abs(Math.hypot(rel.x, rel.y) - maxReach)).toBeLessThan(2);
    expect(Math.abs(distPx(res.editedPose[11], res.editedPose[13]) - l1)).toBeLessThan(1.5);
    expect(Math.abs(distPx(res.editedPose[13], res.editedPose[15]) - l2)).toBeLessThan(1.5);
    const gapCm = Math.hypot(target.x - wr.x, target.y - wr.y) * 0.25;
    expect(Math.abs(gapCm - res.closedChain.residualCm)).toBeLessThan(0.5);
    expect(res.summaryRu).toMatch(/Замкнутая цепь \(Two-Bone IK\): руки 2, ноги 2/);
    expect(res.summaryRu).toMatch(/невязка \d+\.\d см/);
    expect(res.summaryRu).toMatch(/упор в предел досягаемости/);
    expect(res.noteRu).toMatch(/не моделирует 3D/i);
    const sol = solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 400, y: 0 }, 100, 100, { x: 100, y: 0 });
    expect(sol).not.toBeNull();
    if (sol) {
      expect(sol.reachClamped).toBe(true);
      expect(sol.residualPx).toBeCloseTo(200.001, 6);
      expect(sol.end.x).toBeCloseTo(199.999, 6);
      expect(sol.end.y).toBeCloseTo(0, 9);
      expect(Math.abs(Math.hypot(sol.mid.x, sol.mid.y) - 100)).toBeLessThan(1e-6);
      expect(Math.abs(Math.hypot(sol.end.x - sol.mid.x, sol.end.y - sol.mid.y) - 100)).toBeLessThan(1e-6);
    }
  });

  it('closedChainIk: clamp/счётчик/пресет/JSON round-trip, плохие типы игнорируются, phase сохраняет флаг', () => {
    expect(clampVideoWhatIfEdits({ closedChainIk: true }).closedChainIk).toBe(true);
    for (const bad of ['true', 1, {}, [], null, undefined]) {
      expect(clampVideoWhatIfEdits({ closedChainIk: bad as unknown as boolean }).closedChainIk).toBe(false);
    }
    const on = edits({ closedChainIk: true });
    expect(isWhatIfEdited(on)).toBe(true);
    expect(whatIfEditCount(on)).toBe(1);
    expect(whatIfEditCount(edits({ closedChainIk: true, elbowFlareDeg: -20 }))).toBe(2);
    const merged = applyWhatIfPreset(on, 'elbows_tucked');
    expect(merged.closedChainIk).toBe(true);
    expect(merged.elbowFlareDeg).toBe(-25);
    const json = buildWhatIfTargetCueJson({
      edits: merged,
      scope: 'frame',
      anchorFrameIndex: 3,
      anchorTMs: 120,
      result: null,
    });
    const parsed = JSON.parse(json);
    expect(parsed.edits.closedChainIk).toBe(true);
    const back = parseWhatIfTargetCueJson(json);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.value.edits.closedChainIk).toBe(true);
      expect(back.value.derived.editCount).toBe(2);
    }
    const badJson = parseWhatIfTargetCueJson(
      JSON.stringify({ schema: WHATIF_SCHEMA, edits: { closedChainIk: 'yes' } }),
    );
    expect(badJson.ok).toBe(true);
    if (badJson.ok) expect(badJson.value.edits.closedChainIk).toBe(false);
    const scale = effectiveEditsAt(edits({ closedChainIk: true, kneeFlexDeg: 20 }), {
      scope: 'phase',
      frameIndex: 11,
      anchorFrameIndex: 10,
      tMs: 1300,
      anchorTMs: 1000,
      phaseDurationSec: 2.4,
    });
    expect(scale.weight).toBeGreaterThan(0);
    expect(scale.weight).toBeLessThan(1);
    expect(scale.edits.closedChainIk).toBe(true);
    const off = effectiveEditsAt(edits({ closedChainIk: true }), {
      scope: 'frame',
      frameIndex: 11,
      anchorFrameIndex: 10,
    });
    expect(off.weight).toBe(0);
    expect(off.edits.closedChainIk).toBe(false);
  });

  it('детерминизм и неизменяемость входа; неполная цепь и feasible=false — без NaN/исключений', () => {
    const pose = benchPose();
    const frame = ctx(pose);
    const edit = edits({ torsoLeanDeg: -6, elbowFlexDeg: 10, closedChainIk: true });
    const poseSnap = JSON.stringify(pose);
    const frameSnap = JSON.stringify(frame);
    const editSnap = JSON.stringify(edit);
    const args = {
      frame,
      edits: edit,
      scope: 'set' as const,
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    };
    const a = computeVideoWhatIf(args);
    const b = computeVideoWhatIf(args);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(pose)).toBe(poseSnap);
    expect(JSON.stringify(frame)).toBe(frameSnap);
    expect(JSON.stringify(edit)).toBe(editSnap);
    expect(JSON.parse(JSON.stringify(a.closedChain))).toEqual(a.closedChain);
    expect(Number.isFinite(a.closedChain.armsSolved)).toBe(true);
    expect(Number.isFinite(a.closedChain.legsSolved)).toBe(true);
    expect(Number.isFinite(a.closedChain.residualCm)).toBe(true);
    expect(a.editedPose.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    // Неполная цепь: левое плечо скрыто → решается только правая рука, без NaN.
    const missing = benchPose();
    missing[11] = { x: 0.46, y: 0.36, visibility: 0 };
    const partial = computeVideoWhatIf({ ...args, frame: ctx(missing) });
    expect(partial.feasible).toBe(true);
    expect(partial.closedChain.enabled).toBe(true);
    expect(partial.closedChain.armsSolved).toBe(1);
    expect(partial.editedPose.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    // Недостаточно точек: IK выключен, нейтральные нули.
    const broken = computeVideoWhatIf({ ...args, frame: ctx(null) });
    expect(broken.feasible).toBe(false);
    expect(broken.closedChain).toEqual({
      enabled: false,
      armsSolved: 0,
      legsSolved: 0,
      residualCm: 0,
      reachClamped: false,
    });
  });

  it('кисти сохраняют свой хват: без трека грифа/во фронтальной плоскости не «схлопываются» в одну точку', () => {
    const p = benchPose();
    put(p, 15, 0.4, 0.08);
    put(p, 16, 0.6, 0.08);
    const factSep = Math.hypot(0.2, 0) * 1000;
    const noBar = computeVideoWhatIf({
      frame: ctx(p, { barPx: null }),
      edits: edits({ torsoLeanDeg: -6, closedChainIk: true }),
      scope: 'set',
      plane: 'FRONTAL',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    expect(noBar.closedChain.enabled).toBe(true);
    const wl = normToPx(noBar.editedPose[15]);
    const wr = normToPx(noBar.editedPose[16]);
    // Хват сохранён (расстояние между кистями = фактовое), кисти на своих фактовых запястьях (сдвиг грифа 0).
    expect(Math.abs(Math.hypot(wl.x - wr.x, wl.y - wr.y) - factSep)).toBeLessThan(2);
    const fl = normToPx(noBar.factPose[15]);
    const fr = normToPx(noBar.factPose[16]);
    expect(Math.hypot(wl.x - fl.x, wl.y - fl.y) * 0.25).toBeLessThan(0.5);
    expect(Math.hypot(wr.x - fr.x, wr.y - fr.y) * 0.25).toBeLessThan(0.5);

    // Сдвиг грифа +10 см: обе кисти сдвигаются на +40 px, расстояние между ними сохраняется.
    const shifted = computeVideoWhatIf({
      frame: ctx(p, { barPx: null }),
      edits: edits({ barOffsetXCm: 10, closedChainIk: true }),
      scope: 'set',
      plane: 'FRONTAL',
      exerciseSlug: 'barbell_bench_press_flat',
      loadKg: 100,
    });
    const sl = normToPx(shifted.editedPose[15]);
    const sr = normToPx(shifted.editedPose[16]);
    expect(sl.x - fl.x).toBeCloseTo(40, 0);
    expect(sr.x - fr.x).toBeCloseTo(40, 0);
    expect(Math.abs(Math.hypot(sl.x - sr.x, sl.y - sr.y) - factSep)).toBeLessThan(2);
  });

  it('хвост Gaussian (w≈0.001, числовые правки округлились в 0): closedChainIk выключается вместе с ними', () => {
    const tail = effectiveEditsAt(edits({ closedChainIk: true, torsoLeanDeg: 20 }), {
      scope: 'phase',
      frameIndex: 0,
      anchorFrameIndex: 0,
      tMs: 2229,
      anchorTMs: 0,
      phaseDurationSec: 2.4,
    });
    expect(tail.weight).toBeGreaterThan(0);
    expect(tail.weight).toBeLessThan(0.01);
    expect(tail.edits.torsoLeanDeg).toBe(0);
    expect(tail.edits.closedChainIk).toBe(false);

    const mid = effectiveEditsAt(edits({ closedChainIk: true, torsoLeanDeg: 20 }), {
      scope: 'phase',
      frameIndex: 0,
      anchorFrameIndex: 0,
      tMs: 1000,
      anchorTMs: 0,
      phaseDurationSec: 2.4,
    });
    expect(mid.edits.torsoLeanDeg).toBeGreaterThan(0);
    expect(mid.edits.closedChainIk).toBe(true);
  });

  it('замкнутая цепь честно оговаривает нейтрализацию hipFlex/kneeFlex/ankleFlex/heelLift в 2D (таз+стопа фиксированы)', () => {
    const res = computeVideoWhatIf({
      frame: ctx(squatPose(), { barPx: { x: 500, y: 300 } }),
      edits: edits({ kneeFlexDeg: 30, closedChainIk: true }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    expect(res.closedChain.enabled).toBe(true);
    // В 2D фиксированные таз и стопа задают конфигурацию колена → оно возвращается к факту.
    expect(Math.abs((res.angles.edited.kneeLeft as number) - (res.angles.fact.kneeLeft as number))).toBeLessThan(1.5);
    expect(res.noteRu).toMatch(/нейтрализован/);
    expect(res.noteRu).toMatch(/hipFlex\/kneeFlex\/ankleFlex\/heelLift/);
    expect(res.noteRu).toMatch(/stanceWidth\/hipShift/);
  });

  it('solveTwoBoneIk2D: нечисловые/неположительные/огромные длины → null; мёртвая зона клампится с невязкой', () => {
    expect(solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, 50, { x: 50, y: 0 })).toBeNull();
    expect(solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 100, y: 0 }, -5, 50, { x: 50, y: 0 })).toBeNull();
    expect(solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 100, y: 0 }, Number.NaN, 50, { x: 50, y: 0 })).toBeNull();
    expect(
      solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 100, y: 0 }, 50, Number.POSITIVE_INFINITY, { x: 50, y: 0 }),
    ).toBeNull();
    expect(solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 100, y: 0 }, 1e200, 1e200, { x: 50, y: 0 })).toBeNull();
    expect(solveTwoBoneIk2D({ x: 0, y: 0 }, { x: Number.NaN, y: 0 }, 50, 50, { x: 50, y: 0 })).toBeNull();
    const dead = solveTwoBoneIk2D({ x: 0, y: 0 }, { x: 1, y: 0 }, 100, 90, { x: 50, y: 0 });
    expect(dead).not.toBeNull();
    if (dead) {
      expect(dead.reachClamped).toBe(true);
      expect(dead.residualPx).toBeGreaterThan(0);
      expect(Math.hypot(dead.mid.x, dead.mid.y)).toBeCloseTo(100, 6);
      expect(Math.hypot(dead.end.x - dead.mid.x, dead.end.y - dead.mid.y)).toBeCloseTo(90, 2);
    }
  });

  it('производительность при closedChainIk=true: медиана пересчёта кадра ≤16 мс', () => {
    const args = {
      frame: ctx(benchPose()),
      edits: edits({ torsoLeanDeg: -6, elbowFlareDeg: -25, barWeightKg: 20, kneeFlexDeg: 5, closedChainIk: true }),
      scope: 'set' as const,
      exerciseSlug: 'barbell_bench_press_flat',
      sex: 'MALE' as const,
      bodyMassKg: 80,
      loadKg: 100,
    };
    for (let i = 0; i < 10; i++) computeVideoWhatIf(args);
    const times: number[] = [];
    const N = 60;
    for (let i = 0; i < N; i++) {
      const t0 = performance.now();
      computeVideoWhatIf(args);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(N / 2)];
    expect(median).toBeLessThan(16);
  });
});

describe('video-whatif: прямой солвер drag, live 3D retarget и ROM-профиль подхода', () => {
  it('computeJointDragEdit: все 8 манипуляторов работают детерминированно, без мутации входа и < 2 мс', () => {
    const pose = squatPose();
    const poseSnap = JSON.stringify(pose);
    const startEdits = emptyVideoWhatIfEdits();
    const editSnap = JSON.stringify(startEdits);
    const dims = { width: 640, height: 480, cmPerPx: 0.25, barFactPx: { x: 371, y: 154 }, plane: 'SAGITTAL' as const };
    const kinds: Array<{ kind: WhatIfDragJointKind; x: number; y: number }> = [
      { kind: 'shoulder', x: 0.62, y: 0.34 },
      { kind: 'elbow', x: 0.62, y: 0.38 },
      { kind: 'wrist', x: 0.65, y: 0.25 },
      { kind: 'hip', x: 0.38, y: 0.52 },
      { kind: 'knee', x: 0.72, y: 0.56 },
      { kind: 'ankle', x: 0.54, y: 0.66 },
      { kind: 'torso', x: 0.64, y: 0.3 },
      { kind: 'bar', x: 0.68, y: 0.26 },
    ];
    for (const c of kinds) {
      const r1 = computeJointDragEdit(pose, startEdits, c.kind, 'L', c.x, c.y, dims);
      const r2 = computeJointDragEdit(pose, startEdits, c.kind, 'L', c.x, c.y, dims);
      expect(r2).toEqual(r1);
      expect(Number.isFinite(r1.beforeDeg)).toBe(true);
      expect(Number.isFinite(r1.afterDeg)).toBe(true);
      expect(r1.deltaDeg).toBeCloseTo(r1.afterDeg - r1.beforeDeg, 1);
      expect(r1.labelRu.length).toBeGreaterThan(2);
      expect(r1.labelEn.length).toBeGreaterThan(2);
      expect(isWhatIfEdited(r1.edits)).toBe(true);
    }
    // Вход не мутируется.
    expect(JSON.stringify(pose)).toBe(poseSnap);
    expect(JSON.stringify(startEdits)).toBe(editSnap);

    // 100-drag бенчмарк (цель: медиана < 2 мс, даже вместе с computeVideoWhatIf < 16 мс).
    const dragTimes: number[] = [];
    for (let i = 0; i < 100; i++) {
      const tx = 0.56 + (i % 10) * 0.01;
      const t0 = performance.now();
      computeJointDragEdit(pose, startEdits, 'torso', 'center', tx, 0.32, dims);
      dragTimes.push(performance.now() - t0);
    }
    dragTimes.sort((a, b) => a - b);
    expect(dragTimes[50]).toBeLessThan(2);

    // Фронтальный drag колена меняет kneeValgusDeg.
    const frontal = blankPose();
    put(frontal, 23, 0.44, 0.48);
    put(frontal, 24, 0.56, 0.48);
    put(frontal, 25, 0.42, 0.65);
    put(frontal, 26, 0.58, 0.65);
    put(frontal, 27, 0.42, 0.82);
    put(frontal, 28, 0.58, 0.82);
    put(frontal, 11, 0.4, 0.3);
    put(frontal, 12, 0.6, 0.3);
    const valgusDrag = computeJointDragEdit(frontal, startEdits, 'knee', 'left', 0.49, 0.65, {
      width: 640,
      height: 480,
      plane: 'FRONTAL',
    });
    expect(valgusDrag.edits.kneeValgusDeg).toBeGreaterThan(5);
  });

  it('buildWhatIfRetarget: отдаёт валидные 3D кватернионы (ghost vs edited) и карту активаций 0..1', () => {
    const pose = squatPose();
    const fact = computeVideoWhatIf({
      frame: ctx(pose, { barPx: { x: 500, y: 300 } }),
      edits: emptyVideoWhatIfEdits(),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    const world = syntheticRetargetWorldLandmarks(110);
    const same = buildWhatIfRetarget(fact, world);
    expect(same.editedRetarget).not.toBeNull();
    expect(same.ghostRetarget).not.toBeNull();
    expect(same.editedRetarget).toEqual(same.ghostRetarget);
    expect(Object.keys(same.editedRetarget!.quaternions).length).toBeGreaterThanOrEqual(10);
    const vals = Object.values(same.muscleActivations);
    expect(vals.length).toBeGreaterThan(5);
    expect(vals.every((v) => v >= 0 && v <= 1 && Number.isFinite(v))).toBe(true);
    expect(Math.max(...vals)).toBeCloseTo(1, 3);

    const edited = computeVideoWhatIf({
      frame: ctx(pose, { barPx: { x: 500, y: 300 } }),
      edits: edits({ torsoLeanDeg: 25, kneeFlexDeg: 15 }),
      scope: 'set',
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
    });
    const diff = buildWhatIfRetarget(edited, world);
    expect(diff.editedRetarget).not.toEqual(diff.ghostRetarget);
    expect(diff.editedRetarget!.quaternions.Spine).not.toEqual(diff.ghostRetarget!.quaternions.Spine);
    // Фолбэк без worldLandmarks.
    const noWorld = buildWhatIfRetarget(edited, null);
    expect(noWorld.editedRetarget).not.toBeNull();
    expect(noWorld.ghostRetarget).not.toBeNull();
    // Недостаточно точек.
    const broken = computeVideoWhatIf({ frame: ctx(null), edits: emptyVideoWhatIfEdits() });
    expect(buildWhatIfRetarget(broken)).toEqual({
      editedRetarget: null,
      ghostRetarget: null,
      muscleActivations: {},
    });
  });

  it('computeWhatIfSetProfile: Bottom/Mid/Top ROM зоны (Σ=100±0.1) и кривые Bottom→Top', () => {
    const pose = squatPose();
    const frames: WhatIfFrameContext[] = [0, 15, 30, 45, 55, 70, 85, 100].map((phasePct, i) => ({
      frameIndex: i,
      totalFrames: 8,
      tMs: i * 400,
      phasePct,
      width: 1000,
      height: 1000,
      cmPerPx: 0.25,
      barPx: { x: 500 + (phasePct === 55 ? 20 : 0), y: 300 },
      landmarks: pose,
    }));
    const profile = computeWhatIfSetProfile(frames, edits({ torsoLeanDeg: 15, barWeightKg: 20 }), {
      exerciseSlug: 'barbell_back_squat_high_bar',
      loadKg: 100,
      bodyMassKg: 80,
      sex: 'MALE',
    });
    expect(profile.schema).toBe(WHATIF_SCHEMA);
    expect(profile.framesUsed).toBe(8);
    expect(profile.romCurvePoints).toHaveLength(8);
    expect(profile.romCurvePoints[0].phasePct).toBe(0);
    expect(profile.romCurvePoints[7].phasePct).toBe(100);
    for (const zone of [profile.romZones.bottom, profile.romZones.mid, profile.romZones.top]) {
      const sum = Object.values(zone).reduce((s, v) => s + v, 0);
      expect(sum).toBeGreaterThan(99.9);
      expect(sum).toBeLessThan(100.1);
    }
    expect(profile.topBundles.length).toBeGreaterThan(0);
    expect(Object.keys(profile.peaks).length).toBeGreaterThan(5);
  });
});
