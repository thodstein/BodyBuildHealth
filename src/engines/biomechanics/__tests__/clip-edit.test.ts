import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyClipPreset,
  buildClipProjectJson,
  clampClipEdit,
  clipCurveToKeys,
  clipEquipmentBoxModel,
  clipHudValues,
  clipJointAngle,
  clipMaxHoldSec,
  clipProjectFileName,
  CLIP_PROJECT_SCHEMA,
  CLIP_TEMPLATES,
  defaultClipEdit,
  minStepUpForwardCm,
  parseClipProjectJson,
  resolveClip,
  sampleClipRootOffsetCm,
  simulateClipCurve,
  simulateClipFrame,
  stepUpGeometryForHeight,
  summarizeClip,
  type ClipEditState,
} from '../clip-edit';
import { validateFullBodyMotionSpec } from '../full-body';
import { recordBurnInVideo } from '../export';

function stepUpWith(patch: Partial<ClipEditState>): ClipEditState {
  const base = defaultClipEdit('step_up');
  return clampClipEdit({
    ...base,
    ...patch,
    equipment: { ...base.equipment, ...(patch.equipment ?? {}) },
    dynamics: { ...base.dynamics, ...(patch.dynamics ?? {}) },
    trajectory: { ...base.trajectory, ...(patch.trajectory ?? {}) },
    joints: patch.joints ?? base.joints,
  });
}

describe('clip-edit: зашагивание на тумбу (полное тело, side-кривые)', () => {
  it('дефолтный клип валиден: 35 суставов / 107 пучков, 21 кадр, детерминизм, асимметрия LEFT/RIGHT', () => {
    const edit = defaultClipEdit('step_up');
    const resolved = resolveClip(edit);
    expect(resolved.warnings).toEqual([]);
    expect(validateFullBodyMotionSpec(resolved.spec).errors).toEqual([]);
    expect(resolved.spec.joints.length).toBe(15);
    expect(resolved.box).toEqual({ heightCm: 40, depthCm: 45, widthCm: 60, forwardCm: 50 });
    expect(resolved.warnings).toEqual([]);

    const curve = simulateClipCurve(edit, { stepPct: 5 });
    expect(curve.samples.length).toBe(21);
    expect(curve.samples[0].phasePct).toBe(0);
    expect(curve.samples[curve.samples.length - 1].phasePct).toBe(100);

    const frames = curve.samples.map((s) => s.frame);
    expect(new Set(frames.flatMap((f) => f.joints.map((j) => j.joint))).size).toBe(35);
    expect(new Set(frames.flatMap((f) => f.muscles.map((m) => m.bundleId))).size).toBe(107);
    expect(JSON.stringify(curve.samples)).toBe(JSON.stringify(simulateClipCurve(edit, { stepPct: 5 }).samples));

    const atPlant = curve.samples.find((s) => s.phasePct === 30)?.frame ?? curve.samples[6].frame;
    const knee = clipJointAngle(atPlant, 'KNEE', 'flexion_extension');
    expect(knee.leftDeg).not.toBeNull();
    expect(knee.rightDeg).not.toBeNull();
    expect(knee.spreadDeg).toBeGreaterThan(5);
    expect(knee.meanDeg).toBeCloseTo(((knee.leftDeg ?? 0) + (knee.rightDeg ?? 0)) / 2, 1);

    const atTop = curve.samples.find((s) => s.phasePct === 75)?.frame;
    expect(atTop?.phaseLabel).toContain('Верхняя точка');
  });

  it('высота тумбы: модельная геометрия 2-звенного рычага и масштаб сгибания', () => {
    const g20 = stepUpGeometryForHeight(20);
    const g40 = stepUpGeometryForHeight(40);
    const g60 = stepUpGeometryForHeight(60);
    const g90 = stepUpGeometryForHeight(90);
    expect(g40.reachable).toBe(true);
    expect(g60.reachable).toBe(true);
    expect(g60.kneeFlexionDeg).toBeGreaterThan(g40.kneeFlexionDeg);
    expect(g40.kneeFlexionDeg).toBeGreaterThan(g20.kneeFlexionDeg);
    expect(g90.reachable).toBe(false);
    expect(g90.noteRu).toMatch(/предельн/);
    expect(g90.hipFlexionDeg).toBe(130);
    expect(g90.kneeFlexionDeg).toBe(145);
    // Монотонность: рост высоты не уменьшает ориентир сгибания (в т.ч. за пределом 2-звенной модели).
    for (let h = 20; h <= 90; h += 5) {
      const a = stepUpGeometryForHeight(h);
      const b = stepUpGeometryForHeight(h + 5);
      expect(b.hipFlexionDeg).toBeGreaterThanOrEqual(a.hipFlexionDeg);
      expect(b.kneeFlexionDeg).toBeGreaterThanOrEqual(a.kneeFlexionDeg);
    }
    // Профиль 150 см: 60→65 см без падения сгибания (раньше линейный fallback давал провал).
    const short60 = stepUpGeometryForHeight(60, { heightCm: 150 });
    const short65 = stepUpGeometryForHeight(65, { heightCm: 150 });
    expect(short60.reachable).toBe(true);
    expect(short65.reachable).toBe(false);
    expect(short65.hipFlexionDeg).toBeGreaterThanOrEqual(short60.hipFlexionDeg);
    expect(short65.kneeFlexionDeg).toBeGreaterThanOrEqual(short60.kneeFlexionDeg);
    // resolveClip честно предупреждает о предельном ориентире.
    const high = resolveClip(stepUpWith({ equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 90 } }));
    expect(high.warnings.some((w) => w.includes('предел'))).toBe(true);
    expect(validateFullBodyMotionSpec(high.spec).errors).toEqual([]);
    expect(g40.noteRu).toMatch(/не норматив/);
    expect(stepUpGeometryForHeight(40)).toEqual(g40);

    const e40 = resolveClip(stepUpWith({ equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 40 } }));
    const e60 = resolveClip(stepUpWith({ equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 60 } }));
    const f40 = simulateClipFrame(e40, 28);
    const f60 = simulateClipFrame(e60, 28);
    const knee40 = clipJointAngle(f40.frame, 'KNEE', 'flexion_extension');
    const knee60 = clipJointAngle(f60.frame, 'KNEE', 'flexion_extension');
    expect((knee60.rightDeg ?? 0) < (knee40.rightDeg ?? 0)).toBe(true);
    const hip40 = clipJointAngle(f40.frame, 'HIP', 'flexion_extension');
    const hip60 = clipJointAngle(f60.frame, 'HIP', 'flexion_extension');
    expect((hip60.rightDeg ?? 0) < (hip40.rightDeg ?? 0)).toBe(true);

    // Тазовая траектория: подъём = высота × riseFactor, перенос вперёд = trajectory.forwardCm (по умолчанию 50).
    expect(sampleClipRootOffsetCm(e40, 75)).toEqual({ xCm: 50, yCm: 40 });
    expect(sampleClipRootOffsetCm(e60, 75)).toEqual({ xCm: 50, yCm: 60 });
    const half = resolveClip(
      stepUpWith({
        equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 60 },
        trajectory: { forwardCm: 50, riseFactor: 0.5 },
      }),
    );
    expect(sampleClipRootOffsetCm(half, 75)).toEqual({ xCm: 50, yCm: 30 });

    const box = clipEquipmentBoxModel(e60);
    expect(box).toEqual({ heightM: 0.6, widthM: 0.6, depthM: 0.45, center: [0, 0.3, 0.5], topY: 0.6 });
    // Передняя грань тумбы (z = 0.5 − 0.45/2 = 0.275 м) дальше носка стопы (0.86·0.152·1.78 ≈ 0.233 м) + зазор.
    expect(minStepUpForwardCm(45)).toBe(48.8);
    expect(50 - 45 / 2).toBeGreaterThan(0.86 * 0.152 * 178 + 2);
  });

  it('правки суставов: смещение пика, амплитуда, ограничение ROM и валидность спеки', () => {
    const base = resolveClip(defaultClipEdit('step_up'));
    const baseElbow = clipJointAngle(simulateClipFrame(base, 28).frame, 'ELBOW', 'flexion_extension').meanDeg ?? 0;
    expect(baseElbow).toBe(142);

    const shift = resolveClip(
      stepUpWith({ joints: [{ joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 20, amplitudeScale: 1 }] }),
    );
    expect(clipJointAngle(simulateClipFrame(shift, 28).frame, 'ELBOW', 'flexion_extension').meanDeg).toBe(162);
    expect(validateFullBodyMotionSpec(shift.spec).errors).toEqual([]);

    const half = resolveClip(
      stepUpWith({ joints: [{ joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 0, amplitudeScale: 0.5 }] }),
    );
    expect(clipJointAngle(simulateClipFrame(half, 28).frame, 'ELBOW', 'flexion_extension').meanDeg).toBe(153.5);

    // Смещение +60 у локтя упирается в maxDeg=180 модели и даёт честное предупреждение.
    const clampedEdit = stepUpWith({
      joints: [{ joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 60, amplitudeScale: 1 }],
    });
    const clamped = resolveClip(clampedEdit);
    expect(clipJointAngle(simulateClipFrame(clamped, 28).frame, 'ELBOW', 'flexion_extension').meanDeg).toBe(180);
    expect(clamped.warnings.some((w) => w.includes('ELBOW') && w.includes('границ'))).toBe(true);
    expect(validateFullBodyMotionSpec(clamped.spec).errors).toEqual([]);

    // Туловище: наклон в пике 16° → 26° при +10°.
    const torso = resolveClip(
      stepUpWith({
        joints: [{ joint: 'THORACIC_SPINE', dof: 'flexion_extension', peakDeltaDeg: 10, amplitudeScale: 1 }],
      }),
    );
    const torsoAngle = clipJointAngle(simulateClipFrame(torso, 50).frame, 'THORACIC_SPINE', 'flexion_extension');
    expect(torsoAngle.midlineDeg).toBe(26);
    expect(torsoAngle.leftDeg).toBeNull();
    expect(torsoAngle.rightDeg).toBeNull();
  });

  it('динамика: длительность, пауза на верхней точке и ограничения паузы', () => {
    const fast = resolveClip(stepUpWith({ dynamics: { durationSec: 4, holdPeakSec: 0 } }));
    expect(fast.spec.durationSec).toBe(4);
    expect(fast.spec.timeline?.durationSec).toBe(4);
    expect(simulateClipFrame(fast, 50).frame.tSec).toBe(2);

    const hold = resolveClip(stepUpWith({ dynamics: { durationSec: 3.2, holdPeakSec: 0.64 } }));
    const noHold = resolveClip(defaultClipEdit('step_up'));
    expect(hold.holdPct).toBeCloseTo(20.3, 1);
    const kneeAt95Hold = clipJointAngle(simulateClipFrame(hold, 95).frame, 'KNEE', 'flexion_extension').rightDeg ?? 0;
    const kneeAt95NoHold =
      clipJointAngle(simulateClipFrame(noHold, 95).frame, 'KNEE', 'flexion_extension').rightDeg ?? 0;
    expect(kneeAt95Hold).toBeGreaterThan(kneeAt95NoHold + 5);
    expect(kneeAt95Hold).toBe(170);
    // Пауза держит и траекторию таза: на 85% таз всё ещё в верхней точке.
    expect(sampleClipRootOffsetCm(hold, 85)).toEqual({ xCm: 50, yCm: 40 });
    expect(sampleClipRootOffsetCm(noHold, 85).yCm).toBeLessThan(40);
    expect(hold.rootPath.every((p) => p.phasePct >= 0 && p.phasePct <= 100)).toBe(true);

    const maxHold = resolveClip(stepUpWith({ dynamics: { durationSec: 1.5, holdPeakSec: 2 } }));
    expect(maxHold.holdPct).toBeLessThanOrEqual(21);
    expect(validateFullBodyMotionSpec(maxHold.spec).errors).toEqual([]);
    expect(maxHold.rootPath.every((p) => Number.isFinite(p.phasePct) && p.phasePct <= 100)).toBe(true);
  });

  it('прямой удар: без тумбы, правки ротации туловища и локтя, перенос таза', () => {
    const edit = defaultClipEdit('straight_punch');
    const resolved = resolveClip(edit);
    expect(resolved.box).toBeNull();
    expect(resolved.template.hasBox).toBe(false);
    expect(validateFullBodyMotionSpec(resolved.spec).errors).toEqual([]);
    expect(sampleClipRootOffsetCm(resolved, 75)).toEqual({ xCm: 14, yCm: 0 });
    expect(sampleClipRootOffsetCm(resolved, 50)).toEqual({ xCm: 8.6, yCm: 0 });
    expect(clipEquipmentBoxModel(resolved)).toBeNull();

    const torsoBase = clipJointAngle(
      simulateClipFrame(resolved, 55).frame,
      'THORACIC_SPINE',
      'axial_rotation',
    ).midlineDeg;
    expect(torsoBase).toBe(36);
    const edited = resolveClip(
      clampClipEdit({
        ...edit,
        trajectory: { forwardCm: 30, riseFactor: 1 },
        joints: [
          { joint: 'THORACIC_SPINE', dof: 'axial_rotation', peakDeltaDeg: 6, amplitudeScale: 1 },
          { joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 15, amplitudeScale: 1 },
        ],
      }),
    );
    expect(clipJointAngle(simulateClipFrame(edited, 55).frame, 'THORACIC_SPINE', 'axial_rotation').midlineDeg).toBe(42);
    expect(sampleClipRootOffsetCm(edited, 75)).toEqual({ xCm: 30, yCm: 0 });
    expect(edited.edit.trajectory.riseFactor).toBe(0);
    const elbowBase = clipJointAngle(simulateClipFrame(resolved, 50).frame, 'ELBOW', 'flexion_extension').rightDeg ?? 0;
    const elbowEdited = clipJointAngle(simulateClipFrame(edited, 50).frame, 'ELBOW', 'flexion_extension').rightDeg ?? 0;
    expect(elbowEdited).toBeCloseTo(elbowBase + 15, 0);
    expect(validateFullBodyMotionSpec(edited.spec).errors).toEqual([]);
  });

  it('HUD и сводка: углы, тумба, таз, ROM и разброс сторон', () => {
    const edit = defaultClipEdit('step_up');
    const curve = simulateClipCurve(edit, { stepPct: 5 });
    const resolved = curve.resolved;
    const frame0 = curve.samples[0].frame;
    const hud = clipHudValues(resolved, frame0);
    expect(hud.map((r) => r.key)).toEqual(['elbow', 'torso', 'hip', 'knee', 'ankle', 'box', 'root']);
    expect(hud.find((r) => r.key === 'elbow')?.valueRu).toBe('165°');
    expect(hud.find((r) => r.key === 'torso')?.valueRu).toBe('0°');
    expect(hud.find((r) => r.key === 'knee')?.valueRu).toBe('170°');
    expect(hud.find((r) => r.key === 'box')?.valueRu).toBe('40 см');
    expect(hud.find((r) => r.key === 'root')?.valueRu).toBe('вперёд 0 см · вверх 0 см');

    const summary = summarizeClip(curve);
    expect(summary.templateId).toBe('step_up');
    expect(summary.durationSec).toBe(3.2);
    expect(summary.boxHeightCm).toBe(40);
    expect(summary.trajectoryForwardCm).toBe(50);
    expect(summary.trajectoryRiseCm).toBe(40);
    expect(summary.trajectoryPathLengthCm).toBeGreaterThan(80);
    expect(summary.peakPhasePct).toBe(75);
    expect(summary.modelNoteRu).toMatch(/не медицинская/);
    const labels = summary.jointRanges.map((r) => r.labelRu);
    expect(labels).toContain('Локоть');
    expect(labels).toContain('Колено');
    expect(labels).toContain('Туловище · наклон');
    const kneeRange = summary.jointRanges.find((r) => r.joint === 'KNEE');
    expect(kneeRange?.romDeg).toBeGreaterThan(50);
    expect(kneeRange?.sideSpreadMaxDeg ?? 0).toBeGreaterThan(5);
    const elbowRange = summary.jointRanges.find((r) => r.joint === 'ELBOW');
    expect(elbowRange?.romDeg).toBeGreaterThan(20);
    expect(elbowRange?.romDeg).toBeLessThan(24);
    expect(elbowRange?.sideSpreadMaxDeg).toBe(0);
  });

  it('JSON проекта: схема, детерминизм, round-trip и отклонение мусора', () => {
    const edit = clampClipEdit({
      ...defaultClipEdit('step_up'),
      equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 55, depthCm: 50 },
      dynamics: { durationSec: 4.1, holdPeakSec: 0.4 },
      trajectory: { forwardCm: 40, riseFactor: 0.8 },
      joints: [
        { joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 12, amplitudeScale: 1 },
        { joint: 'KNEE', dof: 'flexion_extension', peakDeltaDeg: -8, amplitudeScale: 1.05 },
      ],
    });
    const json = buildClipProjectJson(edit);
    expect(json).toBe(buildClipProjectJson(edit));
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.schema).toBe(CLIP_PROJECT_SCHEMA);
    expect(parsed.templateId).toBe('step_up');
    expect((parsed.derived as { box?: { heightCm?: number } }).box?.heightCm).toBe(55);
    expect(parseClipProjectJson(json)).toEqual(edit);
    expect(clipProjectFileName(edit)).toBe('biomech-clip-step_up_right.json');

    expect(parseClipProjectJson('')).toBeNull();
    expect(parseClipProjectJson('not-json')).toBeNull();
    expect(parseClipProjectJson(JSON.stringify({ schema: 'other' }))).toBeNull();
    expect(parseClipProjectJson(JSON.stringify({ schema: CLIP_PROJECT_SCHEMA, templateId: 'nope' }))).toBeNull();
    const minimal = parseClipProjectJson(JSON.stringify({ schema: CLIP_PROJECT_SCHEMA, templateId: 'straight_punch' }));
    expect(minimal).toEqual(defaultClipEdit('straight_punch'));
  });

  it('пресеты и устойчивость clampClipEdit к мусору и границам', () => {
    expect(applyClipPreset('step_up', 'high_box').equipment.heightCm).toBe(60);
    const slow = applyClipPreset('step_up', 'slow_hold');
    expect(slow.dynamics).toEqual({ durationSec: 4.6, holdPeakSec: 0.7 });
    const deep = applyClipPreset('step_up', 'deep');
    expect(deep.joints.find((j) => j.joint === 'KNEE')?.peakDeltaDeg).toBe(-12);
    expect(deep.joints.find((j) => j.joint === 'HIP')?.peakDeltaDeg).toBe(-8);
    expect(applyClipPreset('step_up', 'standard')).toEqual(defaultClipEdit('step_up'));
    const punchAmp = applyClipPreset('straight_punch', 'punch_amplitude');
    expect(punchAmp.joints.length).toBe(3);
    expect(applyClipPreset('straight_punch', 'punch_slow').dynamics).toEqual({ durationSec: 2.6, holdPeakSec: 0.4 });
    expect(applyClipPreset('step_up', 'unknown-preset')).toEqual(defaultClipEdit('step_up'));

    const junk = clampClipEdit({
      templateId: 'step_up',
      equipment: { kind: 'box', heightCm: 999, depthCm: -5, widthCm: Number.NaN },
      dynamics: { durationSec: 0.1, holdPeakSec: 99 },
      trajectory: { forwardCm: -10, riseFactor: 5 },
      joints: [
        { joint: 'NOPE', peakDeltaDeg: 10, amplitudeScale: 1 },
        { joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 999, amplitudeScale: 9 },
        { joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 60, amplitudeScale: 1.5 },
        { joint: 'KNEE', dof: 'flexion_extension', peakDeltaDeg: 0, amplitudeScale: 1 },
      ],
    });
    expect(junk.equipment.heightCm).toBe(90);
    expect(junk.equipment.depthCm).toBe(30);
    expect(junk.equipment.widthCm).toBe(60);
    expect(junk.dynamics.durationSec).toBe(1.5);
    // Пауза ограничена долей таймлайна до пика: 1.5 с × 21% → 0.30 с (шаг 0.05).
    expect(junk.dynamics.holdPeakSec).toBe(0.3);
    expect(junk.trajectory.forwardCm).toBe(0);
    expect(junk.trajectory.riseFactor).toBe(1.2);
    expect(junk.joints).toEqual([{ joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 60, amplitudeScale: 1.5 }]);

    expect(clampClipEdit(null)).toEqual(defaultClipEdit('step_up'));
    expect(resolveClip(null).template.id).toBe('step_up');
    const weird = clampClipEdit({ templateId: 'nope' } as unknown as Partial<ClipEditState>);
    expect(weird.templateId).toBe('step_up');
  });

  it('кривые: нормализация start/bottom/end и keys', () => {
    expect(clipCurveToKeys({ startDeg: 10, bottomDeg: 5, endDeg: 10 })).toEqual([
      { phasePct: 0, deg: 10 },
      { phasePct: 50, deg: 5 },
      { phasePct: 100, deg: 10 },
    ]);
    expect(
      clipCurveToKeys({
        keys: [
          { phasePct: 100, deg: 3 },
          { phasePct: 0, deg: 3 },
          { phasePct: 40, deg: 7 },
        ],
      }),
    ).toEqual([
      { phasePct: 0, deg: 3 },
      { phasePct: 40, deg: 7 },
      { phasePct: 100, deg: 3 },
    ]);
  });

  it('минимум переноса вперёд: тумба не входит в стопу, слайдер 10 см поднимается до модельного минимума', () => {
    expect(minStepUpForwardCm(45)).toBe(48.8);
    const low = resolveClip(stepUpWith({ trajectory: { forwardCm: 10, riseFactor: 1 } }));
    expect(low.box?.forwardCm).toBe(48.8);
    expect(sampleClipRootOffsetCm(low, 75)).toEqual({ xCm: 48.8, yCm: 40 });
    expect(low.warnings.some((w) => w.includes('минимум'))).toBe(true);
    const deep = resolveClip(stepUpWith({ equipment: { ...defaultClipEdit('step_up').equipment, depthCm: 80 } }));
    expect(deep.box?.forwardCm).toBe(minStepUpForwardCm(80));
    expect(minStepUpForwardCm(80)).toBeGreaterThan(minStepUpForwardCm(45));
    // Для удара ограничение не применяется (тумбы нет).
    const punch = resolveClip(
      clampClipEdit({ ...defaultClipEdit('straight_punch'), trajectory: { forwardCm: 0, riseFactor: 0 } }),
    );
    expect(sampleClipRootOffsetCm(punch, 75)).toEqual({ xCm: 0, yCm: 0 });
    expect(punch.box).toBeNull();
  });

  it('пауза на пике: clipMaxHoldSec, эффективная длительность в JSON и сдвиг маркеров фаз', () => {
    expect(clipMaxHoldSec(3.2, 'step_up')).toBe(0.65);
    expect(clipMaxHoldSec(1.5, 'step_up')).toBe(0.3);
    expect(clipMaxHoldSec(8, 'step_up')).toBe(1.65);
    expect(clipMaxHoldSec(2.6, 'straight_punch')).toBe(0.5);
    const edit = stepUpWith({ dynamics: { durationSec: 3.2, holdPeakSec: 0.65 } });
    const resolved = resolveClip(edit);
    expect(resolved.holdPct).toBeCloseTo(20.31, 2);
    expect(validateFullBodyMotionSpec(resolved.spec).errors).toEqual([]);
    // Маркер «Сход с тумбы» сдвинут после плато: на 90% ещё «Верхняя точка», без паузы — уже «Сход».
    expect(simulateClipFrame(resolved, 90).frame.phaseLabel).toContain('Верхняя точка');
    expect(simulateClipFrame(resolveClip(defaultClipEdit('step_up')), 90).frame.phaseLabel).toContain('Сход');
    const stepdown = (resolved.spec.phases ?? []).find((p) => p.id === 'stepdown');
    expect(stepdown?.phasePct).toBeCloseTo(97.75, 1);
    expect(resolved.spec.phases?.at(-1)?.phasePct).toBe(100);
    const json = JSON.parse(buildClipProjectJson(edit)) as {
      derived: { effectiveHoldSec: number; holdPct: number };
    };
    expect(json.derived.holdPct).toBeCloseTo(20.31, 2);
    expect(json.derived.effectiveHoldSec).toBe(0.65);
    // Слишком большая пауза режется по длительности, и это согласовано в summary/JSON.
    const capped = resolveClip(stepUpWith({ dynamics: { durationSec: 1.5, holdPeakSec: 2 } }));
    expect(capped.edit.dynamics.holdPeakSec).toBe(0.3);
    const cappedSummary = summarizeClip(simulateClipCurve(capped.edit));
    expect(cappedSummary.holdPeakSec).toBe(0.3);
    const cappedJson = JSON.parse(buildClipProjectJson(capped.edit)) as { derived: { effectiveHoldSec: number } };
    expect(cappedJson.derived.effectiveHoldSec).toBe(0.3);
  });

  it('антропометрия профиля влияет на масштаб кривых тумбы (resolveClip/simulateClipCurve)', () => {
    const edit60 = stepUpWith({
      equipment: { ...defaultClipEdit('step_up').equipment, heightCm: 60 },
      trajectory: { forwardCm: 60, riseFactor: 1 },
    });
    const short = resolveClip(edit60, { heightCm: 150 });
    const tall = resolveClip(edit60, { heightCm: 195 });
    expect(short.warnings).toEqual([]);
    expect(tall.warnings).toEqual([]);
    const kneeShort =
      clipJointAngle(simulateClipFrame(short, 28, { heightCm: 150 }).frame, 'KNEE', 'flexion_extension').rightDeg ?? 0;
    const kneeTall =
      clipJointAngle(simulateClipFrame(tall, 28, { heightCm: 195 }).frame, 'KNEE', 'flexion_extension').rightDeg ?? 0;
    expect(kneeShort).not.toBeCloseTo(kneeTall, 1);
    const curveShort = simulateClipCurve(edit60, { stepPct: 10, anthropometry: { heightCm: 150 } });
    const curveTall = simulateClipCurve(edit60, { stepPct: 10, anthropometry: { heightCm: 195 } });
    expect(curveShort.resolved.spec.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')?.curve).not.toEqual(
      curveTall.resolved.spec.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')?.curve,
    );
    expect(validateFullBodyMotionSpec(short.spec).errors).toEqual([]);
    expect(validateFullBodyMotionSpec(tall.spec).errors).toEqual([]);
  });

  it('валидность спеки при всех высотах тумбы 20..90 см и крайних правках', () => {
    for (let h = 20; h <= 90; h += 10) {
      const resolved = resolveClip(
        stepUpWith({
          equipment: { ...defaultClipEdit('step_up').equipment, heightCm: h },
          joints: [
            { joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 45, amplitudeScale: 1.3 },
            { joint: 'THORACIC_SPINE', dof: 'flexion_extension', peakDeltaDeg: -30, amplitudeScale: 0.5 },
            { joint: 'KNEE', dof: 'flexion_extension', peakDeltaDeg: -50, amplitudeScale: 1.4 },
          ],
        }),
      );
      const v = validateFullBodyMotionSpec(resolved.spec);
      expect(v.errors).toEqual([]);
      const frame = simulateClipFrame(resolved, 75);
      expect(Number.isFinite(frame.frame.centerOfMass.x)).toBe(true);
      expect(Number.isFinite(frame.frame.centerOfMass.y)).toBe(true);
    }
  });

  it('recordBurnInVideo: перебор видео-MIME и отбраковка пустого blob (mp4 с аудио-кодеком на video-only)', async () => {
    const original = (globalThis as { MediaRecorder?: unknown }).MediaRecorder;
    const attempts: string[] = [];
    class FakeMediaRecorder {
      static isTypeSupported(mime: string): boolean {
        return mime === 'video/mp4;codecs=avc1.42E01E' || mime === 'video/webm;codecs=vp9' || mime === 'video/webm';
      }
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      state = 'inactive';
      mimeType: string;
      constructor(_stream: unknown, opts?: { mimeType?: string }) {
        this.mimeType = opts?.mimeType ?? 'video/webm;codecs=vp8';
        attempts.push(this.mimeType);
      }
      start(): void {
        this.state = 'recording';
      }
      stop(): void {
        this.state = 'inactive';
        // Имитация дефекта: mp4-кандидат возвращает пустой blob; webm — валидные данные.
        if (!this.mimeType.includes('mp4')) {
          this.ondataavailable?.({ data: new Blob(['video-bytes'], { type: this.mimeType }) });
        }
        queueMicrotask(() => this.onstop?.());
      }
    }
    const fakeCanvas = {
      getContext: () => ({}),
      captureStream: () => ({ getVideoTracks: () => [{ stop: () => undefined }] }),
    };
    (globalThis as { MediaRecorder?: unknown }).MediaRecorder = FakeMediaRecorder;
    try {
      let drawn = 0;
      const res = await recordBurnInVideo(
        fakeCanvas as unknown as HTMLCanvasElement,
        () => {
          drawn += 1;
        },
        { durationMs: 25, fps: 30 },
      );
      expect(res).not.toBeNull();
      expect(res?.mime).toContain('webm');
      expect(res?.blob.size).toBeGreaterThan(0);
      expect(attempts).toEqual(['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9']);
      expect(drawn).toBeGreaterThan(0);
    } finally {
      (globalThis as { MediaRecorder?: unknown }).MediaRecorder = original;
    }
  });

  it('файл step-up.spec.json: полное тело 8/8, side-кривые и валидация движком', () => {
    const raw = JSON.parse(
      readFileSync(join(process.cwd(), 'src/data/biomechanics/motion-sim/step-up.spec.json'), 'utf8'),
    ) as { modelScope?: string; bodyCoverage?: string[]; joints?: Array<{ side?: string }>; phases?: unknown[] };
    const v = validateFullBodyMotionSpec(raw);
    expect(v.errors).toEqual([]);
    expect(v.valid).toBe(true);
    expect(raw.modelScope).toBe('FULL_BODY');
    expect(raw.bodyCoverage?.length).toBe(8);
    expect(raw.joints?.filter((j) => j.side === 'LEFT' || j.side === 'RIGHT').length).toBe(6);
    expect(raw.phases?.length).toBe(7);
    expect(CLIP_TEMPLATES.map((t) => t.id)).toEqual(['step_up', 'straight_punch']);
  });
});
