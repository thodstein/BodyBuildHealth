/**
 * ss-wave16-technique-depth.test.ts — глубина карточки техники ТА/стронга:
 * biomech из EXERCISE_BIOMECHANICS_DB (BB-маппинг через EXERCISE_ID_MAP),
 * targetMuscle из TARGET_MUSCLE_DB (EXERCISE_TO_MUSCLE_KEY), opts restSeconds/tempo,
 * неизменность кэша/справочников и 121-id инварианты.
 * Новых медчисел/PMID нет: значения копируются из существующих справочников репозитория.
 */
import { describe, it, expect } from 'vitest';
import {
  EXERCISE_BIOMECHANICS_DB,
  hasExerciseBioEntry,
  type ExerciseBio,
} from '../../../data/exercise-biomechanics-db';
import { getMappedBioId } from '../../../data/exercise-id-mapping';
import { EXERCISE_TO_MUSCLE_KEY, TARGET_MUSCLE_DB, type TargetMuscleEntry } from '../../../data/target-muscle-db';
import { SS_EX_META } from '../strength-sport-pool.engine';
import { exerciseWhyIds } from '../strength-sport-exercise-why';
import { SS_BIO_ALIAS, SS_TARGET_MUSCLE_ALIAS } from '../strength-sport-lab-map';
import {
  getExerciseInstructions,
  isKnownInstructionId,
  listInstructionIds,
} from '../strength-sport-exercise-instructions.engine';

function expectedBioId(id: string): string | null {
  const alias = SS_BIO_ALIAS[id];
  if (alias && hasExerciseBioEntry(alias)) return alias;
  const mapped = getMappedBioId(id);
  if (mapped && hasExerciseBioEntry(mapped)) return mapped;
  if (hasExerciseBioEntry(id)) return id;
  return null;
}

function expectedBio(id: string): ExerciseBio | undefined {
  const bioId = expectedBioId(id);
  return bioId ? EXERCISE_BIOMECHANICS_DB.find((e) => e.id === bioId) : undefined;
}

function expectedTarget(id: string): TargetMuscleEntry | undefined {
  const aliasKey = SS_TARGET_MUSCLE_ALIAS[id];
  if (aliasKey && TARGET_MUSCLE_DB[aliasKey]) return TARGET_MUSCLE_DB[aliasKey];
  const key = EXERCISE_TO_MUSCLE_KEY[id];
  return key ? TARGET_MUSCLE_DB[key] : undefined;
}

function expectedBiomechPayload(bio: ExerciseBio) {
  return {
    category: bio.category,
    difficulty: bio.difficulty,
    cnsDemand: bio.cnsDemand,
    riskProfile: bio.riskProfile,
    jointStress: bio.jointStress,
    primaryMuscles: bio.primaryMuscles,
    secondaryMuscles: bio.secondaryMuscles,
    stabilizers: bio.stabilizers,
    romRequirements: bio.romRequirements,
    techniqueCues: bio.techniqueCues,
    substitutions: bio.substitutions,
  };
}

describe('глубина карточки техники ТА/стронга (2026-12, волна 16)', () => {
  it('каталог = 121 id (union SS_EX_META и exercise-why), не generic, базовые поля непустые', () => {
    const ids = listInstructionIds();
    const unionIds = Array.from(new Set([...Object.keys(SS_EX_META), ...exerciseWhyIds()])).sort();
    expect(ids.length).toBe(121);
    expect(ids).toEqual(unionIds);
    for (const id of ids) {
      const instr = getExerciseInstructions(id);
      expect(instr, id).not.toBeNull();
      const x = instr!;
      expect(isKnownInstructionId(id), id).toBe(true);
      expect(x.source, `${id}.source`).not.toBe('generic');
      expect(['ss-meta', 'methodology'], `${id}.source`).toContain(x.source);
      expect(x.steps.length, `${id}.steps`).toBeGreaterThanOrEqual(2);
      expect(x.cues.length, `${id}.cues`).toBeGreaterThanOrEqual(1);
      expect(x.mistakes.length, `${id}.mistakes`).toBeGreaterThanOrEqual(1);
      expect(x.equipment.length, `${id}.equipment`).toBeGreaterThanOrEqual(1);
      for (const field of [
        'name',
        'pattern',
        'group',
        'stretch',
        'peak',
        'mmc',
        'tempo',
        'order',
        'progression',
        'sourceNote',
      ] as const) {
        expect(typeof x[field], `${id}.${field} type`).toBe('string');
        expect(x[field].trim().length, `${id}.${field} empty`).toBeGreaterThan(0);
      }
      expect(x.evidence.level).toBe('expert');
      expect(JSON.stringify(x)).not.toMatch(/PMID/i);
    }
  });

  it('biomech/targetMuscle для всех 121 id точно совпадают со справочниками; нет записи → null', () => {
    const ids = listInstructionIds();
    const expectedBioIds = ids.filter((id) => expectedBioId(id) !== null);
    const expectedTargetIds = ids.filter((id) => expectedTarget(id) !== undefined);
    expect(expectedBioIds.length).toBeGreaterThan(0);
    expect(expectedTargetIds.length).toBeGreaterThan(0);

    const actualBioIds: string[] = [];
    const actualTargetIds: string[] = [];
    for (const id of ids) {
      const instr = getExerciseInstructions(id)!;
      const bio = expectedBio(id);
      if (bio) {
        actualBioIds.push(id);
        expect(instr.biomech, `${id}.biomech`).toEqual(expectedBiomechPayload(bio));
        expect(instr.biomech?.primaryMuscles?.length, `${id}.primaryMuscles`).toBeGreaterThan(0);
        expect(instr.biomech?.techniqueCues?.length, `${id}.techniqueCues`).toBeGreaterThan(0);
      } else {
        expect(instr.biomech, `${id}.biomech null`).toBeNull();
      }

      const target = expectedTarget(id);
      if (target) {
        actualTargetIds.push(id);
        expect(instr.targetMuscle, `${id}.targetMuscle`).toEqual({
          nameRu: target.nameRu,
          group: target.group,
          mmc: target.mmc,
          techniqueCues: target.techniqueCues,
          commonMistakes: target.commonMistakes,
        });
        expect(instr.targetMuscle?.nameRu?.trim().length, `${id}.nameRu`).toBeGreaterThan(0);
        expect(instr.targetMuscle?.mmc?.trim().length, `${id}.mmc`).toBeGreaterThan(0);
      } else {
        expect(instr.targetMuscle, `${id}.targetMuscle null`).toBeNull();
      }
    }
    expect(actualBioIds).toEqual(expectedBioIds);
    expect(actualTargetIds).toEqual(expectedTargetIds);

    // id без записей в справочниках — честные null (без generic-выдумок):
    // чистый рывок и его варианты (в справочнике нет записи рывка — не подменяем взятием)
    for (const id of ['snatch', 'hang_snatch', 'power_snatch', 'muscle_snatch']) {
      const instr = getExerciseInstructions(id)!;
      expect(instr.biomech, `${id}.biomech`).toBeNull();
      expect(instr.targetMuscle, `${id}.targetMuscle`).toBeNull();
    }
    // box_jump: плиометрической записи в EXERCISE_BIOMECHANICS_DB нет, но квадрицепс — есть
    const boxJump = getExerciseInstructions('box_jump')!;
    expect(boxJump.biomech).toBeNull();
    expect(boxJump.targetMuscle?.group).toBe('legs');
    // plate_pinch: биомеханика через SS-алиас (переноска), целевой мышцы хвата в TARGET_MUSCLE_DB нет
    const platePinch = getExerciseInstructions('plate_pinch')!;
    expect(platePinch.biomech).not.toBeNull();
    expect(platePinch.targetMuscle).toBeNull();
  });

  it('репрезентативные id: ключевые значения из БД (back_squat, deadlift, bench_bar, ohp, front_squat, good_morning, hip_thrust)', () => {
    const backSquat = getExerciseInstructions('back_squat')!;
    expect(backSquat.biomech?.category).toBe('powerlifting');
    expect(backSquat.biomech?.difficulty).toBe(3);
    expect(backSquat.biomech?.cnsDemand).toBe(4);
    expect(backSquat.biomech?.riskProfile).toBe('medium');
    expect(backSquat.biomech?.jointStress?.knee).toBe(7);
    expect(backSquat.biomech?.jointStress?.hip).toBe(6);
    expect(backSquat.biomech?.jointStress?.ankle).toBe(5);
    expect(backSquat.biomech?.primaryMuscles).toEqual(['Квадрицепсы', 'Ягодичные']);
    expect(backSquat.biomech?.stabilizers).toEqual(['Разгибатели спины', 'Кор']);
    expect(backSquat.biomech?.romRequirements).toEqual({ knee: 90, hip: 90, ankle: 30 });
    expect(backSquat.biomech?.substitutions).toContain('front_squat');
    // SS-алиас: в EXERCISE_TO_MUSCLE_KEY нет back_squat, но квадрицепс из TARGET_MUSCLE_DB есть
    expect(backSquat.targetMuscle?.group).toBe('legs');
    expect(backSquat.targetMuscle?.nameRu).toContain('Латеральная широкая мышца бедра');
    expect(backSquat.targetMuscle?.mmc?.trim().length).toBeGreaterThan(0);

    const deadlift = getExerciseInstructions('deadlift')!;
    expect(deadlift.biomech?.difficulty).toBe(4);
    expect(deadlift.biomech?.cnsDemand).toBe(5);
    expect(deadlift.biomech?.riskProfile).toBe('high');
    expect(deadlift.biomech?.jointStress?.hip).toBe(8);
    expect(deadlift.biomech?.jointStress?.spine).toBe(8);
    expect(deadlift.biomech?.techniqueCues).toContain('Штанга касается голеней');
    expect(deadlift.targetMuscle?.group).toBe('back');
    expect(deadlift.targetMuscle?.nameRu).toContain('Разгибатели спины');
    expect(deadlift.targetMuscle?.techniqueCues?.[0]).toContain('НЕЙТРАЛЬНЫЙ позвоночник');
    expect(deadlift.targetMuscle?.commonMistakes?.[0]).toContain('Переразгибание');

    const bench = getExerciseInstructions('bench_bar')!;
    expect(bench.biomech?.category).toBe('powerlifting');
    expect(bench.biomech?.jointStress?.shoulder).toBe(7);
    expect(bench.biomech?.jointStress?.elbow).toBe(5);
    expect(bench.biomech?.substitutions).toContain('dumbbell_bench');
    expect(bench.targetMuscle?.nameRu).toContain('Средняя часть большой грудной');
    expect(bench.targetMuscle?.group).toBe('chest');

    const ohp = getExerciseInstructions('ohp')!;
    expect(ohp.biomech?.category).toBe('strongman');
    expect(ohp.biomech?.jointStress?.shoulder).toBe(9);
    expect(ohp.biomech?.primaryMuscles).toEqual(['Дельты', 'Трицепс']);
    expect(ohp.targetMuscle?.nameRu).toContain('Передняя дельта');
    expect(ohp.targetMuscle?.group).toBe('shoulders');

    const frontSquat = getExerciseInstructions('front_squat')!;
    expect(frontSquat.biomech?.category).toBe('weightlifting');
    expect(frontSquat.biomech?.difficulty).toBe(4);
    expect(frontSquat.biomech?.techniqueCues).toContain('Локти вверх');
    expect(frontSquat.targetMuscle?.nameRu).toContain('Латеральная широкая мышца бедра');
    expect(frontSquat.targetMuscle?.group).toBe('legs');

    // BB-маппинг: EXERCISE_ID_MAP.bio (romanian_deadlift) приоритетнее прямой записи good_morning
    const goodMorning = getExerciseInstructions('good_morning')!;
    expect(goodMorning.biomech?.difficulty).toBe(2);
    expect(goodMorning.biomech?.jointStress?.hip).toBe(7);
    expect(goodMorning.biomech?.primaryMuscles).toEqual(['Бицепс бедра', 'Ягодичные']);
    expect(goodMorning.biomech?.substitutions).toContain('kettlebell_swing');
    expect(goodMorning.targetMuscle?.nameRu).toContain('Разгибатели спины');

    const hipThrust = getExerciseInstructions('hip_thrust')!;
    expect(hipThrust.biomech?.riskProfile).toBe('low');
    expect(hipThrust.biomech?.jointStress?.hip).toBe(5);
    expect(hipThrust.biomech?.techniqueCues).toContain('Пауза вверху 1-2с');
    expect(hipThrust.targetMuscle?.nameRu).toContain('Ягодичные мышцы');
    expect(hipThrust.targetMuscle?.group).toBe('legs');
  });

  it('opts restSeconds/tempo применяются к копии (planTempo отдельно от профильного tempo); без opts — прежнее поведение; невалидные значения игнорируются', () => {
    const base = getExerciseInstructions('back_squat')!;
    expect(base.restSeconds).toBeNull();
    expect(base.planTempo ?? null).toBeNull();
    const baseTempo = base.tempo;
    expect(baseTempo.length).toBeGreaterThan(0);

    const withOpts = getExerciseInstructions('back_squat', { restSeconds: 120, tempo: '3-1-1-0' })!;
    expect(withOpts.restSeconds).toBe(120);
    // профильный guidance не перезаписывается темпом плана
    expect(withOpts.tempo).toBe(baseTempo);
    expect(withOpts.planTempo).toBe('3-1-1-0');
    expect(withOpts.name).toBe(base.name);
    expect(withOpts.steps).toEqual(base.steps);

    // кэш не загрязнён opts
    const after = getExerciseInstructions('back_squat')!;
    expect(after.restSeconds).toBeNull();
    expect(after.tempo).toBe(baseTempo);
    expect(after.planTempo ?? null).toBeNull();

    // невалидный restSeconds / пустой tempo игнорируются
    for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const r = getExerciseInstructions('back_squat', { restSeconds: bad })!;
      expect(r.restSeconds, String(bad)).toBeNull();
      expect(r.tempo, String(bad)).toBe(baseTempo);
      expect(r.planTempo ?? null, String(bad)).toBeNull();
    }
    expect(getExerciseInstructions('back_squat', { tempo: '   ' })!.tempo).toBe(baseTempo);
    expect(getExerciseInstructions('back_squat', { tempo: '   ' })!.planTempo ?? null).toBeNull();
    expect(getExerciseInstructions('back_squat', {})!.tempo).toBe(baseTempo);
    expect(getExerciseInstructions('back_squat', {})!.planTempo ?? null).toBeNull();
    expect(getExerciseInstructions('back_squat', {})!.restSeconds).toBeNull();

    // opts не мутируются и не теряют пробелы на входе (tempo тримится в planTempo)
    const deadliftTempo = getExerciseInstructions('deadlift')!.tempo;
    const opts = Object.freeze({ restSeconds: 90, tempo: ' 2-0-1-0 ' });
    const fromName = getExerciseInstructions('Становая', opts)!;
    expect(fromName.exerciseId).toBe('deadlift');
    expect(fromName.restSeconds).toBe(90);
    expect(fromName.tempo).toBe(deadliftTempo);
    expect(fromName.planTempo).toBe('2-0-1-0');
    expect(opts.restSeconds).toBe(90);
    expect(opts.tempo).toBe(' 2-0-1-0 ');

    // generic с явными opts остаётся generic, но использует переданный rest/planTempo
    const generic = getExerciseInstructions('unknown_custom_lift_depth_xyz', { restSeconds: 75, tempo: '2-0-1-0' })!;
    expect(generic.source).toBe('generic');
    expect(generic.biomech).toBeNull();
    expect(generic.targetMuscle).toBeNull();
    expect(generic.restSeconds).toBe(75);
    expect(generic.tempo).toBe('');
    expect(generic.planTempo).toBe('2-0-1-0');

    // null/пустой вход по-прежнему null
    expect(getExerciseInstructions(null, { restSeconds: 60 })).toBeNull();
    expect(getExerciseInstructions(undefined, { tempo: '2-0-1-0' })).toBeNull();
    expect(getExerciseInstructions('   ', { restSeconds: 60 })).toBeNull();
  });

  it('вызывающий код не мутирует кэш, возвращённые копии и справочники БД', () => {
    const bioBefore = JSON.stringify(EXERCISE_BIOMECHANICS_DB);
    const targetBefore = JSON.stringify(TARGET_MUSCLE_DB);

    const first = getExerciseInstructions('deadlift')!;
    expect(first.biomech).not.toBeNull();
    expect(first.targetMuscle).not.toBeNull();
    first.biomech!.primaryMuscles!.push('mutated');
    first.biomech!.jointStress!.hip = 999;
    first.biomech!.romRequirements!.hip = 1;
    first.biomech!.techniqueCues!.push('mutated');
    first.biomech!.substitutions!.push('mutated');
    first.targetMuscle!.techniqueCues!.push('mutated');
    first.targetMuscle!.commonMistakes!.push('mutated');
    first.biomech = null;
    first.targetMuscle = null;

    const second = getExerciseInstructions('deadlift')!;
    expect(second.biomech?.primaryMuscles).not.toContain('mutated');
    expect(second.biomech?.jointStress?.hip).toBe(8);
    expect(second.biomech?.romRequirements?.hip).toBe(90);
    expect(second.biomech?.techniqueCues).not.toContain('mutated');
    expect(second.biomech?.substitutions).not.toContain('mutated');
    expect(second.targetMuscle?.techniqueCues).not.toContain('mutated');
    expect(second.targetMuscle?.commonMistakes).not.toContain('mutated');
    expect(second.biomech).toEqual(expectedBiomechPayload(expectedBio('deadlift')!));

    // opts-копия тоже не шарит вложенные объекты с кэшем
    const withOpts = getExerciseInstructions('deadlift', { restSeconds: 120 })!;
    withOpts.biomech!.primaryMuscles!.push('mutated_opts');
    const plainAfterOpts = getExerciseInstructions('deadlift')!;
    expect(plainAfterOpts.biomech?.primaryMuscles).not.toContain('mutated_opts');
    expect(plainAfterOpts.restSeconds).toBeNull();

    expect(JSON.stringify(EXERCISE_BIOMECHANICS_DB)).toBe(bioBefore);
    expect(JSON.stringify(TARGET_MUSCLE_DB)).toBe(targetBefore);
  });
});
