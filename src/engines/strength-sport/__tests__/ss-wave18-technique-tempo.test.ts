/**
 * ss-wave18-technique-tempo.test.ts — волна 18: opts.tempo плана больше не перезаписывает
 * профильный методический guidance `instr.tempo`, а кладётся в отдельное поле `planTempo`;
 * `formatExerciseInstruction` печатает оба (guidance — «Темп:», план — «Темп плана:»);
 * без opts поведение волны 17 прежнее; кэш и opts не мутируются.
 */
import { describe, it, expect } from 'vitest';
import { formatExerciseInstruction, getExerciseInstructions } from '../strength-sport-exercise-instructions.engine';

describe('волна 18: planTempo отдельно от профильного tempo', () => {
  it('id с профильным guidance + opts.tempo: instr.tempo не меняется, planTempo = нормализованный opts', () => {
    const base = getExerciseInstructions('back_squat')!;
    expect(base.tempo.length).toBeGreaterThan(0);
    expect(base.tempo).toContain('Контролируйте');
    expect(base.planTempo ?? null).toBeNull();

    const withTempo = getExerciseInstructions('back_squat', { tempo: ' 2-1-1 ' })!;
    expect(withTempo.tempo).toBe(base.tempo);
    expect(withTempo.tempo).toContain('Контролируйте');
    expect(withTempo.planTempo).toBe('2-1-1');
  });

  it('без opts / пустой tempo → planTempo null; опции разных вызовов не загрязняют кэш', () => {
    const base = getExerciseInstructions('deadlift')!;
    expect(base.planTempo ?? null).toBeNull();
    expect(getExerciseInstructions('deadlift', {})!.planTempo ?? null).toBeNull();
    expect(getExerciseInstructions('deadlift', { tempo: '   ' })!.planTempo ?? null).toBeNull();

    const withA = getExerciseInstructions('deadlift', { tempo: '3-1-1-0', restSeconds: 180 })!;
    const withB = getExerciseInstructions('deadlift', { tempo: '2-0-1-0' })!;
    expect(withA.planTempo).toBe('3-1-1-0');
    expect(withA.restSeconds).toBe(180);
    expect(withA.tempo).toBe(base.tempo);
    expect(withB.planTempo).toBe('2-0-1-0');
    expect(withB.restSeconds).toBeNull();
    expect(withB.tempo).toBe(base.tempo);

    // кэш не мутирован ни opts, ни мутацией возвращённой копии
    withA.planTempo = 'mutated';
    const after = getExerciseInstructions('deadlift')!;
    expect(after.tempo).toBe(base.tempo);
    expect(after.planTempo ?? null).toBeNull();
    expect(after.restSeconds).toBeNull();
  });

  it('opts объект не мутируется (замороженный opts, пробелы сохраняются на входе)', () => {
    const opts = Object.freeze({ restSeconds: 90, tempo: ' 2-0-1-0 ' });
    const instr = getExerciseInstructions('snatch', opts)!;
    expect(instr.restSeconds).toBe(90);
    expect(instr.planTempo).toBe('2-0-1-0');
    expect(opts.restSeconds).toBe(90);
    expect(opts.tempo).toBe(' 2-0-1-0 ');
  });

  it('generic без профильного guidance: planTempo из opts задаётся, tempo остаётся пустым', () => {
    const generic = getExerciseInstructions('unknown_custom_lift_wave18', { tempo: '2-1-1' })!;
    expect(generic.source).toBe('generic');
    expect(generic.tempo).toBe('');
    expect(generic.planTempo).toBe('2-1-1');
  });

  it('formatExerciseInstruction печатает и guidance, и «Темп плана: 2-1-1»; без opts — как в волне 17', () => {
    const base = getExerciseInstructions('back_squat')!;
    const baseText = formatExerciseInstruction(base);
    expect(baseText).toContain(`Темп: ${base.tempo}`);
    expect(baseText).not.toContain('Темп плана:');

    const withTempo = getExerciseInstructions('back_squat', { tempo: '2-1-1' })!;
    const text = formatExerciseInstruction(withTempo);
    expect(text).toContain(`Темп: ${base.tempo}`);
    expect(text).toContain('Темп плана: 2-1-1');
    // guidance не подменяется числовым темпом плана
    expect(text).not.toContain('Темп: 2-1-1');

    // generic: профильного темпа нет — только строка плана, без пустого «Темп:»
    const generic = getExerciseInstructions('unknown_custom_lift_wave18', { tempo: '2-1-1' })!;
    const genericText = formatExerciseInstruction(generic);
    expect(genericText).toContain('Темп плана: 2-1-1');
    expect(genericText).not.toContain('Темп: 2-1-1');
    expect(genericText.split('\n').filter((line) => line.startsWith('Темп'))).toEqual(['Темп плана: 2-1-1']);
  });
});
