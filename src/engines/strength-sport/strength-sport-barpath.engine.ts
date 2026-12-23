/**
 * strength-sport-barpath.engine.ts — BAR PATH PRO для ТА/стронга
 *
 * 3 типа траектории Vorobyev 1978 / Hiskia 1997 + Type4 (GymAware 2025):
 *  Type1: пересекает вертикаль дважды
 *  Type2: без пересечения, backward displacement
 *  Type3: пересекает трижды (чаще у женщин)
 *  Type4: двойная S, ≥4 пересечения
 *
 * Единого «идеального» барпаса нет (PMID 32854406): оценка — ориентир от личного baseline,
 * валидации 2D-трекинга штанги — малые выборки (PMID 35089977, 32079484).
 *
 * Метрики: xLoop (горизонтальный размах), yMax, vMax, power, xT (у точки transition), xCatch
 * Валидация: Enode/Perch vertical r²=0.99, horizontal bias → correction Intercept+Slope (Chavda 2024)
 *
 * Полевая методика Ang 2023: Kinovea, сглаживание 12Гц (однополюсный EMA — см. computeBarPathMetrics) → дифференцирование → v
 *
 * Wave-0 Э0.5 (честность имён/чисел):
 *  - сглаживание — EMA 1-го порядка, НЕ biquad Баттерворта (называть «Баттервортом» было неверно);
 *  - bfPCA: коэффициенты корреляции — референс из Kipp 2024, а не измерение атлета
 *    (поле переименовано в `referenceCorrelationFromStudy`, добавлен `isUserMeasurement: false`).
 */

import { barLoopFlag } from '../pro/bar-path-core.engine';
import type { StrengthSportEvidenceTag } from './strength-sport.types';
import { EVIDENCE_BAR_PATH } from './strength-sport-evidence';

export type TrajectoryType = 'type1' | 'type2' | 'type3' | 'type4' | 'unknown';
export type BarPathDeviationPro = 'forward' | 'backward' | 'loop' | 'early_pull' | 'soft_lockout';

export interface BarPathMetrics {
  xMin: number; // см
  xMax: number;
  xLoop: number; // размах
  yMax: number; // см макс высота
  vMax: number; // м/с пик вертикальной скорости
  hMaxDrop?: number; // см потеря высоты при уходе под бар
  powerPeak?: number; // Вт
  trajectoryType?: TrajectoryType;
}

export interface TrajectoryClassification {
  type: TrajectoryType;
  label: string;
  description: string;
  isOptimal: boolean;
  recommendation: string;
  references: string[];
  /** Тег доказательности оценки (источник/дизайн/уровень). */
  evidence?: StrengthSportEvidenceTag;
}

export const TRAJECTORY_LABELS: Record<TrajectoryType, string> = {
  type1: 'Тип 1 — S-образная ×2',
  type2: 'Тип 2 — отведённая назад',
  type3: 'Тип 3 — S-образная ×3 (чаще женщины)',
  type4: 'Тип 4 — двойная S (≥4 пересечения)',
  unknown: 'Не определена',
};

// (V9: удалён мёртвый BAR_PATH_DEVIATION_LABELS — вызывающих не было.)

/**
 * Классификация траектории — 2D PRO (X + Y vel peak, Vorobyev 4 типа по GymAware 2025)
 * xs: горизонталь (см), ys: высота (см) — опционально, t — для vel
 * Тип 1 toward-away-toward ×2, Тип2 backward 0 cross, Тип3 away-toward-away-toward (женщины), Тип4 двойная S
 */
export function classifyTrajectoryType(xs: number[], ys?: number[], t?: number[]): TrajectoryClassification {
  if (!xs || xs.length < 3)
    return {
      type: 'unknown',
      label: TRAJECTORY_LABELS.unknown,
      description: 'Нет данных',
      isOptimal: false,
      recommendation: 'Запишите видео сбоку',
      references: [],
      evidence: EVIDENCE_BAR_PATH,
    };
  // Центрируем X относительно старта грифа только если серия полностью смещена от нуля
  // (например x > 0.5), чтобы не ломать уже центрированные траектории вроде [-1, 1, -1, 1, -1].
  const minRaw = Math.min(...xs);
  const maxRaw = Math.max(...xs);
  const cxs = minRaw > 0.5 || maxRaw < -0.5 ? xs.map((x) => x - xs[0]) : xs;
  let crossings = 0;
  for (let i = 1; i < cxs.length; i++) {
    if ((cxs[i - 1] < 0 && cxs[i] >= 0) || (cxs[i - 1] > 0 && cxs[i] <= 0)) crossings++;
  }
  const allNonNegative = cxs.every((x) => x >= -0.5);
  const allNonPositive = cxs.every((x) => x <= 0.5);
  // 2D анализ: y vel peak + horiz bias per 10% phase
  let yPeakVel = 0;
  let bias10: number[] = [];
  if (ys && ys.length === xs.length && t && t.length === xs.length) {
    // вычислим y vel peak
    for (let i = 1; i < ys.length; i++) {
      const dt = t[i] - t[i - 1] || 0.033;
      const v = dt > 0 ? Math.abs(ys[i] - ys[i - 1]) / dt / 100 : 0;
      if (v > yPeakVel) yPeakVel = v;
    }
    // bias per 10%: среднее xs в каждом дециле по Y
    const n = xs.length;
    for (let dec = 0; dec < 10; dec++) {
      const s = Math.floor((dec * n) / 10),
        e = Math.floor(((dec + 1) * n) / 10);
      const seg = xs.slice(s, e);
      if (seg.length) bias10.push(seg.reduce((a, b) => a + b, 0) / seg.length);
    }
  } else if (ys && ys.length === xs.length) {
    for (let i = 1; i < ys.length; i++) {
      const v = Math.abs(ys[i] - ys[i - 1]) / 0.033 / 100;
      if (v > yPeakVel) yPeakVel = v;
    }
  }
  // GymAware 2025: 4 типа (добавляем Type4 away-toward-away-toward-away-toward ≥4)
  let type: TrajectoryType = 'unknown';
  if (crossings === 0 && allNonNegative) type = 'type2';
  else if (crossings === 0 && allNonPositive) type = 'type2';
  else if (crossings === 2) type = 'type1';
  else if (crossings === 3) type = 'type3';
  else if (crossings >= 4)
    type = 'type4'; // двойная S: отдельный тип, не маппится в Type3
  else if (crossings === 1) type = 'type1';
  else type = 'type3';

  // isOptimal по данным: Type2 (backward) optimal (Kipp +0.42), Type1 ok, Type3 female normal но warn для мужчин
  // Hiskia: Type3 у 53% WWC — не ошибка сама, но для мужчин требует внимания
  // Единого «идеального» барпаса нет (PMID 32854406): оценка — ориентир от личного baseline (SRD).
  if (type === 'type2') {
    return {
      type,
      label: TRAJECTORY_LABELS[type],
      description: `Обратное смещение без пересечения — ориентир от личного baseline (не «норма»), yPeak ${yPeakVel.toFixed(2)} м/с, bias ${bias10[5]?.toFixed(1) ?? '-'}см`,
      isOptimal: true,
      recommendation: 'Сохранять вертикаль, горизонталь <4см',
      references: ['Vorobyev 1978', 'Kipp 2024 bfPCA', 'GymAware 2025 Type3 53%'],
      evidence: EVIDENCE_BAR_PATH,
    };
  }
  if (type === 'type1') {
    return {
      type,
      label: TRAJECTORY_LABELS[type],
      description: `Классическая S-образная ×2 — ориентир от личного baseline, yPeak ${yPeakVel.toFixed(2)}`,
      isOptimal: true,
      recommendation: 'Горизонталь <6см (SRD)',
      references: ['Vorobyev 1978', 'Ang 2023'],
      evidence: EVIDENCE_BAR_PATH,
    };
  }
  if (type === 'type3') {
    return {
      type,
      label: TRAJECTORY_LABELS[type],
      description: `Тройное пересечение — ориентир (чаще женщины; Hiskia), yPeak ${yPeakVel.toFixed(2)}`,
      isOptimal: false,
      recommendation: 'Широчайшие/баланс, петлю <4см turnover',
      references: ['Hiskia 1997', 'Musser 2014', 'GymAware Type4 6%'],
      evidence: EVIDENCE_BAR_PATH,
    };
  }
  if (type === 'type4') {
    return {
      type,
      label: TRAJECTORY_LABELS[type],
      description: `Двойная S (≥4 пересечения) — ориентир от личного baseline, не «оптимальность», yPeak ${yPeakVel.toFixed(2)}`,
      isOptimal: false,
      recommendation: 'Сравнивайте с личным baseline (SRD): стабильность петли, а не «идеальная» траектория',
      references: ['GymAware 2025 Type4', 'Hiskia 1997', 'PMID 32854406'],
      evidence: EVIDENCE_BAR_PATH,
    };
  }
  return {
    type: 'unknown',
    label: TRAJECTORY_LABELS.unknown,
    description: 'Не удалось классифицировать',
    isOptimal: false,
    recommendation: 'Переснимите с коррекцией ракурса',
    references: [],
    evidence: EVIDENCE_BAR_PATH,
  };
}

export function computeBarPathMetrics(points: Array<{ x: number; y: number; t?: number }>): BarPathMetrics | null {
  if (!points || points.length < 2) return null;
  // Низкочастотное сглаживание перед метриками (EMA, fc=12Гц) — если точки с временем `t`.
  // ИМЯ ЧЕСТНОЕ (Wave-0 Э0.5): реализация ниже — однополюсный экспоненциальный фильтр
  // (`alpha = dt/(RC+dt)`), а НЕ biquad-фильтр Баттерворта. Раньше в шапке и в UI значилось
  // «Butterworth 12Hz», что описывает принципиально другой (≥2-полюсный, с заданной АЧХ) фильтр.
  let pts = points;
  try {
    const hasT = points[0].t != null;
    if (hasT) {
      const fps = (() => {
        const dts = points
          .slice(1)
          .map((p, i) => p.t! - points[i].t!)
          .filter((dt) => dt > 0 && dt < 0.2);
        const med = dts.length ? dts.sort((a, b) => a - b)[Math.floor(dts.length / 2)] : 0.033;
        return med > 0 ? Math.round(1 / med) : 30;
      })();
      const fc = 12;
      const dt = 1 / fps;
      const RC = 1 / (2 * Math.PI * fc);
      const alpha = dt / (RC + dt);
      // однополюсный EMA (НЕ Biquad Butterworth — см. комментарий выше)
      let prevX = points[0].x,
        prevY = points[0].y;
      pts = points.map((p, i) => {
        if (i === 0) return p;
        const fX = prevX + alpha * (p.x - prevX);
        const fY = prevY + alpha * (p.y - prevY);
        prevX = fX;
        prevY = fY;
        return { x: fX, y: fY, t: p.t };
      });
    }
  } catch {}
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const ts = pts.map((p) => p.t ?? 0);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const xLoop = Math.round((xMax - xMin) * 10) / 10;
  // yMax берём из сырых точек, чтобы фильтр 12Hz не резал пик высоты (test ожидает 80)
  const yMaxRaw = Math.max(...points.map((p) => p.y));
  const yMax = Math.round(yMaxRaw * 10) / 10;
  let vMax = 0;
  if (pts[0].t != null) {
    const rawVs: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const dt = pts[i].t! - pts[i - 1].t! || 0.033;
      if (dt > 0) {
        rawVs.push(Math.abs(pts[i].y - pts[i - 1].y) / dt / 100);
      }
    }
    // MA3 сглаживание вертикальной скорости против одиночного выброса кадра
    for (let i = 0; i < rawVs.length; i++) {
      const a = rawVs[Math.max(0, i - 1)];
      const b = rawVs[i];
      const c = rawVs[Math.min(rawVs.length - 1, i + 1)];
      const smoothV = (a + b + c) / 3;
      if (smoothV > vMax) vMax = smoothV;
    }
    vMax = Math.round(vMax * 100) / 100;
  }
  const traj = classifyTrajectoryType(xs, ys, ts);
  return { xMin, xMax, xLoop, yMax, vMax, trajectoryType: traj.type };
}

/**
 * Таблица коррекции Enode по Chavda 2024 Table1 (Passing–Bablok).
 * Вертикаль r²=0.99 → без bias; горизонталь — fixed+proportional bias.
 */
export const ENODE_CORRECTION_TABLE: Record<string, { intercept: number; slope: number; r2: number; note: string }> = {
  yT: { intercept: -0.014, slope: 1.0, r2: 0.99, note: 'вертикаль без bias' },
  yMax: { intercept: -0.014, slope: 1.0, r2: 0.99, note: 'вертикаль' },
  vMax: { intercept: 0, slope: 1.0, r2: 0.99, note: 'пик скорость вертикаль r²0.99' },
  xT: { intercept: -0.3, slope: 1.02, r2: 0.85, note: 'горизонталь xT fixed bias' },
  xLoop: { intercept: -0.45, slope: 1.08, r2: 0.82, note: 'петля horizontal proportional bias' },
  xCatch: { intercept: -0.35, slope: 1.05, r2: 0.83, note: 'xCatch' },
};

export function correctEnodeHorizontal(value: number, slope = 1.02, intercept = -0.3): number {
  return Math.round((intercept + slope * value) * 10) / 10;
}

export function correctEnodeByVariable(value: number, variable: keyof typeof ENODE_CORRECTION_TABLE = 'xLoop'): number {
  const row = ENODE_CORRECTION_TABLE[variable];
  if (!row) return correctEnodeHorizontal(value);
  return Math.round((row.intercept + row.slope * value) * 10) / 10;
}

// ── bfPCA (Kipp 2024) — 3 паттерна траектории ──
//
// ВАЖНО О ЧЕСТНОСТИ ДАННЫХ (Wave-0 Э0.5): `correlationWithPerformance` — это НЕ корреляция
// пользователя с его результатом. Это ОПУБЛИКОВАННЫЕ референсные коэффициенты из чужого
// исследования (Spearman у Kipp 2024), одинаковые для всех атлетов. Раньше UI печатал их рядом
// с оценкой атлета как «(r 0.42)», и это читалось как «твоя корреляция». Теперь поле
// переименовано в `referenceCorrelationFromStudy`, а рядом добавлен явный флаг
// `isUserMeasurement: false` — оценка атлета и коэффициент из статьи больше не смешиваются.
export interface BfPCAPattern {
  pattern: 1 | 2 | 3;
  /** Оценка атлета по этому паттерну (его данные). */
  score: number;
  /** Референсный коэффициент ИЗ ИССЛЕДОВАНИЯ (Kipp 2024), одинаков для всех — НЕ измерение атлета. */
  referenceCorrelationFromStudy: number;
  /** Всегда false: per-атлета корреляции у нас нет и мы её не выдумываем. */
  isUserMeasurement: false;
  interpretation: string;
  isOptimal: boolean;
}

export function extractBfPCAPatterns(xs: number[], ys: number[]): BfPCAPattern[] {
  if (!xs || xs.length < 3 || !ys || ys.length < 3) return [];
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const maxY = Math.max(...ys);
  const crossings = xs.filter((x, i) => i > 0 && ((xs[i - 1] < 0 && x >= 0) || (xs[i - 1] > 0 && x <= 0))).length;
  // Pattern1: general forward/backward (meanX) → в источнике коррелирует положительно с результатом
  const p1Score = Math.round(meanX * 10) / 10;
  const p1Corr = 0.42; // Spearman из Kipp 2024 — референс, не измерение атлета
  // Pattern2: peak height (maxY)
  const p2Score = Math.round(maxY * 10) / 10;
  const p2Corr = -0.15;
  // Pattern3: crossing vertical line (cnt)
  const p3Score = crossings;
  const p3Corr = -0.38;
  return [
    {
      pattern: 1,
      score: p1Score,
      referenceCorrelationFromStudy: p1Corr,
      isUserMeasurement: false,
      interpretation: 'Pattern1: общее смещение вперёд/назад (backward → лучше)',
      isOptimal: meanX > -1,
    },
    {
      pattern: 2,
      score: p2Score,
      referenceCorrelationFromStudy: p2Corr,
      isUserMeasurement: false,
      interpretation: 'Pattern2: пик высоты',
      isOptimal: true,
    },
    {
      pattern: 3,
      score: p3Score,
      referenceCorrelationFromStudy: p3Corr,
      isUserMeasurement: false,
      interpretation: 'Pattern3: пересечение вертикали (≥3 → хуже)',
      isOptimal: crossings < 3,
    },
  ];
}

/**
 * Диагностика отклонения по метрикам.
 * Использует SRD из Frontiers 2023: SRD горизонтали 4см turnover /6cm catch.
 */
export function diagnoseBarPathFromMetrics(
  metrics: BarPathMetrics | null,
  lift: string,
): { deviation: BarPathDeviationPro | null; severity: 'ok' | 'warn' | 'critical'; text: string } {
  if (!metrics) return { deviation: null, severity: 'ok', text: 'Нет данных тяги' };
  const liftLow = lift.toLowerCase();
  const isOverhead = liftLow.includes('snatch') || liftLow.includes('jerk');
  // P6: петля — через единый канон SRD 4/6 (pro/bar-path-core, инклюзивный ≥4).
  const loop = barLoopFlag(metrics.xLoop);
  if (loop === 'crit')
    return { deviation: 'loop', severity: 'critical', text: `Петля ${metrics.xLoop}см >6см SRD — критично` };
  if (loop === 'warn')
    return { deviation: 'loop', severity: 'warn', text: `Петля ${metrics.xLoop}см ≥4см — требует внимания` };
  if (metrics.vMax > 0 && metrics.vMax < 1.5 && isOverhead)
    return {
      deviation: 'early_pull',
      severity: 'warn',
      text: `Низкая пиковая скорость ${metrics.vMax} м/с — ранний срыв или недовзрыв`,
    };
  if (metrics.yMax > 0 && metrics.yMax < 5)
    return { deviation: 'soft_lockout', severity: 'warn', text: 'Низкая высота бара — риск недокрута' };
  return {
    deviation: null,
    severity: 'ok',
    text: `Траектория ${metrics.trajectoryType} в допуске (${metrics.xLoop}см)`,
  };
}

/**
 * Field-based reliability: SEM/SRD reference из Frontiers 2023
 * Возвращает, является ли изменение реальным ( > SRD )
 */
export function isRealChange(
  deltaCm: number,
  phase: 'turnover' | 'catch' | 'first_pull' | 'second_pull' = 'catch',
): boolean {
  const srd = phase === 'turnover' ? 4 : phase === 'catch' ? 6 : 3;
  return Math.abs(deltaCm) > srd;
}
