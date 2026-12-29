/**
 * strength-profile.engine.ts — L-S1 / L-S6: профиль силы (Strength Score, Symmetry, Weak Points, структурные соотношения).
 *
 * Честность методики:
 * - Strength Score — среднее процентилей встроенных нормативов приложения (`getStrengthPercentile`)
 *   по движениям с заданным 1ПМ; внешние нормы не выдумываются.
 * - Классификация — `classifyByDots` по DOTS (BVDK 2019), только при ненулевом тотале.
 * - Symmetry — 100 минус штрафы `analyzeRatios` (10 за замечание, только при наличии данных
 *   для соответствующего соотношения) и left/right асимметрии (1 балл за 1%, максимум 40).
 * - Соотношения и пороги — только из `analyzeRatios`, без добавления новых «норм».
 *
 * @module strength-profile-engine
 */

import {
  analyzeRatios,
  calculateRatios,
  getStrengthLevel,
  getStrengthPercentile,
  type PerformanceRatios,
} from '../performance-analytics.engine';
import { classifyByDots, dotsScore, ipfGLPoints, wilksScore } from '../pro/relative-strength.engine';
import { PL_CORRECTION_EXERCISES } from '../pro/pl-correction-exercises';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface StrengthProfileInput {
  sex: 'male' | 'female';
  bw: number;
  squat: number;
  bench: number;
  dead: number;
  ohp: number;
  leftRight?: { exercise: string; left: number; right: number }[];
}
export interface StrengthScorePart {
  exercise: string;
  oneRM: number;
  percentile: number;
  level: string;
}
export interface WeakPoint {
  exercise: string;
  reason: string;
  deficitPct: number | null;
  fixes: string[];
}
export interface StructuralRatio {
  id: string;
  label: string;
  valuePct: number;
  targetRange: [number, number];
  status: 'ok' | 'low' | 'high';
  note: string;
}
export interface StrengthProfileResult {
  hasData: boolean;
  score: number | null;
  classLabel: string;
  symmetry: number | null;
  parts: StrengthScorePart[];
  weakPoints: WeakPoint[];
  ratios: StructuralRatio[];
  total: number;
  dots: number;
  wilks: number;
  ipfgl: number;
  methodology: string;
  sources: string[];
  disclaimer: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// Constants
// Пороги соотношений (55–80 / 65–85 и т.д.) берутся из analyzeRatios, а
// WEAK_PERCENTILE_THRESHOLD / RATIO_ISSUE_PENALTY / LEFT_RIGHT_PENALTY_MAX /
// MAX_* — эвристики скоринга и приоритизации этого движка (не медицинские
// нормы и не внешние нормативы); в дисклеймере результата это указано.
// ═══════════════════════════════════════════════════════════════════════════

const DISCLAIMER = 'Ориентационная оценка, не диагноз и не медицинская норма.';

const WEAK_PERCENTILE_THRESHOLD = 35;
const RATIO_ISSUE_PENALTY = 10;
const LEFT_RIGHT_PENALTY_MAX = 40;
const MAX_WEAK_POINTS = 4;
const MAX_CORRECTION_FIXES = 3;

const LIFT_ORDER = ['squat', 'bench', 'deadlift', 'overhead_press'] as const;

const EXERCISE_LABELS: Record<string, string> = {
  squat: 'Присед',
  bench: 'Жим лёжа',
  deadlift: 'Становая тяга',
  overhead_press: 'Жим стоя',
};

const LEVEL_RU: Record<string, string> = {
  untrained: 'начинающий',
  novice: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  elite: 'элита',
  world_class: 'мировой класс',
};

/** Ключевые слова рекомендаций analyzeRatios для конкретного движения. */
const ANALYSIS_FIX_KEYWORDS: Record<string, string[]> = {
  squat: ['присед', 'front squat'],
  bench: ['частоту жима', 'трицепс'],
  deadlift: ['тяга — слабое', 'deadlift'],
  overhead_press: ['плеча', 'face pulls'],
};

/** Ключевые слова PL_CORRECTION_EXERCISES (по названию) для конкретного движения. */
const CORRECTION_KEYWORDS: Record<string, string[]> = {
  squat: ['присед'],
  bench: ['дожим', 'жим гантелей'],
  deadlift: ['тяга'],
  overhead_press: ['армейский жим'],
};

const SOURCES = [
  'DOTS (BVDK 2019)',
  'Wilks (1994)',
  'IPF GL (2020)',
  'getStrengthPercentile: нормативы приложения',
  'analyzeRatios: пороги соотношений приложения',
];

const METHODOLOGY = [
  'Strength Score — среднее процентилей встроенных нормативов приложения (getStrengthPercentile) по движениям с заданным 1ПМ, округлено 0–100; процентиль ограничен 0–100.',
  'Классификация — classifyByDots по DOTS (BVDK 2019), только при ненулевом тотале (присед + жим + тяга).',
  'Symmetry = 100 − 10 за каждое замечание analyzeRatios (только когда для соотношения есть данные) − процент асимметрии left/right (1 балл за 1%, не более 40); при отсутствии данных — null.',
  'Соотношения и пороги — из analyzeRatios без добавления новых норм: squatToDeadlift 65–85, benchToSquat 55–80, pushPullRatio >65 — высокий; overheadToBench в analyzeRatios не нормируется и здесь не оценивается.',
].join(' ');

// ═══════════════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════════════

function positiveOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

interface CleanLeftRight {
  exercise: string;
  left: number;
  right: number;
  deviationPct: number;
}

function cleanLeftRight(entries: StrengthProfileInput['leftRight']): CleanLeftRight[] {
  if (!Array.isArray(entries)) return [];
  const out: CleanLeftRight[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const left = positiveOrZero(entry.left);
    const right = positiveOrZero(entry.right);
    if (left <= 0 || right <= 0) continue;
    const deviationPct = (Math.abs(left - right) / Math.max(left, right)) * 100;
    if (!Number.isFinite(deviationPct)) continue;
    out.push({
      exercise: typeof entry.exercise === 'string' ? entry.exercise : '',
      left,
      right,
      deviationPct,
    });
  }
  return out;
}

function matchesAny(text: string, keywords: string[]): boolean {
  return keywords.some((k) => text.includes(k));
}

function ratioStatus(valuePct: number, min: number, max: number): 'ok' | 'low' | 'high' {
  if (valuePct < min) return 'low';
  if (valuePct > max) return 'high';
  return 'ok';
}

function issueHasData(issue: string, lifts: { squat: number; bench: number; dead: number; ohp: number }): boolean {
  if (issue.includes('Жим')) return lifts.bench > 0 && lifts.squat > 0;
  if (issue.includes('Push')) return lifts.dead > 0 && (lifts.bench > 0 || lifts.ohp > 0);
  if (issue.includes('Присед')) return lifts.squat > 0 && lifts.dead > 0;
  return true;
}

function buildRatios(
  raw: PerformanceRatios,
  lifts: { squat: number; bench: number; dead: number; ohp: number },
): StructuralRatio[] {
  const out: StructuralRatio[] = [];

  {
    const valuePct = raw.squatToDeadlift;
    const has = lifts.squat > 0 && lifts.dead > 0;
    const status = ratioStatus(valuePct, 65, 85);
    out.push({
      id: 'squatToDeadlift',
      label: 'Присед / тяга',
      valuePct,
      targetRange: [65, 85],
      status,
      note: !has
        ? 'Недостаточно данных: нужны присед и тяга (analyzeRatios: 65–85%).'
        : status === 'low'
          ? 'Присед отстаёт от тяги (analyzeRatios: <65%).'
          : status === 'high'
            ? 'Присед близок к тяге или опережает её (analyzeRatios: >85%) — проверьте тягу.'
            : 'В пределах ориентира analyzeRatios (65–85%).',
    });
  }

  {
    const valuePct = raw.benchToSquat;
    const has = lifts.bench > 0 && lifts.squat > 0;
    const status = ratioStatus(valuePct, 55, 80);
    out.push({
      id: 'benchToSquat',
      label: 'Жим / присед',
      valuePct,
      targetRange: [55, 80],
      status,
      note: !has
        ? 'Недостаточно данных: нужны жим и присед (analyzeRatios: 55–80%).'
        : status === 'low'
          ? 'Жим отстаёт от приседа (analyzeRatios: <55%).'
          : status === 'high'
            ? 'Жим непропорционально силён (analyzeRatios: >80%) — проверьте глубину приседа.'
            : 'В пределах ориентира analyzeRatios (55–80%).',
    });
  }

  {
    const valuePct = raw.pushPullRatio;
    const has = lifts.dead > 0 && (lifts.bench > 0 || lifts.ohp > 0);
    const status = valuePct > 65 ? 'high' : 'ok';
    out.push({
      id: 'pushPullRatio',
      label: 'Push / Pull (жим + жим стоя к тяге)',
      valuePct,
      targetRange: [0, 65],
      status,
      note: !has
        ? 'Недостаточно данных: нужны тяга и хотя бы один жим (analyzeRatios: верхняя граница 65%).'
        : status === 'high'
          ? 'Push (жим + жим стоя) доминирует над Pull (analyzeRatios: >65%).'
          : 'В пределах ориентира analyzeRatios (≤65%); нижняя граница в analyzeRatios не задана.',
    });
  }

  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Public API
// ═══════════════════════════════════════════════════════════════════════════

export function buildStrengthProfile(input: StrengthProfileInput): StrengthProfileResult {
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const bw = positiveOrZero(input.bw);
  const squat = positiveOrZero(input.squat);
  const bench = positiveOrZero(input.bench);
  const dead = positiveOrZero(input.dead);
  const ohp = positiveOrZero(input.ohp);
  const leftRight = cleanLeftRight(input.leftRight);
  const lifts = { squat, bench, dead, ohp };

  const liftValues: Array<{ exercise: string; oneRM: number }> = [
    { exercise: 'squat', oneRM: squat },
    { exercise: 'bench', oneRM: bench },
    { exercise: 'deadlift', oneRM: dead },
    { exercise: 'overhead_press', oneRM: ohp },
  ];

  const parts: StrengthScorePart[] = [];
  for (const lift of liftValues) {
    if (lift.oneRM <= 0) continue;
    const rawPercentile = getStrengthPercentile(lift.exercise, bw, lift.oneRM, sex);
    const percentile = Math.max(0, Math.min(100, Number.isFinite(rawPercentile) ? rawPercentile : 0));
    parts.push({
      exercise: lift.exercise,
      oneRM: lift.oneRM,
      percentile,
      level: getStrengthLevel(lift.exercise, bw, lift.oneRM, sex),
    });
  }

  const score =
    parts.length > 0
      ? Math.max(0, Math.min(100, Math.round(parts.reduce((sum, p) => sum + p.percentile, 0) / parts.length)))
      : null;

  const total = squat + bench + dead;
  const dots = dotsScore(total, bw, sex);
  const wilks = wilksScore(total, bw, sex);
  const ipfgl = ipfGLPoints(total, bw, sex);
  const classLabel = total > 0 ? classifyByDots(dots).label : '—';

  const rawRatios = calculateRatios(squat, bench, dead, ohp);
  const ratios = buildRatios(rawRatios, lifts);

  // Замечания analyzeRatios учитываем только для соотношений, у которых есть исходные данные,
  // чтобы отсутствие, например, тяги не превращалось в ложное «слабое звено».
  const issues = total > 0 ? analyzeRatios(rawRatios).filter((issue) => issueHasData(issue.issue, lifts)) : [];

  const lrPenalty =
    leftRight.length > 0
      ? Math.min(
          LEFT_RIGHT_PENALTY_MAX,
          leftRight.reduce((sum, e) => sum + e.deviationPct, 0),
        )
      : 0;

  let symmetry: number | null = null;
  if (total > 0 || leftRight.length > 0) {
    symmetry = Math.max(0, Math.min(100, Math.round(100 - issues.length * RATIO_ISSUE_PENALTY - lrPenalty)));
  }

  const weakPoints: WeakPoint[] = parts
    .filter((p) => p.percentile <= WEAK_PERCENTILE_THRESHOLD)
    .sort(
      (a, b) =>
        a.percentile - b.percentile ||
        LIFT_ORDER.indexOf(a.exercise as (typeof LIFT_ORDER)[number]) -
          LIFT_ORDER.indexOf(b.exercise as (typeof LIFT_ORDER)[number]),
    )
    .slice(0, MAX_WEAK_POINTS)
    .map((part) => {
      const fixes: string[] = [];
      const seen = new Set<string>();
      const addFix = (text: string) => {
        const clean = text.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          fixes.push(clean);
        }
      };

      for (const issue of issues) {
        if (matchesAny(issue.recommendation.toLowerCase(), ANALYSIS_FIX_KEYWORDS[part.exercise] ?? [])) {
          addFix(issue.recommendation);
        }
      }

      let correctionCount = 0;
      for (const correction of PL_CORRECTION_EXERCISES) {
        if (correctionCount >= MAX_CORRECTION_FIXES) break;
        if (matchesAny(correction.name.toLowerCase(), CORRECTION_KEYWORDS[part.exercise] ?? [])) {
          if (!seen.has(correction.name)) {
            addFix(correction.name);
            correctionCount++;
          }
        }
      }

      if (fixes.length === 0) {
        addFix(
          `Ориентир по нормативам приложения: процентиль ${part.percentile} ` +
            `(уровень «${LEVEL_RU[part.level] ?? part.level}»). ` +
            `Прогрессируйте «${EXERCISE_LABELS[part.exercise] ?? part.exercise}» и пересчитайте профиль.`,
        );
      }

      const deficitPct = 50 - part.percentile > 0 ? 50 - part.percentile : null;
      return {
        exercise: part.exercise,
        reason:
          `Процентиль ${part.percentile} из 100 по нормативам приложения ` +
          `(уровень «${LEVEL_RU[part.level] ?? part.level}») — не выше порога ${WEAK_PERCENTILE_THRESHOLD}.`,
        deficitPct,
        fixes,
      };
    });

  return {
    hasData: parts.length > 0 || leftRight.length > 0,
    score,
    classLabel,
    symmetry,
    parts,
    weakPoints,
    ratios,
    total,
    dots,
    wilks,
    ipfgl,
    methodology: METHODOLOGY,
    sources: SOURCES,
    disclaimer: DISCLAIMER,
  };
}
