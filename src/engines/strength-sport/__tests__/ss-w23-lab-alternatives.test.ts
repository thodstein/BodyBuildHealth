/**
 * ss-w23-lab-alternatives.test.ts — W2D (P1): Exercise Lab покрытие SS-id через
 * SS-локальные алиасы (strength-sport-lab-map.ts) на существующие записи
 * EXERCISE_BIOMECHANICS_DB/TARGET_MUSCLE_DB, альтернативы с причинами/приоритетом
 * (suggestExerciseAlternatives), bodyweight dead_hang и basePm plate_pinch.
 *
 * Новых медицинских чисел/PMID здесь нет: все значения — из существующих справочников.
 */
import { describe, it, expect } from 'vitest';
import {
  EXERCISE_BIOMECHANICS_DB,
  hasExerciseBioEntry,
  type ExerciseBio,
} from '../../../data/exercise-biomechanics-db';
import { getMappedBioId } from '../../../data/exercise-id-mapping';
import { EXERCISE_TO_MUSCLE_KEY, TARGET_MUSCLE_DB, type TargetMuscleEntry } from '../../../data/target-muscle-db';
import { SS_EX_META, basePmFallbackKey, basePmFor } from '../strength-sport-pool.engine';
import { SS_BIO_ALIAS, SS_TARGET_MUSCLE_ALIAS } from '../strength-sport-lab-map';
import { isBodyweightExerciseSS } from '../strength-sport-load-model';
import { suggestExerciseAlternatives } from '../strength-sport-exercise-replace.engine';
import {
  formatExerciseInstruction,
  getExerciseInstructions,
  listInstructionIds,
} from '../strength-sport-exercise-instructions.engine';

function bioPayload(bio: ExerciseBio) {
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

function targetPayload(t: TargetMuscleEntry) {
  return {
    nameRu: t.nameRu,
    group: t.group,
    mmc: t.mmc,
    techniqueCues: t.techniqueCues,
    commonMistakes: t.commonMistakes,
  };
}

/** Ожидаемая запись биомеханики: SS-алиас → BB-маппинг → прямой id (как в движке). */
function expectedBio(id: string): ExerciseBio | undefined {
  const alias = SS_BIO_ALIAS[id];
  if (alias && hasExerciseBioEntry(alias)) return EXERCISE_BIOMECHANICS_DB.find((e) => e.id === alias);
  const mapped = getMappedBioId(id);
  if (mapped && hasExerciseBioEntry(mapped)) return EXERCISE_BIOMECHANICS_DB.find((e) => e.id === mapped);
  if (hasExerciseBioEntry(id)) return EXERCISE_BIOMECHANICS_DB.find((e) => e.id === id);
  return undefined;
}

function expectedTarget(id: string): TargetMuscleEntry | undefined {
  const aliasKey = SS_TARGET_MUSCLE_ALIAS[id];
  if (aliasKey && TARGET_MUSCLE_DB[aliasKey]) return TARGET_MUSCLE_DB[aliasKey];
  const key = EXERCISE_TO_MUSCLE_KEY[id];
  return key ? TARGET_MUSCLE_DB[key] : undefined;
}

describe('W2D: Exercise Lab покрытие SS-id (алиасы на существующие справочники)', () => {
  it('алиасы валидны: значения реально есть в БД, ключи — известные SS-id, без лишних дублей', () => {
    const ids = listInstructionIds();
    const idSet = new Set(ids);
    const bioIds = new Set(EXERCISE_BIOMECHANICS_DB.map((e) => e.id));

    expect(Object.keys(SS_BIO_ALIAS).length).toBeGreaterThan(20);
    for (const [ssId, bioId] of Object.entries(SS_BIO_ALIAS)) {
      expect(idSet.has(ssId), `bio alias key ${ssId}`).toBe(true);
      expect(bioIds.has(bioId), `bio alias value ${ssId}→${bioId}`).toBe(true);
      // алиас не нужен для id, которые и так покрыты прямым маппингом/записью
      const directly = (getMappedBioId(ssId) && bioIds.has(getMappedBioId(ssId)!)) || bioIds.has(ssId);
      expect(directly, `redundant bio alias ${ssId}`).toBe(false);
    }

    expect(Object.keys(SS_TARGET_MUSCLE_ALIAS).length).toBeGreaterThan(20);
    for (const [ssId, targetKey] of Object.entries(SS_TARGET_MUSCLE_ALIAS)) {
      expect(idSet.has(ssId), `target alias key ${ssId}`).toBe(true);
      expect(TARGET_MUSCLE_DB[targetKey], `target alias value ${ssId}→${targetKey}`).toBeTruthy();
      // алиас не нужен для id, которые и так покрыты EXERCISE_TO_MUSCLE_KEY
      expect(EXERCISE_TO_MUSCLE_KEY[ssId], `redundant target alias ${ssId}`).toBeUndefined();
    }
  });

  it('покрытие выросло: biomech/targetMuscle 112/159 (было 31/22) и каждый не-null — из записи БД', () => {
    const ids = listInstructionIds();
    expect(ids.length).toBe(159);

    const bioCovered: string[] = [];
    const targetCovered: string[] = [];
    for (const id of ids) {
      const instr = getExerciseInstructions(id);
      expect(instr, id).not.toBeNull();
      const bio = expectedBio(id);
      if (bio) {
        bioCovered.push(id);
        expect(instr!.biomech, `${id}.biomech`).toEqual(bioPayload(bio));
      } else {
        expect(instr!.biomech, `${id}.biomech null`).toBeNull();
      }

      const target = expectedTarget(id);
      if (target) {
        targetCovered.push(id);
        expect(instr!.targetMuscle, `${id}.targetMuscle`).toEqual(targetPayload(target));
      } else {
        expect(instr!.targetMuscle, `${id}.targetMuscle null`).toBeNull();
      }
    }

    expect(bioCovered.length).toBe(112);
    expect(targetCovered.length).toBe(112);
    expect(bioCovered.length).toBeGreaterThan(31);
    expect(targetCovered.length).toBeGreaterThan(22);

    // честные null: рывок и его варианты (в справочнике нет записи рывка) — оба слоя;
    // box_jump — нет плиометрической bio-записи; plate_pinch — нет региона хвата в TARGET_MUSCLE_DB
    const snatchFamily = [
      'snatch',
      'hang_snatch',
      'power_snatch',
      'muscle_snatch',
      'deficit_snatch',
      'block_snatch',
      'pause_snatch',
      'high_hang_snatch',
    ];
    // 38 TA-дополнений (аудит 2026-12-27): в справочниках bio/target для них записей нет — честные null.
    const taSupplementNew = [
      'segment_snatch',
      'slow_pull_snatch',
      'snatch_liftoff',
      'tall_snatch',
      'drop_snatch',
      'nofeet_snatch',
      'dip_snatch',
      'snatch_deadlift',
      'hip_snatch',
      'clean_segment',
      'high_hang_clean',
      'hang_clean_knee',
      'tall_clean',
      'front_rack_hold',
      'clean_shrug',
      'push_jerk_pause',
      'double_pause_jerk',
      'jerk_balance',
      'tall_jerk',
      'jerk_support',
      'jerk_split_measure',
      'oh_lunge',
      'split_pause',
      'heaving_balance',
      'snatch_push_press',
      'sots_press',
      'overhead_hold',
      'pin_press_high',
      'z_press',
      'single_arm_press',
      'klokov_press',
      'tspine_ext',
      'dead_bug_oh',
      'pallof_hold',
      'pause_below_knee_pull',
      'snatch_pause_knee',
      'clean_volume_pull',
      'catch_series_ta',
    ];
    expect(ids.filter((id) => getExerciseInstructions(id)!.biomech === null).sort()).toEqual(
      [...snatchFamily, 'box_jump', ...taSupplementNew].sort(),
    );
    expect(ids.filter((id) => getExerciseInstructions(id)!.targetMuscle === null).sort()).toEqual(
      [...snatchFamily, 'plate_pinch', ...taSupplementNew].sort(),
    );
  });

  it('репрезентативные алиасы: взятие/толчок, йок, вис, присед, тяга, без выдуманных полей', () => {
    const cj = getExerciseInstructions('clean_and_jerk')!;
    expect(cj.biomech).toEqual(bioPayload(EXERCISE_BIOMECHANICS_DB.find((e) => e.id === 'power_clean')!));
    expect(cj.targetMuscle).toEqual(targetPayload(TARGET_MUSCLE_DB.hamstrings));

    const yoke = getExerciseInstructions('yoke_walk')!;
    expect(yoke.biomech).toEqual(bioPayload(EXERCISE_BIOMECHANICS_DB.find((e) => e.id === 'farmer_walk')!));
    expect(yoke.targetMuscle).toEqual(targetPayload(TARGET_MUSCLE_DB.trap_upper));

    const hang = getExerciseInstructions('dead_hang')!;
    expect(hang.biomech).toEqual(bioPayload(EXERCISE_BIOMECHANICS_DB.find((e) => e.id === 'pull_up')!));
    expect(hang.targetMuscle).toEqual(targetPayload(TARGET_MUSCLE_DB.lat_upper));

    const bench = getExerciseInstructions('pin_press')!;
    expect(bench.biomech).toEqual(bioPayload(EXERCISE_BIOMECHANICS_DB.find((e) => e.id === 'bench_press')!));
    expect(bench.targetMuscle).toEqual(targetPayload(TARGET_MUSCLE_DB.pec_mid));

    const squat = getExerciseInstructions('back_squat')!;
    expect(squat.targetMuscle).toEqual(targetPayload(TARGET_MUSCLE_DB.quad_lateralis));

    // рывок — честный null (не подменяем взятием power_clean)
    const snatch = getExerciseInstructions('snatch')!;
    expect(snatch.biomech).toBeNull();
    expect(snatch.targetMuscle).toBeNull();
  });

  it('C-5: alternativeDetails с id/name/reason/priority для back_squat, snatch, deadlift; alternatives — те же имена', () => {
    for (const id of ['back_squat', 'snatch', 'deadlift']) {
      const instr = getExerciseInstructions(id)!;
      const details = instr.alternativeDetails || [];
      expect(details.length, `${id}: details`).toBeGreaterThan(0);
      expect(details.length, `${id}: max 5`).toBeLessThanOrEqual(5);
      expect(instr.alternatives, `${id}: names mirror details`).toEqual(details.map((d) => d.name));
      expect(instr.alternatives.length, `${id}: names`).toBeGreaterThan(0);

      const seen = new Set<string>();
      details.forEach((d, i) => {
        expect(typeof d.id, `${id}[${i}].id`).toBe('string');
        expect(d.id.length, `${id}[${i}].id empty`).toBeGreaterThan(0);
        expect(d.id, `${id}: excludes self`).not.toBe(id);
        expect(seen.has(d.id), `${id}: duplicate ${d.id}`).toBe(false);
        seen.add(d.id);
        expect(Object.prototype.hasOwnProperty.call(SS_EX_META, d.id), `${id}: unknown ${d.id}`).toBe(true);
        expect(typeof d.name, `${id}[${i}].name`).toBe('string');
        expect(d.name.length, `${id}[${i}].name empty`).toBeGreaterThan(0);
        expect(typeof d.reason, `${id}[${i}].reason`).toBe('string');
        expect(d.reason!.trim().length, `${id}[${i}].reason`).toBeGreaterThan(0);
        expect(d.priority, `${id}[${i}].priority`).toBe(i + 1);
      });
      expect(instr.alternatives, `${id}: no self name`).not.toContain(instr.name);
    }

    // причина/приоритет — из того же движка, что у замены упражнения (без расхождений)
    const squat = getExerciseInstructions('back_squat')!;
    expect(squat.alternativeDetails).toEqual(
      suggestExerciseAlternatives(
        { id: 'back_squat', name: squat.name, group: squat.group, pattern: squat.pattern },
        { max: 5 },
      ),
    );
    const hasReason = squat.alternativeDetails!.some((d) => /семейств|паттерн|групп/i.test(d.reason || ''));
    expect(hasReason).toBe(true);
  });

  it('C-5 backward-compat: у всех 159 id alternatives непусты и совпадают с alternativeDetails; generic — пусто', () => {
    for (const id of listInstructionIds()) {
      const instr = getExerciseInstructions(id)!;
      expect(instr.alternatives.length, `${id}: alternatives`).toBeGreaterThanOrEqual(1);
      expect(instr.alternativeDetails?.length, `${id}: details`).toBeGreaterThanOrEqual(1);
      expect(instr.alternatives, `${id}: names`).toEqual(instr.alternativeDetails!.map((d) => d.name));
      expect(instr.alternatives, `${id}: self name`).not.toContain(instr.name);
    }

    const generic = getExerciseInstructions('unknown_wave23_lab_xyz')!;
    expect(generic.source).toBe('generic');
    expect(generic.alternatives).toEqual([]);
    expect(generic.alternativeDetails ?? []).toEqual([]);
    const text = formatExerciseInstruction(generic);
    expect(text).toContain('Альтернативы: нет данных');
    // печать/копирование известного id не сломано и не содержит PMID
    const knownText = formatExerciseInstruction(getExerciseInstructions('snatch')!);
    expect(knownText).toContain('Альтернативы:');
    expect(knownText).not.toMatch(/PMID/i);
  });

  it('immutability/детерминизм: alternativeDetails — копии, кэш и SS_EX_META не мутируются', () => {
    const metaBefore = JSON.stringify(SS_EX_META);
    const aliasBefore = JSON.stringify(SS_BIO_ALIAS);
    const targetAliasBefore = JSON.stringify(SS_TARGET_MUSCLE_ALIAS);

    const a = getExerciseInstructions('back_squat')!;
    const snapshot = JSON.stringify(a.alternativeDetails);
    expect(snapshot).toBe(JSON.stringify(getExerciseInstructions('back_squat')!.alternativeDetails));

    a.alternativeDetails![0].name = 'mutated';
    a.alternativeDetails!.push({ id: 'x', name: 'y' });
    a.alternatives.push('mutated');

    const b = getExerciseInstructions('back_squat')!;
    expect(b.alternativeDetails![0].name).not.toBe('mutated');
    expect(b.alternativeDetails!.some((d) => d.id === 'x')).toBe(false);
    expect(b.alternatives).not.toContain('mutated');
    expect(JSON.stringify(b.alternativeDetails)).toBe(snapshot);

    // копия с opts тоже не шарит массив с кэшем
    const withOpts = getExerciseInstructions('back_squat', { restSeconds: 120 })!;
    withOpts.alternativeDetails![0].reason = 'mutated_opts';
    expect(getExerciseInstructions('back_squat')!.alternativeDetails![0].reason).not.toBe('mutated_opts');
    expect(getExerciseInstructions('back_squat')!.restSeconds).toBeNull();

    expect(JSON.stringify(SS_EX_META)).toBe(metaBefore);
    expect(JSON.stringify(SS_BIO_ALIAS)).toBe(aliasBefore);
    expect(JSON.stringify(SS_TARGET_MUSCLE_ALIAS)).toBe(targetAliasBefore);
  });
});

describe('W2D: хвосты W1C — bodyweight dead_hang и basePm plate_pinch', () => {
  it('dead_hang — bodyweight-упражнение (алиас), прежние алиасы сохранены', () => {
    expect(isBodyweightExerciseSS('dead_hang')).toBe(true);
    expect(isBodyweightExerciseSS('dead_hang')).toBe(true);
    for (const id of ['dip', 'ab_rollout', 'hanging_leg_raise']) {
      expect(isBodyweightExerciseSS(id), id).toBe(true);
    }
    // plate_pinch — не bodyweight (вес инъекции 5 кг)
    expect(isBodyweightExerciseSS('plate_pinch')).toBe(false);
  });

  it('plate_pinch: basePm = 5 кг и не фолбэк от приседа (fallbackKey null); общий фолбэк не тронут', () => {
    expect(basePmFor('plate_pinch', {})).toBe(5);
    expect(basePmFallbackKey('plate_pinch', {})).toBeNull();
    // даже при введённом приседе 200 кг вес щипка — 5 кг, не 80% приседа и не фолбэк
    expect(basePmFor('plate_pinch', { backSquat: 200 })).toBe(5);
    expect(basePmFallbackKey('plate_pinch', { backSquat: 200 })).toBeNull();

    // общий фолбэк для остальных не изменён
    expect(basePmFor('back_squat', {})).toBe(100);
    expect(basePmFallbackKey('back_squat', {})).toBe('backSquat');
    expect(basePmFor('unknown_wave23_lift', {})).toBe(80);
    expect(basePmFallbackKey('unknown_wave23_lift', {})).toBe('backSquat');
  });
});
