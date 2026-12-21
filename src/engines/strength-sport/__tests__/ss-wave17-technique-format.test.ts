/**
 * ss-wave17-technique-format.test.ts — волна 17: formatExerciseInstruction печатает
 * отдых из opts и справочные секции biomech/targetMuscle из уже существующих данных
 * (без новых медчисел/PMID), только непустые поля, детерминированный порядок;
 * opts restSeconds/tempo не мутируют кэш.
 */
import { describe, it, expect } from 'vitest';
import { formatExerciseInstruction, getExerciseInstructions } from '../strength-sport-exercise-instructions.engine';

describe('волна 17: formatExerciseInstruction — отдых/биомеханика/целевая мышца', () => {
  it('deadlift: секции биомеханики и целевой мышцы совпадают с данными справочника', () => {
    const instr = getExerciseInstructions('deadlift')!;
    const bio = instr.biomech!;
    const target = instr.targetMuscle!;
    expect(bio).toBeTruthy();
    expect(target).toBeTruthy();

    const text = formatExerciseInstruction(instr);
    expect(text).toContain('Биомеханика (справочник):');
    // категория/сложность/CNS/риск — в человекочитаемом виде
    expect(text).toContain('Категория: пауэрлифтинг');
    expect(text).toContain(`Сложность: ${bio.difficulty}/5`);
    expect(text).toContain(`CNS: ${bio.cnsDemand}/5`);
    expect(text).toContain('Риск: высокий');
    // суставы/ROM/мышцы/стабилизаторы/cues/замены
    expect(text).toContain('Нагрузка на суставы:');
    expect(text).toContain(`бедро ${bio.jointStress!.hip}/10`);
    expect(text).toContain(`спина ${bio.jointStress!.spine}/10`);
    expect(text).toContain('Первичные мышцы:');
    for (const m of bio.primaryMuscles || []) expect(text).toContain(m);
    for (const m of bio.secondaryMuscles || []) expect(text).toContain(m);
    expect(text).toContain('Стабилизаторы:');
    for (const m of bio.stabilizers || []) expect(text).toContain(m);
    expect(text).toContain('ROM:');
    expect(text).toContain(`бедро: ${bio.romRequirements!.hip}°`);
    expect(text).toContain('Cue справочника:');
    for (const cue of bio.techniqueCues || []) expect(text).toContain(cue);
    expect(text).toContain('Замены:');
    for (const sub of bio.substitutions || []) expect(text).toContain(sub);

    // целевая мышца: название/группа/MMC/cues/ошибки
    expect(text).toContain('Целевая мышца (справочник):');
    expect(text).toContain(target.nameRu!);
    expect(text).toContain('спина');
    expect(text).toContain(`MMC: ${target.mmc}`);
    for (const cue of target.techniqueCues || []) expect(text).toContain(cue);
    expect(text).toContain('Ошибки справочника:');
    for (const mistake of target.commonMistakes || []) expect(text).toContain(mistake);

    // новые данные — только копии справочника, без PMID
    expect(text).not.toMatch(/PMID/i);
  });

  it('back_squat: есть биомеханика и целевая мышца (SS-алиас → квадрицепс), замены-известные id резолвятся в имя', () => {
    const instr = getExerciseInstructions('back_squat')!;
    expect(instr.targetMuscle).not.toBeNull();
    expect(instr.targetMuscle?.group).toBe('legs');
    const text = formatExerciseInstruction(instr);
    expect(text).toContain('Биомеханика (справочник):');
    expect(text).toContain('Категория: пауэрлифтинг');
    expect(text).toContain('колено 7/10');
    expect(text).toContain('бедро 6/10');
    expect(text).toContain('колено: 90°');
    expect(text).toContain('Квадрицепсы');
    expect(text).toContain('Разгибатели спины, Кор');
    expect(text).toContain(getExerciseInstructions('front_squat')!.name);
    expect(text).toContain('Целевая мышца (справочник):');
    expect(text).toContain(instr.targetMuscle!.nameRu!);
    expect(text).toContain(`MMC: ${instr.targetMuscle!.mmc}`);
    expect(text).not.toContain('Отдых:');
  });

  it('id без записей в справочниках (snatch) и generic: пустых секций нет', () => {
    for (const id of ['snatch', 'unknown_custom_lift_wave17']) {
      const instr = getExerciseInstructions(id)!;
      expect(instr.biomech).toBeNull();
      expect(instr.targetMuscle).toBeNull();
      const text = formatExerciseInstruction(instr);
      expect(text, id).not.toContain('Биомеханика (справочник)');
      expect(text, id).not.toContain('Целевая мышца (справочник)');
      expect(text, id).not.toContain('Отдых:');
      expect(text, id).not.toContain('Категория:');
      // базовые разделы на месте
      expect(text, id).toContain('Техника');
      expect(text, id).toContain('Источник');
    }
  });

  it('opts restSeconds/tempo печатаются (план отдельно от guidance), не мутируют кэш и не оставляют пустых секций', () => {
    const baseBefore = getExerciseInstructions('back_squat')!;
    const baseTempo = baseBefore.tempo;
    expect(baseBefore.restSeconds).toBeNull();
    expect(baseBefore.planTempo ?? null).toBeNull();

    const withOpts = getExerciseInstructions('back_squat', { restSeconds: 120, tempo: '2-1-1' })!;
    expect(withOpts.tempo).toBe(baseTempo);
    expect(withOpts.planTempo).toBe('2-1-1');
    const text = formatExerciseInstruction(withOpts);
    expect(text).toContain('Отдых: 120 с');
    // профильный guidance остаётся в «Темп:», темп плана — отдельной строкой
    expect(text).toContain(`Темп: ${baseTempo}`);
    expect(text).toContain('Темп плана: 2-1-1');
    expect(text).toContain('Биомеханика (справочник):');

    // кэш и базовый формат не изменились
    const after = getExerciseInstructions('back_squat')!;
    expect(after.restSeconds).toBeNull();
    expect(after.tempo).toBe(baseTempo);
    expect(after.planTempo ?? null).toBeNull();
    const baseText = formatExerciseInstruction(after);
    expect(baseText).not.toContain('Отдых:');
    expect(baseText).not.toContain('Темп плана:');
    expect(baseText).not.toContain('Темп: 2-1-1');
    expect(baseText).toContain(`Темп: ${baseTempo}`);

    // невалидный/нулевой rest не печатает секцию; generic с opts получает только rest/planTempo
    const zeroRest = getExerciseInstructions('back_squat', { restSeconds: 0 })!;
    expect(formatExerciseInstruction(zeroRest)).not.toContain('Отдых:');
    const genericOpts = getExerciseInstructions('unknown_custom_lift_wave17', { restSeconds: 75, tempo: '2-0-1-0' })!;
    const genericText = formatExerciseInstruction(genericOpts);
    expect(genericText).toContain('Отдых: 75 с');
    expect(genericText).toContain('Темп плана: 2-0-1-0');
    expect(genericText).not.toContain('Темп: 2-0-1-0');
    expect(genericText).not.toContain('Биомеханика (справочник)');
    expect(genericText).not.toContain('Целевая мышца (справочник)');
  });

  it('форматирование детерминировано; порядок секций безусловный (отдых → темп плана → биомеханика → мышца → источник)', () => {
    const instr = getExerciseInstructions('deadlift')!;
    const a = formatExerciseInstruction(instr);
    const b = formatExerciseInstruction(instr);
    expect(a).toBe(b);

    // deadlift без opts: секции «Отдых» нет вовсе — явная проверка, а не пропуск условия.
    expect(a.indexOf('Отдых:')).toBe(-1);
    expect(a).not.toContain('Отдых:');
    expect(a).not.toContain('Темп плана:');
    const iBio = a.indexOf('Биомеханика (справочник):');
    const iTarget = a.indexOf('Целевая мышца (справочник):');
    const iSource = a.indexOf('Источник:');
    expect(iBio).toBeGreaterThanOrEqual(0);
    expect(iTarget).toBeGreaterThanOrEqual(0);
    expect(iSource).toBeGreaterThanOrEqual(0);
    expect(iBio).toBeLessThan(iTarget);
    expect(iTarget).toBeLessThan(iSource);

    // deadlift с opts: «Отдых» и «Темп плана» есть и идут ДО биомеханики/мышцы/источника.
    const withRest = getExerciseInstructions('deadlift', { restSeconds: 180, tempo: '3-1-1' })!;
    const r = formatExerciseInstruction(withRest);
    expect(r).toContain('Отдых: 180 с');
    expect(r).toContain('Темп плана: 3-1-1');
    const iRest = r.indexOf('Отдых: 180 с');
    const iPlanTempo = r.indexOf('Темп плана: 3-1-1');
    const rBio = r.indexOf('Биомеханика (справочник):');
    const rTarget = r.indexOf('Целевая мышца (справочник):');
    const rSource = r.indexOf('Источник:');
    expect(iRest).toBeGreaterThanOrEqual(0);
    expect(iPlanTempo).toBeGreaterThanOrEqual(0);
    expect(rBio).toBeGreaterThanOrEqual(0);
    expect(rTarget).toBeGreaterThanOrEqual(0);
    expect(rSource).toBeGreaterThanOrEqual(0);
    expect(iRest).toBeLessThan(iPlanTempo);
    expect(iPlanTempo).toBeLessThan(rBio);
    expect(rBio).toBeLessThan(rTarget);
    expect(rTarget).toBeLessThan(rSource);

    // opts не мутируют кэш: базовый deadlift по-прежнему без отдыха и темпа плана.
    const baseAgain = getExerciseInstructions('deadlift')!;
    expect(baseAgain.restSeconds).toBeNull();
    expect(baseAgain.planTempo ?? null).toBeNull();
    expect(formatExerciseInstruction(baseAgain)).not.toContain('Отдых:');
  });
});
