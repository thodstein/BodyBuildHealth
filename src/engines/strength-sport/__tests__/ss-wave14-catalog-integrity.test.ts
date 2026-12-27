/**
 * ss-wave14-catalog-integrity.test.ts — волна 14 (WS-D): целостность каталога
 * упражнений ТА/стронга.
 *
 * Локи:
 *  - union SS_EX_META ∪ exerciseWhyIds ∪ OLY_IDS ∪ STRONG_IDS ∪ POOL_BY_TAG = 121
 *    и каждый id резолвится getExerciseByIdFull (Exercise Lab / SS-каталог);
 *  - TA_CATALOG_SUPPLEMENT и SS_CATALOG_SUPPLEMENT подключены в EXERCISE_CATALOG_FULL
 *    (основной EXERCISE_CATALOG для BB-Auto не загрязняется), без дублей id/имён;
 *    movementPattern/substitutionGroup/targetMuscle/technique заданы;
 *  - 12 why-only получили SS_EX_META; getExerciseMeta отдаёт корректные name/pattern/equipment;
 *  - bodyweight-id SS распознаются isBodyweightExerciseSS, силовые — нет;
 *  - getExerciseInstructions для всех 121 — не generic, все поля непустые.
 */
import { describe, expect, it } from 'vitest';
import {
  OLY_IDS,
  POOL_BY_TAG,
  SS_EX_META,
  SS_TECHNIQUE,
  STRONG_IDS,
  getExerciseMeta,
} from '../strength-sport-pool.engine';
import { exerciseWhyIds } from '../strength-sport-exercise-why';
import { EXERCISE_CATALOG, EXERCISE_CATALOG_FULL, getExerciseByIdFull } from '../../../core/exercise-catalog';
import { SS_CATALOG_SUPPLEMENT, TA_CATALOG_SUPPLEMENT } from '../../../core/exercise-catalog-ta-supplement';
import { getExerciseInstructions } from '../strength-sport-exercise-instructions.engine';
import { isBodyweightExerciseSS } from '../strength-sport-load-model';

const UNION_IDS = Array.from(
  new Set([
    ...Object.keys(SS_EX_META),
    ...exerciseWhyIds(),
    ...OLY_IDS,
    ...STRONG_IDS,
    ...Object.values(POOL_BY_TAG).flat(),
  ]),
).sort();

const WHY_ONLY_12 = [
  'good_morning',
  'ohp_seated',
  'db_shrug',
  'hammer_curl',
  'tricep_pushdown',
  'rope_climb',
  'ab_rollout',
  'plank',
  'plank_walkout',
  'hanging_leg_raise',
  'kettlebell_swing',
  'box_jump',
];

const BODYWEIGHT_IDS = [
  'plank',
  'plank_walkout',
  'ab_rollout',
  'hanging_leg_raise',
  'box_jump',
  'rope_climb',
  'pullup',
];
const EXTERNAL_IDS = ['snatch', 'back_squat', 'deadlift', 'kettlebell_swing', 'db_press', 'bulgarian_split'];

function equipmentValues(eq: unknown): string[] {
  if (Array.isArray(eq)) return eq.map((v) => String(v || '').trim()).filter(Boolean);
  const s = String(eq ?? '').trim();
  return s ? [s] : [];
}

describe('волна 14: целостность каталога SS (121 id)', () => {
  it('union = 159 id (121 + 38 TA-дополнений); каждый резолвится getExerciseByIdFull и имеет полные метаданные', () => {
    expect(UNION_IDS.length).toBe(159);
    for (const id of UNION_IDS) {
      const ex = getExerciseByIdFull(id) as any;
      expect(ex, id).toBeTruthy();
      // ровно одна запись на id — дедуп по имени после FULL-сборки не должен плодить копии
      expect(EXERCISE_CATALOG_FULL.filter((e) => e.id === id).length, `${id} duplicates`).toBe(1);
      for (const field of [
        'name',
        'group',
        'movementPattern',
        'technique',
        'substitutionGroup',
        'targetMuscle',
        'difficulty',
        'jointStress',
      ] as const) {
        expect(String(ex[field] || '').trim().length, `${id}.${field}`).toBeGreaterThan(0);
      }
      expect(equipmentValues(ex.equipment).length, `${id}.equipment`).toBeGreaterThan(0);
      expect(Number(ex.fatigueCost), `${id}.fatigueCost`).toBeGreaterThan(0);
      // Exercise Lab использует EXERCISE_CATALOG_FULL напрямую
      expect(
        EXERCISE_CATALOG_FULL.some((e) => e.id === id),
        `${id} in EXERCISE_CATALOG_FULL`,
      ).toBe(true);
    }
  });

  it('TA_CATALOG_SUPPLEMENT и SS_CATALOG_SUPPLEMENT подключены в EXERCISE_CATALOG_FULL; полнота и уникальность', () => {
    const allSupp = [...TA_CATALOG_SUPPLEMENT, ...SS_CATALOG_SUPPLEMENT];
    const catalogIds = new Set(EXERCISE_CATALOG_FULL.map((e) => e.id));
    for (const ex of allSupp) {
      expect(String(ex.id || '').trim().length, `${ex.id}.id`).toBeGreaterThan(0);
      expect(String(ex.name || '').trim().length, `${ex.id}.name`).toBeGreaterThan(0);
      expect(String(ex.group || '').trim().length, `${ex.id}.group`).toBeGreaterThan(0);
      expect(String(ex.type || '').trim().length, `${ex.id}.type`).toBeGreaterThan(0);
      expect(equipmentValues(ex.equipment).length, `${ex.id}.equipment`).toBeGreaterThan(0);
      expect(String(ex.technique || '').trim().length, `${ex.id}.technique`).toBeGreaterThan(0);
      expect(catalogIds.has(ex.id), `${ex.id} in EXERCISE_CATALOG_FULL`).toBe(true);
    }
    // SS-дополнения не попадают в основной BB-каталог (иначе BB-генератор выбирает
    // ТА/стронг-аксессуары без lab-записи — регрессия bb-instructions-source)
    for (const ex of SS_CATALOG_SUPPLEMENT) {
      expect(
        EXERCISE_CATALOG.some((e) => e.id === ex.id),
        `${ex.id} не в BB-каталоге`,
      ).toBe(false);
    }

    // уникальность id/имён внутри дополнений (каждого и объединённого списка)
    for (const list of [TA_CATALOG_SUPPLEMENT, SS_CATALOG_SUPPLEMENT, allSupp]) {
      const ids = list.map((e) => e.id);
      expect(new Set(ids).size, 'supplement ids unique').toBe(ids.length);
      const names = list.map((e) => e.name.trim().toLowerCase());
      expect(new Set(names).size, 'supplement names unique').toBe(names.length);
    }

    // после FULL-сборки каждый supplement-id указывает ровно на одну запись с той же
    // техникой и тем же именем (значит, id не дублирует чужую запись основного каталога)
    for (const ex of allSupp) {
      const hits = EXERCISE_CATALOG_FULL.filter((e) => e.id === ex.id);
      expect(hits.length, `${ex.id} catalog hits`).toBe(1);
      const merged = getExerciseByIdFull(ex.id);
      expect(merged, ex.id).toBeTruthy();
      expect(String(merged!.technique || '').trim().length, `${ex.id}.merged technique`).toBeGreaterThan(0);
      expect(merged!.name, `${ex.id}.merged name`).toBe(ex.name);
      expect(merged!.technique, `${ex.id}.merged technique match`).toBe(ex.technique);
    }

    const ids = EXERCISE_CATALOG_FULL.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = EXERCISE_CATALOG_FULL.map((e) => e.name.trim().toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    // back_squat не совпадает по имени с squat (иначе дедуп по имени выбросил бы id)
    expect(getExerciseByIdFull('back_squat')!.name).not.toBe(getExerciseByIdFull('squat')!.name);
    expect(String(getExerciseByIdFull('back_squat')!.name)).toContain('бэк-присед');
  });

  it('12 why-only добавлены в SS_EX_META с name/group/pattern; getExerciseMeta не отдаёт unknown', () => {
    for (const id of WHY_ONLY_12) {
      const meta = SS_EX_META[id];
      expect(meta, id).toBeTruthy();
      expect(String(meta.name || '').trim().length, `${id}.name`).toBeGreaterThan(0);
      expect(String(meta.group || '').trim().length, `${id}.group`).toBeGreaterThan(0);
      expect(String(meta.pattern || '').trim().length, `${id}.pattern`).toBeGreaterThan(0);
      expect(meta.pattern, `${id}.pattern`).not.toBe('unknown');
    }
    for (const id of UNION_IDS) {
      const m = getExerciseMeta(id);
      expect(m, id).not.toBeNull();
      expect(String(m!.name || '').trim().length, `${id}.meta.name`).toBeGreaterThan(0);
      expect(String(m!.group || '').trim().length, `${id}.meta.group`).toBeGreaterThan(0);
      expect(String(m!.pattern || '').trim().length, `${id}.meta.pattern`).toBeGreaterThan(0);
      expect(m!.pattern, `${id}.meta.pattern unknown`).not.toBe('unknown');
      expect(equipmentValues(m!.equipment).length, `${id}.meta.equipment`).toBeGreaterThan(0);
    }
    expect(getExerciseMeta('plank')).toMatchObject({ group: 'core', pattern: 'core', equipment: 'bodyweight' });
    expect(getExerciseMeta('good_morning')).toMatchObject({ group: 'legs', pattern: 'hinge', equipment: 'barbell' });
    expect(getExerciseMeta('kettlebell_swing')).toMatchObject({
      group: 'legs',
      pattern: 'hinge',
      equipment: 'kettlebell',
    });
    expect(getExerciseMeta('rope_climb')).toMatchObject({ group: 'back', pattern: 'vertical_pull' });
  });

  it('isBodyweightExerciseSS: bodyweight-id SS → true, силовые/внешний вес → false', () => {
    for (const id of BODYWEIGHT_IDS) {
      expect(isBodyweightExerciseSS(id), id).toBe(true);
      const eq = equipmentValues(getExerciseByIdFull(id)!.equipment);
      expect(eq, id).toContain('bodyweight');
      expect(getExerciseByIdFull(id)!.loadModel, `${id}.loadModel`).toBe('bodyweight');
    }
    for (const id of EXTERNAL_IDS) {
      expect(isBodyweightExerciseSS(id), id).toBe(false);
    }
  });

  it('getExerciseInstructions 159/159: не generic, steps≥2, cues/mistakes≥1, профиль и SS_TECHNIQUE непустые', () => {
    for (const id of UNION_IDS) {
      const instr = getExerciseInstructions(id);
      expect(instr, id).not.toBeNull();
      const x = instr!;
      expect(x.source, `${id}.source`).not.toBe('generic');
      expect(['ss-meta', 'methodology'], `${id}.source`).toContain(x.source);
      expect(x.steps.length, `${id}.steps>=2`).toBeGreaterThanOrEqual(2);
      expect(
        x.steps.every((s) => s.trim().length > 0),
        `${id}.steps nonempty`,
      ).toBe(true);
      expect(x.cues.length, `${id}.cues>=1`).toBeGreaterThanOrEqual(1);
      expect(x.mistakes.length, `${id}.mistakes>=1`).toBeGreaterThanOrEqual(1);
      expect(x.equipment.length, `${id}.equipment>=1`).toBeGreaterThanOrEqual(1);
      for (const field of ['stretch', 'peak', 'mmc', 'tempo', 'order', 'progression'] as const) {
        expect(String(x[field] || '').trim().length, `${id}.${field}`).toBeGreaterThan(0);
      }
      expect(String(SS_TECHNIQUE[id] || '').trim().length, `${id}.SS_TECHNIQUE`).toBeGreaterThan(0);
    }
  });
});
