/**
 * daily-scores.engine.test.ts — дневные кольца «Daily scores»:
 * Recovery (readiness v2 по доступным сигналам), Strain (AU sRPE × минуты,
 * относительная/фиксированная эвристика), Sleep (sleepDurationScore + качество).
 * Проверяем: все данные → 3 кольца 0–100 и frac; нет данных → null + missing;
 * частичные данные; клиппинг 0–100; share-текст с дисклеймером; детерминизм;
 * guarded-чтение localStorage в loadDailyScores.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  SLEEP_BALANCE_DEFAULT_TARGET_HOURS,
  WELLNESS_DISCLAIMER_RU,
  computeMetricBaseline,
  computeSleepBalance,
  metricScoreFromZ,
  metricZ,
  sleepDurationScore,
} from '../recovery-baseline.engine';
import { computeReadinessV2 } from '../../readiness.engine';
import {
  DAILY_SCORES_DISCLAIMER,
  STRAIN_REFERENCE_AU,
  buildDailyScoresShareText,
  computeDailyScores,
  formatDailyScoresDate,
  loadDailyScores,
  type DailyScores,
  type DailyScoresInput,
  type RingScore,
} from '../daily-scores.engine';

const DATE = '2026-03-10';
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function hrvHistory(values: number[], date = DATE): Array<{ date: string; rmssd: number }> {
  return values.map((rmssd, i) => ({
    date: shiftIsoDate(date, -(values.length - i)),
    rmssd,
  }));
}

function rhrHistory(values: number[], date = DATE): Array<{ date: string; restingHR: number }> {
  return values.map((restingHR, i) => ({
    date: shiftIsoDate(date, -(values.length - i)),
    restingHR,
  }));
}

function expectRingShape(ring: RingScore | null): void {
  expect(ring).not.toBeNull();
  const r = ring as RingScore;
  expect(Number.isInteger(r.score)).toBe(true);
  expect(r.score).toBeGreaterThanOrEqual(0);
  expect(r.score).toBeLessThanOrEqual(100);
  expect(r.frac).toBeGreaterThanOrEqual(0);
  expect(r.frac).toBeLessThanOrEqual(1);
  expect(r.frac).toBeCloseTo(r.score / 100, 10);
  expect(typeof r.label).toBe('string');
  expect(r.label.length).toBeGreaterThan(0);
}

function fullInput(): DailyScoresInput {
  return {
    date: DATE,
    hrvSeries: [...hrvHistory([58, 60, 62, 59, 61, 60, 63]), { date: DATE, rmssd: 64 }],
    wearableHistory: [...rhrHistory([56, 54, 55, 57, 55, 56, 54]), { date: DATE, restingHR: 53 }],
    sleepEntries: [0, -1, -2, -3, -4, -5, -6].map((off) => ({
      date: shiftIsoDate(DATE, off),
      hours: 8,
      quality: 4,
    })),
    srpeSessions: [
      { date: shiftIsoDate(DATE, -1), sRPE: 8, durationMin: 60 },
      { date: shiftIsoDate(DATE, -3), sRPE: 8, durationMin: 60 },
      { date: shiftIsoDate(DATE, -5), sRPE: 8, durationMin: 60 },
      { date: DATE, sRPE: 8, durationMin: 60 },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('daily-scores: все данные есть → 3 кольца 0–100 и frac', () => {
  it('recovery сходится с readiness v2 по доступным сигналам, strain 50, sleep 100', () => {
    const input = fullInput();
    const res = computeDailyScores(input);

    expect(res.date).toBe(DATE);
    expect(res.missing).toEqual([]);
    expect(res.note).toBe(WELLNESS_DISCLAIMER_RU);
    expect(DAILY_SCORES_DISCLAIMER).toBe(WELLNESS_DISCLAIMER_RU);
    expectRingShape(res.recovery);
    expectRingShape(res.strain);
    expectRingShape(res.sleep);

    // Sleep: 8 ч при цели 8 → 100; качество 4 → +5, клампится к 100.
    expect(res.sleep).toEqual({ score: 100, frac: 1, label: 'хороший' });

    // Strain: 3 активных дня по 480 AU за прошлые 7 дней + сегодня 480 AU → ratio 1 → 50.
    expect(res.strain).toEqual({ score: 50, frac: 0.5, label: 'умеренная' });

    // Recovery: та же формула readiness v2 (HRV/пульс покоя против личной базы + сон + баланс).
    const hrvBaseline = computeMetricBaseline('hrv', [58, 60, 62, 59, 61, 60, 63]);
    const hrvScore = metricScoreFromZ('hrv', metricZ('hrv', 64, hrvBaseline));
    const rhrBaseline = computeMetricBaseline('rhr', [56, 54, 55, 57, 55, 56, 54]);
    const rhrScore = metricScoreFromZ('rhr', metricZ('rhr', 53, rhrBaseline));
    const balance = computeSleepBalance(
      [0, -1, -2, -3, -4, -5, -6].map((off) => ({ date: shiftIsoDate(DATE, off), hours: 8 })),
      { targetHours: SLEEP_BALANCE_DEFAULT_TARGET_HOURS, referenceDate: DATE },
    );
    const readiness = computeReadinessV2({
      hrv: hrvScore,
      rhr: rhrScore,
      sleep: sleepDurationScore(8, 8),
      sleepBalance: balance.hasData ? balance.score : null,
    });
    expect(readiness.score).not.toBeNull();
    expect(res.recovery?.score).toBe(readiness.score);
    expect(res.recovery?.frac).toBe((readiness.score as number) / 100);
    expect(readiness.redFlag).toBe(false);
  });

  it('явные hrvToday/rhrToday/sleepHours/strainLoadAU переопределяют источники', () => {
    const res = computeDailyScores({
      date: DATE,
      hrvSeries: hrvHistory([60, 60, 60, 60, 60, 60, 60]),
      hrvToday: 60,
      rhrToday: 55,
      wearableHistory: rhrHistory([55, 55, 55, 55, 55, 55, 55]),
      sleepHours: 8,
      sleepQuality: 3,
      strainLoadAU: 500,
    });
    expect(res.recovery?.score).toBe(computeReadinessV2({ hrv: 80, rhr: 80, sleep: 100 }).score);
    expect(res.sleep?.score).toBe(100);
    expect(res.strain?.score).toBe(50);
    expect(res.missing).toEqual([]);
  });
});

describe('daily-scores: нет данных → null + missing', () => {
  it('пустой вход → все кольца null, missing в порядке recovery/strain/sleep', () => {
    const res = computeDailyScores({ date: DATE });
    expect(res.recovery).toBeNull();
    expect(res.strain).toBeNull();
    expect(res.sleep).toBeNull();
    expect(res.missing).toEqual(['recovery', 'strain', 'sleep']);
    expect(res.note).toBe('wellness-эвристика, не диагноз');
  });

  it('null/undefined вход и невалидная дата не бросают; дата падает на локальное сегодня', () => {
    const fromNull = computeDailyScores(null);
    const fromUndefined = computeDailyScores(undefined);
    const badDate = computeDailyScores({ date: '2026-02-31' });
    expect(fromNull.missing).toEqual(['recovery', 'strain', 'sleep']);
    expect(fromUndefined.missing).toEqual(['recovery', 'strain', 'sleep']);
    expect(badDate.date).toBe(localIsoDate());
    expect(badDate.missing).toEqual(['recovery', 'strain', 'sleep']);
  });

  it('битые записи источников игнорируются (без NaN/выдуманных нулей)', () => {
    const res = computeDailyScores({
      date: DATE,
      hrvSeries: [
        { date: 'not-a-date', rmssd: 60 },
        { date: DATE, rmssd: -5 },
        { date: DATE, rmssd: Number.NaN },
      ],
      wearableHistory: [
        { date: DATE, restingHR: 10 },
        { date: DATE, restingHR: 500 },
        { date: DATE, sleepHours: 0 },
      ],
      sleepEntries: [
        { date: DATE, hours: 30 },
        { date: 'x', hours: 8 },
      ],
      srpeSessions: [
        { date: DATE, sRPE: 0, durationMin: 60 },
        { date: DATE, sRPE: 11, durationMin: 60 },
        { date: DATE, sRPE: 8, durationMin: 0 },
        { date: 'bad', sRPE: 8, durationMin: 60 },
      ],
    });
    expect(res.recovery).toBeNull();
    expect(res.strain).toBeNull();
    expect(res.sleep).toBeNull();
    expect(res.missing).toEqual(['recovery', 'strain', 'sleep']);
    expect(JSON.stringify(res)).not.toMatch(/NaN|Infinity/);
  });
});

describe('daily-scores: частичные данные', () => {
  it('только сон → sleep 80, recovery считается readiness v2 по сну и балансу, strain null', () => {
    const res = computeDailyScores({
      date: DATE,
      sleepEntries: [{ date: DATE, hours: 7, quality: 3 }],
    });
    expectRingShape(res.sleep);
    expect(res.sleep).toEqual({ score: 80, frac: 0.8, label: 'хороший' });
    expect(res.strain).toBeNull();
    expect(res.missing).toEqual(['strain']);

    const balance = computeSleepBalance([{ date: DATE, hours: 7 }], {
      targetHours: SLEEP_BALANCE_DEFAULT_TARGET_HOURS,
      referenceDate: DATE,
    });
    const expected = computeReadinessV2({ sleep: 80, sleepBalance: balance.score });
    expect(res.recovery?.score).toBe(expected.score);
    expectRingShape(res.recovery);
  });

  it('HRV без личной базы (<7 прошлых значений) → recovery null; с базой → recovery 80', () => {
    const short = computeDailyScores({
      date: DATE,
      hrvSeries: [
        { date: shiftIsoDate(DATE, -2), rmssd: 60 },
        { date: shiftIsoDate(DATE, -1), rmssd: 60 },
        { date: DATE, rmssd: 60 },
      ],
    });
    expect(short.recovery).toBeNull();
    expect(short.missing).toEqual(['recovery', 'strain', 'sleep']);

    const withBase = computeDailyScores({
      date: DATE,
      hrvSeries: [...hrvHistory([60, 60, 60, 60, 60, 60, 60]), { date: DATE, rmssd: 60 }],
    });
    expect(withBase.recovery).toEqual({ score: 80, frac: 0.8, label: 'высокое' });
    expect(withBase.sleep).toBeNull();
    expect(withBase.strain).toBeNull();
    expect(withBase.missing).toEqual(['strain', 'sleep']);
  });

  it('только пульс покоя с базой → recovery есть, сон/нагрузка null', () => {
    const res = computeDailyScores({
      date: DATE,
      wearableHistory: [...rhrHistory([55, 55, 55, 55, 55, 55, 55]), { date: DATE, restingHR: 55 }],
    });
    expect(res.recovery?.score).toBe(80);
    expect(res.sleep).toBeNull();
    expect(res.strain).toBeNull();
    expect(res.missing).toEqual(['strain', 'sleep']);
  });

  it('сон вчерашней ночью и фолбэк sleepHours из носимого', () => {
    const yesterday = shiftIsoDate(DATE, -1);
    const diary = computeDailyScores({
      date: DATE,
      sleepEntries: [{ date: yesterday, hours: 8 }],
    });
    expect(diary.sleep?.score).toBe(100);
    expect(diary.recovery?.score).toBe(100);
    expect(diary.missing).toEqual(['strain']);

    const wearable = computeDailyScores({
      date: DATE,
      wearableHistory: [{ date: yesterday, sleepHours: 7 }],
    });
    expect(wearable.sleep?.score).toBe(80);
  });

  it('качество сна ±5 за балл от 3 и игнор значения вне 1..5', () => {
    const high = computeDailyScores({ date: DATE, sleepEntries: [{ date: DATE, hours: 7, quality: 5 }] });
    expect(high.sleep?.score).toBe(90);
    const low = computeDailyScores({ date: DATE, sleepEntries: [{ date: DATE, hours: 7, quality: 1 }] });
    expect(low.sleep?.score).toBe(70);
    const bad = computeDailyScores({ date: DATE, sleepEntries: [{ date: DATE, hours: 7, quality: 9 }] });
    expect(bad.sleep?.score).toBe(80);
  });
});

describe('daily-scores: strain — относительная база и фиксированная шкала', () => {
  it('фиксированная шкала без базы: 480 AU → 48 при ориентире 1000 AU', () => {
    const res = computeDailyScores({
      date: DATE,
      srpeSessions: [{ date: DATE, sRPE: 8, durationMin: 60 }],
    });
    expect(STRAIN_REFERENCE_AU).toBe(1000);
    expect(res.strain).toEqual({ score: 48, frac: 0.48, label: 'умеренная' });
    expect(res.missing).toEqual(['recovery', 'sleep']);
  });

  it('относительная база: средняя активного дня за 7 дней → 50; ×1.5 → 75; ×2 → 100', () => {
    const base = [
      { date: shiftIsoDate(DATE, -1), sRPE: 8, durationMin: 60 },
      { date: shiftIsoDate(DATE, -2), sRPE: 8, durationMin: 60 },
      { date: shiftIsoDate(DATE, -3), sRPE: 8, durationMin: 60 },
    ];
    const same = computeDailyScores({ date: DATE, srpeSessions: [...base, { date: DATE, sRPE: 8, durationMin: 60 }] });
    expect(same.strain).toEqual({ score: 50, frac: 0.5, label: 'умеренная' });

    const x15 = computeDailyScores({ date: DATE, srpeSessions: [...base, { date: DATE, sRPE: 9, durationMin: 80 }] });
    expect(x15.strain).toEqual({ score: 75, frac: 0.75, label: 'заметная' });

    const x2 = computeDailyScores({
      date: DATE,
      srpeSessions: [...base, { date: DATE, sRPE: 8, durationMin: 60 }, { date: DATE, sRPE: 8, durationMin: 60 }],
    });
    expect(x2.strain).toEqual({ score: 100, frac: 1, label: 'высокая' });
  });

  it('несколько сессий за день суммируются; вчерашние сессии вне 7-дневного окна не база', () => {
    const res = computeDailyScores({
      date: DATE,
      srpeSessions: [
        { date: DATE, sRPE: 7, durationMin: 30 },
        { date: DATE, sRPE: 6, durationMin: 40 },
        // вне окна 7 дней — не влияет на базу
        { date: shiftIsoDate(DATE, -10), sRPE: 9, durationMin: 90 },
        { date: shiftIsoDate(DATE, -12), sRPE: 9, durationMin: 90 },
        { date: shiftIsoDate(DATE, -14), sRPE: 9, durationMin: 90 },
      ],
    });
    // 7*30 + 6*40 = 450 AU → 45/100 по фиксированной шкале
    expect(res.strain?.score).toBe(45);
  });

  it('нет сессий за дату → strain null', () => {
    const res = computeDailyScores({
      date: DATE,
      srpeSessions: [{ date: shiftIsoDate(DATE, -1), sRPE: 8, durationMin: 60 }],
    });
    expect(res.strain).toBeNull();
    expect(res.missing).toContain('strain');
  });
});

describe('daily-scores: клиппинг 0–100 и округление', () => {
  it('сон: минимум 0 (1 ч), максимум 100 (8 ч + качество 5)', () => {
    const low = computeDailyScores({ date: DATE, sleepHours: 1 });
    expect(low.sleep).toEqual({ score: 0, frac: 0, label: 'малый' });
    expectRingShape(low.recovery);

    const high = computeDailyScores({ date: DATE, sleepHours: 8, sleepQuality: 5 });
    expect(high.sleep).toEqual({ score: 100, frac: 1, label: 'хороший' });
  });

  it('strain: гигантская нагрузка → 100, копеечная → 0, оба в 0..100', () => {
    const high = computeDailyScores({ date: DATE, strainLoadAU: 999999 });
    expect(high.strain).toEqual({ score: 100, frac: 1, label: 'высокая' });
    const low = computeDailyScores({ date: DATE, strainLoadAU: 1 });
    expect(low.strain).toEqual({ score: 0, frac: 0, label: 'минимальная' });
    const zero = computeDailyScores({ date: DATE, strainLoadAU: 0 });
    expect(zero.strain).toBeNull();
  });

  it('recovery: провал HRV даёт red-flag cap ≤ 30 и остаётся в 0..100', () => {
    const res = computeDailyScores({
      date: DATE,
      hrvSeries: [...hrvHistory([60, 60, 60, 60, 60, 60, 60]), { date: DATE, rmssd: 1 }],
    });
    expectRingShape(res.recovery);
    expect(res.recovery?.score).toBeLessThanOrEqual(30);
    expect(res.recovery?.score).toBeGreaterThanOrEqual(0);
  });
});

describe('daily-scores: share-текст и формат даты', () => {
  it('дата DD.MM.YYYY, три строки значений, дисклеймер, без эмодзи', () => {
    const res = computeDailyScores(fullInput());
    const text = buildDailyScoresShareText(res);
    expect(formatDailyScoresDate(DATE)).toBe('10.03.2026');
    expect(formatDailyScoresDate('bad')).toBe('bad');
    expect(text).toContain('Daily scores · 10.03.2026');
    expect(text).toMatch(/Восстановление: \d+\/100 \(.+\)/);
    expect(text).toContain('Нагрузка: 50/100 (умеренная)');
    expect(text).toContain('Сон: 100/100 (хороший)');
    expect(text).toContain('wellness-эвристика, не диагноз');
    expect(text).not.toMatch(EMOJI_RE);
  });

  it('нет данных → «нет данных» в строках и дисклеймер на месте', () => {
    const res = computeDailyScores({ date: DATE });
    const text = buildDailyScoresShareText(res);
    expect(text).toContain('Восстановление: нет данных');
    expect(text).toContain('Нагрузка: нет данных');
    expect(text).toContain('Сон: нет данных');
    expect(text).toContain('wellness-эвристика, не диагноз');
  });
});

describe('daily-scores: детерминизм', () => {
  it('два вызова дают одинаковый результат; порядок массивов не влияет', () => {
    const a = computeDailyScores(fullInput());
    const b = computeDailyScores(fullInput());
    expect(a).toEqual(b);

    const base = fullInput();
    const reversed = computeDailyScores({
      ...base,
      hrvSeries: [...(base.hrvSeries ?? [])].reverse(),
      wearableHistory: [...(base.wearableHistory ?? [])].reverse(),
      sleepEntries: [...(base.sleepEntries ?? [])].reverse(),
      srpeSessions: [...(base.srpeSessions ?? [])].reverse(),
    });
    expect(reversed).toEqual(a);
  });
});

describe('daily-scores: loadDailyScores читает localStorage (guarded)', () => {
  it('he_hrv_log + he_wearable_history_v1 + he_sleep_diary + he_srpe_sessions → 3 кольца', () => {
    localStorage.setItem(
      'he_hrv_log',
      JSON.stringify([
        ...hrvHistory([60, 60, 60, 60, 60, 60, 60]).map((p) => ({ date: p.date, hrvMs: p.rmssd })),
        { date: DATE, hrvMs: 62 },
      ]),
    );
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify([
        ...rhrHistory([55, 55, 55, 55, 55, 55, 55]).map((p) => ({ date: p.date, restingHR: p.restingHR })),
        { date: DATE, restingHR: 54 },
      ]),
    );
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: DATE, hours: 8, quality: 4 }]));
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify([
        { date: shiftIsoDate(DATE, -1), sRPE: 8, durationMin: 60 },
        { date: shiftIsoDate(DATE, -2), sRPE: 8, durationMin: 60 },
        { date: shiftIsoDate(DATE, -3), sRPE: 8, durationMin: 60 },
        { date: DATE, sRPE: 8, durationMin: 60 },
      ]),
    );

    const res: DailyScores = loadDailyScores(DATE, DATE);
    expect(res.date).toBe(DATE);
    expect(res.missing).toEqual([]);
    expect(res.sleep).toEqual({ score: 100, frac: 1, label: 'хороший' });
    expect(res.strain).toEqual({ score: 50, frac: 0.5, label: 'умеренная' });
    expectRingShape(res.recovery);
  });

  it('битый JSON во всех ключах → пустые кольца, без исключений', () => {
    for (const key of ['he_hrv_log', 'he_wearable_history_v1', 'he_sleep_diary', 'he_srpe_sessions']) {
      localStorage.setItem(key, '{{{broken');
    }
    let res: DailyScores | null = null;
    expect(() => {
      res = loadDailyScores(DATE, DATE);
    }).not.toThrow();
    expect(res).not.toBeNull();
    expect(res?.missing).toEqual(['recovery', 'strain', 'sleep']);
  });

  it('дата по умолчанию — переданное today (или локальное сегодня)', () => {
    expect(loadDailyScores(undefined, '2026-03-10').date).toBe('2026-03-10');
    expect(loadDailyScores().date).toBe(localIsoDate());
  });
});

describe('daily-scores: TRIMP-фолбэк Strain при отсутствии sRPE', () => {
  // Пульс покоя 60, макс 190, 60 мин при avgHr 150 → Banister TRIMP 100.4 (муж.).
  const workoutDay = (
    date: string,
    sessions = 1,
  ): {
    date: string;
    restingHR: number;
    maxHR: number;
    workouts: Array<{ type: string; start: string; end: string; durationMin: number; avgHr: number }>;
  } => ({
    date,
    restingHR: 60,
    maxHR: 190,
    workouts: Array.from({ length: sessions }, (_, i) => ({
      type: 'run',
      start: `${date}T0${8 + i}:00:00Z`,
      end: `${date}T0${9 + i}:00:00Z`,
      durationMin: 60,
      avgHr: 150,
    })),
  });

  it('тренировки носимого без sRPE: TRIMP / личная средняя за 7 дней × 50 → 50', () => {
    const res = computeDailyScores({
      date: DATE,
      wearableHistory: [workoutDay(shiftIsoDate(DATE, -2)), workoutDay(shiftIsoDate(DATE, -1)), workoutDay(DATE)],
    });
    expect(res.strain).toEqual({ score: 50, frac: 0.5, label: 'умеренная' });
    expect(res.missing).toEqual(['recovery', 'sleep']);
  });

  it('две сессии за день дают ×2 к базе → 100 (кламп)', () => {
    const res = computeDailyScores({
      date: DATE,
      wearableHistory: [workoutDay(shiftIsoDate(DATE, -2)), workoutDay(shiftIsoDate(DATE, -1)), workoutDay(DATE, 2)],
    });
    expect(res.strain?.score).toBe(100);
    expect(res.strain?.label).toBe('высокая');
  });

  it('без личной базы TRIMP или без HR-данных → strain null (без выдуманной шкалы)', () => {
    const noBase = computeDailyScores({ date: DATE, wearableHistory: [workoutDay(DATE)] });
    expect(noBase.strain).toBeNull();
    expect(noBase.missing).toContain('strain');

    const noHr = computeDailyScores({
      date: DATE,
      wearableHistory: [
        { date: shiftIsoDate(DATE, -1), restingHR: 60, maxHR: 190, workouts: [{ type: 'walk', durationMin: 30 }] },
        { date: DATE, restingHR: 60, maxHR: 190, workouts: [{ type: 'walk', durationMin: 30 }] },
      ],
    });
    expect(noHr.strain).toBeNull();
  });

  it('sRPE и явный strainLoadAU приоритетнее TRIMP-фолбэка (существующая логика не меняется)', () => {
    const withSrpe = computeDailyScores({
      date: DATE,
      wearableHistory: [workoutDay(shiftIsoDate(DATE, -1)), workoutDay(DATE)],
      srpeSessions: [{ date: DATE, sRPE: 8, durationMin: 60 }],
    });
    // sRPE: 480 AU по фиксированной шкале → 48 (не TRIMP-50)
    expect(withSrpe.strain).toEqual({ score: 48, frac: 0.48, label: 'умеренная' });

    const withExplicit = computeDailyScores({
      date: DATE,
      wearableHistory: [workoutDay(shiftIsoDate(DATE, -1)), workoutDay(DATE)],
      strainLoadAU: 750,
    });
    expect(withExplicit.strain?.score).toBe(75);
  });

  it('loadDailyScores читает тренировки из he_wearable_history_v1 как фолбэк', () => {
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify([shiftIsoDate(DATE, -1), shiftIsoDate(DATE, -2), DATE].map((d) => workoutDay(d))),
    );
    const res = loadDailyScores(DATE, DATE);
    expect(res.strain).toEqual({ score: 50, frac: 0.5, label: 'умеренная' });
    expect(res.missing).toEqual(['recovery', 'sleep']);
  });
});
