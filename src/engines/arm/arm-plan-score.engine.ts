/**
 * arm-plan-score.engine.ts — 0–100 оценка качества/безопасности ARM-плана
 * + недельная сводка (паритет с BB quality/safety, но только на ARM-движках).
 *
 * Никаких новых медицинских порогов:
 *  - безопасность/валидация — `validateArmPlan`: blocked/errors/MRV-overflow → 0;
 *  - объём — `validation.mrvOverflow` + MEV-предупреждения валидатора;
 *  - сухожилия — `armTendonBudgetFor` + лимит уровня (`tendonWeeklyLimit`);
 *  - боковое давление — `validation.humerusWarnings` + `calcArmMetrics.sidePressureLoad`
 *    (cap 9 и первые 4 нед ≤6 из `checkHumerusGuard`);
 *  - стол — `calcArmMetrics.tableSessionShare` (порог ≥30% из validator/report);
 *  - баланс/покрытие — `auditArmPlan` (ARM_WEAK_POINTS) + `validation.balanceWarnings`;
 *  - структура — `deloadEnforcement` (каденс 4 / 50+ — 3), тест-неделя (`planArmTestWeeks`)
 *    и тейпер/пик при цели `peaking`;
 *  - ACWR — `armAcwrZoneFor` (только если передан; без данных — без штрафа);
 *  - сводка/предупреждения — `buildArmReport`, грейды — `QUALITY_GRADE_THRESHOLDS`.
 *
 * Веса и баллы подшкал — практика/эвристика репозитория, НЕ медицинская норма
 * и не замена валидатору/врачу. Чистый детерминированный модуль: без Date /
 * Math.random / storage / UI. Пустой/битый план → 0/weak + warning, без throw.
 */
import { ARM_MUSCLE_RU, type ArmPlan, type ArmReport, type ArmValidationResult } from './arm-types';
import { ARM_WEAK_POINTS } from './arm-biomechanics.engine';
import { validateArmPlan } from './arm-validator.engine';
import { auditArmPlan, type ArmPlanAudit } from './arm-plan-audit.engine';
import { calcArmMetrics, type ArmMetricsWithTendonBreakdown } from './arm-metrics.engine';
import { buildArmReport } from './arm-report.engine';
import { armTendonBudgetFor, type ArmTendonBudget } from './arm-tendon-budget.engine';
import { getArmLandmarks, tendonWeeklyLimit } from './arm-volume-landmarks.engine';
import { armAcwrZoneFor, type ArmAcwrZone } from './arm-acwr.engine';
import { deloadEnforcement } from './arm-pro5-ux.engine';
import { planArmTestWeeks } from './arm-test-week.engine';
import { QUALITY_GRADE_THRESHOLDS } from '../quality-score-v2.engine';
import { ruCount, RU_TYPES } from '../ru-plural';

export type ArmPlanScoreBand = 'excellent' | 'good' | 'fair' | 'weak';

export type ArmPlanScoreKey = 'safety' | 'volume' | 'tendon' | 'side' | 'table' | 'balance' | 'structure' | 'acwr';

export interface ArmPlanSubscore {
  score: number;
  max: number;
  notes: string[];
}

export interface ArmPlanWeekSummary {
  week: number;
  sets: number;
  flags: string[];
}

export interface ArmPlanScoreResult {
  /** 0–100, целое; blocked/невалидный план → 0. */
  score: number;
  band: ArmPlanScoreBand;
  subscores: Record<string, ArmPlanSubscore>;
  summary: string[];
  weekly: ArmPlanWeekSummary[];
  warnings: string[];
}

export interface ArmPlanScoreOptions {
  /** ACWR (если есть дневник sRPE); без значения шкала ACWR не штрафует (нет данных). */
  acwrRatio?: number | null;
}

export const ARM_PLAN_SCORE_KEYS: readonly ArmPlanScoreKey[] = [
  'safety',
  'volume',
  'tendon',
  'side',
  'table',
  'balance',
  'structure',
  'acwr',
] as const;

/** Веса подшкал (сумма 100) — практика/эвристика репозитория, не мед. норма. */
export const ARM_PLAN_SCORE_WEIGHTS: Record<ArmPlanScoreKey, number> = {
  safety: 25,
  volume: 20,
  tendon: 10,
  side: 10,
  table: 10,
  balance: 10,
  structure: 5,
  acwr: 10,
};

export const ARM_PLAN_SCORE_WEIGHT_SUM = 100;

export const ARM_PLAN_SCORE_LABELS: Record<ArmPlanScoreKey, string> = {
  safety: 'Безопасность (валидатор)',
  volume: 'Объём (MRV/MEV)',
  tendon: 'Сухожилия (кондиционирование)',
  side: 'Боковое давление (humerus)',
  table: 'Стол (table-time)',
  balance: 'Баланс и покрытие точек',
  structure: 'Структура (делод/тейпер/тест)',
  acwr: 'ACWR',
};

/** Грейд по канону `QUALITY_GRADE_THRESHOLDS` (85/65/45). */
export function armPlanScoreBand(score: number): ArmPlanScoreBand {
  const s = Number.isFinite(Number(score)) ? Number(score) : 0;
  if (s >= QUALITY_GRADE_THRESHOLDS.excellent) return 'excellent';
  if (s >= QUALITY_GRADE_THRESHOLDS.good) return 'good';
  if (s >= QUALITY_GRADE_THRESHOLDS.fair) return 'fair';
  return 'weak';
}

function emptySubscores(note: string): Record<string, ArmPlanSubscore> {
  const subscores: Record<string, ArmPlanSubscore> = {};
  for (const key of ARM_PLAN_SCORE_KEYS) {
    subscores[key] = { score: 0, max: ARM_PLAN_SCORE_WEIGHTS[key], notes: [note] };
  }
  return subscores;
}

function emptyResult(warning: string): ArmPlanScoreResult {
  return {
    score: 0,
    band: 'weak',
    subscores: emptySubscores(warning),
    summary: [`Оценка плана ARM: 0/100 — weak. ${warning}`],
    weekly: [],
    warnings: [warning],
  };
}

function normalizeWarning(line: unknown): string {
  return String(line ?? '')
    .replace(/^Н\d+\s*:?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function uniqueWarningLines(lines: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(lines) ? lines : []) {
    const text = String(raw ?? '').trim();
    const key = normalizeWarning(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function clampInt(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(Number.isFinite(n) ? n : lo)));
}

/**
 * Оценка качества/безопасности ARM-плана (0–100) + недельная сводка.
 * Пороги/лимиты — только из существующих ARM-движков; веса подшкал — эвристика.
 */
export function scoreArmPlan(plan: ArmPlan | null | undefined, opts: ArmPlanScoreOptions = {}): ArmPlanScoreResult {
  const planObj: any = plan && typeof plan === 'object' ? plan : null;
  if (!planObj || !Array.isArray(planObj.weeks) || planObj.weeks.length === 0) {
    return emptyResult('Пустой или некорректный план (нет недель) — оценивать нечего.');
  }

  const warningsOut: string[] = [];
  const levelRaw = String(planObj.level || planObj.inputSnapshot?.level || 'intermediate').toLowerCase();
  const level =
    levelRaw === 'beginner' || levelRaw === 'advanced' || levelRaw === 'enhanced' ? levelRaw : 'intermediate';

  let validation: ArmValidationResult;
  try {
    validation = validateArmPlan(plan as ArmPlan, level);
  } catch {
    return emptyResult('План не прошёл структурную валидацию — оценка 0 (исправить структуру недель/сессий).');
  }

  let audit: ArmPlanAudit | null = null;
  try {
    audit = auditArmPlan(plan as ArmPlan);
  } catch {
    audit = null;
  }
  let metrics: ArmMetricsWithTendonBreakdown | null = null;
  try {
    metrics = calcArmMetrics(plan as ArmPlan);
  } catch {
    metrics = null;
  }
  let report: ArmReport | null = null;
  try {
    report = buildArmReport(plan as ArmPlan);
  } catch {
    report = null;
  }

  const weeks: any[] = planObj.weeks.filter(Boolean);
  if (weeks.length === 0) {
    return emptyResult('Недели плана пусты — оценивать нечего.');
  }

  // ── Недельная сводка + сбор фактов для подшкал ────────────────────────────
  const weekly: ArmPlanWeekSummary[] = [];
  const tendonOverWeeks: number[] = [];
  let peakConditioning = 0;
  let maxTendonOver = 0;
  let tendonLimit = tendonWeeklyLimit(level);
  let peakSide = 0;
  let totalMrvOverflowWeeks = 0;
  let totalSessions = 0;
  let totalExercises = 0;

  for (let i = 0; i < weeks.length; i++) {
    const wk = weeks[i] || {};
    const weekNo = Number.isFinite(Number(wk.week)) && Number(wk.week) > 0 ? Number(wk.week) : i + 1;
    const sessions: any[] = Array.isArray(wk.sessions) ? wk.sessions : [];
    const perMuscle: Record<string, number> = {};
    const exercisesAll: any[] = [];
    let sets = 0;
    for (const sess of sessions) {
      if (!sess || typeof sess !== 'object') continue;
      totalSessions++;
      const exs: any[] = Array.isArray(sess?.exercises) ? sess.exercises : [];
      for (const ex of exs) {
        if (!ex || typeof ex !== 'object') continue;
        totalExercises++;
        const n = Number(ex?.sets) || 0;
        sets += n;
        const muscle = String(ex?.muscle || '');
        if (muscle) perMuscle[muscle] = (perMuscle[muscle] || 0) + n;
        exercisesAll.push(ex);
      }
    }
    const flags: string[] = [];
    const isDeload = !!wk.deload || String(wk.phase || '').toLowerCase() === 'deload';
    const isTaper = !!wk.taper;
    const isPeak = !!wk.peak || String(wk.phase || '').toLowerCase() === 'peaking';
    if (isDeload) flags.push('делод');
    if (isTaper) flags.push('тейпер');
    if (isPeak) flags.push('пик');

    // MRV недели — как в validateArmPlan: mrvByMuscle или лендмарк уровня.
    for (const [muscle, msets] of Object.entries(perMuscle)) {
      const capRaw = Number(planObj.mrvByMuscle?.[muscle]);
      const mrv = Number.isFinite(capRaw) && capRaw > 0 ? capRaw : getArmLandmarks(level, muscle).mrv;
      if (mrv > 0 && msets > mrv) {
        flags.push(`MRV: ${ARM_MUSCLE_RU[muscle] || muscle} ${msets}>${mrv}`);
        totalMrvOverflowWeeks++;
      }
    }

    // MEV-пол недели — та же формула, что в validateArmPlan (лайт-недели пропускаются).
    const lightWeek = isDeload || isTaper || String(wk.phase || '').toLowerCase() === 'peaking';
    if (!lightWeek) {
      const scaleRaw = Number(wk.weekMult);
      const weekScale = Number.isFinite(scaleRaw) && scaleRaw > 0 ? scaleRaw : 1;
      for (const [muscle, msets] of Object.entries(perMuscle)) {
        const mev = getArmLandmarks(level, muscle).mev;
        const floor = Math.floor(mev * weekScale);
        if (msets > 0 && msets < floor) flags.push(`MEV: ${ARM_MUSCLE_RU[muscle] || muscle} ${msets}<${floor}`);
      }
    }

    // Сухожилия: лимит уровня — только на кондиционирование (arm-tendon-budget).
    let budget: ArmTendonBudget | null = null;
    try {
      budget = armTendonBudgetFor(exercisesAll, level);
    } catch {
      budget = null;
    }
    if (budget) {
      if (budget.conditioningSets > peakConditioning) {
        peakConditioning = budget.conditioningSets;
        tendonLimit = budget.limit;
      }
      if (budget.overConditioning) {
        tendonOverWeeks.push(weekNo);
        maxTendonOver = Math.max(maxTendonOver, budget.conditioningSets - budget.limit);
        flags.push(`сухожилия: кондиционирование ${budget.conditioningSets}>${budget.limit}`);
      }
    }

    // Боковое давление: cap 9, первые 4 нед >6 — humerus guard.
    const wkSide = perMuscle['side_pressure'] || 0;
    if (wkSide > peakSide) peakSide = wkSide;
    if (wkSide > 9) flags.push(`боковое давление: ${wkSide}>9 (лимит humerus)`);
    else if (weekNo <= 4 && wkSide > 6) flags.push(`боковое давление: ${wkSide}>6 первые 4 нед (humerus)`);

    weekly.push({ week: weekNo, sets, flags });
  }

  // Малоформированный план ({ weeks: [{}] } / пустые сессии без упражнений):
  // после hardening валидатора он больше не бросает исключение, но оценивать
  // его как «90/100» нельзя — честный 0/weak, как для пустого входа.
  if (totalSessions === 0 || totalExercises === 0) {
    return emptyResult('В плане нет сессий/упражнений — оценивать нечего.');
  }

  const sidePeak = Math.max(peakSide, Number(metrics?.sidePressureLoad) || 0);
  const uniqueWarnings = uniqueWarningLines(validation.warnings || []);
  const blockedRaw = validation.blocked;
  const errorsRaw = validation.errors;
  const overflowRaw = validation.mrvOverflow;
  const blockedLines: string[] = Array.isArray(blockedRaw) ? blockedRaw.filter(Boolean) : [];
  const errorLines: string[] = Array.isArray(errorsRaw) ? errorsRaw.filter(Boolean) : [];
  const overflow = Array.isArray(overflowRaw) ? overflowRaw : [];
  const hardBlocked =
    validation.valid === false ||
    validation.status === 'blocked' ||
    blockedLines.length > 0 ||
    errorLines.length > 0 ||
    overflow.length > 0;

  // ── Подшкала: безопасность/валидация (25) ─────────────────────────────────
  const safetyMax = ARM_PLAN_SCORE_WEIGHTS.safety;
  let safetyScore = safetyMax;
  const safetyNotes: string[] = [];
  if (hardBlocked) {
    safetyScore = 0;
    safetyNotes.push('жёсткий блок валидатора — итоговая оценка 0.');
    if (blockedLines.length) {
      safetyNotes.push(`blocked: ${blockedLines[0]}${blockedLines.length > 1 ? ` (+${blockedLines.length - 1})` : ''}`);
    }
    if (errorLines.length) {
      safetyNotes.push(`errors: ${errorLines[0]}${errorLines.length > 1 ? ` (+${errorLines.length - 1})` : ''}`);
    }
    if (overflow.length)
      safetyNotes.push(
        `MRV overflow: ${overflow.length} записей (уникальных мышц: ${new Set(overflow.map((o) => o.muscle)).size}).`,
      );
  } else if (validation.status === 'warning' || uniqueWarnings.length > 0) {
    const penalty = Math.min(10, uniqueWarnings.length);
    safetyScore = Math.max(0, safetyMax - penalty);
    safetyNotes.push(`валидатор: warning (${ruCount(uniqueWarnings.length, RU_TYPES)} предупреждений, −${penalty}).`);
    for (const line of uniqueWarnings.slice(0, 2)) safetyNotes.push(line);
  } else {
    safetyNotes.push('валидатор: ok (ошибок/блоков/MRV-overflow нет).');
  }

  // ── Подшкала: объём MRV/MEV (20) ──────────────────────────────────────────
  let volumeScore = ARM_PLAN_SCORE_WEIGHTS.volume;
  const volumeNotes: string[] = [];
  const overflowMuscles = new Set(overflow.map((o) => String(o.muscle || '')).filter(Boolean));
  if (overflowMuscles.size > 0) {
    volumeScore = Math.max(0, volumeScore - Math.min(ARM_PLAN_SCORE_WEIGHTS.volume, overflowMuscles.size * 6));
    for (const o of overflow.slice(0, 3)) volumeNotes.push(`MRV overflow: ${o.muscle} ${o.sets} > ${o.mrv}`);
    if (overflow.length > 3) volumeNotes.push(`…ещё ${overflow.length - 3} записей MRV overflow.`);
  }
  const underMev = uniqueWarnings.filter((line) => /мало стимула/i.test(line));
  if (underMev.length > 0) {
    volumeScore = Math.max(0, volumeScore - Math.min(8, underMev.length * 2));
    volumeNotes.push(`ниже MEV: ${ruCount(underMev.length, RU_TYPES)} предупреждений валидатора.`);
  }
  if (volumeNotes.length === 0) volumeNotes.push('MRV/MEV: превышений лимитов валидатора нет.');
  if (totalMrvOverflowWeeks > 0 && overflowMuscles.size === 0) {
    volumeNotes.push(`MRV-превышения по неделям: ${totalMrvOverflowWeeks}.`);
    volumeScore = Math.max(0, volumeScore - Math.min(ARM_PLAN_SCORE_WEIGHTS.volume, totalMrvOverflowWeeks * 4));
  }

  // ── Подшкала: сухожилия / кондиционирование (10) ──────────────────────────
  let tendonScore = ARM_PLAN_SCORE_WEIGHTS.tendon;
  const tendonNotes: string[] = [];
  if (tendonOverWeeks.length === 0) {
    tendonNotes.push(
      `кондиционирование ${peakConditioning}/${tendonLimit} (лимит уровня — внутренняя эвристика; спортивные сеты без капа).`,
    );
  } else {
    tendonScore = Math.max(
      0,
      ARM_PLAN_SCORE_WEIGHTS.tendon -
        Math.min(ARM_PLAN_SCORE_WEIGHTS.tendon, tendonOverWeeks.length * 4 + Math.min(2, maxTendonOver)),
    );
    tendonNotes.push(
      `кондиционирование > лимита ${tendonLimit} в ${tendonOverWeeks.length} нед (${tendonOverWeeks.slice(0, 4).join(', ')}); пик ${peakConditioning}, перебор до ${maxTendonOver}.`,
    );
    tendonNotes.push('лимит — внутренняя эвристика уровня (arm-tendon-budget), не медицинский порог.');
  }

  // ── Подшкала: боковое давление / humerus (10) ─────────────────────────────
  const sideMax = ARM_PLAN_SCORE_WEIGHTS.side;
  let sideScore = sideMax;
  const sideNotes: string[] = [];
  const humerusWarnings = Array.isArray(validation.humerusWarnings) ? validation.humerusWarnings : [];
  if (sidePeak > 9) {
    sideScore = 0;
    sideNotes.push(`side_pressure пик ${sidePeak} сетов/нед > cap 9 (humerus guard) — блок.`);
    for (const line of humerusWarnings.slice(0, 2)) sideNotes.push(line);
  } else if (humerusWarnings.length > 0) {
    sideScore = Math.max(0, sideMax - Math.min(sideMax, humerusWarnings.length * 3));
    for (const line of humerusWarnings.slice(0, 3)) sideNotes.push(line);
  } else {
    sideNotes.push(`side_pressure пик ${sidePeak} сетов/нед ≤ cap 9 (первые 4 нед ≤6 — humerus guard).`);
  }

  // ── Подшкала: стол / table-time (10) ──────────────────────────────────────
  const tableMax = ARM_PLAN_SCORE_WEIGHTS.table;
  let tableScore = tableMax;
  const tableNotes: string[] = [];
  const discipline = String(planObj.discipline || '').toLowerCase();
  if (discipline === 'armwrestling') {
    const share = Number(metrics?.tableSessionShare);
    const safeShare = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 0;
    const pct = Math.round(safeShare * 100);
    if (safeShare >= 0.3) {
      tableNotes.push(`стол: ${pct}% сессий (порог ≥30% — validator/report).`);
    } else {
      tableScore = clampInt(10 * (safeShare / 0.3), 0, tableMax);
      tableNotes.push(`стол: ${pct}% сессий < 30% (validator/report) — для армрестлинга мало стола.`);
    }
  } else {
    tableNotes.push(`стол: дисциплина «${discipline || 'не указана'}» — порог 30% только для армрестлинга.`);
  }

  // ── Подшкала: баланс и покрытие точек (10) ────────────────────────────────
  const balanceMax = ARM_PLAN_SCORE_WEIGHTS.balance;
  let balanceScore = balanceMax;
  const balanceNotes: string[] = [];
  if (audit) {
    const covered = audit.covered?.length || 0;
    const totalPoints = ARM_WEAK_POINTS.length;
    const coveragePct = Number.isFinite(Number(audit.coveragePct)) ? Number(audit.coveragePct) : 0;
    balanceScore = clampInt((balanceMax * coveragePct) / 100, 0, balanceMax);
    balanceNotes.push(`покрытие мёртвых точек: ${covered}/${totalPoints} (${coveragePct}%) — auditArmPlan.`);
    if (audit.missing?.length) {
      balanceNotes.push(
        `не покрыты: ${audit.missing.slice(0, 6).join(', ')}${audit.missing.length > 6 ? ` (+${audit.missing.length - 6})` : ''}.`,
      );
    }
    if (audit.duplicates?.length) {
      balanceNotes.push(`дубли id в ≥3 сессиях недели 1: ${audit.duplicates.slice(0, 4).join(', ')}.`);
    }
  } else {
    balanceScore = 0;
    balanceNotes.push('аудит покрытия недоступен (auditArmPlan → null).');
  }
  const balanceWarnings = Array.isArray(validation.balanceWarnings) ? validation.balanceWarnings : [];
  if (balanceWarnings.length > 0) {
    balanceScore = Math.max(0, balanceScore - Math.min(balanceMax, balanceWarnings.length * 2));
    for (const line of balanceWarnings.slice(0, 2)) balanceNotes.push(line);
  }

  // ── Подшкала: структура — делод/тейпер/тест-неделя (5) ────────────────────
  const structureMax = ARM_PLAN_SCORE_WEIGHTS.structure;
  let structureScore = structureMax;
  const structureNotes: string[] = [];
  const phases: Record<number, string> = {};
  weeks.forEach((wk: any, idx: number) => {
    const wno = Number.isFinite(Number(wk?.week)) && Number(wk.week) > 0 ? Number(wk.week) : idx + 1;
    phases[wno] = wk?.deload ? 'deload' : String(wk?.phase || '');
  });
  const ageYears = Number(planObj.inputSnapshot?.ageYears ?? 30);
  const deloadLines = deloadEnforcement(phases, weeks.length, Number.isFinite(ageYears) && ageYears >= 50);
  if (deloadLines.length > 0) {
    structureScore -= Math.min(2, deloadLines.length);
    for (const line of deloadLines.slice(0, 2)) structureNotes.push(line);
  }
  const hasDeload =
    weeks.some((wk: any) => !!wk?.deload || String(wk?.phase || '').toLowerCase() === 'deload') ||
    Object.values(phases).includes('deload');
  if (hasDeload) structureNotes.push('делод: есть в плане.');
  else if (deloadLines.length === 0) structureNotes.push('делод: каденс не нарушен (короткий план / окно).');

  const goal = String(planObj.goal || planObj.inputSnapshot?.goal || '').toLowerCase();
  const peakWindows = Array.isArray(planObj.peakWindows) ? planObj.peakWindows : [];
  const hasTaperOrPeak =
    weeks.some((wk: any) => !!wk?.taper || !!wk?.peak || String(wk?.phase || '').toLowerCase() === 'peaking') ||
    peakWindows.length > 0;
  if (goal === 'peaking' && !hasTaperOrPeak) {
    structureScore -= 2;
    structureNotes.push('цель peaking, но тейпер/пик-неделя/peakWindows в плане не найдены.');
  } else if (hasTaperOrPeak) {
    structureNotes.push('тейпер/пик: есть.');
  } else {
    structureNotes.push('тейпер/пик: не настроен (цель не peaking) — без штрафа.');
  }

  const testEveryRaw = Number(planObj.inputSnapshot?.testWeekEvery ?? 0);
  if (Number.isFinite(testEveryRaw) && testEveryRaw > 0) {
    const expectedWeeks = planArmTestWeeks(weeks.length, testEveryRaw);
    if (expectedWeeks.length === 0) {
      structureNotes.push(`тест-неделя: каждые ${testEveryRaw} нед — в плане из ${weeks.length} нед не наступает.`);
    } else {
      // Тест-блок проверяем только в окнах planArmTestWeeks (±2 нед назад —
      // injectArmTestWeek обходит делод/тейпер/пик), а не в любой неделе плана:
      // случайное тестовое упражнение в неделе 1 не даёт бонус (review wave 6).
      const allowedTestWeeks = new Set<number>();
      for (const target of expectedWeeks) {
        for (let back = 0; back <= 2 && target - back >= 1; back++) allowedTestWeeks.add(target - back);
      }
      const hasTest = weeks.some((wk: any, idx: number) => {
        const wno = Number.isFinite(Number(wk?.week)) && Number(wk.week) > 0 ? Number(wk.week) : idx + 1;
        if (!allowedTestWeeks.has(wno)) return false;
        return (Array.isArray(wk?.sessions) ? wk.sessions : []).some(
          (s: any) =>
            String(s?.sessionTag || '') === 'Test' ||
            (Array.isArray(s?.exercises) ? s.exercises : []).some(
              (e: any) =>
                String(e?.provenanceSource || '') === 'arm-test-week' ||
                String(e?.movementPattern || '') === 'test' ||
                String(e?.substitutionGroup || '') === 'test',
            ),
        );
      });
      if (hasTest) {
        structureNotes.push(`тест-неделя: есть (каждые ${testEveryRaw} нед).`);
      } else {
        structureScore -= 1;
        structureNotes.push(`тест-неделя настроена (каждые ${testEveryRaw} нед), но в плане не найдена.`);
      }
    }
  } else {
    structureNotes.push('тест-неделя: не настроена — без штрафа.');
  }
  structureScore = clampInt(structureScore, 0, structureMax);

  // ── Подшкала: ACWR (10) — только если передан ─────────────────────────────
  const acwrMax = ARM_PLAN_SCORE_WEIGHTS.acwr;
  let acwrScore = acwrMax;
  const acwrNotes: string[] = [];
  const acwrRaw = opts && typeof opts === 'object' ? opts.acwrRatio : undefined;
  if (acwrRaw != null && Number.isFinite(Number(acwrRaw))) {
    const ratio = Number(acwrRaw);
    const zone: ArmAcwrZone = armAcwrZoneFor(ratio);
    acwrScore = zone === 'ok' ? acwrMax : zone === 'caution' ? Math.round(acwrMax / 2) : 0;
    acwrNotes.push(`ACWR ${ratio} — зона ${zone} (armAcwrZoneFor: ok/caution/danger).`);
  } else {
    acwrNotes.push('ACWR не передан — без штрафа (нет данных нагрузки/дневника).');
  }

  const subscores: Record<string, ArmPlanSubscore> = {
    safety: { score: safetyScore, max: ARM_PLAN_SCORE_WEIGHTS.safety, notes: safetyNotes },
    volume: { score: volumeScore, max: ARM_PLAN_SCORE_WEIGHTS.volume, notes: volumeNotes },
    tendon: { score: tendonScore, max: ARM_PLAN_SCORE_WEIGHTS.tendon, notes: tendonNotes },
    side: { score: sideScore, max: ARM_PLAN_SCORE_WEIGHTS.side, notes: sideNotes },
    table: { score: tableScore, max: ARM_PLAN_SCORE_WEIGHTS.table, notes: tableNotes },
    balance: { score: balanceScore, max: ARM_PLAN_SCORE_WEIGHTS.balance, notes: balanceNotes },
    structure: { score: structureScore, max: ARM_PLAN_SCORE_WEIGHTS.structure, notes: structureNotes },
    acwr: { score: acwrScore, max: ARM_PLAN_SCORE_WEIGHTS.acwr, notes: acwrNotes },
  };

  const totalRaw =
    safetyScore + volumeScore + tendonScore + sideScore + tableScore + balanceScore + structureScore + acwrScore;
  const score = hardBlocked ? 0 : clampInt(totalRaw, 0, 100);
  const band = armPlanScoreBand(score);

  // ── Предупреждения и summary ──────────────────────────────────────────────
  if (hardBlocked) {
    for (const line of [...blockedLines.slice(0, 2), ...errorLines.slice(0, 2)]) {
      if (line && !warningsOut.includes(line)) warningsOut.push(line);
    }
    if (overflow.length > 0) {
      const line = `MRV overflow: ${overflow.length} записей — план невалиден, оценка 0.`;
      if (!warningsOut.includes(line)) warningsOut.push(line);
    }
  }
  if (report?.warnings?.length) {
    for (const raw of report.warnings) {
      const line = String(raw || '').trim();
      if (line && !warningsOut.includes(line)) warningsOut.push(line);
    }
  }

  const summary: string[] = [];
  if (report?.summary) summary.push(report.summary);
  summary.push(
    `Оценка плана ARM: ${score}/100 — ${band} (шкала и веса подшкал: практика/эвристика репозитория, не медицинское заключение).`,
  );
  for (const key of ARM_PLAN_SCORE_KEYS) {
    const sub = subscores[key];
    const firstNote = sub.notes[0] ? ` — ${sub.notes[0]}` : '';
    summary.push(`${ARM_PLAN_SCORE_LABELS[key]}: ${sub.score}/${sub.max}${firstNote}`);
  }
  if (weekly.length > 0) {
    const weeksLine = weekly
      .map((w) => {
        const shown = w.flags.slice(0, 4);
        const more = w.flags.length > shown.length ? ` +${w.flags.length - shown.length}` : '';
        return `Н${w.week} ${w.sets} сет${w.flags.length ? ` [${shown.join('; ')}${more}]` : ''}`;
      })
      .join(' · ');
    summary.push(`Недели (сеты/флаги): ${weeksLine}`);
  }
  if (hardBlocked) {
    summary.push('Жёсткий блок валидатора: итоговая оценка 0 — исправить blocked/errors/MRV-overflow до выполнения.');
  }

  return { score, band, subscores, summary, weekly, warnings: warningsOut };
}

export const calcArmPlanScore = scoreArmPlan;
export const armPlanScore = scoreArmPlan;
