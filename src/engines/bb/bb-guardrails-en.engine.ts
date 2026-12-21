/**
 * bb-guardrails-en.engine.ts — EN-версия guardrails состава тела/питания/кардио (D-08, 2026-12-21).
 */
import type { BBCardioGuideline, BBGuardrail } from './bb-guardrails.engine';
import { bbGuardrailGoalOf } from './bb-guardrails.engine';
import { bbEvidenceCitation, bbEvidenceEntry, bbEvidenceLevelLabelEn } from './bb-evidence-registry';

export function buildBBGuardrailsEn(planOrInput: any): BBGuardrail[] {
  const goal = bbGuardrailGoalOf(planOrInput);
  const out: BBGuardrail[] = [
    {
      id: 'protein',
      titleRu: 'Protein',
      textRu:
        'Reference 1.6–2.4 g/kg/day (no further FFM gain shown above ~1.6 g/kg). This is a frame, not a personal diet; track it in the nutrition diary.',
      evidenceId: 'protein_target',
    },
  ];
  if (goal === 'cut' || goal === 'recomp') {
    out.push({
      id: 'deficit',
      titleRu: 'Weight-loss pace',
      textRu:
        'Guardrail: 0.5–1% of body weight per week to preserve muscle. Faster loss reduced LBM in research; individual pace — with a doctor/dietitian.',
      evidenceId: 'deficit_guardrail',
    });
  }
  if (goal === 'recomp') {
    out.push({
      id: 'recomp',
      titleRu: 'Recomposition',
      textRu:
        'Recomposition is possible with resistance training, protein and a moderate deficit, but effects are smaller in trained/lean people; monitor body composition and performance.',
      evidenceId: 'body_recomposition',
    });
  }
  if (goal === 'mass') {
    out.push({
      id: 'surplus',
      titleRu: 'Calorie surplus',
      textRu:
        'The exact “optimal” surplus (incl. 250–500 kcal) is not validated — treat it as a heuristic, not dogma. Track gain rate and wellbeing.',
      evidenceId: 'energy_surplus_unknown',
    });
  }
  out.push({
    id: 'cardio',
    titleRu: 'Cardio and activity',
    textRu:
      'There is no universal evidence-based cardio dose — it is a heuristic for energy expenditure/health, individualised with recovery in mind. Not medical advice.',
    evidenceId: 'cardio_guardrail_heuristic',
  });
  return out;
}

export function buildBBCardioGuidelineEn(planOrInput: any): BBCardioGuideline {
  const goal = bbGuardrailGoalOf(planOrInput);
  const linesRu: string[] = [];
  if (goal === 'cut') {
    linesRu.push(
      'Cut goal: cardio is a tool for the deficit and health. Practical heuristic: regular low-impact activity (steps/bike/walking) on days away from heavy legs; exact minutes are individual (heuristic, not a prescription).',
    );
  } else if (goal === 'recomp') {
    linesRu.push(
      'Recomp goal: moderate activity on top of resistance training; do not offset training volume with cardio; exact dose is individual (heuristic).',
    );
  } else {
    linesRu.push(
      'For mass, cardio is optional/for health; avoid large cardio volume before heavy lifting; there is no universal “optimal minutes” dose (no data).',
    );
  }
  linesRu.push('Cardio is not a medical prescription; with cardiovascular conditions consult a doctor.');
  return { linesRu, evidenceIds: ['cardio_guardrail_heuristic'], hasNoUniversalDose: true };
}

export function bbGuardrailSourceLineEn(evidenceId: string): string {
  const e = bbEvidenceEntry(evidenceId);
  if (!e) return `${evidenceId}: no data`;
  return `${bbEvidenceLevelLabelEn(e.level)} — ${e.claimRu} (${bbEvidenceCitation(e)})`;
}
