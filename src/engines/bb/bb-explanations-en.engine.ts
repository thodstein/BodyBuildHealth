/**
 * bb-explanations-en.engine.ts — EN-версия структурированных объяснений L0–L3 (D-08, 2026-12-21).
 * Не заменяет RU-версию: выбирается по locale (en → EN, иначе RU).
 */
import { bbEvidenceCitation, bbEvidenceEntry, bbEvidenceLevelLabelEn } from './bb-evidence-registry';
import { methodologySpecFor } from './bb-methodology-spec';
import type { BBExplanationBlock } from './bb-explanations.engine';

function planAny(plan: any): any {
  return plan && typeof plan === 'object' ? plan : {};
}

export function buildBBPlanExplanationEn(plan: any): BBExplanationBlock[] {
  const p = planAny(plan);
  const blocks: BBExplanationBlock[] = [];
  const pattern = p.pattern?.name || p.pattern?.id || 'split';
  const weeks = Array.isArray(p.weeks) ? p.weeks : [];
  const goal = p.goal || p.inputSnapshot?.goal || 'not set';
  const level = p.level || p.inputSnapshot?.level || 'not set';
  const meth = methodologySpecFor(p.methodology);
  const prov = p.provenance
    ? [
        `Source: ${p.provenance.source}${p.provenance.mode ? ` · mode ${p.provenance.mode}` : ''}${p.provenance.programId ? ` · program ${p.provenance.programId}` : ''}`,
        `Algorithm version: ${p.provenance.algorithmVersion}`,
        `Plan ID: ${p.provenance.planId}`,
        `Input hash: ${p.provenance.inputSnapshotHash}`,
      ]
    : ['Provenance not recorded (legacy/imported plan).'];

  blocks.push({
    id: 'plan:summary',
    level: 'L0',
    titleRu: 'Plan: what and why',
    linesRu: [
      `Split: ${pattern}; goal: ${goal}; level: ${level}; weeks: ${weeks.length}.`,
      `Methodology: ${meth.labelRu}. Evidence is mixed/practitioner-level; full ROM remains default; see registry.`,
      `Volume: target ${p.volumeGoal || p.inputSnapshot?.volumeGoal || 'MAV'}; 12–20 sets/muscle/week is a defensible starting range (individual); MEV/MAV/MRV are practical heuristics.`,
      'Effort/rest: RIR 1–3 by default; failure is not required; base rest 90–180 s (shorter rests are a density tool).',
      ...prov,
    ],
    evidenceIds: ['volume_start_range', 'proximity_to_failure', 'rest_intervals', `meth_${meth.id}`],
  });
  if (p.volumeRamp || p.volumeWave || p.mesoTemplate || p.maxSessionMinutes) {
    blocks.push({
      id: 'plan:schedule',
      level: 'L0',
      titleRu: 'Mesocycle design',
      linesRu: [
        p.volumeRamp ? `Volume ramp entry: ${p.volumeRamp} (engine heuristic).` : 'Volume ramp entry: standard.',
        p.volumeWave ? 'Intra-phase volume wave enabled (heuristic).' : 'Volume wave disabled.',
        p.mesoTemplate
          ? `Meso template: ${p.mesoTemplate} — practical model, no direct RCT superiority.`
          : 'Meso template: classic.',
        p.maxSessionMinutes
          ? `Session time budget: ${p.maxSessionMinutes} min (supersets/trim are a density compromise).`
          : 'No session time budget.',
      ],
      evidenceIds: ['periodization_hypertrophy', 'deload_weak_evidence'],
    });
  }
  for (const w of weeks) {
    const wk = w?.week ?? '?';
    const phase = w?.phase || (w?.deload ? 'deload' : 'accumulation');
    const lines = [
      `Phase: ${phase}${w?.deload ? ' (deload)' : ''}.`,
      `Sessions: ${Array.isArray(w?.sessions) ? w.sessions.length : 0}.`,
    ];
    if (typeof w?.rampMult === 'number') lines.push(`Weekly volume multiplier: ×${w.rampMult.toFixed(2)}.`);
    lines.push(
      phase === 'deload'
        ? 'Deload: fatigue-management tool; evidence is weak (RCT only in novices) — low-certainty heuristic.'
        : 'At equal volume, periodization does not change hypertrophy; progression is practical organisation.',
    );
    blocks.push({
      id: `week:${wk}`,
      level: 'L1',
      titleRu: `Week ${wk}`,
      linesRu: lines,
      evidenceIds: phase === 'deload' ? ['deload_weak_evidence'] : ['periodization_hypertrophy'],
    });
  }
  const firstWeek = weeks.find((w: any) => w?.week === 1) || weeks[0];
  if (firstWeek && Array.isArray(firstWeek.sessions)) {
    for (const s of firstWeek.sessions) {
      const exs = Array.isArray(s?.exercises) ? s.exercises : [];
      const lines = exs.filter(Boolean).map((ex: any) => {
        const why = ex.rationale || ex.comment || '';
        const reps = Array.isArray(ex.repsRange) ? ex.repsRange.join('–') : (ex.reps ?? '?');
        return `${ex.name || ex.exerciseName || 'Exercise'} (${ex.muscle || '?'}): ${ex.sets}×${reps} @RIR ${ex.rir ?? '?'}${
          why ? ` — ${why}` : ' — no data on selection rationale (engine rule: goal/equipment/pattern).'
        }`;
      });
      blocks.push({
        id: `day:${s.day ?? '?'}`,
        level: 'L2',
        titleRu: `Day ${s.day ?? '?'}${s.sessionTag ? ` · ${s.sessionTag}` : ''}`,
        linesRu: lines.length ? lines : ['no data: session has no exercises.'],
        evidenceIds: ['exercise_order_small_effect'],
        hasNoData: lines.some((l: string) => l.toLowerCase().includes('no data')),
      });
    }
    const primaryEx =
      firstWeek.sessions.flatMap((s: any) => (Array.isArray(s?.exercises) ? s.exercises : []))[0] || null;
    if (primaryEx) {
      const ws = Array.isArray(primaryEx.workSets) ? primaryEx.workSets : [];
      const l3 = [
        'Load is derived from workMax and target RIR using the rep table, rounded to available plates.',
        'RIR 1–3 is a proximity-to-failure guide; failure is not required when volume is adequate.',
      ];
      l3.push(
        ws.length
          ? `Example set (${primaryEx.name || primaryEx.exerciseName || 'exercise'}): ${ws[0].weight ?? 0} kg × ${ws[0].reps ?? primaryEx.repsRange?.[0] ?? '?'} @RIR ${ws[0].rir ?? primaryEx.rir ?? '?'}.`
          : 'Sets/loads: no data (workSets not populated — check validation).',
      );
      if (primaryEx.progressionRule) l3.push(`Progression rule: ${primaryEx.progressionRule}.`);
      blocks.push({
        id: 'sets:reference',
        level: 'L3',
        titleRu: 'Why these load, reps and rest',
        linesRu: l3,
        evidenceIds: ['proximity_to_failure', 'rest_intervals', 'load_spectrum'],
        hasNoData: !ws.length,
      });
    }
  } else {
    blocks.push({
      id: 'days:none',
      level: 'L2',
      titleRu: 'Days and exercises',
      linesRu: ['no data: plan has no weeks/sessions.'],
      evidenceIds: [],
      hasNoData: true,
    });
  }
  blocks.push({
    id: 'plan:limits',
    level: 'L0',
    titleRu: 'Limitations and honest caveats',
    linesRu: [
      'This plan is not medical advice; consult a professional for pain, injuries or medical conditions.',
      'MEV/MAV/MRV, deload, ACWR, VBT, advanced methods and auto-titration are practical heuristics with limited evidence.',
      'The exact “optimal” calorie surplus is unknown; protein/deficit ranges are general guardrails, not a personal diet.',
      'PED layer is context and harm-reduction only — not prescribing or optimising doses.',
      'Where no source exists, the label “no data” is used instead of an invented number.',
    ],
    evidenceIds: ['mev_landmarks_heuristic', 'energy_surplus_unknown', 'ped_harms'],
  });
  return blocks;
}

export function formatBBPlanExplanationTextEn(plan: any): string {
  const blocks = buildBBPlanExplanationEn(plan);
  const out: string[] = ['WHY & SOURCES (BB-Auto)'];
  for (const b of blocks) {
    out.push('', `[${b.level}] ${b.titleRu}`);
    for (const l of b.linesRu) out.push(`  ${l}`);
    if (b.evidenceIds.length) {
      out.push('  Evidence base:');
      for (const id of b.evidenceIds) {
        const e = bbEvidenceEntry(id);
        out.push(
          e
            ? `   - [${e.id}] ${bbEvidenceLevelLabelEn(e.level)}: ${e.claimRu} (${bbEvidenceCitation(e)})`
            : `   - [${id}] no data`,
        );
      }
    }
  }
  return out.join('\n');
}
