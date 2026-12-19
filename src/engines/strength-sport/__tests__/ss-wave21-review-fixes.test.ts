/**
 * ss-wave21-review-fixes.test.ts — фикс-раунд волн 19–21 (ТА/стронг) по находкам ревью:
 *  - B-8: buildWarningsStale после ВСЕХ ручных правок — replaceExerciseInPlan (успех;
 *    ошибки/no-op не помечают), applyWorkMaxSuggestions (применённые ключи; пусто — нет),
 *    replanRemainder (реальные изменения; no-op — нет); гейт мезоцикла после stale
 *    считает живые validation.warnings (≤4 — прогрессия, >4 — блок);
 *  - log-io: генерируемый id без поля id учитывает occurrence (`exerciseId#occ` при >0,
 *    как makeSetLog), appendSessionSetLog сохраняет occ 0 и occ 1;
 *  - log-io merge: легаси-дубли одного слота не теряются, round-trip бэкапа идемпотентен
 *    (skipped === logs.length), обновление по id не удаляет второй дубль, новый id — add;
 *  - log-io parse: skipped-запись нормализуется по политике makeSkippedSetLog
 *    (made=false, факт 0, без rpe/distance/time) с warning только при реальном исправлении.
 */
import { describe, expect, it } from 'vitest';
import { replaceExerciseInPlan } from '../strength-sport-exercise-replace.engine';
import { applyWorkMaxSuggestions } from '../strength-sport-pm-calibration.engine';
import { replanRemainder } from '../strength-sport-replan.engine';
import { applyMesocycleProgression } from '../strength-sport-mesocycle';
import { recomputeWeekTotals } from '../strength-sport-aggregates';
import { appendSessionSetLog, makeSetLog, type SSessionSetLog } from '../strength-sport-session-runner.engine';
import {
  buildSessionLogBackupJson,
  mergeSessionLogImport,
  parseSessionLogImportJson,
} from '../strength-sport-log-io.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const TA_WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
};

function mkEditEx(id: string, name: string, weight: number, sets = 1, over: Record<string, any> = {}): any {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets,
    reps: '2',
    rir: 2,
    weight,
    workSets: Array.from({ length: sets }, () => ({ weight, reps: 2, rir: 2, pct: 80 })),
    warmupSets: [],
    ...over,
  };
}

function makeEditPlan(id = 'p-w21-review-edit'): StrengthSportPlan {
  const weeksData = [1, 2].map((n) => ({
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
        exercises: [
          mkEditEx('snatch', 'Рывок', 70 + (n - 1) * 4, 2, { group: 'olympic', pattern: 'snatch' }),
          mkEditEx('back_squat', 'Присед', 120),
        ],
      },
      {
        day: 2,
        week: n,
        sessionTag: 'strength_day',
        character: 'тяж',
        exercises: [mkEditEx('clean_and_jerk', 'Толчок', 90, 1, { group: 'olympic', pattern: 'clean' })],
      },
    ],
  }));
  return {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test',
    weeksData,
    workMax: { ...TA_WM },
    rationale: [],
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

// ───────────────────────────── B-8: buildWarningsStale ─────────────────────────────

describe('Волна 21 (B-8): replaceExerciseInPlan помечает stale и гейт мезоцикла', () => {
  const nextInput = { workMax: { ...TA_WM } };

  it('свежий >4 buildWarnings блокирует; успешная замена → stale=true, снимок цел, гейт по живым validation.warnings', () => {
    const plan = makeEditPlan('p-w21-replace-stale');
    plan.buildWarnings = ['w1', 'w2', 'w3', 'w4', 'w5'];
    plan.validation = { ok: true, warnings: ['l1', 'l2'], errors: [] };
    expect(plan.buildWarningsStale).toBeUndefined();

    // Свежий снимок >4 — гейт блокирует, даже если живых validation.warnings ≤4.
    const freshGate = applyMesocycleProgression(plan, nextInput);
    expect(String(freshGate.mesocycleNote)).toContain('Без прогрессии');
    expect(freshGate.workMax.snatch).toBe(85);

    const beforeJson = JSON.stringify(plan);
    const res = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat' },
      { id: 'front_squat', name: 'Фронтальный присед', group: 'legs', pattern: 'squat' },
    );
    expect(res.ok, res.error).toBe(true);
    const edited = res.plan!;
    expect(edited.buildWarningsStale).toBe(true);
    // Снимок не затёрт — остаётся для инфо/истории; вход не мутирован.
    expect(edited.buildWarnings).toEqual(['w1', 'w2', 'w3', 'w4', 'w5']);
    expect((plan as any).buildWarningsStale).toBeUndefined();
    expect(JSON.stringify(plan)).toBe(beforeJson);

    // Живых ≤4 → гейт при stale смотрит на validation.warnings → прогрессия разрешена.
    expect(edited.validation!.warnings.length).toBeLessThanOrEqual(4);
    const afterGate = applyMesocycleProgression(edited, nextInput);
    expect(String(afterGate.mesocycleNote)).toContain('Прогрессия');
    expect(afterGate.workMax.snatch).toBeGreaterThan(85);

    // Живых >4 → гейт при stale блокирует.
    const busy = {
      ...edited,
      validation: { ok: true, warnings: ['l1', 'l2', 'l3', 'l4', 'l5'], errors: [] },
    } as StrengthSportPlan;
    const busyGate = applyMesocycleProgression(busy, nextInput);
    expect(String(busyGate.mesocycleNote)).toContain('Без прогрессии');
    expect(busyGate.workMax.snatch).toBe(85);
  });

  it('ошибки/no-op replace не помечают план stale', () => {
    const plan = makeEditPlan('p-w21-replace-noop');
    plan.buildWarnings = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const same = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat' },
      { id: 'back_squat', name: 'Присед' },
    );
    expect(same.ok).toBe(false);
    expect(same.plan).toBeUndefined();
    expect((plan as any).buildWarningsStale).toBeUndefined();

    const missing = replaceExerciseInPlan(
      plan,
      { week: 99, day: 1, exerciseId: 'back_squat' },
      { id: 'front_squat', name: 'Фронтальный присед' },
    );
    expect(missing.ok).toBe(false);
    expect(missing.plan).toBeUndefined();
    expect((plan as any).buildWarningsStale).toBeUndefined();

    const emptyId = replaceExerciseInPlan(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, { id: ' ', name: 'X' });
    expect(emptyId.ok).toBe(false);
    expect((plan as any).buildWarningsStale).toBeUndefined();
  });
});

describe('Волна 21 (B-8): applyWorkMaxSuggestions и replanRemainder помечают stale только при изменениях', () => {
  it('applyWorkMaxSuggestions: применённые ключи → stale=true; пустой/невалидный список — не меняет', () => {
    const plan = makeEditPlan('p-w21-cal-stale');
    const applied = applyWorkMaxSuggestions(plan, [
      {
        key: 'snatch',
        currentMaxKg: 85,
        suggestedMaxKg: 87.5,
        factor: 1.03,
        clamped: false,
        basis: [],
      },
    ]);
    expect(applied.workMax.snatch).toBe(87.5);
    expect(applied.buildWarningsStale).toBe(true);
    expect((plan as any).buildWarningsStale).toBeUndefined();
    expect(plan.workMax.snatch).toBe(85);

    const empty = applyWorkMaxSuggestions(plan, []);
    expect((empty as any).buildWarningsStale).toBeUndefined();
    expect(empty.workMax.snatch).toBe(85);

    const invalid = applyWorkMaxSuggestions(plan, [
      { key: '', currentMaxKg: 85, suggestedMaxKg: 90, factor: 1.06, clamped: false, basis: [] },
      { key: '__proto__', currentMaxKg: 85, suggestedMaxKg: 90, factor: 1.06, clamped: false, basis: [] },
      { key: 'snatch', currentMaxKg: 85, suggestedMaxKg: 0, factor: 1, clamped: false, basis: [] },
    ]);
    expect((invalid as any).buildWarningsStale).toBeUndefined();
    expect(invalid.workMax.snatch).toBe(85);
  });

  function makeReplanPlan(id = 'p-w21-review-replan'): StrengthSportPlan {
    const mkWeek = (week: number, weight: number, pct: number): any => ({
      week,
      phase: 'accumulation',
      deload: false,
      taper: false,
      sessions: [
        {
          day: 1,
          week,
          sessionTag: 'snatch_day',
          character: 'тяж',
          exercises: [
            {
              id: 'snatch',
              name: 'Рывок',
              group: 'olympic',
              pattern: 'snatch',
              role: 'primary',
              character: 'тяж',
              sets: 2,
              reps: '2',
              rir: 2,
              weight,
              workSets: [
                { weight, reps: 2, rir: 2, pct },
                { weight, reps: 2, rir: 2, pct },
              ],
              warmupSets: [],
            },
          ],
        },
      ],
    });
    const weeksData = [mkWeek(1, 100, 80), mkWeek(2, 110, 82), mkWeek(3, 110, 82)];
    for (const wk of weeksData) recomputeWeekTotals(wk);
    return {
      id,
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      patternId: 'test',
      weeksData,
      workMax: { snatch: 100 },
      rationale: [],
      inputSnapshot: {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 3,
        daysPerWeek: 1,
        workMax: { snatch: 100 },
      },
    } as any;
  }

  function mkReplanLogs(planId: string, actualWeightKg: number): SSessionSetLog[] {
    return [0, 1].map((setIndex) => ({
      id: `${planId}|2026-01-05|w1|d1|snatch|s${setIndex}`,
      planId,
      date: '2026-01-05',
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex,
      targetWeightKg: 100,
      targetReps: 2,
      actualWeightKg,
      actualReps: 2,
      missedReps: 0,
      made: true,
      ts: 1000 + setIndex,
    }));
  }

  it('replanRemainder: реальные изменения остатка → stale=true; no-op (факт ≈ план) — stale не меняет', () => {
    const plan = makeReplanPlan();
    const changed = replanRemainder(plan, mkReplanLogs(plan.id, 110), { completedThroughWeek: 1 });
    expect(changed.ok, changed.error).toBe(true);
    expect(changed.changedWeeks.length).toBeGreaterThan(0);
    expect(changed.plan!.buildWarningsStale).toBe(true);
    expect((plan as any).buildWarningsStale).toBeUndefined();

    const noopPlan = makeReplanPlan('p-w21-review-replan-noop');
    const noop = replanRemainder(noopPlan, mkReplanLogs(noopPlan.id, 100), { completedThroughWeek: 1 });
    expect(noop.ok, noop.error).toBe(true);
    expect(noop.changedWeeks).toEqual([]);
    expect((noop.plan as any).buildWarningsStale).toBeUndefined();
    expect((noopPlan as any).buildWarningsStale).toBeUndefined();
  });
});

// ───────────────────────────── log-io: generated id + occurrence ─────────────────────────────

describe('Волна 21: log-io генерируемый id учитывает occurrence (как makeSetLog)', () => {
  const rawBase = {
    planId: 'p1',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1000,
  };

  it('без id + occurrence 1 → id с #1 и совпадает с makeSetLog; occurrence 0/без поля → без #', () => {
    const res1 = parseSessionLogImportJson(JSON.stringify([{ ...rawBase, occurrence: 1 }]));
    expect(res1.ok).toBe(true);
    const log1 = res1.logs![0] as any;
    expect(log1.occurrence).toBe(1);
    expect(log1.id).toBe('p1|2026-12-01|w1|d1|snatch#1|s0');
    expect(log1.id).toContain('#1');

    const parity = makeSetLog({
      planId: 'p1',
      date: '2026-12-01',
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      actualWeightKg: 80,
      actualReps: 3,
      occurrence: 1,
      now: 1000,
    });
    expect(log1.id).toBe(parity.id);

    const resNone = parseSessionLogImportJson(JSON.stringify([rawBase]));
    expect(resNone.ok).toBe(true);
    const logNone = resNone.logs![0] as any;
    expect(logNone.id).toBe('p1|2026-12-01|w1|d1|snatch|s0');
    expect(logNone.id).not.toContain('#');
    expect(logNone.id).not.toBe(log1.id);

    const res0 = parseSessionLogImportJson(JSON.stringify([{ ...rawBase, occurrence: 0 }]));
    expect(res0.ok).toBe(true);
    const log0 = res0.logs![0] as any;
    expect(log0.id).toBe('p1|2026-12-01|w1|d1|snatch|s0');
    expect(log0.id).not.toContain('#');
  });

  it('appendSessionSetLog сохраняет обе записи (occ 0 и occ 1) — id не дедуплицируются', () => {
    const res0 = parseSessionLogImportJson(JSON.stringify([rawBase]));
    const res1 = parseSessionLogImportJson(JSON.stringify([{ ...rawBase, occurrence: 1 }]));
    let list: SSessionSetLog[] = [];
    list = appendSessionSetLog(list, res0.logs![0]);
    list = appendSessionSetLog(list, res1.logs![0]);
    expect(list).toHaveLength(2);
    expect(list.map((l) => l.id)).toEqual([res0.logs![0].id, res1.logs![0].id]);
    expect(new Set(list.map((l) => l.id)).size).toBe(2);
  });
});

// ───────────────────────────── log-io: merge легаси-дублей ─────────────────────────────

describe('Волна 21: mergeSessionLogImport не теряет легаси-дубли слота и сохраняет round-trip', () => {
  const TS0 = 1_800_000_000_000;
  function logRow(over: Record<string, any> = {}): SSessionSetLog {
    return {
      id: 'a',
      planId: 'p1',
      date: '2026-12-01',
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      actualWeightKg: 80,
      actualReps: 3,
      missedReps: 0,
      made: true,
      ts: TS0,
      ...over,
    } as SSessionSetLog;
  }
  // Два легаси-дубля одного слота: разные id/date/ts.
  const A = logRow({ id: 'dup-a', date: '2026-12-01', ts: TS0 });
  const B = logRow({
    id: 'dup-b',
    date: '2026-12-02',
    ts: TS0 + 1000,
    actualWeightKg: 85,
    actualReps: 2,
    missedReps: 1,
    made: false,
  });

  it('round-trip собственного бэкапа с двумя дублями слота → skipped===2, added/updated 0, обе записи целы', () => {
    const backup = buildSessionLogBackupJson([A, B]);
    const parsed = parseSessionLogImportJson(backup);
    expect(parsed.ok).toBe(true);
    expect(parsed.logs).toEqual([A, B]);
    const merged = mergeSessionLogImport([A, B], parsed.logs!);
    expect(merged).toMatchObject({ added: 0, updated: 0, skipped: 2 });
    expect(merged.logs).toEqual([A, B]);
    expect(merged.warnings).toEqual([]);
  });

  it('импорт в пустой журнал двух легаси-дублей слота сохраняет обе записи', () => {
    const parsed = parseSessionLogImportJson(JSON.stringify([A, B]));
    expect(parsed.ok).toBe(true);
    const empty = mergeSessionLogImport([], parsed.logs!);
    expect(empty).toMatchObject({ added: 2, updated: 0, skipped: 0 });
    expect(empty.logs).toEqual([A, B]);
  });

  it('новая версия одной записи (тот же id, изменённые reps/ts) обновляет её, не удаляя вторую; повторный импорт — skipped', () => {
    const A2 = { ...A, actualWeightKg: 87.5, actualReps: 2, missedReps: 1, made: false, ts: TS0 + 5000 };
    const upd = mergeSessionLogImport([A, B], [A2]);
    expect(upd).toMatchObject({ added: 0, updated: 1, skipped: 0 });
    expect(upd.logs).toEqual([B, A2]);

    // Входящий бэкап с одной изменённой и одной неизменной записью: updated 1 + skipped 1.
    const mixed = mergeSessionLogImport([A, B], [A2, { ...B }]);
    expect(mixed).toMatchObject({ added: 0, updated: 1, skipped: 1 });
    expect(mixed.logs).toEqual([B, A2]);

    // Повторный импорт той же версии идемпотентен.
    const again = mergeSessionLogImport(upd.logs, [A2]);
    expect(again).toMatchObject({ added: 0, updated: 0, skipped: 1 });
    expect(again.logs).toEqual([B, A2]);
  });

  it('запись с новым id для слота добавляется, не удаляя существующие живые дубли', () => {
    const C = logRow({
      id: 'dup-c',
      date: '2026-12-03',
      ts: TS0 + 7000,
      actualWeightKg: 90,
      actualReps: 2,
      missedReps: 1,
      made: false,
    });
    const res = mergeSessionLogImport([A, B], [C]);
    expect(res).toMatchObject({ added: 1, updated: 0, skipped: 0 });
    expect(res.logs).toEqual([A, B, C]);
  });
});

// ───────────────────────────── log-io: нормализация skipped ─────────────────────────────

describe('Волна 21: parseSessionLogImportJson нормализует противоречивую skipped-запись', () => {
  it('skipped:true с фактом/rpe/distance/time → made=false, факт 0, rpe/дистанция/время сняты, warning; цель и note сохранены', () => {
    const raw = {
      planId: 'p1',
      date: '2026-12-01',
      week: 2,
      day: 3,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 1,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 100,
      actualReps: 5,
      missedReps: 0,
      made: true,
      skipped: true,
      rpe: 9,
      note: 'n',
      actualDistanceM: 10,
      actualTimeSec: 30,
      ts: 123,
      occurrence: 1,
    };
    const res = parseSessionLogImportJson(JSON.stringify([raw]));
    expect(res.ok).toBe(true);
    const log = res.logs![0] as any;
    expect(log.skipped).toBe(true);
    expect(log.made).toBe(false);
    expect(log.actualWeightKg).toBe(0);
    expect(log.actualReps).toBe(0);
    expect(log.missedReps).toBe(0);
    expect('rpe' in log).toBe(false);
    expect('actualDistanceM' in log).toBe(false);
    expect('actualTimeSec' in log).toBe(false);
    // Цель/метаданные/идентичность сохранены.
    expect(log.targetWeightKg).toBe(100);
    expect(log.targetReps).toBe(5);
    expect(log.note).toBe('n');
    expect(log.week).toBe(2);
    expect(log.day).toBe(3);
    expect(log.exerciseId).toBe('snatch');
    expect(log.exerciseName).toBe('Рывок');
    expect(log.sessionTag).toBe('snatch_day');
    expect(log.setIndex).toBe(1);
    expect(log.ts).toBe(123);
    expect(log.occurrence).toBe(1);
    expect(log.date).toBe('2026-12-01');
    expect(log.planId).toBe('p1');
    expect(log.id).toBe('p1|2026-12-01|w2|d3|snatch#1|s1');
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings![0]).toContain('запись 1: skipped-запись нормализована (факт обнулён)');
  });

  it('корректная skipped-запись (факт уже нулевой) → без изменений и без предупреждения', () => {
    const raw = {
      planId: 'p1',
      date: '2026-12-01',
      week: 2,
      day: 3,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 0,
      actualReps: 0,
      missedReps: 0,
      skipped: true,
      ts: 123,
    };
    const res = parseSessionLogImportJson(JSON.stringify([raw]));
    expect(res.ok).toBe(true);
    expect(res.warnings).toEqual([]);
    const log = res.logs![0] as any;
    expect(log.skipped).toBe(true);
    expect(log.made).toBe(false);
    expect(log.actualWeightKg).toBe(0);
    expect(log.actualReps).toBe(0);
    expect(log.missedReps).toBe(0);
    expect('rpe' in log).toBe(false);
    expect('actualDistanceM' in log).toBe(false);
    expect('actualTimeSec' in log).toBe(false);
    expect(log.id).toBe('p1|2026-12-01|w2|d3|snatch|s0');
  });
});
