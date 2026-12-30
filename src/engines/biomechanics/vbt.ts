/**
 * vbt.ts — Velocity-Based Training: сегментация повторений по нулевым переходам
 * вертикальной скорости v_y(t)=0 (PTS/VFR, без константного 1/30с), MCV/PCV,
 * темп по фазам, Sticking Point, мощность Вт/Вт·кг, Velocity Loss, RIR и «1ПМ дня» (LVP).
 */
import { GRAVITY } from './anthropometry';
import { nonUniformSavitzkyGolayDerivatives, oneEuroFilterSeries, type OneEuroConfig } from './filters';

export interface VbtSample {
  /** Аппаратный PTS кадра, мс. */
  tMs: number;
  xCm: number;
  yCm: number;
}

export interface VbtProcessedFrame {
  tMs: number;
  dtMs: number;
  xCm: number;
  yCm: number;
  vxMps: number;
  vyMps: number;
  axMps2: number;
  ayMps2: number;
  powerW: number;
  phase: 'ECCENTRIC' | 'PAUSE' | 'CONCENTRIC' | 'IDLE';
}

export interface VbtRep {
  repIndex: number;
  startMs: number;
  bottomMs: number;
  endMs: number;
  eccentricMs: number;
  pauseBottomMs: number;
  concentricMs: number;
  mcvMps: number;
  pcvMps: number;
  peakPowerW: number;
  meanPowerW: number;
  relativePeakPowerWkg: number;
  stickingPointPct: number;
  stickingPointHeightCm: number;
  barDriftCm: number;
  rmsDriftCm: number;
  romCm: number;
  tempoLabel: string;
  velocityLossPctFromFirst: number;
  rirEstimate: number;
  concentricSamples: Array<{ tMs: number; yCm: number; vyMps: number }>;
}

export interface VbtSummary {
  reps: VbtRep[];
  frames: VbtProcessedFrame[];
  meanConcentricVelocityMps: number;
  peakConcentricVelocityMps: number;
  velocityLossPct: number;
  bestRepIndex: number;
  estimated1RMKg: number;
  estimatedOneRmPct: number;
  rirEstimate: number;
  barDriftMaxCm: number;
  barDriftRmsCm: number;
  totalWorkJ: number;
  meanPowerW: number;
  peakPowerW: number;
  tempoLabel: string;
  stickingPointPct: number;
  stickingPointHeightCm: number;
  frameCount: number;
  durationMs: number;
  /** Метод оценки 1ПМ: LVP-регрессия по разминочным подходам или одиночная оценка по скорости. */
  estimateMethod?: 'LVP' | 'VELOCITY_SINGLE' | 'NONE';
}

export interface VbtOptions {
  loadKg: number;
  bodyWeightKg?: number;
  /** Минимальное пороговое движение, м/с. */
  zeroVelocityThreshold?: number;
  exerciseSlug?: string;
  /** Точки load–velocity разминочных подходов для индивидуального LVP-1ПМ. */
  lvpPoints?: LvpPoint[];
  /** Опциональная предварительная фильтрация One Euro (по умолчанию используется безынерционный VFR Савицкий–Голей). */
  oneEuroConfig?: OneEuroConfig | false;
  /** Полуширина окна неравномерного VFR Савицкого–Голея (кадров в каждую сторону). */
  sgHalfWindow?: number;
}

/** Минимальная пороговая скорость (MVT) по типу упражнения, м/с. */
export function minVelocityThresholdFor(slug?: string): number {
  const s = (slug || '').toLowerCase();
  if (s.includes('bench') || s.includes('press') || s.includes('dip')) return 0.15;
  if (s.includes('deadlift') || s.includes('clean') || s.includes('snatch')) return 0.2;
  return 0.25;
}

function medianDtMs(timesMs: number[]): number {
  const diffs: number[] = [];
  for (let i = 1; i < timesMs.length; i++) {
    const d = timesMs[i] - timesMs[i - 1];
    if (d > 0) diffs.push(d);
  }
  if (!diffs.length) return 33.3;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

/**
 * Основной VBT-анализ: One Euro по координатам → Savitzky–Golay производные по PTS →
 * сегментация повторений по переходам vy через 0 → метрики каждого повтора.
 */
export function analyzeVbt(samples: VbtSample[], opts: VbtOptions): VbtSummary {
  const load = Math.max(0, opts.loadKg || 0);
  if (!samples.length) {
    return emptyVbtSummary();
  }
  const sorted = [...samples].sort((a, b) => a.tMs - b.tMs);
  const tSec = sorted.map((s) => s.tMs / 1000);
  const xs = sorted.map((s) => s.xCm);
  const ys = sorted.map((s) => s.yCm);
  const medDt = medianDtMs(sorted.map((s) => s.tMs));
  const fps = 1000 / Math.max(1, medDt);
  // Безынерционный неравномерный VFR Савицкий–Голей по реальным PTS (DoD-9 ≤ 1.5% на 30/60/120 FPS).
  // При явном запросе (например, экстремально шумный веб-поток) допустим предварительный One Euro.
  const srcX = opts.oneEuroConfig ? oneEuroFilterSeries(xs, tSec, opts.oneEuroConfig) : xs;
  const srcY = opts.oneEuroConfig ? oneEuroFilterSeries(ys, tSec, opts.oneEuroConfig) : ys;
  const adaptiveHalfW = fps >= 95 ? 5 : fps >= 48 ? 4 : 3;
  const halfW = Math.max(
    1,
    Math.min(Math.max(1, Math.floor((sorted.length - 1) / 2)), opts.sgHalfWindow ?? adaptiveHalfW),
  );
  // Для траектории по кадрам: производные в см/с → м/с.
  const dy = nonUniformSavitzkyGolayDerivatives(tSec, srcY, halfW, 2);
  const dx = nonUniformSavitzkyGolayDerivatives(tSec, srcX, halfW, 2);

  const frames: VbtProcessedFrame[] = dy.map((p, i) => {
    const vy = p.velocity / 100;
    const vx = (dx[i]?.velocity ?? 0) / 100;
    const ay = p.acceleration / 100;
    const power =
      load > 0 && vy > 0 ? load * (GRAVITY + ay) * vy : load > 0 ? Math.max(0, load * (GRAVITY + ay) * vy) : 0;
    const dtMs = i > 0 ? sorted[i].tMs - sorted[i - 1].tMs : medDt;
    return {
      tMs: sorted[i].tMs,
      dtMs,
      xCm: dx[i]?.value ?? srcX[i],
      yCm: p.value,
      vxMps: vx,
      vyMps: vy,
      axMps2: dx[i]?.acceleration ? dx[i].acceleration / 100 : 0,
      ayMps2: ay,
      powerW: power,
      phase: 'IDLE',
    };
  });

  const vth = opts.zeroVelocityThreshold ?? 0.03;
  // Классификация фаз по знаку vy с гистерезисом (порог 0.03 м/с).
  for (const f of frames) {
    if (f.vyMps > vth) f.phase = 'CONCENTRIC';
    else if (f.vyMps < -vth) f.phase = 'ECCENTRIC';
    else f.phase = 'PAUSE';
  }

  // Сегментация повторений: последовательность ECC → (PAUSE) → CONC.
  interface RawRep {
    startIdx: number;
    bottomIdx: number;
    endIdx: number;
    hasEcc: boolean;
  }
  const rawReps: RawRep[] = [];
  let i = 0;
  const n = frames.length;
  while (i < n) {
    // Ищем начало эксцентрики или сразу концентрики.
    if (frames[i].phase === 'ECCENTRIC') {
      const eccStart = i;
      while (i < n && frames[i].phase === 'ECCENTRIC') i++;
      const pauseStart = i;
      while (i < n && frames[i].phase === 'PAUSE') i++;
      if (i < n && frames[i].phase === 'CONCENTRIC') {
        const concStart = i;
        while (i < n && frames[i].phase === 'CONCENTRIC') i++;
        rawReps.push({
          startIdx: eccStart,
          bottomIdx: concStart > pauseStart ? concStart : eccStart,
          endIdx: i - 1,
          hasEcc: true,
        });
      } else if (i >= n) {
        // Только эксцентрика без подъёма — засчитываем как незавершённый повтор? нет, пропускаем.
      }
    } else if (frames[i].phase === 'CONCENTRIC') {
      // Движение из нижней точки без эксцентрики (становая/жим с пола).
      const concStart = i;
      while (i < n && frames[i].phase === 'CONCENTRIC') i++;
      rawReps.push({ startIdx: concStart, bottomIdx: concStart, endIdx: i - 1, hasEcc: false });
    } else {
      i++;
    }
  }

  // Отбрасываем очень короткие шумовые «повторы» (<80 мс концентрики или <3 см вертикального хода).
  const filtered = rawReps.filter((r) => {
    const durMs = frames[r.endIdx].tMs - frames[r.bottomIdx].tMs;
    if (durMs < 80) return false;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let k = r.bottomIdx; k <= r.endIdx; k++) {
      const y = frames[k].yCm;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return maxY - minY >= 3.0;
  });

  const reps: VbtRep[] = [];
  const firstY = frames[0]?.yCm ?? 0;
  const baselineY = Math.min(...frames.map((f) => f.yCm));
  void firstY;

  for (let r = 0; r < filtered.length; r++) {
    const rr = filtered[r];
    const startMs = frames[rr.startIdx].tMs;
    const bottomMs = frames[rr.bottomIdx].tMs;
    const endMs = frames[rr.endIdx].tMs;
    const conc = frames.slice(rr.bottomIdx, rr.endIdx + 1);
    const ecc = frames.slice(rr.startIdx, rr.bottomIdx);
    const concDuration = Math.max(1, (endMs - bottomMs) / 1000);
    const yStart = conc[0]?.yCm ?? 0;
    const yPeak = conc[conc.length - 1]?.yCm ?? yStart;
    const displacementM = Math.max(0, (yPeak - yStart) / 100);
    // MCV = средняя вертикальная скорость по перемещению за концентрическую фазу.
    const meanVy = conc.reduce((s, f) => s + Math.max(0, f.vyMps), 0) / Math.max(1, conc.length);
    const mcv = displacementM > 0.005 ? displacementM / concDuration : Math.max(0, meanVy);
    const pcv = Math.max(0, ...conc.map((f) => f.vyMps));
    // Sticking point: минимум скорости в концентрической фазе после первых 10% и до 90%.
    let stickIdx = 0;
    let minV = Infinity;
    for (let k = 0; k < conc.length; k++) {
      const frac = conc.length > 1 ? k / (conc.length - 1) : 0;
      if (frac < 0.08 || frac > 0.92) continue;
      if (conc[k].vyMps < minV) {
        minV = conc[k].vyMps;
        stickIdx = k;
      }
    }
    const stickingPointPct = conc.length > 1 ? Math.round((stickIdx / (conc.length - 1)) * 1000) / 10 : 50;
    const stickingPointHeightCm = conc[stickIdx]?.yCm ?? yStart;
    // Дрейф (максимальное |x - x_start| повтора), см.
    const xBase = conc[0]?.xCm ?? frames[rr.startIdx].xCm;
    const drifts = frames.slice(rr.startIdx, rr.endIdx + 1).map((f) => f.xCm - xBase);
    const barDriftCm = Math.max(...drifts.map((d) => Math.abs(d)), 0);
    const rmsDriftCm = Math.sqrt(drifts.reduce((s, d) => s + d * d, 0) / Math.max(1, drifts.length));
    const eccMs = rr.hasEcc ? Math.max(0, bottomMs - startMs) : 0;
    // Пауза: кадры PAUSE между эксцентрикой и концентрикой.
    let pauseMs = 0;
    if (rr.hasEcc) {
      for (let k = rr.startIdx; k < rr.bottomIdx; k++) {
        if (frames[k].phase === 'PAUSE') pauseMs += frames[k].dtMs;
      }
    }
    const concDurMs = Math.max(1, endMs - bottomMs);
    const concPos = frames.slice(rr.bottomIdx, rr.endIdx + 1);
    const peakPower = Math.max(0, ...concPos.map((f) => f.powerW));
    const meanPower = concPos.reduce((s, f) => s + f.powerW, 0) / Math.max(1, concPos.length);
    const romCm =
      Math.max(0, ...frames.slice(rr.startIdx, rr.endIdx + 1).map((f) => f.yCm)) -
      Math.min(...frames.slice(rr.startIdx, rr.endIdx + 1).map((f) => f.yCm));
    const tempoLabel = `${(eccMs / 1000).toFixed(1)}s - ${(pauseMs / 1000).toFixed(1)}s - ${(concDurMs / 1000).toFixed(1)}s`;
    void baselineY;
    reps.push({
      repIndex: r,
      startMs,
      bottomMs,
      endMs,
      eccentricMs: Math.round(eccMs),
      pauseBottomMs: Math.round(pauseMs),
      concentricMs: Math.round(concDurMs),
      mcvMps: round2(mcv),
      pcvMps: round2(pcv),
      peakPowerW: Math.round(peakPower),
      meanPowerW: Math.round(meanPower),
      relativePeakPowerWkg: opts.bodyWeightKg && opts.bodyWeightKg > 0 ? round2(peakPower / opts.bodyWeightKg) : 0,
      stickingPointPct,
      stickingPointHeightCm: Math.round(stickingPointHeightCm * 10) / 10,
      barDriftCm: round2(barDriftCm),
      rmsDriftCm: round2(rmsDriftCm),
      romCm: round1(romCm),
      tempoLabel,
      velocityLossPctFromFirst: 0,
      rirEstimate: 0,
      concentricSamples: conc.map((f) => ({ tMs: f.tMs, yCm: round2(f.yCm), vyMps: round2(f.vyMps) })),
    });
  }

  // Velocity Loss и RIR относительно первого (лучшего) повтора.
  const firstMcv = reps[0]?.mcvMps ?? 0;
  for (const rep of reps) {
    rep.velocityLossPctFromFirst = firstMcv > 0 ? round1(Math.max(0, ((firstMcv - rep.mcvMps) / firstMcv) * 100)) : 0;
    rep.rirEstimate = predictRir(rep.velocityLossPctFromFirst);
  }

  const bestIdx = reps.reduce((best, r, idx) => (r.mcvMps > (reps[best]?.mcvMps ?? -1) ? idx : best), 0);
  const lastMcv = reps[reps.length - 1]?.mcvMps ?? 0;
  const vl = firstMcv > 0 && reps.length > 1 ? round1(Math.max(0, ((firstMcv - lastMcv) / firstMcv) * 100)) : 0;
  const meanMcv = reps.length ? reps.reduce((s, r) => s + r.mcvMps, 0) / reps.length : 0;
  const peakPcv = reps.length ? Math.max(...reps.map((r) => r.pcvMps)) : 0;
  const globalDriftMax = reps.length ? Math.max(...reps.map((r) => r.barDriftCm)) : 0;
  const globalDriftRms = reps.length
    ? Math.sqrt(reps.reduce((s, r) => s + r.rmsDriftCm * r.rmsDriftCm, 0) / reps.length)
    : 0;
  const totalWorkJ = load > 0 && reps.length ? reps.reduce((s, r) => s + load * GRAVITY * (r.romCm / 100), 0) : 0;
  const mvt = minVelocityThresholdFor(opts.exerciseSlug);
  const est = estimateOneRmFromVelocity(
    load,
    meanMcv || firstMcv,
    mvt,
    opts.lvpPoints?.length ? { points: opts.lvpPoints, bodyWeightKg: opts.bodyWeightKg } : undefined,
  );
  const bestPower = reps.reduce((a, r) => Math.max(a, r.peakPowerW), 0);

  return {
    reps,
    frames,
    meanConcentricVelocityMps: round2(meanMcv),
    peakConcentricVelocityMps: round2(peakPcv),
    velocityLossPct: vl,
    bestRepIndex: reps.length ? bestIdx : -1,
    estimated1RMKg: est.oneRmKg,
    estimatedOneRmPct: est.pct1Rm,
    rirEstimate: predictRir(vl),
    barDriftMaxCm: round2(globalDriftMax),
    barDriftRmsCm: round2(globalDriftRms),
    totalWorkJ: Math.round(totalWorkJ),
    meanPowerW: reps.length ? Math.round(reps.reduce((s, r) => s + r.meanPowerW, 0) / reps.length) : 0,
    peakPowerW: Math.round(bestPower),
    tempoLabel: reps[0]?.tempoLabel ?? '0.0s - 0.0s - 0.0s',
    stickingPointPct: reps.length
      ? Math.round((reps.reduce((s, r) => s + r.stickingPointPct, 0) / reps.length) * 10) / 10
      : 0,
    stickingPointHeightCm: reps.length
      ? round1(reps.reduce((s, r) => s + r.stickingPointHeightCm, 0) / reps.length)
      : 0,
    frameCount: frames.length,
    durationMs: sorted[sorted.length - 1].tMs - sorted[0].tMs,
    estimateMethod: est.method,
  };
}

export function emptyVbtSummary(): VbtSummary {
  return {
    reps: [],
    frames: [],
    meanConcentricVelocityMps: 0,
    peakConcentricVelocityMps: 0,
    velocityLossPct: 0,
    bestRepIndex: -1,
    estimated1RMKg: 0,
    estimatedOneRmPct: 0,
    rirEstimate: 0,
    barDriftMaxCm: 0,
    barDriftRmsCm: 0,
    totalWorkJ: 0,
    meanPowerW: 0,
    peakPowerW: 0,
    tempoLabel: '0.0s - 0.0s - 0.0s',
    stickingPointPct: 0,
    stickingPointHeightCm: 0,
    frameCount: 0,
    durationMs: 0,
    estimateMethod: 'NONE',
  };
}

/** Оценка запаса повторений (RIR) по потере концентрической скорости (%). */
export function predictRir(velocityLossPct: number): number {
  const vl = Math.max(0, velocityLossPct);
  if (vl < 5) return 4;
  if (vl < 12) return 3;
  if (vl < 22) return 2;
  if (vl < 35) return 1;
  return 0;
}

export interface LvpPoint {
  loadKg: number;
  velocityMps: number;
}

/** Индивидуальная линейная регрессия «нагрузка–скорость» по разминочным подходам (LVP). */
export function fitLoadVelocityRegression(points: LvpPoint[]): {
  slope: number;
  intercept: number;
  r2: number;
  valid: boolean;
} {
  const pts = points.filter((p) => p.loadKg > 0 && Number.isFinite(p.velocityMps));
  if (pts.length < 2) return { slope: 0, intercept: 0, r2: 0, valid: false };
  const n = pts.length;
  const meanX = pts.reduce((s, p) => s + p.loadKg, 0) / n;
  const meanY = pts.reduce((s, p) => s + p.velocityMps, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of pts) {
    const dx = p.loadKg - meanX;
    const dy = p.velocityMps - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx < 1e-9) return { slope: 0, intercept: meanY, r2: 0, valid: false };
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r2 = syy > 1e-9 ? (sxy * sxy) / (sxx * syy) : 1;
  return { slope, intercept, r2, valid: slope < 0 };
}

/**
 * «1ПМ дня»: при наличии 2+ разминочных подходов — по LVP-регрессии (пересечение с MVT),
 * иначе — детерминированная оценка по одной скорости и нагрузке (линейная скорость–%1ПМ).
 */
export function estimateOneRmFromVelocity(
  loadKg: number,
  mcvMps: number,
  mvtMps = 0.25,
  lvp?: { points?: LvpPoint[]; bodyWeightKg?: number },
): { oneRmKg: number; pct1Rm: number; method: 'LVP' | 'VELOCITY_SINGLE' | 'NONE' } {
  if (!(loadKg > 0) || !(mcvMps > 0)) return { oneRmKg: 0, pct1Rm: 0, method: 'NONE' };
  if (lvp?.points && lvp.points.length >= 2) {
    const reg = fitLoadVelocityRegression(lvp.points);
    if (reg.valid && Math.abs(reg.slope) > 1e-6) {
      const oneRm = (mvtMps - reg.intercept) / reg.slope;
      if (oneRm > loadKg * 0.5 && oneRm < loadKg * 3) {
        return {
          oneRmKg: Math.round(oneRm * 10) / 10,
          pct1Rm: Math.round((loadKg / oneRm) * 1000) / 10,
          method: 'LVP',
        };
      }
    }
  }
  // Одиночная оценка: при MVT скорость соответствует 100% 1ПМ; при 0.7 м/с — ~60%.
  const highV = 0.7;
  const pctAtHigh = 60;
  const slope = (100 - pctAtHigh) / Math.max(0.05, highV - mvtMps);
  const pct = Math.max(40, Math.min(100, 100 - (mcvMps - mvtMps) * slope));
  return {
    oneRmKg: Math.round((loadKg / (pct / 100)) * 10) / 10,
    pct1Rm: Math.round(pct * 10) / 10,
    method: 'VELOCITY_SINGLE',
  };
}

/** План соревновательных попыток из «1ПМ дня» (ПЛ, ТЗ 10.3 п.17). */
export function planCompetitionAttempts(
  oneRmDayKg: number,
  opts?: { openerPct?: number; secondPct?: number; thirdPct?: number },
): {
  attemptsKg: [number, number, number];
  oneRmDayKg: number;
} {
  const opener = opts?.openerPct ?? 0.9;
  const second = opts?.secondPct ?? 0.96;
  const third = opts?.thirdPct ?? 1.01;
  const round = (v: number) => Math.round(v / 2.5) * 2.5;
  return {
    oneRmDayKg: Math.round(oneRmDayKg * 10) / 10,
    attemptsKg: [round(oneRmDayKg * opener), round(oneRmDayKg * second), round(oneRmDayKg * third)],
  };
}

/** Потеря скорости между первым и последним повтором (в процентах). */
export function velocityLossPct(firstMcv: number, lastMcv: number): number {
  if (!(firstMcv > 0)) return 0;
  return round1(Math.max(0, ((firstMcv - lastMcv) / firstMcv) * 100));
}

/** Количество стимулирующих повторений (ББ, ТЗ 10.2 п.13): VL до порога (по умолчанию 25%). */
export function stimulatingReps(reps: VbtRep[], thresholdPct = 25): number {
  if (!reps.length) return 0;
  const first = reps[0].mcvMps;
  let count = 0;
  for (const r of reps) {
    const vl = first > 0 ? ((first - r.mcvMps) / first) * 100 : 0;
    if (vl <= thresholdPct) count++;
  }
  return count;
}

/** Momentum Ratio (ББ, ТЗ 10.2 п.9): доля инерционного вклада корпуса в стартовый момент, %. */
export function momentumRatioPct(input: {
  trunkInertiaKgM2: number;
  trunkAlphaRadS2: number;
  barMassKg: number;
  barAccelInitMps2: number;
  barLeverArmM: number;
  totalMomentNm: number;
}): number {
  if (!(input.totalMomentNm > 0)) return 0;
  const inertial =
    Math.abs(input.trunkInertiaKgM2 * input.trunkAlphaRadS2) +
    Math.abs(input.barMassKg * input.barAccelInitMps2 * input.barLeverArmM);
  return Math.round(Math.min(100, (inertial / input.totalMomentNm) * 100) * 10) / 10;
}

/** SFR (Stimulus-to-Fatigue Ratio, ТЗ 10.2 п.12): натяжение целевого пучка / нагрузка L4–L5. */
export function sfrIndex(targetStimulusAu: number, l4l5LoadN: number): number {
  if (!(l4l5LoadN > 0)) return 0;
  return Math.round((targetStimulusAu / (l4l5LoadN / 1000)) * 100) / 100;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
