/**
 * arm-exercise-instructions.test.ts — ARM-R14: 100% покрытие каталога ARM
 * инструкциями выполнения (setup/execution/breathing/cues/mistakes/safety/
 * alternatives/rest/tempo/source/evidence), полнота why-слоя и валидность
 * записей каталога (включая expansion ≥150 упражнений).
 */
import { describe, it, expect } from 'vitest';
import { ARM_EXERCISES, validateArmCatalog } from '../../../core/exercise-catalog-arm';
import { ARM_EXERCISE_EXPANSION } from '../arm-exercise-expansion';
import { armExerciseWhy, armExerciseWhyIds } from '../arm-exercise-why';
import {
  ARM_EXERCISE_INSTRUCTIONS,
  armExerciseInstruction,
  armExerciseInstructionIds,
  type ArmExerciseInstruction,
} from '../arm-exercise-instructions';

const PLACEHOLDER_RE = /TODO|FIXME|TBD|\.\.\.|undefined|null/;
const VALID_EVIDENCE: ArmExerciseInstruction['evidence'][] = ['practice', 'heuristic', 'project_method'];
const VALID_GROUPS = ['arms', 'back', 'core', 'shoulders'];
const VALID_TYPES = ['compound', 'isolation'];
const VALID_EQUIPMENT = ['dumbbell', 'cable', 'barbell', 'band', 'grip_tool', 'bodyweight', 'kettlebell', 'machine'];
const VALID_DIFFICULTY = ['beginner', 'intermediate', 'advanced'];
const VALID_JOINT = ['low', 'med', 'high'];
const BASE_TOTAL = 94;

function assertNoPlaceholder(value: unknown, label: string): void {
  expect(PLACEHOLDER_RE.test(JSON.stringify(value) ?? ''), label).toBe(false);
}

describe('ARM-R14: каталог ≥150 и валидность записей', () => {
  it('ARM_EXERCISES ≥150, expansion ≥56, итог = 94 базовых + expansion', () => {
    expect(ARM_EXERCISE_EXPANSION.length).toBeGreaterThanOrEqual(56);
    expect(ARM_EXERCISES.length).toBeGreaterThanOrEqual(150);
    expect(ARM_EXERCISES.length).toBe(BASE_TOTAL + ARM_EXERCISE_EXPANSION.length);
    expect(ARM_EXERCISES.length).toBe(167);
    expect(validateArmCatalog()).toEqual([]);
  });

  it('уникальные id и имена, каждая expansion-запись присутствует в каталоге ровно один раз', () => {
    const ids = ARM_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = ARM_EXERCISES.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
    const catalogIds = new Set(ids);
    const expIds = ARM_EXERCISE_EXPANSION.map((e) => e.id);
    expect(new Set(expIds).size).toBe(expIds.length);
    for (const ex of ARM_EXERCISE_EXPANSION) {
      expect(catalogIds.has(ex.id), ex.id).toBe(true);
      expect(ids.filter((id) => id === ex.id).length, ex.id).toBe(1);
    }
  });

  it('каждая запись каталога имеет валидные обязательные поля Exercise', () => {
    for (const ex of ARM_EXERCISES) {
      expect(typeof ex.id, 'id').toBe('string');
      expect(ex.id.trim().length, `${ex.id}: id`).toBeGreaterThan(0);
      expect(ex.name.trim().length, `${ex.id}: name`).toBeGreaterThan(0);
      expect(VALID_GROUPS, `${ex.id}: group`).toContain(ex.group);
      expect(VALID_TYPES, `${ex.id}: type`).toContain(ex.type);
      expect(VALID_EQUIPMENT, `${ex.id}: equipment`).toContain(ex.equipment);
      expect(VALID_DIFFICULTY, `${ex.id}: difficulty`).toContain(ex.difficulty);
      expect(VALID_JOINT, `${ex.id}: jointStress`).toContain(ex.jointStress);
      expect(Number.isFinite(ex.fatigueCost), `${ex.id}: fatigueCost`).toBe(true);
      expect(ex.fatigueCost, `${ex.id}: fatigueCost`).toBeGreaterThan(0);
      expect(ex.fatigueCost, `${ex.id}: fatigueCost`).toBeLessThanOrEqual(10);
      expect(String(ex.targetMuscle || '').trim().length, `${ex.id}: targetMuscle`).toBeGreaterThan(0);
      expect(Number.isFinite(ex.order), `${ex.id}: order`).toBe(true);
      expect(Number(ex.order), `${ex.id}: order`).toBeGreaterThanOrEqual(1);
      expect(String(ex.substitutionGroup || '').trim().length, `${ex.id}: substitutionGroup`).toBeGreaterThan(0);
      expect(ex.movementPattern, `${ex.id}: movementPattern`).toBeTruthy();
      expect(Array.isArray(ex.canReplace), `${ex.id}: canReplace`).toBe(true);
      expect(Array.isArray(ex.cannotReplace), `${ex.id}: cannotReplace`).toBe(true);
      expect(String(ex.technique || '').trim().length, `${ex.id}: technique`).toBeGreaterThan(0);
      expect(String(ex.comments || '').trim().length, `${ex.id}: comments`).toBeGreaterThan(0);
      expect(Number.isFinite(ex.pauseSeconds), `${ex.id}: pauseSeconds`).toBe(true);
      expect(Number(ex.pauseSeconds), `${ex.id}: pauseSeconds`).toBeGreaterThanOrEqual(0);
      expect(typeof ex.peakContraction, `${ex.id}: peakContraction`).toBe('boolean');
      expect(typeof ex.stretchPhase, `${ex.id}: stretchPhase`).toBe('boolean');
      assertNoPlaceholder(
        [
          ex.id,
          ex.name,
          ex.targetMuscle,
          ex.substitutionGroup,
          ex.technique,
          ex.comments,
          ex.canReplace,
          ex.cannotReplace,
        ],
        `${ex.id}: placeholder`,
      );
    }
  });
});

describe('ARM-R14: why-слой покрывает весь каталог', () => {
  it('armExerciseWhyIds() = все id каталога, без пропусков и дублей', () => {
    const ids = armExerciseWhyIds();
    const catalogIds = ARM_EXERCISES.map((e) => e.id);
    expect(ids.length).toBe(ARM_EXERCISES.length);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...catalogIds].sort());
  });

  it('каждый id имеет why с непустыми what/why/mistakes/source и cues 2–5', () => {
    for (const ex of ARM_EXERCISES) {
      const w = armExerciseWhy(ex.id);
      expect(w, ex.id).not.toBeNull();
      for (const field of ['what', 'why', 'mistakes', 'source', 'tempo', 'progression'] as const) {
        expect(String(w![field] || '').trim().length, `${ex.id}.${field}`).toBeGreaterThan(0);
      }
      expect(Array.isArray(w!.cues), `${ex.id}.cues`).toBe(true);
      expect(w!.cues.length, `${ex.id}.cues.length`).toBeGreaterThanOrEqual(2);
      expect(w!.cues.length, `${ex.id}.cues.length`).toBeLessThanOrEqual(5);
      for (const cue of w!.cues) expect(cue.trim().length, `${ex.id}.cue`).toBeGreaterThan(0);
      assertNoPlaceholder(
        [w!.what, w!.why, w!.mistakes, w!.source, w!.cues, w!.tempo, w!.progression],
        `${ex.id}: why placeholder`,
      );
    }
    expect(armExerciseWhy('unknown_id_xyz')).toBeNull();
  });
});

describe('ARM-R14: инструкции выполнения — 100% каталога', () => {
  it('ARM_EXERCISE_INSTRUCTIONS покрывает все id каталога; helpers согласованы', () => {
    const ids = armExerciseInstructionIds();
    const catalogIds = ARM_EXERCISES.map((e) => e.id);
    expect(ids.length).toBe(ARM_EXERCISES.length);
    expect(Object.keys(ARM_EXERCISE_INSTRUCTIONS).length).toBe(ARM_EXERCISES.length);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...catalogIds].sort());
    expect(armExerciseInstruction('unknown_id_xyz')).toBeNull();
    expect(armExerciseInstruction('')).toBeNull();
  });

  it('у каждого id: все строки непустые, cues 2–5, mistakes/safety/alternatives ≥1, валидный evidence', () => {
    for (const ex of ARM_EXERCISES) {
      const inst = armExerciseInstruction(ex.id);
      expect(inst, ex.id).not.toBeNull();
      expect(inst!.id).toBe(ex.id);
      for (const field of ['setup', 'execution', 'breathing', 'rest', 'tempo', 'source'] as const) {
        expect(typeof inst![field], `${ex.id}.${field}`).toBe('string');
        expect(inst![field].trim().length, `${ex.id}.${field}`).toBeGreaterThan(0);
      }
      expect(Array.isArray(inst!.cues), `${ex.id}.cues`).toBe(true);
      expect(inst!.cues.length, `${ex.id}.cues.length`).toBeGreaterThanOrEqual(2);
      expect(inst!.cues.length, `${ex.id}.cues.length`).toBeLessThanOrEqual(5);
      expect(Array.isArray(inst!.mistakes), `${ex.id}.mistakes`).toBe(true);
      expect(inst!.mistakes.length, `${ex.id}.mistakes`).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(inst!.safety), `${ex.id}.safety`).toBe(true);
      expect(inst!.safety.length, `${ex.id}.safety`).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(inst!.alternatives), `${ex.id}.alternatives`).toBe(true);
      expect(inst!.alternatives.length, `${ex.id}.alternatives`).toBeGreaterThanOrEqual(1);
      for (const cue of inst!.cues) expect(cue.trim().length, `${ex.id}.cue`).toBeGreaterThan(0);
      for (const m of inst!.mistakes) expect(m.trim().length, `${ex.id}.mistake`).toBeGreaterThan(0);
      for (const s of inst!.safety) expect(s.trim().length, `${ex.id}.safety`).toBeGreaterThan(0);
      for (const a of inst!.alternatives) expect(a.trim().length, `${ex.id}.alt`).toBeGreaterThan(0);
      expect(VALID_EVIDENCE, `${ex.id}.evidence`).toContain(inst!.evidence);
      expect(
        inst!.safety.some((s) => /боль|врач/i.test(s)),
        `${ex.id}: pain/doctor rule`,
      ).toBe(true);
      assertNoPlaceholder(inst, `${ex.id}: instruction placeholder`);
    }
  });

  it('альтернативы берутся из canReplace (валидные id каталога), без самоссылки', () => {
    for (const ex of ARM_EXERCISES) {
      const inst = armExerciseInstruction(ex.id)!;
      expect(inst.alternatives.includes(`${ex.name} (${ex.id})`), ex.id).toBe(false);
      const validCan = (ex.canReplace || []).filter((id) => ARM_EXERCISES.some((c) => c.id === id));
      if (validCan.length > 0) {
        const altText = inst.alternatives.join(' | ');
        expect(
          validCan.some((id) => altText.includes(`(${id})`)),
          `${ex.id}: alternatives from canReplace`,
        ).toBe(true);
      }
    }
  });
});
