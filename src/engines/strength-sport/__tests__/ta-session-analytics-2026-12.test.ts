/**
 * ta-session-analytics-2026-12.test.ts — аналитика make/miss и объёма журнала
 * сессий (рынок 2026: make-rate по упражнениям/%‑зонам, rolling 7-day volume,
 * undo последнего сета): sessionLogAnalytics, formatSessionAnalyticsText,
 * popLastSessionSetLog.
 */
import { describe, expect, it } from 'vitest';
import {
  formatSessionAnalyticsText,
  makeSetLog,
  popLastSessionSetLog,
  sessionLogAnalytics,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime();

function planFixture(): StrengthSportPlan {
  return {
    id: 'plan-analytics',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test-pattern',
    workMax: {},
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
                sets: 3,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [
                  { reps: 3, rir: 2, weight: 80, pct: 80 },
                  { reps: 3, rir: 2, weight: 85, pct: 85 },
                  { reps: 2, rir: 2, weight: 95, pct: 95 },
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
          {
            day: 2,
            week: 1,
            sessionTag: 'clean_day',
            character: 'тяж',
            exercises: [
              {
                id: 'clean',
                name: 'Толчок',
                group: 'olympic',
                pattern: 'clean',
                role: 'primary',
                character: 'тяж',
                sets: 4,
                reps: '2',
                rir: 2,
                weight: 100,
                workSets: [
                  { reps: 2, rir: 2, weight: 95, pct: 95 },
                  { reps: 2, rir: 2, weight: 95, pct: 95 },
                  { reps: 2, rir: 2, weight: 95, pct: 95 },
                  { reps: 2, rir: 2, weight: 95, pct: 95 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

function baseEntry(over: Partial<Parameters<typeof makeSetLog>[0]> = {}) {
  return makeSetLog({
    planId: 'plan-analytics',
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
    date: '2026-12-15',
    now: NOW - DAY,
    ...over,
  });
}

function mainLog(): SSessionSetLog[] {
  return [
    // Рывок сет 0: pct 80, made, 240 кг, окно A (recent)
    baseEntry({ setIndex: 0, now: NOW - 1 * DAY, date: '2026-12-15' }),
    // Рывок сет 1: pct 85, miss, 85×2 = 170 кг, окно A
    baseEntry({
      setIndex: 1,
      targetWeightKg: 85,
      actualWeightKg: 85,
      actualReps: 2,
      markedMiss: true,
      now: NOW - 2 * DAY,
      date: '2026-12-14',
    }),
    // Рывок сет 2: pct 95, miss, 95×1 = 95 кг, окно B (prev)
    baseEntry({
      setIndex: 2,
      targetWeightKg: 95,
      targetReps: 2,
      actualWeightKg: 95,
      actualReps: 1,
      markedMiss: true,
      now: NOW - 8 * DAY,
      date: '2026-12-08',
    }),
    // Присед сет 0: pct 70, made, 120×5 = 600 кг, окно B
    baseEntry({
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 120,
      targetReps: 5,
      actualWeightKg: 120,
      actualReps: 5,
      now: NOW - 10 * DAY,
      date: '2026-12-06',
    }),
    // Упражнение вне плана → %-зона unknown, made, 50×5 = 250 кг, окно A
    baseEntry({
      exerciseId: 'unknown_ex',
      exerciseName: 'Ядро',
      setIndex: 5,
      targetWeightKg: 50,
      targetReps: 5,
      actualWeightKg: 50,
      actualReps: 5,
      now: NOW - 3 * DAY,
      date: '2026-12-13',
    }),
    // Чужой план — шум, должен быть отфильтрован при plan.id
    baseEntry({
      planId: 'other-plan',
      exerciseId: 'snatch',
      setIndex: 0,
      actualWeightKg: 300,
      actualReps: 5,
      now: NOW - 1 * DAY,
      date: '2026-12-15',
    }),
  ];
}

describe('sessionLogAnalytics: make/miss, упражнения и %-зоны', () => {
  it('считает total/makePct, byExercise (сортировка attempts desc, затем name) и проценты', () => {
    const a = sessionLogAnalytics(planFixture(), mainLog(), { nowMs: NOW });
    expect(a.totalSets).toBe(5);
    expect(a.madeSets).toBe(3);
    expect(a.missedSets).toBe(2);
    expect(a.makePct).toBe(60);

    expect(a.byExercise.map((x) => x.exerciseId)).toEqual(['snatch', 'back_squat', 'unknown_ex']);
    const snatch = a.byExercise.find((x) => x.exerciseId === 'snatch')!;
    expect(snatch.exerciseName).toBe('Рывок');
    expect(snatch.attempts).toBe(3);
    expect(snatch.made).toBe(1);
    expect(snatch.makePct).toBe(33.3); // 1/3 = 33.333 → 33.3

    const squat = a.byExercise.find((x) => x.exerciseId === 'back_squat')!;
    expect(squat.exerciseName).toBe('Присед');
    expect(squat.attempts).toBe(1);
    expect(squat.made).toBe(1);
    expect(squat.makePct).toBe(100);

    const unknown = a.byExercise.find((x) => x.exerciseId === 'unknown_ex')!;
    expect(unknown.exerciseName).toBe('Ядро');
    expect(unknown.makePct).toBe(100);
  });

  it('имя упражнения — последнее непустое exerciseName', () => {
    const log: SSessionSetLog[] = [
      baseEntry({ setIndex: 0, exerciseName: 'Рывок', date: '2026-12-15' }),
      baseEntry({ setIndex: 1, exerciseName: 'Рывок (уточн.)', date: '2026-12-15' }),
      baseEntry({ setIndex: 2, exerciseName: '', date: '2026-12-15' }),
    ];
    const a = sessionLogAnalytics(planFixture(), log, { nowMs: NOW });
    expect(a.byExercise[0].exerciseName).toBe('Рывок (уточн.)');
  });

  it('byBand: все 5 бэндов в фиксированном порядке, pct из плана, неизвестный → unknown', () => {
    const a = sessionLogAnalytics(planFixture(), mainLog(), { nowMs: NOW });
    expect(a.byBand.map((b) => b.band)).toEqual(['<70', '70-80', '80-90', '>=90', 'unknown']);

    const get = (band: string) => a.byBand.find((b) => b.band === band)!;
    // snatch set0 pct 80 (made) + set1 pct 85 (miss)
    expect(get('80-90')).toEqual({ band: '80-90', attempts: 2, made: 1, makePct: 50 });
    // snatch set2 pct 95 (miss)
    expect(get('>=90')).toEqual({ band: '>=90', attempts: 1, made: 0, makePct: 0 });
    // back_squat pct 70 (made) → 70 ≤ pct < 80
    expect(get('70-80')).toEqual({ band: '70-80', attempts: 1, made: 1, makePct: 100 });
    // упражнение вне плана
    expect(get('unknown')).toEqual({ band: 'unknown', attempts: 1, made: 1, makePct: 100 });
    // пустой бэнд → attempts 0, makePct null
    expect(get('<70')).toEqual({ band: '<70', attempts: 0, made: 0, makePct: null });
  });

  it('без плана все записи попадают в unknown; пустой лог → нули/null', () => {
    const log = [
      baseEntry({ setIndex: 0, now: NOW - DAY, date: '2026-12-15' }),
      baseEntry({ setIndex: 1, markedMiss: true, now: NOW - DAY, date: '2026-12-15' }),
    ];
    const a = sessionLogAnalytics(null, log, { nowMs: NOW });
    expect(a.totalSets).toBe(2);
    expect(a.makePct).toBe(50);
    expect(a.byBand.find((b) => b.band === 'unknown')).toEqual({
      band: 'unknown',
      attempts: 2,
      made: 1,
      makePct: 50,
    });
    expect(a.byBand.filter((b) => b.attempts > 0)).toHaveLength(1);

    const empty = sessionLogAnalytics(planFixture(), [], { nowMs: NOW });
    expect(empty.totalSets).toBe(0);
    expect(empty.madeSets).toBe(0);
    expect(empty.missedSets).toBe(0);
    expect(empty.makePct).toBeNull();
    expect(empty.byExercise).toEqual([]);
    expect(empty.byBand.every((b) => b.attempts === 0 && b.makePct === null)).toBe(true);
    expect(empty.recent7dVolumeKg).toBe(0);
    expect(empty.prev7dVolumeKg).toBe(0);
    expect(empty.volumeDeltaPct).toBeNull();
    expect(empty.advisories).toEqual([]);
  });
});

describe('sessionLogAnalytics: объём 7 д и Δ к прошлой неделе', () => {
  it('окна [now-7d, now] и [now-14d, now-7d), объём = вес × повторы, Δ в %', () => {
    const a = sessionLogAnalytics(planFixture(), mainLog(), { nowMs: NOW });
    // recent: 240 + 170 + 250 = 660; prev: 95 + 600 = 695
    expect(a.recent7dVolumeKg).toBe(660);
    expect(a.prev7dVolumeKg).toBe(695);
    expect(a.volumeDeltaPct).toBe(-5); // (660-695)/695*100 = -5.0359 → -5.0
    // шум чужого плана (300×5) не попал
  });

  it('границы окон: now-7d входит в recent, now-14d — в prev, now-7d-1мс — в prev, будущее игнорируется', () => {
    const entries: SSessionSetLog[] = [
      baseEntry({ setIndex: 0, actualWeightKg: 10, actualReps: 1, now: NOW - 7 * DAY, date: '2026-12-09' }),
      baseEntry({ setIndex: 1, actualWeightKg: 20, actualReps: 1, now: NOW - 7 * DAY - 1, date: '2026-12-09' }),
      baseEntry({ setIndex: 2, actualWeightKg: 30, actualReps: 1, now: NOW - 14 * DAY, date: '2026-12-02' }),
      baseEntry({ setIndex: 3, actualWeightKg: 40, actualReps: 1, now: NOW - 14 * DAY - 1, date: '2026-12-02' }),
      baseEntry({ setIndex: 4, actualWeightKg: 50, actualReps: 1, now: NOW + 1, date: '2026-12-16' }),
    ];
    const a = sessionLogAnalytics(planFixture(), entries, { nowMs: NOW });
    expect(a.recent7dVolumeKg).toBe(10);
    expect(a.prev7dVolumeKg).toBe(20 + 30);
    expect(a.volumeDeltaPct).toBe(-80); // (10-50)/50*100
  });
});

describe('sessionLogAnalytics: адвизори — только эвристика приложения', () => {
  it('backoff_<exercise> при attempts ≥ 6 и makePct < 70; top_band при ≥90% attempts ≥ 4 и makePct < 60', () => {
    const plan = planFixture();
    const snatchEx = plan.weeksData[0].sessions[0].exercises[0];
    snatchEx.sets = 6;
    snatchEx.workSets = Array.from({ length: 6 }, () => ({ reps: 3, rir: 2, weight: 80, pct: 80 }));
    const cleanEx = plan.weeksData[0].sessions[1].exercises[0];
    cleanEx.workSets = Array.from({ length: 4 }, () => ({ reps: 2, rir: 2, weight: 95, pct: 95 }));
    const log: SSessionSetLog[] = [
      // Рывок: 6 попыток в 80-90%, 3 made → 50% (<70) → backoff_snatch
      ...[0, 1, 2, 3, 4, 5].map((i) =>
        baseEntry({
          setIndex: i,
          actualReps: i < 3 ? 3 : 2,
          markedMiss: i >= 3,
          now: NOW - 1 * DAY,
          date: '2026-12-15',
        }),
      ),
      // Толчок: 4 попытки в зоне ≥90%, 1 made → 25% (<60) → top_band
      ...[0, 1, 2, 3].map((i) =>
        baseEntry({
          day: 2,
          sessionTag: 'clean_day',
          exerciseId: 'clean',
          exerciseName: 'Толчок',
          setIndex: i,
          targetWeightKg: 100,
          targetReps: 2,
          actualWeightKg: 100,
          actualReps: i === 0 ? 2 : 1,
          markedMiss: i !== 0,
          now: NOW - 2 * DAY,
          date: '2026-12-14',
        }),
      ),
    ];
    const a = sessionLogAnalytics(plan, log, { nowMs: NOW });
    const ids = a.advisories.map((x) => x.id);
    expect(ids).toContain('backoff_snatch');
    expect(ids).toContain('top_band');
    expect(ids).not.toContain('volume_drop'); // прошлой недели нет

    const backoff = a.advisories.find((x) => x.id === 'backoff_snatch')!;
    expect(backoff.text).toContain('«Рывок»');
    expect(backoff.text).toContain('50%');
    expect(backoff.text).toContain('эвристика приложения');
    expect(backoff.text).toContain('РКИ в ТА нет');
    expect(backoff.text).toContain('тренер');

    const top = a.advisories.find((x) => x.id === 'top_band')!;
    expect(top.text).toContain('≥90%');
    expect(top.text).toContain('25%');
    expect(top.text).toContain('1/4');
    expect(top.text).toContain('эвристика приложения');
    expect(top.text).toContain('тренер');
  });

  it('порог backoff не срабатывает при attempts < 6 или makePct ≥ 70', () => {
    const five = [0, 1, 2, 3, 4].map((i) =>
      baseEntry({ setIndex: i, markedMiss: i !== 0, now: NOW - DAY, date: '2026-12-15' }),
    );
    expect(
      sessionLogAnalytics(planFixture(), five, { nowMs: NOW }).advisories.some((x) => x.id === 'backoff_snatch'),
    ).toBe(false);

    // 6 попыток, 5 made → 83.3% ≥ 70
    const good = [0, 1, 2, 3, 4, 5].map((i) =>
      baseEntry({
        setIndex: i,
        exerciseId: 'clean',
        exerciseName: 'Толчок',
        day: 2,
        sessionTag: 'clean_day',
        markedMiss: i === 0,
        now: NOW - DAY,
        date: '2026-12-15',
      }),
    );
    const a = sessionLogAnalytics(planFixture(), good, { nowMs: NOW });
    expect(a.advisories.some((x) => x.id === 'backoff_clean')).toBe(false);
  });

  it('volume_drop при падении объёма 7 д на ≥30% к прошлой неделе', () => {
    const log: SSessionSetLog[] = [
      baseEntry({
        setIndex: 0,
        actualWeightKg: 100,
        actualReps: 10,
        now: NOW - 10 * DAY,
        date: '2026-12-06',
      }),
      baseEntry({
        setIndex: 1,
        actualWeightKg: 60,
        actualReps: 5,
        now: NOW - 1 * DAY,
        date: '2026-12-15',
      }),
    ];
    const a = sessionLogAnalytics(planFixture(), log, { nowMs: NOW });
    expect(a.recent7dVolumeKg).toBe(300);
    expect(a.prev7dVolumeKg).toBe(1000);
    expect(a.volumeDeltaPct).toBe(-70);
    const drop = a.advisories.find((x) => x.id === 'volume_drop');
    expect(drop).toBeTruthy();
    expect(drop!.text).toContain('70%');
    expect(drop!.text).toContain('эвристика приложения');
  });

  it('note помечает эвристики и отсутствие РКИ в ТА, не автоправку веса', () => {
    const a = sessionLogAnalytics(planFixture(), mainLog(), { nowMs: NOW });
    expect(a.note).toContain('РКИ в ТА нет');
    expect(a.note).toContain('эвристики приложения');
    expect(a.note).toContain('не автоправка веса');
    expect(a.note).toContain('локального дневника');
  });
});

describe('formatSessionAnalyticsText', () => {
  it('содержит make/miss, упражнения, непустые бэнды, объём и Δ, note', () => {
    const text = formatSessionAnalyticsText(planFixture(), mainLog(), { nowMs: NOW });
    expect(text).toContain('Make/miss: сделано 3/5 (60%)');
    expect(text).toContain('Рывок: 1/3 (33.3%)');
    expect(text).toContain('Присед: 1/1 (100%)');
    expect(text).toContain('Зона 80-90: 1/2 (50%)');
    expect(text).toContain('Зона >=90: 0/1 (0%)');
    expect(text).toContain('Зона 70-80: 1/1 (100%)');
    expect(text).toContain('Зона unknown: 1/1 (100%)');
    expect(text).not.toContain('Зона <70');
    expect(text).toContain('Объём 7 д: 660 кг (Δ -5% к прошлой неделе)');
    expect(text).toContain('РКИ в ТА нет');
  });

  it('пустой лог: нет данных по объёму, без выдуманных процентов', () => {
    const text = formatSessionAnalyticsText(planFixture(), [], { nowMs: NOW });
    expect(text).toContain('Make/miss: сделано 0/0 (—)');
    expect(text).toContain('Объём 7 д: нет данных');
    expect(text).not.toContain('Зона ');
  });

  it('положительная Δ подписывается знаком +', () => {
    const log = [
      baseEntry({ setIndex: 0, actualWeightKg: 100, actualReps: 5, now: NOW - 1 * DAY, date: '2026-12-15' }),
      baseEntry({ setIndex: 1, actualWeightKg: 50, actualReps: 5, now: NOW - 8 * DAY, date: '2026-12-08' }),
    ];
    const text = formatSessionAnalyticsText(planFixture(), log, { nowMs: NOW });
    expect(text).toContain('Объём 7 д: 500 кг (Δ +100% к прошлой неделе)');
  });
});

describe('popLastSessionSetLog: undo последнего сета', () => {
  const entry = (id: string, over: Partial<SSessionSetLog> = {}): SSessionSetLog =>
    ({
      id,
      planId: 'p1',
      date: '2026-12-16',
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
      ...over,
    }) as SSessionSetLog;

  it('удаляет запись с максимальным ts среди фильтра planId/week/day, вход не мутирует', () => {
    const log = [
      entry('a', { ts: 1000, week: 1, day: 1 }),
      entry('b', { ts: 3000, week: 1, day: 1 }),
      entry('c', { ts: 5000, week: 1, day: 2 }),
      entry('d', { ts: 4000, planId: 'p2', week: 1, day: 1 }),
      entry('e', { ts: 2000, week: 2, day: 1 }),
    ];
    const before = JSON.parse(JSON.stringify(log));
    const res = popLastSessionSetLog(log, { planId: 'p1', week: 1, day: 1 });
    expect(res.removed?.id).toBe('b');
    expect(res.log.map((x) => x.id)).toEqual(['a', 'c', 'd', 'e']);
    expect(log).toEqual(before);
    expect(res.log).not.toBe(log);
  });

  it('без фильтра удаляет глобальный максимум ts; при равных ts — последнюю в массиве', () => {
    const log = [
      entry('a', { ts: 5000 }),
      entry('b', { ts: 7000 }),
      entry('c', { ts: 7000 }),
      entry('d', { ts: 6000 }),
    ];
    const before = JSON.parse(JSON.stringify(log));
    const res = popLastSessionSetLog(log);
    expect(res.removed?.id).toBe('c');
    expect(res.log.map((x) => x.id)).toEqual(['a', 'b', 'd']);
    expect(log).toEqual(before);
  });

  it('пустой лог / нет совпадений → removed null, вход не изменён', () => {
    const empty = popLastSessionSetLog([]);
    expect(empty.removed).toBeNull();
    expect(empty.log).toEqual([]);

    const log = [entry('a', { planId: 'p1', week: 1, day: 1, ts: 1000 })];
    const before = JSON.parse(JSON.stringify(log));
    const none = popLastSessionSetLog(log, { planId: 'p2' });
    expect(none.removed).toBeNull();
    expect(none.log).toEqual(before);
    expect(log).toEqual(before);

    const noDay = popLastSessionSetLog(log, { planId: 'p1', week: 1, day: 2 });
    expect(noDay.removed).toBeNull();
    expect(noDay.log).toEqual(before);
  });

  it('фильтр только по planId не трогает чужие планы', () => {
    const log = [entry('a', { planId: 'p1', ts: 1000 }), entry('b', { planId: 'p2', ts: 9999 })];
    const res = popLastSessionSetLog(log, { planId: 'p1' });
    expect(res.removed?.id).toBe('a');
    expect(res.log.map((x) => x.id)).toEqual(['b']);
  });
});
