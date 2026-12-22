/**
 * ss-w23-injection-integrity.test.ts — W1C (C-1/C-2): целостность инъекций финализатора.
 *
 * Локи:
 *  - каждое id, инъектируемое finalizeStrengthSportPlan (plate_pinch, dead_hang, plank,
 *    hammer_curl, sandbag_carry, кондиция sled/tire), есть в SS_EX_META, exercise-why
 *    и KNOWN_IDS инструкций; инструкция не generic (source 'ss-meta');
 *  - plate_pinch/dead_hang — известные id каталога SS (101 → 121 id: union SS_EX_META ∪ WHY);
 *  - имя инъецированного упражнения совпадает с каноном getExerciseMeta(id).name;
 *  - предупреждение grip-prehab говорит о plate_pinch/dead_hang (не wrist_curl),
 *    QL-инъекция — «Перенос мешка» (id sandbag_carry), не «Чемоданная переноска».
 * Новых медчисел/PMID/URL нет: тексты — методика приложения/репозитория.
 */
import { describe, expect, it } from 'vitest';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { SS_EX_META, SS_TECHNIQUE, getExerciseMeta, isOly, isStrong } from '../strength-sport-pool.engine';
import { exerciseWhy } from '../strength-sport-exercise-why';
import {
  getExerciseInstructions,
  isKnownInstructionId,
  listInstructionIds,
} from '../strength-sport-exercise-instructions.engine';
import type { StrengthSportPlan, StrengthSportWeek } from '../strength-sport.types';

const EXPECTED_INJECTED = [
  'plate_pinch',
  'dead_hang',
  'plank',
  'hammer_curl',
  'sandbag_carry',
  'tire_flip',
  'sled_push_sprint',
];
// P0 W1A: enhanced = advanced (24 сета/сессия), поэтому синтетический план с 17 сетами
// базы вмещает prehab-инъекции, но не кондицию — кондиция проверяется отдельным планом.
// Все id, которые finalize может вставить (включая sled_drag из ветки кондиции).
const ALL_FINALIZE_INJECTION_IDS = [...EXPECTED_INJECTED, 'sled_drag'];

function mkEx(id: string, name: string, sets: number, opts: { reps?: number; distanceM?: number } = {}) {
  const reps = opts.reps ?? 3;
  return {
    id,
    name,
    group: 'legs',
    pattern: 'carry',
    role: 'primary' as const,
    character: 'тяж' as const,
    sets,
    reps: String(reps),
    rir: 2,
    weight: 100,
    workSets: Array.from({ length: sets }, () => ({
      weight: 100,
      reps,
      rir: 2,
      pct: 70,
      ...(opts.distanceM ? { distanceM: opts.distanceM } : {}),
    })),
    warmupSets: [],
  } as any;
}

/**
 * Синтетический strongman-план (4 нед, 1 сессия/нед) с триггерами всех инъекций:
 * хват 15 сетов (>12) + спецснаряды → plate_pinch/dead_hang; осевые 12 сетов +
 * переноски 350 м → plank; камень + гантели/спецснаряды → hammer_curl; осевые 10+ →
 * sandbag_carry; чётные недели → кондиция (tire_flip / sled_push_sprint).
 */
function makeInjectPlan(): StrengthSportPlan {
  const weeksData: StrengthSportWeek[] = [1, 2, 3, 4].map((week) => ({
    week,
    phase: 'accumulation',
    deload: false,
    totalSets: 17,
    totalTonnage: 0,
    sessions: [
      {
        day: 1,
        week,
        sessionTag: 'strength_day',
        character: 'тяж',
        exercises: [
          mkEx('farmers_walk_heavy', 'Фермер тяжёлый', 5, { reps: 1, distanceM: 20 }),
          mkEx('yoke_walk', 'Йок', 5, { reps: 1, distanceM: 25 }),
          mkEx('frame_carry', 'Рама', 5, { reps: 1, distanceM: 25 }),
          mkEx('atlas_stone_load', 'Атлас-камень', 2, { reps: 3 }),
        ],
      },
    ],
  }));
  return {
    id: 'p-w23-injection-integrity',
    mode: 'strongman',
    goal: 'strength',
    level: 'enhanced',
    weeks: 4,
    patternId: 'test',
    weeksData,
    workMax: { backSquat: 140, deadlift: 180, farmersWalk: 120, atlasStone: 120 },
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'enhanced',
      weeks: 4,
      daysPerWeek: 2,
      trainingYears: 3,
      bodyweight: 90,
      equipment: ['barbell', 'dumbbell', 'other'],
    },
  } as any;
}

function collectIds(plan: StrengthSportPlan): string[] {
  return plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
}

/** Отдельный лёгкий strongman-план (мало сетов) — для cond-инъекций tire_flip/sled_push_sprint:
 *  при enhanced=advanced (лимит 24 сета) тяжёлый фикстур с prehab-триггерами их не вмещает. */
function makeCondPlan(): StrengthSportPlan {
  const weeksData: StrengthSportWeek[] = [1, 2, 3, 4].map((week) => ({
    week,
    phase: 'accumulation',
    deload: false,
    totalSets: 4,
    totalTonnage: 0,
    sessions: [
      {
        day: 1,
        week,
        sessionTag: 'strength_day',
        character: 'тяж',
        exercises: [mkEx('back_squat', 'Присед', 2), mkEx('db_press', 'Жим гантелей', 2)],
      },
    ],
  }));
  return {
    id: 'p-w23-cond-integrity',
    mode: 'strongman',
    goal: 'strength',
    level: 'enhanced',
    weeks: 4,
    patternId: 'test',
    weeksData,
    workMax: { backSquat: 140, deadlift: 180 },
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'enhanced',
      weeks: 4,
      daysPerWeek: 2,
      trainingYears: 3,
      bodyweight: 90,
      equipment: ['barbell', 'dumbbell', 'other'],
    },
  } as any;
}

function collectExercises(plan: StrengthSportPlan) {
  return plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
}

function collectWarnings(plan: StrengthSportPlan): string[] {
  return [...(plan.validation?.warnings || []), ...(plan.buildWarnings || []), ...(plan.rationale || [])];
}

describe('W1C: инъекции финализатора имеют канон в SS-каталоге (C-1/C-2)', () => {
  it('plate_pinch/dead_hang добавлены в SS_EX_META/SS_TECHNIQUE/WHY; getExerciseMeta/isOly/isStrong не ломаются', () => {
    expect(SS_EX_META.plate_pinch).toMatchObject({ name: 'Щипковый хват блинов', group: 'arms', pattern: 'carry' });
    expect(SS_EX_META.dead_hang).toMatchObject({ name: 'Вис на турнике', group: 'back', pattern: 'carry' });
    for (const id of ['plate_pinch', 'dead_hang']) {
      expect(String(SS_TECHNIQUE[id] || '').trim().length, `${id}.SS_TECHNIQUE`).toBeGreaterThan(0);
      const meta = getExerciseMeta(id);
      expect(meta, id).toBeTruthy();
      expect(meta!.pattern, id).toBe('carry');
      expect(String(meta!.name || '').trim().length, `${id}.name`).toBeGreaterThan(0);
      expect(isOly(id), id).toBe(false);
      expect(isStrong(id), id).toBe(false);
      expect(exerciseWhy(id), id).not.toBeNull();
    }
    expect(getExerciseMeta('plate_pinch')!.name).toBe('Щипковый хват блинов');
    expect(getExerciseMeta('dead_hang')!.name).toBe('Вис на турнике');
  });

  it('KNOWN_IDS = 121: listInstructionIds включает plate_pinch/dead_hang, инструкции не generic', () => {
    const ids = listInstructionIds();
    expect(ids.length).toBe(121);
    expect(ids).toContain('plate_pinch');
    expect(ids).toContain('dead_hang');
    for (const id of ['plate_pinch', 'dead_hang']) {
      expect(isKnownInstructionId(id), id).toBe(true);
      const why = exerciseWhy(id)!;
      expect(why, id).not.toBeNull();
      for (const field of [
        'what',
        'why',
        'technique',
        'mistakes',
        'order',
        'progression',
        'source',
        'familyLabel',
      ] as const) {
        expect(String(why[field] || '').trim().length, `${id}.why.${field}`).toBeGreaterThan(0);
      }
      const instr = getExerciseInstructions(id)!;
      expect(instr.source, `${id}.source`).toBe('ss-meta');
      expect(instr.sourceNote, `${id}.sourceNote`).not.toContain('нет данных каталога');
      expect(instr.steps.length, `${id}.steps`).toBeGreaterThanOrEqual(2);
      expect(instr.cues.length, `${id}.cues`).toBeGreaterThanOrEqual(1);
      expect(instr.mistakes.length, `${id}.mistakes`).toBeGreaterThanOrEqual(1);
      expect(instr.name, `${id}.name`).toBe(SS_EX_META[id].name);
    }
  });

  it('каждое id, инъектируемое finalize, есть в SS_EX_META/WHY/инструкциях; имя = канон getExerciseMeta(id).name', () => {
    const before = makeInjectPlan();
    const inputIds = new Set(collectIds(before));
    const fin = finalizeStrengthSportPlan(before);
    const condBefore = makeCondPlan();
    const condInputIds = new Set(collectIds(condBefore));
    const condFin = finalizeStrengthSportPlan(condBefore);
    const injected = [
      ...collectExercises(fin).filter((e) => !inputIds.has(e.id)),
      ...collectExercises(condFin).filter((e) => !condInputIds.has(e.id)),
    ];
    const injectedIds = Array.from(new Set(injected.map((e) => e.id))).sort();

    expect(injectedIds).toEqual(expect.arrayContaining([...EXPECTED_INJECTED].sort()));

    for (const id of Array.from(new Set([...injectedIds, ...ALL_FINALIZE_INJECTION_IDS])).sort()) {
      expect(Object.prototype.hasOwnProperty.call(SS_EX_META, id), `${id} in SS_EX_META`).toBe(true);
      expect(exerciseWhy(id), `${id} in WHY`).not.toBeNull();
      expect(isKnownInstructionId(id), `${id} known instruction`).toBe(true);
      expect(String(SS_TECHNIQUE[id] || '').trim().length, `${id} SS_TECHNIQUE`).toBeGreaterThan(0);
      const instr = getExerciseInstructions(id)!;
      expect(instr.source, `${id} source`).toBe('ss-meta');
      expect(instr.sourceNote, `${id} sourceNote`).toContain('Методика приложения');
      expect(instr.steps.length, `${id} steps`).toBeGreaterThanOrEqual(2);
    }

    for (const ex of injected) {
      const canon = getExerciseMeta(ex.id)?.name;
      expect(canon, `${ex.id} canon name`).toBeTruthy();
      expect(ex.name, `${ex.id} injected name`).toBe(canon);
    }
  });

  it('C-2: подписи инъекций честные — grip prehab про plate_pinch/dead_hang, QL про «Перенос мешка» (sandbag_carry)', () => {
    const fin = finalizeStrengthSportPlan(makeInjectPlan());
    const condFin = finalizeStrengthSportPlan(makeCondPlan());
    const warnings = collectWarnings(fin);
    const exercises = [...collectExercises(fin), ...collectExercises(condFin)];

    // Grip prehab: предупреждение ссылается на фактические id, не на wrist_curl.
    expect(warnings.some((w) => w.includes('plate_pinch') && w.includes('dead_hang'))).toBe(true);
    expect(warnings.some((w) => w.includes('wrist_curl'))).toBe(false);

    // QL-инъекция: каноническое имя «Перенос мешка», id sandbag_carry, 32 кг — дефолт инъекции.
    const sandbag = exercises.find((e) => e.id === 'sandbag_carry');
    expect(sandbag).toBeTruthy();
    expect(sandbag!.name).toBe('Перенос мешка');
    expect(sandbag!.weight).toBe(32);
    expect(sandbag!.sets).toBe(2);
    expect(String(sandbag!.comment || '')).toContain('sandbag_carry');
    expect(String(sandbag!.comment || '')).toContain('32 кг');
    expect(String(sandbag!.comment || '')).not.toContain('Чемоданная');

    const qlWarnings = warnings.filter((w) => w.includes('QL — вставлен'));
    expect(qlWarnings.length).toBeGreaterThan(0);
    for (const w of qlWarnings) {
      expect(w).toContain('sandbag_carry');
      expect(w).not.toContain('Чемоданная');
      expect(w).not.toContain('suitcase carry');
    }
    expect(warnings.some((w) => w.includes('Чемоданная переноска'))).toBe(false);

    // Кондиция: имена по каталогу (getExerciseMeta), без самодельного суффикса «кондиция».
    const condNames = exercises
      .filter((e) => ['tire_flip', 'sled_push_sprint', 'sled_drag'].includes(e.id))
      .map((e) => e.id + '=' + e.name);
    expect(condNames.length).toBeGreaterThan(0);
    for (const pair of condNames) {
      const [id, name] = pair.split('=');
      expect(name, `${id} cond name`).toBe(getExerciseMeta(id)!.name);
    }
  });
});
