/**
 * ss-wave21-supersets.test.ts — волна 21 (F-7): суперсеты упражнений сессии.
 *  - normalizeSupersetGroup/sessionSupersetMembers/supersetGroupOrder/supersetGroupLabel
 *    (A/B/…, порядок первых вхождений, idx≥26 → A1);
 *  - linkSupersetWithNext: пара → sg1, добавление в существующую группу, лимит 4,
 *    no-op «Уже в одном суперсете», error «в другом суперсете», последнее без группы,
 *    occurrence-дубль, новый id sg2 при существующем sg1, immutable + buildWarningsStale,
 *    validation пересчитана, totals не меняются;
 *  - unlinkSuperset: снятие у выбранного, при остатке 1 снимается и у него, при ≥2
 *    группа остаётся, no-op для не-группы;
 *  - валидация: 2–4 ок, 1 → warning, >4 → warning, нестрока → warning, пустая строка — игнор;
 *  - copyExerciseToSession снимает supersetGroup + warning;
 *  - duplicateWeekInPlan/duplicateDayInPlan сохраняют группы, applyExerciseToWeeks переносит поле;
 *  - JSON export/import сохраняет поле; печать помечает «⛓ суперсет A», CSV 16 колонок без маркера.
 */
import { describe, expect, it } from 'vitest';
import {
  SUPERSET_MAX_MEMBERS,
  SUPERSET_MIN_MEMBERS,
  linkSupersetWithNext,
  normalizeSupersetGroup,
  sessionSupersetMembers,
  supersetGroupLabel,
  supersetGroupOrder,
  unlinkSuperset,
} from '../strength-sport-supersets.engine';
import {
  applyExerciseToWeeks,
  copyExerciseToSession,
  duplicateDayInPlan,
  duplicateWeekInPlan,
} from '../strength-sport-plan-edit.engine';
import { recomputeWeekTotals } from '../strength-sport-aggregates';
import { checkStrengthSportPlanLive } from '../strength-sport-plan-validate.engine';
import { validateStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthCsv, buildStrengthPrintHtml, strengthExportRows } from '../strength-sport-export';
import { exportPlanJson, importPlanJson } from '../strength-sport-plan-io.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const WORK_MAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function mkEx(id: string, name: string, over: Record<string, any> = {}): any {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: 1,
    reps: '2',
    rir: 2,
    weight: 80,
    workSets: [{ weight: 80, reps: 2, rir: 2, pct: 80 }],
    warmupSets: [],
    ...over,
  };
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** План: недели 1..weekCount; day1 недели 1 — переданные упражнения, остальное — простые упражнения без групп. */
function makePlan(id = 'p-w21-supersets', day1Exercises?: any[], opts: { weekCount?: number } = {}): StrengthSportPlan {
  const weekCount = opts.weekCount ?? 3;
  const day1 = day1Exercises ?? [mkEx('snatch', 'Рывок'), mkEx('back_squat', 'Присед')];
  const weeksData = Array.from({ length: weekCount }, (_, i) => {
    const n = i + 1;
    const d1 =
      n === 1 ? cloneJson(day1) : [mkEx('snatch', `Рывок W${n}`), mkEx('back_squat', `Присед W${n}`, { weight: 100 })];
    return {
      week: n,
      phase: 'accumulation',
      deload: false,
      totalSets: 0,
      totalTonnage: 0,
      sessions: [
        {
          day: 1,
          week: n,
          sessionTag: 'snatch_day',
          character: 'тяж',
          exercises: d1,
        },
        {
          day: 2,
          week: n,
          sessionTag: 'strength_day',
          character: 'тяж',
          exercises: [mkEx('clean_and_jerk', `Толчок W${n}`, { group: 'olympic', pattern: 'clean' })],
        },
      ],
    };
  });
  const plan = {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test',
    weeksData,
    workMax: { ...WORK_MAX },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 2,
      workMax: { ...WORK_MAX },
    },
  } as any;
  for (const wk of plan.weeksData) recomputeWeekTotals(wk);
  return plan as StrengthSportPlan;
}

function sessionOf(plan: StrengthSportPlan, wi = 0, si = 0) {
  return plan.weeksData[wi].sessions[si];
}

function supersetWarnings(plan: StrengthSportPlan): string[] {
  return checkStrengthSportPlanLive(plan).warnings.filter((w) => w.includes('суперсет') || w.includes('supersetGroup'));
}

describe('Волна 21 (F-7): normalize / порядок / метки групп', () => {
  it('normalizeSupersetGroup: trim, пустое/нестрока → null', () => {
    expect(normalizeSupersetGroup('  sg1 ')).toBe('sg1');
    expect(normalizeSupersetGroup('sg2')).toBe('sg2');
    expect(normalizeSupersetGroup('')).toBeNull();
    expect(normalizeSupersetGroup('   \t ')).toBeNull();
    expect(normalizeSupersetGroup(null)).toBeNull();
    expect(normalizeSupersetGroup(undefined)).toBeNull();
    expect(normalizeSupersetGroup(5)).toBeNull();
    expect(normalizeSupersetGroup({})).toBeNull();
  });

  it('supersetGroupOrder/label/members: порядок первых вхождений, trim, пустые игнорируются', () => {
    const plan = makePlan('p-order', [mkEx('a', 'A'), mkEx('b', 'B'), mkEx('c', 'C'), mkEx('d', 'D'), mkEx('e', 'E')]);
    const sess = sessionOf(plan);
    sess.exercises[0].supersetGroup = 'sg2';
    sess.exercises[1].supersetGroup = ' sg1 ';
    sess.exercises[2].supersetGroup = 'sg2';
    sess.exercises[3].supersetGroup = 'sg1';
    sess.exercises[4].supersetGroup = '   ';

    const order = supersetGroupOrder(sess);
    expect(order.map((x) => x.group)).toEqual(['sg2', 'sg1']);
    expect(order.map((x) => x.label)).toEqual(['A', 'B']);
    expect(order[0].members.map((e) => e.id)).toEqual(['a', 'c']);
    expect(order[1].members.map((e) => e.id)).toEqual(['b', 'd']);
    expect(order[0].firstIndex).toBe(0);
    expect(order[1].firstIndex).toBe(1);

    expect(supersetGroupLabel(sess, 'sg2')).toBe('A');
    expect(supersetGroupLabel(sess, ' sg1 ')).toBe('B');
    expect(supersetGroupLabel(sess, 'nope')).toBe('');
    expect(supersetGroupLabel(sess, '')).toBe('');
    expect(supersetGroupLabel(null, 'sg1')).toBe('');

    expect(sessionSupersetMembers(sess, 'sg1').map((e) => e.id)).toEqual(['b', 'd']);
    expect(sessionSupersetMembers(sess, 'sg2').map((e) => e.id)).toEqual(['a', 'c']);
    expect(sessionSupersetMembers(sess, '')).toEqual([]);
    expect(sessionSupersetMembers(sess, 'nope')).toEqual([]);
  });

  it('метки после Z детерминированы: 27-я группа → A1', () => {
    const plan = makePlan(
      'p-labels-27',
      Array.from({ length: 27 }, (_, i) => mkEx(`ex${i}`, `Упр ${i}`)),
    );
    const sess = sessionOf(plan);
    sess.exercises.forEach((ex, i) => {
      ex.supersetGroup = `g${i}`;
    });
    const labels = supersetGroupOrder(sess).map((x) => x.label);
    expect(labels[0]).toBe('A');
    expect(labels[25]).toBe('Z');
    expect(labels[26]).toBe('A1');
    expect(supersetGroupLabel(sess, 'g26')).toBe('A1');
  });
});

describe('Волна 21 (F-7): linkSupersetWithNext', () => {
  it('два соседних без групп → оба sg1, changedWeeks [week], buildWarningsStale, immutable, totals не меняются', () => {
    const plan = makePlan('p-link-basic');
    const before = JSON.stringify(plan);
    const totalsBefore = {
      sets: plan.weeksData[0].totalSets,
      tonnage: plan.weeksData[0].totalTonnage,
    };

    const res = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'snatch' });
    expect(res.ok, res.error).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);
    expect('supersetGroup' in plan.weeksData[0].sessions[0].exercises[0]).toBe(false);

    const next = res.plan!;
    expect(next).not.toBe(plan);
    expect(next.weeksData[0]).not.toBe(plan.weeksData[0]);
    expect(next.weeksData[0].sessions[0].exercises).not.toBe(plan.weeksData[0].sessions[0].exercises);
    const exs = next.weeksData[0].sessions[0].exercises;
    expect(exs[0].supersetGroup).toBe('sg1');
    expect(exs[1].supersetGroup).toBe('sg1');
    expect(exs[0].id).toBe('snatch');
    expect(exs[1].id).toBe('back_squat');
    // Другая неделя/сессия не затронуты.
    expect(next.weeksData[1].sessions[0].exercises[0].supersetGroup).toBeUndefined();
    expect(next.weeksData[0].sessions[1].exercises[0].supersetGroup).toBeUndefined();
    // Totals не зависят от суперсетов.
    expect(next.weeksData[0].totalSets).toBe(totalsBefore.sets);
    expect(next.weeksData[0].totalTonnage).toBe(totalsBefore.tonnage);
    expect(next.buildWarningsStale).toBe(true);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(supersetGroupLabel(next.weeksData[0].sessions[0], 'sg1')).toBe('A');
    expect(supersetWarnings(next)).toEqual([]);
  });

  it('третий рядом добавляется в существующую группу; 5-й → error максимум 4 (SUPERSET_MAX_MEMBERS)', () => {
    expect(SUPERSET_MIN_MEMBERS).toBe(2);
    expect(SUPERSET_MAX_MEMBERS).toBe(4);
    let plan = makePlan('p-link-grow', [
      mkEx('e1', 'E1'),
      mkEx('e2', 'E2'),
      mkEx('e3', 'E3'),
      mkEx('e4', 'E4'),
      mkEx('e5', 'E5'),
    ]);
    const r1 = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'e1' });
    expect(r1.ok, r1.error).toBe(true);
    plan = r1.plan!;
    expect(sessionOf(plan).exercises[0].supersetGroup).toBe('sg1');
    expect(sessionOf(plan).exercises[1].supersetGroup).toBe('sg1');

    const r2 = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'e2' });
    expect(r2.ok, r2.error).toBe(true);
    if (!r2.ok) return;
    expect(r2.changedWeeks).toEqual([1]);
    expect(r2.plan!.buildWarningsStale).toBe(true);
    plan = r2.plan!;
    expect(
      sessionOf(plan)
        .exercises.slice(0, 3)
        .map((e) => e.supersetGroup),
    ).toEqual(['sg1', 'sg1', 'sg1']);
    expect(sessionOf(plan).exercises[3].supersetGroup).toBeUndefined();

    const r3 = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'e3' });
    expect(r3.ok, r3.error).toBe(true);
    if (!r3.ok) return;
    plan = r3.plan!;
    expect(
      sessionOf(plan)
        .exercises.slice(0, 4)
        .map((e) => e.supersetGroup),
    ).toEqual(['sg1', 'sg1', 'sg1', 'sg1']);

    const before = JSON.stringify(plan);
    const r4 = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'e4' });
    expect(r4.ok).toBe(false);
    expect(r4.plan).toBeUndefined();
    expect(r4.error).toBe('В суперсете уже максимум 4 упражнения');
    expect(r4.changedWeeks).toEqual([]);
    expect(r4.warnings).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('оба уже в одной группе → no-op ok:true, changedWeeks [], warning «Уже в одном суперсете», снимок не трогается', () => {
    const base = makePlan('p-link-noop');
    const linked = linkSupersetWithNext(base, { week: 1, day: 1, exerciseId: 'snatch' }).plan!;
    const before = JSON.stringify(linked);
    const staleBefore = linked.buildWarningsStale;

    const res = linkSupersetWithNext(linked, { week: 1, day: 1, exerciseId: 'snatch' });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([]);
    expect(res.warnings).toEqual(['Уже в одном суперсете']);
    expect(res.plan).toEqual(linked);
    expect(res.plan).not.toBe(linked);
    expect(JSON.stringify(linked)).toBe(before);
    expect(res.plan!.buildWarningsStale).toBe(staleBefore);
  });

  it('следующее уже в другом суперсете (у текущего нет группы или другая) → error, без объединения', () => {
    const planA = makePlan('p-link-other-a', [
      mkEx('e1', 'E1'),
      mkEx('e2', 'E2', { supersetGroup: 'sg2' }),
      mkEx('e3', 'E3', { supersetGroup: 'sg2' }),
    ]);
    const beforeA = JSON.stringify(planA);
    const a = linkSupersetWithNext(planA, { week: 1, day: 1, exerciseId: 'e1' });
    expect(a.ok).toBe(false);
    expect(a.plan).toBeUndefined();
    expect(a.error).toBe('Следующее упражнение уже в другом суперсете');
    expect(a.changedWeeks).toEqual([]);
    expect(JSON.stringify(planA)).toBe(beforeA);

    const planB = makePlan('p-link-other-b', [
      mkEx('e1', 'E1', { supersetGroup: 'sg1' }),
      mkEx('e2', 'E2', { supersetGroup: 'sg2' }),
      mkEx('e3', 'E3', { supersetGroup: 'sg2' }),
    ]);
    const b = linkSupersetWithNext(planB, { week: 1, day: 1, exerciseId: 'e1' });
    expect(b.ok).toBe(false);
    expect(b.error).toBe('Следующее упражнение уже в другом суперсете');
  });

  it('последнее упражнение сессии без следующего → error', () => {
    const plan = makePlan('p-link-last');
    const before = JSON.stringify(plan);
    const res = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'back_squat' });
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.error).toBe('Нет следующего упражнения для суперсета');
    expect(res.changedWeeks).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);

    // Сессия из одного упражнения (день 2) — тоже нет следующего.
    const single = linkSupersetWithNext(plan, { week: 1, day: 2, exerciseId: 'clean_and_jerk' });
    expect(single.ok).toBe(false);
    expect(single.error).toBe('Нет следующего упражнения для суперсета');
  });

  it('occurrence-дубль: link второго вхождения; без occurrence — неоднозначно; вне диапазона — not found', () => {
    const plan = makePlan('p-link-occ', [
      mkEx('snatch', 'Рывок A'),
      mkEx('back_squat', 'Присед'),
      mkEx('snatch', 'Рывок B'),
      mkEx('deadlift', 'Тяга'),
    ]);
    const before = JSON.stringify(plan);

    const ambiguous = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'snatch' });
    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.error).toContain('неоднозначна');

    const oob = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'snatch', occurrence: 2 });
    expect(oob.ok).toBe(false);
    expect(oob.error).toContain('не найдены');

    const res = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'snatch', occurrence: 1 });
    expect(res.ok, res.error).toBe(true);
    const exs = sessionOf(res.plan!).exercises;
    expect(exs[0].supersetGroup).toBeUndefined();
    expect(exs[1].supersetGroup).toBeUndefined();
    expect(exs[2].supersetGroup).toBe('sg1');
    expect(exs[3].supersetGroup).toBe('sg1');
    expect(JSON.stringify(plan)).toBe(before);

    const notFound = linkSupersetWithNext(plan, { week: 9, day: 1, exerciseId: 'snatch', occurrence: 0 });
    expect(notFound.ok).toBe(false);
    expect(notFound.error).toContain('не найдены');
  });

  it('новый id: sg2 при существующем sg1; sg1 при нестандартном id', () => {
    const plan = makePlan('p-link-new-id', [
      mkEx('e1', 'E1', { supersetGroup: 'sg1' }),
      mkEx('e2', 'E2', { supersetGroup: 'sg1' }),
      mkEx('e3', 'E3'),
      mkEx('e4', 'E4'),
    ]);
    const res = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'e3' });
    expect(res.ok, res.error).toBe(true);
    const exs = sessionOf(res.plan!).exercises;
    expect(exs[2].supersetGroup).toBe('sg2');
    expect(exs[3].supersetGroup).toBe('sg2');
    expect(supersetGroupLabel(sessionOf(res.plan!), 'sg1')).toBe('A');
    expect(supersetGroupLabel(sessionOf(res.plan!), 'sg2')).toBe('B');

    const planCustom = makePlan('p-link-custom-id', [
      mkEx('e1', 'E1', { supersetGroup: 'custom' }),
      mkEx('e2', 'E2', { supersetGroup: 'custom' }),
      mkEx('e3', 'E3'),
      mkEx('e4', 'E4'),
    ]);
    const resCustom = linkSupersetWithNext(planCustom, { week: 1, day: 1, exerciseId: 'e3' });
    expect(resCustom.ok, resCustom.error).toBe(true);
    const customExs = sessionOf(resCustom.plan!).exercises;
    expect(customExs[2].supersetGroup).toBe('sg1');
    expect(customExs[3].supersetGroup).toBe('sg1');
  });
});

describe('Волна 21 (F-7): unlinkSuperset', () => {
  it('снятие у выбранного из группы из 3: остальные 2 остаются в группе; immutable/buildWarningsStale', () => {
    const plan = makePlan('p-unlink-3', [
      mkEx('e1', 'E1', { supersetGroup: 'sg1' }),
      mkEx('e2', 'E2', { supersetGroup: 'sg1' }),
      mkEx('e3', 'E3', { supersetGroup: 'sg1' }),
      mkEx('e4', 'E4'),
    ]);
    const before = JSON.stringify(plan);
    const res = unlinkSuperset(plan, { week: 1, day: 1, exerciseId: 'e2' });
    expect(res.ok, res.error).toBe(true);
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);
    const exs = sessionOf(res.plan!).exercises;
    expect('supersetGroup' in exs[1]).toBe(false);
    expect(exs[1].supersetGroup).toBeUndefined();
    expect(exs[0].supersetGroup).toBe('sg1');
    expect(exs[2].supersetGroup).toBe('sg1');
    expect(exs[3].supersetGroup).toBeUndefined();
    expect(res.plan!.buildWarningsStale).toBe(true);
    expect(res.plan!.validation).toEqual(validateStrengthSportPlan(res.plan!));
    expect(supersetWarnings(res.plan!)).toEqual([]);
  });

  it('при остатке ровно 1 участника группа снимается и у него (группа из 1 не остаётся)', () => {
    const plan = makePlan('p-unlink-2', [
      mkEx('snatch', 'Рывок', { supersetGroup: 'sg1' }),
      mkEx('back_squat', 'Присед', { supersetGroup: 'sg1' }),
      mkEx('deadlift', 'Тяга'),
    ]);
    const res = unlinkSuperset(plan, { week: 1, day: 1, exerciseId: 'snatch' });
    expect(res.ok, res.error).toBe(true);
    expect(res.changedWeeks).toEqual([1]);
    const exs = sessionOf(res.plan!).exercises;
    expect('supersetGroup' in exs[0]).toBe(false);
    expect('supersetGroup' in exs[1]).toBe(false);
    expect(exs[1].supersetGroup).toBeUndefined();
    expect(exs[2].supersetGroup).toBeUndefined();
    expect(supersetWarnings(res.plan!)).toEqual([]);
  });

  it('упражнение не в группе → no-op ok:true, changedWeeks [], warning; неоднозначный дубль → error', () => {
    const plan = makePlan('p-unlink-noop');
    const before = JSON.stringify(plan);
    const res = unlinkSuperset(plan, { week: 1, day: 1, exerciseId: 'snatch' });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([]);
    expect(res.warnings).toEqual(['Упражнение не в суперсете']);
    expect(res.plan).toEqual(plan);
    expect(res.plan).not.toBe(plan);
    expect(JSON.stringify(plan)).toBe(before);

    const dupPlan = makePlan('p-unlink-dup', [
      mkEx('snatch', 'Рывок A', { supersetGroup: 'sg1' }),
      mkEx('snatch', 'Рывок B', { supersetGroup: 'sg1' }),
    ]);
    const ambiguous = unlinkSuperset(dupPlan, { week: 1, day: 1, exerciseId: 'snatch' });
    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.error).toContain('неоднозначна');
  });
});

describe('Волна 21 (F-7): валидация групп', () => {
  it('валидный суперсет 2–4 — без новых warnings; пустая/пробельная строка игнорируется', () => {
    const plan = makePlan('p-valid-4', [mkEx('e1', 'E1'), mkEx('e2', 'E2'), mkEx('e3', 'E3'), mkEx('e4', 'E4')]);
    const exs = sessionOf(plan).exercises;
    exs[0].supersetGroup = 'sg1';
    exs[1].supersetGroup = 'sg1';
    exs[2].supersetGroup = 'sg1';
    exs[3].supersetGroup = 'sg1';
    const live = checkStrengthSportPlanLive(plan);
    expect(live.errors).toEqual([]);
    expect(supersetWarnings(plan)).toEqual([]);

    const plan2 = makePlan('p-valid-2');
    sessionOf(plan2).exercises[0].supersetGroup = 'sg1';
    sessionOf(plan2).exercises[1].supersetGroup = 'sg1';
    expect(supersetWarnings(plan2)).toEqual([]);

    const blank = makePlan('p-blank');
    (sessionOf(blank).exercises[0] as any).supersetGroup = '   ';
    (sessionOf(blank).exercises[1] as any).supersetGroup = '';
    expect(supersetWarnings(blank)).toEqual([]);
  });

  it('группа из 1 участника → warning «содержит менее 2 упражнений» (метка + id)', () => {
    const plan = makePlan('p-single');
    sessionOf(plan).exercises[0].supersetGroup = '  sg7 ';
    const warnings = checkStrengthSportPlanLive(plan).warnings;
    expect(warnings.some((w) => w.includes('Нед 1, день 1: суперсет A') && w.includes('sg7'))).toBe(true);
    expect(warnings.some((w) => w.includes('содержит менее 2 упражнений'))).toBe(true);
  });

  it('группа > 4 участников → warning «содержит больше 4 упражнений» (warning, не error)', () => {
    const plan = makePlan('p-big-5', [
      mkEx('e1', 'E1'),
      mkEx('e2', 'E2'),
      mkEx('e3', 'E3'),
      mkEx('e4', 'E4'),
      mkEx('e5', 'E5'),
    ]);
    for (const ex of sessionOf(plan).exercises) ex.supersetGroup = 'sg1';
    const live = checkStrengthSportPlanLive(plan);
    expect(live.errors).toEqual([]);
    expect(live.ok).toBe(true);
    expect(live.warnings.some((w) => w.includes('содержит больше 4 упражнений'))).toBe(true);
  });

  it('нестроковое supersetGroup → warning «supersetGroup не строка»', () => {
    const plan = makePlan('p-nonstring');
    (sessionOf(plan).exercises[0] as any).supersetGroup = 123;
    const warnings = checkStrengthSportPlanLive(plan).warnings;
    expect(warnings.some((w) => w.includes('Нед 1, день 1: supersetGroup не строка'))).toBe(true);
  });
});

describe('Волна 21 (F-7): копии/дубли/apply/JSON/экспорт', () => {
  it('copyExerciseToSession снимает supersetGroup у копии в другую сессию + warning; источник не тронут', () => {
    const plan = makePlan('p-copy-super');
    sessionOf(plan).exercises[0].supersetGroup = 'sg1';
    sessionOf(plan).exercises[1].supersetGroup = 'sg1';
    const before = JSON.stringify(plan);

    const res = copyExerciseToSession(plan, { week: 1, day: 1, exerciseId: 'snatch' }, { week: 2, day: 2 });
    expect(res.ok, res.error).toBe(true);
    expect(res.changedWeeks).toEqual([2]);
    expect(res.warnings).toContain('Суперсет не копируется между сессиями');
    expect(JSON.stringify(plan)).toBe(before);

    const copied = res.plan!.weeksData[1].sessions[1].exercises.slice(-1)[0];
    expect(copied.id).toBe('snatch');
    expect('supersetGroup' in copied).toBe(false);
    expect(copied.supersetGroup).toBeUndefined();
    // Исходная сессия и её группа не изменились.
    expect(res.plan!.weeksData[0].sessions[0].exercises[0].supersetGroup).toBe('sg1');
    expect(res.plan!.weeksData[0].sessions[0].exercises[1].supersetGroup).toBe('sg1');
    expect(res.plan!.weeksData[1].sessions[1].exercises.slice(-1)[0]).not.toBe(
      plan.weeksData[0].sessions[0].exercises[0],
    );

    // Без группы — прежний набор warnings (суперсет-warning не добавляется).
    const plain = copyExerciseToSession(
      makePlan('p-copy-plain'),
      { week: 1, day: 1, exerciseId: 'snatch' },
      { week: 2, day: 2 },
    );
    expect(plain.ok, plain.error).toBe(true);
    expect(plain.warnings).toEqual([]);

    // Пустая/пробельная строка группы — поле снимается молча (не группа).
    const blankPlan = makePlan('p-copy-blank');
    (sessionOf(blankPlan).exercises[0] as any).supersetGroup = '   ';
    const blank = copyExerciseToSession(blankPlan, { week: 1, day: 1, exerciseId: 'snatch' }, { week: 2, day: 2 });
    expect(blank.ok, blank.error).toBe(true);
    expect(blank.warnings).toEqual([]);
    const blankCopied = blank.plan!.weeksData[1].sessions[1].exercises.slice(-1)[0];
    expect('supersetGroup' in blankCopied).toBe(false);
  });

  it('duplicateWeekInPlan/duplicateDayInPlan сохраняют группы; applyExerciseToWeeks переносит поле', () => {
    const plan = makePlan('p-dup-super');
    sessionOf(plan).exercises[0].supersetGroup = 'sg1';
    sessionOf(plan).exercises[1].supersetGroup = 'sg1';

    const dupWeek = duplicateWeekInPlan(plan, { week: 1 });
    expect(dupWeek.ok, dupWeek.error).toBe(true);
    const copiedWeek = dupWeek.plan!.weeksData[1];
    expect(copiedWeek.sessions[0].exercises.map((e) => e.supersetGroup)).toEqual(['sg1', 'sg1']);
    expect(dupWeek.plan!.weeksData[0].sessions[0].exercises.map((e) => e.supersetGroup)).toEqual(['sg1', 'sg1']);

    const dupDay = duplicateDayInPlan(plan, { week: 1, day: 1 });
    expect(dupDay.ok, dupDay.error).toBe(true);
    const weekSessions = dupDay.plan!.weeksData[0].sessions;
    const copiedSession = weekSessions[weekSessions.length - 1];
    expect(copiedSession.day).toBe(3);
    expect(copiedSession.exercises.map((e) => e.supersetGroup)).toEqual(['sg1', 'sg1']);

    const applied = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'snatch' }, 'all');
    expect(applied.ok, applied.error).toBe(true);
    expect(applied.changedWeeks).toEqual([2, 3]);
    for (const wi of [0, 1, 2]) {
      const ex = applied.plan!.weeksData[wi].sessions[0].exercises[0];
      expect(ex.id).toBe('snatch');
      expect(ex.supersetGroup).toBe('sg1');
    }
    // Поле не влияет на totals целевых недель.
    for (const wi of [0, 1, 2]) {
      expect(applied.plan!.weeksData[wi].totalSets).toBe(plan.weeksData[wi].totalSets);
      expect(applied.plan!.weeksData[wi].totalTonnage).toBe(plan.weeksData[wi].totalTonnage);
    }
  });

  it('JSON export/import сохраняет supersetGroup; метка группы A восстанавливается', () => {
    const linked = linkSupersetWithNext(makePlan('p-json-super'), {
      week: 1,
      day: 1,
      exerciseId: 'snatch',
    }).plan!;
    const raw = exportPlanJson(linked);
    expect(raw).toContain('"supersetGroup": "sg1"');
    const imported = importPlanJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      const sess = imported.plan.weeksData[0].sessions[0];
      expect(sess.exercises.map((e) => e.supersetGroup)).toEqual(['sg1', 'sg1']);
      expect(supersetGroupLabel(sess, 'sg1')).toBe('A');
      expect(imported.plan.weeksData[1].sessions[0].exercises[0].supersetGroup).toBeUndefined();
    }
  });

  it('печать помечает «⛓ суперсет A», CSV (16 колонок) и XLSX-строки без маркера; без поля разметка прежняя', () => {
    const plan = makePlan('p-print-super');
    const baseHtml = buildStrengthPrintHtml(plan);
    expect(baseHtml).not.toContain('⛓ суперсет');
    expect(strengthExportRows(plan)[0].supersetLabel).toBeUndefined();

    const linked = linkSupersetWithNext(plan, { week: 1, day: 1, exerciseId: 'snatch' }).plan!;
    const html = buildStrengthPrintHtml(linked);
    expect(html).toContain('⛓ суперсет A');
    const rows = strengthExportRows(linked);
    expect(rows[0].supersetLabel).toBe('A');
    expect(rows[1].supersetLabel).toBe('A');
    expect(rows[2].supersetLabel).toBeUndefined();
    const csv = buildStrengthCsv(linked);
    expect(csv).not.toContain('⛓');
    expect(csv.split('\n')[0].split(';')).toHaveLength(16);
  });
});
