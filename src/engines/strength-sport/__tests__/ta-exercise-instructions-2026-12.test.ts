import { describe, it, expect } from 'vitest';
import { SS_EX_META, SS_TECHNIQUE } from '../strength-sport-pool.engine';
import { exerciseWhyIds } from '../strength-sport-exercise-why';
import { listCuesForLift } from '../strength-sport-cue-library.engine';
import {
  formatExerciseInstruction,
  getExerciseInstructions,
  isKnownInstructionId,
  listInstructionIds,
} from '../strength-sport-exercise-instructions.engine';

const VALID_LEVELS = ['high', 'moderate', 'low', 'very_low', 'expert', 'heuristic'];

describe('инструкции по упражнениям ТА/стронга (2026-12)', () => {
  const unionIds = Array.from(new Set([...Object.keys(SS_EX_META), ...exerciseWhyIds()])).sort();

  it('покрывает union SS_EX_META и exercise-why (≥ SS_EX_META keys, 159 с TA-дополнениями)', () => {
    const ids = listInstructionIds();
    expect(ids.length).toBeGreaterThanOrEqual(Object.keys(SS_EX_META).length);
    expect(ids).toEqual(unionIds);
    expect(ids.length).toBeGreaterThanOrEqual(90);
    expect(ids.length).toBeLessThanOrEqual(160);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.keys(SS_EX_META)) expect(isKnownInstructionId(id)).toBe(true);
    for (const id of exerciseWhyIds()) expect(isKnownInstructionId(id)).toBe(true);
    expect(isKnownInstructionId('definitely_unknown_exercise')).toBe(false);
  });

  it('каждый известный id даёт непустые name/steps(≥2)/cues/mistakes/equipment/sourceNote', () => {
    for (const id of listInstructionIds()) {
      const instr = getExerciseInstructions(id);
      expect(instr, id).not.toBeNull();
      const x = instr!;
      expect(x.exerciseId, id).toBe(id);
      expect(x.name.trim().length, `${id}: name`).toBeGreaterThan(0);
      expect(Array.isArray(x.steps), `${id}: steps`).toBe(true);
      expect(x.steps.length, `${id}: steps>=2`).toBeGreaterThanOrEqual(2);
      expect(
        x.steps.every((s) => s.trim().length > 0),
        `${id}: steps nonempty`,
      ).toBe(true);
      expect(x.cues.length, `${id}: cues>=1`).toBeGreaterThanOrEqual(1);
      expect(
        x.cues.every((s) => s.trim().length > 0),
        `${id}: cues nonempty`,
      ).toBe(true);
      expect(x.mistakes.length, `${id}: mistakes>=1`).toBeGreaterThanOrEqual(1);
      expect(
        x.mistakes.every((s) => s.trim().length > 0),
        `${id}: mistakes nonempty`,
      ).toBe(true);
      expect(x.equipment.length, `${id}: equipment>=1`).toBeGreaterThanOrEqual(1);
      expect(x.sourceNote.trim().length, `${id}: sourceNote`).toBeGreaterThan(0);
      expect(['ss-meta', 'methodology', 'generic'], id).toContain(x.source);
      expect(VALID_LEVELS).toContain(x.evidence.level);
      expect(x.evidence.note || '').not.toMatch(/доказан/i);
      expect(x.sourceNote).not.toMatch(/PMID/i);
      expect(JSON.stringify(x)).not.toMatch(/PMID/i);
    }
  });

  it('snatch: шаги из SS_TECHNIQUE, cue/ошибки из cue-library, альтернативы есть', () => {
    const instr = getExerciseInstructions('snatch')!;
    expect(instr.exerciseId).toBe('snatch');
    expect(instr.name).toBe(SS_EX_META.snatch.name);

    const tech = SS_TECHNIQUE.snatch;
    const fragments = tech
      .split(/[,;:]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    expect(fragments.some((f) => instr.steps.some((s) => s.includes(f) || f.includes(s)))).toBe(true);
    expect(instr.steps.join(' ')).toContain('широкий хват');

    const cueEntries = listCuesForLift('snatch');
    expect(cueEntries.length).toBeGreaterThan(0);
    const cueTexts = cueEntries.map((e) => e.cue);
    const labels = cueEntries.map((e) => e.label);
    expect(instr.cues.some((c) => cueTexts.includes(c))).toBe(true);
    expect(instr.mistakes.some((m) => labels.includes(m))).toBe(true);
    expect(instr.alternatives.length).toBeGreaterThan(0);
    expect(instr.alternatives).not.toContain(SS_EX_META.snatch.name);
  });

  it('основные лифты имеют альтернативы, strongman — cue из библиотеки', () => {
    for (const id of ['snatch', 'clean_and_jerk', 'back_squat', 'front_squat', 'deadlift']) {
      const instr = getExerciseInstructions(id)!;
      expect(instr.alternatives.length, id).toBeGreaterThanOrEqual(1);
    }
    const yoke = getExerciseInstructions('yoke_walk')!;
    const strongCues = listCuesForLift('strongman');
    expect(yoke.cues.some((c) => strongCues.map((e) => e.cue).includes(c))).toBe(true);
    expect(yoke.mistakes.some((m) => strongCues.map((e) => e.label).includes(m))).toBe(true);
  });

  it('поиск: id, имя (case-insensitive), неизвестный id → generic, пустой вход → null', () => {
    const byName = getExerciseInstructions('Рывок классический');
    expect(byName?.exerciseId).toBe('snatch');
    expect(getExerciseInstructions('рывок классический')?.exerciseId).toBe('snatch');
    expect(getExerciseInstructions('back_squat')?.exerciseId).toBe('back_squat');

    const unknown = getExerciseInstructions('unknown_custom_lift');
    expect(unknown).not.toBeNull();
    expect(unknown!.exerciseId).toBe('unknown_custom_lift');
    expect(unknown!.name).toBe('unknown_custom_lift');
    expect(unknown!.source).toBe('generic');
    expect(unknown!.sourceNote.toLowerCase()).toContain('нет данных каталога');
    expect(unknown!.sourceNote).toContain('общий ориентир');
    expect(unknown!.steps.length).toBeGreaterThanOrEqual(2);
    expect(unknown!.cues.length).toBeGreaterThanOrEqual(1);
    expect(unknown!.mistakes.length).toBeGreaterThanOrEqual(1);
    expect(unknown!.equipment.length).toBeGreaterThanOrEqual(1);
    expect(unknown!.alternatives).toEqual([]);
    expect(VALID_LEVELS).toContain(unknown!.evidence.level);

    expect(getExerciseInstructions(null)).toBeNull();
    expect(getExerciseInstructions(undefined)).toBeNull();
    expect(getExerciseInstructions('')).toBeNull();
    expect(getExerciseInstructions('   ')).toBeNull();
  });

  it('formatExerciseInstruction содержит разделы Техника/Cue/Ошибки/Источник и название', () => {
    const instr = getExerciseInstructions('snatch')!;
    const text = formatExerciseInstruction(instr);
    expect(text).toContain('Техника');
    expect(text).toContain('Cue');
    expect(text).toContain('Ошибки');
    expect(text).toContain('Альтернативы');
    expect(text).toContain('Источник');
    expect(text).toContain(instr.name);
    expect(text).toContain(instr.steps[0]);
    expect(text).not.toMatch(/PMID/i);
  });

  it('возвращает копии массивов (кэш не мутируется вызывающим)', () => {
    const a = getExerciseInstructions('snatch')!;
    a.steps.push('mutated');
    a.cues.push('mutated');
    const b = getExerciseInstructions('snatch')!;
    expect(b.steps).not.toContain('mutated');
    expect(b.cues).not.toContain('mutated');
  });
});
