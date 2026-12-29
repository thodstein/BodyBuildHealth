import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG_FULL } from '../../../core/exercise-catalog';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { EXERCISE_BIOMECH_3D_MAP, resolveBiomech3DSlugForCatalog } from '../../../data/exercise-biomech-3d-map';
import { defaultAnthropometry } from '../anthropometry';
import {
  ALL_EQUIPMENT_ARCHETYPES_3D,
  getEquipmentArchetypeForExercise,
  invalidateCatalog3DCache,
  listAll3DBiomechExercises,
  resolveAnyExerciseToBiomechConfig,
  resolveBiomech3DSlug,
  type EquipmentArchetype3D,
} from '../catalog-3d-adapter';
import {
  getBuiltinExercises,
  getExerciseBySlug,
  getExerciseOrSynthesizeBySlug,
  validateExerciseConfig,
} from '../exercises';
import { MUSCLE_BY_ID } from '../muscles';
import { simulateExercise } from '../simulator';

const ANTHRO = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });
const VALID_ARCHETYPES = new Set<string>(ALL_EQUIPMENT_ARCHETYPES_3D);

describe('catalog-3d-adapter — universal 3D biomechanics coverage (ALL 681+ catalog + ARM exercises)', () => {
  it('merges all flagships + EXERCISE_CATALOG_FULL + ARM_EXERCISES cleanly with 0 duplicate slugs and preserves every builtin slug', () => {
    invalidateCatalog3DCache();
    const all = listAll3DBiomechExercises();
    const builtins = getBuiltinExercises();

    // Все встроенные флагманские slug присутствуют с isFlagship=true без изменений
    const bySlug = new Map(all.map((e) => [e.slug, e]));
    expect(bySlug.size).toBe(all.length);
    for (const b of builtins) {
      const entry = bySlug.get(b.slug);
      expect(entry, `missing flagship slug ${b.slug}`).toBeTruthy();
      expect(entry?.isFlagship, b.slug).toBe(true);
    }

    // Объединённый каталог покрывает > 800 уникальных упражнений (681 main + ~162 unique arm + флагманы)
    expect(all.length).toBeGreaterThanOrEqual(EXERCISE_CATALOG_FULL.length);
    expect(all.length).toBeGreaterThan(750);

    // Все 6 дисциплин представлены
    const disciplines = new Set(all.map((e) => e.discipline));
    expect(disciplines.has('BODYBUILDING')).toBe(true);
    expect(disciplines.has('POWERLIFTING')).toBe(true);
    expect(disciplines.has('WEIGHTLIFTING')).toBe(true);
    expect(disciplines.has('STRONGMAN')).toBe(true);
    expect(disciplines.has('ARM')).toBe(true);
    expect(disciplines.has('REHAB')).toBe(true);

    // Ни один nameEn не содержит кириллицу и все поля заполнены
    for (const entry of all) {
      expect(entry.id.length).toBeGreaterThan(0);
      expect(entry.slug.length).toBeGreaterThan(0);
      expect(entry.nameRu.length).toBeGreaterThan(0);
      expect(entry.nameEn.length).toBeGreaterThan(0);
      expect(entry.nameEn, entry.slug).not.toMatch(/[А-Яа-яЁё]/);
      expect(VALID_ARCHETYPES.has(entry.equipmentArchetype), `${entry.slug}: ${entry.equipmentArchetype}`).toBe(true);
    }

    // Мемоизация: повторный вызов возвращает тот же результат детерминированно
    expect(listAll3DBiomechExercises()).toBe(all);
  });

  it('maps 100% of EXERCISE_CATALOG_FULL to valid non-empty 3D slugs and preserves all 25 EXERCISE_BIOMECH_3D_MAP entries', () => {
    for (const [catId, expectedSlug] of Object.entries(EXERCISE_BIOMECH_3D_MAP)) {
      expect(resolveBiomech3DSlug(catId), catId).toBe(expectedSlug);
      expect(resolveBiomech3DSlugForCatalog(catId), catId).toBe(expectedSlug);
    }

    for (const ex of EXERCISE_CATALOG_FULL) {
      const slug = resolveBiomech3DSlug(ex.id);
      const slugDirect = resolveBiomech3DSlugForCatalog(ex.id);
      expect(slug, ex.id).toBeTruthy();
      expect(slug).toBe(slugDirect);
      expect(slug).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it('synthesizes valid ExerciseBiomechanicsConfig for ALL 681 exercises in EXERCISE_CATALOG_FULL and passes simulateExercise() without NaN', () => {
    const phases = [0, 50, 100];
    for (const ex of EXERCISE_CATALOG_FULL) {
      const cfg = resolveAnyExerciseToBiomechConfig(ex.id);
      const validation = validateExerciseConfig(cfg);
      expect(validation.valid, `${ex.id} (${cfg.slug}): ${JSON.stringify(validation.issues)}`).toBe(true);
      expect(VALID_ARCHETYPES.has(cfg.equipmentArchetype), ex.id).toBe(true);
      expect(getEquipmentArchetypeForExercise(cfg)).toBe(cfg.equipmentArchetype);

      // Все пучки должны существовать в реальном MUSCLE_CATALOG
      for (const b of cfg.muscle_bundles) {
        expect(MUSCLE_BY_ID[b.bundle_id], `${ex.id}: unknown bundle ${b.bundle_id}`).toBeTruthy();
      }

      // Симуляция на фазах 0 / 50 / 100% — конечные углы, моменты и активации, 0 NaN
      for (const phasePct of phases) {
        const frame = simulateExercise({
          exercise: cfg,
          anthropometry: ANTHRO,
          phasePct,
          loadKg: 60,
        });
        expect(Number.isFinite(frame.pose.angles.kneeDeg), `${ex.id}@${phasePct} knee`).toBe(true);
        expect(Number.isFinite(frame.pose.angles.hipDeg), `${ex.id}@${phasePct} hip`).toBe(true);
        expect(Number.isFinite(frame.pose.angles.ankleDeg), `${ex.id}@${phasePct} ankle`).toBe(true);
        expect(Number.isFinite(frame.pose.angles.shoulderDeg), `${ex.id}@${phasePct} shoulder`).toBe(true);
        expect(Number.isFinite(frame.pose.angles.elbowDeg), `${ex.id}@${phasePct} elbow`).toBe(true);
        expect(Number.isFinite(frame.pose.angles.lumbarDeg), `${ex.id}@${phasePct} lumbar`).toBe(true);
        expect(Number.isFinite(frame.dynamics.l4l5.momentNm), `${ex.id}@${phasePct} l4l5M`).toBe(true);
        expect(Number.isFinite(frame.dynamics.l4l5.shearN), `${ex.id}@${phasePct} l4l5Shear`).toBe(true);
        expect(Number.isFinite(frame.dynamics.joints.KNEE.momentNm), `${ex.id}@${phasePct} kneeM`).toBe(true);
        expect(Number.isFinite(frame.dynamics.joints.HIP.momentNm), `${ex.id}@${phasePct} hipM`).toBe(true);
        expect(Number.isFinite(frame.bar.x) && Number.isFinite(frame.bar.y), `${ex.id}@${phasePct} bar`).toBe(true);
        expect(Number.isFinite(frame.cop.heelLoadPct), `${ex.id}@${phasePct} cop`).toBe(true);

        const bundleValues = Object.values(frame.activations.bundles);
        expect(bundleValues.length, `${ex.id}@${phasePct} bundles`).toBeGreaterThan(0);
        for (const b of bundleValues) {
          expect(Number.isFinite(b.activation), `${ex.id}@${phasePct} ${b.bundleId}`).toBe(true);
          expect(b.activation).toBeGreaterThanOrEqual(0);
          expect(b.activation).toBeLessThanOrEqual(1);
          expect(Number.isFinite(b.contributionNm)).toBe(true);
        }
      }
    }
  });

  it('synthesizes valid ExerciseBiomechanicsConfig for ALL ARM_EXERCISES and passes simulateExercise()', () => {
    for (const ex of ARM_EXERCISES) {
      const cfg = resolveAnyExerciseToBiomechConfig(ex.id);
      const validation = validateExerciseConfig(cfg);
      expect(validation.valid, `ARM ${ex.id}: ${JSON.stringify(validation.issues)}`).toBe(true);
      expect(VALID_ARCHETYPES.has(cfg.equipmentArchetype), ex.id).toBe(true);

      const frame = simulateExercise({
        exercise: cfg,
        anthropometry: ANTHRO,
        phasePct: 50,
        loadKg: 25,
      });
      expect(Number.isFinite(frame.pose.angles.elbowDeg), `ARM ${ex.id}`).toBe(true);
      expect(Number.isFinite(frame.dynamics.l4l5.momentNm), `ARM ${ex.id}`).toBe(true);
      for (const b of Object.values(frame.activations.bundles)) {
        expect(Number.isFinite(b.activation), `ARM ${ex.id} ${b.bundleId}`).toBe(true);
      }
    }
  });

  it('covers all 31 EquipmentArchetype3D archetypes accurately across representative exercises', () => {
    const samples: Array<[string, EquipmentArchetype3D]> = [
      ['barbell_back_squat_high_bar', 'barbell'],
      ['lateral_raise', 'dumbbell'],
      ['reverse_ez_curl', 'ez_bar'],
      ['kb_clean', 'kettlebell'],
      ['barbell_bench_press_flat', 'flat_bench'],
      ['incline_bench_press_30_45', 'incline_bench'],
      ['decline_bar', 'decline_bench'],
      ['triceps_pushdown_cable', 'cable_high'],
      ['cable_lateral_raise_lower_wrist', 'cable_low'],
      ['pallof_press', 'cable_mid'],
      ['lat_pulldown_chest', 'lat_pulldown'],
      ['leg_extension_machine', 'leg_extension'],
      ['leg_curl_seated', 'seated_leg_curl'],
      ['leg_curl_lying', 'lying_leg_curl'],
      ['leg_press', 'leg_press'],
      ['bench_smith', 'smith_hack'],
      ['preacher_curl', 'preacher_bench'],
      ['pec_deck', 'pec_deck'],
      ['hyperextension', 'hyperextension'],
      ['calf_raise', 'calf_block'],
      ['pull_up_pronated', 'pullup_rig'],
      ['parallel_bar_dip', 'dip_station'],
      ['bulgarian_split_squat_dumbbell', 'split_squat_stand'],
      ['deficit_deadlift', 'deficit_platform'],
      ['block_pull_deadlift', 'pull_blocks'],
      ['board_press', 'board_press'],
      ['box_jump', 'plyo_platform'],
      ['rolling_thunder', 'arm_implement'],
      ['log_press', 'strongman_log'],
      ['atlas_stone_load', 'atlas_stone'],
      ['plank', 'bodyweight'],
    ];

    const covered = new Set<EquipmentArchetype3D>();
    for (const [slugOrId, expected] of samples) {
      const got = getEquipmentArchetypeForExercise(slugOrId);
      expect(got, `${slugOrId} should map to ${expected}`).toBe(expected);
      covered.add(got);
    }
    expect(covered.size).toBe(ALL_EQUIPMENT_ARCHETYPES_3D.length);
  });

  it('keeps getExerciseBySlug backward-compatible: flagship exact, valid catalog resolves, unknown returns undefined', () => {
    // Флагман возвращается точно
    const flagship = getExerciseBySlug('barbell_back_squat_high_bar');
    expect(flagship?.slug).toBe('barbell_back_squat_high_bar');

    // Валидные не-флагманские упражнения основного каталога и ARM резолвятся
    const decline = getExerciseBySlug('decline_bar');
    expect(decline).toBeTruthy();
    expect(validateExerciseConfig(decline).valid).toBe(true);

    const rt = getExerciseBySlug('rolling_thunder');
    expect(rt).toBeTruthy();
    expect(validateExerciseConfig(rt).valid).toBe(true);

    // Алиас из EXERCISE_BIOMECH_3D_MAP → флагман
    expect(getExerciseBySlug('squat')?.slug).toBe('barbell_back_squat_high_bar');

    // Несуществующий slug по-прежнему возвращает undefined (совместимость с review-fixes.test.ts)
    expect(getExerciseBySlug('nonexistent_exercise_xyz_999')).toBeUndefined();
    expect(getExerciseBySlug('ota_catalog_squat')).toBeUndefined();

    // getExerciseOrSynthesizeBySlug и resolveAnyExerciseToBiomechConfig гарантированно синтезируют даже неизвестный slug
    const fallback = getExerciseOrSynthesizeBySlug('custom_unknown_exercise');
    expect(validateExerciseConfig(fallback).valid).toBe(true);
    const det1 = resolveAnyExerciseToBiomechConfig('decline_bar');
    const det2 = resolveAnyExerciseToBiomechConfig('decline_bar');
    expect(det1).toEqual(det2);
  });
});
