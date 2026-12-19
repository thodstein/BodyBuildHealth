/**
 * ss-wave18-plan-duplicate-ctx.test.ts — волна 18 (ТА/стронг, движок):
 *  - duplicateWeekInPlan: глубокая копия недели, перенумерация недель/сессий,
 *    даты +7д (валидные ISO), plan.weeks, сдвиг mockMeetWeek/mockMeet.week/
 *    strongmanMock.week, totals/derived, ошибки на дубль номеров/неизвестную
 *    неделю, warnings (deload/taper, последняя неделя, >16), immutable;
 *  - duplicateDayInPlan: копия сессии в конец week.sessions, day=max+1, дата не
 *    выдумывается (warning), totals/derived, warnings deload/taper/mock, ошибки;
 *  - copyExerciseToSession: копия упражнения в целевую сессию (все поля), no-op
 *    в ту же сессию, error на дубль id в целевой сессии, occurrence-источник,
 *    warning deload/taper и иного character, ошибки, immutable;
 *  - searchAddableExercisesSS/addExerciseToSession: контекст плана (оборудование
 *    speciality/dumbbell/barbell, режим ТА, excludedExercises, травмы/мобильность),
 *    обратная совместимость без plan, primary-параметры builder для oly/strong
 *    (role/rest/tempo/RPE-суффикс/sets) и отсутствие новых ошибок валидатора;
 *  - replaceExerciseInPlan + occurrence: замена выбранного вхождения при дублях,
 *    неоднозначность без occurrence, occurrence вне диапазона → not found,
 *    обычный план — как раньше.
 */
import { describe, expect, it } from 'vitest';
import {
  addExerciseToSession,
  copyExerciseToSession,
  duplicateDayInPlan,
  duplicateWeekInPlan,
  searchAddableExercisesSS,
  type AddableExerciseOptionSS,
  type PlanEditResult,
} from '../strength-sport-plan-edit.engine';
import {
  findExerciseInPlan,
  replaceExerciseInPlan,
  type ExerciseLocation,
} from '../strength-sport-exercise-replace.engine';
import { buildStrengthSportPlan, validateStrengthSportPlan } from '../strength-sport-builder.engine';
import { getExerciseMeta } from '../strength-sport-pool.engine';
import { pctForSS, repsForSS, restForSS, tempoForSS } from '../strength-sport-loading';
import { EVENT_META } from '../strength-sport-event-types';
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
      mkSet(120, 3, 2, {
        pct: 80,
        dupLabel: 'тяж',
        tempo: '31X1',
        restSeconds: 180,
        distanceM: 20,
        timeCapS: 60,
      }),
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

function cleanEx(): StrengthSportExercise {
  return mkEx('clean', 'Взятие на грудь', [mkSet(60, 5, 2, { pct: 50 })], {
    group: 'back',
    pattern: 'hinge',
    role: 'accessory',
    character: 'памп',
    reps: '5',
  });
}

function frontSquatEx(): StrengthSportExercise {
  return mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })], {
    pattern: 'squat',
  });
}

function uniqueEx(): StrengthSportExercise {
  return mkEx('unique_once', 'Уникальное', [mkSet(30, 8, 2)], {
    group: 'core',
    pattern: 'isolation',
    role: 'accessory',
  });
}

function mkSession(
  weekNo: number,
  day: number,
  sessionTag: string,
  character: 'тяж' | 'памп' | 'лёг',
  exercises: StrengthSportExercise[],
  extra: Partial<StrengthSportSession> = {},
): StrengthSportSession {
  return { day, week: weekNo, sessionTag, character, exercises, ...extra };
}

const WORK_MAX = {
  snatch: 100,
  cleanJerk: 120,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 190,
  overheadPress: 70,
  yokeWalk: 220,
  farmersWalk: 140,
  atlasStone: 120,
};

/**
 * 3 недели (нумерация строго возрастающая):
 *  - нед 1: день 1 (snatch_day, 2026-01-05) [back_squat(источник), clean, unique_once];
 *           день 2 (strength_day, памп, 2026-01-07) [front_squat];
 *  - нед 2: день 1 (strength_day, 2026-01-12) [back_squat(старый), clean];
 *           день 2 (strength_day, невалидная дата 2026-02-31) [front_squat];
 *  - нед 3: день 1 (strength_day, без даты) [clean].
 */
function makePlan(): StrengthSportPlan {
  const week1: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    totalSets: 0,
    totalTonnage: 0,
    sessions: [
      mkSession(1, 1, 'snatch_day', 'тяж', [sourceSquat(), cleanEx(), uniqueEx()], {
        date: '2026-01-05',
        focus: 'snatch',
        durationMin: 60,
        loadScore: 8,
      }),
      mkSession(1, 2, 'strength_day', 'памп', [frontSquatEx()], {
        date: '2026-01-07',
        focus: 'legs',
        durationMin: 45,
        loadScore: 5,
      }),
    ],
  };
  const week2: StrengthSportWeek = {
    week: 2,
    phase: 'accumulation',
    deload: false,
    totalSets: 0,
    totalTonnage: 0,
    sessions: [
      mkSession(2, 1, 'strength_day', 'тяж', [staleSquat(), cleanEx()], { date: '2026-01-12' }),
      mkSession(2, 2, 'strength_day', 'тяж', [frontSquatEx()], { date: '2026-02-31' }),
    ],
  };
  const week3: StrengthSportWeek = {
    week: 3,
    phase: 'peaking',
    deload: false,
    totalSets: 0,
    totalTonnage: 0,
    sessions: [mkSession(3, 1, 'strength_day', 'тяж', [cleanEx()])],
  };
  const workMax = JSON.parse(JSON.stringify(WORK_MAX));
  return {
    id: 'p-w18-dup-ctx',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    patternId: 'test',
    weeksData: [week1, week2, week3],
    workMax,
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      daysPerWeek: 2,
      workMax: JSON.parse(JSON.stringify(workMax)),
    },
  };
}

function expectOk(res: PlanEditResult): StrengthSportPlan {
  expect(res.ok, res.error).toBe(true);
  expect(res.error).toBeUndefined();
  expect(res.plan).toBeTruthy();
  return res.plan as StrengthSportPlan;
}

function weekSets(week: StrengthSportWeek): number {
  let sum = 0;
  for (const s of week.sessions || []) {
    for (const e of s.exercises || []) sum += Math.max(0, Number(e.sets) || 0);
  }
  return sum;
}

function findOption(list: AddableExerciseOptionSS[], id: string): AddableExerciseOptionSS | undefined {
  return list.find((x) => x.id === id);
}

function withCtx(
  base: StrengthSportPlan,
  patch: {
    mode?: 'weightlifting' | 'strongman' | 'hybrid';
    equipment?: string[];
    excludedExercises?: string[];
    injuries?: unknown[];
    mobilityRestrictions?: string[];
  },
): StrengthSportPlan {
  const p = JSON.parse(JSON.stringify(base)) as StrengthSportPlan;
  if (patch.mode) p.mode = patch.mode;
  const snap: any = { ...((p.inputSnapshot as any) || {}) };
  if (patch.mode) snap.mode = patch.mode;
  if (patch.equipment !== undefined) snap.equipment = patch.equipment;
  if (patch.excludedExercises !== undefined) snap.excludedExercises = patch.excludedExercises;
  if (patch.injuries !== undefined) snap.injuries = patch.injuries;
  if (patch.mobilityRestrictions !== undefined) snap.mobilityRestrictions = patch.mobilityRestrictions;
  p.inputSnapshot = snap;
  return p;
}

// ───────────────────────────── duplicateWeekInPlan ─────────────────────────────

describe('Волна 18: duplicateWeekInPlan', () => {
  it('копия сразу после исходной; недели/сессии перенумерованы; даты +7д; plan.weeks; totals/derived; immutable', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);

    const res = duplicateWeekInPlan(plan, { week: 1 });
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.changedWeeks).toEqual([2, 3, 4]);
    expect(res.warnings).toEqual([]);
    expect(next.weeks).toBe(4);
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4]);
    expect(next.weeksData).toHaveLength(4);

    // Копия недели 1 (индекс 1) — неделя 2: сессии week=2, даты +7 дней, exercises deep-equal.
    const copy = next.weeksData[1];
    expect(copy.week).toBe(2);
    expect(copy.sessions.map((s) => s.week)).toEqual([2, 2]);
    expect(copy.sessions.map((s) => s.date)).toEqual(['2026-01-12', '2026-01-14']);
    expect(copy.sessions[0].exercises).toEqual(plan.weeksData[0].sessions[0].exercises);
    expect(copy.sessions[0].exercises[0].workSets).not.toBe(plan.weeksData[0].sessions[0].exercises[0].workSets);
    expect(copy.sessions[0]).not.toBe(next.weeksData[0].sessions[0]);
    expect(copy.sessions[0].exercises[0]).not.toBe(next.weeksData[0].sessions[0].exercises[0]);

    // Бывшая неделя 2 → 3: сессии week=3, валидная дата +7, невалидная 2026-02-31 не тронута.
    const shifted2 = next.weeksData[2];
    expect(shifted2.week).toBe(3);
    expect(shifted2.sessions.map((s) => s.week)).toEqual([3, 3]);
    expect(shifted2.sessions.map((s) => s.date)).toEqual(['2026-01-19', '2026-02-31']);
    expect(shifted2.sessions[0].exercises).toEqual(plan.weeksData[1].sessions[0].exercises);

    // Бывшая неделя 3 → 4: сессии week=4, отсутствующая дата не выдумана.
    const shifted3 = next.weeksData[3];
    expect(shifted3.week).toBe(4);
    expect(shifted3.sessions.map((s) => s.week)).toEqual([4]);
    expect(shifted3.sessions[0].date).toBeUndefined();

    // Исходная неделя не сдвинута.
    expect(next.weeksData[0].week).toBe(1);
    expect(next.weeksData[0].sessions.map((s) => s.week)).toEqual([1, 1]);

    // Totals пересчитаны у копии и сдвинутых недель (исходные были 0/устарели).
    expect(copy.totalSets).toBe(weekSets(plan.weeksData[0]));
    expect(copy.totalSets).toBeGreaterThan(0);
    expect(shifted2.totalSets).toBe(weekSets(plan.weeksData[1]));
    expect(shifted3.totalSets).toBe(weekSets(plan.weeksData[2]));

    // Derived/валидация: уникальная возрастающая нумерация не даёт ошибок.
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
    expect(next.rationale).toEqual(['исходный план']);
    // inputSnapshot.weeks синхронизирован с новой длиной (иначе reload откатит слайдер мастера).
    expect(next.inputSnapshot).toEqual({ ...(plan.inputSnapshot as any), weeks: 4 });
  });

  it('4 недели + дубль → 5: plan.weeks и inputSnapshot.weeks = 5; без inputSnapshot поле не создаётся', () => {
    const plan = makePlan();
    const w4 = JSON.parse(JSON.stringify(plan.weeksData[2])) as StrengthSportWeek;
    w4.week = 4;
    w4.sessions = w4.sessions.map((s) => ({ ...s, week: 4 }));
    plan.weeksData.push(w4);
    plan.weeks = 4;
    plan.inputSnapshot = { ...(plan.inputSnapshot as any), weeks: 4 } as any;
    const before = JSON.stringify(plan);

    const res = duplicateWeekInPlan(plan, { week: 1 });
    const next = expectOk(res);
    expect(JSON.stringify(plan)).toBe(before);
    expect(next.weeks).toBe(5);
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4, 5]);
    expect(next.inputSnapshot?.weeks).toBe(5);
    expect(validateStrengthSportPlan(next).errors).toEqual([]);

    const noSnap = makePlan();
    delete (noSnap as any).inputSnapshot;
    const nextNoSnap = expectOk(duplicateWeekInPlan(noSnap, { week: 3 }));
    expect(nextNoSnap.weeks).toBe(4);
    expect('inputSnapshot' in (nextNoSnap as any)).toBe(false);

    const nullSnap = makePlan();
    (nullSnap as any).inputSnapshot = null;
    const nextNull = expectOk(duplicateWeekInPlan(nullSnap, { week: 3 }));
    expect(nextNull.weeks).toBe(4);
    expect((nextNull as any).inputSnapshot).toBeNull();
  });

  it('mockMeetWeek/mockMeet.week/strongmanMock.week > source.week сдвигаются +1 и карточки указывают ту же неделю', () => {
    const p = makePlan();
    p.mode = 'strongman';
    const w3 = p.weeksData[2];
    w3.sessions[0].exercises = [
      mkEx(
        'snatch',
        'Рывок',
        [mkSet(80, 1, 1, { pct: 80 }), mkSet(85, 1, 1, { pct: 85 }), mkSet(90, 1, 0, { pct: 90 })],
        { reps: '1', sets: 3, rir: 1 },
      ),
      mkEx(
        'clean_and_jerk',
        'Толчок классический',
        [mkSet(100, 1, 1, { pct: 80 }), mkSet(105, 1, 1, { pct: 84 }), mkSet(110, 1, 1, { pct: 88 })],
        { reps: '1', sets: 3, rir: 1 },
      ),
      mkEx('yoke_walk', 'Йок', [mkSet(200, 1, 2, { pct: 80, distanceM: 20, timeCapS: 60 })], {
        sets: 1,
        reps: '1×20м',
        rir: 2,
        pattern: 'carry',
        role: 'primary',
        isCompetitionLift: true,
      }),
    ];
    p.mockMeetWeek = 3;
    p.mockMeet = {
      strategy: 'balanced',
      week: 3,
      snatch: [76, 81, 87],
      cleanJerk: [96, 101, 106],
      total: 193,
      warnings: [],
      note: 'старая карточка',
    };
    p.strongmanMock = {
      strategy: 'balanced',
      week: 3,
      events: [],
      totalLoadKg: 0,
      note: 'старая карточка',
      warnings: [],
    };
    const before = JSON.stringify(p);

    const res = duplicateWeekInPlan(p, { week: 1 });
    const next = expectOk(res);

    expect(JSON.stringify(p)).toBe(before);
    // Старая неделя 3 стала неделей 4 — ссылки карточек сдвинуты вместе с ней.
    expect(next.mockMeetWeek).toBe(4);
    expect(next.mockMeet?.week).toBe(4);
    expect(next.strongmanMock?.week).toBe(4);
    // Derived пересобрал карточки из фактической (сдвинутой) недели 4.
    expect(next.mockMeet?.snatch).toEqual([80, 85, 90]);
    expect(next.mockMeet?.cleanJerk).toEqual([100, 105, 110]);
    expect((next.strongmanMock?.events || []).some((e) => e.id === 'yoke_walk')).toBe(true);
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('дубли номеров после перенумерации → error без изменения плана', () => {
    const plan = makePlan();
    plan.weeksData[2].week = 2; // битая нумерация: две недели №2
    plan.weeksData[2].sessions.forEach((s) => {
      s.week = 2;
    });
    const before = JSON.stringify(plan);

    const res = duplicateWeekInPlan(plan, { week: 1 });
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.changedWeeks).toEqual([]);
    expect(res.error || '').toContain('дубл');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('последняя неделя → warning «Последняя неделя продублирована»; неделя-источник не сдвинута', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);

    const res = duplicateWeekInPlan(plan, { week: 3 });
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.changedWeeks).toEqual([4]);
    expect(res.warnings.join(' ')).toContain('Последняя неделя продублирована — проверьте taper/mock-старт');
    expect(next.weeks).toBe(4);
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4]);
    expect(next.weeksData[3].week).toBe(4);
    expect(next.weeksData[3].sessions.map((s) => s.week)).toEqual([4]);
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('deload/taper-источник → warning «Фаза/делод/тапер скопированы как есть»', () => {
    for (const mark of ['deload', 'taper'] as const) {
      const plan = makePlan();
      if (mark === 'deload') {
        plan.weeksData[1].deload = true;
        plan.weeksData[1].phase = 'deload';
      } else {
        (plan.weeksData[1] as any).taper = true;
        plan.weeksData[1].phase = 'peaking';
      }
      const res = duplicateWeekInPlan(plan, { week: 2 });
      const next = expectOk(res);
      expect(res.changedWeeks).toEqual([3, 4]);
      expect(res.warnings.join(' ')).toContain('Фаза/делод/тапер скопированы как есть');
      const copy = next.weeksData[2];
      expect(copy.week).toBe(3);
      if (mark === 'deload') {
        expect(copy.deload).toBe(true);
        expect(copy.phase).toBe('deload');
      } else {
        expect((copy as any).taper).toBe(true);
      }
    }
  });

  it('plan.weeks до операции ≥ 16 → предупреждение про типичный диапазон мастера (2..16), не запрет', () => {
    const plan = makePlan();
    const baseWeek = JSON.parse(JSON.stringify(plan.weeksData[0]));
    plan.weeks = 16;
    plan.weeksData = Array.from({ length: 16 }, (_, i) => {
      const w = JSON.parse(JSON.stringify(baseWeek)) as StrengthSportWeek;
      w.week = i + 1;
      w.sessions = w.sessions.map((s) => ({ ...s, week: i + 1 }));
      return w;
    });
    const before = JSON.stringify(plan);

    const res = duplicateWeekInPlan(plan, { week: 1 });
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(next.weeks).toBe(17);
    expect(next.weeksData.map((w) => w.week)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1));
    expect(res.changedWeeks).toHaveLength(16);
    expect(res.changedWeeks[0]).toBe(2);
    expect(res.changedWeeks[res.changedWeeks.length - 1]).toBe(17);
    expect(res.warnings.join(' ')).toContain('Длина плана 17 недель превышает типичный диапазон мастера (2..16)');
    expect(res.warnings.join(' ')).not.toContain('Последняя неделя');
    expect(next.inputSnapshot?.weeks).toBe(17);
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('неизвестная/некорректная неделя → error, вход не мутирован', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    for (const week of [99, NaN, 0]) {
      const res = duplicateWeekInPlan(plan, { week });
      expect(res.ok).toBe(false);
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(res.error || '').toContain('не найдена');
    }
    expect(JSON.stringify(plan)).toBe(before);
  });
});

// ───────────────────────────── duplicateDayInPlan ─────────────────────────────

describe('Волна 18: duplicateDayInPlan', () => {
  it('копия сессии в конец week.sessions, day=max+1, week=номер недели, поля и exercises скопированы; totals/derived; immutable', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const src = plan.weeksData[0].sessions[0];

    const res = duplicateDayInPlan(plan, { week: 1, day: 1 });
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings.join(' ')).toContain(
      'Дата дублированной сессии совпадает с исходной — при необходимости поправьте даты/сдвигом плана',
    );
    const sessions = next.weeksData[0].sessions;
    expect(sessions).toHaveLength(3);
    expect(sessions.map((s) => s.day)).toEqual([1, 2, 3]);
    const copy = sessions[2];
    expect(copy.day).toBe(3);
    expect(copy.week).toBe(1);
    expect(copy.date).toBe(src.date); // дата не выдумана
    expect(copy.sessionTag).toBe(src.sessionTag);
    expect(copy.character).toBe(src.character);
    expect(copy.focus).toBe(src.focus);
    expect(copy.durationMin).toBe(src.durationMin);
    expect(copy.loadScore).toBe(src.loadScore);
    expect(copy.exercises).toEqual(src.exercises);
    expect(copy.exercises[0]).not.toBe(src.exercises[0]);
    expect(copy.exercises[0].workSets).not.toBe(src.exercises[0].workSets);
    // Исходная сессия не тронута.
    expect(sessions[0]).toBe(next.weeksData[0].sessions[0]);
    expect(sessions[0].day).toBe(1);
    expect(sessions[0].exercises).toEqual(plan.weeksData[0].sessions[0].exercises);
    // Totals недели пересчитаны (было 0).
    const copiedSets = copy.exercises.reduce((a, e) => a + Math.max(0, Number(e.sets) || 0), 0);
    expect(next.weeksData[0].totalSets).toBe(weekSets(plan.weeksData[0]) + copiedSets);
    expect(next.weeksData[0].totalSets).toBeGreaterThan(0);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
    expect(next.weeks).toBe(3);
  });

  it('сессия без даты → без warning про совпадение даты; day = max существующих + 1', () => {
    const plan = makePlan();
    plan.weeksData[2].sessions[0].day = 4; // единственный день недели — 4 → копия 5
    const res = duplicateDayInPlan(plan, { week: 3, day: 4 });
    const next = expectOk(res);
    expect(res.changedWeeks).toEqual([3]);
    expect(res.warnings.join(' ')).not.toContain('Дата дублированной сессии совпадает');
    const sessions = next.weeksData[2].sessions;
    expect(sessions.map((s) => s.day)).toEqual([4, 5]);
    expect(sessions[1].week).toBe(3);
    expect(sessions[1].date).toBeUndefined();
  });

  it('deload/taper и mock-неделя → warnings «проверьте taper/mock»', () => {
    const plan = makePlan();
    plan.weeksData[1].deload = true;
    plan.weeksData[1].phase = 'deload';
    plan.mockMeetWeek = 2;
    const res = duplicateDayInPlan(plan, { week: 2, day: 1 });
    const next = expectOk(res);
    const text = res.warnings.join('\n');
    expect(text).toContain('deload/taper');
    expect(text).toContain('mock/taper');
    expect(text).toContain('проверьте taper/mock');
    // Копия последняя, day=3 (max(1,2)+1), week=2.
    const sessions = next.weeksData[1].sessions;
    expect(sessions).toHaveLength(3);
    expect(sessions[2].day).toBe(3);
    expect(sessions[2].week).toBe(2);
  });

  it('неизвестная неделя/день → error, вход не мутирован', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const badWeek = duplicateDayInPlan(plan, { week: 99, day: 1 });
    expect(badWeek.ok).toBe(false);
    expect(badWeek.plan).toBeUndefined();
    expect(badWeek.error || '').toContain('не найдена');
    const badDay = duplicateDayInPlan(plan, { week: 1, day: 99 });
    expect(badDay.ok).toBe(false);
    expect(badDay.plan).toBeUndefined();
    expect(badDay.error || '').toContain('не найдена');
    const nanLoc = duplicateDayInPlan(plan, { week: NaN, day: 1 });
    expect(nanLoc.ok).toBe(false);
    expect(JSON.stringify(plan)).toBe(before);
  });
});

// ───────────────────────────── copyExerciseToSession ─────────────────────────────

describe('Волна 18: copyExerciseToSession', () => {
  it('копирует упражнение (все поля) в конец exercises целевой сессии; totals/derived; immutable', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const src = plan.weeksData[0].sessions[0].exercises[0];

    const res = copyExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, { week: 2, day: 2 });
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.changedWeeks).toEqual([2]);
    expect(res.warnings).toEqual([]);

    const targetExs = next.weeksData[1].sessions[1].exercises;
    expect(targetExs.map((e) => e.id)).toEqual(['front_squat', 'back_squat']);
    const copied = targetExs[targetExs.length - 1];
    expect(copied).toEqual(src);
    expect(copied).not.toBe(src);
    expect(copied.workSets).not.toBe(src.workSets);
    expect(copied.workSets[0]).not.toBe(src.workSets[0]);
    expect(copied.warmupSets).not.toBe(src.warmupSets);
    // Поля источника перенесены все (включая необязательные).
    expect(copied.workSets[0].dupLabel).toBe('тяж');
    expect(copied.workSets[0].tempo).toBe('31X1');
    expect(copied.workSets[0].restSeconds).toBe(180);
    expect(copied.workSets[0].distanceM).toBe(20);
    expect(copied.workSets[0].timeCapS).toBe(60);
    expect(copied.warmupSets).toEqual([mkSet(60, 5, 5, { pct: 40 })]);
    expect(copied.comment).toBe('комментарий источника');
    expect(copied.tempo).toBe('31X1');
    expect(copied.restSeconds).toBe(180);
    expect(copied.isCompetitionLift).toBe(true);

    // Исходная сессия не изменилась; totals целевой недели пересчитаны.
    expect(next.weeksData[0].sessions[0].exercises).toEqual(plan.weeksData[0].sessions[0].exercises);
    expect(next.weeksData[1].totalSets).toBe(weekSets(plan.weeksData[1]) + copied.sets);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('та же сессия (неделя/день) → no-op ok:true, changedWeeks [], warning «Упражнение уже в этой сессии»', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const res = copyExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, { week: 1, day: 1 });
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.changedWeeks).toEqual([]);
    expect(res.warnings).toEqual(['Упражнение уже в этой сессии']);
    expect(res.plan).toBeTruthy();
    expect(res.plan).toEqual(plan);
    expect(res.plan).not.toBe(plan);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('в целевой сессии уже есть упражнение с тем же exerciseId → ok:false/error (без дубля id)', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const res = copyExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, { week: 2, day: 1 });
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.changedWeeks).toEqual([]);
    expect(res.error || '').toContain('уже есть в этой сессии');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('occurrence-источник: копируется выбранное вхождение; без occurrence при дублях — error «несколько раз»; вне диапазона — not found', () => {
    const plan = makePlan();
    const light = mkEx('back_squat', 'Присед лёгкий (дубль)', [mkSet(95, 5, 3, { pct: 63 })], {
      weight: 95,
      reps: '5',
    });
    plan.weeksData[0].sessions[0].exercises = [sourceSquat(), light, cleanEx()];
    const before = JSON.stringify(plan);

    const second = copyExerciseToSession(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 1 },
      { week: 2, day: 2 },
    );
    const next = expectOk(second);
    const copied = next.weeksData[1].sessions[1].exercises.slice(-1)[0];
    expect(copied.name).toBe('Присед лёгкий (дубль)');
    expect(copied.weight).toBe(95);
    expect(copied.workSets).toEqual(light.workSets);
    expect(second.changedWeeks).toEqual([2]);

    const first = copyExerciseToSession(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 0 },
      { week: 2, day: 2 },
    );
    const firstNext = expectOk(first);
    expect(firstNext.weeksData[1].sessions[1].exercises.slice(-1)[0].name).toBe('Присед со штангой');

    const ambiguous = copyExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, { week: 2, day: 2 });
    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.plan).toBeUndefined();
    expect(ambiguous.error || '').toContain('несколько раз');

    const oob = copyExerciseToSession(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 5 },
      { week: 2, day: 2 },
    );
    expect(oob.ok).toBe(false);
    expect(oob.error || '').toContain('не найдены');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('целевая deload/taper-неделя → warning «Веса скопированы как есть (deload/taper)»; иной character → warning про RIR/отдых', () => {
    const plan = makePlan();
    plan.weeksData[1].deload = true;
    plan.weeksData[1].phase = 'deload';
    const toDeload = copyExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, { week: 2, day: 2 });
    expectOk(toDeload);
    expect(toDeload.warnings.join(' ')).toContain('Веса скопированы как есть (deload/taper)');

    const plan2 = makePlan();
    // Источник — день 1 (характер «тяж»), цель — день 2 недели 1 (характер «памп»).
    const toPump = copyExerciseToSession(plan2, { week: 1, day: 1, exerciseId: 'back_squat' }, { week: 1, day: 2 });
    expectOk(toPump);
    expect(toPump.changedWeeks).toEqual([1]);
    expect(toPump.warnings).toEqual(['Характер сессии другой — проверьте RIR/отдых']);
  });

  it('неизвестный src / отсутствующая целевая сессия → error, вход не мутирован', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    for (const [src, dst] of [
      [
        { week: 1, day: 1, exerciseId: 'nope_xyz' },
        { week: 2, day: 2 },
      ],
      [
        { week: 1, day: 1, exerciseId: 'back_squat' },
        { week: 99, day: 2 },
      ],
      [
        { week: 1, day: 1, exerciseId: 'back_squat' },
        { week: 2, day: 99 },
      ],
    ] as Array<[{ week: number; day: number; exerciseId: string }, { week: number; day: number }]>) {
      const res = copyExerciseToSession(plan, src, dst);
      expect(res.ok).toBe(false);
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(res.error || '').toContain('не найден');
    }
    expect(JSON.stringify(plan)).toBe(before);
  });
});

// ───────────────────────────── searchAddableExercisesSS / addExerciseToSession ─────────────────────────────

describe('Волна 18: searchAddableExercisesSS — контекст плана', () => {
  it('без plan — прежнее поведение: все available:true, reason отсутствует; limit/детерминизм сохранены', () => {
    const a = searchAddableExercisesSS('yoke_walk', 12);
    const yoke = findOption(a, 'yoke_walk');
    expect(yoke).toBeTruthy();
    expect(yoke).toEqual({ id: 'yoke_walk', name: yoke!.name, available: true });
    expect('reason' in (yoke as any)).toBe(false);
    expect(searchAddableExercisesSS('', 5, null)).toEqual(searchAddableExercisesSS('', 5));
    expect(searchAddableExercisesSS('присед', 2, undefined)).toEqual(searchAddableExercisesSS('присед', 2));
    // Недоступные опции не отфильтровываются — limit общий.
    const dup = searchAddableExercisesSS('snatch', 50);
    expect(dup.length).toBeLessThanOrEqual(50);
  });

  it('dumbbell-план strongman: yoke_walk → спецснаряды; back_squat → нужно оборудование; db_press доступен', () => {
    const plan = withCtx(makePlan(), { mode: 'strongman', equipment: ['dumbbell'] });

    const yoke = findOption(searchAddableExercisesSS('yoke_walk', 12, plan), 'yoke_walk');
    expect(yoke).toBeTruthy();
    expect(yoke?.available).toBe(false);
    expect(yoke?.reason).toBe('нужны спецснаряды');

    const squat = findOption(searchAddableExercisesSS('back_squat', 12, plan), 'back_squat');
    expect(squat).toBeTruthy();
    expect(squat?.available).toBe(false);
    expect(squat?.reason || '').toContain('нужно оборудование');
    expect(squat?.reason || '').toContain('штанга');

    const db = findOption(searchAddableExercisesSS('db_press', 12, plan), 'db_press');
    expect(db).toBeTruthy();
    expect(db?.available).toBe(true);
    expect(db?.reason).toBeUndefined();
  });

  it('excludedExercises → available:false «исключено в настройках» (и addExerciseToSession → error)', () => {
    const plan = withCtx(makePlan(), {
      mode: 'strongman',
      equipment: ['dumbbell'],
      excludedExercises: ['db_press'],
    });
    const db = findOption(searchAddableExercisesSS('db_press', 12, plan), 'db_press');
    expect(db?.available).toBe(false);
    expect(db?.reason).toBe('исключено в настройках');

    const before = JSON.stringify(plan);
    const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'db_press');
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.changedWeeks).toEqual([]);
    expect(res.error || '').toContain('исключено в настройках');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('farmers_walk_heavy доступен без спецснарядов в strongman-плане (barbell/dumbbell, как pool); yoke_walk — нет', () => {
    for (const equipment of [['barbell'], ['dumbbell']]) {
      const plan = withCtx(makePlan(), { mode: 'strongman', equipment });
      const farmers = findOption(searchAddableExercisesSS('фермер', 12, plan), 'farmers_walk_heavy');
      expect(farmers).toBeTruthy();
      expect(farmers?.available).toBe(true);
      expect(farmers?.reason).toBeUndefined();

      const yoke = findOption(searchAddableExercisesSS('yoke_walk', 12, plan), 'yoke_walk');
      expect(yoke).toBeTruthy();
      expect(yoke?.available).toBe(false);
      expect(yoke?.reason).toBe('нужны спецснаряды');
    }

    // Режим ТА не меняется: стронг-ивент по-прежнему недоступен (проверка режима раньше оборудования).
    const wl = withCtx(makePlan(), { mode: 'weightlifting', equipment: ['barbell'] });
    const wlFarmers = findOption(searchAddableExercisesSS('фермер', 12, wl), 'farmers_walk_heavy');
    expect(wlFarmers?.available).toBe(false);
    expect(wlFarmers?.reason).toBe('недоступно для ТА');
  });

  it('WL-план: стронг-ивент недоступен «недоступно для ТА», oly-движение доступно', () => {
    const plan = withCtx(makePlan(), { mode: 'weightlifting', equipment: ['barbell'] });
    const yoke = findOption(searchAddableExercisesSS('yoke_walk', 12, plan), 'yoke_walk');
    expect(yoke?.available).toBe(false);
    expect(yoke?.reason).toBe('недоступно для ТА');

    const snatch = findOption(searchAddableExercisesSS('snatch', 12, plan), 'snatch');
    expect(snatch?.available).toBe(true);
    expect(snatch?.reason).toBeUndefined();

    const before = JSON.stringify(plan);
    const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'yoke_walk');
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.error || '').toContain('недоступно для ТА');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('strongman-план НЕ блокирует oly-движения (builder включает их в overhead_day)', () => {
    const plan = withCtx(makePlan(), { mode: 'strongman', equipment: ['barbell'] });
    const snatch = findOption(searchAddableExercisesSS('snatch', 12, plan), 'snatch');
    expect(snatch?.available).toBe(true);
    const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'snatch');
    const next = expectOk(res);
    const ex = next.weeksData[0].sessions[0].exercises.slice(-1)[0];
    expect(ex.id).toBe('snatch');
    expect(ex.role).toBe('primary');
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('жёсткая травма/мобильность → available:false с причиной; мягкая травма не блокирует', () => {
    const hard = withCtx(makePlan(), {
      mode: 'weightlifting',
      equipment: ['barbell'],
      injuries: [{ location: 'knee', exclude: true }],
    });
    const squat = findOption(searchAddableExercisesSS('back_squat', 12, hard), 'back_squat');
    expect(squat?.available).toBe(false);
    expect(squat?.reason).toBe('ограничение по травме');

    const soft = withCtx(makePlan(), {
      mode: 'weightlifting',
      equipment: ['barbell'],
      injuries: [{ location: 'knee' }],
    });
    const softSquat = findOption(searchAddableExercisesSS('back_squat', 12, soft), 'back_squat');
    expect(softSquat?.available).toBe(true);

    const mob = withCtx(makePlan(), {
      mode: 'weightlifting',
      equipment: ['barbell'],
      mobilityRestrictions: ['shoulder'],
    });
    const mobSnatch = findOption(searchAddableExercisesSS('snatch', 12, mob), 'snatch');
    expect(mobSnatch?.available).toBe(false);
    expect(mobSnatch?.reason).toBe('ограничение по мобильности');
  });
});

describe('Волна 18: addExerciseToSession — доступность и primary-параметры builder', () => {
  it('snatch в WL-плане (оборудование barbell): проходит, role/rest/tempo/RPE/sets как builder, валидация без ошибок', () => {
    const plan = withCtx(makePlan(), { mode: 'weightlifting', equipment: ['barbell'] });
    const before = JSON.stringify(plan);

    const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'snatch');
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.added).toBe(true);
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings).toEqual([]);

    const sess = next.weeksData[0].sessions[0];
    const ex = sess.exercises[sess.exercises.length - 1];
    expect(ex.id).toBe('snatch');
    expect(ex.name).toBe(getExerciseMeta('snatch')?.name);

    const phase = 'accumulation';
    const goal = 'strength';
    const tag = 'snatch_day';
    const pct = pctForSS(phase, goal, tag);
    const repsRange = repsForSS(tag, phase, goal, true);
    expect(ex.role).toBe('primary');
    expect(ex.isCompetitionLift).toBe(true);
    expect(ex.character).toBe('тяж');
    expect(ex.sets).toBe(5);
    expect(ex.workSets).toHaveLength(5);
    expect(ex.reps).toBe(`${repsRange[0]}-${repsRange[1]}`);
    expect(ex.tempo).toBe(tempoForSS('snatch', 'тяж', phase));
    expect(ex.restSeconds).toBe(restForSS('тяж', true, 'snatch', pct));
    expect(ex.weight).toBeGreaterThan(0);
    for (const ws of ex.workSets) {
      expect(ws.restSeconds).toBe(ex.restSeconds);
      // builder:422-423 — oly workSets.tempo с суффиксом RPE.
      expect(ws.tempo).toBe(`${ex.tempo} · RPE ${10 - ex.rir}`);
    }

    // Валидатор: новых ошибок нет (сравнение с живой проверкой).
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
    expect(next.weeksData[0].totalSets).toBe(weekSets(plan.weeksData[0]) + ex.sets);

    // Эталон builder для аналогичного упражнения (нед 1, snatch_day, accumulation).
    const builderPlan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      daysPerWeek: 3,
      workMax: plan.workMax,
      equipment: ['barbell', 'other'],
    } as any);
    const ref = builderPlan.weeksData[0].sessions
      .flatMap((s) => s.exercises)
      .find((e) => e.id === 'snatch' && e.role === 'primary');
    expect(ref).toBeTruthy();
    expect(ex.role).toBe(ref!.role);
    expect(ex.sets).toBe(ref!.sets);
    expect(ex.restSeconds).toBe(ref!.restSeconds);
    expect(ex.tempo).toBe(ref!.tempo);
    expect(ex.rir).toBe(ref!.rir);
    expect(ex.reps).toBe(ref!.reps);
    expect(ex.workSets[0].tempo).toBe(ref!.workSets[0].tempo);
    expect(ex.weight).toBe(ref!.weight);
  });

  it('yoke_walk в strongman-плане event_day (barbell+other): primary-параметры, без RPE-суффикса (не oly), валидатор чист', () => {
    const plan = withCtx(makePlan(), { mode: 'strongman', equipment: ['barbell', 'other'] });
    plan.weeksData[0].sessions[0].sessionTag = 'event_day';
    const before = JSON.stringify(plan);

    const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'yoke_walk');
    const next = expectOk(res);

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.added).toBe(true);
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings).toEqual([]);

    const ex = next.weeksData[0].sessions[0].exercises.slice(-1)[0];
    const phase = 'accumulation';
    const goal = 'strength';
    const tag = 'event_day';
    const pct = pctForSS(phase, goal, tag);
    const ev = EVENT_META.yoke_walk as any;
    expect(ex.id).toBe('yoke_walk');
    expect(ex.role).toBe('primary');
    expect(ex.isCompetitionLift).toBe(true);
    expect(ex.sets).toBe(3);
    expect(ex.workSets).toHaveLength(3);
    expect(ex.reps).toBe(`${ex.sets}×${ev.defaultDistanceM}м`);
    expect(ex.tempo).toBe(tempoForSS('yoke_walk', 'тяж', phase));
    expect(ex.tempo).not.toContain('RPE');
    expect(ex.restSeconds).toBe(restForSS('тяж', true, 'yoke_walk', pct));
    for (const ws of ex.workSets) {
      expect(ws.reps).toBe(1);
      expect(ws.distanceM).toBe(ev.defaultDistanceM);
      expect(ws.timeCapS).toBe(ev.defaultTimeCapS);
      expect(ws.tempo).toBe(ex.tempo);
      expect(ws.restSeconds).toBe(ex.restSeconds);
    }
    expect(ex.weight).toBeGreaterThan(0);
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('оборудование: dumbbell-strongman → yoke_walk error «нужны спецснаряды», back_squat error «нужно оборудование»; db_press проходит', () => {
    const plan = withCtx(makePlan(), { mode: 'strongman', equipment: ['dumbbell'] });
    const before = JSON.stringify(plan);

    const yoke = addExerciseToSession(plan, { week: 1, day: 1 }, 'yoke_walk');
    expect(yoke.ok).toBe(false);
    expect(yoke.plan).toBeUndefined();
    expect(yoke.changedWeeks).toEqual([]);
    expect(yoke.error || '').toContain('нужны спецснаряды');

    const back = addExerciseToSession(plan, { week: 1, day: 2 }, 'back_squat');
    expect(back.ok).toBe(false);
    expect(back.plan).toBeUndefined();
    expect(back.error || '').toContain('нужно оборудование');
    expect(JSON.stringify(plan)).toBe(before);

    const db = addExerciseToSession(plan, { week: 1, day: 1 }, 'db_press');
    const nextDb = expectOk(db);
    const exDb = nextDb.weeksData[0].sessions[0].exercises.slice(-1)[0];
    expect(exDb.id).toBe('db_press');
    expect(exDb.role).toBe('accessory');
    expect(exDb.sets).toBe(3);
    expect(exDb.tempo).toBe(tempoForSS('db_press', 'памп', 'accumulation'));
    expect(exDb.restSeconds).toBe(
      restForSS('памп', false, 'db_press', pctForSS('accumulation', 'strength', 'snatch_day')),
    );
    expect(validateStrengthSportPlan(nextDb).errors).toEqual([]);
  });

  it('farmers_walk_heavy в strongman-плане без спецснарядов (barbell/dumbbell) добавляется, валидатор чист', () => {
    for (const equipment of [['barbell'], ['dumbbell']]) {
      const plan = withCtx(makePlan(), { mode: 'strongman', equipment });
      const before = JSON.stringify(plan);

      const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'farmers_walk_heavy');
      const next = expectOk(res);

      expect(JSON.stringify(plan)).toBe(before);
      expect(res.added).toBe(true);
      expect(res.changedWeeks).toEqual([1]);
      const ex = next.weeksData[0].sessions[0].exercises.slice(-1)[0];
      expect(ex.id).toBe('farmers_walk_heavy');
      expect(validateStrengthSportPlan(next).errors).toEqual([]);
    }
  });

  it('травмы: мягкая → warning «Ограничения/травмы не проверены автоматически…»; жёсткая → error, план не изменён', () => {
    const soft = withCtx(makePlan(), {
      mode: 'weightlifting',
      equipment: ['barbell'],
      injuries: [{ location: 'shoulder' }],
    });
    const softBefore = JSON.stringify(soft);
    const softRes = addExerciseToSession(soft, { week: 1, day: 1 }, 'ohp');
    expectOk(softRes);
    expect(softRes.warnings.join(' ')).toContain(
      'Ограничения/травмы не проверены автоматически — убедитесь, что упражнение допустимо',
    );
    expect(JSON.stringify(soft)).toBe(softBefore);

    const hard = withCtx(makePlan(), {
      mode: 'weightlifting',
      equipment: ['barbell'],
      injuries: [{ location: 'knee', exclude: true }],
    });
    const hardBefore = JSON.stringify(hard);
    const hardRes = addExerciseToSession(hard, { week: 1, day: 2 }, 'back_squat');
    expect(hardRes.ok).toBe(false);
    expect(hardRes.plan).toBeUndefined();
    expect(hardRes.changedWeeks).toEqual([]);
    expect(hardRes.error || '').toContain('травм');
    expect(JSON.stringify(hard)).toBe(hardBefore);
  });

  it('мобильность: ограничение → error при добавлении', () => {
    const plan = withCtx(makePlan(), {
      mode: 'weightlifting',
      equipment: ['barbell'],
      mobilityRestrictions: ['shoulder'],
    });
    const before = JSON.stringify(plan);
    const res = addExerciseToSession(plan, { week: 1, day: 1 }, 'snatch');
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.error || '').toContain('мобильност');
    expect(JSON.stringify(plan)).toBe(before);
  });
});

// ───────────────────────────── replaceExerciseInPlan + occurrence ─────────────────────────────

describe('Волна 18: replaceExerciseInPlan + occurrence (дубли exerciseId)', () => {
  function makeDupPlan(): StrengthSportPlan {
    const plan = makePlan();
    const light = mkEx('back_squat', 'Присед лёгкий (дубль)', [mkSet(95, 5, 3, { pct: 63 })], {
      weight: 95,
      reps: '5',
    });
    plan.weeksData[0].sessions[0].exercises = [sourceSquat(), light, cleanEx()];
    return plan;
  }

  it('occurrence:1 меняет второй back_squat, первый остаётся нетронутым; immutable', () => {
    const plan = makeDupPlan();
    const before = JSON.stringify(plan);
    const oldFirst = plan.weeksData[0].sessions[0].exercises[0];

    const res = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 1 },
      { id: 'front_squat', name: 'Фронтальный присед' },
    );

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.plan).toBeTruthy();
    const exs = res.plan!.weeksData[0].sessions[0].exercises;
    expect(exs).toHaveLength(3);
    expect(exs[0].id).toBe('back_squat');
    expect(exs[0].name).toBe(oldFirst.name);
    expect(exs[0]).toEqual(oldFirst);
    expect(exs[1].id).toBe('front_squat');
    expect(exs[1].name).toBe('Фронтальный присед');
    expect(exs[1].sets).toBe(exs[1].workSets.length);
    expect(exs[2].id).toBe('clean');
    // Остальные вхождения back_squat не затронуты.
    expect(exs.filter((e) => e.id === 'back_squat')).toHaveLength(1);
  });

  it('без occurrence при дублях → ok:false/error «встречается несколько раз — правка неоднозначна», вход не мутирован', () => {
    const plan = makeDupPlan();
    const before = JSON.stringify(plan);
    const res = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat' },
      { id: 'front_squat', name: 'Фронтальный присед' },
    );
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.warnings).toEqual([]);
    expect(res.error || '').toContain('несколько раз');
    expect(res.error || '').toContain('правка неоднозначна');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('occurrence вне диапазона/нецелое → not found; findExerciseInPlan учитывает occurrence и null при дублях без него', () => {
    const plan = makeDupPlan();
    const before = JSON.stringify(plan);
    for (const occurrence of [2, 5, -1, 0.5]) {
      const res = replaceExerciseInPlan(
        plan,
        { week: 1, day: 1, exerciseId: 'back_squat', occurrence },
        { id: 'front_squat', name: 'Фронтальный присед' },
      );
      expect(res.ok).toBe(false);
      expect(res.error).toBe('Упражнение/сессия не найдены в плане');
    }
    expect(JSON.stringify(plan)).toBe(before);

    const base = { week: 1, day: 1, exerciseId: 'back_squat' };
    expect(findExerciseInPlan(plan, base)).toBeNull();
    expect(findExerciseInPlan(plan, { ...base, occurrence: 0 })?.name).toBe('Присед со штангой');
    expect(findExerciseInPlan(plan, { ...base, occurrence: 1 })?.name).toBe('Присед лёгкий (дубль)');
    expect(findExerciseInPlan(plan, { ...base, occurrence: 2 })).toBeNull();
  });

  it('обычный план без дублей — замена как раньше (первое/единственное вхождение)', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const loc: ExerciseLocation = { week: 1, day: 1, exerciseId: 'back_squat' };
    expect(findExerciseInPlan(plan, loc)?.name).toBe('Присед со штангой');
    const res = replaceExerciseInPlan(plan, loc, { id: 'front_squat', name: 'Фронтальный присед' });
    expect(res.ok).toBe(true);
    expect(res.plan).toBeTruthy();
    expect(JSON.stringify(plan)).toBe(before);
    const ex = res.plan!.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('front_squat');
    expect(ex.name).toBe('Фронтальный присед');
    expect(res.plan!.weeksData[0].sessions[0].exercises[1].id).toBe('clean');
  });
});
