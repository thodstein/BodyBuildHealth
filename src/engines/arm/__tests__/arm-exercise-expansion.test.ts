/**
 * arm-exercise-expansion.test.ts — ARM-R14: содержательное покрытие расширения
 * каталога ARM (≥56 новых упражнений): техника/стиль (hook/toproll/press/
 * balanced), кисть, pron/sup/cup/rising, бицепс/брахиалис, back/side, плечо,
 * кор/ноги-якорь, хват и снаряды армлифтинга, всё оборудование.
 */
import { describe, it, expect } from 'vitest';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { ARM_EXERCISE_EXPANSION } from '../arm-exercise-expansion';

const PLACEHOLDER_RE = /TODO|FIXME|TBD|\.\.\.|undefined|null/;

const ALL_CATALOG_IDS = new Set(ARM_EXERCISES.map((e) => e.id));

describe('ARM-R14 expansion: объём, уникальность и ссылки', () => {
  it('≥56 новых упражнений; все id и имена уникальны и не дублируют каталог', () => {
    expect(ARM_EXERCISE_EXPANSION.length).toBeGreaterThanOrEqual(56);
    const ids = ARM_EXERCISE_EXPANSION.map((e) => e.id);
    const names = ARM_EXERCISE_EXPANSION.map((e) => e.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
    const catalogNames = new Set(ARM_EXERCISES.map((e) => e.name));
    for (const ex of ARM_EXERCISE_EXPANSION) {
      expect(catalogNames.has(ex.name), `${ex.id}: name in catalog`).toBe(true);
      expect(ARM_EXERCISES.filter((c) => c.id === ex.id).length, ex.id).toBe(1);
    }
  });

  it('у каждого expansion-упражнения есть русское имя и содержательная техника/комментарий', () => {
    for (const ex of ARM_EXERCISE_EXPANSION) {
      expect(/[А-Яа-яЁё]/.test(ex.name), `${ex.id}: русское имя`).toBe(true);
      expect(/[А-Яа-яЁё]/.test(String(ex.technique || '')), `${ex.id}: техника`).toBe(true);
      expect(/[А-Яа-яЁё]/.test(String(ex.comments || '')), `${ex.id}: комментарий`).toBe(true);
      expect(String(ex.technique).trim().length, `${ex.id}: technique len`).toBeGreaterThan(15);
      expect(String(ex.comments).trim().length, `${ex.id}: comments len`).toBeGreaterThan(10);
      expect(PLACEHOLDER_RE.test(`${ex.name} ${ex.technique} ${ex.comments}`), `${ex.id}: placeholder`).toBe(false);
    }
  });

  it('canReplace/cannotReplace не пустые, ссылки ведут на существующие id каталога, без пересечений', () => {
    for (const ex of ARM_EXERCISE_EXPANSION) {
      expect(ex.canReplace!.length, `${ex.id}: canReplace`).toBeGreaterThanOrEqual(1);
      expect(ex.cannotReplace!.length, `${ex.id}: cannotReplace`).toBeGreaterThanOrEqual(1);
      for (const id of [...ex.canReplace!, ...ex.cannotReplace!]) {
        expect(ALL_CATALOG_IDS.has(id), `${ex.id} -> ${id}`).toBe(true);
      }
      expect(ex.canReplace!.includes(ex.id), `${ex.id}: self in canReplace`).toBe(false);
      const overlap = ex.canReplace!.filter((id) => ex.cannotReplace!.includes(id));
      expect(overlap, `${ex.id}: overlap can/cannot`).toEqual([]);
    }
  });

  it('покрыто всё оборудование, группы и substitutionGroup-семьи ARM', () => {
    const equipment = new Set(ARM_EXERCISE_EXPANSION.map((e) => e.equipment));
    for (const eq of ['dumbbell', 'cable', 'barbell', 'band', 'grip_tool', 'bodyweight', 'kettlebell', 'machine']) {
      expect(equipment.has(eq), `equipment ${eq}`).toBe(true);
    }
    const sgs = new Set(ARM_EXERCISE_EXPANSION.map((e) => e.substitutionGroup));
    for (const sg of [
      'cup_iso',
      'wrist_ext',
      'pronation',
      'supination',
      'rising',
      'hammer',
      'reverse_curl',
      'bicep_curl',
      'side_press',
      'back_drag',
      'shoulder_int',
      'shoulder_ext',
      'core_anti',
      'grip_support',
      'grip_pinch',
      'grip_crush',
      'thumb_iso',
    ]) {
      expect(sgs.has(sg), `substitutionGroup ${sg}`).toBe(true);
    }
    const groups = new Set(ARM_EXERCISE_EXPANSION.map((e) => e.group));
    expect(groups.has('arms')).toBe(true);
    expect(groups.has('back')).toBe(true);
    expect(groups.has('shoulders')).toBe(true);
    expect(groups.has('core')).toBe(true);
  });

  it('покрыты техника/стиль и ключевые категории/снаряды (hook/toproll/press/balanced, implements)', () => {
    const text = ARM_EXERCISE_EXPANSION.map((e) => `${e.name} ${e.targetMuscle} ${e.technique} ${e.comments}`).join(
      '\n',
    );
    const low = text.toLowerCase();
    for (const kw of [
      'hook',
      'toproll',
      'press',
      'balanced',
      'сгибател',
      'разгибател',
      'пронац',
      'супинац',
      'cup',
      'rising',
      'брахиалис',
      'бицепс',
      'брахиорадиалис',
      'back pressure',
      'боковое давление',
      'ротаторная',
      'ноги-якорь',
      'хват поддержка',
      'хват щипок',
      'хват дробление',
    ]) {
      expect(low, `keyword ${kw}`).toContain(kw);
    }
    for (const impl of [
      'rolling thunder',
      'apollon axle',
      'ironmind hub',
      'saxon',
      'pinch block',
      'silver bullet',
      'coc',
      'excalibur',
      'fat gripz',
      'country crush',
      'raptor',
    ]) {
      expect(low, `implement ${impl}`).toContain(impl);
    }
  });
});
