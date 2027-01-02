/**
 * vbt.ts — Velocity-Based Training: сегментация повторений по нулевым переходам
 * вертикальной скорости v_y(t)=0 (PTS/VFR, без константного 1/30с), MCV/PCV,
 * темп по фазам, Sticking Point, мощность Вт/Вт·кг, Velocity Loss, RIR и «1ПМ дня» (LVP).
 */
import { GRAVITY } from './anthropometry';
import { nonUniformSavitzkyGolayDerivatives, oneEuroFilterSeries, type OneEuroConfig } from './filters';
import { mvtForLift, pctForVelocity, type VBTLift } from '../pro/vbt.engine';

export interface VbtSample {
  /** Аппаратный PTS кадра, мс. */
  tMs: number;
  xCm: number;
  yCm: number;
  /**
   * V-01: детекция грифа на кадре (false = пропуск/интерполяция). Не задано → считается детекцией
   * (обратная совместимость). Серия пропусков > лимита внутри повтора помечает повтор `unanalyzed`.
   */
  detected?: boolean;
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
  /**
   * V-02: MPV — средняя вертикальная скорость от старта концентрической фазы до первого кадра с
   * ускорением a < −9.81 м/с² ПОСЛЕ пика скорости (mean propulsive velocity по определению VBT).
   * Ориентир velocity-based training (velocity-lift / VBT-гайд), не физиология. Клэмп ≥ 0.
   */
  mpvMps: number;
  /** V-02: торможение (a < −9.81 после пика) не найдено — MPV приравнен к MCV (помечено). */
  mpvFallback?: boolean;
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
  /** V-03: дамп/сброс грифа (vy < −2.5 м/с ≥3 сэмпла подряд внутри повтора); расчёт не исключается. */
  dumpFlag?: boolean;
  /**
   * V-01: внутри повтора серия пропусков трека > лимита (дефолт 5 кадров подряд).
   * Повтор остаётся в `reps` (счётчик/сессия его видит), но не учитывается в метр-метриках сета.
   */
  unanalyzed?: boolean;
}

/**
 * V-01: quality-gate трекинга грифа и калибровки (VBT-ТЗ, эвристики авторов — не физиология).
 * detectionRate = доля кадров с детекцией грифа/диска (HOUGH/TAP/LK/TEMPLATE/ручные правки;
 * KALMAN/WRIST/MISSING не считаются детекцией).
 */
export interface TrackQuality {
  /** Доля кадров с детекцией грифа/диска, 0..1. */
  detectionRate: number;
  /** Доля occluded-кадров трекера, % (0..100). */
  occludedPct: number;
  /** Средняя confidence трека, 0..1. */
  meanConfidence: number;
  /** IQR/медиана масштаба калибровки по диску (%), null — калибровка не по массиву дисков. */
  spreadPct: number | null;
  /** Распределение источников трекера: source → доля кадров (сумма ≈ 1). */
  sourceMix: Record<string, number>;
  /** Число разрывов трека (серии пропусков длиной > 1 кадра). */
  gapCount: number;
}

export interface VbtSummary {
  reps: VbtRep[];
  frames: VbtProcessedFrame[];
  meanConcentricVelocityMps: number;
  peakConcentricVelocityMps: number;
  /**
   * V-02: MPV сета — среднее `mpvMps` по валидным (не `unanalyzed`) повторам, м/с.
   * Ориентир velocity-based training, не физиология; при отсутствии торможения у повтора — его MCV.
   */
  mpvMps: number;
  /** V-02: MPV первого валидного повтора, м/с (нет повторов — поле отсутствует). */
  mpvFirstMps?: number;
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
  /** Метод оценки 1ПМ: LVP-регрессия по разминочным подходам или одиночная оценка по LOAD_VELOCITY_PROFILE. */
  estimateMethod?: 'LVP' | 'VELOCITY_SINGLE' | 'NONE';
  /** V-02: r² LVP-регрессии для метода `LVP`, иначе null (одиночная оценка по таблице — без регрессии). */
  estimateR2?: number | null;
  /** V-01: проброс quality-gate трекинга/калибровки из `cv-pipeline` (если передан в опциях). */
  trackQuality?: TrackQuality;
  /** V-01: число повторов `unanalyzed` (исключены из метр-метрик сета, но присутствуют в `reps`). */
  unanalyzedRepCount?: number;
  /** V-03: хотя бы один повтор помечен `dumpFlag`. */
  dumpFlag?: boolean;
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
  /** V-03: слияние CONC-сегментов через паузу/реверс короче порога, с (VBT-ТЗ 0.15–0.20; дефолт 0.18). */
  mergePauseSec?: number;
  /** V-03: опциональный prominence-детектор повторов (по умолчанию выкл. — прежние golden-числа). */
  prominenceDetector?: boolean;
  /** V-03: минимальный пиковый подъём prominence-детектора, см (дефолт 20/40 по движению, VBT-ТЗ). */
  prominenceMinDispCm?: number;
  /** V-01: лимит серии пропусков подряд (кадров) для пометки повтора `unanalyzed` (дефолт 5, VBT-ТЗ). */
  gapLimitFrames?: number;
  /** V-01: quality-gate трекинга/калибровки — пробрасывается в `VbtSummary.trackQuality`. */
  trackQuality?: TrackQuality;
}

/** V-03 (VBT-ТЗ): порог слияния CONC-сегментов через паузу/реверс, с (ориентир 0.15–0.20; эвристика модели). */
export const VBT_MERGE_PAUSE_SEC = 0.18;
/** V-03 (VBT-ТЗ): порог скорости дампа/сброса грифа, м/с (ориентир powerpath −250 см/с; эвристика модели). */
export const VBT_DUMP_VELOCITY_MPS = -2.5;
/** V-03 (VBT-ТЗ): минимум подряд идущих сэмплов дампа для флага повтора. */
export const VBT_DUMP_MIN_SAMPLES = 3;
/** V-03 (VBT-ТЗ): доля от min_disp для prominence-детектора (0.6; эвристика модели). */
export const VBT_PROMINENCE_RATIO = 0.6;
/** V-03 (VBT-ТЗ): минимальная дистанция между пиками prominence-детектора, с. */
export const VBT_PROMINENCE_MIN_DISTANCE_SEC = 0.5;
/** V-01 (VBT-ТЗ): лимит серии пропусков трека подряд (кадров) → повтор `unanalyzed`. */
export const VBT_GAP_LIMIT_FRAMES = 5;

/**
 * V-02 (VBT-ТЗ): порог ускорения фазы торможения для MPV, м/с². После пика скорости первый кадр
 * с `ay < −9.81` считается началом торможения — MPV считается до него. Ориентир velocity-based training
 * (velocity-lift / VBT-гайд: MPV = средняя скорость до первого a < −9.81 м/с² после пика), не физиология.
 */
export const VBT_MPV_BRAKE_ACCEL_MPS2 = -9.81;

/**
 * V-02: slug упражнения → канонический лифт реестра MVT (`pro/vbt.engine.ts`).
 * Сопоставление по паттерну имени; нераспознанное — `squat` (MVT 0.25 м/с — прежний дефолт `minVelocityThresholdFor`).
 */
export function vbtLiftForSlug(slug?: string): VBTLift {
  const s = (slug || '').trim().toLowerCase();
  if (!s) return 'squat';
  if (
    s.includes('bench') ||
    s.includes('жим лёжа') ||
    s.includes('жим лежа') ||
    s.includes('dip') ||
    s.includes('брусья')
  )
    return 'bench';
  if (
    s.includes('overhead') ||
    s.includes('ohp') ||
    s.includes('армейск') ||
    s.includes('жим стоя') ||
    s.includes('log_press')
  )
    return 'ohp';
  if (s.includes('row') || s.includes('t_bar') || s.includes('наклон') || s.includes('seated_cable')) return 'row';
  if (
    s.includes('deadlift') ||
    s.includes('clean') ||
    s.includes('snatch') ||
    s.includes('становая') ||
    s.includes('румын') ||
    s.includes('тяга')
  )
    return 'deadlift';
  if (s.includes('squat') || s.includes('присед')) return 'squat';
  // Прежний охват `press`: жим/брусья/жим ногами не распознаны выше — ближайший жимовой паттерн.
  if (s.includes('press') || s.includes('жим')) return 'bench';
  return 'squat';
}

/**
 * Минимальная пороговая скорость (MVT) по типу упражнения, м/с.
 * V-02: единый реестр MVT — делегирование в `mvtForLift` (`src/engines/pro/vbt.engine.ts`, канон).
 * Значения: squat 0.25 · bench 0.15 · deadlift 0.16 · ohp 0.15 · row 0.20 · нераспознанное — squat 0.25.
 * (Исторически здесь было deadlift/clean/snatch 0.20 и row 0.25 — теперь канон pro-движка 0.16 / 0.20.)
 */
export function minVelocityThresholdFor(slug?: string): number {
  return mvtForLift(vbtLiftForSlug(slug));
}

/**
 * V-03 (VBT-ТЗ, эвристики velocity-lift — не физиология): минимальный вертикальный ROM повтора по slug, м.
 * bench/жим 0.15 · squat/присед 0.25 · deadlift/тяга 0.30 · прочие — прежний минимум 0.03 м (3 см).
 */
export function minRomForSlug(slug?: string): number {
  const s = (slug || '').toLowerCase();
  if (s.includes('bench') || s.includes('жим') || s.includes('press') || s.includes('dip')) return 0.15;
  if (s.includes('squat') || s.includes('присед')) return 0.25;
  if (s.includes('deadlift') || s.includes('тяг')) return 0.3;
  return 0.03;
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

export interface ProminenceRepSegment {
  startIdx: number;
  bottomIdx: number;
  endIdx: number;
  hasEcc: boolean;
}

/**
 * V-02: MPV по концентрическим кадрам повтора (ориентир VBT, не физиология).
 * Пик скорости — первый кадр с максимальной `vyMps`; торможение — первый кадр ПОСЛЕ пика с
 * `ayMps2 < VBT_MPV_BRAKE_ACCEL_MPS2` (−9.81 м/с²). MPV = (y[brake] − y[старт]) / (t[brake] − t[старт]),
 * клэмп ≥ 0. Торможение не найдено/мало кадров → MPV = MCV, `fallback: true`.
 */
function computeMpvMps(conc: VbtProcessedFrame[], mcvMps: number): { mpvMps: number; fallback: boolean } {
  const mcv = Math.max(0, Number.isFinite(mcvMps) ? mcvMps : 0);
  if (conc.length < 2) return { mpvMps: mcv, fallback: true };
  let peakIdx = 0;
  let peakVy = conc[0].vyMps;
  for (let k = 1; k < conc.length; k++) {
    if (conc[k].vyMps > peakVy) {
      peakVy = conc[k].vyMps;
      peakIdx = k;
    }
  }
  let brakeIdx = -1;
  for (let k = peakIdx + 1; k < conc.length; k++) {
    if (conc[k].ayMps2 < VBT_MPV_BRAKE_ACCEL_MPS2) {
      brakeIdx = k;
      break;
    }
  }
  if (brakeIdx < 0) return { mpvMps: mcv, fallback: true };
  const dtSec = (conc[brakeIdx].tMs - conc[0].tMs) / 1000;
  if (!(dtSec > 0)) return { mpvMps: mcv, fallback: true };
  const dispM = (conc[brakeIdx].yCm - conc[0].yCm) / 100;
  return { mpvMps: Math.max(0, dispM / dtSec), fallback: false };
}

/** V-03: min_disp для prominence-детектора по slug (VBT-ТЗ: 20 см squat/hinge, 40 см clean/snatch/press). */
function prominenceMinDispCm(slug?: string): number {
  const s = (slug || '').toLowerCase();
  if (
    s.includes('clean') ||
    s.includes('snatch') ||
    s.includes('press') ||
    s.includes('jerk') ||
    s.includes('жим') ||
    s.includes('толч') ||
    s.includes('рыв')
  ) {
    return 40;
  }
  return 20;
}

/**
 * V-03 (VBT-ТЗ, ориентир powerpath — эвристика модели, не физиология): prominence-сегментация
 * повторов по локальным максимумам y(t): prominence ≥ 0.6×min_disp (20 см squat/hinge, 40 см
 * clean/snatch/press), разнос пиков ≥0.5 с, границы — минимум (valley) перед пиком; вершина — пик,
 * поэтому терминальный free-fall после пика в концентрику не попадает. Детерминирована, вход не мутирует.
 */
export function segmentRepsByProminence(
  frames: VbtProcessedFrame[],
  opts: { slug?: string; minDisplacementCm?: number; prominenceRatio?: number; minDistanceSec?: number } = {},
): ProminenceRepSegment[] {
  const n = frames.length;
  if (n < 3) return [];
  const y = frames.map((f) => f.yCm);
  const minDisp = opts.minDisplacementCm ?? prominenceMinDispCm(opts.slug);
  const ratio = opts.prominenceRatio ?? VBT_PROMINENCE_RATIO;
  const minDistMs = (opts.minDistanceSec ?? VBT_PROMINENCE_MIN_DISTANCE_SEC) * 1000;
  // Локальные максимумы (плато берётся по последней точке плато; пик в конце подъёма у границы
  // трека тоже валиден — иначе последний повтор сета теряется).
  const peaks: number[] = [];
  let pi = 1;
  while (pi < n) {
    if (y[pi] > y[pi - 1]) {
      let j = pi;
      while (j + 1 < n && y[j + 1] >= y[j]) j++;
      peaks.push(j);
      pi = j + 1;
    } else {
      pi++;
    }
  }
  const withProm: Array<{ idx: number; prom: number }> = [];
  for (const p of peaks) {
    let leftMin = Infinity;
    let foundLeft = false;
    let k = p - 1;
    while (k >= 0 && y[k] <= y[p]) {
      leftMin = Math.min(leftMin, y[k]);
      foundLeft = true;
      k--;
    }
    let rightMin = Infinity;
    let foundRight = false;
    k = p + 1;
    while (k < n && y[k] <= y[p]) {
      rightMin = Math.min(rightMin, y[k]);
      foundRight = true;
      k++;
    }
    // Topographic prominence: высота над более высоким из окружающих минимумов (key col);
    // у границы трека доступна только одна сторона — берём её минимум.
    const base =
      foundLeft && foundRight ? Math.max(leftMin, rightMin) : foundLeft ? leftMin : foundRight ? rightMin : y[p];
    const prom = y[p] - base;
    if (prom >= ratio * minDisp) withProm.push({ idx: p, prom });
  }
  // Разнос пиков ≥0.5 с: жадно берём более высокий (prominence), при равенстве — более ранний.
  withProm.sort((a, b) => b.prom - a.prom || a.idx - b.idx);
  const accepted: number[] = [];
  for (const c of withProm) {
    const t = frames[c.idx].tMs;
    if (accepted.some((a) => Math.abs(frames[a].tMs - t) < minDistMs)) continue;
    accepted.push(c.idx);
  }
  accepted.sort((a, b) => a - b);
  const segments: ProminenceRepSegment[] = [];
  let prevPeak = -1;
  for (const p of accepted) {
    const from = prevPeak >= 0 ? prevPeak : 0;
    let valley = from;
    for (let k = from; k <= p; k++) {
      if (y[k] < y[valley]) valley = k;
    }
    // Концентрика = valley..peak; эксцентрика не выделяется (hasEcc: false).
    segments.push({ startIdx: valley, bottomIdx: valley, endIdx: p, hasEcc: false });
    prevPeak = p;
  }
  return segments;
}

/**
 * Основной VBT-анализ: One Euro по координатам → Savitzky–Golay производные по PTS →
 * сегментация повторений по переходам vy через 0 (или prominence-детектор, V-03) → метрики каждого повтора.
 */
export function analyzeVbt(samples: VbtSample[], opts: VbtOptions): VbtSummary {
  const load = Math.max(0, opts.loadKg || 0);
  if (!samples.length) {
    return opts.trackQuality ? { ...emptyVbtSummary(), trackQuality: opts.trackQuality } : emptyVbtSummary();
  }
  const sorted = [...samples].sort((a, b) => a.tMs - b.tMs);
  // V-01: детекция грифа по кадрам (не задано → считается детекцией, обратная совместимость).
  const detected = sorted.map((s) => s.detected !== false);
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
  if (opts.prominenceDetector) {
    // V-03: опциональный prominence-детектор (по умолчанию выкл. — прежние golden-числа).
    rawReps.push(
      ...segmentRepsByProminence(frames, { slug: opts.exerciseSlug, minDisplacementCm: opts.prominenceMinDispCm }),
    );
  } else {
    let i = 0;
    const n = frames.length;
    while (i < n) {
      // Ищем начало эксцентрики или сразу концентрики.
      if (frames[i].phase === 'ECCENTRIC') {
        const eccStart = i;
        while (i < n && frames[i].phase === 'ECCENTRIC') i++;
        while (i < n && frames[i].phase === 'PAUSE') i++;
        if (i < n && frames[i].phase === 'CONCENTRIC') {
          const concStart = i;
          while (i < n && frames[i].phase === 'CONCENTRIC') i++;
          rawReps.push({
            startIdx: eccStart,
            // V-03: низ повтора — первый кадр концентрики (раньше без PAUSE-кадров сюда попадал
            // eccStart, и в концентрику подмешивалась эксцентрика — «мусорные» повторы).
            bottomIdx: concStart,
            endIdx: i - 1,
            hasEcc: true,
          });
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
  }

  // Шумовые сегменты (<80 мс или <3 см — прежний общий минимум) отбрасываем ДО склейки,
  // чтобы короткий реверс/вибрация 1–2 см не приклеивался к соседнему реальному повтору.
  const segmentNoise = (r: RawRep): boolean => {
    const durMs = frames[r.endIdx].tMs - frames[r.bottomIdx].tMs;
    if (durMs < 80) return true;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let k = r.bottomIdx; k <= r.endIdx; k++) {
      const y = frames[k].yCm;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return maxY - minY < 3.0;
  };
  // V-03 (VBT-ТЗ 0.15–0.20 с; дефолт 0.18): пауза/реверс между CONC-сегментами короче порога —
  // это один повтор (склейка; промежуточные кадры остаются внутри концентрического интервала).
  const mergeSec = Math.max(0, opts.mergePauseSec ?? VBT_MERGE_PAUSE_SEC);
  const mergedReps: RawRep[] = [];
  for (const r of rawReps) {
    if (segmentNoise(r)) continue;
    const prev = mergedReps[mergedReps.length - 1];
    if (prev && mergeSec > 0) {
      const gapSec = (frames[r.bottomIdx].tMs - frames[prev.endIdx].tMs) / 1000;
      if (gapSec >= 0 && gapSec < mergeSec) {
        prev.endIdx = r.endIdx;
        continue;
      }
    }
    mergedReps.push({ ...r });
  }

  // Отбрасываем повторы с ROM меньше минимума по slug.
  // V-03 (VBT-ТЗ, эвристика velocity-lift): bench 0.15 / squat 0.25 / deadlift 0.30 м, прочие — 0.03 м.
  const minRomCm = minRomForSlug(opts.exerciseSlug) * 100;
  const filtered = mergedReps.filter((r) => {
    const durMs = frames[r.endIdx].tMs - frames[r.bottomIdx].tMs;
    if (durMs < 80) return false;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let k = r.bottomIdx; k <= r.endIdx; k++) {
      const y = frames[k].yCm;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return maxY - minY >= minRomCm;
  });

  // V-01: серия пропусков трека > gapLimit подряд внутри повтора → повтор `unanalyzed`.
  const gapLimit = Math.max(0, Math.round(opts.gapLimitFrames ?? VBT_GAP_LIMIT_FRAMES));
  const isRepUnanalyzed = (r: RawRep): boolean => {
    if (gapLimit <= 0) return false;
    let run = 0;
    for (let k = r.startIdx; k <= r.endIdx; k++) {
      if (!detected[k]) {
        run++;
        if (run > gapLimit) return true;
      } else {
        run = 0;
      }
    }
    return false;
  };
  // V-03: дамп/сброс грифа (< −2.5 м/с ≥3 сэмпла подряд) — флаг повтора, из расчёта не исключается.
  const isRepDump = (r: RawRep): boolean => {
    let run = 0;
    for (let k = r.startIdx; k <= r.endIdx; k++) {
      if (frames[k].vyMps < VBT_DUMP_VELOCITY_MPS) {
        run++;
        if (run >= VBT_DUMP_MIN_SAMPLES) return true;
      } else {
        run = 0;
      }
    }
    return false;
  };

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
    // V-02: MPV — средняя скорость до первого торможения (a < −9.81 м/с² после пика); fallback → MCV.
    const mpvRes = computeMpvMps(conc, mcv);
    void baselineY;
    const unanalyzed = isRepUnanalyzed(rr);
    const dumpFlag = isRepDump(rr);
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
      mpvMps: round2(Math.max(0, mpvRes.mpvMps)),
      ...(mpvRes.fallback ? { mpvFallback: true } : {}),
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
      ...(dumpFlag ? { dumpFlag: true } : {}),
      ...(unanalyzed ? { unanalyzed: true } : {}),
    });
  }

  // V-01: метр-метрики сета (VL/RIR/средние/1ПМ) считаются только по проанализированным повторам;
  // `unanalyzed`-повторы остаются в `reps` (счётчик/сессия их видит), но в агрегаты не входят.
  const analyzedReps = reps.filter((r) => !r.unanalyzed);
  const firstMcv = analyzedReps[0]?.mcvMps ?? 0;
  for (const rep of reps) {
    if (rep.unanalyzed) {
      rep.velocityLossPctFromFirst = 0;
      rep.rirEstimate = 0;
      continue;
    }
    rep.velocityLossPctFromFirst = firstMcv > 0 ? round1(Math.max(0, ((firstMcv - rep.mcvMps) / firstMcv) * 100)) : 0;
    rep.rirEstimate = predictRir(rep.velocityLossPctFromFirst);
  }

  let bestIdx = -1;
  let bestMcv = -Infinity;
  reps.forEach((r, idx) => {
    if (r.unanalyzed) return;
    if (r.mcvMps > bestMcv) {
      bestMcv = r.mcvMps;
      bestIdx = idx;
    }
  });
  const lastMcv = analyzedReps[analyzedReps.length - 1]?.mcvMps ?? 0;
  const vl = firstMcv > 0 && analyzedReps.length > 1 ? round1(Math.max(0, ((firstMcv - lastMcv) / firstMcv) * 100)) : 0;
  const meanMcv = analyzedReps.length ? analyzedReps.reduce((s, r) => s + r.mcvMps, 0) / analyzedReps.length : 0;
  // V-02: MPV сета — среднее по валидным (не unanalyzed) повторам; mpvFirstMps — первый валидный повтор.
  const meanMpv = analyzedReps.length ? analyzedReps.reduce((s, r) => s + r.mpvMps, 0) / analyzedReps.length : 0;
  const mpvFirst = analyzedReps.length ? analyzedReps[0].mpvMps : undefined;
  const peakPcv = analyzedReps.length ? Math.max(...analyzedReps.map((r) => r.pcvMps)) : 0;
  const globalDriftMax = analyzedReps.length ? Math.max(...analyzedReps.map((r) => r.barDriftCm)) : 0;
  const globalDriftRms = analyzedReps.length
    ? Math.sqrt(analyzedReps.reduce((s, r) => s + r.rmsDriftCm * r.rmsDriftCm, 0) / analyzedReps.length)
    : 0;
  const totalWorkJ =
    load > 0 && analyzedReps.length ? analyzedReps.reduce((s, r) => s + load * GRAVITY * (r.romCm / 100), 0) : 0;
  const lift = vbtLiftForSlug(opts.exerciseSlug);
  const mvt = minVelocityThresholdFor(opts.exerciseSlug);
  const est = estimateOneRmFromVelocity(load, meanMcv || firstMcv, mvt, {
    ...(opts.lvpPoints?.length ? { points: opts.lvpPoints } : {}),
    bodyWeightKg: opts.bodyWeightKg,
    lift,
    slug: opts.exerciseSlug,
  });
  const bestPower = analyzedReps.reduce((a, r) => Math.max(a, r.peakPowerW), 0);
  const unanalyzedRepCount = reps.length - analyzedReps.length;

  return {
    reps,
    frames,
    meanConcentricVelocityMps: round2(meanMcv),
    peakConcentricVelocityMps: round2(peakPcv),
    mpvMps: round2(meanMpv),
    ...(mpvFirst !== undefined ? { mpvFirstMps: round2(mpvFirst) } : {}),
    velocityLossPct: vl,
    bestRepIndex: analyzedReps.length ? bestIdx : -1,
    estimated1RMKg: est.oneRmKg,
    estimatedOneRmPct: est.pct1Rm,
    rirEstimate: predictRir(vl),
    barDriftMaxCm: round2(globalDriftMax),
    barDriftRmsCm: round2(globalDriftRms),
    totalWorkJ: Math.round(totalWorkJ),
    meanPowerW: analyzedReps.length
      ? Math.round(analyzedReps.reduce((s, r) => s + r.meanPowerW, 0) / analyzedReps.length)
      : 0,
    peakPowerW: Math.round(bestPower),
    tempoLabel: (analyzedReps[0] ?? reps[0])?.tempoLabel ?? '0.0s - 0.0s - 0.0s',
    stickingPointPct: analyzedReps.length
      ? Math.round((analyzedReps.reduce((s, r) => s + r.stickingPointPct, 0) / analyzedReps.length) * 10) / 10
      : 0,
    stickingPointHeightCm: analyzedReps.length
      ? round1(analyzedReps.reduce((s, r) => s + r.stickingPointHeightCm, 0) / analyzedReps.length)
      : 0,
    frameCount: frames.length,
    durationMs: sorted[sorted.length - 1].tMs - sorted[0].tMs,
    estimateMethod: est.method,
    estimateR2: est.r2,
    ...(opts.trackQuality ? { trackQuality: opts.trackQuality } : {}),
    ...(unanalyzedRepCount > 0 ? { unanalyzedRepCount } : {}),
    ...(reps.some((r) => r.dumpFlag) ? { dumpFlag: true } : {}),
  };
}

export function emptyVbtSummary(): VbtSummary {
  return {
    reps: [],
    frames: [],
    meanConcentricVelocityMps: 0,
    peakConcentricVelocityMps: 0,
    mpvMps: 0,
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
    estimateR2: null,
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

export interface OneRmVelocityEstimate {
  oneRmKg: number;
  pct1Rm: number;
  method: 'LVP' | 'VELOCITY_SINGLE' | 'NONE';
  /** r² LVP-регрессии (метод `LVP`); для табличной одиночной оценки и `NONE` — null. */
  r2: number | null;
}

/**
 * Канонический лифт LVP по значению MVT (для вызовов без slug/lift): ближайший из реестра
 * `pro/vbt.engine` в пределах ±0.006 м/с, иначе `squat` (MVT 0.25 — прежний дефолт).
 */
function vbtLiftFromMvt(mvtMps: number): VBTLift {
  if (!Number.isFinite(mvtMps) || mvtMps <= 0) return 'squat';
  const lifts: VBTLift[] = ['squat', 'bench', 'deadlift', 'ohp', 'row'];
  let best: VBTLift = 'squat';
  let bestD = Infinity;
  for (const l of lifts) {
    const d = Math.abs(mvtForLift(l) - mvtMps);
    if (d < bestD) {
      bestD = d;
      best = l;
    }
  }
  if (bestD <= 0.006) return best;
  // Промежуточные значения (напр. bench 0.17 в ПЛ-дисциплинах) — ближайшее семейство по диапазону.
  if (mvtMps <= 0.18) return 'bench';
  if (mvtMps <= 0.21) return 'row';
  return 'squat';
}

/**
 * «1ПМ дня»: при наличии 2+ разминочных подходов — по LVP-регрессии (пересечение с MVT);
 * иначе (V-02) — детерминированная одиночная оценка по каноническому `LOAD_VELOCITY_PROFILE`
 * (`pro/vbt.engine.ts`, `pctForVelocity`), а не по прежнему якорю «0.7 м/с → 60 %».
 * Лифт берётся из `lvp.lift` → `lvp.slug` → ближайшего по `mvtMps` → `squat`.
 * Ориентир (групповой профиль), не персональный замер; r² есть только у LVP-регрессии.
 */
export function estimateOneRmFromVelocity(
  loadKg: number,
  mcvMps: number,
  mvtMps = 0.25,
  lvp?: { points?: LvpPoint[]; bodyWeightKg?: number; lift?: VBTLift; slug?: string },
): OneRmVelocityEstimate {
  if (!(loadKg > 0) || !(mcvMps > 0)) return { oneRmKg: 0, pct1Rm: 0, method: 'NONE', r2: null };
  if (lvp?.points && lvp.points.length >= 2) {
    const reg = fitLoadVelocityRegression(lvp.points);
    if (reg.valid && Math.abs(reg.slope) > 1e-6) {
      const oneRm = (mvtMps - reg.intercept) / reg.slope;
      if (oneRm > loadKg * 0.5 && oneRm < loadKg * 3) {
        return {
          oneRmKg: Math.round(oneRm * 10) / 10,
          pct1Rm: Math.round((loadKg / oneRm) * 1000) / 10,
          method: 'LVP',
          r2: Math.round(reg.r2 * 1000) / 1000,
        };
      }
    }
  }
  const lift = lvp?.lift ?? (lvp?.slug ? vbtLiftForSlug(lvp.slug) : vbtLiftFromMvt(mvtMps));
  const pct = Math.max(0.3, Math.min(1, pctForVelocity(lift, mcvMps)));
  return {
    oneRmKg: Math.round((loadKg / pct) * 10) / 10,
    pct1Rm: Math.round(pct * 1000) / 10,
    method: 'VELOCITY_SINGLE',
    r2: null,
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
