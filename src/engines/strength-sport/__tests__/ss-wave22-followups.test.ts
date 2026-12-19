/**
 * ss-wave22-followups.test.ts — волна 22: финальные follow-up ТА/стронг-планировщика.
 *  - F-5 residual: единая политика event-тоннажа (event-сеты с distanceM/timeCapS>0 дают
 *    0 силового тоннажа) в фолбэке импорта JSON/CSV (sumWeekTonnage/importPlanCsv),
 *    сводке библиотеки compareSSPlans (totalTonnageKg) и аудите плана ТА (auditTAPlan);
 *    сеты/повторения/покрытие фаз не меняются; обычные планы без event — прежние значения;
 *  - B-7: пользовательские параметры проекционных mock-карточек (TA note/strategy/entryTotalKg,
 *    strongman note/strategy/eventIds) сохраняются в *ProjectedMeta при погасании и
 *    пересборке, приоритетнее inputSnapshot; явная mock-неделя meta не создаёт/не меняет;
 *    JSON export/import (kg/lb) и storage migratePlan поля не теряют.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { buildStrongmanMock, isStrongmanMockEventId } from '../strength-sport-sm-mock.engine';
import { auditTAPlan } from '../strength-sport-ta-plan-audit.engine';
import { compareSSPlans } from '../strength-sport-plan-library.engine';
import { recomputeWeekTotals } from '../strength-sport-aggregates';
import { KG_PER_LB, exportPlanJson, importPlanCsv, importPlanJson } from '../strength-sport-plan-io.engine';
import { loadStrengthSportPlan, saveStrengthSportPlan } from '../strength-sport-storage';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import { SS_SM_PEAK_8 } from '../../../data/ss-cycles/ss-sm-peak-8';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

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

function mkSet(weight: number, reps: number, extra: Partial<StrengthSportSet> = {}): StrengthSportSet {
  return { weight, reps, rir: 2, ...extra };
}

function mkEx(
  id: string,
  name: string,
  workSets: StrengthSportSet[],
  over: Record<string, unknown> = {},
): StrengthSportExercise {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: String(workSets[0]?.reps ?? 1),
    rir: 2,
    weight: workSets[0]?.weight ?? 0,
    workSets,
    ...over,
  } as unknown as StrengthSportExercise;
}

function mkSession(
  week: number,
  day: number,
  exercises: StrengthSportExercise[],
): StrengthSportWeek['sessions'][number] {
  return {
    day,
    week,
    sessionTag: 'strength_day',
    character: 'тяж',
    exercises,
  } as StrengthSportWeek['sessions'][number];
}

/** Неделя: event-упражнение (yoke: 2 event-сета), обычный snatch (410) и mixed (300 обычный + 0 event). */
function mixedWeek1(): StrengthSportWeek {
  return {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      mkSession(1, 1, [
        mkEx('yoke_walk', 'Йок', [mkSet(250, 1, { distanceM: 40, timeCapS: 60 }), mkSet(250, 1, { timeCapS: 60 })], {
          group: 'strongman',
          pattern: 'carry',
        }),
        mkEx('snatch', 'Рывок', [mkSet(80, 3), mkSet(85, 2)], { group: 'olympic', pattern: 'snatch' }),
        mkEx('mixed_ev', 'Микс', [mkSet(60, 5), mkSet(120, 1, { distanceM: 30 })]),
      ]),
    ],
  };
}

function mixedPlan(id = 'p-w22-f5', opts: { withWeekTonnage?: boolean } = {}): StrengthSportPlan {
  const week = mixedWeek1();
  if (opts.withWeekTonnage) recomputeWeekTotals(week);
  return {
    id,
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData: [week],
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 1,
      workMax: {},
    },
  } as unknown as StrengthSportPlan;
}

function plainPlan(id = 'p-w22-plain'): StrengthSportPlan {
  const week: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [mkSession(1, 1, [mkEx('snatch', 'Рывок', [mkSet(80, 3)], { group: 'olympic', pattern: 'snatch' })])],
  };
  return {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData: [week],
    workMax: { snatch: 85 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 1,
      workMax: { snatch: 85 },
    },
  } as unknown as StrengthSportPlan;
}

// ───────────────────────────── F-5 residual: event-тоннаж ─────────────────────────────

describe('F-5 residual: импорт/библиотека/аудит считают силовой тоннаж без event-сетов', () => {
  it('importPlanJson без totalTonnage: фолбэк sumWeekTonnage исключает event-сеты, totalSets/сеты не меняются', () => {
    const plan = mixedPlan('p-w22-import-json');
    const res = importPlanJson(exportPlanJson(plan, { exportedAt: '2026-12-20T00:00:00.000Z' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const wk = res.plan.weeksData[0];
    // Силовой тоннаж: snatch 80×3 + 85×2 = 410, mixed 60×5 = 300; event-сеты yoke/mixed = 0.
    expect(wk.totalTonnage).toBe(410 + 300);
    expect(wk.totalSets).toBe(6);
    expect(res.warnings.some((w) => w.includes('weeksData[].totalTonnage'))).toBe(true);
    const exs = wk.sessions[0].exercises;
    expect(exs[0].sets).toBe(2);
    expect(exs[0].workSets).toHaveLength(2);
    expect(exs[0].workSets[0].distanceM).toBe(40);
    expect(exs[1].workSets).toHaveLength(2);
    expect(exs[2].workSets).toHaveLength(2);
  });

  it('importPlanJson legacy без workSets: event-упражнение с distanceM/timeCapS даёт 0 тоннажа (сеты сохранены)', () => {
    const legacy = {
      id: 'legacy-ev',
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'legacy',
      workMax: {},
      rationale: [],
      inputSnapshot: {},
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'event_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'yoke_walk',
                  name: 'Йок',
                  group: 'strongman',
                  pattern: 'carry',
                  role: 'primary',
                  character: 'тяж',
                  sets: 2,
                  reps: '1',
                  rir: 1,
                  weight: 250,
                  distanceM: 30,
                  timeCapS: 60,
                },
                {
                  id: 'snatch',
                  name: 'Рывок',
                  group: 'olympic',
                  pattern: 'snatch',
                  role: 'primary',
                  character: 'тяж',
                  sets: 2,
                  reps: '3',
                  rir: 2,
                  weight: 80,
                },
              ],
            },
          ],
        },
      ],
    };
    const raw = JSON.stringify({
      format: 'bbh-ss-plan',
      version: 1,
      unit: 'kg',
      exportedAt: '2026-12-20T00:00:00.000Z',
      plan: legacy,
    });
    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const wk = res.plan.weeksData[0];
    expect(wk.totalSets).toBe(4);
    // snatch legacy 2×3×80 = 480; yoke event (distanceM/timeCapS) → 0.
    expect(wk.totalTonnage).toBe(480);
    const yoke = wk.sessions[0].exercises[0];
    expect(yoke.workSets).toHaveLength(2);
    for (const ws of yoke.workSets) {
      expect(ws.distanceM).toBe(30);
      expect(ws.timeCapS).toBe(60);
      expect({ reps: ws.reps, weight: ws.weight }).toEqual({ reps: 1, weight: 250 });
    }
  });

  it('importPlanCsv: Дист/ВремяCap строки становятся event-сетами (сеты есть), но в totalTonnage не входят', () => {
    const header =
      'Неделя;Фаза;День;Тренировка;Характер;Упражнение;Сеты;Повторы;Вес;%ПМ;RIR;Темп;Отдыхс;Дист;ВремяCap;Комментарий';
    const rows = [
      '1;accumulation;1;strength_day;тяж;Присед;2;5;100;80;2;2-0-1-0;180;;;обычный',
      '1;accumulation;1;event_day;тяж;Йок;2;1;250;0;1;walk;90;20;60;event',
    ];
    const res = importPlanCsv([header, ...rows].join('\n'), { mode: 'strongman' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const wk = res.plan.weeksData[0];
    expect(wk.totalSets).toBe(4);
    // 2×5×100 = 1000; event-строка Йок (2×1×250) в тоннаж не входит.
    expect(wk.totalTonnage).toBe(1000);
    const exs = wk.sessions[0].exercises;
    expect(exs[0].name).toBe('Присед');
    const yoke = exs.find((e) => e.name === 'Йок')!;
    expect(yoke.workSets).toHaveLength(2);
    for (const ws of yoke.workSets) {
      expect(ws.distanceM).toBe(20);
      expect(ws.timeCapS).toBe(60);
    }
  });

  it('compareSSPlans: totalTonnageKg — wk.totalTonnage приоритет / фолбэк без event; totalSets не меняется', () => {
    const fallback = mixedPlan('p-w22-lib-fallback');
    const viaWeek = mixedPlan('p-w22-lib-week', { withWeekTonnage: true });
    const res = compareSSPlans(fallback, viaWeek);
    expect(res.a.totalTonnageKg).toBe(710);
    expect(res.b.totalTonnageKg).toBe(710);
    expect(res.a.totalSets).toBe(6);
    expect(res.b.totalSets).toBe(6);
    expect(res.delta.totalTonnageKg).toBe(0);

    // Обычный план без event — прежние значения (одно упражнение 80×3).
    const plain = plainPlan();
    const resPlain = compareSSPlans(plain, fallback);
    expect(resPlain.a.totalTonnageKg).toBe(240);
    expect(resPlain.a.totalSets).toBe(1);
    expect(resPlain.b.totalTonnageKg).toBe(710);

    // Приоритет недельного totalTonnage (агрегат уже пересчитан политикой).
    const stale = mixedPlan('p-w22-lib-stale');
    stale.weeksData[0].totalTonnage = 999;
    expect(compareSSPlans(stale, plain).a.totalTonnageKg).toBe(999);
  });

  it('auditTAPlan: event-сеты дают 0 тоннажа, силовой учтён; сеты/покрытие фаз не меняются', () => {
    const a = auditTAPlan(mixedPlan('p-w22-audit'));
    expect(a.totalTonnage).toBe(710);
    expect(a.totalSets).toBe(6);
    const snatchPhases = [
      'snatch_off_floor',
      'snatch_mid',
      'snatch_pull_under',
      'snatch_catch',
      'snatch_overhead',
    ] as const;
    for (const wp of snatchPhases) {
      expect(a.byPhase[wp].sets).toBe(2);
      expect(a.byPhase[wp].tonnage).toBe(Math.round(410 / 5));
      expect(a.byPhase[wp].covered).toBe(true);
    }
    // event-упражнения без фаз не попадают в byPhase, но их сеты учтены в totalSets.
    expect(a.byPhase.squat_bottom.sets).toBe(0);

    const plain = auditTAPlan(plainPlan());
    expect(plain.totalTonnage).toBe(240);
    expect(plain.totalSets).toBe(1);
  });
});

// ───────────────────────────── B-7: meta проекционных mock-карточек ─────────────────────────────

describe('B-7: пользовательские поля проекций переживают погасание и пересборку', () => {
  function taProjectionPlan(): StrengthSportPlan {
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
    return plan;
  }

  function smProjectionPlan(): StrengthSportPlan {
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
    return plan;
  }

  beforeEach(() => {
    localStorage.clear();
  });

  it('TA: note/strategy/entryTotalKg сохраняются в meta при null и восстанавливаются (meta > inputSnapshot)', () => {
    const plan = taProjectionPlan();
    plan.mockMeet!.note = 'заметка ТА';
    plan.mockMeet!.strategy = 'aggressive';
    plan.inputSnapshot!.entryTotalKg = 205;

    plan.workMax = { snatch: 0, cleanJerk: 0 } as any;
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetProjected).toBe(true);
    expect(plan.mockMeetProjectedMeta).toEqual({
      note: 'заметка ТА',
      strategy: 'aggressive',
      entryTotalKg: 205,
    });

    // Меняем дефолты inputSnapshot, пока карточка погашена — при пересборке побеждает meta.
    plan.inputSnapshot = { ...plan.inputSnapshot!, contestStrategy: 'conservative', entryTotalKg: 150 };
    plan.workMax = { ...TA_WM, snatch: 100, cleanJerk: 125 } as any;
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    const expected = buildMockMeet(plan.workMax, 'aggressive', 205)!;
    expect(plan.mockMeet!.note).toBe('заметка ТА');
    expect(plan.mockMeet!.strategy).toBe('aggressive');
    expect(plan.mockMeet!.snatch).toEqual(expected.snatch);
    expect(plan.mockMeet!.cleanJerk).toEqual(expected.cleanJerk);
    expect(plan.mockMeet!.total).toBe(expected.total);
    expect(plan.mockMeetProjectedMeta).toEqual({
      note: 'заметка ТА',
      strategy: 'aggressive',
      entryTotalKg: 205,
    });

    // Меняем workMax, не параметры — параметры остаются из meta.
    plan.workMax = { ...TA_WM, snatch: 105, cleanJerk: 130 } as any;
    refreshStrengthSportDerived(plan);
    const expected2 = buildMockMeet(plan.workMax, 'aggressive', 205)!;
    expect(plan.mockMeet!.note).toBe('заметка ТА');
    expect(plan.mockMeet!.strategy).toBe('aggressive');
    expect(plan.mockMeet!.snatch).toEqual(expected2.snatch);
    expect(plan.mockMeet!.cleanJerk).toEqual(expected2.cleanJerk);
  });

  it('strongman: eventIds/note/strategy сохраняются в meta при null и восстанавливаются', () => {
    const plan = smProjectionPlan();
    const chosen = plan.strongmanMock!.events.find((e) => isStrongmanMockEventId(e.id))!;
    expect(chosen).toBeTruthy();
    const selectedIds = [chosen.id];
    // Пользовательская проекция: оставлено одно выбранное событие + заметка/стратегия.
    plan.strongmanMock!.events = [chosen];
    plan.strongmanMock!.note = 'заметка SM';
    plan.strongmanMock!.strategy = 'aggressive';

    plan.workMax = {} as any;
    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock ?? null).toBeNull();
    expect(plan.strongmanMockProjected).toBe(true);
    expect(plan.strongmanMockProjectedMeta).toEqual({
      note: 'заметка SM',
      strategy: 'aggressive',
      eventIds: selectedIds,
    });

    // Дефолт inputSnapshot меняем, пока карточка погашена — meta приоритетнее.
    plan.inputSnapshot = { ...plan.inputSnapshot!, contestStrategy: 'conservative' };
    const newWm: Record<string, number> = {};
    for (const [k, v] of Object.entries(SM_WM)) newWm[k] = v * 1.2;
    plan.workMax = { ...SM_WM, ...newWm } as any;
    refreshStrengthSportDerived(plan);
    const expected = buildStrongmanMock(plan.workMax, selectedIds, 'aggressive')!;
    expect(plan.strongmanMock).toBeTruthy();
    expect(plan.strongmanMock!.note).toBe('заметка SM');
    expect(plan.strongmanMock!.strategy).toBe('aggressive');
    expect(plan.strongmanMock!.events).toEqual(expected.events);
    expect(plan.strongmanMock!.totalLoadKg).toBe(expected.totalLoadKg);
    expect(plan.strongmanMockProjectedMeta).toEqual({
      note: 'заметка SM',
      strategy: 'aggressive',
      eventIds: selectedIds,
    });

    // Меняем workMax, не параметры — eventIds/strategy/note остаются из meta.
    plan.workMax = { ...plan.workMax, logPress: 140, deadlift: 280 } as any;
    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock!.note).toBe('заметка SM');
    expect(plan.strongmanMock!.strategy).toBe('aggressive');
    expect(plan.strongmanMock!.events.map((e) => e.id)).toEqual(selectedIds);
  });

  it('явная mock-неделя meta не создаёт и не меняет (ТА и стронг)', () => {
    const taExplicit = buildSSCyclePlan(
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
    expect(taExplicit.mockMeet?.week).toBe(12);
    refreshStrengthSportDerived(taExplicit);
    expect(taExplicit.mockMeetProjectedMeta).toBeUndefined();
    taExplicit.mockMeetProjectedMeta = { note: 'ручная' };
    refreshStrengthSportDerived(taExplicit);
    expect(taExplicit.mockMeetProjectedMeta).toEqual({ note: 'ручная' });

    const smExplicit = buildSSCyclePlan(
      SS_SM_PEAK_8,
      {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 4,
        workMax: { ...SM_WM },
        equipment: ['barbell', 'other'],
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(smExplicit.strongmanMock?.week).toBe(7);
    refreshStrengthSportDerived(smExplicit);
    expect(smExplicit.strongmanMockProjectedMeta).toBeUndefined();
    smExplicit.strongmanMockProjectedMeta = { note: 'ручная SM', eventIds: ['log_press'] };
    refreshStrengthSportDerived(smExplicit);
    expect(smExplicit.strongmanMockProjectedMeta).toEqual({ note: 'ручная SM', eventIds: ['log_press'] });
  });

  it('JSON export/import (kg/lb) и storage migratePlan сохраняют projectedMeta', () => {
    const ta = taProjectionPlan();
    ta.mockMeet!.note = 'заметка ТА';
    ta.mockMeet!.strategy = 'aggressive';
    ta.inputSnapshot!.entryTotalKg = 205;
    refreshStrengthSportDerived(ta);
    expect(ta.mockMeetProjectedMeta).toEqual({
      note: 'заметка ТА',
      strategy: 'aggressive',
      entryTotalKg: 205,
    });

    const sm = smProjectionPlan();
    refreshStrengthSportDerived(sm);
    expect(sm.strongmanMockProjectedMeta).toBeTruthy();
    expect(sm.strongmanMockProjectedMeta!.note).toBeTruthy();
    expect(sm.strongmanMockProjectedMeta!.eventIds!.length).toBeGreaterThan(0);

    const rawKg = exportPlanJson(ta, { exportedAt: '2026-12-20T00:00:00.000Z' });
    const resKg = importPlanJson(rawKg);
    expect(resKg.ok).toBe(true);
    if (resKg.ok) {
      expect(resKg.plan.mockMeetProjectedMeta).toEqual(ta.mockMeetProjectedMeta);
    }

    const rawLb = exportPlanJson(ta, { unit: 'lb', exportedAt: '2026-12-20T00:00:00.000Z' });
    const payloadLb = JSON.parse(rawLb);
    expect(payloadLb.plan.mockMeetProjectedMeta.entryTotalKg).toBeCloseTo(205 / KG_PER_LB, 4);
    const resLb = importPlanJson(rawLb);
    expect(resLb.ok).toBe(true);
    if (resLb.ok) {
      expect(resLb.plan.mockMeetProjectedMeta?.note).toBe('заметка ТА');
      expect(resLb.plan.mockMeetProjectedMeta?.strategy).toBe('aggressive');
      expect(resLb.plan.mockMeetProjectedMeta?.entryTotalKg).toBeCloseTo(205, 4);
    }

    const rawSm = exportPlanJson(sm, { exportedAt: '2026-12-20T00:00:00.000Z' });
    const resSm = importPlanJson(rawSm);
    expect(resSm.ok).toBe(true);
    if (resSm.ok) {
      expect(resSm.plan.strongmanMockProjectedMeta).toEqual(sm.strongmanMockProjectedMeta);
    }

    // storage: save + loadStrengthSportPlan (migratePlan) не теряет meta-объекты.
    localStorage.clear();
    expect(saveStrengthSportPlan(ta)).toBe(true);
    expect(loadStrengthSportPlan()?.mockMeetProjectedMeta).toEqual(ta.mockMeetProjectedMeta);
    expect(saveStrengthSportPlan(sm)).toBe(true);
    expect(loadStrengthSportPlan()?.strongmanMockProjectedMeta).toEqual(sm.strongmanMockProjectedMeta);
  });
});

describe('Волна 22 (ревью): storage.migratePlan — legacy event-упражнение без workSets', () => {
  it('переносит exercise-level distanceM/timeCapS в синтезированные workSets; fallback totalTonnage не считает event-сеты', () => {
    localStorage.clear();
    const legacyPlan: any = {
      id: 'p-legacy-event',
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'test',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'event_day',
              character: 'сила',
              exercises: [
                // event-упражнение без workSets: distanceM/timeCapS на упражнении
                {
                  id: 'yoke_walk',
                  name: 'Йок',
                  group: 'back',
                  pattern: 'carry',
                  role: 'primary',
                  character: 'сила',
                  sets: 2,
                  reps: '1',
                  rir: 2,
                  weight: 250,
                  distanceM: 40,
                  timeCapS: 30,
                },
                // обычное силовое упражнение без workSets
                {
                  id: 'back_squat',
                  name: 'Присед',
                  group: 'legs',
                  pattern: 'squat',
                  role: 'primary',
                  character: 'сила',
                  sets: 2,
                  reps: '3',
                  rir: 2,
                  weight: 100,
                },
              ],
            },
          ],
        },
      ],
      workMax: {},
      rationale: [],
      inputSnapshot: { mode: 'strongman' },
    };
    expect(saveStrengthSportPlan(legacyPlan)).toBe(true);
    const loaded = loadStrengthSportPlan() as any;
    expect(loaded).toBeTruthy();
    const wk = loaded.weeksData[0];
    const exs = wk.sessions[0].exercises;
    const yoke = exs.find((e: any) => e.id === 'yoke_walk');
    const squat = exs.find((e: any) => e.id === 'back_squat');
    // event-поля перенесены в синтезированные сеты
    expect(yoke.workSets.length).toBe(2);
    expect(yoke.workSets.every((w: any) => w.distanceM === 40 && w.timeCapS === 30)).toBe(true);
    // у обычного упражнения event-полей нет
    expect(squat.workSets.every((w: any) => w.distanceM === undefined && w.timeCapS === undefined)).toBe(true);
    // fallback totalTonnage: event-сеты дают 0, силовой присед 2×3×100 = 600
    expect(wk.totalTonnage).toBe(600);
    expect(wk.totalSets).toBe(4);
  });
});
