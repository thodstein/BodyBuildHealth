/**
 * checkin-sync.test.ts — тесты синхронизации чек-ина с дневниками Профиля:
 * pullFromProfileDiaries (подтягивание веса/сна/пульса) и
 * pushToProfileDiaries (запись в he_weight_log / he_sleep_diary / he_bp_diary).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { shiftIsoDate } from '../../core/local-date';
import {
  getRollingAverages,
  getTodayMetric,
  pullFromProfileDiaries,
  pushToProfileDiaries,
  commitQuickCheckin,
  syncHistoryFromProfileDiariesChecked,
  getAllTimeStats,
  computeWeightTrend,
  weightTrend,
  goalProgress,
  resolveGoalStartWeight,
  weeksToGoal,
  loadMetrics,
  type DailyMetrics,
} from '../profile-settings.engine';

const SLEEP_KEY = 'he_sleep_diary';
const BP_KEY = 'he_bp_diary';
const WEIGHT_KEY = 'he_weight_log';

const baseMetric = (): DailyMetrics => ({
  date: '2026-08-13',
  sleepHours: 7,
  sleepQuality: 4,
  restingHR: 60,
  hrvMs: 45,
  weightKg: 80,
  waterLiters: 2,
  steps: 5000,
  subjectiveEnergy: 4,
  subjectiveSoreness: 2,
  subjectiveStress: 3,
  notes: '',
});

beforeEach(() => {
  localStorage.clear();
});

describe('pullFromProfileDiaries', () => {
  it('без записей в дневниках — возвращает метрику как есть', () => {
    const m = baseMetric();
    expect(pullFromProfileDiaries(m)).toEqual(m);
  });

  it('подтягивает вес из he_weight_log на ту же дату', () => {
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-13', weight: 82.5 }]));
    const m = pullFromProfileDiaries(baseMetric());
    expect(m.weightKg).toBe(82.5);
  });

  it('подтягивает часы и качество сна из he_sleep_diary', () => {
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: '2026-08-13', hours: 6.5, quality: 2 }]));
    const m = pullFromProfileDiaries(baseMetric());
    expect(m.sleepHours).toBe(6.5);
    expect(m.sleepQuality).toBe(2);
  });

  it('подтягивает пульс покоя из he_bp_diary', () => {
    localStorage.setItem(BP_KEY, JSON.stringify([{ date: '2026-08-13', systolic: 120, diastolic: 80, pulse: 68 }]));
    const m = pullFromProfileDiaries(baseMetric());
    expect(m.restingHR).toBe(68);
  });

  it('запись на ДРУГУЮ дату не влияет на сегодня', () => {
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-12', weight: 90 }]));
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: '2026-08-12', hours: 9 }]));
    const m = pullFromProfileDiaries(baseMetric());
    expect(m.weightKg).toBe(80);
    expect(m.sleepHours).toBe(7);
  });
});

describe('честные значения вместо выдуманных дефолтов', () => {
  it('getTodayMetric без чек-ина и дневников не фабрикует 7ч/80кг/5000 шагов', () => {
    const m = getTodayMetric();
    expect(m.weightKg).toBe(0);
    expect(m.sleepHours).toBe(0);
    expect(m.sleepQuality).toBe(0);
    expect(m.restingHR).toBe(0);
    expect(m.hrvMs).toBe(0);
    expect(m.steps).toBe(0);
    expect(m.waterLiters).toBe(0);
    expect(m.subjectiveEnergy).toBe(0);
  });

  it('getTodayMetric подтягивает реальные вес/сон/пульс из дневников за сегодня', () => {
    const today = getTodayMetric().date;
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: today, weight: 81.2 }]));
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: today, hours: 6.5, quality: 3 }]));
    localStorage.setItem(BP_KEY, JSON.stringify([{ date: today, pulse: 58 }]));
    const m = getTodayMetric();
    expect(m.weightKg).toBe(81.2);
    expect(m.sleepHours).toBe(6.5);
    expect(m.sleepQuality).toBe(3);
    expect(m.restingHR).toBe(58);
    expect(m.steps).toBe(0);
  });

  it('getRollingAverages без истории — нули, а не 7/45/80/2', () => {
    expect(getRollingAverages()).toEqual({ sleep: 0, hrv: 0, weight: 0, water: 0 });
  });
});

describe('pushToProfileDiaries', () => {
  it('вес → he_weight_log (upsert по дате, без дублей)', async () => {
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-12', weight: 81 }]));
    const out = await pushToProfileDiaries({ ...baseMetric(), weightKg: 82 });
    expect(out.weight).toBe(true);
    const log = JSON.parse(localStorage.getItem(WEIGHT_KEY) || '[]');
    expect(log).toHaveLength(2);
    const today = log.find((e: any) => e.date === '2026-08-13');
    expect(today.weight).toBe(82);
  });

  it('вес обновляет существующую запись за ту же дату', async () => {
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-13', weight: 80, waistCm: 85 }]));
    await pushToProfileDiaries({ ...baseMetric(), weightKg: 79.4 });
    const log = JSON.parse(localStorage.getItem(WEIGHT_KEY) || '[]');
    expect(log).toHaveLength(1);
    expect(log[0].weight).toBe(79.4);
    expect(log[0].waistCm).toBe(85);
  });

  it('сон → he_sleep_diary, сохраняя существующие поля (пробуждения)', async () => {
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: '2026-08-13', hours: 6, quality: 3, awakenings: 2 }]));
    const out = await pushToProfileDiaries({ ...baseMetric(), sleepHours: 7.5, sleepQuality: 4 });
    expect(out.sleep).toBe(true);
    const diary = JSON.parse(localStorage.getItem(SLEEP_KEY) || '[]');
    expect(diary).toHaveLength(1);
    expect(diary[0].hours).toBe(7.5);
    expect(diary[0].quality).toBe(4);
    expect(diary[0].awakenings).toBe(2);
  });

  it('пульс → he_bp_diary без выдумывания АД', async () => {
    const out = await pushToProfileDiaries({ ...baseMetric(), restingHR: 55 });
    expect(out.bp).toBe(true);
    const bp = JSON.parse(localStorage.getItem(BP_KEY) || '[]');
    expect(bp).toHaveLength(1);
    expect(bp[0].pulse).toBe(55);
    expect(bp[0].systolic).toBeUndefined();
  });

  it('нулевые значения не пишутся (вес 0 / сон 0 / пульс 0)', async () => {
    const out = await pushToProfileDiaries({ ...baseMetric(), weightKg: 0, sleepHours: 0, restingHR: 0 });
    expect(out.weight).toBe(false);
    expect(out.sleep).toBe(false);
    expect(out.bp).toBe(false);
    expect(localStorage.getItem(WEIGHT_KEY)).toBeNull();
    expect(localStorage.getItem(SLEEP_KEY)).toBeNull();
    expect(localStorage.getItem(BP_KEY)).toBeNull();
  });

  it('пульс обновляет существующую запись АД за дату, не затирая АД', async () => {
    localStorage.setItem(BP_KEY, JSON.stringify([{ date: '2026-08-13', systolic: 130, diastolic: 85, pulse: 70 }]));
    await pushToProfileDiaries({ ...baseMetric(), restingHR: 62 });
    const bp = JSON.parse(localStorage.getItem(BP_KEY) || '[]');
    expect(bp).toHaveLength(1);
    expect(bp[0].pulse).toBe(62);
    expect(bp[0].systolic).toBe(130);
  });
});

describe('честная статистика и серии (getAllTimeStats)', () => {
  it('без записей — нули', () => {
    expect(getAllTimeStats()).toEqual({
      totalDays: 0,
      bestSleep: 0,
      bestHRV: 0,
      lowestWeight: 0,
      highestWeight: 0,
      longestStreak: 0,
    });
  });

  it('один день — серия 1 день; дубли дат не раздувают totalDays', () => {
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        { ...baseMetric(), date: '2026-08-10' },
        { ...baseMetric(), date: '2026-08-10' },
      ]),
    );
    const s = getAllTimeStats();
    expect(s.totalDays).toBe(1);
    expect(s.longestStreak).toBe(1);
  });

  it('3 дня подряд + разрыв → longestStreak считается в днях', () => {
    const dates = ['2026-08-10', '2026-08-11', '2026-08-12', '2026-08-15'];
    localStorage.setItem('he_daily_metrics', JSON.stringify(dates.map((date) => ({ ...baseMetric(), date }))));
    const s = getAllTimeStats();
    expect(s.totalDays).toBe(4);
    expect(s.longestStreak).toBe(3);
  });

  it('нулевые вес/сон из синка дневников не портят min/best', () => {
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        { ...baseMetric(), date: '2026-08-10', weightKg: 0, sleepHours: 0, hrvMs: 0 },
        { ...baseMetric(), date: '2026-08-11', weightKg: 80, sleepHours: 7, hrvMs: 50 },
      ]),
    );
    const s = getAllTimeStats();
    expect(s.lowestWeight).toBe(80);
    expect(s.highestWeight).toBe(80);
    expect(s.bestSleep).toBe(7);
    expect(s.bestHRV).toBe(50);
  });
});

describe('7-дневные средние и тренд веса без нулевых значений', () => {
  it('getRollingAverages усредняет только реальные значения полей', () => {
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        { ...baseMetric(), date: '2026-08-10', sleepHours: 7, weightKg: 0, waterLiters: 0 },
        { ...baseMetric(), date: '2026-08-11', sleepHours: 0, weightKg: 80, waterLiters: 2 },
      ]),
    );
    const r = getRollingAverages();
    expect(r.sleep).toBe(7);
    expect(r.weight).toBe(80);
    expect(r.water).toBe(2);
    expect(r.hrv).toBe(45);
  });

  it('computeWeightTrend игнорирует нулевые веса и требует минимум 3 точки', () => {
    const points = [
      { date: '2026-08-10', weightKg: 0 },
      { date: '2026-08-11', weightKg: 80 },
      { date: '2026-08-12', weightKg: 81 },
      { date: '2026-08-13', weightKg: 82 },
    ];
    expect(computeWeightTrend(points, 7)).toBe(7);
    expect(computeWeightTrend(points.slice(0, 3), 7)).toBe(0);
  });

  it('computeWeightTrend учитывает разреженные даты: 80→79→78 за 20 дней = −0.7 кг/нед', () => {
    const points = [
      { date: '2026-01-01', weightKg: 80 },
      { date: '2026-01-11', weightKg: 79 },
      { date: '2026-01-21', weightKg: 78 },
    ];
    const trend = computeWeightTrend(points, 7);
    expect(trend).toBeCloseTo(-0.7, 5);
    // ETA честная: 2 кг до цели при −0.7 кг/нед ≈ 3 недели (а не 0 при −7 кг/нед).
    expect(weeksToGoal(78, { targetWeight: 76 }, trend)).toBe(3);
  });

  it('weightTrend читает he_daily_metrics', () => {
    const dates = ['2026-08-11', '2026-08-12', '2026-08-13'];
    const weights = [80, 81, 82];
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify(dates.map((date, i) => ({ ...baseMetric(), date, weightKg: weights[i] }))),
    );
    expect(weightTrend(7)).toBe(7);
  });
});

describe('goalProgress / weeksToGoal — честно без цели', () => {
  it('goalProgress без/с битой целью или весом → 0', () => {
    expect(goalProgress(80, undefined as unknown as { startWeight: number; targetWeight: number })).toBe(0);
    expect(goalProgress(80, { startWeight: 0, targetWeight: 0 })).toBe(0);
    expect(goalProgress(0, { startWeight: 90, targetWeight: 80 })).toBe(0);
  });

  it('goalProgress считает в обе стороны и клампит 0..100', () => {
    expect(goalProgress(85, { startWeight: 90, targetWeight: 80 })).toBe(50);
    expect(goalProgress(75, { startWeight: 70, targetWeight: 80 })).toBe(50);
    expect(goalProgress(85, { startWeight: 90, targetWeight: 90 })).toBe(100);
    expect(goalProgress(95, { startWeight: 90, targetWeight: 80 })).toBe(0);
  });

  it('weeksToGoal без цели/веса → 0, иначе по тренду', () => {
    expect(weeksToGoal(80, undefined as unknown as { targetWeight: number }, -0.5)).toBe(0);
    expect(weeksToGoal(0, { targetWeight: 75 }, -0.5)).toBe(0);
    expect(weeksToGoal(80, { targetWeight: 75 }, -0.5)).toBe(10);
  });
});

describe('resolveGoalStartWeight — база прогресса к цели по весу', () => {
  const series = [
    { date: '2026-08-20', weightKg: 80 },
    { date: '2026-08-01', weightKg: 90 },
    { date: '2026-08-10', weightKg: 85 },
  ];

  it('явный startWeight приоритетнее createdAt и истории (сортирует серию)', () => {
    expect(resolveGoalStartWeight({ startWeight: 88, createdAt: '2026-08-15' }, series)).toEqual({
      startWeight: 88,
      source: 'explicit',
    });
  });

  it('createdAt/startedAt → первый вес на/после даты цели, а не самый ранний', () => {
    expect(resolveGoalStartWeight({ createdAt: '2026-08-05' }, series)).toEqual({
      startWeight: 85,
      source: 'createdAt',
    });
    expect(resolveGoalStartWeight({ createdAt: '2026-08-01T09:00:00.000Z' }, series)).toEqual({
      startWeight: 90,
      source: 'createdAt',
    });
    expect(resolveGoalStartWeight({ startedAt: '2026-08-20' }, series)).toEqual({
      startWeight: 80,
      source: 'createdAt',
    });
  });

  it('без явного старта/даты или без веса после даты → самый ранний вес', () => {
    expect(resolveGoalStartWeight({}, series)).toEqual({ startWeight: 90, source: 'earliest' });
    expect(resolveGoalStartWeight({ startWeight: 0, createdAt: 'bad-date' }, series)).toEqual({
      startWeight: 90,
      source: 'earliest',
    });
    expect(resolveGoalStartWeight({ createdAt: '2026-09-01' }, series)).toEqual({
      startWeight: 90,
      source: 'earliest',
    });
  });

  it('нет валидных весов → 0/none; NaN/Infinity/отрицательные не проходят', () => {
    expect(resolveGoalStartWeight({}, [])).toEqual({ startWeight: 0, source: 'none' });
    expect(
      resolveGoalStartWeight({}, [
        { date: '2026-08-01', weightKg: NaN },
        { date: '2026-08-02', weightKg: -5 },
        { date: '2026-08-03', weightKg: 0 },
      ]),
    ).toEqual({ startWeight: 0, source: 'none' });
    expect(resolveGoalStartWeight({ startWeight: Infinity }, series)).toEqual({
      startWeight: 90,
      source: 'earliest',
    });
    expect(resolveGoalStartWeight({ startWeight: -10 }, [{ date: '2026-08-01', weightKg: 80 }])).toEqual({
      startWeight: 80,
      source: 'earliest',
    });
  });

  it('смена цели не меняет базу: процент пересчитывается от startWeight, нулевая дельта безопасна', () => {
    const start = resolveGoalStartWeight({ createdAt: '2026-08-05' }, series).startWeight;
    expect(start).toBe(85);
    expect(goalProgress(80, { startWeight: start, targetWeight: 75 })).toBe(50);
    expect(goalProgress(80, { startWeight: start, targetWeight: 72 })).toBe(38);
    expect(goalProgress(80, { startWeight: 80, targetWeight: 80 })).toBe(100);
    expect(Number.isFinite(goalProgress(80, { startWeight: 80, targetWeight: 80 }))).toBe(true);
  });
});

describe('commitQuickCheckin — транзакционная честная запись', () => {
  const failSetItem = (keyToFail: string) => {
    const orig = localStorage.setItem.bind(localStorage);
    return vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === keyToFail) throw new Error('QuotaExceededError');
      orig(key, value);
    });
  };

  it('сохраняет he_daily_metrics и пишет вес/сон/пульс в дневники', () => {
    const today = getTodayMetric().date;
    const res = commitQuickCheckin({
      sleepHours: 7.5,
      weightKg: 81.2,
      restingHR: 58,
      steps: 5000,
      waterLiters: 2,
      subjectiveEnergy: 4,
      subjectiveStress: 2,
    });
    expect(res.ok).toBe(true);
    expect(res.pushed).toEqual({ weight: true, sleep: true, bp: true });
    const metrics = loadMetrics();
    expect(metrics).toHaveLength(1);
    expect(metrics[0]).toMatchObject({ date: today, weightKg: 81.2, sleepHours: 7.5, steps: 5000, waterLiters: 2 });
    expect(JSON.parse(localStorage.getItem(WEIGHT_KEY) || '[]').find((e: any) => e.date === today)?.weight).toBe(81.2);
    expect(JSON.parse(localStorage.getItem(SLEEP_KEY) || '[]').find((e: any) => e.date === today)?.hours).toBe(7.5);
    expect(JSON.parse(localStorage.getItem(BP_KEY) || '[]').find((e: any) => e.date === today)?.pulse).toBe(58);
  });

  it('syncToDiaries=false — пишет только he_daily_metrics', () => {
    const res = commitQuickCheckin({ weightKg: 81, sleepHours: 7 }, { syncToDiaries: false });
    expect(res.ok).toBe(true);
    expect(res.pushed).toEqual({ weight: false, sleep: false, bp: false });
    expect(loadMetrics()).toHaveLength(1);
    expect(localStorage.getItem(WEIGHT_KEY)).toBeNull();
    expect(localStorage.getItem(SLEEP_KEY)).toBeNull();
    expect(localStorage.getItem(BP_KEY)).toBeNull();
  });

  it('quota на he_daily_metrics → ok=false, error, ничего не записано', () => {
    const spy = failSetItem('he_daily_metrics');
    const res = commitQuickCheckin({ weightKg: 81, sleepHours: 7 });
    spy.mockRestore();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Не удалось сохранить чек-ин/);
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    expect(localStorage.getItem(WEIGHT_KEY)).toBeNull();
    expect(localStorage.getItem(SLEEP_KEY)).toBeNull();
  });

  it('quota на дневнике сна откатывает и метрики, и уже записанный вес', () => {
    const spy = failSetItem(SLEEP_KEY);
    const res = commitQuickCheckin({ weightKg: 81, sleepHours: 7 });
    spy.mockRestore();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/дневники/);
    expect(res.pushed).toEqual({ weight: false, sleep: false, bp: false });
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    expect(localStorage.getItem(WEIGHT_KEY)).toBeNull();
    expect(localStorage.getItem(SLEEP_KEY)).toBeNull();
  });

  it('сбой отката: не удаляет ключи со снимком и сообщает rollbackFailed', () => {
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-12', weight: 80 }]));
    localStorage.setItem(BP_KEY, JSON.stringify([{ date: '2026-08-12', pulse: 60 }]));
    localStorage.setItem('he_daily_metrics', JSON.stringify([{ ...baseMetric(), date: '2026-08-12' }]));
    const origSet = localStorage.setItem.bind(localStorage);
    let weightWrites = 0;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BP_KEY) throw new Error('QuotaExceededError');
      if (key === WEIGHT_KEY) {
        weightWrites += 1;
        // 1-я запись — push веса (успешна), 2-я — восстановление снимка (падает).
        if (weightWrites > 1) throw new Error('QuotaExceededError');
      }
      origSet(key, value);
    });
    const res = commitQuickCheckin({ weightKg: 82, restingHR: 58 });
    spy.mockRestore();

    expect(res.ok).toBe(false);
    expect(res.rollbackFailed).toBe(true);
    expect(res.error).toMatch(/откат не удался/);
    // Ключ со снимком не удалён: остаётся то, что реально лежит в хранилище.
    const weightRaw = localStorage.getItem(WEIGHT_KEY);
    expect(weightRaw).not.toBeNull();
    expect(JSON.parse(weightRaw || '[]').find((e: any) => e.weight === 82)).toBeTruthy();
    // Старый BP-ключ тоже сохранён (его не удалили при сбое восстановления).
    expect(JSON.parse(localStorage.getItem(BP_KEY) || '[]')).toEqual([{ date: '2026-08-12', pulse: 60 }]);
    // Метрики, чей снимок восстановился, — прежние.
    expect(JSON.parse(localStorage.getItem('he_daily_metrics') || '[]')[0]).toMatchObject({ date: '2026-08-12' });
  });

  it('откат убирает архив веса, записанный побочно при переполнении лога', () => {
    const today = getTodayMetric().date;
    const oldLog = Array.from({ length: 365 }, (_, i) => ({
      date: shiftIsoDate(today, i - 365),
      weight: 80,
    }));
    localStorage.setItem(WEIGHT_KEY, JSON.stringify(oldLog));
    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === SLEEP_KEY) throw new Error('QuotaExceededError');
      origSet(key, value);
    });
    const res = commitQuickCheckin({ weightKg: 82, sleepHours: 7 });
    spy.mockRestore();

    expect(res.ok).toBe(false);
    expect(res.rollbackFailed).toBe(false);
    expect(JSON.parse(localStorage.getItem(WEIGHT_KEY) || '[]')).toHaveLength(365);
    expect(JSON.parse(localStorage.getItem(WEIGHT_KEY) || '[]').some((e: any) => e.date === today)).toBe(false);
    expect(localStorage.getItem('he_weight_log_archive')).toBeNull();
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
  });

  it('при сбое прежние записи дневников/метрик восстанавливаются', () => {
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-12', weight: 80 }]));
    localStorage.setItem('he_daily_metrics', JSON.stringify([{ ...baseMetric(), date: '2026-08-12' }]));
    const spy = failSetItem(BP_KEY);
    const res = commitQuickCheckin({ restingHR: 58, weightKg: 82 });
    spy.mockRestore();
    expect(res.ok).toBe(false);
    expect(JSON.parse(localStorage.getItem(WEIGHT_KEY) || '[]')).toEqual([{ date: '2026-08-12', weight: 80 }]);
    expect(loadMetrics()).toHaveLength(1);
    expect(loadMetrics()[0].date).toBe('2026-08-12');
    expect(loadMetrics()[0].weightKg).toBe(80);
  });
});

describe('syncHistoryFromProfileDiariesChecked', () => {
  it('quota на he_daily_metrics → ok=false, created=0, метрики не созданы', () => {
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: '2026-08-02', hours: 7, quality: 4 }]));
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_daily_metrics') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    const res = syncHistoryFromProfileDiariesChecked();
    spy.mockRestore();
    expect(res).toEqual({ ok: false, created: 0 });
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
  });

  it('ok=true и число созданных дат', () => {
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: '2026-08-02', hours: 7, quality: 4 }]));
    localStorage.setItem(WEIGHT_KEY, JSON.stringify([{ date: '2026-08-03', weight: 80 }]));
    expect(syncHistoryFromProfileDiariesChecked()).toEqual({ ok: true, created: 2 });
  });
});
