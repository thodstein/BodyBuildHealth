/**
 * ta-log-progress-2026-12.test.ts — прогресс по журналу сессий (волна 8).
 * Проверяет переиспользование sessionLogAnalytics/cycleReport/sessionSummary/estimateE1RM,
 * фильтр planId, окна 7д (nowMs), сессии/лимит, advisories, формат текста.
 */
import { describe, it, expect } from 'vitest';
import { buildLogProgress, formatLogProgressText } from '../strength-sport-log-progress.engine';
import { buildWeekProgress, uniquePlanLogsByWeek } from '../strength-sport-plan-history.engine';
import {
  SESSION_LOG_KEY,
  cyclePrEvents,
  cycleReport,
  estimateE1RM,
  sessionLogAnalytics,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

function makePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-log',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 3,
                reps: '3',
                workSets: [
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                ],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'intensification',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '2',
                workSets: [
                  { weight: 85, reps: 2, pct: 85 },
                  { weight: 85, reps: 2, pct: 85 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 2, daysPerWeek: 2 },
    ...over,
  } as any;
}

function log(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l',
    planId: 'p-log',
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
    ts: NOW - 3 * DAY,
    ...over,
  } as any;
}

describe('log progress: движок', () => {
  it('null-план → null; пустой журнал → hasLogs=false, плановый лифт с нулевым фактом, честный note', () => {
    expect(buildLogProgress(null, [])).toBeNull();
    const r = buildLogProgress(makePlan(), [])!;
    expect(r).not.toBeNull();
    expect(r.hasLogs).toBe(false);
    // Волна 16 (P2-4): плановое упражнение без единого лога не исчезает из lifts —
    // строка с нулевым фактом и adherence 0 (byWeek пуст: динамика только по логам).
    expect(r.lifts).toHaveLength(1);
    expect(r.lifts[0]).toMatchObject({
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      attempts: 0,
      made: 0,
      makePct: null,
      bestE1rmKg: 0,
      bestWeightKg: 0,
      plannedSets: 5,
      plannedTonnageKg: 1060,
      doneTonnageKg: 0,
      adherencePct: 0,
      byWeek: [],
    });
    expect(r.lifts.every((l) => l.byWeek.length === 0)).toBe(true);
    expect(r.sessions).toEqual([]);
    expect(r.totalPrs).toBe(0);
    expect(r.warnings).toEqual([]);
    expect(r.note).toContain('Эпли');
    expect(r.note).toContain('не медицинская рекомендация');
    expect(r.analytics.totalSets).toBe(0);
  });

  it('фильтр planId, аналитика/лифты/e1RM, цикл-отчёт и PR совпадают с существующими движками', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      log({ id: 'l1', setIndex: 0, ts: NOW - 3 * DAY }),
      log({
        id: 'l2',
        setIndex: 1,
        actualWeightKg: 85,
        actualReps: 3,
        targetWeightKg: 85,
        targetReps: 3,
        ts: NOW - 3 * DAY,
      }),
      log({ id: 'l3', setIndex: 2, made: false, actualWeightKg: 80, actualReps: 2, missedReps: 1, ts: NOW - 3 * DAY }),
      log({
        id: 'w2',
        week: 2,
        setIndex: 0,
        actualWeightKg: 90,
        actualReps: 3,
        targetWeightKg: 90,
        targetReps: 3,
        ts: NOW - 10 * DAY,
      }),
      log({ id: 'foreign', planId: 'other-plan', exerciseId: 'cleanJerk', exerciseName: 'Толчок', ts: NOW - 1 * DAY }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;

    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    expect(r.hasLogs).toBe(true);
    expect(r.analytics).toEqual(sessionLogAnalytics(plan, logs, { nowMs: NOW }));
    expect(r.cycle).toEqual(cycleReport(plan, logs));
    expect(r.totalPrs).toBe(r.cycle.weeks.reduce((a, w) => a + w.prs, 0));
    expect(r.totalPrs).toBeGreaterThan(0);
    expect(r.prEvents.length).toBe(r.totalPrs);
    expect(r.lifts.map((l) => l.exerciseId)).toEqual(['snatch']);
    const lift = r.lifts[0];
    expect(lift.attempts).toBe(4);
    expect(lift.made).toBe(3);
    expect(lift.makePct).toBe(75);
    expect(lift.bestE1rmKg).toBe(
      Math.round(Math.max(estimateE1RM(85, 3), estimateE1RM(90, 3), estimateE1RM(80, 2)) * 10) / 10,
    );
    expect(lift.bestWeightKg).toBe(90);
    // Волна 15: план vs факт по лифту (новые поля обязательны, тесты обновлены осознанно).
    expect(lift.plannedSets).toBe(5);
    expect(lift.plannedTonnageKg).toBe(1060);
    expect(lift.doneTonnageKg).toBe(925);
    expect(lift.adherencePct).toBe(80);
    expect(lift.byWeek.map((w) => w.week)).toEqual([1, 2]);
    expect(lift.byWeek[0]).toEqual({
      week: 1,
      attempts: 3,
      made: 2,
      skipped: 0,
      bestE1rmKg: Math.round(Math.max(estimateE1RM(80, 3), estimateE1RM(85, 3), estimateE1RM(80, 2)) * 10) / 10,
      bestWeightKg: 85,
      plannedSets: 3,
      plannedTonnageKg: 720,
      doneTonnageKg: 655,
      adherencePct: 100,
    });
    expect(lift.byWeek[1]).toEqual({
      week: 2,
      attempts: 1,
      made: 1,
      skipped: 0,
      bestE1rmKg: Math.round(estimateE1RM(90, 3) * 10) / 10,
      bestWeightKg: 90,
      plannedSets: 2,
      plannedTonnageKg: 340,
      doneTonnageKg: 270,
      adherencePct: 50,
    });
    expect(r.analytics.recent7dVolumeKg).toBeGreaterThan(0);
    expect(r.analytics.prev7dVolumeKg).toBeGreaterThan(0);
    expect(r.analytics.byBand.length).toBe(5);
    expect(r.bands).toEqual(r.analytics.byBand);
  });

  it('сессии: группировка week+day, сортировка по свежести, sessionLimit, метрики sessionSummary', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      log({ id: 'a', week: 1, day: 1, ts: NOW - 30 * DAY, date: '2026-11-01' }),
      log({ id: 'b', week: 2, day: 1, ts: NOW - 5 * DAY, date: '2026-11-25', actualWeightKg: 85, actualReps: 2 }),
    ];
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(r.sessions.map((s) => `${s.week}:${s.day}`)).toEqual(['2:1', '1:1']);
    expect(r.sessions[0].loggedSets).toBe(1);
    expect(r.sessions[0].plannedSets).toBe(2);
    expect(r.sessions[0].madeSets).toBe(1);
    expect(r.sessions[0].volumeKg).toBe(170);
    expect(r.sessions[0].madePct).toBe(100);

    const limited = buildLogProgress(plan, logs, { nowMs: NOW, sessionLimit: 1 })!;
    expect(limited.sessions.length).toBe(1);
    expect(limited.sessions[0].week).toBe(2);
  });

  it('advisories (≥6 промахов) → warnings с текстами sessionLogAnalytics, без новых порогов', () => {
    const plan = makePlan({ id: 'p-adv' });
    const logs = Array.from({ length: 6 }, (_, i) =>
      log({
        id: `bad${i}`,
        planId: 'p-adv',
        setIndex: i,
        made: false,
        actualWeightKg: 80,
        actualReps: 2,
        missedReps: 1,
        ts: NOW - 2 * DAY,
      }),
    );
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.warnings[0]).toContain('0%');
    expect(r.warnings).toEqual(r.analytics.advisories.map((a) => a.text));
  });

  it('formatLogProgressText: null/пустой/с логикой, оговорка Эпли, без PMID/http', () => {
    expect(formatLogProgressText(null)).toContain('Журнал сессий пуст');
    const empty = buildLogProgress(makePlan(), [])!;
    expect(formatLogProgressText(empty)).toContain('Журнал сессий пуст');
    const full = buildLogProgress(makePlan(), [log({ ts: NOW - 1 * DAY })], { nowMs: NOW })!;
    const text = formatLogProgressText(full);
    expect(text).toContain('Прогресс по журналу');
    expect(text).toContain('Сетов: 1/1');
    expect(text).toContain('Рывок');
    expect(text).toContain('Эпли');
    expect(text).toContain('не медицинская рекомендация');
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);
  });

  it('weeks/totals: база buildWeekProgress, лучший e1RM/вес по неделе, суммы и clampPct, чужой planId не влияет', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      log({ id: 'l1', setIndex: 0, ts: NOW - 3 * DAY }),
      log({
        id: 'l2',
        setIndex: 1,
        actualWeightKg: 85,
        actualReps: 3,
        targetWeightKg: 85,
        targetReps: 3,
        ts: NOW - 3 * DAY,
      }),
      log({ id: 'l3', setIndex: 2, made: false, actualWeightKg: 80, actualReps: 2, missedReps: 1, ts: NOW - 3 * DAY }),
      log({
        id: 'w2',
        week: 2,
        setIndex: 0,
        actualWeightKg: 90,
        actualReps: 3,
        targetWeightKg: 90,
        targetReps: 3,
        ts: NOW - 10 * DAY,
      }),
      log({
        id: 'foreign',
        planId: 'other-plan',
        week: 1,
        setIndex: 0,
        exerciseId: 'snatch',
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 1 * DAY,
      }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;

    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    expect(r.weeks.length).toBe(2);
    expect(r.weeks.map(({ bestE1rmKg, bestWeightKg, ...w }) => w)).toEqual(buildWeekProgress(plan, logs));
    expect(r.weeks[0]).toMatchObject({
      week: 1,
      plannedSets: 3,
      doneSets: 3,
      madeSets: 2,
      donePct: 100,
      madePct: 67,
      tonnagePlannedKg: 720,
      tonnageDoneKg: 655,
      bestWeightKg: 85,
    });
    expect(r.weeks[0].bestE1rmKg).toBe(
      Math.round(Math.max(estimateE1RM(80, 3), estimateE1RM(85, 3), estimateE1RM(80, 2)) * 10) / 10,
    );
    expect(r.weeks[0].bestE1rmKg).toBe(93.5);
    expect(r.weeks[1]).toMatchObject({
      week: 2,
      plannedSets: 2,
      doneSets: 1,
      madeSets: 1,
      donePct: 50,
      madePct: 100,
      tonnagePlannedKg: 340,
      tonnageDoneKg: 270,
      bestE1rmKg: 99,
      bestWeightKg: 90,
    });
    // Чужой planId (200 кг) не влияет на недельный лучший вес/e1RM.
    expect(r.weeks[0].bestWeightKg).toBe(85);
    expect(r.totals).toEqual({
      plannedSets: 5,
      doneSets: 4,
      skippedSets: 0,
      madeSets: 3,
      donePct: 80,
      madePct: 75,
      tonnagePlannedKg: 1060,
      tonnageDoneKg: 925,
    });
  });

  it('пустой журнал: недельные фактические метрики и totals — честные нули, план сохранён', () => {
    const plan = makePlan();
    const r = buildLogProgress(plan, [])!;
    expect(r.weeks.length).toBe(2);
    expect(r.weeks.map(({ bestE1rmKg, bestWeightKg, ...w }) => w)).toEqual(buildWeekProgress(plan, []));
    for (const w of r.weeks) {
      expect(w.doneSets).toBe(0);
      expect(w.madeSets).toBe(0);
      expect(w.donePct).toBe(0);
      expect(w.madePct).toBe(0);
      expect(w.tonnageDoneKg).toBe(0);
      expect(w.bestE1rmKg).toBe(0);
      expect(w.bestWeightKg).toBe(0);
    }
    expect(r.totals).toEqual({
      plannedSets: 5,
      doneSets: 0,
      skippedSets: 0,
      madeSets: 0,
      donePct: 0,
      madePct: 0,
      tonnagePlannedKg: 1060,
      tonnageDoneKg: 0,
    });
  });

  it('дубль того же сета (разные id/нагрузка) не завышает e1RM/лучший вес недели и лифтов', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'dup-old', setIndex: 0, actualWeightKg: 100, actualReps: 1, ts: NOW - 2 * DAY }),
      log({ id: 'dup-new', setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 1 * DAY }),
    ];
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const expE1 = Math.round(estimateE1RM(80, 3) * 10) / 10;
    const w1 = r.weeks.find((w) => w.week === 1)!;
    expect(w1.doneSets).toBe(1);
    expect(w1.tonnageDoneKg).toBe(240);
    expect(w1.bestWeightKg).toBe(80);
    expect(w1.bestE1rmKg).toBe(expE1);
    const lift = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    // Лифты (attempts/made/makePct, лучший вес/e1RM, byWeek) — по уникальным сетам.
    expect(lift.attempts).toBe(1);
    expect(lift.made).toBe(1);
    expect(lift.makePct).toBe(100);
    expect(lift.bestWeightKg).toBe(80);
    expect(lift.bestE1rmKg).toBe(expE1);
    expect(lift.byWeek).toEqual([
      {
        week: 1,
        attempts: 1,
        made: 1,
        skipped: 0,
        bestE1rmKg: expE1,
        bestWeightKg: 80,
        plannedSets: 3,
        plannedTonnageKg: 720,
        doneTonnageKg: 240,
        adherencePct: 33.3,
      },
    ]);
    // Уникальные логи — тот же дедуп, что в buildWeekProgress.
    const uniq = uniquePlanLogsByWeek(plan, logs).get(1) ?? [];
    expect(uniq.length).toBe(1);
    expect(uniq[0].id).toBe('dup-new');
  });

  it('byWeek: только недели с уникальными логами лифта; округление 0.1; невалидная неделя/чужой planId не влияют; вход не мутирован', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      log({ id: 'a1', setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true, ts: NOW - 3 * DAY }),
      log({
        id: 'a2',
        setIndex: 1,
        actualWeightKg: 85,
        actualReps: 2,
        made: false,
        missedReps: 1,
        ts: NOW - 3 * DAY,
      }),
      log({ id: 'b1', week: 2, setIndex: 0, actualWeightKg: 90, actualReps: 3, made: true, ts: NOW - 10 * DAY }),
      log({
        id: 'foreign',
        planId: 'other-plan',
        week: 1,
        setIndex: 0,
        exerciseId: 'snatch',
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 1 * DAY,
      }),
      log({
        id: 'jerk-noweek',
        exerciseId: 'cleanJerk',
        exerciseName: 'Толчок',
        week: Number.NaN,
        setIndex: 0,
        ts: NOW - 2 * DAY,
      }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;

    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    const snatch = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    const expW1 = Math.round(Math.max(estimateE1RM(80, 3), estimateE1RM(85, 2)) * 10) / 10;
    expect(expW1).toBe(90.7);
    expect(snatch.byWeek).toEqual([
      {
        week: 1,
        attempts: 2,
        made: 1,
        skipped: 0,
        bestE1rmKg: expW1,
        bestWeightKg: 85,
        plannedSets: 3,
        plannedTonnageKg: 720,
        doneTonnageKg: 410,
        adherencePct: 66.7,
      },
      {
        week: 2,
        attempts: 1,
        made: 1,
        skipped: 0,
        bestE1rmKg: 99,
        bestWeightKg: 90,
        plannedSets: 2,
        plannedTonnageKg: 340,
        doneTonnageKg: 270,
        adherencePct: 50,
      },
    ]);
    // Лифт без валидной недели (NaN) не входит в lifts (по уникальным сетам с валидной неделей),
    // но остаётся в сырой аналитике; чужой planId (200 кг) не влияет на лучший вес/e1RM.
    expect(r.lifts.find((l) => l.exerciseId === 'cleanJerk')).toBeUndefined();
    expect(r.analytics.byExercise.find((e) => e.exerciseId === 'cleanJerk')).toBeTruthy();
    expect(snatch.bestWeightKg).toBe(90);
    expect(snatch.bestE1rmKg).toBe(99);
  });

  it('formatLogProgressText: строка «по неделям» у лифта, 0 e1RM → «—», без PMID/http', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'one', setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true, ts: NOW - 1 * DAY }),
      log({
        id: 'zero',
        week: 2,
        setIndex: 0,
        actualWeightKg: 0,
        actualReps: 0,
        made: false,
        missedReps: 1,
        ts: NOW - 2 * DAY,
      }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const lift = report.lifts[0];
    expect(lift.byWeek.map((w) => w.week)).toEqual([1, 2]);
    expect(lift.byWeek[0].bestE1rmKg).toBe(88);
    expect(lift.byWeek[1].bestE1rmKg).toBe(0);
    expect(lift.byWeek[1].bestWeightKg).toBe(0);
    const text = formatLogProgressText(report);
    expect(text).toContain('  по неделям: нед 1 — 88 кг · нед 2 — —');
    expect(text).not.toContain('лучший e1RM 0 кг');
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);
  });

  it('formatLogProgressText: итог «План vs факт» и строки недель (пустая неделя — честно), без PMID/http', () => {
    const plan = makePlan();
    const logs = [log({ id: 'one', setIndex: 0, ts: NOW - 1 * DAY })];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const text = formatLogProgressText(report);
    expect(text).toContain('План vs факт: сеты 1/5 (20%) · тоннаж 240/1060 кг · сделано 1 (100%)');
    expect(text).toContain('- нед 1: 1/3 сетов (33%) · тоннаж 240/720 кг · лучший e1RM 88 кг (Эпли)');
    expect(text).toContain('- нед 2: 0/2 сетов · нет записей в журнале');
    expect(text).not.toContain('- нед 2: 0/2 сетов (0%)');
    expect(text).not.toContain('лучший e1RM 0 кг');
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);
  });

  it('byWeek: сортировка по неделям плана (логи 2-й раньше 1-й), неделя вне плана — после; вход не мутирован', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'w2', week: 2, setIndex: 0, actualWeightKg: 90, actualReps: 3, made: true, ts: NOW - 1 * DAY }),
      log({ id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true, ts: NOW - 2 * DAY }),
      log({ id: 'w5', week: 5, setIndex: 0, actualWeightKg: 100, actualReps: 1, made: true, ts: NOW - 3 * DAY }),
    ];
    const before = JSON.stringify(logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const lift = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(lift.byWeek.map((w) => w.week)).toEqual([1, 2, 5]);
    expect(lift.attempts).toBe(3);
    expect(JSON.stringify(logs)).toBe(before);
  });

  it('formatLogProgressText: лифт с нулевым e1RM/весом → «—», без ложных «0 кг»', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'z', setIndex: 0, actualWeightKg: 0, actualReps: 0, made: false, missedReps: 1, ts: NOW - 1 * DAY }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const lift = report.lifts[0];
    expect(lift.bestE1rmKg).toBe(0);
    expect(lift.bestWeightKg).toBe(0);
    const text = formatLogProgressText(report);
    expect(text).toContain('лучший e1RM —; лучший вес —');
    expect(text).not.toContain('лучший e1RM 0 кг');
    expect(text).not.toContain('лучший вес 0 кг');
  });

  it('SESSION_LOG_KEY доступен для UI-теста (контракт ключа не менялся)', () => {
    expect(SESSION_LOG_KEY).toBe('he_ss_session_log_v1');
  });

  it('cyclePrEvents: первая/единственная неделя — база без истории, PR-событий нет', () => {
    const plan = makePlan();
    const logs = [log({ id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 3 * DAY })];
    expect(cyclePrEvents(plan, logs)).toEqual([]);
    expect(cyclePrEvents(plan, [])).toEqual([]);
  });

  it('cyclePrEvents: неделя 2 e1RM 99 > недели 1 e1RM 88 → одно событие с round1', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 3 * DAY }),
      log({
        id: 'w2',
        week: 2,
        setIndex: 0,
        actualWeightKg: 90,
        actualReps: 3,
        targetWeightKg: 90,
        targetReps: 3,
        ts: NOW - 10 * DAY,
      }),
    ];
    const before = JSON.stringify(logs);
    const events = cyclePrEvents(plan, logs);
    expect(JSON.stringify(logs)).toBe(before);
    expect(events).toEqual([{ week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 99, prevBestKg: 88 }]);
  });

  it('cyclePrEvents: лог ниже/равный рекорду — не событие; чужой planId и неделя вне плана отфильтрованы', () => {
    const plan = makePlan();
    // Равный рекорд (90×3 = 99 в обеих неделях) и нижний (80×3 = 88) — не PR.
    const equalLogs = [
      log({ id: 'eq1', week: 1, setIndex: 0, actualWeightKg: 90, actualReps: 3, ts: NOW - 3 * DAY }),
      log({ id: 'eq2', week: 2, setIndex: 0, actualWeightKg: 90, actualReps: 3, ts: NOW - 2 * DAY }),
    ];
    expect(cyclePrEvents(plan, equalLogs)).toEqual([]);
    const lowerLogs = [
      log({ id: 'lo1', week: 1, setIndex: 0, actualWeightKg: 90, actualReps: 3, ts: NOW - 3 * DAY }),
      log({ id: 'lo2', week: 2, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 2 * DAY }),
    ];
    expect(cyclePrEvents(plan, lowerLogs)).toEqual([]);

    // Чужой planId (200×5) не даёт истории и не попадает в события; неделя 5 вне плана — не событие.
    const filtered = cyclePrEvents(plan, [
      log({ id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 3 * DAY }),
      log({
        id: 'foreign',
        planId: 'other-plan',
        week: 2,
        setIndex: 0,
        exerciseId: 'snatch',
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 2 * DAY,
      }),
      log({ id: 'w5', week: 5, setIndex: 0, actualWeightKg: 100, actualReps: 3, ts: NOW - 1 * DAY }),
    ]);
    expect(filtered).toEqual([]);
    // Лог плана в неделе 2 ниже, но чужой planId не должен завышать prevBestKg.
    const mixed = cyclePrEvents(plan, [
      log({ id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 3 * DAY }),
      log({
        id: 'foreign',
        planId: 'other-plan',
        week: 1,
        setIndex: 0,
        exerciseId: 'snatch',
        actualWeightKg: 200,
        actualReps: 5,
        ts: NOW - 2 * DAY,
      }),
      log({ id: 'w2', week: 2, setIndex: 0, actualWeightKg: 90, actualReps: 3, ts: NOW - 1 * DAY }),
    ]);
    expect(mixed).toEqual([{ week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 99, prevBestKg: 88 }]);
  });

  it('cyclePrEvents: сортировка неделя ↑, e1rmKg ↓, exerciseId; вход не мутирован', () => {
    const plan = makePlan();
    const logs = [
      log({
        id: 'w2-sn',
        week: 2,
        setIndex: 0,
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        actualWeightKg: 90,
        actualReps: 3,
        ts: NOW - 1 * DAY,
      }),
      log({
        id: 'w2-cj',
        week: 2,
        setIndex: 0,
        exerciseId: 'cleanJerk',
        exerciseName: 'Толчок',
        actualWeightKg: 110,
        actualReps: 3,
        ts: NOW - 1 * DAY,
      }),
      log({
        id: 'w1-sn',
        week: 1,
        setIndex: 0,
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        actualWeightKg: 80,
        actualReps: 3,
        ts: NOW - 3 * DAY,
      }),
      log({
        id: 'w1-cj',
        week: 1,
        setIndex: 0,
        exerciseId: 'cleanJerk',
        exerciseName: 'Толчок',
        actualWeightKg: 100,
        actualReps: 3,
        ts: NOW - 3 * DAY,
      }),
      log({
        id: 'w2-bs',
        week: 2,
        setIndex: 0,
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        actualWeightKg: 140,
        actualReps: 3,
        ts: NOW - 1 * DAY,
      }),
      log({
        id: 'w1-bs',
        week: 1,
        setIndex: 0,
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        actualWeightKg: 130,
        actualReps: 3,
        ts: NOW - 3 * DAY,
      }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const events = cyclePrEvents(plan, logs);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    expect(events.map((e) => e.exerciseId)).toEqual(['backSquat', 'cleanJerk', 'snatch']);
    expect(events.every((e) => e.week === 2)).toBe(true);
    expect(events.map((e) => e.e1rmKg)).toEqual([154, 121, 99]);
  });

  it('cyclePrEvents: предыдущий максимум 0 (0×0 в неделе 1) → событие есть, но текст без ложного «0 кг»', () => {
    const plan = makePlan();
    const logs = [
      log({
        id: 'zero-w1',
        week: 1,
        setIndex: 0,
        actualWeightKg: 0,
        actualReps: 0,
        made: false,
        missedReps: 1,
        ts: NOW - 2 * DAY,
      }),
      log({ id: 'w2', week: 2, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 1 * DAY }),
    ];
    const events = cyclePrEvents(plan, logs);
    expect(events).toEqual([{ week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 88, prevBestKg: 0 }]);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(r.totalPrs).toBe(1);
    expect(r.prEvents.length).toBe(r.totalPrs);
    const text = formatLogProgressText(r);
    expect(text).toContain('- нед 2 · Рывок: e1RM 88 кг (было —)');
    expect(text).not.toContain('было 0 кг');
  });

  it('cyclePrEvents: несколько сетов/сырой дубль одной недели → одно PR-событие на упражнение (волна 14)', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'base', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 3 * DAY }),
      log({
        id: 'hi1',
        week: 2,
        setIndex: 0,
        actualWeightKg: 90,
        actualReps: 3,
        targetWeightKg: 90,
        targetReps: 3,
        ts: NOW - 2 * DAY,
      }),
      log({
        id: 'hi2',
        week: 2,
        setIndex: 1,
        actualWeightKg: 95,
        actualReps: 3,
        targetWeightKg: 95,
        targetReps: 3,
        ts: NOW - 2 * DAY,
      }),
      log({
        id: 'hi2-dup',
        week: 2,
        setIndex: 1,
        actualWeightKg: 95,
        actualReps: 3,
        targetWeightKg: 95,
        targetReps: 3,
        ts: NOW - 1 * DAY,
      }),
    ];
    const events = cyclePrEvents(plan, logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    // Обновлено осознанно (волна 14, ss-wave14-unified-log-policy): по единой политике
    // сырой дубль слота и несколько сетов недели больше не дают несколько PR-хитов —
    // одно событие на (week, exerciseId) с лучшим e1RM недели (95×3 = 104.5), как в cycleReport.
    expect(events).toEqual([{ week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 104.5, prevBestKg: 88 }]);
    expect(r.totalPrs).toBe(1);
    expect(r.prEvents.length).toBe(r.totalPrs);
  });

  it('buildLogProgress: prEvents согласован с totalPrs/cycleReport; текст содержит блок PR и без PMID/http', () => {
    const plan = makePlan();
    const logs = [
      log({ id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 3 * DAY }),
      log({
        id: 'w2',
        week: 2,
        setIndex: 0,
        actualWeightKg: 90,
        actualReps: 3,
        targetWeightKg: 90,
        targetReps: 3,
        ts: NOW - 2 * DAY,
      }),
    ];
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(r.cycle).toEqual(cycleReport(plan, logs));
    expect(r.totalPrs).toBe(1);
    expect(r.prEvents.length).toBe(r.totalPrs);
    expect(r.prEvents).toEqual([{ week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 99, prevBestKg: 88 }]);
    const text = formatLogProgressText(r);
    expect(text).toContain('PR по неделям (cycleReport): 1');
    expect(text).toContain('PR (e1RM выше лучшего в более ранних неделях):');
    expect(text).toContain('- нед 2 · Рывок: e1RM 99 кг (было 88 кг)');
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);

    // Без PR (только неделя 1 — база) заголовка блока нет, строка итога остаётся.
    const noPr = buildLogProgress(plan, [log({ id: 'only-w1', week: 1, ts: NOW - 1 * DAY })], { nowMs: NOW })!;
    const noPrText = formatLogProgressText(noPr);
    expect(noPr.totalPrs).toBe(0);
    expect(noPr.prEvents).toEqual([]);
    expect(noPrText).toContain('PR по неделям (cycleReport): 0');
    expect(noPrText).not.toContain('PR (e1RM выше лучшего в более ранних неделях):');
    expect(noPrText).not.toMatch(/PMID/i);
    expect(noPrText).not.toMatch(/https?:\/\//i);
  });

  it('волна 15: план vs факт по лифту (planned*/doneTonnage/adherence), sets fallback, план-недели без факта, невалидные week/day отфильтрованы; вход не мутирован', () => {
    const plan = makePlan({
      weeks: 3,
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              sessionTag: 'snatch_day',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  sets: 99, // workSets — массив, поэтому план берётся из workSets.length (2), а не sets
                  workSets: [
                    { weight: 80, reps: 3 },
                    { weight: 80, reps: 3 },
                  ],
                },
                {
                  id: 'clean_and_jerk',
                  name: 'Толчок',
                  sets: 3, // workSets нет → fallback на sets
                },
              ],
            },
          ],
        },
        {
          week: 2,
          phase: 'intensification',
          sessions: [
            {
              day: 1,
              sessionTag: 'snatch_day',
              exercises: [{ id: 'snatch', name: 'Рывок', sets: 1, workSets: [{ weight: 90, reps: 2 }] }],
            },
          ],
        },
        {
          week: 3,
          phase: 'peaking',
          sessions: [
            {
              day: 1,
              sessionTag: 'snatch_day',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  sets: 2,
                  workSets: [
                    { weight: 100, reps: 2 },
                    { weight: 'bad', reps: 3 }, // неконечный вес: сет в плане есть, в тоннаж не входит
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const logs: SSessionSetLog[] = [
      log({
        id: 's1',
        planId: 'p-log',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 80,
        actualReps: 3,
        made: true,
        ts: NOW - 3 * DAY,
      }),
      log({
        id: 's2',
        planId: 'p-log',
        week: 1,
        day: 1,
        setIndex: 1,
        actualWeightKg: 85,
        actualReps: 2,
        made: false,
        ts: NOW - 3 * DAY,
      }),
      log({
        id: 'c1',
        planId: 'p-log',
        week: 1,
        day: 1,
        exerciseId: 'clean_and_jerk',
        exerciseName: 'Толчок',
        setIndex: 0,
        actualWeightKg: 60,
        actualReps: 3,
        made: true,
        ts: NOW - 3 * DAY,
      }),
      // Неделя вне плана: факт есть, плана нет → adherence null, planned* = 0.
      log({
        id: 's4',
        planId: 'p-log',
        week: 4,
        day: 1,
        setIndex: 0,
        actualWeightKg: 100,
        actualReps: 1,
        made: true,
        ts: NOW - 2 * DAY,
      }),
      // Невалидные week/day не должны попадать в sessions/byWeek/lifts.
      log({ id: 'w0', week: 0, day: 0, setIndex: 0, actualWeightKg: 500, actualReps: 1, ts: NOW - DAY }),
      log({ id: 'wnan', week: Number.NaN, day: 1, setIndex: 0, actualWeightKg: 500, actualReps: 1, ts: NOW - DAY }),
      log({ id: 'wfrac', week: 1.5, day: 1, setIndex: 0, actualWeightKg: 500, actualReps: 1, ts: NOW - DAY }),
      log({ id: 'd0', week: 1, day: 0, setIndex: 0, actualWeightKg: 500, actualReps: 1, ts: NOW - DAY }),
      log({ id: 'dnan', week: 1, day: Number.NaN, setIndex: 0, actualWeightKg: 500, actualReps: 1, ts: NOW - DAY }),
      log({ id: 'dfrac', week: 1, day: 1.5, setIndex: 0, actualWeightKg: 500, actualReps: 1, ts: NOW - DAY }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    const snatch = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(snatch.attempts).toBe(3);
    expect(snatch.made).toBe(2);
    // План: нед1 2×80×3=480, нед2 1×90×2=180, нед3 1×100×2=200 (второй сет с 'bad' — только сет).
    expect(snatch.plannedSets).toBe(5);
    expect(snatch.plannedTonnageKg).toBe(860);
    // Факт: 80×3 + 85×2 + 100×1 = 240 + 170 + 100 = 510.
    expect(snatch.doneTonnageKg).toBe(510);
    expect(snatch.adherencePct).toBe(60);
    expect(snatch.byWeek.map((w) => w.week)).toEqual([1, 4]);
    expect(snatch.byWeek[0]).toEqual({
      week: 1,
      attempts: 2,
      made: 1,
      skipped: 0,
      bestE1rmKg: Math.round(estimateE1RM(85, 2) * 10) / 10,
      bestWeightKg: 85,
      plannedSets: 2,
      plannedTonnageKg: 480,
      doneTonnageKg: 410,
      adherencePct: 100,
    });
    expect(snatch.byWeek[1]).toEqual({
      week: 4,
      attempts: 1,
      made: 1,
      skipped: 0,
      bestE1rmKg: Math.round(estimateE1RM(100, 1) * 10) / 10,
      bestWeightKg: 100,
      plannedSets: 0,
      plannedTonnageKg: 0,
      doneTonnageKg: 100,
      adherencePct: null,
    });

    const cj = r.lifts.find((l) => l.exerciseId === 'clean_and_jerk')!;
    expect(cj.plannedSets).toBe(3);
    expect(cj.plannedTonnageKg).toBe(0);
    expect(cj.doneTonnageKg).toBe(180);
    expect(cj.adherencePct).toBe(33.3);
    expect(cj.byWeek).toEqual([
      {
        week: 1,
        attempts: 1,
        made: 1,
        skipped: 0,
        bestE1rmKg: Math.round(estimateE1RM(60, 3) * 10) / 10,
        bestWeightKg: 60,
        plannedSets: 3,
        plannedTonnageKg: 0,
        doneTonnageKg: 180,
        adherencePct: 33.3,
      },
    ]);

    // Сессии: только целые week>=1 и day>=1; группа «0:0»/NaN/дробные не создают записей.
    expect(r.sessions.map((s) => `${s.week}:${s.day}`)).toEqual(['4:1', '1:1']);
    expect(
      r.sessions.every((s) => Number.isInteger(s.week) && s.week >= 1 && Number.isInteger(s.day) && s.day >= 1),
    ).toBe(true);
    // 500 кг из невалидных week/day не попали в лучший вес/e1RM.
    expect(snatch.bestWeightKg).toBe(100);
    expect(snatch.bestE1rmKg).toBe(Math.round(estimateE1RM(100, 1) * 10) / 10);
  });
});
