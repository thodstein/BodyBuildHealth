/**
 * vbt-unified.test.ts — V-02: единый скоростной слой.
 *  • MPV на повтор и сет (средняя скорость до первого a < −9.81 м/с² после пика; fallback → MCV);
 *  • единый реестр MVT: `minVelocityThresholdFor` делегирует в `mvtForLift` (pro/vbt.engine.ts);
 *  • одиночная оценка e1RM — по каноническому LOAD_VELOCITY_PROFILE (не якорь 0.7 м/с → 60 %), с r²/методом.
 */
import { describe, expect, it } from 'vitest';
import {
  analyzeVbt,
  estimateOneRmFromVelocity,
  fitLoadVelocityRegression,
  minVelocityThresholdFor,
  vbtLiftForSlug,
  VBT_MPV_BRAKE_ACCEL_MPS2,
  type VbtSample,
} from '../vbt';
import { estimate1RMFromVelocity, LOAD_VELOCITY_PROFILE, mvtForLift, pctForVelocity } from '../../pro/vbt.engine';

const FPS = 100;
const DT = 1000 / FPS;

/**
 * Детерминированный трек: эксцентрика (0.30→0 м) → пауза 250 мс → концентрика по аналитическому
 * профилю (`concY(t)` в метрах) → удержание наверху. 100 Гц.
 */
function buildTrack(concY: (tSec: number) => number, concSec: number): VbtSample[] {
  const out: VbtSample[] = [];
  let tMs = 0;
  const push = (yM: number) => {
    out.push({ tMs: Math.round(tMs * 1000) / 1000, xCm: 0, yCm: Math.round(yM * 100 * 1000) / 1000 });
    tMs += DT;
  };
  const eccMs = 300;
  for (let k = 0; k <= eccMs / DT; k++) push(0.3 * (1 - k / (eccMs / DT)));
  for (let k = 0; k < 250 / DT; k++) push(0);
  const nConc = Math.round(concSec * FPS);
  for (let k = 0; k <= nConc; k++) push(concY(k / FPS));
  for (let k = 0; k <= 300 / DT; k++) push(concY(concSec));
  return out;
}

describe('V-02 · MPV (средняя пропульсивная скорость)', () => {
  it('торможение после пика (a < −9.81 м/с²) обрезает MPV: MPV > MCV, fallback не ставится', () => {
    expect(VBT_MPV_BRAKE_ACCEL_MPS2).toBe(-9.81);
    // Фаза 1: a = +6 м/с², 0.30 с (v: 0→1.8 м/с, y: 0→0.27 м).
    // Фаза 2: a = −20 м/с², 0.09 с (v: 1.8→0, y: 0.27→0.351 м) — торможение круче свободного падения.
    const a1 = 6;
    const t1 = 0.3;
    const a2 = -20;
    const t2 = 0.09;
    const yAt = (t: number): number => {
      if (t <= t1) return 0.5 * a1 * t * t;
      const tau = Math.min(t2, t - t1);
      return 0.5 * a1 * t1 * t1 + a1 * t1 * tau + 0.5 * a2 * tau * tau;
    };
    const samples = buildTrack(yAt, t1 + t2);
    const vbt = analyzeVbt(samples, { loadKg: 60, exerciseSlug: 'barbell_back_squat_high_bar' });
    expect(vbt.reps.length).toBe(1);
    const rep = vbt.reps[0];
    expect(rep.mpvFallback).toBeUndefined();
    expect(rep.mpvMps).toBeGreaterThan(0);
    // MPV (до торможения) выше средней за всю концентрику MCV.
    expect(rep.mpvMps).toBeGreaterThan(rep.mcvMps);
    // Средняя за сет = MPV единственного валидного повтора; mpvFirstMps — тот же повтор.
    expect(vbt.mpvMps).toBe(rep.mpvMps);
    expect(vbt.mpvFirstMps).toBe(rep.mpvMps);
    expect(vbt.mpvMps).toBeLessThanOrEqual(rep.pcvMps);
  });

  it('торможение не найдено (плавная концентрика) → MPV = MCV и флаг mpvFallback', () => {
    // Косинус: max|a| = A·π²/(2T²) = 0.5·9.87/(2·1.44) ≈ 1.71 м/с² ≪ 9.81 → торможения нет.
    const A = 0.5;
    const T = 1.2;
    const samples = buildTrack((t) => (t >= T ? A : A * (0.5 - 0.5 * Math.cos((Math.PI * Math.min(T, t)) / T))), T);
    const vbt = analyzeVbt(samples, { loadKg: 80, exerciseSlug: 'barbell_back_squat_high_bar' });
    expect(vbt.reps.length).toBe(1);
    expect(vbt.reps[0].mpvFallback).toBe(true);
    expect(vbt.reps[0].mpvMps).toBe(vbt.reps[0].mcvMps);
    expect(vbt.mpvMps).toBe(vbt.mpvFirstMps);
    expect(vbt.reps[0].mpvMps).toBeGreaterThan(0);
  });

  it('сет: mpvMps — среднее по валидным повторам, mpvFirstMps — первый валидный', () => {
    const A = 0.45;
    const T = 1.0;
    const cosine = (t: number) => A * (0.5 - 0.5 * Math.cos((Math.PI * Math.min(T, t)) / T));
    const oneRep = buildTrack(cosine, T);
    // Два повтора: второй с меньшей амплитудой (0.9·A) — MPV ниже.
    const A2 = 0.405;
    const cosine2 = (t: number) => A2 * (0.5 - 0.5 * Math.cos((Math.PI * Math.min(T, t)) / T));
    const twoReps: VbtSample[] = [];
    // Эксцентрика для повтора 2: от верхней точки (A) вниз к 0, затем пауза и концентрика.
    const addEcc = (fromM: number, toM: number, ms: number) => {
      const start = twoReps.length ? twoReps[twoReps.length - 1].tMs + DT : 0;
      const n = Math.round(ms / DT);
      for (let k = 0; k <= n; k++) {
        twoReps.push({
          tMs: Math.round((start + k * DT) * 1000) / 1000,
          xCm: 0,
          yCm: Math.round((fromM + (toM - fromM) * (k / n)) * 100 * 1000) / 1000,
        });
      }
      return start + (n + 1) * DT;
    };
    let t = addEcc(A, 0, 300);
    for (let k = 0; k < 25; k++) {
      twoReps.push({ tMs: Math.round(t * 1000) / 1000, xCm: 0, yCm: 0 });
      t += DT;
    }
    for (let k = 0; k <= Math.round(T * FPS); k++) {
      twoReps.push({
        tMs: Math.round((t + k * DT) * 1000) / 1000,
        xCm: 0,
        yCm: Math.round(cosine(k / FPS) * 100 * 1000) / 1000,
      });
    }
    t += (Math.round(T * FPS) + 1) * DT;
    // Эксцентрика вниз с верхней точки первого повтора.
    for (let k = 0; k <= 30; k++) {
      twoReps.push({
        tMs: Math.round((t + k * DT) * 1000) / 1000,
        xCm: 0,
        yCm: Math.round(A * (1 - k / 30) * 100 * 1000) / 1000,
      });
    }
    t += 31 * DT;
    for (let k = 0; k < 25; k++) {
      twoReps.push({ tMs: Math.round(t * 1000) / 1000, xCm: 0, yCm: 0 });
      t += DT;
    }
    for (let k = 0; k <= Math.round(T * FPS); k++) {
      twoReps.push({
        tMs: Math.round((t + k * DT) * 1000) / 1000,
        xCm: 0,
        yCm: Math.round(cosine2(k / FPS) * 100 * 1000) / 1000,
      });
    }
    // Хвост: удержание наверху.
    const lastT = twoReps[twoReps.length - 1].tMs;
    for (let k = 1; k <= 20; k++) {
      twoReps.push({ tMs: Math.round((lastT + k * DT) * 1000) / 1000, xCm: 0, yCm: A2 * 100 });
    }
    const vbt = analyzeVbt(twoReps, { loadKg: 80, exerciseSlug: 'barbell_back_squat_high_bar' });
    expect(vbt.reps.length).toBe(2);
    const [r0, r1] = vbt.reps;
    expect(vbt.mpvFirstMps).toBe(r0.mpvMps);
    expect(vbt.mpvMps).toBe(Math.round(((r0.mpvMps + r1.mpvMps) / 2) * 100) / 100);
    expect(vbt.mpvMps).toBeLessThan(r0.mcvMps * 1.2);
    // Одиночный трек как контроль: MPV > 0 и равен MCV (торможения нет).
    const single = analyzeVbt(oneRep, { loadKg: 80, exerciseSlug: 'barbell_back_squat_high_bar' });
    expect(single.reps[0].mpvMps).toBe(single.reps[0].mcvMps);
  });
});

describe('V-02 · единый реестр MVT (делегирование в pro/vbt.engine)', () => {
  it('slug → канонический лифт и mvtForLift (bench 0.15 / squat 0.25 / deadlift 0.16 / ohp 0.15 / row 0.20 / default 0.25)', () => {
    expect(vbtLiftForSlug('barbell_bench_press_flat')).toBe('bench');
    expect(vbtLiftForSlug('competition_bench_press_paused')).toBe('bench');
    expect(vbtLiftForSlug('barbell_back_squat_high_bar')).toBe('squat');
    expect(vbtLiftForSlug('conventional_deadlift')).toBe('deadlift');
    expect(vbtLiftForSlug('romanian_deadlift')).toBe('deadlift');
    expect(vbtLiftForSlug('overhead_press_standing')).toBe('ohp');
    expect(vbtLiftForSlug('barbell_row_bent_over')).toBe('row');
    expect(vbtLiftForSlug('t_bar_row')).toBe('row');
    expect(vbtLiftForSlug('barbell_curl_standing')).toBe('squat');
    expect(vbtLiftForSlug(undefined)).toBe('squat');

    expect(minVelocityThresholdFor('barbell_bench_press_flat')).toBe(0.15);
    expect(minVelocityThresholdFor('barbell_back_squat_high_bar')).toBe(0.25);
    // Осознанное изменение V-02: было 0.2 → канон pro/vbt.engine MVT.deadlift 0.16.
    expect(minVelocityThresholdFor('conventional_deadlift')).toBe(0.16);
    expect(minVelocityThresholdFor('overhead_press_standing')).toBe(0.15);
    // Осознанное изменение V-02: было 0.25 → канон row 0.20.
    expect(minVelocityThresholdFor('barbell_row_bent_over')).toBe(0.2);
    expect(minVelocityThresholdFor('unknown_exercise')).toBe(0.25);
    expect(minVelocityThresholdFor(undefined)).toBe(0.25);

    // Делегирование: значения совпадают с mvtForLift для каждого лифта.
    for (const lift of ['squat', 'bench', 'deadlift', 'ohp', 'row'] as const) {
      expect(minVelocityThresholdFor(lift)).toBe(mvtForLift(lift));
      expect(LOAD_VELOCITY_PROFILE[lift].length).toBeGreaterThan(0);
    }
  });

  it('одиночная e1RM — по каноническому LOAD_VELOCITY_PROFILE (не якорь 0.7 м/с → 60 %); r² = null', () => {
    const bench = estimateOneRmFromVelocity(100, 0.5, 0.15, { lift: 'bench' });
    const canon = estimate1RMFromVelocity('bench', 0.5, 100);
    expect(bench.method).toBe('VELOCITY_SINGLE');
    expect(bench.r2).toBeNull();
    expect(bench.oneRmKg).toBe(canon.e1RM);
    expect(bench.oneRmKg).toBeGreaterThan(100);
    // pctForVelocity('bench', 0.5) = 0.7769 (между [0.80,0.47] и [0.70,0.60]) → 100 / 0.7769 = 128.7 кг.
    expect(bench.oneRmKg).toBe(128.7);
    expect(bench.pct1Rm).toBeCloseTo(pctForVelocity('bench', 0.5) * 100, 1);

    // Slug-вариант и вывод лифта из MVT дают тот же результат.
    const bySlug = estimateOneRmFromVelocity(100, 0.5, 0.15, { slug: 'barbell_bench_press_flat' });
    expect(bySlug).toEqual(bench);
    const byMvt = estimateOneRmFromVelocity(100, 0.5, 0.15);
    expect(byMvt).toEqual(bench);
    // Промежуточный MVT 0.17 (bench в ПЛ-дисциплинах) без lift/slug → bench-профиль, а не squat.
    expect(estimateOneRmFromVelocity(100, 0.5, 0.17)).toEqual(bench);
    // MVT 0.20 → row-профиль (канон row 0.20).
    const byRowMvt = estimateOneRmFromVelocity(100, 0.5, 0.2);
    expect(byRowMvt.method).toBe('VELOCITY_SINGLE');
    expect(byRowMvt.oneRmKg).toBe(Math.round((100 / pctForVelocity('row', 0.5)) * 10) / 10);

    // Squat-профиль: 0.5 м/с → pct 0.8786 → 113.8 кг (а не прежние ~128.6 по линейному якорю).
    const squat = estimateOneRmFromVelocity(100, 0.5, 0.25, { slug: 'barbell_back_squat_high_bar' });
    expect(squat.method).toBe('VELOCITY_SINGLE');
    expect(squat.oneRmKg).toBe(Math.round((100 / pctForVelocity('squat', 0.5)) * 10) / 10);
    expect(squat.oneRmKg).toBeLessThan(130);
  });

  it('LVP-регрессия возвращает r² (метод LVP), NONE — без данных', () => {
    const pts = [
      { loadKg: 100, velocityMps: 0.72 },
      { loadKg: 140, velocityMps: 0.5 },
      { loadKg: 170, velocityMps: 0.32 },
    ];
    const reg = fitLoadVelocityRegression(pts);
    const est = estimateOneRmFromVelocity(170, 0.32, 0.25, { points: pts });
    expect(est.method).toBe('LVP');
    expect(est.r2).not.toBeNull();
    expect(est.r2!).toBeCloseTo(reg.r2, 3);
    expect(est.r2!).toBeGreaterThan(0.9);
    expect(est.oneRmKg).toBeGreaterThan(170);

    expect(estimateOneRmFromVelocity(0, 0.5, 0.25)).toEqual({ oneRmKg: 0, pct1Rm: 0, method: 'NONE', r2: null });
    expect(estimateOneRmFromVelocity(100, 0, 0.25)).toEqual({ oneRmKg: 0, pct1Rm: 0, method: 'NONE', r2: null });
  });
});
