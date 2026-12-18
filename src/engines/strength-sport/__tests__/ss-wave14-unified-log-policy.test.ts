/**
 * ss-wave14-unified-log-policy.test.ts — волна 14: единая каноническая политика
 * дедупликации записей журнала сессий для всех аналитик/отчётов ТА/стронга.
 * Проверяет canonicalPlanLogs (фильтр planId, приоритет валидной нагрузки > ts > позиции,
 * стабильный порядок, отсутствие мутаций) и то, что дубли слота с разными id/датой,
 * невалидной нагрузкой или иным ts не завышают счётчики/объём/PR в sessionSummary,
 * cycleReport, cyclePrEvents, buildSessionReportText, sessionLogAnalytics,
 * buildWeekProgress и buildLogProgress; cycleReport.weeks[].prs согласован с cyclePrEvents.
 */
import { describe, it, expect } from 'vitest';
import { canonicalPlanLogs, buildWeekProgress } from '../strength-sport-plan-history.engine';
import { buildLogProgress } from '../strength-sport-log-progress.engine';
import {
  buildSessionReportText,
  cyclePrEvents,
  cycleReport,
  sessionLogAnalytics,
  sessionSummary,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime();

function planFixture(): StrengthSportPlan {
  return {
    id: 'plan-wave14',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: { snatch: 100, backSquat: 150 },
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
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
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [
                  { reps: 3, rir: 2, weight: 80, pct: 80 },
                  { reps: 3, rir: 2, weight: 85, pct: 85 },
                ],
              },
              {
                id: 'back_squat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 120,
                workSets: [{ reps: 5, rir: 2, weight: 120, pct: 70 }],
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
            week: 2,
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
                rir: 1,
                weight: 90,
                workSets: [
                  { reps: 2, rir: 1, weight: 90, pct: 90 },
                  { reps: 2, rir: 1, weight: 95, pct: 95 },
                ],
              },
            ],
          },
        ],
      },
    ],
  } as any;
}

function entry(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: 'log-default',
    planId: 'plan-wave14',
    date: '2026-12-10',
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
    ts: NOW - 2 * DAY,
    ...over,
  };
}

/**
 * Набор с дублями слотов (разные id/дата):
 * - H/Hdup: история недели 1 (день 2) — валидный H (ts больше) vs валидный Hdup (100×5,
 *   позже в массиве, но ts меньше). Canonical выбирает H → prevBest 81.7, а не 116.7.
 * - A/B/C: слот недели 1 (день 1, сет 0) — валидный A (ts больше), валидный B (позже,
 *   ts меньше), невалидный C (NaN-вес, ts самый большой). Canonical выбирает A.
 * - G: отдельный сет 1 недели 1 (miss).
 * - SQ1: присед недели 1 (день 1).
 * - W2S0A/W2S0B: валидный дубль слота недели 2 (ts больше у B).
 * - W2S1A/W2S1D: валидный A vs невалидный D с бо́льшим ts.
 * - SQ2A/SQ2B: валидный дубль приседа недели 2 (ts больше у B).
 * - FOREIGN: чужой planId — шум.
 */
function logsFixture(): SSessionSetLog[] {
  return [
    entry({
      id: 'h-valid',
      date: '2026-12-06',
      week: 1,
      day: 2,
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 70,
      targetReps: 5,
      actualWeightKg: 70,
      actualReps: 5,
      made: true,
      ts: NOW - 10 * DAY,
    }),
    entry({
      id: 'h-dup-raw',
      date: '2026-12-05',
      week: 1,
      day: 2,
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 100,
      actualReps: 5,
      made: true,
      ts: NOW - 11 * DAY,
    }),
    entry({
      id: 'w1-s0-valid',
      date: '2026-12-10',
      week: 1,
      day: 1,
      setIndex: 0,
      actualWeightKg: 80,
      actualReps: 3,
      made: true,
      ts: NOW - 2 * DAY,
    }),
    entry({
      id: 'w1-s0-later-lower-ts',
      date: '2026-12-09',
      week: 1,
      day: 1,
      setIndex: 0,
      actualWeightKg: 80,
      actualReps: 3,
      made: false,
      ts: NOW - 3 * DAY,
    }),
    entry({
      id: 'w1-s0-invalid-high-ts',
      date: '2026-12-11',
      week: 1,
      day: 1,
      setIndex: 0,
      actualWeightKg: Number.NaN,
      actualReps: 3,
      made: false,
      ts: NOW - 1 * DAY,
    }),
    entry({
      id: 'w1-s1-miss',
      date: '2026-12-10',
      week: 1,
      day: 1,
      setIndex: 1,
      targetWeightKg: 85,
      targetReps: 3,
      actualWeightKg: 85,
      actualReps: 2,
      missedReps: 1,
      made: false,
      ts: NOW - 2 * DAY + 500,
    }),
    entry({
      id: 'w1-sq-valid',
      date: '2026-12-10',
      week: 1,
      day: 1,
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 120,
      targetReps: 5,
      actualWeightKg: 120,
      actualReps: 5,
      made: true,
      ts: NOW - 3 * DAY + 100,
    }),
    entry({
      id: 'w2-s0-a',
      date: '2026-12-17',
      week: 2,
      day: 1,
      setIndex: 0,
      targetWeightKg: 90,
      targetReps: 2,
      actualWeightKg: 90,
      actualReps: 2,
      made: true,
      ts: NOW - 1 * DAY,
    }),
    entry({
      id: 'w2-s0-b',
      date: '2026-12-18',
      week: 2,
      day: 1,
      setIndex: 0,
      targetWeightKg: 90,
      targetReps: 2,
      actualWeightKg: 90,
      actualReps: 2,
      made: true,
      ts: NOW - 1 * DAY + 100,
    }),
    entry({
      id: 'w2-s1-a',
      date: '2026-12-17',
      week: 2,
      day: 1,
      setIndex: 1,
      targetWeightKg: 95,
      targetReps: 2,
      actualWeightKg: 95,
      actualReps: 2,
      made: true,
      ts: NOW - 1 * DAY,
    }),
    entry({
      id: 'w2-s1-invalid',
      date: '2026-12-18',
      week: 2,
      day: 1,
      setIndex: 1,
      targetWeightKg: 95,
      targetReps: 2,
      actualWeightKg: Number.NaN,
      actualReps: 2,
      made: true,
      ts: NOW - 1 * DAY + 5000,
    }),
    entry({
      id: 'w2-sq-a',
      date: '2026-12-17',
      week: 2,
      day: 1,
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 130,
      targetReps: 5,
      actualWeightKg: 130,
      actualReps: 5,
      made: true,
      ts: NOW - 1 * DAY + 100,
    }),
    entry({
      id: 'w2-sq-b',
      date: '2026-12-18',
      week: 2,
      day: 1,
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 130,
      targetReps: 5,
      actualWeightKg: 130,
      actualReps: 5,
      made: true,
      ts: NOW - 1 * DAY + 200,
    }),
    entry({
      id: 'foreign',
      planId: 'other-plan',
      date: '2026-12-17',
      week: 1,
      day: 1,
      setIndex: 0,
      targetWeightKg: 300,
      targetReps: 5,
      actualWeightKg: 300,
      actualReps: 5,
      made: true,
      ts: NOW - 1 * DAY,
    }),
  ];
}

describe('canonicalPlanLogs: единая политика дедупликации', () => {
  it('фильтр planId, план null/без id, не-объекты, записи без ключа и неизменность входа', () => {
    const base = planFixture();
    const noKey = { planId: 'p1', week: 1, day: 1, actualWeightKg: 80, actualReps: 3, made: true, ts: 1 };
    const p1a = {
      id: 'a',
      planId: 'p1',
      week: 1,
      day: 1,
      exerciseId: 'ex',
      setIndex: 0,
      actualWeightKg: 80,
      actualReps: 3,
      ts: 10,
      made: true,
    };
    const p1b = {
      id: 'b',
      planId: 'p1',
      week: 1,
      day: 1,
      exerciseId: 'ex',
      setIndex: 0,
      actualWeightKg: 80,
      actualReps: 3,
      ts: 20,
      made: true,
    };
    const p2 = {
      id: 'c',
      planId: 'p2',
      week: 1,
      day: 1,
      exerciseId: 'ex',
      setIndex: 0,
      actualWeightKg: 200,
      actualReps: 5,
      ts: 30,
      made: true,
    };
    const logs = [null, 42, 'x', [], noKey, p1a, p1b, p2] as unknown as Array<Partial<SSessionSetLog>>;
    const before = JSON.stringify(logs);

    const forP1 = canonicalPlanLogs({ ...base, id: 'p1' }, logs);
    expect(forP1).toHaveLength(2);
    expect(forP1[0]).toBe(noKey); // запись без ключа сохранена как есть
    expect(forP1[1]).toBe(p1b); // дубль p1a/p1b: ts 20 > 10
    expect(JSON.stringify(logs)).toBe(before);

    // plan == null: фильтра по плану нет (sessionLogAnalytics(null) = все записи).
    expect(canonicalPlanLogs(null, [p1a, p2])).toEqual([p1a, p2]);
    // План-object с пустым/отсутствующим id: старая строгая семантика — логи чужих планов не смешиваются.
    expect(canonicalPlanLogs({ ...base, id: '' }, [p1a, p2])).toEqual([]);
    expect(canonicalPlanLogs(undefined, [p1a, p2])).toEqual([p1a, p2]);
    const noPlanId = { ...p1a, id: 'no-plan', planId: undefined } as unknown as Partial<SSessionSetLog>;
    expect(canonicalPlanLogs(null, [noPlanId, p1a, p2])).toEqual([noPlanId, p1a, p2]);
    expect(canonicalPlanLogs({ ...base, id: '' }, [noPlanId, p1a])).toEqual([]);
  });

  it('приоритет дублей: валидная нагрузка > больший конечный ts > позиция; порядок — по позиции победителя', () => {
    const plan = { ...planFixture(), id: 'p1' };
    const mk = (id: string, over: Partial<SSessionSetLog> = {}) =>
      ({
        id,
        planId: 'p1',
        week: 1,
        day: 1,
        exerciseId: 'ex',
        setIndex: 0,
        actualWeightKg: 80,
        actualReps: 3,
        made: true,
        ts: 100,
        ...over,
      }) as unknown as Partial<SSessionSetLog>;

    const logs = [
      // ka: первый в массиве с loser-ts, победитель позже (ts больше) — порядок по позиции победителя
      mk('ka-loser', { ts: 10, setIndex: 0 }),
      mk('kb-only', { ts: 10, setIndex: 1 }),
      mk('ka-winner', { ts: 50, setIndex: 0 }),
      // валидная нагрузка важнее невалидной с бо́льшим ts
      mk('k1-valid', { setIndex: 2, actualWeightKg: 80, actualReps: 3, ts: 100, made: true }),
      mk('k1-invalid-late', { setIndex: 2, actualWeightKg: Number.NaN, actualReps: 3, ts: 999, made: false }),
      // среди валидных больший конечный ts важнее более поздней позиции
      mk('k2-higher-ts', { setIndex: 3, ts: 500, made: true }),
      mk('k2-later-lower-ts', { setIndex: 3, ts: 400, made: false }),
      // равные ts → побеждает более поздняя позиция
      mk('k3-eq-ts-first', { setIndex: 4, ts: 200, made: true }),
      mk('k3-eq-ts-later', { setIndex: 4, ts: 200, made: false }),
      // ts отсутствует → побеждает более поздняя позиция
      mk('k4-no-ts-first', { setIndex: 5, ts: undefined as any, made: true }),
      mk('k4-no-ts-later', { setIndex: 5, ts: undefined as any, made: false }),
      // невалидный ts (NaN) → побеждает более поздняя позиция
      mk('k5-nan-ts-first', { setIndex: 6, ts: Number.NaN, made: true }),
      mk('k5-nan-ts-later', { setIndex: 6, ts: Number.NaN, made: false }),
    ];
    const before = JSON.stringify(logs);
    const res = canonicalPlanLogs(plan, logs);
    expect(res.map((x) => x.id)).toEqual([
      'kb-only',
      'ka-winner',
      'k1-valid',
      'k2-higher-ts',
      'k3-eq-ts-later',
      'k4-no-ts-later',
      'k5-nan-ts-later',
    ]);
    expect(res.find((x) => x.setIndex === 2)?.made).toBe(true); // валидная нагрузка важнее ts 999
    expect(res.find((x) => x.setIndex === 3)?.made).toBe(true); // больший ts важнее позиции
    expect(JSON.stringify(logs)).toBe(before);
  });
});

describe('единая политика: дубли не завышают аналитику, сводки, цикл и PR', () => {
  it('sessionSummary: сеты/объём/промахи и prevBest по каноническим логам; вход не мутирован', () => {
    const plan = planFixture();
    const logs = logsFixture();
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);

    const s1 = sessionSummary(plan, logs, { week: 1, day: 1 });
    expect(s1.plannedSets).toBe(3);
    expect(s1.loggedSets).toBe(3); // A + G + SQ1, дубли B/C/H/Hdup не считаются
    expect(s1.madeSets).toBe(2);
    expect(s1.missedSets).toBe(1);
    expect(s1.missedReps).toBe(1);
    expect(s1.volumeKg).toBe(1010); // 80*3 + 85*2 + 120*5
    expect(s1.completionPct).toBe(100);

    const snatch = s1.e1rmByExercise.snatch;
    expect(snatch.e1rmKg).toBeCloseTo(90.6667, 3); // 85×2
    expect(snatch.prevBestKg).not.toBeNull();
    expect(snatch.prevBestKg as number).toBeCloseTo(81.6667, 3); // H 70×5; Hdup 100×5 отброшен
    expect(snatch.isPr).toBe(true);
    expect(s1.prs).toHaveLength(1);
    expect(s1.prs[0].exerciseId).toBe('snatch');

    const squat1 = s1.e1rmByExercise.back_squat;
    expect(squat1.e1rmKg).toBeCloseTo(140, 10);
    expect(squat1.prevBestKg).toBeNull();
    expect(squat1.isPr).toBe(false);

    const s2 = sessionSummary(plan, logs, { week: 2, day: 1 });
    expect(s2.loggedSets).toBe(3); // W2S0B + W2S1A + SQ2B, валидные дубли не удваивают
    expect(s2.madeSets).toBe(3);
    expect(s2.volumeKg).toBe(1020); // 90*2 + 95*2 + 130*5
    const snatch2 = s2.e1rmByExercise.snatch;
    expect(snatch2.prevBestKg as number).toBeCloseTo(90.6667, 3); // G 85×2 из недели 1
    expect(snatch2.isPr).toBe(true);

    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
  });

  it('cycleReport/cyclePrEvents: недели и PR по каноническим логам; weeks[].prs === событиям', () => {
    const plan = planFixture();
    const logs = logsFixture();
    const report = cycleReport(plan, logs);
    const events = cyclePrEvents(plan, logs);

    expect(report.weeks).toHaveLength(2);
    const w1 = report.weeks[0];
    expect(w1).toMatchObject({
      week: 1,
      phase: 'accumulation',
      plannedSets: 3,
      loggedSets: 4, // H + A + G + SQ1; дубли Hdup/B/C отброшены
      volumeKg: 1360, // 350 + 240 + 170 + 600
      madePct: 75,
      missedReps: 1,
      prs: 0,
    });
    const w2 = report.weeks[1];
    expect(w2).toMatchObject({
      week: 2,
      phase: 'intensification',
      plannedSets: 2,
      loggedSets: 3, // W2S0B + W2S1A + SQ2B; дубли W2S0A/W2S1D/SQ2A отброшены
      volumeKg: 1020, // 180 + 190 + 650
      madePct: 100,
      missedReps: 0,
      prs: 2,
    });
    expect(report.plannedSets).toBe(5);
    expect(report.loggedSets).toBe(7);
    expect(report.volumeKg).toBe(2380);
    expect(report.madePct).toBe(85.7);
    expect(report.missedReps).toBe(1);

    // Одно событие на (week, exerciseId): лучший e1RM недели 2 выше максимума недели 1.
    expect(events).toEqual([
      { week: 2, exerciseId: 'back_squat', exerciseName: 'Присед', e1rmKg: 151.7, prevBestKg: 140 },
      { week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 101.3, prevBestKg: 90.7 },
    ]);
    for (const w of report.weeks) {
      expect(w.prs).toBe(events.filter((e) => e.week === w.week).length);
    }
    expect(report.weeks.reduce((a, w) => a + w.prs, 0)).toBe(events.length);
  });

  it('buildSessionReportText: недели и PR-секция совпадают с cycleReport/cyclePrEvents', () => {
    const plan = planFixture();
    const logs = logsFixture();
    const report = cycleReport(plan, logs);
    const events = cyclePrEvents(plan, logs);
    const text = buildSessionReportText(plan, logs);

    for (const w of report.weeks) {
      expect(text).toContain(
        `Неделя ${w.week} (${w.phase === 'accumulation' ? 'накопление' : 'интенсификация'}): ` +
          `план ${w.plannedSets} сетов · сделано ${w.loggedSets} · объём ${w.volumeKg} кг · ` +
          `make ${w.madePct}% · промахи ${w.missedReps} повт. · PR ${w.prs}`,
      );
    }
    const prLines = text.split('\n').filter((line) => line.startsWith('★'));
    expect(prLines).toEqual(
      events.map((p) => `★ Неделя ${p.week} · ${p.exerciseName}: e1RM ${p.e1rmKg} кг (было ${p.prevBestKg} кг)`),
    );
    expect(prLines).toEqual([
      '★ Неделя 2 · Присед: e1RM 151.7 кг (было 140 кг)',
      '★ Неделя 2 · Рывок: e1RM 101.3 кг (было 90.7 кг)',
    ]);
    // Сырые дубли не просачиваются в текст (116.7 — e1RM 100×5 отброшенного Hdup).
    expect(text).not.toContain('116.7');
    expect(text).not.toContain('300');
  });

  it('sessionLogAnalytics: totals/byExercise/byBand/7д-окна — только по каноническим записям', () => {
    const plan = planFixture();
    const logs = logsFixture();
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const a = sessionLogAnalytics(plan, logs, { nowMs: NOW });

    expect(a.totalSets).toBe(7);
    expect(a.madeSets).toBe(6);
    expect(a.missedSets).toBe(1);
    expect(a.makePct).toBe(85.7);

    const snatch = a.byExercise.find((x) => x.exerciseId === 'snatch')!;
    expect(snatch).toMatchObject({ exerciseName: 'Рывок', attempts: 5, made: 4, makePct: 80 });
    const squat = a.byExercise.find((x) => x.exerciseId === 'back_squat')!;
    expect(squat).toMatchObject({ exerciseName: 'Присед', attempts: 2, made: 2, makePct: 100 });

    const byBand = Object.fromEntries(a.byBand.map((b) => [b.band, b]));
    expect(byBand['70-80']).toEqual({ band: '70-80', attempts: 1, made: 1, makePct: 100 });
    expect(byBand['80-90']).toEqual({ band: '80-90', attempts: 2, made: 1, makePct: 50 });
    expect(byBand['>=90']).toEqual({ band: '>=90', attempts: 2, made: 2, makePct: 100 });
    expect(byBand.unknown).toEqual({ band: 'unknown', attempts: 2, made: 2, makePct: 100 });
    expect(byBand['<70']).toEqual({ band: '<70', attempts: 0, made: 0, makePct: null });

    // recent 2030: A+G+SQ1+W2S0B+W2S1A+SQ2B (по одному разу); prev 350: H (без Hdup 500).
    expect(a.recent7dVolumeKg).toBe(2030);
    expect(a.prev7dVolumeKg).toBe(350);
    expect(a.volumeDeltaPct).toBe(480);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
  });

  it('buildWeekProgress и buildLogProgress: сеты/тоннаж/сессии/PR не завышены дублями', () => {
    const plan = planFixture();
    const logs = logsFixture();
    const before = JSON.stringify(logs);

    const prog = buildWeekProgress(plan, logs);
    expect(prog[0]).toMatchObject({
      week: 1,
      plannedSets: 3,
      doneSets: 4,
      madeSets: 3,
      donePct: 100,
      madePct: 75,
      tonnagePlannedKg: 1095,
      tonnageDoneKg: 1360,
    });
    expect(prog[1]).toMatchObject({
      week: 2,
      plannedSets: 2,
      doneSets: 3,
      madeSets: 3,
      donePct: 100,
      madePct: 100,
      tonnagePlannedKg: 370,
      tonnageDoneKg: 1020,
    });

    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(r.analytics).toEqual(sessionLogAnalytics(plan, logs, { nowMs: NOW }));
    expect(r.cycle).toEqual(cycleReport(plan, logs));
    expect(r.totalPrs).toBe(2);
    expect(r.prEvents).toEqual(cyclePrEvents(plan, logs));
    expect(r.prEvents).toHaveLength(r.totalPrs);
    expect(r.weeks.find((w) => w.week === 1)).toMatchObject({ doneSets: 4, tonnageDoneKg: 1360 });
    expect(r.weeks.find((w) => w.week === 2)).toMatchObject({ doneSets: 3, tonnageDoneKg: 1020 });
    const sess1 = r.sessions.find((s) => s.week === 1 && s.day === 1)!;
    expect(sess1).toMatchObject({ loggedSets: 3, madeSets: 2, volumeKg: 1010 });
    const sess2 = r.sessions.find((s) => s.week === 2 && s.day === 1)!;
    expect(sess2).toMatchObject({ loggedSets: 3, madeSets: 3, volumeKg: 1020 });

    expect(JSON.stringify(logs)).toBe(before);
  });
});
