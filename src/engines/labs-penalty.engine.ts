import { LabCheckpoint, LabPoint, PenaltyResult } from '../core/types';
import { PENALTY_THRESHOLDS, REQUIRED_LABS_PER_PHASE, REQUIRED_DIAGNOSTICS_PER_PHASE } from '../core/constants';
import { getDrugSpecificLabs } from './labs-schedule.engine';

export interface PenaltyCoefficients {
  labPenalty: number;
  diagnosticPenalty: number;
  totalMultiplier: number;
  missingLabsForPhase: string[];
  missingDiagnosticsForPhase: string[];
  noLabsPenalty: boolean;
  noDiagnosticsPenalty: boolean;
}

export function calculateDynamicPenalty(
  checkpoints: LabCheckpoint[],
  submittedLabs: LabPoint[],
  currentDate: Date = new Date()
): PenaltyResult {
  let totalScore = 0;
  const missedCheckpoints: string[] = [];
  let affectsTrust = false;

  checkpoints.forEach(cp => {
    if (!cp) return;
    const due = new Date(cp.dueDate);
    const gracePeriod = 3 * 24 * 60 * 60 * 1000;
    const isOverdue = currentDate.getTime() > due.getTime() + gracePeriod;
    
    const hasLabs = submittedLabs.some(l => {
      if (!l) return false;
      const labDate = new Date(l.date).getTime();
      const dueTime = due.getTime();
      return labPhaseMatchesCheckpoint(l.phase, cp.type) && labDate >= dueTime - 7*24*60*60*1000;
    });

    if (isOverdue && !hasLabs) {
      cp.status = 'overdue';
      totalScore += 25;
      missedCheckpoints.push(`${cp.type} (неделя ${cp.weekOffset})`);
      affectsTrust = true;
    } else if (!hasLabs && !isOverdue) {
      cp.status = 'pending';
    } else {
      cp.status = 'completed';
    }
  });

  const finalScore = Math.min(100, totalScore);
  const action = finalScore >= PENALTY_THRESHOLDS.critical
    ? '⛔ Курс приостановлен. Требуется актуальный чек-ап.'
    : finalScore >= PENALTY_THRESHOLDS.warning
      ? '⚠️ Штраф за просроченные анализы. Рекомендуется сдать в течение 48ч.'
      : '';

  return {
    score: finalScore,
    missingLabs: missedCheckpoints,
    missingDiagnostics: [],
    action,
    affectsTrust
  };
}

export function calculatePenaltyCoefficients(
  phase: string,
  submittedLabs: LabPoint[],
  submittedDiagnostics: string[],
  courseWeek: number,
  courseEntries?: import('../core/types').CourseEntry[],
  forceNoLabsPenalty?: boolean
): PenaltyCoefficients {
  const phaseKey = resolvePhaseKey(phase);
  // Неизвестная/неготовая фаза без собственного списка падает в baseline, а не
  // остаётся без обязательных анализов (нулевые требования = нулевой штраф).
  const requiredPhaseKey = REQUIRED_LABS_PER_PHASE[phaseKey] ? phaseKey : 'baseline';
  let requiredLabs = [...(REQUIRED_LABS_PER_PHASE[requiredPhaseKey] ?? [])];
  const requiredDiags = [...(REQUIRED_DIAGNOSTICS_PER_PHASE[requiredPhaseKey] ?? [])];

  if (courseEntries && courseEntries.length > 0) {
    const drugSpecific = getDrugSpecificLabs(courseEntries);
    drugSpecific.labs.forEach(l => { if (!requiredLabs.includes(l)) requiredLabs.push(l); });
    drugSpecific.diagnostics.forEach(d => { if (!requiredDiags.includes(d)) requiredDiags.push(d); });
  }

  const now = new Date();
  // P0 fix: baseline — разовый чекап, не протухает за 8 нед; on_cycle — 4 нед актуальности
  // Фертильность — длинный этап (12 нед): окно свежести как у baseline (как было
  // при прежнем fallback в baseline), а не 8 недель.
  const isBaseline = requiredPhaseKey === 'baseline' || phaseKey === 'fertility';
  const windowMs = isBaseline ? Infinity : 8 * 7 * 24 * 60 * 60 * 1000;
  const recentLabs = submittedLabs.filter(l => {
    const d = new Date(l.date);
    return isBaseline || (now.getTime() - d.getTime()) < windowMs;
  });
  const labCodes = new Set(recentLabs.map(l => String(l.code).toUpperCase()));
  const diagSet = new Set(submittedDiagnostics.map(d => String(d).toLowerCase()));
  // P0 fix: требуемые коды — в верхнем регистре, сравнение кейс-инсенс
  const requiredUpper = requiredLabs.map(c => String(c).toUpperCase());
  const requiredDiagLower = requiredDiags.map(d => String(d).toLowerCase());
  const missingLabs = requiredUpper.filter(code => !labCodes.has(code));
  const missingDiags = requiredDiagLower.filter(d => !diagSet.has(d));

  const labRatio = requiredUpper.length > 0 ? missingLabs.length / requiredUpper.length : 0;
  // P0 fix: диагностика не трекается в LabsScreen (всегда []), не штрафуем за неё
  const diagRatio = submittedDiagnostics.length === 0 ? 0 : (requiredDiagLower.length > 0 ? missingDiags.length / requiredDiagLower.length : 0);

  const noLabs = forceNoLabsPenalty || labRatio >= 0.9;
  const noDiags = submittedDiagnostics.length > 0 && diagRatio >= 0.9;

  const labPenalty = noLabs ? 0.50 : labRatio * 0.40;
  const diagnosticPenalty = noDiags ? 0.35 : diagRatio * 0.25;

  const totalMultiplier = 1.0 + labPenalty + diagnosticPenalty;

  return {
    labPenalty,
    diagnosticPenalty,
    totalMultiplier: Math.min(2.0, totalMultiplier),
    missingLabsForPhase: missingLabs,
    missingDiagnosticsForPhase: missingDiags,
    noLabsPenalty: noLabs,
    noDiagnosticsPenalty: noDiags
  };
}

/**
 * Резолв фазы в ключ REQUIRED_LABS_PER_PHASE.
 * Зеркалит resolveSchedulePhaseKey из labs-schedule.engine.ts (там не экспортирован):
 * fertility — отдельная фаза, как в расписании, а не baseline.
 */
export function resolvePhaseKey(phase: string): string {
  const p = (phase || '').toLowerCase();
  if (p.includes('fertility')) return 'fertility';
  if (p === 'on_cycle' || p.includes('on_cycle') || (p.includes('course') && !p.includes('bridge'))) return 'on_cycle';
  if (p.includes('bridge')) return 'bridge';
  if (p.includes('post_pct') || p.includes('post-pct')) return 'post_pct';
  if (p.includes('pct')) return 'pct';
  return 'baseline';
}

function normalizePhaseToken(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * Синонимы фаз LabPoint (baseline/on_cycle/course/bridge/pct/post_pct/fertility)
 * и типов чекпоинтов (baseline/mid_course/end_course/start_pct/mid_pct/end_pct).
 */
const CHECKPOINT_PHASE_SYNONYMS: Record<string, string[]> = {
  baseline: ['baseline', 'base'],
  mid_course: ['course', 'on_cycle'],
  end_course: ['course', 'on_cycle'],
  start_pct: ['pct'],
  mid_pct: ['pct'],
  end_pct: ['pct', 'post_pct'],
  course: ['course', 'on_cycle'],
  on_cycle: ['course', 'on_cycle'],
  pct: ['pct'],
  post_pct: ['post_pct'],
  bridge: ['bridge'],
  fertility: ['fertility'],
};

function labPhaseMatchesCheckpoint(labPhase: unknown, checkpointType: unknown): boolean {
  const lp = normalizePhaseToken(labPhase);
  const ct = normalizePhaseToken(checkpointType);
  if (!lp || !ct) return false;
  // Сохраняем прежнее поведение (lab.phase.includes(cp.type)) и точное совпадение.
  if (lp === ct || lp.includes(ct)) return true;
  const synonyms = CHECKPOINT_PHASE_SYNONYMS[ct];
  if (synonyms) return synonyms.includes(lp);
  // Неизвестный тип чекпоинта: распознаём известный токен внутри него.
  for (const [key, vals] of Object.entries(CHECKPOINT_PHASE_SYNONYMS)) {
    if (ct.includes(key) && vals.includes(lp)) return true;
  }
  return false;
}