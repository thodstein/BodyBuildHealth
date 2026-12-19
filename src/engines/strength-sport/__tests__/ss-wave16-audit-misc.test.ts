/**
 * ss-wave16-audit-misc.test.ts — волна 16, аудит P2-4/P3 (движковые фиксы ТА/стронг):
 *  - P2-4: плановые упражнения без единого лога не исчезают из lifts/adherence;
 *  - P3: общий plannedSetsForExerciseSS для legacy-плана (без workSets) в buildWeekProgress и log-progress;
 *  - P3: боль — зелёный без замера утра честно говорит «утро не замерено / прогрессию решай осторожно».
 */
import { describe, it, expect } from 'vitest';
import { buildLogProgress } from '../strength-sport-log-progress.engine';
import { buildWeekProgress, plannedSetsForExerciseSS } from '../strength-sport-plan-history.engine';
import { assessPainSS } from '../strength-sport-safety-advisory.engine';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

function makePlan(weeksData: any[], over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-w16-misc',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: Array.isArray(weeksData) ? weeksData.length : 1,
    patternId: 'pattern-3',
    weeksData,
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: Array.isArray(weeksData) ? weeksData.length : 1,
      daysPerWeek: 2,
    },
    ...over,
  } as any;
}

function log(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l',
    planId: 'p-w16-misc',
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

describe('P2-4: плановые упражнения без факта видны в lifts/adherence', () => {
  function planWithMissing(): StrengthSportPlan {
    return makePlan([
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
                sets: 2,
                workSets: [
                  { weight: 80, reps: 3 },
                  { weight: 80, reps: 3 },
                ],
              },
              {
                id: 'cleanJerk',
                name: 'Толчок',
                sets: 3,
                workSets: [
                  { weight: 100, reps: 2 },
                  { weight: 100, reps: 2 },
                  { weight: 100, reps: 2 },
                ],
              },
              // Legacy-план без workSets: число сетов берётся из sets.
              { id: 'frontSquat', name: 'Фронт-присед', sets: 2 },
              // Нулевой план — не добавляем в lifts.
              { id: 'emptyPlan', name: 'Пусто', sets: 0 },
            ],
          },
        ],
      },
    ]);
  }

  it('пропущенное упражнение плана появляется с нулевым фактом и adherence 0, после лифтов с попытками', () => {
    const plan = planWithMissing();
    const logs: SSessionSetLog[] = [
      log({ id: 's1', setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      // Лог упражнения вне плана: остаётся (он в журнале), но planned* = 0 / adherence null.
      log({
        id: 'bs1',
        exerciseId: 'backSquat',
        exerciseName: 'Присед',
        setIndex: 0,
        actualWeightKg: 140,
        actualReps: 3,
        made: true,
      }),
    ];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;

    // Вход не мутирован.
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    // Пустой план-лифт присутствует, хотя логов нет вовсе.
    const cj = r.lifts.find((l) => l.exerciseId === 'cleanJerk')!;
    expect(cj).toEqual({
      exerciseId: 'cleanJerk',
      exerciseName: 'Толчок',
      attempts: 0,
      made: 0,
      makePct: null,
      bestE1rmKg: 0,
      bestWeightKg: 0,
      plannedSets: 3,
      plannedTonnageKg: 600,
      doneTonnageKg: 0,
      adherencePct: 0,
      skipped: 0,
      byWeek: [],
    });

    const fs = r.lifts.find((l) => l.exerciseId === 'frontSquat')!;
    expect(fs.attempts).toBe(0);
    expect(fs.plannedSets).toBe(2);
    expect(fs.plannedTonnageKg).toBe(0);
    expect(fs.adherencePct).toBe(0);
    expect(fs.byWeek).toEqual([]);

    // Нулевой план-сет не добавляет строку; упражнение вне плана не получает planned*.
    expect(r.lifts.find((l) => l.exerciseId === 'emptyPlan')).toBeUndefined();
    const bs = r.lifts.find((l) => l.exerciseId === 'backSquat')!;
    expect(bs.attempts).toBe(1);
    expect(bs.plannedSets).toBe(0);
    expect(bs.plannedTonnageKg).toBe(0);
    expect(bs.doneTonnageKg).toBe(420);
    expect(bs.adherencePct).toBeNull();

    // Сортировка детерминирована: сначала лифты с попытками, затем нулевые по имени.
    const firstZeroIdx = r.lifts.findIndex((l) => l.attempts === 0);
    expect(firstZeroIdx).toBeGreaterThan(0);
    expect(r.lifts.slice(0, firstZeroIdx).every((l) => l.attempts > 0)).toBe(true);
    expect(r.lifts.slice(firstZeroIdx).map((l) => l.exerciseId)).toEqual(['cleanJerk', 'frontSquat']);
    expect(r.lifts.slice(firstZeroIdx).every((l) => l.adherencePct === 0 && l.byWeek.length === 0)).toBe(true);

    // Плановый снэтч с одним фактом из двух — adherence 50%.
    const sn = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(sn.attempts).toBe(1);
    expect(sn.plannedSets).toBe(2);
    expect(sn.adherencePct).toBe(50);
  });

  it('без плана/пустой weeksData лифты не выдумываются; чужие planId не считаются фактом', () => {
    const logs = [log({ id: 'foreign', planId: 'other-plan', exerciseId: 'snatch', exerciseName: 'Рывок' })];
    const empty = buildLogProgress(makePlan([]), logs, { nowMs: NOW })!;
    expect(empty.lifts).toEqual([]);
    expect(empty.hasLogs).toBe(false);
  });
});

describe('P3: legacy-план без workSets — единый расчёт plannedSets', () => {
  const plannedSetsPlan = makePlan([
    {
      week: 1,
      phase: 'accumulation',
      sessions: [
        {
          day: 1,
          sessionTag: 'snatch_day',
          exercises: [
            { id: 'snatch', name: 'Рывок', sets: 4, reps: '3' },
            { id: 'cleanJerk', name: 'Толчок', sets: 2, reps: '2' },
          ],
        },
      ],
    },
  ]);

  it('plannedSetsForExerciseSS: workSets.length важнее sets; иначе целое sets ≥ 0, мусор → 0', () => {
    expect(plannedSetsForExerciseSS({ workSets: [{}, {}], sets: 99 })).toBe(2);
    expect(plannedSetsForExerciseSS({ workSets: [], sets: 5 })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: 4 })).toBe(4);
    expect(plannedSetsForExerciseSS({ sets: 0 })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: 2.5 })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: -3 })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: Number.NaN })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: Number.POSITIVE_INFINITY })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: '' })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: true })).toBe(0);
    expect(plannedSetsForExerciseSS({ sets: '3' })).toBe(3);
    expect(plannedSetsForExerciseSS(null)).toBe(0);
    expect(plannedSetsForExerciseSS([])).toBe(0);
  });

  it('buildWeekProgress и logProgress give одинаковые plannedSets/adherence для legacy-плана', () => {
    const before = JSON.stringify(plannedSetsPlan);
    const weekProgress = buildWeekProgress(plannedSetsPlan, []);
    expect(weekProgress).toHaveLength(1);
    expect(weekProgress[0].plannedSets).toBe(6);

    const logs = [log({ id: 's1', setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true })];
    const r = buildLogProgress(plannedSetsPlan, logs, { nowMs: NOW })!;
    const snatch = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(snatch.plannedSets).toBe(4);
    expect(snatch.adherencePct).toBe(25);
    expect(snatch.byWeek[0].plannedSets).toBe(4);
    expect(snatch.byWeek[0].adherencePct).toBe(25);

    const cj = r.lifts.find((l) => l.exerciseId === 'cleanJerk')!;
    expect(cj.plannedSets).toBe(2);
    expect(cj.adherencePct).toBe(0);

    // Сумма плановых сетов по лифтам совпадает с недельным buildWeekProgress.
    expect(r.lifts.reduce((a, l) => a + l.plannedSets, 0)).toBe(weekProgress[0].plannedSets);
    expect(JSON.stringify(plannedSetsPlan)).toBe(before);
  });
});

describe('P3: боль — зелёный без замера утра не притворяется спокойным', () => {
  it('during ≤5 и nextMorning010 == null → level green, но текст/совет требуют осторожности', () => {
    const v = assessPainSS({ location: 'patellar', during010: 3 });
    expect(v.tested).toBe(true);
    expect(v.level).toBe('green');
    expect(v.text).toContain('Колено');
    expect(v.text).toMatch(/утро не замерено/i);
    expect(v.text).toMatch(/осторожно/i);
    expect(v.text).toMatch(/—\/10 утром/);
    expect(v.advice).toMatch(/Утро не замерено/i);
    expect(v.advice).toMatch(/замерь/i);
    expect(v.advice).toMatch(/≥5 утром/);
    expect(v.disclaimer).toMatch(/не диагноз/);
    expect(v.source).toContain('17307888');
  });

  it('с замеренным спокойным утром совет остаётся прежним (без «не замерено»)', () => {
    const v = assessPainSS({ location: 'patellar', during010: 3, nextMorning010: 2 });
    expect(v.level).toBe('green');
    expect(v.text).toMatch(/нагрузку можно/);
    expect(v.text).not.toMatch(/не замерено/i);
    expect(v.advice).toMatch(/Прогрессия \+1 подход/);
    expect(v.advice).not.toMatch(/не замерено/i);
  });
});
