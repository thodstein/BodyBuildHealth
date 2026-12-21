/**
 * ss-w23-plan-source-integration.test.ts — волна 2A (TP-C-01/TP-C-02):
 * интеграция `plan.source` в типы/IO/storage/производные/сравнение.
 *
 * Покрывает:
 *  - JSON export/import roundtrip (kg/lb) сохраняет source (provenance/adaptations/engineGenerated/derivedFrom);
 *  - невалидный source отбрасывается при импорте, legacy без source → undefined;
 *  - CSV остаётся 16 колонок байт-в-байт (provenance не добавляется), importPlanCsv → source undefined;
 *  - convertPlanWeights сохраняет source и не мутирует вход;
 *  - storage save/load/migrate сохраняет валидный source, санитайзит buildWarningsStale и битый source;
 *  - plan-edit: дубли/копия добавляют derivedFrom ('duplicate'/'copy'), остальные правки сохраняют source;
 *  - replanRemainder: реальная пересборка добавляет 'replan', no-op не дублирует, legacy без source не получает поле;
 *  - compareSSPlans: аддитивная source-сводка, старые поля/дельты не меняются, без source поля нет.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildPlanSource, type StrengthSportPlanSource } from '../strength-sport-plan-source.engine';
import type { StrengthSportPlan } from '../strength-sport.types';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import {
  convertPlanWeights,
  exportPlanJson,
  exportPlanCsv,
  importPlanCsv,
  importPlanJson,
} from '../strength-sport-plan-io.engine';
import {
  loadStrengthSportPlan,
  loadStrengthSportPlans,
  migrateStrengthSportStorage,
  saveStrengthSportPlan,
} from '../strength-sport-storage';
import {
  applyExerciseToWeeks,
  copyExerciseToSession,
  duplicateDayInPlan,
  duplicateWeekInPlan,
  moveDayInWeek,
  moveWeekInPlan,
  removeExerciseFromPlan,
} from '../strength-sport-plan-edit.engine';
import { replanRemainder } from '../strength-sport-replan.engine';
import { compareSSPlans } from '../strength-sport-plan-library.engine';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const LIST_KEY = 'he_strength_sport_plans_v1';
const MIGRATED_KEY = 'he_strength_sport_migrated_v3';
const CSV_HDR =
  'Неделя;Фаза;День;Тренировка;Характер;Упражнение;Сеты;Повторы;Вес;%ПМ;RIR;Темп;Отдыхс;Дист;ВремяCap;Комментарий';

function makePlan(weeks = 3): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks,
    daysPerWeek: 3,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
  });
}

function catalogSource(over: Partial<Parameters<typeof buildPlanSource>[0]> = {}): StrengthSportPlanSource {
  return buildPlanSource({
    path: 'catalog',
    origin: 'adapted',
    inputHash: 'h-catalog-1',
    programId: 'ss:test-general-8',
    programTitle: 'ТА база 8',
    programVersion: 'v1',
    mode: 'adapt',
    provenance: {
      sourceLine: 'Источник: тестовый шаблон',
      sourceStatus: 'explicit',
      sourceKind: 'open_template',
    },
    adaptations: [
      { kind: 'safety_swap', fromId: 'snatch', toId: 'power_snatch', reason: 'ограничение' },
      { kind: 'equipment_fallback', fromId: 'back_squat', toId: 'front_squat', reason: 'нет стойки' },
    ],
    engineGenerated: ['warmup', 'rest'],
    generatedBy: 'sync',
    ...over,
  });
}

function builderSource(inputHash = 'h-builder-1'): StrengthSportPlanSource {
  return buildPlanSource({ path: 'builder', origin: 'builder', inputHash });
}

function planWithSource(source: StrengthSportPlanSource, weeks = 3): StrengthSportPlan {
  const plan = makePlan(weeks);
  plan.source = source;
  return plan;
}

function makeLogsForWeek(plan: StrengthSportPlan, weekNo: number, scale: number): Array<Partial<SSessionSetLog>> {
  const wk = plan.weeksData.find((w) => w.week === weekNo);
  if (!wk) return [];
  const out: Array<Partial<SSessionSetLog>> = [];
  let seq = 0;
  for (let sIdx = 0; sIdx < wk.sessions.length; sIdx++) {
    const sess = wk.sessions[sIdx];
    for (const ex of sess.exercises) {
      ex.workSets.forEach((ws, setIndex) => {
        if (!(Number(ws.weight) > 0) || !(Number(ws.reps) > 0)) return;
        out.push({
          id: `${plan.id}|w${weekNo}|d${sess.day}|s${sIdx}|${ex.id}|s${setIndex}`,
          planId: plan.id,
          date: '2026-01-05',
          week: weekNo,
          day: sess.day,
          sessionTag: sess.sessionTag,
          exerciseId: ex.id,
          exerciseName: ex.name,
          setIndex,
          targetWeightKg: ws.weight,
          targetReps: ws.reps,
          actualWeightKg: ws.weight * scale,
          actualReps: ws.reps,
          missedReps: 0,
          made: true,
          ts: 1000 + seq,
        });
        seq += 1;
      });
    }
  }
  return out;
}

function findCopyable(plan: StrengthSportPlan): {
  src: { week: number; day: number; exerciseId: string };
  dst: { week: number; day: number };
} {
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        for (const wk2 of plan.weeksData) {
          for (const sess2 of wk2.sessions) {
            if (wk2.week === wk.week && sess2.day === sess.day) continue;
            if (sess2.exercises.some((e) => e.id === ex.id)) continue;
            return {
              src: { week: wk.week, day: sess.day, exerciseId: ex.id },
              dst: { week: wk2.week, day: sess2.day },
            };
          }
        }
      }
    }
  }
  throw new Error('В плане не найдено упражнение для копирования в другую сессию');
}

function findRemovable(plan: StrengthSportPlan): { week: number; day: number; exerciseId: string } {
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions) {
      if (sess.exercises.length <= 1) continue;
      const ex = sess.exercises.find((e) => sess.exercises.filter((x) => x.id === e.id).length === 1);
      if (ex) return { week: wk.week, day: sess.day, exerciseId: ex.id };
    }
  }
  throw new Error('В плане не найдено упражнение для удаления');
}

beforeEach(() => {
  localStorage.clear();
});

describe('plan.source: JSON IO', () => {
  it('JSON export/import roundtrip сохраняет source (provenance/adaptations/engineGenerated/derivedFrom)', () => {
    const plan = planWithSource(catalogSource({ derivedFrom: [{ kind: 'copy', note: 'исходная копия' }] }));
    const before = JSON.stringify(plan);
    const raw = exportPlanJson(plan, { exportedAt: '2026-12-21T00:00:00.000Z' });
    expect(JSON.stringify(plan)).toBe(before);

    const payload = JSON.parse(raw);
    expect(payload.plan.source).toEqual(plan.source);

    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.source).toEqual(plan.source);
    expect(res.plan.source?.provenance?.sourceLine).toBe('Источник: тестовый шаблон');
    expect(res.plan.source?.adaptations).toHaveLength(2);
    expect(res.plan.source?.engineGenerated).toEqual(['warmup', 'rest']);
    expect(res.plan.source?.derivedFrom).toEqual([{ kind: 'copy', note: 'исходная копия' }]);
    expect(res.plan.weeksData).toEqual(plan.weeksData);
    expect(res.plan.id).toBe(plan.id);
    expect(res.warnings.some((w) => w.includes('source'))).toBe(false);
  });

  it('JSON lb roundtrip сохраняет source без изменений, веса возвращаются в кг', () => {
    const plan = planWithSource(catalogSource());
    const sourceBefore = JSON.stringify(plan.source);
    const raw = exportPlanJson(plan, { unit: 'lb', exportedAt: '2026-12-21T00:00:00.000Z' });
    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.source).toEqual(plan.source);
    expect(JSON.stringify(plan.source)).toBe(sourceBefore);
    expect(res.plan.workMax.snatch).toBeCloseTo(80, 4);
    expect(res.plan.workMax.cleanJerk).toBeCloseTo(100, 4);
  });

  it('невалидный source отбрасывается при импорте JSON с предупреждением', () => {
    const base = makePlan(2);
    delete base.source;
    const envelope = JSON.parse(exportPlanJson(base, { exportedAt: '2026-12-21T00:00:00.000Z' }));

    const cases: Array<[string, unknown]> = [
      ['неизвестный path', { path: 'other', origin: 'builder', inputSnapshotHash: 'h' }],
      ['битый provenance', { path: 'builder', origin: 'builder', inputSnapshotHash: 'h', provenance: null }],
      [
        'неизвестный kind адаптации',
        {
          path: 'catalog',
          origin: 'adapted',
          inputSnapshotHash: 'h',
          adaptations: [{ kind: 'unknown_kind' }],
        },
      ],
      ['не массив derivedFrom', { path: 'builder', origin: 'builder', inputSnapshotHash: 'h', derivedFrom: 'x' }],
      ['строка вместо объекта', 'broken'],
    ];
    for (const [label, badSource] of cases) {
      const env = JSON.parse(JSON.stringify(envelope));
      env.plan.source = badSource;
      const res = importPlanJson(JSON.stringify(env));
      expect(res.ok, label).toBe(true);
      if (!res.ok) continue;
      expect(res.plan.source, label).toBeUndefined();
      expect(Object.prototype.hasOwnProperty.call(res.plan, 'source'), label).toBe(false);
      expect(
        res.warnings.some((w) => w.includes('source')),
        label,
      ).toBe(true);
    }
  });

  it('legacy-план без source читается как раньше: source undefined, поле не добавляется', () => {
    const plan = makePlan(2);
    delete plan.source;
    const res = importPlanJson(exportPlanJson(plan, { exportedAt: '2026-12-21T00:00:00.000Z' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(res.plan, 'source')).toBe(false);
    expect(res.warnings.some((w) => w.includes('source'))).toBe(false);
  });
});

describe('plan.source: CSV остаётся 16 колонок без provenance', () => {
  it('exportPlanCsv: 16 колонок, заголовок и строки не зависят от source (байт-в-байт)', () => {
    const plain = makePlan(2);
    delete plain.source;
    const withSource = { ...plain, source: catalogSource() };

    const csvPlain = exportPlanCsv(plain);
    const csvSource = exportPlanCsv(withSource);
    expect(csvSource).toBe(csvPlain);
    expect(csvSource.split('\n')[0]).toBe(CSV_HDR);
    expect(CSV_HDR.split(';')).toHaveLength(16);
    const dataLines = csvSource.split('\n').slice(1);
    expect(dataLines.length).toBeGreaterThan(0);
    for (const line of dataLines) {
      expect(line.split(';')).toHaveLength(16);
    }
    expect(csvSource).not.toContain('Происхождение');
    expect(csvSource).not.toContain('inputSnapshotHash');
  });

  it('importPlanCsv создаёт план без source (provenance не записывается)', () => {
    const csv = exportPlanCsv(planWithSource(catalogSource(), 2));
    const res = importPlanCsv(csv);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(res.plan, 'source')).toBe(false);
  });
});

describe('plan.source: convertPlanWeights', () => {
  it('convertPlanWeights сохраняет source и не мутирует вход', () => {
    const plan = planWithSource(catalogSource());
    const before = JSON.stringify(plan);
    const lb = convertPlanWeights(plan, 'lb');
    expect(JSON.stringify(plan)).toBe(before);
    expect(lb.source).toEqual(plan.source);
    expect(lb.workMax.snatch).toBeCloseTo(176.3698, 3);
    const back = convertPlanWeights(lb, 'kg');
    expect(back.source).toEqual(plan.source);
    expect(back.workMax.snatch).toBeCloseTo(80, 4);
  });
});

describe('plan.source: storage save/load/migrate', () => {
  it('save/load сохраняет валидный source и inputSnapshot (KEY и список планов)', () => {
    const plan = planWithSource(catalogSource());
    const snapshotBefore = JSON.stringify(plan.inputSnapshot);
    expect(saveStrengthSportPlan(plan)).toBe(true);

    const loaded = loadStrengthSportPlan();
    expect(loaded).not.toBeNull();
    expect(loaded!.source).toEqual(plan.source);
    expect(loaded!.source?.adaptations).toHaveLength(2);
    expect(JSON.stringify(loaded!.inputSnapshot)).toBe(snapshotBefore);

    const list = loadStrengthSportPlans();
    expect(list).toHaveLength(1);
    expect(list[0].source).toEqual(plan.source);
  });

  it('save санитайзит невалидный source и не-boolean buildWarningsStale, не мутируя входной план', () => {
    const plan = makePlan(2);
    plan.source = { path: 'broken' } as unknown as StrengthSportPlanSource;
    plan.buildWarningsStale = 'yes' as unknown as boolean;
    expect(saveStrengthSportPlan(plan)).toBe(true);

    const stored = JSON.parse(localStorage.getItem(PLAN_KEY) as string);
    expect(stored.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(stored, 'source')).toBe(false);
    expect(stored.buildWarningsStale).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(stored, 'buildWarningsStale')).toBe(false);

    // Входной план не мутирован.
    expect((plan as any).source).toEqual({ path: 'broken' });
    expect(plan.buildWarningsStale).toBe('yes');

    const loaded = loadStrengthSportPlan();
    expect(loaded!.source).toBeUndefined();
    expect(loaded!.buildWarningsStale).toBeUndefined();
  });

  it('migrate/load: валидный source сохраняется, битый source отбрасывается, buildWarningsStale чистится', () => {
    const valid = planWithSource(catalogSource(), 2);
    valid.id = 'valid-source-plan';
    valid.buildWarningsStale = 'maybe' as unknown as boolean;

    const invalid = makePlan(2);
    invalid.id = 'invalid-source-plan';
    invalid.source = {
      path: 'catalog',
      origin: 'unknown',
      inputSnapshotHash: 'h',
    } as unknown as StrengthSportPlanSource;
    invalid.buildWarningsStale = 1 as unknown as boolean;

    localStorage.setItem(PLAN_KEY, JSON.stringify(valid));
    localStorage.setItem(LIST_KEY, JSON.stringify([valid, invalid]));
    localStorage.removeItem(MIGRATED_KEY);

    expect(migrateStrengthSportStorage()).toBe(true);

    const storedKey = JSON.parse(localStorage.getItem(PLAN_KEY) as string);
    expect(storedKey.source).toEqual(valid.source);
    expect(storedKey.buildWarningsStale).toBeUndefined();

    const storedList = JSON.parse(localStorage.getItem(LIST_KEY) as string);
    expect(storedList[0].source).toEqual(valid.source);
    expect(storedList[0].buildWarningsStale).toBeUndefined();
    expect(storedList[1].source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(storedList[1], 'source')).toBe(false);
    expect(storedList[1].buildWarningsStale).toBeUndefined();

    const loaded = loadStrengthSportPlans();
    expect(loaded.find((p) => p.id === 'valid-source-plan')?.source).toEqual(valid.source);
    expect(loaded.find((p) => p.id === 'invalid-source-plan')?.source).toBeUndefined();
  });
});

describe('plan.source: производные plan-edit', () => {
  it('duplicateWeekInPlan/duplicateDayInPlan сохраняют source и добавляют derivedFrom duplicate', () => {
    const plan = planWithSource(catalogSource(), 3);
    const before = JSON.stringify(plan);

    const dupWeek = duplicateWeekInPlan(plan, { week: 1 });
    expect(dupWeek.ok).toBe(true);
    expect(dupWeek.plan!.source?.path).toBe('catalog');
    expect(dupWeek.plan!.source?.origin).toBe('adapted');
    expect(dupWeek.plan!.source?.programId).toBe('ss:test-general-8');
    expect(dupWeek.plan!.source?.provenance).toEqual(plan.source!.provenance);
    expect(dupWeek.plan!.source?.adaptations).toEqual(plan.source!.adaptations);
    expect(dupWeek.plan!.source?.derivedFrom).toEqual([{ kind: 'duplicate' }]);
    expect(dupWeek.plan!.source).not.toBe(plan.source);

    const dupDay = duplicateDayInPlan(plan, { week: 1, day: 1 });
    expect(dupDay.ok).toBe(true);
    expect(dupDay.plan!.source?.programTitle).toBe('ТА база 8');
    expect(dupDay.plan!.source?.derivedFrom).toEqual([{ kind: 'duplicate' }]);

    // Вход и его source не мутированы (derivedFrom не появился).
    expect(JSON.stringify(plan)).toBe(before);
    expect(plan.source?.derivedFrom).toBeUndefined();

    // builder-source остаётся builder (не переписывается на catalog/builder заново).
    const built = planWithSource(builderSource('h-dup'), 2);
    const dupBuilt = duplicateWeekInPlan(built, { week: 1 });
    expect(dupBuilt.plan!.source?.path).toBe('builder');
    expect(dupBuilt.plan!.source?.origin).toBe('builder');
    expect(dupBuilt.plan!.source?.inputSnapshotHash).toBe('h-dup');
    expect(dupBuilt.plan!.source?.derivedFrom).toEqual([{ kind: 'duplicate' }]);

    // Legacy без source: поле не появляется.
    const legacy = makePlan(2);
    delete legacy.source;
    const dupLegacy = duplicateWeekInPlan(legacy, { week: 1 });
    expect(dupLegacy.ok).toBe(true);
    expect(dupLegacy.plan!.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(dupLegacy.plan!, 'source')).toBe(false);
  });

  it('copyExerciseToSession добавляет copy; move/apply/remove сохраняют source без деривации', () => {
    const plan = planWithSource(catalogSource(), 3);
    const before = JSON.stringify(plan);

    const { src, dst } = findCopyable(plan);
    const copied = copyExerciseToSession(plan, src, dst);
    expect(copied.ok).toBe(true);
    expect(copied.plan!.source?.path).toBe('catalog');
    expect(copied.plan!.source?.provenance).toEqual(plan.source!.provenance);
    expect(copied.plan!.source?.derivedFrom).toEqual([{ kind: 'copy' }]);

    const movedWeek = moveWeekInPlan(plan, { week: 2, dir: 1 });
    expect(movedWeek.ok).toBe(true);
    expect(movedWeek.plan!.source).toEqual(plan.source);

    const movedDay = moveDayInWeek(plan, { week: 1, day: 1, dir: 1 });
    expect(movedDay.ok).toBe(true);
    expect(movedDay.plan!.source).toEqual(plan.source);

    const firstEx = plan.weeksData[0].sessions[0].exercises[0];
    const applied = applyExerciseToWeeks(
      plan,
      { week: plan.weeksData[0].week, day: plan.weeksData[0].sessions[0].day, exerciseId: firstEx.id },
      'all',
    );
    expect(applied.ok).toBe(true);
    expect(applied.plan!.source).toEqual(plan.source);

    const loc = findRemovable(plan);
    const removed = removeExerciseFromPlan(plan, loc);
    expect(removed.ok).toBe(true);
    expect(removed.plan!.source).toEqual(plan.source);

    expect(JSON.stringify(plan)).toBe(before);
    expect(plan.source?.derivedFrom).toBeUndefined();
  });
});

describe('plan.source: replanRemainder', () => {
  it('реальная пересборка сохраняет source и добавляет derivedFrom replan (catalog не переписывается)', () => {
    const plan = planWithSource(catalogSource(), 4);
    const logs = makeLogsForWeek(plan, 1, 1.1);
    const before = JSON.stringify(plan);

    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.plan).toBeDefined();
    expect(res.changedWeeks.length).toBeGreaterThan(0);
    expect(res.plan!.source?.path).toBe('catalog');
    expect(res.plan!.source?.origin).toBe('adapted');
    expect(res.plan!.source?.programId).toBe('ss:test-general-8');
    expect(res.plan!.source?.provenance).toEqual(plan.source!.provenance);
    expect(res.plan!.source?.adaptations).toEqual(plan.source!.adaptations);
    expect(res.plan!.source?.derivedFrom).toEqual([{ kind: 'replan' }]);

    // Вход не мутирован.
    expect(JSON.stringify(plan)).toBe(before);
    expect(plan.source?.derivedFrom).toBeUndefined();
  });

  it('повторный replan (no-op) не дублирует derivedFrom replan; legacy без source не получает поле', () => {
    const plan = planWithSource(builderSource('h-replan'), 4);
    const logs = makeLogsForWeek(plan, 1, 1.1);
    const first = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(first.ok).toBe(true);
    expect(first.changedWeeks.length).toBeGreaterThan(0);
    expect(first.plan!.source).toEqual({ ...plan.source!, derivedFrom: [{ kind: 'replan' }] });

    const firstSnapshot = JSON.stringify(first.plan);
    const second = replanRemainder(first.plan!, logs, { completedThroughWeek: 1 });
    expect(second.ok).toBe(true);
    expect(second.changedWeeks).toEqual([]);
    expect(second.plan!.source?.derivedFrom).toEqual([{ kind: 'replan' }]);
    expect(JSON.stringify(first.plan)).toBe(firstSnapshot);

    const legacy = makePlan(4);
    delete legacy.source;
    const legacyRes = replanRemainder(legacy, makeLogsForWeek(legacy, 1, 1.1), { completedThroughWeek: 1 });
    expect(legacyRes.ok).toBe(true);
    expect(legacyRes.changedWeeks.length).toBeGreaterThan(0);
    expect(legacyRes.plan!.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(legacyRes.plan!, 'source')).toBe(false);
  });
});

describe('plan.source: compareSSPlans', () => {
  it('source-сводка аддитивна: старые поля/дельты не изменились, без source поля нет', () => {
    const planA = planWithSource(catalogSource(), 3);
    planA.id = 'cmp-a';
    (planA as any).name = 'План A';

    const planB = planWithSource(builderSource('h-compare-b'), 4);
    planB.id = 'cmp-b';

    const beforeA = JSON.stringify(planA);
    const beforeB = JSON.stringify(planB);
    const res = compareSSPlans(planA, planB);

    // Новое: source-сводка.
    expect(res.a.source).toEqual({
      path: 'catalog',
      origin: 'adapted',
      programId: 'ss:test-general-8',
      programTitle: 'ТА база 8',
      mode: 'adapt',
      sourceStatus: 'explicit',
      adaptationsCount: 2,
    });
    expect(res.b.source).toEqual({ path: 'builder', origin: 'builder', adaptationsCount: 0 });
    expect(res.a.source).not.toBe(planA.source);

    // Старые поля и дельты не изменились.
    expect(res.a.id).toBe('cmp-a');
    expect(res.a.name).toBe('План A');
    expect(res.a.mode).toBe(planA.mode);
    expect(res.a.weeks).toBe(planA.weeksData.length);
    expect(res.b.id).toBe('cmp-b');
    expect(res.b.weeks).toBe(planB.weeksData.length);
    expect(res.delta.weeks).toBe(res.b.weeks - res.a.weeks);
    expect(res.delta.totalSets).toBe(res.b.totalSets - res.a.totalSets);
    expect(res.delta.totalTonnageKg).toBeCloseTo(res.b.totalTonnageKg - res.a.totalTonnageKg, 6);
    expect(res.delta.topWeightKg).toBe(res.b.topWeightKg - res.a.topWeightKg);
    expect(res.a.keyPm).toEqual({ snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 });
    expect('source' in res.a).toBe(true);
    expect('source' in res.b).toBe(true);

    // Входы не мутированы.
    expect(JSON.stringify(planA)).toBe(beforeA);
    expect(JSON.stringify(planB)).toBe(beforeB);

    // not_stated source без adaptations/mode/programTitle.
    const planC = planWithSource(
      buildPlanSource({
        path: 'catalog',
        origin: 'template',
        inputHash: 'h-c',
        programId: 'ss:not-stated',
        provenance: { sourceLine: 'Источник не указан', sourceStatus: 'not_stated' },
      }),
      2,
    );
    planC.id = 'cmp-c';
    const resC = compareSSPlans(planA, planC);
    expect(resC.b.source).toEqual({
      path: 'catalog',
      origin: 'template',
      programId: 'ss:not-stated',
      sourceStatus: 'not_stated',
      adaptationsCount: 0,
    });

    // План без source и с битым source: поля source нет, функция не падает.
    const plain = makePlan(2);
    delete plain.source;
    const resPlain = compareSSPlans(plain, plain);
    expect(resPlain.a.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(resPlain.a, 'source')).toBe(false);

    const broken = makePlan(2) as any;
    broken.source = { path: 'nope' };
    const resBroken = compareSSPlans(broken, plain);
    expect(resBroken.a.source).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(resBroken.a, 'source')).toBe(false);
  });
});
