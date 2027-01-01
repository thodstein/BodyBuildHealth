/**
 * recovery-baseline.engine.test.ts — D-06: персональная база (медиана + 1.4826·MAD,
 * полы, окно 60/мин 7), dead zone, z → score, фазы обучения, sleep balance
 * (затухание 0.906, кэп ±2 ч), SRI (минутные слоты, порог 120 ч пар, полосы UK
 * Biobank / Windred 2024), Energy 0–100 и Readiness v2 (веса, red-flag cap 30,
 * Alert ≤ 54) + регресс текущей calcReadiness.
 */
import { describe, expect, it } from 'vitest';
import {
  RECOVERY_MAD_FLOORS,
  RECOVERY_METRIC_LABEL_RU,
  SLEEP_BALANCE_CAP_HOURS,
  SLEEP_BALANCE_DECAY,
  SRI_BAND_LABEL_RU,
  WELLNESS_DISCLAIMER_RU,
  computeEnergy,
  computeMetricBaseline,
  computeSleepBalance,
  computeSri,
  daysBetweenIsoDates,
  deadZone,
  evaluateRecoveryMetric,
  learningPhase,
  metricScoreFromZ,
  metricZ,
  rawScoreFromZ,
  scoreFromZ,
  sleepDurationScore,
  sriBand,
  type SleepNight,
  type SleepStage,
  type SriNight,
} from '../recovery-baseline.engine';
import {
  READINESS_V2_ALERT_THRESHOLD,
  READINESS_V2_RED_FLAG_CAP,
  READINESS_V2_WEIGHTS,
  calcReadiness,
  computeReadinessV2,
} from '../../readiness.engine';
import type { ReadinessInput } from '../../../core/types';

const repeat = (value: number, count: number): number[] => Array.from({ length: count }, () => value);

function isoDaysBefore(referenceIso: string, days: number): string {
  const [y, m, d] = referenceIso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d) - days * 86_400_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

const FULL_DAY: SleepStage[] = ['wake', 'light'];

function makeMinutes(sleepStart: number, sleepEnd: number): SleepStage[] {
  const minutes: SleepStage[] = Array.from({ length: 1440 }, () => 'wake');
  for (let m = sleepStart; m < sleepEnd; m += 1) minutes[m] = 'light';
  return minutes;
}

const NIGHT_A = makeMinutes(660, 1140); // 23:00–07:00 в слотах 12:00–12:00
const NIGHT_B = makeMinutes(780, 1260); // 01:00–09:00

describe('recovery-baseline: baseline медиана + 1.4826·MAD', () => {
  it('полы MAD по метрикам: плоская база не даёт разброс 0', () => {
    const hrv = computeMetricBaseline('hrv', repeat(60, 7));
    expect(hrv).not.toBeNull();
    expect(hrv!.n).toBe(7);
    expect(hrv!.center).toBeCloseTo(Math.log(60), 6);
    expect(hrv!.mad).toBe(0);
    expect(hrv!.spread).toBe(RECOVERY_MAD_FLOORS.hrv);
    expect(hrv!.spread).toBe(0.05);
    expect(hrv!.ready).toBe(true);

    const rhr = computeMetricBaseline('rhr', repeat(55, 7));
    expect(rhr!.center).toBe(55);
    expect(rhr!.spread).toBe(2);

    const resp = computeMetricBaseline('respiration', repeat(14, 7));
    expect(resp!.center).toBe(14);
    expect(resp!.spread).toBe(0.5);

    const skin = computeMetricBaseline('skinTemp', repeat(36.6, 7));
    expect(skin!.center).toBeCloseTo(36.6, 6);
    expect(skin!.spread).toBe(0.15);

    const spo2 = computeMetricBaseline('spo2', repeat(97, 7));
    expect(spo2!.center).toBe(97);
    expect(spo2!.spread).toBe(0.5);
  });

  it('1.4826·MAD доминирует над полом, когда разброс реальный', () => {
    const history = [50, 53, 55, 57, 60, 62, 65];
    const base = computeMetricBaseline('rhr', history)!;
    // медиана 57, |отклонения| [7,4,2,0,3,5,8] → MAD 4
    expect(base.center).toBe(57);
    expect(base.mad).toBe(4);
    expect(base.spread).toBeCloseTo(1.4826 * 4, 6);
    expect(base.spread).toBeGreaterThan(base.floor);
  });

  it('минимум 7 значений: 6 → ready=false, z/score null; 7 → готово', () => {
    const six = computeMetricBaseline('rhr', repeat(55, 6))!;
    expect(six.ready).toBe(false);
    expect(metricZ('rhr', 60, six)).toBeNull();
    const evalSix = evaluateRecoveryMetric('rhr', 60, repeat(55, 6));
    expect(evalSix.score).toBeNull();
    expect(evalSix.z).toBeNull();
    expect(evalSix.phase).toBe('insufficient');

    const seven = computeMetricBaseline('rhr', repeat(55, 7))!;
    expect(seven.ready).toBe(true);
    expect(metricZ('rhr', 59, seven)).toBe(2);
    const evalSeven = evaluateRecoveryMetric('rhr', 59, repeat(55, 7));
    expect(evalSeven.score).toBe(40);
    expect(evalSeven.phase).toBe('stabilizing');
    expect(evalSeven.nights).toBe(7);
  });

  it('окно до 60 ночей: старые выбросы за пределами окна не влияют', () => {
    const history = [...repeat(999, 20), ...repeat(55, 60)];
    const base = computeMetricBaseline('rhr', history)!;
    expect(base.n).toBe(60);
    expect(base.center).toBe(55);
    expect(base.mad).toBe(0);
    expect(base.spread).toBe(2);
  });

  it('HRV в ln-шкале и фильтр невалидных значений', () => {
    const base = computeMetricBaseline('hrv', [NaN, 0, -5, 60, 70])!;
    expect(base.n).toBe(2);
    expect(base.center).toBeCloseTo((Math.log(60) + Math.log(70)) / 2, 6);
    expect(computeMetricBaseline('hrv', [NaN, 0, -1])).toBeNull();
    expect(computeMetricBaseline('rhr', [])).toBeNull();
    expect(computeMetricBaseline('rhr', null)).toBeNull();
  });

  it('z = (значение − медиана) / разброс', () => {
    const base = computeMetricBaseline('rhr', [50, 53, 55, 57, 60, 62, 65])!;
    const z = metricZ('rhr', 65, base);
    expect(z).not.toBeNull();
    expect(z!).toBeCloseTo((65 - 57) / (1.4826 * 4), 6);
    expect(metricZ('rhr', null, base)).toBeNull();
    expect(metricZ('hrv', 0, computeMetricBaseline('hrv', repeat(60, 7)))).toBeNull();
  });
});

describe('recovery-baseline: dead zone и z → score', () => {
  it('dead zone: |z| ≤ 0.5 → 0 (включая −0), за пределами сдвиг на 0.5', () => {
    expect(deadZone(0)).toBe(0);
    expect(deadZone(0.49)).toBe(0);
    expect(deadZone(0.5)).toBe(0);
    expect(Object.is(deadZone(-0.5), 0)).toBe(true);
    expect(Object.is(deadZone(-0.4), 0)).toBe(true);
    expect(deadZone(0.7)).toBeCloseTo(0.2, 12);
    expect(deadZone(-2.3)).toBeCloseTo(-1.8, 12);
    expect(deadZone(2)).toBe(1.5);
    expect(deadZone(NaN)).toBe(0);
  });

  it('при z=0 score ровно 80 по формуле 100 / (1 + e^(−ln 4))', () => {
    expect(scoreFromZ(0)).toBe(80);
    expect(rawScoreFromZ(0)).toBeCloseTo(80, 10);
    expect(Math.round(100 / (1 + Math.exp(-Math.log(4))))).toBe(80);
    // dead zone: в пределах ±0.5 score тоже 80
    expect(scoreFromZ(0.3)).toBe(80);
    expect(scoreFromZ(-0.5)).toBe(80);
    expect(scoreFromZ(0.5)).toBe(80);
  });

  it('z → score монотонно растёт вне dead zone', () => {
    let prev = -Infinity;
    for (let z = -4; z <= 4.0001; z += 0.1) {
      const score = scoreFromZ(z);
      expect(score).toBeGreaterThanOrEqual(prev);
      prev = score;
    }
    expect(scoreFromZ(0.6)).toBeGreaterThan(scoreFromZ(0.5));
    expect(scoreFromZ(-0.6)).toBeLessThan(scoreFromZ(-0.5));
    expect(scoreFromZ(1)).toBeGreaterThan(scoreFromZ(0.6));
  });

  it('края ±3σ и насыщение на ±10σ', () => {
    // z_eff(+3) = 2.5; z_eff(-3) = -2.5
    expect(scoreFromZ(3)).toBe(99);
    expect(scoreFromZ(-3)).toBe(17);
    expect(scoreFromZ(2)).toBe(96);
    expect(scoreFromZ(-2)).toBe(40);
    expect(scoreFromZ(1)).toBe(88);
    expect(scoreFromZ(-1)).toBe(69);
    expect(scoreFromZ(10)).toBe(100);
    expect(scoreFromZ(-10)).toBe(0);
    expect(scoreFromZ(100)).toBe(100);
    expect(scoreFromZ(-100)).toBe(0);
  });

  it('направление метрик: RHR/дыхание/кожа выше — хуже, HRV/SpO2 выше — лучше', () => {
    expect(metricScoreFromZ('hrv', 2)).toBe(scoreFromZ(2));
    expect(metricScoreFromZ('spo2', 2)).toBe(scoreFromZ(2));
    expect(metricScoreFromZ('rhr', 2)).toBe(scoreFromZ(-2));
    expect(metricScoreFromZ('respiration', 2)).toBe(scoreFromZ(-2));
    expect(metricScoreFromZ('skinTemp', 2)).toBe(scoreFromZ(-2));
    expect(metricScoreFromZ('rhr', null)).toBeNull();
    expect(RECOVERY_METRIC_LABEL_RU.hrv).toBe('HRV');
  });

  it('evaluateRecoveryMetric: RHR выше обычного → низкий score, HRV выше → высокий', () => {
    const rhrHigh = evaluateRecoveryMetric('rhr', 60, repeat(54, 7));
    expect(rhrHigh.z).toBe(3);
    expect(rhrHigh.zEffective).toBe(-2.5);
    expect(rhrHigh.score).toBe(17);
    expect(rhrHigh.phase).toBe('stabilizing');

    const rhrLow = evaluateRecoveryMetric('rhr', 48, repeat(54, 7));
    expect(rhrLow.z).toBe(-3);
    expect(rhrLow.score).toBe(99);

    const hrvHigh = evaluateRecoveryMetric('hrv', 70, repeat(60, 7));
    expect(hrvHigh.z).toBeGreaterThan(3);
    expect(hrvHigh.score).toBe(99);

    const hrvLow = evaluateRecoveryMetric('hrv', 52, repeat(60, 7));
    expect(hrvLow.z).toBeLessThan(-2.5);
    expect(hrvLow.score).toBeLessThan(30);
  });
});

describe('recovery-baseline: фазы обучения (0–6 / 7–13 / 14–27 / 28+)', () => {
  it('границы фаз: 0/6 → мало данных, 7/13 → стабилизация, 14/27 → калибровка, 28+ → полная', () => {
    for (const n of [0, 1, 5, 6, -1]) expect(learningPhase(n)).toBe('insufficient');
    for (const n of [7, 10, 13]) expect(learningPhase(n)).toBe('stabilizing');
    for (const n of [14, 20, 27]) expect(learningPhase(n)).toBe('calibrating');
    for (const n of [28, 29, 60, 365]) expect(learningPhase(n)).toBe('calibrated');
    expect(learningPhase(Number.NaN)).toBe('insufficient');
  });

  it('evaluateRecoveryMetric выставляет фазу по числу ночей в истории', () => {
    expect(evaluateRecoveryMetric('rhr', 55, repeat(55, 6)).phase).toBe('insufficient');
    expect(evaluateRecoveryMetric('rhr', 55, repeat(55, 13)).phase).toBe('stabilizing');
    expect(evaluateRecoveryMetric('rhr', 55, repeat(55, 14)).phase).toBe('calibrating');
    expect(evaluateRecoveryMetric('rhr', 55, repeat(55, 27)).phase).toBe('calibrating');
    expect(evaluateRecoveryMetric('rhr', 55, repeat(55, 28)).phase).toBe('calibrated');
  });
});

describe('recovery-baseline: sleep balance (14 дней, затухание 0.906, кэп ±2 ч)', () => {
  const ref = '2027-01-15';
  const nightsFor = (hoursList: number[]): SleepNight[] =>
    hoursList.map((hours, age) => ({ date: isoDaysBefore(ref, age), hours }));

  it('пустой вход → hasData=false, score=null', () => {
    expect(computeSleepBalance([])).toMatchObject({ hasData: false, score: null, nights: 0 });
    expect(computeSleepBalance(null)).toMatchObject({ hasData: false, score: null });
    const invalid = computeSleepBalance(
      [
        { date: 'bad', hours: 8 },
        { date: ref, hours: 0 },
        { date: ref, hours: NaN },
      ],
      {
        referenceDate: ref,
      },
    );
    expect(invalid.hasData).toBe(false);
    expect(invalid.score).toBeNull();
  });

  it('ровно цель → 100; 7 ч при цели 8 → 50; 6 ч → 0', () => {
    const exact = computeSleepBalance(nightsFor(repeat(8, 14)), { referenceDate: ref, targetHours: 8 });
    expect(exact.hasData).toBe(true);
    expect(exact.nights).toBe(14);
    expect(exact.score).toBe(100);
    expect(exact.weightedDeviationH).toBe(0);

    const oneShort = computeSleepBalance(nightsFor(repeat(7, 14)), { referenceDate: ref, targetHours: 8 });
    expect(oneShort.weightedDeviationH).toBe(-1);
    expect(oneShort.score).toBe(50);

    const twoShort = computeSleepBalance(nightsFor(repeat(6, 14)), { referenceDate: ref, targetHours: 8 });
    expect(twoShort.weightedDeviationH).toBe(-2);
    expect(twoShort.score).toBe(0);
  });

  it('кэп ±2 ч: недосып 0.5 ч и 6 ч считаются одинаково — −2 ч; пересып 12 ч → +2 ч', () => {
    expect(SLEEP_BALANCE_CAP_HOURS).toBe(2);
    const extremeShort = computeSleepBalance([{ date: ref, hours: 0.5 }], { referenceDate: ref });
    const cappedShort = computeSleepBalance([{ date: ref, hours: 6 }], { referenceDate: ref });
    expect(extremeShort.weightedDeviationH).toBe(-2);
    expect(cappedShort.weightedDeviationH).toBe(-2);
    expect(extremeShort.score).toBe(0);
    expect(cappedShort.score).toBe(0);

    const oversleep = computeSleepBalance([{ date: ref, hours: 12 }], { referenceDate: ref });
    expect(oversleep.weightedDeviationH).toBe(2);
    expect(oversleep.score).toBe(0);

    const mildOver = computeSleepBalance([{ date: ref, hours: 9 }], { referenceDate: ref });
    expect(mildOver.weightedDeviationH).toBe(1);
    expect(mildOver.score).toBe(50);
  });

  it('затухание 0.906: свежая ночь весит больше старой', () => {
    expect(SLEEP_BALANCE_DECAY).toBe(0.906);
    // свежий недосып (сегодня 6 ч) + старый нормальный сон (13 дней назад 8 ч)
    const recentDeficit = computeSleepBalance(
      [
        { date: ref, hours: 6 },
        { date: isoDaysBefore(ref, 13), hours: 8 },
      ],
      { referenceDate: ref, targetHours: 8 },
    );
    const w13 = SLEEP_BALANCE_DECAY ** 13;
    const expectedDev = -2 / (1 + w13);
    expect(recentDeficit.weightedDeviationH).toBeCloseTo(expectedDev, 1);
    const expectedScore = Math.round(100 * (1 - Math.min(1, Math.abs(expectedDev) / 2)));
    expect(recentDeficit.score).toBe(expectedScore);
    expect(recentDeficit.score!).toBeLessThan(50);

    // старая ночь с недосыпом почти не влияет на баланс
    const oldDeficit = computeSleepBalance(
      [
        { date: ref, hours: 8 },
        { date: isoDaysBefore(ref, 13), hours: 6 },
      ],
      { referenceDate: ref, targetHours: 8 },
    );
    expect(oldDeficit.score!).toBeGreaterThan(50);
    expect(recentDeficit.score!).toBeLessThan(oldDeficit.score!);
  });

  it('окно 14 дней: старше 13 дней и будущие даты игнорируются', () => {
    const res = computeSleepBalance(
      [
        { date: isoDaysBefore(ref, 14), hours: 6 },
        { date: isoDaysBefore(ref, 13), hours: 8 },
        { date: isoDaysBefore(ref, -1), hours: 6 },
      ],
      { referenceDate: ref, targetHours: 8 },
    );
    expect(res.nights).toBe(1);
    expect(res.score).toBe(100);
  });

  it('цель по сну настраивается; без referenceDate опорная — последняя дата', () => {
    const customTarget = computeSleepBalance([{ date: ref, hours: 6 }], { referenceDate: ref, targetHours: 7 });
    expect(customTarget.targetHours).toBe(7);
    expect(customTarget.weightedDeviationH).toBe(-1);
    expect(customTarget.score).toBe(50);

    const noRef = computeSleepBalance([
      { date: isoDaysBefore(ref, 1), hours: 6 },
      { date: ref, hours: 8 },
    ]);
    expect(noRef.hasData).toBe(true);
    expect(noRef.nights).toBe(2);
    expect(noRef.weightedDeviationH).toBeLessThan(0);
    expect(noRef.score!).toBeGreaterThan(50);
    expect(noRef.score!).toBeLessThan(100);
  });
});

describe('recovery-baseline: SRI (минутные стадии, 8 дней, порог 120 ч пар)', () => {
  const fullDays = (count: number, minutes: SleepStage[] = NIGHT_A, startDay = 1): SriNight[] =>
    Array.from({ length: count }, (_, i) => ({
      date: `2027-01-${String(startDay + i).padStart(2, '0')}`,
      minutes,
    }));

  it('без минутных стадий SRI = null (честно)', () => {
    expect(computeSri([])).toBeNull();
    expect(computeSri(null)).toBeNull();
    expect(computeSri(undefined)).toBeNull();
    expect(computeSri([{ date: '2027-01-01', minutes: [] }])).toBeNull();
    expect(computeSri([{ date: '2027-01-01', minutes: Array(1440).fill(null) }])).toBeNull();
  });

  it('порог 120 ч валидных пар: 3 полных дня (72 ч) → null, 4 дня (144 ч) → 100', () => {
    expect(computeSri(fullDays(2))).toBeNull();
    expect(computeSri(fullDays(3))).toBeNull();

    const four = computeSri(fullDays(4));
    expect(four).not.toBeNull();
    expect(four!.validPairs).toBe(6 * 1440);
    expect(four!.validHours).toBe(144);
    expect(four!.nights).toBe(4);
    expect(four!.sri).toBe(100);
    expect(four!.band).toBe('highly_regular');
  });

  it('частичные минуты: 4 дня по 720 валидных минут → 72 ч < 120 ч → null', () => {
    const partial: SleepStage | null[] = Array.from({ length: 1440 }, (_, i) => (i < 720 ? 'wake' : null));
    const nights = fullDays(4).map((n) => ({ ...n, minutes: partial }));
    expect(computeSri(nights)).toBeNull();
  });

  it('8 одинаковых дней → 100; окно ограничено последними 8 днями; полные пары 672 ч', () => {
    const eight = computeSri(fullDays(8));
    expect(eight).not.toBeNull();
    expect(eight!.nights).toBe(8);
    expect(eight!.sri).toBe(100);
    expect(eight!.validPairs).toBe(28 * 1440);
    expect(eight!.validHours).toBe(672);

    const ten = computeSri(fullDays(10));
    expect(ten!.nights).toBe(8);
    expect(ten!.sri).toBe(100);
  });

  it('сдвиг расписания снижает SRI в диапазон 0–100 и даёт полосу Windred 2024', () => {
    const nights: SriNight[] = [...fullDays(4, NIGHT_A, 1), ...fullDays(4, NIGHT_B, 5)];
    const res = computeSri(nights);
    expect(res).not.toBeNull();
    // 12 пар «внутри одного режима» (100%) + 16 пар «A↔B» (1200/1440):
    // (12·1440 + 16·1200) / (28·1440) = 0.9048 → SRI = 81
    expect(res!.sri).toBe(81);
    expect(res!.sri).toBeGreaterThanOrEqual(0);
    expect(res!.sri).toBeLessThanOrEqual(100);
    expect(res!.band).toBe('regular');
  });

  it('полосы UK Biobank / Windred 2024: <72, 72–78, 79–86, 87+', () => {
    expect(sriBand(-40)).toBe('irregular');
    expect(sriBand(71)).toBe('irregular');
    expect(sriBand(72)).toBe('moderately_irregular');
    expect(sriBand(78)).toBe('moderately_irregular');
    expect(sriBand(79)).toBe('regular');
    expect(sriBand(86)).toBe('regular');
    expect(sriBand(87)).toBe('highly_regular');
    expect(sriBand(100)).toBe('highly_regular');
    expect(SRI_BAND_LABEL_RU.irregular).toBe('нерегулярный');
    expect(SRI_BAND_LABEL_RU.highly_regular).toBe('высоко регулярный');
  });
});

describe('recovery-baseline: Energy 0–100 (wellness-эвристика)', () => {
  it('без данных → null и честная пометка «wellness-эвристика, не диагноз»', () => {
    const empty = computeEnergy(null);
    expect(empty.energy).toBeNull();
    expect(empty.status).toBe('no_data');
    expect(empty.note).toBe(WELLNESS_DISCLAIMER_RU);
    expect(WELLNESS_DISCLAIMER_RU).toBe('wellness-эвристика, не диагноз');
    expect(empty.parts).toEqual({ sleep: null, hrv: null, rhr: null, load: null });
    expect(computeEnergy({}).energy).toBeNull();
  });

  it('полные входы: 8 ч сна, z=0 HRV/RHR, нагрузка 0 → 90 и диапазон 0–100', () => {
    const res = computeEnergy({ sleepHours: 8, hrvZ: 0, rhrZ: 0, load: 0 });
    expect(res.status).toBe('ok');
    expect(res.energy).toBe(90);
    expect(res.parts).toEqual({ sleep: 100, hrv: 80, rhr: 80, load: 100 });
    expect(res.note).toBe(WELLNESS_DISCLAIMER_RU);
  });

  it('качество сна 1..5 сдвигает часть сна; энергия остаётся в 0–100', () => {
    const lowQuality = computeEnergy({ sleepHours: 8, sleepQuality: 1, hrvZ: 0, rhrZ: 0, load: 0 });
    expect(lowQuality.parts.sleep).toBe(90);
    expect(lowQuality.energy).toBe(87);

    const highQuality = computeEnergy({ sleepHours: 8, sleepQuality: 5, hrvZ: 0, rhrZ: 0, load: 0 });
    expect(highQuality.parts.sleep).toBe(100);
    expect(highQuality.energy).toBe(90);
  });

  it('только сон / только HRV / только нагрузка считаются по доступным частям', () => {
    expect(computeEnergy({ sleepHours: 6 }).energy).toBe(60);
    expect(computeEnergy({ sleepHours: 5 }).energy).toBe(40);
    expect(computeEnergy({ sleepHours: 20 }).energy).toBe(0);
    expect(computeEnergy({ hrvZ: 2 }).energy).toBe(96);
    expect(computeEnergy({ rhrZ: 2 }).energy).toBe(40);
    expect(computeEnergy({ load: 100 }).energy).toBe(0);
    expect(computeEnergy({ load: 150 }).energy).toBeNull();
    expect(computeEnergy({ sleepHours: 0 }).energy).toBeNull();
  });

  it('экстремумы не выходят за 0–100; детерминизм', () => {
    const low = computeEnergy({ sleepHours: 21, sleepQuality: 1, hrvZ: -50, rhrZ: 50, load: 100 });
    expect(low.energy!).toBeGreaterThanOrEqual(0);
    expect(low.energy!).toBeLessThanOrEqual(100);
    const high = computeEnergy({ sleepHours: 8, sleepQuality: 5, hrvZ: 50, rhrZ: -50, load: 0 });
    expect(high.energy!).toBeGreaterThanOrEqual(0);
    expect(high.energy!).toBeLessThanOrEqual(100);
    expect(high.energy!).toBeGreaterThan(low.energy!);

    const input = { sleepHours: 7.5, sleepQuality: 4, hrvZ: 0.4, rhrZ: -0.2, load: 30 };
    expect(computeEnergy(input)).toEqual(computeEnergy(input));
  });

  it('sleepDurationScore: цель 100, −20 за час отклонения', () => {
    expect(sleepDurationScore(8, 8)).toBe(100);
    expect(sleepDurationScore(7, 8)).toBe(80);
    expect(sleepDurationScore(6, 8)).toBe(60);
    expect(sleepDurationScore(10, 8)).toBe(60);
    expect(sleepDurationScore(7, 7)).toBe(100);
    expect(sleepDurationScore(null, 8)).toBeNull();
    expect(sleepDurationScore(0, 8)).toBeNull();
    expect(sleepDurationScore(25, 8)).toBeNull();
  });
});

describe('readiness v2: веса, red-flag cap ≤30, Alert ≤54', () => {
  it('веса сигналов — ровно как в спецификации', () => {
    expect(READINESS_V2_WEIGHTS).toEqual({
      hrv: 30,
      rhr: 22,
      sleep: 16,
      sleepBalance: 12,
      temp: 6,
      respiration: 4,
      load: 4,
      spo2: 3,
    });
    expect(READINESS_V2_RED_FLAG_CAP).toBe(30);
    expect(READINESS_V2_ALERT_THRESHOLD).toBe(54);
  });

  it('без сигналов → score null, status insufficient', () => {
    for (const input of [null, undefined, {}, { hrv: null, rhr: NaN }]) {
      const res = computeReadinessV2(input);
      expect(res.score).toBeNull();
      expect(res.status).toBe('insufficient');
      expect(res.alert).toBe(false);
      expect(res.usedSignals).toEqual([]);
      expect(res.coverage).toBe(0);
    }
  });

  it('все сигналы 100 → 100; все 50 → 50; доступные веса нормируются', () => {
    const all: Record<string, number> = {
      hrv: 100,
      rhr: 100,
      sleep: 100,
      sleepBalance: 100,
      temp: 100,
      respiration: 100,
      load: 100,
      spo2: 100,
    };
    const full = computeReadinessV2(all);
    expect(full.score).toBe(100);
    expect(full.usedSignals).toHaveLength(8);
    expect(full.coverage).toBe(1);
    expect(full.status).toBe('ok');
    expect(full.alert).toBe(false);

    const half = computeReadinessV2(Object.fromEntries(Object.keys(all).map((k) => [k, 50])));
    expect(half.score).toBe(50);

    // только hrv (30) и rhr (22): (30·100 + 22·50) / 52 = 78.85 → 79
    const pair = computeReadinessV2({ hrv: 100, rhr: 50 });
    expect(pair.score).toBe(79);
    expect(pair.usedSignals).toEqual(['hrv', 'rhr']);
    expect(pair.coverage).toBeCloseTo(52 / 97, 3);

    // только sleep (16) и sleepBalance (12): (16·80 + 12·60) / 28 = 71.43 → 71
    const two = computeReadinessV2({ sleep: 80, sleepBalance: 60 });
    expect(two.score).toBe(71);
    expect(two.usedSignals).toEqual(['sleep', 'sleepBalance']);
  });

  it('Alert при итоге ≤ 54 и не-Alert при 55', () => {
    const atThreshold = computeReadinessV2({ hrv: 54 });
    expect(atThreshold.score).toBe(54);
    expect(atThreshold.alert).toBe(true);
    expect(atThreshold.status).toBe('alert');

    const above = computeReadinessV2({ hrv: 55 });
    expect(above.score).toBe(55);
    expect(above.alert).toBe(false);
    expect(above.status).toBe('ok');
  });

  it('red-flag: сигнал ниже 40 ограничивает итог ровно 30 (min(score, 30))', () => {
    const withRedFlag = computeReadinessV2({
      hrv: 20,
      rhr: 90,
      sleep: 90,
      sleepBalance: 90,
      temp: 90,
      respiration: 90,
      load: 90,
      spo2: 90,
    });
    // без cap взвешенный итог = (30·20 + остальные) / 97 = 68
    expect(withRedFlag.redFlag).toBe(true);
    expect(withRedFlag.redFlagSignals).toEqual(['hrv']);
    expect(withRedFlag.capped).toBe(true);
    expect(withRedFlag.score).toBe(30);
    expect(withRedFlag.score!).toBeLessThanOrEqual(30);
    expect(withRedFlag.alert).toBe(true);

    // 40 — уже не red-flag: тот же набор, но hrv=40 даёт 75
    const noRedFlag = computeReadinessV2({
      hrv: 40,
      rhr: 90,
      sleep: 90,
      sleepBalance: 90,
      temp: 90,
      respiration: 90,
      load: 90,
      spo2: 90,
    });
    expect(noRedFlag.redFlag).toBe(false);
    expect(noRedFlag.capped).toBe(false);
    expect(noRedFlag.score).toBe(75);
    expect(noRedFlag.alert).toBe(false);
  });

  it('red-flag срабатывает и чуть ниже 40, и при низком исходном итоге', () => {
    const justBelow = computeReadinessV2({ hrv: 39.9 });
    expect(justBelow.redFlag).toBe(true);
    expect(justBelow.capped).toBe(true);
    expect(justBelow.score).toBe(30);

    const low = computeReadinessV2({ hrv: 10 });
    expect(low.redFlag).toBe(true);
    expect(low.score).toBe(10);
    expect(low.alert).toBe(true);
  });

  it('значения клампятся в 0..100, мусор игнорируется', () => {
    expect(computeReadinessV2({ hrv: 150 }).score).toBe(100);
    const negative = computeReadinessV2({ hrv: -20 });
    expect(negative.score).toBe(0);
    expect(negative.redFlag).toBe(true);
    expect(computeReadinessV2({ hrv: NaN, rhr: 60 }).score).toBe(60);
  });

  it('calcReadiness не сломана дополнением v2', () => {
    const input: ReadinessInput = {
      sleepHours: 8,
      sleepQuality: 8,
      nightAwakenings: 1,
      hrvRatio: 1,
      doms: 0,
      stress: 0,
      calRatio: 1,
      proteinRatio: 1,
      waterRatio: 1,
      fiberRatio: 1,
      omega3Flag: true,
      trainingLoadRatio: 0,
      subjFatigue: 0,
      hrIncrease: 0,
      chronotype: 'mixed',
    };
    expect(calcReadiness(input)).toEqual({
      recovery: 66,
      nutrition: 100,
      support: 0,
      fatigue: 0,
      sleep: 90,
      isConservative: false,
      conservativeReason: '',
    });
    expect(computeReadinessV2({ hrv: 80, rhr: 80 }).score).toBe(80);
    expect(calcReadiness(input).recovery).toBe(66);
  });
});

describe('recovery-baseline: вспомогательные утилиты', () => {
  it('daysBetweenIsoDates считает календарные дни и отсекает невалидные даты', () => {
    expect(daysBetweenIsoDates('2027-01-01', '2027-01-15')).toBe(14);
    expect(daysBetweenIsoDates('2027-01-15', '2027-01-01')).toBe(-14);
    expect(daysBetweenIsoDates('2027-02-30', '2027-03-01')).toBeNull();
    expect(daysBetweenIsoDates('bad', '2027-01-01')).toBeNull();
    expect(FULL_DAY.length).toBe(2);
  });
});
