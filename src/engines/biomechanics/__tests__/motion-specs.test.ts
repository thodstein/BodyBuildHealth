import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL_BODY_REGIONS, simulateFullBodyCurve, validateFullBodyMotionSpec } from '../full-body';
import type { FullBodyMotionSpec } from '../full-body';

const ROOT = process.cwd();
const SPEC_DIR = join(ROOT, 'src/data/biomechanics/motion-sim');
const MIN_SPEC_COUNT = 58;
const CATALOG_JOINTS = 35;
const CATALOG_MUSCLES = 107;
const NEW_SPEC_SLUGS = [
  'barbell_back_squat_high_bar',
  'barbell_bench_press_flat',
  'barbell_deadlift_conventional',
  'front_squat',
  'romanian_deadlift',
  'sumo_deadlift',
  'overhead_press_standing',
  'incline_bench_press_30_45',
  'barbell_row_bent_over',
  'pull_up_pronated',
  'parallel_bar_dip',
  'dumbbell_lateral_raise',
  'bulgarian_split_squat_dumbbell',
  'snatch',
  'clean_and_jerk',
  'barbell_curl_standing',
  'leg_press_45',
  'hip_thrust_barbell',
  'cable_crossover_fly',
  'triceps_pushdown_cable',
  'armwrestling_toproll_right',
  'armwrestling_hook_right',
  'leg_extension_machine',
  'leg_curl_seated',
  'lat_pulldown_chest',
  'face_pull_cable',
  'seated_cable_row',
  'hammer_curl_dumbbell',
  'skullcrusher_ez',
  'standing_calf_raise',
  'barbell_shrug',
  'hack_squat_machine',
  'goblet_squat',
  'hyperextension_45',
  'leg_curl_lying',
  'dumbbell_bench_press_flat',
  'decline_bench_press',
  'dumbbell_chest_fly',
  'pec_deck_fly',
  't_bar_row',
  'walking_lunge_dumbbell',
  'preacher_curl_ez',
  'barbell_back_squat_low_bar',
  'paused_back_squat',
  'competition_bench_press_paused',
  'deficit_deadlift',
  'block_pull_deadlift',
  'push_press',
  'split_jerk',
  'snatch_pull',
  'dumbbell_one_arm_row',
  'rear_delt_fly_dumbbell',
  'upright_row_barbell',
  'hanging_leg_raise',
  'strongman_log_press',
  'atlas_stone_load',
];
const ASYMMETRIC_SIDE_SLUGS = [
  'bulgarian_split_squat_dumbbell',
  'clean_and_jerk',
  'step_up_right',
  'armwrestling_toproll_right',
  'armwrestling_hook_right',
  'walking_lunge_dumbbell',
  'split_jerk',
  'dumbbell_one_arm_row',
];

interface SpecEntry {
  filename: string;
  raw: string;
  spec: FullBodyMotionSpec;
}

function loadAllSpecs(): SpecEntry[] {
  return readdirSync(SPEC_DIR)
    .filter((name) => name.endsWith('.spec.json'))
    .sort()
    .map((filename) => {
      const raw = readFileSync(join(SPEC_DIR, filename), 'utf8');
      return { filename, raw, spec: JSON.parse(raw) as FullBodyMotionSpec };
    });
}

function collectNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) collectNumbers(item, out);
  }
  return out;
}

const ALL_SPECS = loadAllSpecs();

describe('библиотека MovementSimSpec (src/data/biomechanics/motion-sim/*.spec.json)', () => {
  it(`в библиотеке ≥ ${MIN_SPEC_COUNT} спек; все файлы — валидный JSON; slug, id и имена файлов уникальны`, () => {
    expect(ALL_SPECS.length).toBeGreaterThanOrEqual(MIN_SPEC_COUNT);
    const slugs = ALL_SPECS.map((entry) => entry.spec.slug);
    const ids = ALL_SPECS.map((entry) => entry.spec.id);
    const filenames = ALL_SPECS.map((entry) => entry.filename);
    expect(new Set(slugs).size).toBe(ALL_SPECS.length);
    expect(new Set(ids).size).toBe(ALL_SPECS.length);
    expect(new Set(filenames).size).toBe(ALL_SPECS.length);
    for (const entry of ALL_SPECS) {
      expect(entry.spec && typeof entry.spec === 'object' && !Array.isArray(entry.spec)).toBe(true);
      expect(typeof entry.spec.slug).toBe('string');
      expect(entry.spec.slug.trim().length).toBeGreaterThan(0);
      expect(typeof entry.spec.id).toBe('string');
      expect(entry.spec.id.trim().length).toBeGreaterThan(0);
    }
  });

  it('библиотека содержит 58 спек: исходные 5 + 53 силовых/ТА/арм/изоляционных паттернов', () => {
    const slugs = ALL_SPECS.map((entry) => entry.spec.slug);
    for (const slug of NEW_SPEC_SLUGS) expect(slugs, slug).toContain(slug);
    for (const slug of ASYMMETRIC_SIDE_SLUGS) {
      const entry = ALL_SPECS.find((e) => e.spec.slug === slug);
      expect(entry, slug).toBeTruthy();
      expect(
        entry!.spec.joints.some((jt) => jt.side === 'LEFT'),
        `${slug} LEFT side curve`,
      ).toBe(true);
      expect(
        entry!.spec.joints.some((jt) => jt.side === 'RIGHT'),
        `${slug} RIGHT side curve`,
      ).toBe(true);
    }
  });

  it('каждая спека проходит validateFullBodyMotionSpec: FULL_BODY, 8/8 регионов, titleRu/titleEn, фазы 0..100, pullOnly', () => {
    for (const entry of ALL_SPECS) {
      const { spec, filename } = entry;
      const result = validateFullBodyMotionSpec(spec);
      expect(result.errors, `${filename}: ${result.errors.join('; ')}`).toEqual([]);
      expect(result.valid).toBe(true);
      expect(spec.modelScope).toBe('FULL_BODY');
      expect([...(spec.bodyCoverage ?? [])].sort()).toEqual([...FULL_BODY_REGIONS].sort());
      expect(typeof spec.titleRu).toBe('string');
      expect(spec.titleRu.trim().length).toBeGreaterThan(0);
      expect(typeof spec.titleEn).toBe('string');
      expect((spec.titleEn as string).trim().length).toBeGreaterThan(0);
      expect(spec.pullOnly).toBe(true);
      expect(spec.phases.length).toBeGreaterThanOrEqual(2);
      expect(spec.phases[0]?.phasePct).toBe(0);
      expect(spec.phases[spec.phases.length - 1]?.phasePct).toBe(100);
      expect(Array.isArray(spec.assumptions) && spec.assumptions.length >= 1).toBe(true);
      expect(Array.isArray(spec.limitations)).toBe(true);
      for (const muscle of spec.muscles) {
        expect(muscle.lineOfAction, `${filename} ${muscle.bundleId}`).toBe('PULL');
        expect(muscle.tensionSign, `${filename} ${muscle.bundleId}`).toBe('NONNEGATIVE');
      }
    }
  });

  it('simulateFullBodyCurve (stepPct 5): ≥ 21 кадр, 35 суставов / 107 пучков, конечные числа, PULL-only (≥ 0), engineSupport', () => {
    for (const entry of ALL_SPECS) {
      const { spec, filename } = entry;
      const curve = simulateFullBodyCurve(spec, { stepPct: 5 });
      expect(curve.frames.length).toBeGreaterThanOrEqual(21);
      expect(curve.jointCount).toBe(CATALOG_JOINTS);
      expect(curve.muscleCount).toBe(CATALOG_MUSCLES);
      expect(Number.isFinite(curve.peakJointAngleDeg)).toBe(true);
      expect(curve.peakJointAngleDeg).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(curve.peakMuscleTensionNorm)).toBe(true);
      expect(curve.peakMuscleTensionNorm).toBeGreaterThanOrEqual(0);
      expect(curve.peakMuscleTensionNorm).toBeLessThanOrEqual(1);
      expect(curve.frames[0]?.phasePct).toBe(0);
      expect(curve.frames[curve.frames.length - 1]?.phasePct).toBe(100);

      for (const frame of curve.frames) {
        expect(new Set(frame.joints.map((j) => j.joint)).size, filename).toBe(CATALOG_JOINTS);
        expect(frame.muscles).toHaveLength(CATALOG_MUSCLES);
        expect(new Set(frame.muscles.map((m) => m.bundleId)).size).toBe(CATALOG_MUSCLES);
        expect(frame.catalog).toEqual({ joints: CATALOG_JOINTS, muscles: CATALOG_MUSCLES, regions: 8 });
        expect(frame.modelScope).toBe('FULL_BODY');
        expect(frame.bodyCoverage).toHaveLength(8);
        expect(typeof frame.phaseLabel).toBe('string');
        expect(frame.phaseLabel.trim().length).toBeGreaterThan(0);
        expect(Number.isFinite(frame.tSec)).toBe(true);
        expect(Number.isFinite(frame.durationSec)).toBe(true);
        expect(frame.engineSupport).toBeTruthy();
        expect(Number.isFinite(frame.engineSupport.supportedJoints)).toBe(true);
        expect(Number.isFinite(frame.engineSupport.extensionJoints)).toBe(true);
        expect(frame.engineSupport.supportedJoints).toBeGreaterThan(0);
        expect(frame.engineSupport.extensionJoints).toBeGreaterThanOrEqual(0);
        expect(frame.engineSupport.supportedJoints + frame.engineSupport.extensionJoints).toBeGreaterThan(0);

        for (const muscle of frame.muscles) {
          const label = `${filename} -> ${muscle.bundleId} @${frame.phasePct}%`;
          expect(Number.isFinite(muscle.tensionNorm), label).toBe(true);
          expect(Number.isFinite(muscle.activationNorm), label).toBe(true);
          expect(muscle.tensionNorm, label).toBeGreaterThanOrEqual(0);
          expect(muscle.activationNorm, label).toBeGreaterThanOrEqual(0);
          expect(muscle.tensionNorm, label).toBeLessThanOrEqual(1);
          expect(muscle.activationNorm, label).toBeLessThanOrEqual(1);
        }
        for (const joint of frame.joints) {
          expect(Number.isFinite(joint.angleDeg), `${filename} ${joint.joint} @${frame.phasePct}%`).toBe(true);
        }
        const numbers = collectNumbers({
          joints: frame.joints,
          muscles: frame.muscles,
          centerOfMass: frame.centerOfMass,
          contacts: frame.contacts,
        });
        expect(numbers.length).toBeGreaterThan(0);
        expect(
          numbers.every((n) => Number.isFinite(n)),
          filename,
        ).toBe(true);
        expect(Number.isFinite(frame.centerOfMass.x)).toBe(true);
        expect(Number.isFinite(frame.centerOfMass.y)).toBe(true);
        expect(Number.isFinite(frame.centerOfMass.z)).toBe(true);
      }
    }
  });

  it('детерминизм: повторный simulateFullBodyCurve (stepPct 10) на том же JSON даёт идентичный результат', () => {
    for (const entry of ALL_SPECS) {
      const first = simulateFullBodyCurve(entry.spec, { stepPct: 10 });
      const second = simulateFullBodyCurve(JSON.parse(entry.raw) as FullBodyMotionSpec, { stepPct: 10 });
      expect(second).toEqual(first);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    }
  });

  it('все 56 силовых/ТА/арм/изоляционных спек симулируются без исключений на шаге 5% и дают активные пучки', () => {
    const bySlug = new Map(ALL_SPECS.map((entry) => [entry.spec.slug, entry]));
    for (const slug of NEW_SPEC_SLUGS) {
      const entry = bySlug.get(slug);
      expect(entry, slug).toBeTruthy();
      if (!entry) continue;
      const curve = simulateFullBodyCurve(entry.spec, { stepPct: 5 });
      expect(curve.frames.length, slug).toBeGreaterThanOrEqual(21);
      expect(curve.peakJointAngleDeg, slug).toBeGreaterThan(0);
      expect(curve.peakMuscleTensionNorm, slug).toBeGreaterThan(0);
      const activeFrames = curve.frames.filter((frame) =>
        frame.muscles.some((muscle) => muscle.role !== 'idle' && muscle.tensionNorm > 0),
      );
      expect(activeFrames.length, `${slug}: активные пучки есть в кадрах`).toBeGreaterThan(0);
      for (const frame of curve.frames) {
        expect(frame.engineSupport.supportedJoints, slug).toBeGreaterThanOrEqual(7);
        expect(frame.engineSupport.extensionJoints, slug).toBeGreaterThan(0);
      }
    }
  });
});
