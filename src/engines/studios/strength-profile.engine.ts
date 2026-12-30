/**
 * strength-profile.engine.ts — L-S1 / L-S6: профиль силы (Strength Score, Symmetry, Weak Points, структурные соотношения).
 *
 * Честность методики:
 * - Strength Score — среднее процентилей встроенных нормативов приложения (`getStrengthPercentile`)
 *   по движениям с заданным 1ПМ; внешние нормы не выдумываются.
 * - Дополнительные лифты (до 10 сверх 4 базовых, всего до 14; id из каталога упражнений): норматив
 *   `getStrengthPercentile` в приложении есть только для приседа, жима, тяги и жима стоя, поэтому
 *   доп. лифты показываются справочно (1ПМ, ×BW) и НЕ входят в Strength Score, классификацию и
 *   weak points — «нет норматива — не входит в счёт» (hasStandard=false).
 * - Паттерны (squat/hinge/push/pull/accessory): score — среднее процентилей движений паттерна
 *   с нормативом (0–100), только по доступным лифтам; relativeStrength — среднее 1ПМ/вес тела
 *   (×BW, `liftRelativeStrength`) справочно и в score не входит.
 * - Классификация — `classifyByDots` по DOTS (BVDK 2019), только при ненулевом тотале.
 * - Symmetry — 100 минус штрафы `analyzeRatios` (10 за замечание, только при наличии данных
 *   для соответствующего соотношения) и left/right асимметрии (1 балл за 1%, максимум 40).
 * - Соотношения и пороги — только из `analyzeRatios`, без добавления новых «норм».
 * - Ориентир по идее — SymmetricStrength (бенчмарк фич, docs/PROVENANCE-TRAINING-STUDIOS.md):
 *   общий балл, паттерны, weak points; чужие пороги/нормы не заимствованы.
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
import {
  classifyByDots,
  dotsScore,
  ipfGLPoints,
  liftRelativeStrength,
  wilksScore,
} from '../pro/relative-strength.engine';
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
  /**
   * Дополнительные лифты сверх 4 базовых: id каталога упражнений → 1ПМ, кг (или массив).
   * До 10 штук (вместе с базовыми — до 14). Без норматива приложения в Score не входят.
   */
  extras?: Record<string, number> | Array<{ exercise: string; oneRM: number }>;
  leftRight?: { exercise: string; left: number; right: number }[];
}

/** Паттерны движения для полос/радара (фиксированный порядок вывода). */
export type StrengthPattern = 'squat' | 'hinge' | 'push' | 'pull' | 'accessory';

export interface PatternLift {
  exercise: string;
  label: string;
}

export interface PatternScore {
  pattern: StrengthPattern;
  label: string;
  /** Средний процентиль движений паттерна с нормативом приложения (0–100); null — норматива нет. */
  score: number | null;
  /** Доступные движения паттерна (1ПМ > 0). */
  lifts: PatternLift[];
  /** id движений с нормативом, вошедших в score. */
  scoredLifts: string[];
  /** id движений без норматива приложения (в score не входят). */
  unscoredLifts: string[];
  /** Среднее 1ПМ / вес тела (×BW) по доступным движениям — справочно (`liftRelativeStrength`). */
  relativeStrength: number | null;
}

export interface ExtraLiftPart {
  /** id упражнения из каталога (src/core/exercise-catalog.ts). */
  exercise: string;
  label: string;
  oneRM: number;
  pattern: StrengthPattern;
  patternLabel: string;
  /** Есть ли норматив приложения (`getStrengthPercentile`); у доп. лифтов каталога его нет. */
  hasStandard: boolean;
  percentile: number | null;
  level: string | null;
  /** 1ПМ / вес тела (×BW), `liftRelativeStrength`; 0 при невалидном весе тела. */
  relativeStrength: number;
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
  extraLifts: ExtraLiftPart[];
  patternScores: PatternScore[];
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
/** 4 базовых + 10 дополнительных = 14 лифтов всего (ориентир SymmetricStrength). */
const MAX_EXTRA_LIFTS = 10;

const LIFT_ORDER = ['squat', 'bench', 'deadlift', 'overhead_press'] as const;

const PATTERN_ORDER: readonly StrengthPattern[] = ['squat', 'hinge', 'push', 'pull', 'accessory'];

const PATTERN_LABELS: Record<StrengthPattern, string> = {
  squat: 'Присед',
  hinge: 'Задняя цепь',
  push: 'Жим',
  pull: 'Тяга (pull)',
  accessory: 'Аксессуары',
};

/** Паттерн базовых лифтов (у них есть нормативы `getStrengthPercentile`). */
const CORE_LIFT_PATTERN: Record<string, StrengthPattern> = {
  squat: 'squat',
  bench: 'push',
  deadlift: 'hinge',
  overhead_press: 'push',
};

interface ExtraLiftDef {
  id: string;
  label: string;
  pattern: StrengthPattern;
  aliases: string[];
  /** Подстроки-исключения: например, отжимания на брусьях «трицепсовым стилем» — не грудной вариант. */
  exclude?: string[];
}

/**
 * Дополнительные лифты (10 сверх 4 базовых = 14). id — из каталога упражнений
 * (src/core/exercise-catalog.ts). Норматив приложения (`getStrengthPercentile`)
 * для них не задан, поэтому в Strength Score / weak points они не входят.
 * hip_thrust в каталоге помечен `glute_squat`, но по биомеханике это разгибание
 * бедра — паттерн hinge.
 */
const EXTRA_LIFT_DEFS: readonly ExtraLiftDef[] = [
  {
    id: 'pullup',
    label: 'Подтягивания',
    pattern: 'pull',
    aliases: ['pullup', 'pull_up', 'pull-up', 'подтягивания', 'подтягивания (прямой хват)'],
  },
  {
    id: 'row_bar',
    label: 'Тяга штанги в наклоне',
    pattern: 'pull',
    aliases: ['row_bar', 'row', 'barbell row', 'тяга штанги в наклоне', 'тяга штанги', 'тяга в наклоне'],
  },
  {
    id: 'dips_chest',
    label: 'Отжимания на брусьях (грудь)',
    pattern: 'push',
    aliases: ['dips_chest', 'dip', 'dips', 'отжимания на брусьях', 'отжимания на брусьях (грудной стиль)', 'брусья'],
    exclude: ['трицепс', 'tricep'],
  },
  {
    id: 'front_squat',
    label: 'Фронтальные приседания',
    pattern: 'squat',
    aliases: ['front_squat', 'front squat', 'фронтальные приседания', 'фронтальный присед'],
  },
  {
    id: 'rdl',
    label: 'Румынская тяга',
    pattern: 'hinge',
    aliases: ['rdl', 'romanian deadlift', 'румынская тяга'],
  },
  {
    id: 'hip_thrust',
    label: 'Ягодичный мост со штангой',
    pattern: 'hinge',
    aliases: ['hip_thrust', 'hip thrust', 'ягодичный мост', 'ягодичный мост со штангой'],
  },
  {
    id: 'lateral_raise',
    label: 'Махи гантелями в стороны',
    pattern: 'accessory',
    aliases: ['lateral_raise', 'lateral raise', 'махи гантелями в стороны', 'махи в стороны'],
  },
  {
    id: 'curl_bar',
    label: 'Подъём штанги на бицепс',
    pattern: 'accessory',
    aliases: ['curl_bar', 'biceps_curl', 'biceps curl', 'подъём штанги на бицепс', 'подъем штанги на бицепс'],
  },
  {
    id: 'overhead_tricep_ext',
    label: 'Разгибания из-за головы в блоке',
    pattern: 'accessory',
    aliases: [
      'overhead_tricep_ext',
      'triceps_ext',
      'triceps extension',
      'разгибания из-за головы',
      'разгибания из-за головы в блоке',
    ],
  },
  {
    // В список 14 лифтов входит только стоя; сидя (каталог `calf_raise_seated`) — другое
    // движение и не должно подписываться как «стоя» (`exclude` → resolveExtraLiftId = null).
    id: 'calf_raise',
    label: 'Подъёмы на носки стоя',
    pattern: 'accessory',
    aliases: [
      'calf_raise',
      'calf raise',
      'подъёмы на носки',
      'подъемы на носки',
      'подъёмы на носки стоя',
      'подъемы на носки стоя',
    ],
    exclude: ['сидя', 'seated'],
  },
];

function normalizeLiftKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

const EXTRA_LIFT_BY_ALIAS: ReadonlyMap<string, ExtraLiftDef> = (() => {
  const map = new Map<string, ExtraLiftDef>();
  for (const def of EXTRA_LIFT_DEFS) {
    for (const alias of [def.id, def.label, ...def.aliases]) {
      const key = normalizeLiftKey(alias);
      if (key && !map.has(key)) map.set(key, def);
    }
  }
  return map;
})();

/** Минимальная длина алиаса для поиска по подстроке (например, «тяга штанги в наклоне»). */
const ALIAS_SUBSTRING_MIN_LEN = 6;

/**
 * Канонический id дополнительного лифта по id/названию из каталога или алиасу.
 * Точное совпадение → подстрока алиаса длиной ≥ 6 символов; иначе null.
 */
export function resolveExtraLiftId(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const key = normalizeLiftKey(raw);
  if (!key) return null;
  const exact = EXTRA_LIFT_BY_ALIAS.get(key);
  if (exact) return exact.id;
  for (const def of EXTRA_LIFT_DEFS) {
    if (def.exclude?.some((ex) => key.includes(normalizeLiftKey(ex)))) continue;
    for (const alias of def.aliases) {
      const norm = normalizeLiftKey(alias);
      if (norm.length >= ALIAS_SUBSTRING_MIN_LEN && key.includes(norm)) return def.id;
    }
  }
  return null;
}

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
  'liftRelativeStrength: относительная сила ×BW (relative-strength.engine)',
  'src/core/exercise-catalog.ts: id дополнительных лифтов',
];

const METHODOLOGY = [
  'Strength Score — среднее процентилей встроенных нормативов приложения (getStrengthPercentile) по движениям с заданным 1ПМ, округлено 0–100; процентиль ограничен 0–100.',
  'Дополнительные лифты (до 10 сверх 4 базовых, всего до 14; id из каталога упражнений) показываются справочно (1ПМ, ×BW): норматив getStrengthPercentile в приложении есть только для приседа, жима, тяги и жима стоя, поэтому доп. лифты не входят в Strength Score, классификацию и weak points — «нет норматива — не входит в счёт» (hasStandard=false).',
  'Паттерны (squat/hinge/push/pull/accessory): score — среднее процентилей движений паттерна с нормативом (0–100), только по доступным лифтам (при отсутствии норматива — null); relativeStrength — среднее 1ПМ/вес тела (×BW, liftRelativeStrength) справочно и в score не входит.',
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

/** Нормализует доп. лифты (record или массив): канонический id → 1ПМ > 0, не более 10. */
function normalizeExtraLifts(input: StrengthProfileInput['extras']): Map<string, number> {
  const values = new Map<string, number>();
  if (!input) return values;
  const entries: Array<[string, number]> = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (!item || typeof item !== 'object') continue;
      entries.push([typeof item.exercise === 'string' ? item.exercise : '', item.oneRM]);
    }
  } else if (typeof input === 'object') {
    for (const [key, value] of Object.entries(input)) entries.push([key, value]);
  }
  for (const [rawKey, rawValue] of entries) {
    const id = resolveExtraLiftId(rawKey);
    if (!id) continue;
    const oneRM = positiveOrZero(rawValue);
    if (oneRM <= 0) continue;
    if (!values.has(id) && values.size >= MAX_EXTRA_LIFTS) continue;
    values.set(id, Math.max(values.get(id) ?? 0, oneRM));
  }
  return values;
}

interface PatternAccumulator {
  lifts: PatternLift[];
  scoredLifts: string[];
  unscoredLifts: string[];
  percentiles: number[];
  relative: number[];
}

function accumulatePattern(
  acc: Map<StrengthPattern, PatternAccumulator>,
  pattern: StrengthPattern,
  lift: PatternLift,
  percentile: number | null,
  relativeStrength: number | null,
): void {
  let bucket = acc.get(pattern);
  if (!bucket) {
    bucket = { lifts: [], scoredLifts: [], unscoredLifts: [], percentiles: [], relative: [] };
    acc.set(pattern, bucket);
  }
  bucket.lifts.push(lift);
  if (percentile != null) {
    bucket.percentiles.push(percentile);
    bucket.scoredLifts.push(lift.exercise);
  } else {
    bucket.unscoredLifts.push(lift.exercise);
  }
  if (relativeStrength != null) bucket.relative.push(relativeStrength);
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

  // Доп. лифты: только справочно (1ПМ, ×BW). Норматива getStrengthPercentile для них нет,
  // поэтому в parts/score/weakPoints они не попадают (hasStandard=false).
  const extraValues = normalizeExtraLifts(input.extras);
  const extraLifts: ExtraLiftPart[] = [];
  for (const def of EXTRA_LIFT_DEFS) {
    const oneRM = extraValues.get(def.id);
    if (!oneRM) continue;
    extraLifts.push({
      exercise: def.id,
      label: def.label,
      oneRM,
      pattern: def.pattern,
      patternLabel: PATTERN_LABELS[def.pattern],
      hasStandard: false,
      percentile: null,
      level: null,
      relativeStrength: bw > 0 ? liftRelativeStrength(oneRM, bw) : 0,
    });
  }

  // Паттерны: score — среднее процентилей движений с нормативом; relativeStrength — среднее ×BW
  // справочно. Паттерн добавляется только при наличии доступных движений (1ПМ > 0).
  const patternAcc = new Map<StrengthPattern, PatternAccumulator>();
  for (const part of parts) {
    accumulatePattern(
      patternAcc,
      CORE_LIFT_PATTERN[part.exercise] ?? 'accessory',
      { exercise: part.exercise, label: EXERCISE_LABELS[part.exercise] ?? part.exercise },
      part.percentile,
      bw > 0 ? liftRelativeStrength(part.oneRM, bw) : null,
    );
  }
  for (const extra of extraLifts) {
    accumulatePattern(
      patternAcc,
      extra.pattern,
      { exercise: extra.exercise, label: extra.label },
      extra.hasStandard ? extra.percentile : null,
      bw > 0 ? extra.relativeStrength : null,
    );
  }
  const patternScores: PatternScore[] = [];
  for (const pattern of PATTERN_ORDER) {
    const bucket = patternAcc.get(pattern);
    if (!bucket || bucket.lifts.length === 0) continue;
    const score =
      bucket.percentiles.length > 0
        ? Math.max(
            0,
            Math.min(100, Math.round(bucket.percentiles.reduce((sum, p) => sum + p, 0) / bucket.percentiles.length)),
          )
        : null;
    const relativeStrength =
      bucket.relative.length > 0
        ? Math.round((bucket.relative.reduce((sum, v) => sum + v, 0) / bucket.relative.length) * 100) / 100
        : null;
    patternScores.push({
      pattern,
      label: PATTERN_LABELS[pattern],
      score,
      lifts: bucket.lifts,
      scoredLifts: bucket.scoredLifts,
      unscoredLifts: bucket.unscoredLifts,
      relativeStrength,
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
    hasData: parts.length > 0 || leftRight.length > 0 || extraLifts.length > 0,
    score,
    classLabel,
    symmetry,
    parts,
    extraLifts,
    patternScores,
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
