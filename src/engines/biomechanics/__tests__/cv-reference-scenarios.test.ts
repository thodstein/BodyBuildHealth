import { describe, expect, it } from 'vitest';
import { analyzeVideoSamples, resetCvPipelineCaches } from '../cv-pipeline';
import { convertBarTrackToCm, scaleFromDisc, scaleFromDiscSamples, trackBarHybrid } from '../cv-bar-tracker';
import {
  analyzeVbt,
  minRomForSlug,
  segmentRepsByProminence,
  VBT_DUMP_VELOCITY_MPS,
  VBT_GAP_LIMIT_FRAMES,
  VBT_MERGE_PAUSE_SEC,
  VBT_PROMINENCE_MIN_DISTANCE_SEC,
  VBT_PROMINENCE_RATIO,
  type VbtProcessedFrame,
  type VbtSample,
} from '../vbt';
import { GRAVITY, defaultAnthropometry } from '../anthropometry';
import { getExerciseBySlug } from '../exercises';
import { generateMultiRepFatigueSquatTrack, generateSquatTrack, makeDiscFrames } from '../synthetic-tracks';
const ANTHRO = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });
const SQUAT = getExerciseBySlug('barbell_back_squat_high_bar')!;

// ── Детерминированные генераторы VBT-треков (без Math.random/Date.now) ────

function smoothCos(u: number): number {
  const x = Math.min(1, Math.max(0, u));
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

interface RepProfile {
  romCm: number;
  concMs: number;
  eccMs?: number;
  pauseMs?: number;
}

/**
 * Синтетический сет: каждый повтор = эксцентрика (top→bottom) → пауза внизу → концентрика
 * (bottom→top). Начинаем с верхней точки первого повтора. 60 FPS, PTS в мс.
 */
function buildVbtTrack(reps: RepProfile[], opts: { fps?: number; bottomCm?: number } = {}): VbtSample[] {
  const fps = opts.fps ?? 60;
  const bottom = opts.bottomCm ?? 20;
  interface Seg {
    start: number;
    end: number;
    kind: 'ecc' | 'pause' | 'conc';
    y0: number;
    y1: number;
  }
  const segs: Seg[] = [];
  let t = 0;
  let top = bottom;
  for (let r = 0; r < reps.length; r++) {
    const rep = reps[r];
    const topY = bottom + rep.romCm;
    if (r === 0) top = topY;
    const eccMs = rep.eccMs ?? 500;
    segs.push({ start: t, end: t + eccMs, kind: 'ecc', y0: top, y1: bottom });
    t += eccMs;
    const pauseMs = rep.pauseMs ?? 250;
    segs.push({ start: t, end: t + pauseMs, kind: 'pause', y0: bottom, y1: bottom });
    t += pauseMs;
    const concMs = rep.concMs;
    segs.push({ start: t, end: t + concMs, kind: 'conc', y0: bottom, y1: topY });
    t += concMs;
    top = topY;
  }
  const totalMs = t;
  const dt = 1000 / fps;
  const n = Math.floor(totalMs / dt);
  const yAt = (tm: number): number => {
    if (tm >= totalMs) return segs[segs.length - 1].y1;
    let seg = segs[segs.length - 1];
    for (const s of segs) {
      if (tm >= s.start && tm < s.end) {
        seg = s;
        break;
      }
    }
    if (seg.kind === 'pause') return seg.y0;
    const u = (tm - seg.start) / Math.max(1e-9, seg.end - seg.start);
    return seg.y0 + (seg.y1 - seg.y0) * smoothCos(u);
  };
  const out: VbtSample[] = [];
  for (let k = 0; k <= n; k++) {
    const tm = Math.round(k * dt * 1000) / 1000;
    out.push({ tMs: tm, xCm: 0, yCm: Math.round(yAt(tm) * 1000) / 1000 });
  }
  return out;
}

interface ManualPart {
  ms: number;
  y0: number;
  y1: number;
  kind: 'hold' | 'cos' | 'linear';
}

function buildManualTrack(parts: ManualPart[], fps = 60): VbtSample[] {
  const dt = 1000 / fps;
  const starts: number[] = [];
  let acc = 0;
  for (const p of parts) {
    starts.push(acc);
    acc += p.ms;
  }
  const totalMs = acc;
  const n = Math.floor(totalMs / dt);
  const out: VbtSample[] = [];
  for (let k = 0; k <= n; k++) {
    const tm = Math.round(k * dt * 1000) / 1000;
    let idx = parts.length - 1;
    for (let j = 0; j < parts.length; j++) {
      if (tm < starts[j] + parts[j].ms) {
        idx = j;
        break;
      }
    }
    const p = parts[idx];
    const u = Math.min(1, Math.max(0, (tm - starts[idx]) / Math.max(1e-9, p.ms)));
    const y =
      p.kind === 'hold' ? p.y0 : p.kind === 'cos' ? p.y0 + (p.y1 - p.y0) * smoothCos(u) : p.y0 + (p.y1 - p.y0) * u;
    out.push({ tMs: tm, xCm: 0, yCm: Math.round(y * 1000) / 1000 });
  }
  return out;
}

function processedFrame(tMs: number, yCm: number): VbtProcessedFrame {
  return {
    tMs,
    dtMs: 16,
    xCm: 0,
    yCm,
    vxMps: 0,
    vyMps: 0,
    axMps2: 0,
    ayMps2: 0,
    powerW: 0,
    phase: 'PAUSE',
  };
}

// ── V-05: эталонные сценарии CV/VBT-стека ────────────────────────────────

describe('V-05 · CV reference scenarios (VBT drop test и синтетические эталоны)', () => {
  it('«падающий блин»: свободное падение даёт ускорение ≈ 9.81 м/с² ±5 % (публичный analyzeVbt)', () => {
    const samples: VbtSample[] = [];
    // 60 FPS, 1.2 c: y(t) = y0 − ½·g·t² (см), падение вниз (yCm — высота вверх).
    for (let k = 0; k <= 72; k++) {
      const t = k / 60;
      samples.push({
        tMs: Math.round(t * 1000 * 1000) / 1000,
        xCm: 0,
        yCm: 250 - 0.5 * GRAVITY * t * t * 100,
      });
    }
    const vbt = analyzeVbt(samples, { loadKg: 20 });
    expect(vbt.frames.length).toBe(samples.length);
    expect(vbt.reps.length).toBe(0); // только падение вниз — повторов нет
    const halfW = 4; // 60 FPS → SG полуширина 4 (см. analyzeVbt)
    let maxRelErr = 0;
    for (let i = halfW + 2; i < vbt.frames.length - halfW - 2; i++) {
      const ay = vbt.frames[i].ayMps2;
      expect(ay).toBeLessThan(0); // знак: вниз
      const relErr = Math.abs(Math.abs(ay) - GRAVITY) / GRAVITY;
      if (relErr > maxRelErr) maxRelErr = relErr;
    }
    expect(maxRelErr).toBeLessThan(0.05);
    // Скорость в середине падения тоже согласована с g·t (±5 %).
    const mid = vbt.frames[Math.floor(vbt.frames.length / 2)];
    const tMid = mid.tMs / 1000;
    expect(Math.abs(Math.abs(mid.vyMps) - GRAVITY * tMid) / (GRAVITY * tMid)).toBeLessThan(0.05);
  });

  it('«50 см → ROM ±2 см»: известная калибровка диска (90 px = 450 мм → 0.5 см/px) и подъём 0.50 м', () => {
    const cal = scaleFromDisc(90, 450);
    expect(cal.cmPerPx).toBeCloseTo(0.5, 9);
    // Пиксельный трек: 100 px = 50 см при 0.5 см/px.
    const cmTrack = buildVbtTrack([{ romCm: 50, concMs: 1200, eccMs: 600, pauseMs: 300 }], { fps: 60 });
    const floorYPx = 400;
    const pxPoints = cmTrack.map((s) => ({
      tMs: s.tMs,
      x: 320,
      y: floorYPx - s.yCm / cal.cmPerPx,
      vx: 0,
      vy: 0,
      confidence: 0.95,
      source: 'HOUGH' as const,
      occluded: false,
    }));
    const samples = convertBarTrackToCm(pxPoints, cal.cmPerPx, { originXPx: 320, floorYPx }).map((p) => ({
      tMs: p.tMs,
      xCm: p.xCm,
      yCm: p.yCm,
    }));
    const vbt = analyzeVbt(samples, { loadKg: 80, exerciseSlug: 'squat' });
    expect(vbt.reps.length).toBe(1);
    expect(Math.abs(vbt.reps[0].romCm - 50)).toBeLessThanOrEqual(2);
  });

  it('«5 репов = 5»: пять чистых повторов распознаются как ровно 5 (в т.ч. с детерминированным шумом ±0.15 см)', () => {
    const clean = buildVbtTrack(
      Array.from({ length: 5 }, () => ({ romCm: 40, concMs: 1200, eccMs: 500, pauseMs: 250 })),
    );
    const vbt = analyzeVbt(clean, { loadKg: 80, exerciseSlug: 'squat' });
    expect(vbt.reps.length).toBe(5);
    // Шум ±0.15 см не создаёт ложных повторов и не ломает счёт.
    const noisy = clean.map((s, k) => ({ ...s, yCm: s.yCm + 0.15 * Math.sin(k * 1.7) }));
    const vbtNoisy = analyzeVbt(noisy, { loadKg: 80, exerciseSlug: 'squat' });
    expect(vbtNoisy.reps.length).toBe(5);
    for (const rep of vbtNoisy.reps) expect(Math.abs(rep.romCm - 40)).toBeLessThanOrEqual(2);
  });

  it('«MCV убывает по сету»: 5 повторов с падающей скоростью → MCV строго убывает, Velocity Loss > 0', () => {
    // Концентрики >1 с (формула MCV использует max(1, duration)); длительность растёт, ROM 50 см.
    const concMs = [1200, 1400, 1700, 2100, 2600];
    const samples = buildVbtTrack(concMs.map((c) => ({ romCm: 50, concMs: c, eccMs: 500, pauseMs: 250 })));
    const vbt = analyzeVbt(samples, { loadKg: 80, exerciseSlug: 'squat' });
    expect(vbt.reps.length).toBe(5);
    for (let i = 1; i < vbt.reps.length; i++) {
      expect(vbt.reps[i].mcvMps).toBeLessThan(vbt.reps[i - 1].mcvMps);
    }
    expect(vbt.reps[4].mcvMps).toBeLessThan(vbt.reps[0].mcvMps);
    expect(vbt.velocityLossPct).toBeGreaterThan(0);
    expect(vbt.bestRepIndex).toBe(0);
  });
});

// ── V-03: устойчивая сегментация повторов ────────────────────────────────

describe('V-03 · Устойчивая сегментация повторов (merge/min ROM/dump/prominence)', () => {
  it('пауза/реверс < 0.18 с (VBT-ТЗ) склеивает CONC-сегменты в один повтор; mergePauseSec=0 — два', () => {
    expect(VBT_MERGE_PAUSE_SEC).toBeCloseTo(0.18, 9);
    // 20 см вверх → короткий реверс 4 см за 100 мс → ещё 20 см вверх (реверс < 0.18 с).
    const samples = buildManualTrack([
      { ms: 100, y0: 20, y1: 20, kind: 'hold' },
      { ms: 450, y0: 20, y1: 40, kind: 'cos' },
      { ms: 100, y0: 40, y1: 36, kind: 'cos' },
      { ms: 450, y0: 36, y1: 58, kind: 'cos' },
    ]);
    const merged = analyzeVbt(samples, { loadKg: 60 });
    expect(merged.reps.length).toBe(1);
    expect(merged.reps[0].romCm).toBeGreaterThan(30);
    const unmerged = analyzeVbt(samples, { loadKg: 60, mergePauseSec: 0 });
    expect(unmerged.reps.length).toBe(2);
  });

  it('минимальный ROM по slug (VBT-ТЗ, эвристика velocity-lift): bench 0.15 / squat 0.25 / deadlift 0.30 / иначе 0.03 м', () => {
    expect(minRomForSlug('barbell_bench_press_flat')).toBe(0.15);
    expect(minRomForSlug('жим_лёжа')).toBe(0.15);
    expect(minRomForSlug('barbell_back_squat_high_bar')).toBe(0.25);
    expect(minRomForSlug('присед')).toBe(0.25);
    expect(minRomForSlug('conventional_deadlift')).toBe(0.3);
    expect(minRomForSlug('тяга_становая')).toBe(0.3);
    expect(minRomForSlug('barbell_curl_standing')).toBe(0.03);
    expect(minRomForSlug(undefined)).toBe(0.03);

    // Короткий «жим» 16 см: проходит для bench (≥15 см), но не для squat (≥25 см) и deadlift (≥30 см).
    const short = buildVbtTrack([{ romCm: 16, concMs: 800, eccMs: 500, pauseMs: 250 }]);
    expect(analyzeVbt(short, { loadKg: 60, exerciseSlug: 'barbell_bench_press_flat' }).reps.length).toBe(1);
    expect(analyzeVbt(short, { loadKg: 60, exerciseSlug: 'barbell_back_squat_high_bar' }).reps.length).toBe(0);
    expect(analyzeVbt(short, { loadKg: 60, exerciseSlug: 'conventional_deadlift' }).reps.length).toBe(0);
    expect(analyzeVbt(short, { loadKg: 60 }).reps.length).toBe(1);
  });

  it('дамп/сброс грифа (< −2.5 м/с, ≥3 сэмпла подряд) помечает повтор dumpFlag, но не исключает его из расчёта', () => {
    expect(VBT_DUMP_VELOCITY_MPS).toBe(-2.5);
    // Быстрая эксцентрика: 50 см за 120 мс ≈ −4.2 м/с → серия кадров ниже −2.5 м/с.
    const fastDrop = buildVbtTrack([{ romCm: 50, concMs: 900, eccMs: 120, pauseMs: 250 }]);
    const vbt = analyzeVbt(fastDrop, { loadKg: 80, exerciseSlug: 'squat' });
    expect(vbt.reps.length).toBe(1);
    expect(vbt.reps[0].dumpFlag).toBe(true);
    expect(vbt.dumpFlag).toBe(true);
    expect(vbt.meanConcentricVelocityMps).toBeGreaterThan(0); // повтор не исключён из метрик

    // Обычная эксцентрика (~0.8 м/с) — флага нет.
    const normal = buildVbtTrack([{ romCm: 50, concMs: 900, eccMs: 600, pauseMs: 250 }]);
    const vbtNormal = analyzeVbt(normal, { loadKg: 80, exerciseSlug: 'squat' });
    expect(vbtNormal.reps.length).toBe(1);
    expect(vbtNormal.reps[0].dumpFlag).toBeUndefined();
    expect(vbtNormal.dumpFlag).toBeUndefined();
  });

  it('опциональный prominence-детектор (по умолчанию выкл.): 0.6×min_disp, разнос пиков ≥0.5 с, границы по минимумам', () => {
    expect(VBT_PROMINENCE_RATIO).toBeCloseTo(0.6, 9);
    expect(VBT_PROMINENCE_MIN_DISTANCE_SEC).toBeCloseTo(0.5, 9);
    // По умолчанию флаг выключен: трек с 8-см «шумным» повтором даёт 2 повтора (squat min ROM 25 см отсекает 8 см).
    const clean3 = buildVbtTrack(
      Array.from({ length: 3 }, () => ({ romCm: 35, concMs: 800, eccMs: 500, pauseMs: 250 })),
    );
    const def = analyzeVbt(clean3, { loadKg: 80, exerciseSlug: 'squat' });
    expect(def.reps.length).toBe(3);
    const prom = analyzeVbt(clean3, { loadKg: 80, exerciseSlug: 'squat', prominenceDetector: true });
    expect(prom.reps.length).toBe(3);
    for (const rep of prom.reps) {
      expect(rep.mcvMps).toBeGreaterThan(0);
      expect(rep.romCm).toBeGreaterThan(30);
    }

    // Прямой юнит: два пика 35 см с разносом 0.3 с (< 0.5 с) → слабый/близкий пик отбрасывается;
    // пик через 1 с принимается; мелкий бугор 8 см (< 0.6×20 = 12 см) игнорируется.
    const frames: VbtProcessedFrame[] = [];
    let t = 0;
    const pushRise = (from: number, to: number, n: number) => {
      for (let k = 0; k < n; k++) {
        frames.push(processedFrame(t, from + (to - from) * smoothCos(k / (n - 1))));
        t += 16;
      }
    };
    const pushFall = (from: number, to: number, n: number) => {
      for (let k = 1; k <= n; k++) {
        frames.push(processedFrame(t, from + (to - from) * smoothCos(k / n)));
        t += 16;
      }
    };
    pushFall(55, 20, 1); // старт с верхней точки (t=16)
    frames[0].tMs = 0;
    pushRise(20, 55, 40); // пик 1 ~ t=0.65 с
    pushFall(55, 20, 10);
    pushRise(20, 50, 15); // близкий пик 2 через ~0.3 с (< 0.5 с) — должен быть отброшен
    pushFall(50, 20, 10);
    pushRise(20, 55, 50); // пик 3 через ~1 с — принимается
    pushFall(55, 30, 10);
    pushRise(30, 38, 12); // мелкий бугор 8 см < 12 см — игнорируется
    const segments = segmentRepsByProminence(frames, { slug: 'squat' });
    expect(segments.length).toBe(2);
    expect(segments[0].endIdx).toBeLessThan(segments[1].endIdx);
    // Второй сегмент — именно высокий пик 55 (ROM > 30 см), а не бугор 8 см.
    const secondRom = frames[segments[1].endIdx].yCm - frames[segments[1].bottomIdx].yCm;
    expect(secondRom).toBeGreaterThan(30);
  });
});

// ── V-01: quality-gate трекинга и калибровки ─────────────────────────────

describe('V-01 · Quality-gate трекинга и калибровки', () => {
  it('scaleFromDiscSamples: медиана/IQR/диапазон/n и кросс-чек ≤20 %; одиночный scaleFromDisc совместим', () => {
    const diameters = [298, 302, 300, 301, 299, 300];
    const snapshot = [...diameters];
    const good = scaleFromDiscSamples(diameters, { discDiameterMm: 450, sleeveDiameterPx: 33.3 });
    expect(diameters).toEqual(snapshot); // вход не мутируется
    expect(good.samples).toBe(6);
    expect(good.medianDiameterPx).toBeCloseTo(300, 6);
    expect(good.cmPerPx).toBeCloseTo(0.15, 4); // 450 мм / 300 px = 1.5 мм/px = 0.15 см/px
    expect(good.mmPerPx).toBeCloseTo(1.5, 3);
    expect(good.source).toBe('DISC_450');
    expect(good.note).toBe('Диск 450 мм = 45.0 см / 300.0 px');
    expect(good.iqr).toBeGreaterThan(0); // диаметры чуть различаются (298..302)
    expect(good.spreadPct).toBeGreaterThan(0);
    expect(good.spreadPct).toBeLessThan(12);
    expect(good.spreadMmPerPx).toBeGreaterThan(0);
    expect(good.minMmPerPx).toBeLessThan(good.maxMmPerPx);
    expect(good.crossCheck?.passed).toBe(true);
    expect(good.crossCheck?.diffPct).toBeLessThanOrEqual(20);
    expect(good.warning).toBeUndefined();

    // Обратная совместимость одиночного API.
    const single = scaleFromDisc(100, 450);
    expect(single.cmPerPx).toBeCloseTo(scaleFromDiscSamples([100], { discDiameterMm: 450 }).cmPerPx, 9);
    expect(single.source).toBe('DISC_450');
    expect(single.note).toMatch(/^Диск 450 мм = 45\.0 см \/ 100\.0 px$/);

    // Детерминизм.
    expect(scaleFromDiscSamples(diameters, { discDiameterMm: 450, sleeveDiameterPx: 33.3 })).toEqual(good);
  });

  it('scaleFromDiscSamples: предупреждения <5 сэмплов, spread >12 %, вне 0.5–3.0 мм/px, кросс-чек >20 %', () => {
    const few = scaleFromDiscSamples([300, 301]);
    expect(few.warning).toContain('мало сэмплов (2 < 5)');
    expect(few.samples).toBe(2);

    const wide = scaleFromDiscSamples([280, 320, 240, 360, 300]);
    expect(wide.spreadPct).toBeGreaterThan(12);
    expect(wide.warning).toContain('разброс масштаба');

    const tooClose = scaleFromDiscSamples([100, 100, 100, 100, 100]);
    expect(tooClose.mmPerPx).toBeCloseTo(4.5, 6);
    expect(tooClose.warning).toContain('вне ориентира 0.5–3');
    expect(tooClose.crossCheck).toBeUndefined();

    const badSleeve = scaleFromDiscSamples([300, 302, 298, 300, 301, 299], { sleeveDiameterPx: 20 });
    expect(badSleeve.crossCheck?.passed).toBe(false);
    expect(badSleeve.crossCheck?.diffPct).toBeGreaterThan(20);
    expect(badSleeve.warning).toContain('кросс-чек');

    const empty = scaleFromDiscSamples([0, -5, Number.NaN]);
    expect(empty.samples).toBe(0);
    expect(empty.cmPerPx).toBe(0);
    expect(empty.source).toBe('UNKNOWN');
    expect(empty.warning).toBeTruthy();
  });

  it('trackBarHybrid: авто-калибровка диска по массиву первых кадров (медиана, n>1)', () => {
    const frames = makeDiscFrames(12, 320, 240);
    const tr = trackBarHybrid(
      frames.map((f) => ({ tMs: f.tMs, width: f.width, height: f.height, gray: f.gray, imageData: f.imageData })),
      { mode: 'auto', discDiameterMm: 450, discCalibFrames: 12 },
    );
    expect(tr.calibration?.source).toBe('DISC_450');
    expect(tr.calibrationSamples).toBeTruthy();
    expect(tr.calibrationSamples!.samples).toBeGreaterThan(1);
    expect(tr.calibrationSamples!.cmPerPx).toBeCloseTo(tr.calibration!.cmPerPx, 9);
    expect(tr.seed?.source).toBe('HOUGH');
  });

  it('analyzeVideoSamples: trackQuality на чистом синтетическом треке (detectionRate 1, sourceMix, gapCount 0)', () => {
    resetCvPipelineCaches();
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
      side: 'LEFT',
    });
    expect(res.trackQuality.detectionRate).toBe(1);
    expect(res.trackQuality.occludedPct).toBe(0);
    expect(res.trackQuality.meanConfidence).toBe(0.95);
    expect(res.trackQuality.spreadPct).toBeNull();
    expect(res.trackQuality.sourceMix).toEqual({ MANUAL_SEED: 1 });
    expect(res.trackQuality.gapCount).toBe(0);
    // Проброс в VbtSummary.
    expect(res.vbt.trackQuality).toEqual(res.trackQuality);
    expect(res.warnings.some((w) => w.includes('Качество трекинга низкое'))).toBe(false);
  });

  it('analyzeVideoSamples: диск по массиву диаметров даёт spreadPct и кросс-чек; расхождение >20 % — warning', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 15 });
    const ok = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      calibration: {
        mode: 'disc',
        discDiametersPx: [298, 302, 300, 301, 299, 300],
        discDiameterMm: 450,
        sleeveDiameterPx: 33.3,
      },
    });
    expect(ok.calibration.source).toBe('DISC_450');
    expect(ok.calibration.cmPerPx).toBeCloseTo(0.15, 4);
    expect(ok.trackQuality.spreadPct).not.toBeNull();
    expect(ok.trackQuality.spreadPct!).toBeGreaterThanOrEqual(0);
    expect(ok.trackQuality.spreadPct!).toBeLessThan(12);
    expect(ok.warnings.some((w) => w.includes('Калибровка по диску'))).toBe(false);

    const bad = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      calibration: {
        mode: 'disc',
        discDiametersPx: [298, 302, 300, 301, 299, 300],
        discDiameterMm: 450,
        sleeveDiameterPx: 20,
      },
    });
    expect(bad.warnings.some((w) => w.includes('кросс-чек по 50-мм рукаву'))).toBe(true);
  });

  it('лимит пропусков >5 кадров подряд: повтор unanalyzed, исключён из VBT-метрик, но виден в reps', () => {
    expect(VBT_GAP_LIMIT_FRAMES).toBe(5);
    const track = generateMultiRepFatigueSquatTrack({ reps: 3, fps: 15, loadKg: 120 });
    const opts = {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 120,
      calibration: { mode: 'height' as const, pixelHeight: 400 },
    };
    const base = analyzeVideoSamples(track.frames, opts);
    expect(base.vbt.reps.length).toBe(3);
    const rep0 = base.vbt.reps[0];
    // Выкидываем 8 кадров бар-трека (>5 подряд) в середине концентрики первого повтора.
    const gapped = track.frames.map((f) => ({ ...f }));
    let dropped = 0;
    for (let i = 0; i < gapped.length && dropped < 8; i++) {
      if (gapped[i].tMs > rep0.bottomMs + 100 && gapped[i].barPx) {
        delete (gapped[i] as { barPx?: unknown }).barPx;
        dropped++;
      }
    }
    expect(dropped).toBe(8);
    const res = analyzeVideoSamples(gapped, opts);
    expect(res.trackQuality.gapCount).toBe(1);
    expect(res.trackQuality.detectionRate).toBeLessThan(1);
    expect(res.trackQuality.occludedPct).toBeGreaterThan(0);
    expect(res.trackQuality.sourceMix.MISSING).toBeGreaterThan(0);
    expect(res.vbt.reps.length).toBe(3); // счётчик/сессия видит все повторы
    expect(res.vbt.reps[0].unanalyzed).toBe(true);
    expect(res.vbt.reps[1].unanalyzed).toBeUndefined();
    expect(res.vbt.reps[2].unanalyzed).toBeUndefined();
    expect(res.vbt.unanalyzedRepCount).toBe(1);
    // Средняя MCV — только по проанализированным повторам 2 и 3.
    const expectedMean = Math.round(((res.vbt.reps[1].mcvMps + res.vbt.reps[2].mcvMps) / 2) * 100) / 100;
    expect(res.vbt.meanConcentricVelocityMps).toBeCloseTo(expectedMean, 2);
    expect(res.vbt.reps[0].velocityLossPctFromFirst).toBe(0); // метр-метрика unanalyzed не считается
    expect(res.warnings.some((w) => w.includes('unanalyzed'))).toBe(true);
  });

  it('detectionRate < 0.7: предупреждение в warnings с процентом обнаруженных кадров', () => {
    const track = generateMultiRepFatigueSquatTrack({ reps: 3, fps: 15, loadKg: 120 });
    // Каждый второй кадр без barPx → детекция ≈ 0.5, разрывы по 1 кадру (gapCount 0).
    const low = track.frames.map((f, i) => {
      if (i % 2 === 0) {
        const copy = { ...f };
        delete (copy as { barPx?: unknown }).barPx;
        return copy;
      }
      return { ...f };
    });
    const res = analyzeVideoSamples(low, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 120,
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.trackQuality.detectionRate).toBeLessThan(0.7);
    expect(res.trackQuality.gapCount).toBe(0);
    const pct = Math.round(res.trackQuality.detectionRate * 100);
    const warning = res.warnings.find((w) => w.includes('Качество трекинга низкое'));
    expect(warning).toBeTruthy();
    expect(warning).toContain(`${pct}% кадров (< 70%)`);
  });
});
