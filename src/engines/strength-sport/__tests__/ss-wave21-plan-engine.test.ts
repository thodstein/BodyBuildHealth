/**
 * ss-wave21-plan-engine.test.ts — волна 21 (ТА/стронг), раунд 21a, движковые фиксы:
 *  - B-7: проекционные mockMeet/strongmanMock «воскресают» после погасания при
 *    обнулённых ПМ и повторном вводе ПМ (якоря mockMeetProjected/strongmanMockProjected);
 *    явная mock-неделя не затронута;
 *  - B-8: buildWarningsStale после ручных правок плана — гейт мезоцикла падает в
 *    fallback на живые validation.warnings; finalize/сборка сбрасывают stale;
 *  - B-6: duplicateWeekInPlan обновляет rationale-номер `🏁 Mock-неделя oldN` → newN;
 *  - B-19: duplicateWeekInPlan предупреждает о неизменной competitionDate;
 *  - F-1: moveWeekInPlan/moveDayInWeek — перестановка с перенумерацией, mock-ссылками,
 *    warning'ами о датах/журнале, no-op на краях, пропуски [1,3,5], immutable;
 *  - B-5: remapLogsAfterWeekShift — сдвиг логов недель > sourceWeek, новые id,
 *    чужие планы/неделя ≤ source не тронуты, конфликт слота → warning без потери данных;
 *  - F-8: phaseTitle в неделе — валидация (не строка / >60), переносится дублем/перестановкой.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan, validateStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { applyMesocycleProgression } from '../strength-sport-mesocycle';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { buildStrongmanMock, isStrongmanMockEventId } from '../strength-sport-sm-mock.engine';
import {
  addExerciseToSession,
  applyExerciseToWeeks,
  duplicateWeekInPlan,
  moveDayInWeek,
  moveWeekInPlan,
} from '../strength-sport-plan-edit.engine';
import { remapLogsAfterWeekShift } from '../strength-sport-log-remap.engine';
import { canonicalPlanLogs } from '../strength-sport-plan-history.engine';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import type { StrengthSportPlan } from '../strength-sport.types';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';

const TA_WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
};

const SM_WM = {
  logPress: 100,
  overheadPress: 70,
  deadlift: 250,
  axleDeadlift: 260,
  yokeWalk: 300,
  farmersWalk: 140,
  atlasStone: 150,
  circusDbPress: 60,
};

// ───────────────────────────── общие фикстуры плана/упражнений ─────────────────────────────

function mkSets(weights: number[], reps: number, rir = 2, pct = 80): any[] {
  return weights.map((w) => ({ weight: w, reps, rir, pct }));
}

function mkExercise(id: string, name: string, workSets: any[], over: Record<string, any> = {}): any {
  const top = workSets.reduce((a, s) => Math.max(a, Number(s.weight) || 0), 0);
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: String(workSets[0]?.reps ?? 1),
    rir: Number(workSets[0]?.rir ?? 2),
    weight: top,
    workSets,
    warmupSets: [],
    ...over,
  };
}

function snatchEx(weight: number): any {
  return mkExercise('snatch', 'Рывок', mkSets([weight, weight], 2, 2, 80), {
    group: 'olympic',
    pattern: 'snatch',
    reps: '2',
    isCompetitionLift: true,
  });
}

function cleanJerkEx(weight: number): any {
  return mkExercise('clean_and_jerk', 'Толчок', mkSets([weight], 2, 2, 80), {
    group: 'olympic',
    pattern: 'clean',
    reps: '2',
    isCompetitionLift: true,
  });
}

function backSquatEx(weight: number): any {
  return mkExercise('back_squat', 'Присед', mkSets([weight, weight], 3, 2, 80), { reps: '3' });
}

function mkSession(week: number, day: number, tag: string, date: string, exercises: any[]): any {
  return { day, week, sessionTag: tag, date, character: 'тяж', exercises };
}

const WEEK_DATES: Array<[string, string]> = [
  ['2026-01-05', '2026-01-07'],
  ['2026-01-12', '2026-01-14'],
  ['2026-01-19', '2026-01-21'],
  ['2026-01-26', '2026-01-28'],
];

function makeEditPlan(weekNums: number[] = [1, 2, 3]): StrengthSportPlan {
  const weeksData = weekNums.map((w, idx) => ({
    week: w,
    phase: 'accumulation',
    deload: false,
    totalSets: 0,
    totalTonnage: 0,
    sessions: [
      mkSession(w, 1, 'snatch_day', WEEK_DATES[idx]?.[0] ?? '2026-02-02', [snatchEx(70 - idx * 4), backSquatEx(120)]),
      mkSession(w, 2, 'strength_day', WEEK_DATES[idx]?.[1] ?? '2026-02-04', [cleanJerkEx(90)]),
    ],
  }));
  return {
    id: 'p-wave21',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test',
    weeksData,
    workMax: { ...TA_WM },
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 2,
      workMax: { ...TA_WM },
    },
  } as any;
}

/** 4 недели, неделя 3 — явная mock-неделя с 3+3 синглами (week 3, mockMeetWeek 3). */
function makeMockWeekPlan(): StrengthSportPlan {
  const plan = makeEditPlan([1, 2, 3, 4]);
  const w3 = plan.weeksData[2];
  w3.sessions[0].sessionTag = 'mock_meet';
  w3.sessions[0].exercises = [
    mkExercise('snatch', 'Рывок', mkSets([70, 75, 80], 1, 1, 90), { reps: '1', sets: 3 }),
    mkExercise('clean_and_jerk', 'Толчок', mkSets([90, 95, 100], 1, 1, 90), { reps: '1', sets: 3 }),
  ];
  plan.mockMeetWeek = 3;
  plan.mockMeet = {
    strategy: 'balanced',
    week: 3,
    snatch: [70, 75, 80],
    cleanJerk: [90, 95, 100],
    total: 180,
    warnings: [],
    note: 'mock',
  };
  plan.rationale = [
    '🏁 Mock-неделя 3: заявки из явной разметки недели (карточка = план: 70/75/80 + 90/95/100)',
    'чужой rationale',
  ];
  return plan;
}

function weekSetsSum(week: any): number {
  let sum = 0;
  for (const s of week.sessions || []) for (const e of s.exercises || []) sum += Math.max(0, Number(e.sets) || 0);
  return sum;
}

// ───────────────────────────── B-7: проекционные mock-карточки ─────────────────────────────

describe('Волна 21 (B-7): проекционная mock-карточка восстанавливается при новом ПМ', () => {
  it('ТА mockMeet: проекция → ПМ=0 → null → ПМ снова валидны → пересобрана от нового attemptMax; цепочка 0→ПМ→0→ПМ', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 4,
      workMax: { ...TA_WM },
      competitionDate: '2026-12-20',
      startDate: '2026-10-25',
      equipment: ['barbell', 'other'],
    } as any);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.week).toBeUndefined();
    expect(plan.mockMeetProjected).toBe(true);
    const before = plan.mockMeet!;

    // Неизменная проекция — та же ссылка.
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBe(before);

    // Обнулили ПМ → карточка честно гаснет, якорь сохраняется.
    plan.workMax = { snatch: 0, cleanJerk: 0 } as any;
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetProjected).toBe(true);
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт к '))).toBe(false);
    // Повторный refresh при нулевых ПМ карточку не создаёт.
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();

    // Вернули ПМ (новее прежних) → проекция пересобрана от нового attemptMax.
    plan.workMax = { ...TA_WM, snatch: 100, cleanJerk: 125 } as any;
    refreshStrengthSportDerived(plan);
    const expected = buildMockMeet(plan.workMax, 'balanced', plan.inputSnapshot?.entryTotalKg)!;
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeetProjected).toBe(true);
    expect(plan.mockMeet!.week).toBeUndefined();
    expect(plan.mockMeet!.snatch).toEqual(expected.snatch);
    expect(plan.mockMeet!.cleanJerk).toEqual(expected.cleanJerk);
    expect(plan.mockMeet!.total).toBe(expected.total);
    expect(plan.mockMeet!.snatch[0]).toBeGreaterThan(before.snatch[0]);
    expect(plan.mockMeetWarnings).toEqual(expected.warnings.length ? expected.warnings : undefined);
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт к 2026-12-20'))).toBe(true);

    // Цепочка повторяется: 0 → ПМ → 0 → ПМ.
    plan.workMax = { snatch: 0, cleanJerk: 0 } as any;
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetProjected).toBe(true);
    plan.workMax = { ...TA_WM, snatch: 90, cleanJerk: 110 } as any;
    refreshStrengthSportDerived(plan);
    const expected2 = buildMockMeet(plan.workMax, 'balanced', plan.inputSnapshot?.entryTotalKg)!;
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeetProjected).toBe(true);
    expect(plan.mockMeet!.snatch).toEqual(expected2.snatch);
    expect(plan.mockMeet!.cleanJerk).toEqual(expected2.cleanJerk);
  });

  it('strongmanMock: проекция → ПМ=0 → null → ПМ снова валидны → пересобрана; якорь strongmanMockProjected', () => {
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 4,
      workMax: { ...SM_WM },
      competitionDate: '2027-01-15',
      equipment: ['barbell', 'other'],
    } as any);
    expect(plan.strongmanMock).toBeTruthy();
    expect(plan.strongmanMock!.week).toBeUndefined();
    expect(plan.strongmanMockProjected).toBe(true);
    const beforeTotal = plan.strongmanMock!.totalLoadKg;
    expect(plan.strongmanMock!.events.length).toBeGreaterThan(0);

    // Обнулили ПМ → карточка гаснет, якорь сохраняется; повторный refresh не создаёт.
    plan.workMax = {} as any;
    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock ?? null).toBeNull();
    expect(plan.strongmanMockProjected).toBe(true);
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт (стронг)'))).toBe(false);
    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock ?? null).toBeNull();

    // Вернули ПМ (×1.2) → проекция пересобрана от нового attemptMax.
    const newWm: Record<string, number> = {};
    for (const [k, v] of Object.entries(SM_WM)) newWm[k] = v * 1.2;
    plan.workMax = { ...SM_WM, ...newWm } as any;
    refreshStrengthSportDerived(plan);
    const after = plan.strongmanMock!;
    expect(after).toBeTruthy();
    expect(plan.strongmanMockProjected).toBe(true);
    expect(after.week).toBeUndefined();
    expect(after.totalLoadKg).toBeGreaterThan(beforeTotal);
    expect(after.events.length).toBeGreaterThan(0);
    // Те же eventIds, что у builder (сессии event_day/overhead_day/deadlift_day).
    const eventIds = [
      ...new Set(
        plan.weeksData
          .flatMap((w) => w.sessions)
          .filter(
            (x) => x.sessionTag === 'event_day' || x.sessionTag === 'overhead_day' || x.sessionTag === 'deadlift_day',
          )
          .flatMap((x) => x.exercises.map((e) => e.id))
          .filter(isStrongmanMockEventId),
      ),
    ];
    const expected = buildStrongmanMock(plan.workMax, eventIds, plan.inputSnapshot?.contestStrategy || 'balanced')!;
    expect(after.events).toEqual(expected.events);
    expect(after.totalLoadKg).toBe(expected.totalLoadKg);
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт (стронг) к 2027-01-15'))).toBe(true);
  });

  it('явная mock-неделя цикла не получает якорь проекции и ведёт себя как раньше', () => {
    const explicit = buildSSCyclePlan(
      SS_TA_COMP_12,
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 12,
        daysPerWeek: 5,
        workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
        equipment: ['barbell', 'other'],
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(explicit.mockMeet).toBeTruthy();
    expect(explicit.mockMeet!.week).toBe(12);
    expect(explicit.mockMeetProjected ?? false).toBe(false);
    refreshStrengthSportDerived(explicit);
    expect(explicit.mockMeet?.week).toBe(12);
    expect(explicit.mockMeetProjected ?? false).toBe(false);
  });
});

// ───────────────────────────── B-8: buildWarningsStale ─────────────────────────────

describe('Волна 21 (B-8): buildWarningsStale после ручных правок', () => {
  const nextInput = { workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 } };

  it('свежий снимок >4 блокирует; ручная правка → stale=true, снимок цел, гейт по живым warnings (≤4 → прогрессия)', () => {
    const plan = makeEditPlan();
    plan.buildWarnings = ['w1', 'w2', 'w3', 'w4', 'w5'];
    expect(plan.buildWarningsStale).toBeUndefined();

    // Свежий план: >4 build-warnings → гейт блокирует (как раньше).
    const freshGate = applyMesocycleProgression(plan, nextInput);
    expect(String(freshGate.mesocycleNote)).toContain('Без прогрессии');

    const res = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'snatch' }, 'all');
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([2, 3]);
    const edited = res.plan!;
    expect(edited.buildWarningsStale).toBe(true);
    // Снимок не затёрт — остаётся для инфо/истории.
    expect(edited.buildWarnings).toEqual(['w1', 'w2', 'w3', 'w4', 'w5']);
    // Живых предупреждений ≤4 → гейт при stale смотрит на них → прогрессия разрешена.
    expect(edited.validation!.warnings.length).toBeLessThanOrEqual(4);
    const afterGate = applyMesocycleProgression(edited, nextInput);
    expect(String(afterGate.mesocycleNote)).toContain('Прогрессия');
    expect(afterGate.workMax.snatch).toBeGreaterThan(80);
  });

  it('stale=true и >4 живых validation.warnings → гейт блокирует', () => {
    const plan = makeEditPlan();
    plan.buildWarnings = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const res = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'snatch' }, 'all');
    const edited = res.plan!;
    expect(edited.buildWarningsStale).toBe(true);
    edited.validation = { ok: true, warnings: ['l1', 'l2', 'l3', 'l4', 'l5'], errors: [] };
    const gate = applyMesocycleProgression(edited, nextInput);
    expect(String(gate.mesocycleNote)).toContain('Без прогрессии');
    expect(gate.workMax.snatch).toBe(80);
  });

  it('addExerciseToSession выставляет stale=true и не затирает снимок buildWarnings', () => {
    const plan = makeEditPlan();
    plan.buildWarnings = ['w1', 'w2'];
    const res = addExerciseToSession(plan, { week: 1, day: 1 } as any, 'ohp');
    expect(res.ok, res.error).toBe(true);
    expect(res.plan!.buildWarningsStale).toBe(true);
    expect(res.plan!.buildWarnings).toEqual(['w1', 'w2']);
    // Вход не мутирован (stale не появился во входе).
    expect((plan as any).buildWarningsStale).toBeUndefined();
  });

  it('finalize сбрасывает stale в undefined и обновляет снимок; builder создаёт свежий план без stale', () => {
    const plan = makeEditPlan();
    plan.buildWarnings = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const res = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'snatch' }, 'all');
    expect(res.plan!.buildWarningsStale).toBe(true);
    const fin = finalizeStrengthSportPlan(JSON.parse(JSON.stringify(res.plan)) as StrengthSportPlan);
    expect(fin.buildWarningsStale).toBeUndefined();
    expect(fin.buildWarnings).toBeDefined();
    expect(fin.buildWarnings!.length).toBeGreaterThan(0);

    const built = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      workMax: { ...TA_WM },
      equipment: ['barbell', 'other'],
      startDate: '2027-01-04',
    } as any);
    expect(built.buildWarningsStale).toBeUndefined();
  });
});

// ───────────────────────────── B-6 / B-19: duplicateWeekInPlan ─────────────────────────────

describe('Волна 21 (B-6): duplicateWeekInPlan обновляет rationale-номер mock-недели', () => {
  it('явная mock-неделя 3, дубль недели 1 → mock переехал на 4, rationale содержит Mock-неделя 4 и не содержит Mock-неделя 3', () => {
    const plan = makeMockWeekPlan();
    const before = JSON.stringify(plan);
    const res = duplicateWeekInPlan(plan, { week: 1 });
    expect(res.ok, res.error).toBe(true);
    const next = res.plan!;
    expect(JSON.stringify(plan)).toBe(before);
    expect(next.mockMeetWeek).toBe(4);
    expect(next.mockMeet?.week).toBe(4);
    expect(next.mockMeet!.snatch).toEqual([70, 75, 80]);
    expect(next.mockMeet!.cleanJerk).toEqual([90, 95, 100]);
    expect(next.rationale.some((r) => r.startsWith('🏁 Mock-неделя 4'))).toBe(true);
    expect(next.rationale.some((r) => r.includes('Mock-неделя 3'))).toBe(false);
    expect(next.rationale).toContain('чужой rationale');
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('дубль недели после mock (source > N) — номер mock-недели и rationale не меняются', () => {
    const plan = makeMockWeekPlan();
    const res = duplicateWeekInPlan(plan, { week: 4 });
    expect(res.ok, res.error).toBe(true);
    const next = res.plan!;
    expect(next.mockMeetWeek).toBe(3);
    expect(next.mockMeet?.week).toBe(3);
    expect(next.rationale.some((r) => r.startsWith('🏁 Mock-неделя 3'))).toBe(true);
    expect(next.rationale.some((r) => r.includes('Mock-неделя 4'))).toBe(false);
  });

  it('стронг: rationale-строка `🏁 Mock-неделя N: симуляция ивентов` также обновляет номер при сдвиге', () => {
    const plan = makeEditPlan([1, 2, 3]);
    plan.mode = 'strongman';
    plan.workMax = { yokeWalk: 220 } as any;
    (plan.inputSnapshot as any).workMax = { yokeWalk: 220 };
    const w2 = plan.weeksData[1];
    w2.sessions[0].sessionTag = 'event_day';
    w2.sessions[0].exercises = [
      mkExercise('yoke_walk', 'Йок', mkSets([200], 1, 2, 80), { pattern: 'carry', reps: '1×20м' }),
    ];
    plan.strongmanMock = {
      strategy: 'balanced',
      week: 2,
      events: [{ id: 'yoke_walk', label: 'Йок', kind: 'carry' }],
      totalLoadKg: 0,
      note: 'mock',
      warnings: [],
    } as any;
    plan.rationale = ['🏁 Mock-неделя 2: симуляция ивентов (Йок) — не IWF 3+3', 'чужой rationale'];

    const res = duplicateWeekInPlan(plan, { week: 1 });
    expect(res.ok, res.error).toBe(true);
    const next = res.plan!;
    expect(next.strongmanMock?.week).toBe(3);
    expect(next.rationale.some((r) => r.startsWith('🏁 Mock-неделя 3: симуляция ивентов'))).toBe(true);
    expect(next.rationale.some((r) => r.includes('Mock-неделя 2'))).toBe(false);
  });
});

describe('Волна 21 (B-19): duplicateWeekInPlan — warning о неизменной дате соревнований', () => {
  it('валидная inputSnapshot.competitionDate → warning про неизменную дату (один раз), дата не меняется', () => {
    const plan = makeEditPlan();
    (plan.inputSnapshot as any).competitionDate = '2026-06-01';
    const res = duplicateWeekInPlan(plan, { week: 1 });
    expect(res.ok, res.error).toBe(true);
    const warn = 'Дата соревнований не изменена при дублировании недели — проверьте календарь.';
    expect(res.warnings.filter((w) => w === warn)).toHaveLength(1);
    expect(res.plan!.inputSnapshot?.competitionDate).toBe('2026-06-01');
  });

  it('без competitionDate (и с невалидной датой) — такого warning нет', () => {
    const without = makeEditPlan();
    const res1 = duplicateWeekInPlan(without, { week: 1 });
    expect(res1.warnings.join(' ')).not.toContain('Дата соревнований не изменена');

    const invalid = makeEditPlan();
    (invalid.inputSnapshot as any).competitionDate = '2026-13-99';
    const res2 = duplicateWeekInPlan(invalid, { week: 1 });
    expect(res2.warnings.join(' ')).not.toContain('Дата соревнований не изменена');
  });
});

// ───────────────────────────── F-1: moveWeekInPlan / moveDayInWeek ─────────────────────────────

describe('Волна 21 (F-1): moveWeekInPlan', () => {
  it('3 недели [A,B,C], mock в B(2): moveWeek(B,-1) → порядок [B,A,C], week 1..3, session.week согласован, mock→1, rationale→1, даты как есть, totals/derived, immutable', () => {
    const plan = makeEditPlan([1, 2, 3]);
    plan.weeksData[1].phaseTitle = 'Блок B';
    // Сделаем неделю 2 явной mock-неделей (3+3 сингла) — применяется и к перенумерации.
    const w2 = plan.weeksData[1];
    w2.sessions[0].sessionTag = 'mock_meet';
    w2.sessions[0].exercises = [
      mkExercise('snatch', 'Рывок', mkSets([70, 75, 80], 1, 1, 90), { reps: '1', sets: 3 }),
      mkExercise('clean_and_jerk', 'Толчок', mkSets([90, 95, 100], 1, 1, 90), { reps: '1', sets: 3 }),
    ];
    plan.mockMeetWeek = 2;
    plan.mockMeet = {
      strategy: 'balanced',
      week: 2,
      snatch: [70, 75, 80],
      cleanJerk: [90, 95, 100],
      total: 180,
      warnings: [],
      note: 'mock',
    };
    plan.rationale = [
      '🏁 Mock-неделя 2: заявки из явной разметки недели (карточка = план: 70/75/80 + 90/95/100)',
      'чужой rationale',
    ];
    plan.buildWarnings = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const before = JSON.stringify(plan);

    const res = moveWeekInPlan(plan, { week: 2, dir: -1 });
    expect(res.ok, res.error).toBe(true);
    expect(JSON.stringify(plan)).toBe(before);
    const next = res.plan!;
    expect(res.changedWeeks).toEqual([1, 2]);
    expect(next.buildWarningsStale).toBe(true);
    expect(next.buildWarnings).toEqual(['w1', 'w2', 'w3', 'w4', 'w5']);

    // Порядок [B,A,C] с прежними номерами по позициям 1,2,3.
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3]);
    for (const w of next.weeksData) {
      for (const s of w.sessions) expect(s.week).toBe(w.week);
    }
    // Контент B (дата 2026-01-12) переехал на неделю 1; дата сохранена как есть.
    expect(next.weeksData[0].sessions[0].date).toBe('2026-01-12');
    expect(next.weeksData[0].phaseTitle).toBe('Блок B');
    expect(next.weeksData[1].sessions[0].date).toBe('2026-01-05');
    expect(next.weeksData[2].sessions[0].date).toBe('2026-01-19');
    expect(next.weeksData[0].totalSets).toBe(weekSetsSum(next.weeksData[0]));
    expect(next.weeksData[1].totalSets).toBe(weekSetsSum(next.weeksData[1]));
    expect(next.weeksData[0].totalSets).toBeGreaterThan(0);

    // Mock-ссылки и rationale-номер переехали вместе с контентом: 2 → 1.
    expect(next.mockMeetWeek).toBe(1);
    expect(next.mockMeet?.week).toBe(1);
    expect(next.mockMeet!.snatch).toEqual([70, 75, 80]);
    expect(next.rationale.some((r) => r.startsWith('🏁 Mock-неделя 1'))).toBe(true);
    expect(next.rationale.some((r) => r.includes('Mock-неделя 2'))).toBe(false);
    expect(next.rationale).toContain('чужой rationale');

    // Warnings о датах и журнале.
    expect(res.warnings.join(' ')).toContain('Даты сессий сохранены как есть при перестановке недель');
    expect(res.warnings.join(' ')).toContain('Записи журнала привязаны к номерам недель');
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('края: первая вверх и последняя вниз — no-op ok:true, changedWeeks [], warning', () => {
    const plan = makeEditPlan([1, 2, 3]);
    const before = JSON.stringify(plan);
    const top = moveWeekInPlan(plan, { week: 1, dir: -1 });
    expect(top.ok).toBe(true);
    expect(top.changedWeeks).toEqual([]);
    expect(top.warnings.join(' ')).toContain('Неделя уже первая');
    expect(JSON.stringify(plan)).toBe(before);
    expect(top.plan!.buildWarningsStale).toBeUndefined();

    const bottom = moveWeekInPlan(plan, { week: 3, dir: 1 });
    expect(bottom.ok).toBe(true);
    expect(bottom.changedWeeks).toEqual([]);
    expect(bottom.warnings.join(' ')).toContain('Неделя уже последняя');
  });

  it('номера не 1..N / с пропусками [1,3,5]: позиции получают [1,3,5] по возрастанию', () => {
    const plan = makeEditPlan([1, 3, 5]);
    const res = moveWeekInPlan(plan, { week: 3, dir: -1 });
    expect(res.ok, res.error).toBe(true);
    const next = res.plan!;
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 3, 5]);
    for (const w of next.weeksData) for (const s of w.sessions) expect(s.week).toBe(w.week);
    // Контент недели 3 (дата 2026-01-12) стал неделей 1; контент недели 1 (2026-01-05) — неделей 3.
    expect(next.weeksData[0].sessions[0].date).toBe('2026-01-12');
    expect(next.weeksData[1].sessions[0].date).toBe('2026-01-05');
    expect(next.weeksData[2].sessions[0].date).toBe('2026-01-19');
    expect(res.changedWeeks).toEqual([1, 3]);
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
  });

  it('дубли номеров недель до перестановки → error без изменения плана', () => {
    const plan = makeEditPlan([1, 3, 3]);
    const before = JSON.stringify(plan);
    const res = moveWeekInPlan(plan, { week: 1, dir: 1 });
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.changedWeeks).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);
  });
});

describe('Волна 21 (F-1): moveDayInWeek', () => {
  it('2 дня [D1,D2] → moveDay(D2,-1) → порядок [D2,D1], day 1,2, session.week=week, даты с сессиями, totals/derived, immutable', () => {
    const plan = makeEditPlan([1, 2, 3]);
    const before = JSON.stringify(plan);
    const w1 = plan.weeksData[0];
    const oldDay2Date = w1.sessions[1].date;
    const oldDay1Date = w1.sessions[0].date;

    const res = moveDayInWeek(plan, { week: 1, day: 2, dir: -1 });
    expect(res.ok, res.error).toBe(true);
    expect(JSON.stringify(plan)).toBe(before);
    const next = res.plan!;
    expect(res.changedWeeks).toEqual([1]);
    expect(next.buildWarningsStale).toBe(true);
    const sessions = next.weeksData[0].sessions;
    expect(sessions.map((s) => s.day)).toEqual([1, 2]);
    expect(sessions.every((s) => s.week === 1)).toBe(true);
    // D2 (strength_day, дата 2026-01-07) стала днём 1; D1 (snatch_day, 2026-01-05) — днём 2.
    expect(sessions[0].date).toBe(oldDay2Date);
    expect(sessions[1].date).toBe(oldDay1Date);
    expect(sessions[0].sessionTag).toBe('strength_day');
    expect(sessions[1].sessionTag).toBe('snatch_day');
    expect(sessions[0].week).toBe(1);
    expect(next.weeksData[0].totalSets).toBe(weekSetsSum(next.weeksData[0]));
    expect(res.warnings.join(' ')).toContain('Даты сессий сохранены как есть');
    expect(res.warnings.join(' ')).toContain('Слоты журнала привязаны к номерам дней');
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
    // Другие недели не тронуты.
    expect(next.weeksData[1].sessions[0].date).toBe('2026-01-12');
  });

  it('края: первый вверх / последний вниз — no-op ok:true, changedWeeks [], warning', () => {
    const plan = makeEditPlan([1, 2, 3]);
    const top = moveDayInWeek(plan, { week: 1, day: 1, dir: -1 });
    expect(top.ok).toBe(true);
    expect(top.changedWeeks).toEqual([]);
    expect(top.warnings.join(' ')).toContain('День уже первый');
    expect(top.plan!.buildWarningsStale).toBeUndefined();
    const bottom = moveDayInWeek(plan, { week: 1, day: 2, dir: 1 });
    expect(bottom.ok).toBe(true);
    expect(bottom.changedWeeks).toEqual([]);
    expect(bottom.warnings.join(' ')).toContain('День уже последний');
  });
});

// ───────────────────────────── B-5: remapLogsAfterWeekShift ─────────────────────────────

function mkLogId(
  planId: string,
  date: string,
  week: number,
  day: number,
  exId: string,
  setIndex: number,
  occurrence?: number,
): string {
  const occ = Number.isFinite(Number(occurrence)) && Number(occurrence) > 0 ? Math.trunc(Number(occurrence)) : 0;
  const exIdInId = occ > 0 ? `${exId}#${occ}` : exId;
  return [planId, date, `w${week}`, `d${day}`, exIdInId, `s${setIndex}`].join('|');
}

function mkLog(over: Record<string, any> = {}): SSessionSetLog {
  const planId = over.planId ?? 'p-remap';
  const date = over.date ?? '2026-01-05';
  const week = over.week ?? 1;
  const day = over.day ?? 1;
  const exerciseId = over.exerciseId ?? 'snatch';
  const setIndex = over.setIndex ?? 0;
  const id = over.id ?? mkLogId(planId, date, week, day, exerciseId, setIndex, over.occurrence);
  return {
    id,
    planId,
    date,
    week,
    day,
    sessionTag: 'snatch_day',
    exerciseId,
    exerciseName: 'Рывок',
    setIndex,
    targetWeightKg: 80,
    targetReps: 2,
    actualWeightKg: 80,
    actualReps: 2,
    missedReps: 0,
    made: true,
    ts: 1_800_000_000_000 + Number(week) * 1000,
    ...over,
  } as SSessionSetLog;
}

describe('Волна 21 (B-5): remapLogsAfterWeekShift', () => {
  it('логи недель 1–4, sourceWeek=1 delta=+1: недели 2–4 → 3–5, id с w3/w4/w5, week 1 и чужие планы не тронуты, вход не мутирован', () => {
    const logs: any[] = [
      mkLog({ week: 1, date: '2026-01-05' }),
      mkLog({ week: 2, date: '2026-01-12' }),
      mkLog({ week: 3, date: '2026-01-19', note: 'заметка', rpe: 8 }),
      mkLog({ week: 4, date: '2026-01-26', occurrence: 1 }),
      mkLog({ planId: 'other-plan', week: 3, date: '2026-01-19' }),
    ];
    const before = JSON.stringify(logs);

    const res = remapLogsAfterWeekShift(logs, { planId: 'p-remap', sourceWeek: 1, delta: 1 });
    expect(JSON.stringify(logs)).toBe(before);
    expect(res.moved).toBe(3);
    expect(res.warnings).toEqual([]);
    expect(res.logs.map((l: any) => l.week)).toEqual([1, 3, 4, 5, 3]);
    // Неделя 1 и чужие планы — те же объекты/поля.
    expect(res.logs[0]).toBe(logs[0]);
    expect(res.logs[4]).toBe(logs[4]);
    expect(res.logs[0].id).toBe(logs[0].id);
    expect(res.logs[4].id).toBe(logs[4].id);
    // Новые id соответствуют новым неделям.
    expect(res.logs[1].id).toContain('|w3|');
    expect(res.logs[2].id).toContain('|w4|');
    expect(res.logs[3].id).toContain('|w5|');
    expect(res.logs[1].id).not.toContain('|w2|');
    // occurrence входит в id суффиксом и сохраняется полем.
    expect(res.logs[3].id).toContain('snatch#1|');
    expect(res.logs[3].occurrence).toBe(1);
    // Прочие поля (ts/note/rpe) сохранены.
    expect(res.logs[2].note).toBe('заметка');
    expect(res.logs[2].rpe).toBe(8);
    expect(res.logs[2].ts).toBe(logs[2].ts);
    expect(res.logs[1].ts).toBe(logs[1].ts);

    // delta по умолчанию = +1.
    const resDefault = remapLogsAfterWeekShift(logs, { planId: 'p-remap', sourceWeek: 1 });
    expect(resDefault.logs.map((l: any) => l.week)).toEqual([1, 3, 4, 5, 3]);

    // canonicalPlanLogs не теряет записи плана после remap.
    const plan = { id: 'p-remap' } as StrengthSportPlan;
    const canon = canonicalPlanLogs(plan, res.logs as any);
    expect(canon.map((l: any) => l.week)).toEqual([1, 3, 4, 5]);
  });

  it('конфликт слота (delta=-1: week 2 → week 1, где уже есть запись): warning, обе записи в logs, canonical выбирает одну', () => {
    const c1 = mkLog({ week: 1, date: '2026-01-05' });
    const c2 = mkLog({ week: 2, date: '2026-01-12' });
    const before = JSON.stringify([c1, c2]);
    const res = remapLogsAfterWeekShift([c1, c2], { planId: 'p-remap', sourceWeek: 1, delta: -1 });
    expect(JSON.stringify([c1, c2])).toBe(before);
    expect(res.moved).toBe(1);
    expect(res.logs).toHaveLength(2);
    expect(res.logs.map((l: any) => l.week)).toEqual([1, 1]);
    expect(res.warnings.join(' ')).toContain('есть записи с совпавшим слотом — проверьте журнал');
    const canon = canonicalPlanLogs({ id: 'p-remap' } as any, res.logs as any);
    expect(canon).toHaveLength(1);
  });

  it('аномалии: невалидная неделя записи не переносится + warning; невалидные аргументы → без изменений + warning', () => {
    const badWeek = mkLog({ week: 2 }) as any;
    badWeek.week = 'abc';
    const good = mkLog({ week: 2, date: '2026-01-12' });
    const res = remapLogsAfterWeekShift([badWeek, good], { planId: 'p-remap', sourceWeek: 1, delta: 1 });
    expect(res.moved).toBe(1);
    expect(res.logs[0]).toBe(badWeek);
    expect(res.logs[1].week).toBe(3);
    expect(res.warnings.join(' ')).toContain('некорректной неделей');

    const invalid = remapLogsAfterWeekShift([good], { planId: 'p-remap', sourceWeek: NaN, delta: 1 });
    expect(invalid.moved).toBe(0);
    expect(invalid.logs[0]).toBe(good);
    expect(invalid.warnings.length).toBeGreaterThan(0);
    const inputBefore = JSON.stringify(good);
    remapLogsAfterWeekShift([good], { planId: 'p-remap', sourceWeek: 1, delta: 1 });
    expect(JSON.stringify(good)).toBe(inputBefore);
  });
});

// ───────────────────────────── F-8: phaseTitle ─────────────────────────────

describe('Волна 21 (F-8): phaseTitle — валидация и перенос копией/перестановкой', () => {
  it('валидный phaseTitle (≤60) — без warnings/errors; длинный и нестроковый — ожидаемые warnings', () => {
    const plan = makeEditPlan();
    plan.weeksData[0].phaseTitle = 'Скоростной блок';
    plan.weeksData[1].phaseTitle = 'x'.repeat(60);
    plan.weeksData[2].phaseTitle = '   ';
    const ok = validateStrengthSportPlan(plan);
    expect(ok.errors).toEqual([]);
    expect(ok.warnings.some((w) => w.includes('phaseTitle'))).toBe(false);

    plan.weeksData[0].phaseTitle = 'x'.repeat(61);
    plan.weeksData[1].phaseTitle = 123 as any;
    const bad = validateStrengthSportPlan(plan);
    expect(bad.errors).toEqual([]);
    expect(bad.warnings.some((w) => w.includes('phaseTitle длиннее 60 символов'))).toBe(true);
    expect(bad.warnings.some((w) => w.includes('phaseTitle не строка'))).toBe(true);
  });

  it('duplicateWeekInPlan сохраняет phaseTitle исходной недели в копии', () => {
    const plan = makeEditPlan();
    plan.weeksData[0].phaseTitle = 'Блок базы';
    const res = duplicateWeekInPlan(plan, { week: 1 });
    expect(res.ok, res.error).toBe(true);
    expect(res.plan!.weeksData[1].phaseTitle).toBe('Блок базы');
    expect(res.plan!.weeksData[0].phaseTitle).toBe('Блок базы');
  });
});
