/**
 * ss-wave17-plan-edit-catalog.test.ts — волна 17 (ТА/стронг, движок):
 *  - searchAddableExercisesSS: детерминированный каталог (стабильный порядок,
 *    русские/английские имена и алиасы, пустой запрос — первые N, limit);
 *  - addExerciseToSession: добавление упражнения в сессию в формате плана,
 *    вес по реальному ПМ через resolveStrengthSportWeight, bodyweight 0/pct 0,
 *    без ПМ — вес 0 + warning «ПМ не задан — задай вес вручную», totals/derived,
 *    immutable, отказы (дубль/неизвестный id/нет сессии);
 *  - edge-фиксы батч-правок: warning при fallback на первую сессию, «Позже
 *    недель нет» для scope='later' на последней неделе, глубокое сравнение без
 *    учёта порядка ключей, ошибка на дубль id в исходной сессии, обновление всех
 *    вхождений в целевой сессии, warning про deload/taper.
 */
import { describe, expect, it } from 'vitest';
import {
  addExerciseToSession,
  applyExerciseToWeeks,
  removeExerciseFromPlan,
  searchAddableExercisesSS,
  type PlanEditResult,
} from '../strength-sport-plan-edit.engine';
import { validateStrengthSportPlan } from '../strength-sport-builder.engine';
import { basePmFallbackKey, getExerciseMeta, resolveStrengthSportWeight } from '../strength-sport-pool.engine';
import { pctForSS, repsForSS, restForSS, tempoForSS } from '../strength-sport-loading';
import { listInstructionIds } from '../strength-sport-exercise-instructions.engine';
import { isCarry, EVENT_META } from '../strength-sport-event-types';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

function mkSet(weight: number, reps: number, rir: number, extra: Partial<StrengthSportSet> = {}): StrengthSportSet {
  return { weight, reps, rir, ...extra };
}

function mkEx(
  id: string,
  name: string,
  workSets: StrengthSportSet[],
  over: Partial<StrengthSportExercise> = {},
): StrengthSportExercise {
  const weights = workSets.map((s) => Number(s.weight)).filter((w) => w > 0);
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: '3',
    rir: 2,
    weight: weights.length ? Math.max(...weights) : 0,
    workSets,
    ...over,
  };
}

function sourceSquat(): StrengthSportExercise {
  return mkEx(
    'back_squat',
    'Присед со штангой',
    [
      mkSet(120, 3, 2, { pct: 80, dupLabel: 'тяж', tempo: '31X1', restSeconds: 180 }),
      mkSet(110, 3, 3, { pct: 73, dupLabel: 'сред' }),
    ],
    {
      sets: 2,
      reps: '3',
      rir: 2,
      weight: 120,
      tempo: '31X1',
      restSeconds: 180,
      comment: 'комментарий источника',
      character: 'тяж',
      warmupSets: [mkSet(60, 5, 5, { pct: 40 })],
      isCompetitionLift: true,
    },
  );
}

function staleSquat(): StrengthSportExercise {
  return mkEx('back_squat', 'Присед (старый)', [mkSet(100, 5, 3, { pct: 65, dupLabel: 'лёг' })], {
    sets: 1,
    reps: '5',
    rir: 3,
    weight: 100,
    tempo: '20X0',
    restSeconds: 60,
    comment: 'старый комментарий',
    character: 'лёг',
    warmupSets: [mkSet(40, 8, 5)],
  });
}

function mkSession(weekNo: number, day: number, exercises: StrengthSportExercise[]): StrengthSportSession {
  return {
    day,
    week: weekNo,
    sessionTag: day === 1 ? 'snatch_day' : 'strength_day',
    character: 'тяж',
    exercises,
  };
}

/**
 * 4 недели (как в волне 16):
 *  - нед 1: день 1 [back_squat(источник), clean, unique_once], день 2 [front_squat, solo_once];
 *  - нед 2: день 1 [back_squat(старый), clean], день 2 [front_squat];
 *  - нед 3: только день 2 [back_squat(старый)] — нет сессии дня 1 → fallback;
 *  - нед 4: день 1 [clean] — back_squat отсутствует → пропуск с warning.
 */
function makePlan(): StrengthSportPlan {
  const clean = (): StrengthSportExercise =>
    mkEx('clean', 'Взятие на грудь', [mkSet(60, 5, 2, { pct: 50 })], {
      group: 'back',
      pattern: 'hinge',
      role: 'accessory',
      character: 'памп',
      reps: '5',
    });
  const frontSquat = (): StrengthSportExercise =>
    mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })], {
      pattern: 'squat',
    });

  const week1: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      mkSession(1, 1, [
        sourceSquat(),
        clean(),
        mkEx('unique_once', 'Уникальное', [mkSet(30, 8, 2)], {
          group: 'core',
          pattern: 'isolation',
          role: 'accessory',
        }),
      ]),
      mkSession(1, 2, [
        frontSquat(),
        mkEx('solo_once', 'Один раз', [mkSet(25, 10, 1)], { group: 'core', pattern: 'isolation', role: 'accessory' }),
      ]),
    ],
  };
  const week2: StrengthSportWeek = {
    week: 2,
    phase: 'accumulation',
    deload: false,
    sessions: [mkSession(2, 1, [staleSquat(), clean()]), mkSession(2, 2, [frontSquat()])],
    totalSets: 999,
    totalTonnage: 1,
  };
  const week3Ex = staleSquat();
  week3Ex.comment = 'старый комментарий нед 3';
  const week3: StrengthSportWeek = {
    week: 3,
    phase: 'intensification',
    deload: false,
    sessions: [mkSession(3, 2, [week3Ex])],
  };
  const week4: StrengthSportWeek = {
    week: 4,
    phase: 'peaking',
    deload: false,
    sessions: [mkSession(4, 1, [clean()])],
  };
  return {
    id: 'p-w17-edit',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test',
    weeksData: [week1, week2, week3, week4],
    workMax: {
      snatch: 100,
      cleanJerk: 120,
      backSquat: 150,
      frontSquat: 125,
      deadlift: 190,
      overheadPress: 70,
    },
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 150, frontSquat: 125, deadlift: 190, overheadPress: 70 },
    },
  };
}

function weekTonnage(week: StrengthSportWeek): number {
  let sum = 0;
  for (const s of week.sessions || []) {
    for (const e of s.exercises || []) {
      for (const ws of e.workSets || []) {
        const w = Number(ws.weight);
        const r = Number(ws.reps);
        if (Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0) sum += w * r;
      }
    }
  }
  return sum;
}

function weekSets(week: StrengthSportWeek): number {
  let sum = 0;
  for (const s of week.sessions || []) {
    for (const e of s.exercises || []) sum += Math.max(0, Number(e.sets) || 0);
  }
  return sum;
}

function reverseKeysDeep(v: any): any {
  if (Array.isArray(v)) return v.map(reverseKeysDeep);
  if (v && typeof v === 'object') {
    const out: any = {};
    for (const k of Object.keys(v).reverse()) out[k] = reverseKeysDeep(v[k]);
    return out;
  }
  return v;
}

function expectOk(res: PlanEditResult): StrengthSportPlan {
  expect(res.ok, res.error).toBe(true);
  expect(res.error).toBeUndefined();
  expect(res.plan).toBeTruthy();
  return res.plan as StrengthSportPlan;
}

describe('Волна 17: searchAddableExercisesSS', () => {
  it('детерминированный каталог: повторные вызовы равны, пустой запрос — первые N по стабильному порядку', () => {
    const all = searchAddableExercisesSS('', 500);
    const ids = all.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(listInstructionIds().slice().sort());
    expect(searchAddableExercisesSS('', 5)).toEqual(all.slice(0, 5));
    expect(searchAddableExercisesSS('', 5)).toEqual(searchAddableExercisesSS('', 5));
    expect(searchAddableExercisesSS('', 0)).toEqual([]);
    expect(searchAddableExercisesSS('', 12)).toHaveLength(Math.min(12, all.length));
    expect(searchAddableExercisesSS('   ', 3)).toHaveLength(3);
    for (const e of all) {
      expect(typeof e.id).toBe('string');
      expect(e.id.length).toBeGreaterThan(0);
      expect(e.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('русские/английские имена и алиасы существующих карт; неизвестный запрос — пусто', () => {
    const ru = searchAddableExercisesSS('присед', 50).map((e) => e.id);
    expect(ru).toEqual(expect.arrayContaining(['back_squat', 'front_squat']));
    expect(searchAddableExercisesSS('snatch', 50).map((e) => e.id)).toContain('snatch');
    expect(searchAddableExercisesSS('back squat', 10).map((e) => e.id)).toContain('back_squat');
    expect(searchAddableExercisesSS('back_squat', 10).map((e) => e.id)).toContain('back_squat');
    expect(searchAddableExercisesSS('bench press', 10).map((e) => e.id)).toContain('bench_bar');
    expect(searchAddableExercisesSS('жим лежа', 10).map((e) => e.id)).toContain('bench_bar');
    expect(searchAddableExercisesSS('ыыы-нет-такого', 5)).toEqual([]);
    // Результат ограничен limit и не мутирует каталог между вызовами.
    expect(searchAddableExercisesSS('присед', 2).length).toBeLessThanOrEqual(2);
  });
});

describe('Волна 17: addExerciseToSession', () => {
  it('добавляет упражнение из каталога в сессию: формат, вес по реальному ПМ, totals/derived, immutable', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const weekBefore = plan.weeksData[0];
    const res = addExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'ignored-loc-id' } as any, 'ohp');
    const next = expectOk(res);

    expect(res.added).toBe(true);
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings).toEqual([]);
    expect(res.exerciseName).toBe(getExerciseMeta('ohp')?.name || res.exerciseName);
    // Вход не мутирован, rationale не тронут.
    expect(JSON.stringify(plan)).toBe(before);
    expect(next).not.toBe(plan);
    expect(next.rationale).toEqual(['исходный план']);

    const sess = next.weeksData[0].sessions[0];
    expect(sess.exercises.map((e) => e.id)).toEqual([
      ...plan.weeksData[0].sessions[0].exercises.map((e) => e.id),
      'ohp',
    ]);
    const ex = sess.exercises[sess.exercises.length - 1];
    const meta = getExerciseMeta('ohp')!;
    const pctFraction = pctForSS('accumulation', 'strength', 'snatch_day');
    const repsRange = repsForSS('snatch_day', 'accumulation', 'strength', false);
    expect(ex.id).toBe('ohp');
    expect(ex.name).toBe(meta.name);
    expect(ex.group).toBe(meta.group);
    expect(ex.pattern).toBe(meta.pattern);
    expect(ex.role).toBe('accessory');
    expect(ex.character).toBe('тяж');
    expect(ex.sets).toBe(3);
    expect(ex.workSets).toHaveLength(3);
    expect(ex.reps).toBe(`${repsRange[0]}-${repsRange[1]}`);
    expect(ex.tempo).toBe(tempoForSS('ohp', 'памп', 'accumulation'));
    expect(ex.restSeconds).toBe(restForSS('памп', false, 'ohp', pctFraction));
    expect(ex.warmupSets).toEqual([]);
    expect(ex.isCompetitionLift).toBe(false);

    // Вес — через общий резолвер builder по реальному ПМ (overheadPress=70 задан).
    const weightInput: any = {
      ...(plan.inputSnapshot as any),
      weeks: plan.weeks,
      level: plan.inputSnapshot?.level ?? plan.level,
      goal: plan.inputSnapshot?.goal ?? plan.goal,
      workMax: plan.workMax,
    };
    const expectedWeight = resolveStrengthSportWeight('ohp', weightInput, pctFraction, 1);
    expect(basePmFallbackKey('ohp', plan.workMax)).toBeNull();
    expect(expectedWeight).toBeGreaterThan(0);
    expect(ex.weight).toBe(expectedWeight);
    for (const ws of ex.workSets) {
      expect(ws.weight).toBe(expectedWeight);
      expect(ws.pct).toBe(Math.round(pctFraction * 100));
      expect(ws.reps).toBe(Math.round((repsRange[0] + repsRange[1]) / 2));
      expect(ws.rir).toBe(ex.rir);
      expect(ws.tempo).toBe(ex.tempo);
      expect(ws.restSeconds).toBe(ex.restSeconds);
    }
    // Сеты — независимые объекты.
    expect(ex.workSets[0]).not.toBe(ex.workSets[1]);

    // Totals недели пересчитаны, derived (validation) обновлён.
    const expectedRep = Math.round((repsRange[0] + repsRange[1]) / 2);
    expect(next.weeksData[0].totalSets).toBe(weekSets(weekBefore) + ex.sets);
    expect(next.weeksData[0].totalTonnage).toBe(weekTonnage(weekBefore) + ex.weight * expectedRep * ex.sets);
    // Волна 19 (T-1): конкретные ожидания валидации, а не только самосогласованность.
    const liveValidation = validateStrengthSportPlan(next);
    const beforeValidation = validateStrengthSportPlan(plan);
    expect(beforeValidation.errors).toEqual([]);
    expect(liveValidation.errors).toEqual([]);
    expect(liveValidation.ok).toBe(true);
    // Добавление ohp с реальным ПМ не добавляет ошибок/предупреждений по неделе 1
    // и не меняет уже существующие предупреждения (устаревшие totals недели 2).
    expect(liveValidation.warnings.filter((w) => w.includes('Нед 1'))).toEqual([]);
    expect(liveValidation.warnings).toEqual(beforeValidation.warnings);
    expect(next.validation).toEqual(liveValidation);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    // Другие недели не тронуты.
    expect(next.weeksData[1]).toEqual(plan.weeksData[1]);
  });

  it('олимпийское упражнение в сессии: isCompetitionLift=true, формат workSets валиден; пере-добавление → error', () => {
    const plan = makePlan();
    const first = addExerciseToSession(plan, { week: 1, day: 2, exerciseId: 'snatch' }, 'snatch');
    const next = expectOk(first);
    expect(first.warnings).toEqual([]);
    const ex = next.weeksData[0].sessions[1].exercises.slice(-1)[0];
    expect(ex.id).toBe('snatch');
    expect(ex.isCompetitionLift).toBe(true);
    expect(ex.workSets.length).toBeGreaterThanOrEqual(3);
    const snatchLive = validateStrengthSportPlan(next);
    expect(snatchLive.errors).toEqual([]);
    expect(snatchLive.ok).toBe(true);
    expect(snatchLive.warnings.filter((w) => w.includes('snatch') || w.includes('Нед 1'))).toEqual([]);
    expect(next.validation).toEqual(snatchLive);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(next.weeksData[0].totalSets).toBe(weekSets(plan.weeksData[0]) + ex.sets);

    const before = JSON.stringify(next);
    const dup = addExerciseToSession(next, { week: 1, day: 2, exerciseId: 'snatch' }, 'snatch');
    expect(dup.ok).toBe(false);
    expect(dup.plan).toBeUndefined();
    expect(dup.error).toContain('уже есть в этой сессии');
    expect(dup.changedWeeks).toEqual([]);
    expect(JSON.stringify(next)).toBe(before);
  });

  it('отказы: неизвестный/пустой id, отсутствующая сессия → error, вход не мутирован', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const cases: Array<[any, string]> = [
      [{ week: 1, day: 1, exerciseId: 'x' }, 'nope_xyz'],
      [{ week: 1, day: 1, exerciseId: 'x' }, ''],
      [{ week: 1, day: 1, exerciseId: 'x' }, '   '],
      [{ week: 99, day: 1, exerciseId: 'x' }, 'ohp'],
      [{ week: 1, day: 99, exerciseId: 'x' }, 'ohp'],
      [{ week: NaN, day: 1, exerciseId: 'x' }, 'ohp'],
      [{ week: 1, day: NaN, exerciseId: 'x' }, 'ohp'],
    ];
    for (const [loc, id] of cases) {
      const res = addExerciseToSession(plan, loc, id);
      expect(res.ok).toBe(false);
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(typeof res.error).toBe('string');
      expect((res.error || '').length).toBeGreaterThan(0);
      expect(res.added).toBeUndefined();
    }
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('без реального ПМ: вес 0, pct не пишется, warning «ПМ не задан — задай вес вручную»; bodyweight — 0/pct 0 без warning', () => {
    const plan = makePlan();
    delete (plan.workMax as any).overheadPress;
    if (plan.inputSnapshot?.workMax) delete (plan.inputSnapshot.workMax as any).overheadPress;
    const before = JSON.stringify(plan);
    const res = addExerciseToSession(plan, { week: 1, day: 2, exerciseId: 'ohp' }, 'ohp');
    const next = expectOk(res);
    expect(res.warnings.join(' ')).toContain('ПМ не задан — задай вес вручную');
    expect(res.warnings.join(' ')).toContain('overheadPress');
    const ex = next.weeksData[0].sessions[1].exercises.slice(-1)[0];
    expect(ex.id).toBe('ohp');
    expect(ex.weight).toBe(0);
    expect(ex.workSets).toHaveLength(ex.sets);
    expect(ex.workSets.every((s) => s.weight === 0)).toBe(true);
    expect(ex.workSets.every((s) => s.pct === undefined)).toBe(true);
    expect(next.weeksData[0].totalSets).toBe(weekSets(plan.weeksData[0]) + ex.sets);
    expect(next.weeksData[0].totalTonnage).toBe(weekTonnage(plan.weeksData[0]));
    // Конкретные ожидания: ошибок нет, а живая проверка честно видит placeholder-базу overheadPress.
    const noPmLive = validateStrengthSportPlan(next);
    expect(noPmLive.errors).toEqual([]);
    expect(noPmLive.ok).toBe(true);
    expect(noPmLive.warnings.some((w) => w.includes('ПМ не заданы/некорректны') && w.includes('overheadPress'))).toBe(
      true,
    );
    expect(next.validation).toEqual(noPmLive);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(JSON.stringify(plan)).toBe(before);

    // Bodyweight (планка): вес 0, pct 0, без warning про ПМ.
    const bwPlan = makePlan();
    const bwBefore = JSON.stringify(bwPlan);
    const bwRes = addExerciseToSession(bwPlan, { week: 1, day: 1 } as any, 'plank');
    const bwNext = expectOk(bwRes);
    expect(bwRes.warnings).toEqual([]);
    const bwEx = bwNext.weeksData[0].sessions[0].exercises.slice(-1)[0];
    expect(bwEx.id).toBe('plank');
    expect(bwEx.weight).toBe(0);
    expect(bwEx.workSets.every((s) => s.weight === 0 && s.pct === 0)).toBe(true);
    const bwLive = validateStrengthSportPlan(bwNext);
    expect(bwLive.errors).toEqual([]);
    expect(bwLive.ok).toBe(true);
    expect(bwLive.warnings.some((w) => w.includes('bodyweight-упражнение'))).toBe(false);
    expect(bwLive.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(false);
    expect(bwNext.validation).toEqual(bwLive);
    expect(bwNext.validation).toEqual(validateStrengthSportPlan(bwNext));
    expect(bwNext.weeksData[0].totalSets).toBe(weekSets(bwPlan.weeksData[0]) + bwEx.sets);
    expect(JSON.stringify(bwPlan)).toBe(bwBefore);
  });

  it('перенос (carry) из стронга получает дистанцию/лимит из EVENT_META как builder', () => {
    const plan = makePlan();
    plan.mode = 'strongman';
    const res = addExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'yoke_walk' }, 'yoke_walk');
    const next = expectOk(res);
    const ex = next.weeksData[0].sessions[0].exercises.slice(-1)[0];
    expect(ex.id).toBe('yoke_walk');
    expect(isCarry('yoke_walk')).toBe(true);
    const ev = EVENT_META.yoke_walk as any;
    expect(ex.reps).toBe(`${ex.sets}×${ev.defaultDistanceM}м`);
    expect(ex.workSets.every((s) => s.reps === 1 && s.distanceM === ev.defaultDistanceM)).toBe(true);
    expect(ex.workSets.every((s) => s.timeCapS === ev.defaultTimeCapS)).toBe(true);
    expect(ex.weight).toBeGreaterThan(0);
    expect(ex.role).toBe('primary');
    expect(ex.isCompetitionLift).toBe(true);
    const carryLive = validateStrengthSportPlan(next);
    expect(carryLive.errors).toEqual([]);
    expect(carryLive.ok).toBe(true);
    expect(carryLive.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(false);
    expect(next.validation).toEqual(carryLive);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(next.weeksData[0].totalSets).toBe(weekSets(plan.weeksData[0]) + ex.sets);
  });
});

describe('Волна 17: edge-фиксы applyExerciseToWeeks / removeExerciseFromPlan', () => {
  it('день не найден в неделе → fallback на первую сессию сопровождается честным warning', () => {
    const plan = makePlan();
    const res = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, 'all');
    expectOk(res);
    expect(res.changedWeeks).toEqual([2, 3]);
    const text = res.warnings.join('\n');
    expect(text).toContain('Нед 3: день 1 не найден в неделе');
    expect(text).toContain('применено к первой сессии');
    // Нед 2 — день найден, fallback-warning про неё не пишем.
    expect(text).not.toContain('Нед 2: день 1 не найден');
  });

  it("scope='later' на последней неделе → отдельный warning «Позже недель нет», не «уже совпадает»", () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const res = applyExerciseToWeeks(plan, { week: 4, day: 1, exerciseId: 'clean' }, 'later');
    expectOk(res);
    expect(res.changedWeeks).toEqual([]);
    const text = res.warnings.join(' ');
    expect(text).toContain('Позже недель нет');
    expect(text).toContain('неделя 4 — последняя');
    expect(text).not.toContain('уже совпадает');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('no-op сравнение не зависит от порядка ключей: одинаковые данные → changedWeeks [], «Изменений нет»', () => {
    const plan = makePlan();
    const two: StrengthSportPlan = JSON.parse(JSON.stringify(plan));
    two.weeks = 2;
    two.weeksData = [two.weeksData[0], two.weeksData[1]];
    const src = two.weeksData[0].sessions[0].exercises[0];
    const reordered = reverseKeysDeep(JSON.parse(JSON.stringify(src)));
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(two.weeksData[1].sessions[0].exercises[0]));
    two.weeksData[1].sessions[0].exercises[0] = reordered;
    const before = JSON.stringify(two);

    const res = applyExerciseToWeeks(two, { week: 1, day: 1, exerciseId: 'back_squat' }, 'all');
    expectOk(res);
    expect(res.changedWeeks).toEqual([]);
    expect(res.warnings.join(' ')).toContain('Изменений нет');
    expect(JSON.stringify(two)).toBe(before);
  });

  it('дубль id в исходной сессии → error «правка неоднозначна» (apply и remove), вход не мутирован', () => {
    const plan = makePlan();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    plan.weeksData[0].sessions[0].exercises.push(JSON.parse(JSON.stringify(ex)));
    const before = JSON.stringify(plan);

    const applyRes = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, 'all');
    expect(applyRes.ok).toBe(false);
    expect(applyRes.plan).toBeUndefined();
    expect(applyRes.error).toContain('несколько раз');
    expect(applyRes.changedWeeks).toEqual([]);

    const rmRes = removeExerciseFromPlan(plan, { week: 1, day: 1, exerciseId: 'back_squat' });
    expect(rmRes.ok).toBe(false);
    expect(rmRes.plan).toBeUndefined();
    expect(rmRes.error).toContain('несколько раз');

    expect(JSON.stringify(plan)).toBe(before);
  });

  it('дубль id в целевой сессии → apply обновляет все вхождения (не только первое)', () => {
    const plan = makePlan();
    const two: StrengthSportPlan = JSON.parse(JSON.stringify(plan));
    two.weeks = 2;
    two.weeksData = [two.weeksData[0], two.weeksData[1]];
    const w2s0 = two.weeksData[1].sessions[0];
    const stale = w2s0.exercises[0];
    const clean = w2s0.exercises[1];
    w2s0.exercises = [JSON.parse(JSON.stringify(stale)), JSON.parse(JSON.stringify(stale)), clean];
    const src = two.weeksData[0].sessions[0].exercises[0];
    const before = JSON.stringify(two);

    const res = applyExerciseToWeeks(two, { week: 1, day: 1, exerciseId: 'back_squat' }, 'all');
    const next = expectOk(res);
    expect(res.changedWeeks).toEqual([2]);
    const exs = next.weeksData[1].sessions[0].exercises;
    expect(exs[0]).toEqual(src);
    expect(exs[1]).toEqual(src);
    expect(exs[0].workSets).not.toBe(exs[1].workSets);
    expect(exs[2]).toEqual(two.weeksData[1].sessions[0].exercises[2]);
    expect(JSON.stringify(two)).toBe(before);
  });

  it('копия весов в deload/taper-неделю → warning «веса скопированы как есть (включая deload/taper)»', () => {
    const plan = makePlan();
    plan.weeks = 3;
    plan.weeksData = [plan.weeksData[0], plan.weeksData[1], plan.weeksData[2]];
    plan.weeksData[1].deload = true;
    plan.weeksData[1].phase = 'deload';
    (plan.weeksData[2] as any).taper = true;
    plan.weeksData[2].deload = false;
    plan.weeksData[2].phase = 'peaking';

    const res = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, 'all');
    expectOk(res);
    expect(res.changedWeeks).toEqual([2, 3]);
    const text = res.warnings.join('\n');
    expect(text).toContain('Нед 2: веса скопированы как есть (включая deload/taper)');
    expect(text).toContain('Нед 3: веса скопированы как есть (включая deload/taper)');
  });
});
