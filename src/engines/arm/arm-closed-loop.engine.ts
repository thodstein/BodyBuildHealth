/**
 * arm-closed-loop.engine.ts — ARM-R16/R07: замкнутый цикл «план → факт → следующая неделя».
 *
 * Оценивает факт (дневник/чек-ины) против плана и формирует ограниченный набор
 * безопасных корректировок следующей недели (не более 3) + пояснения.
 * Не меняет план сам: применение — только явным вызовом `applyArmClosedLoopDecision`.
 * Детерминированно; числа — существующие эвристики/практика, не медицинские нормы.
 */
import type { ArmDiarySessionFact, ArmPlan, ArmWeek, ArmWeeklyCheckin } from './arm-types';
import { armSetFeedbackFromFacts, type ArmSetFeedbackRow, type ArmSetFeedbackStatus } from './arm-set-feedback.engine';
import { armCheckinTrend } from './arm-weekly-checkin.engine';

export type ArmClosedLoopActionKind = 'reduce_volume' | 'increase_volume' | 'recovery';

export interface ArmClosedLoopAction {
  id: string;
  kind: ArmClosedLoopActionKind;
  muscle?: string;
  week?: number;
  deltaSets?: number;
  message: string;
  applyable: boolean;
}

export interface ArmClosedLoopDecision {
  hasData: boolean;
  latestWeek: number | null;
  targetWeek: number | null;
  compliancePct: number | null;
  plannedSets: number;
  doneSets: number;
  status: ArmSetFeedbackStatus | 'no_data';
  painWarn: boolean;
  energyWarn: boolean;
  rows: ArmSetFeedbackRow[];
  actions: ArmClosedLoopAction[];
  summary: string[];
  rationale: string[];
}

export interface ArmClosedLoopInput {
  plan: ArmPlan | null | undefined;
  facts?: ArmDiarySessionFact[] | null;
  checkins?: ArmWeeklyCheckin[] | null;
  week1Iso?: string;
  todayIso?: string;
  /** Сводка живой боли из SessionPlayer (he_arm_live_pain_v1). Только рекомендация, без авто-изменения сетов. */
  livePain?: { maxElbow?: number; maxWrist?: number } | null;
}

function summarizeRows(rows: ArmSetFeedbackRow[]): {
  planned: number;
  done: number;
  status: ArmSetFeedbackStatus | 'no_data';
} {
  let planned = 0;
  let done = 0;
  let ahead = 0;
  let behind = 0;
  let onTrack = 0;
  let missed = 0;
  for (const r of rows) {
    planned += Number(r.plannedSets) || 0;
    done += Number(r.doneSets) || 0;
    if (r.status === 'ahead') ahead++;
    else if (r.status === 'behind') behind++;
    else if (r.status === 'missed') missed++;
    else if (r.status === 'on_track') onTrack++;
  }
  const status: ArmSetFeedbackStatus | 'no_data' =
    rows.length === 0
      ? 'no_data'
      : ahead > behind + missed + onTrack
        ? 'ahead'
        : behind + missed > ahead + onTrack
          ? behind >= missed
            ? 'behind'
            : 'missed'
          : 'on_track';
  return { planned, done, status };
}

export function evaluateArmClosedLoop(input: ArmClosedLoopInput): ArmClosedLoopDecision {
  const plan = input?.plan && Array.isArray(input.plan.weeks) ? input.plan : null;
  const facts = Array.isArray(input?.facts) ? input.facts : [];
  const checkins = Array.isArray(input?.checkins) ? input.checkins : [];
  const empty: ArmClosedLoopDecision = {
    hasData: false,
    latestWeek: null,
    targetWeek: null,
    compliancePct: null,
    plannedSets: 0,
    doneSets: 0,
    status: 'no_data',
    painWarn: false,
    energyWarn: false,
    rows: [],
    actions: [],
    summary: ['Нет данных факта для замкнутого цикла — план не корректируется.'],
    rationale: [
      'Замкнутый цикл ARM: корректировки применяются только при наличии факта дневника/чек-инов (эвристика/практика).',
    ],
  };
  const trend = checkins.length
    ? armCheckinTrend(checkins, {
        targetWeightKg: Number((plan?.inputSnapshot as any)?.targetWeightKg) || undefined,
      })
    : null;
  const liveElbow = Number(input?.livePain?.maxElbow);
  const liveWrist = Number(input?.livePain?.maxWrist);
  const livePainWarn =
    (Number.isFinite(liveElbow) && liveElbow >= 4) || (Number.isFinite(liveWrist) && liveWrist >= 4);
  const painWarn = !!trend?.painWarn || livePainWarn;
  const energyWarn = !!trend?.energyWarn;
  const recoveryAction = (idSuffix: string | number): ArmClosedLoopAction => {
    const liveParts: string[] = [];
    if (Number.isFinite(liveElbow) && liveElbow >= 4) liveParts.push(`локоть ${liveElbow}/10`);
    if (Number.isFinite(liveWrist) && liveWrist >= 4) liveParts.push(`запястье ${liveWrist}/10`);
    const prefix = liveParts.length ? `Боль в сессиях (${liveParts.join(', ')})` : 'Чек-ины';
    return {
      id: `cl:recovery:${idSuffix}`,
      kind: 'recovery',
      message: `${prefix}: ${painWarn ? 'рост боли' : ''}${painWarn && energyWarn ? ' и ' : ''}${energyWarn ? 'низкая энергия' : ''} — приоритет восстановления/сна; при боли — снизить нагрузку и обратиться к врачу при сохранении симптомов.`,
      applyable: false,
    };
  };
  const withCheckinWarnings = (base: ArmClosedLoopDecision, summary: string[]): ArmClosedLoopDecision => {
    if (!painWarn && !energyWarn) return { ...base, painWarn, energyWarn, summary };
    const actions = [...base.actions, recoveryAction(base.latestWeek ?? 'none')];
    const rationale = [
      ...base.rationale,
      'Чек-ины указывают на риск восстановления (боль/энергия) — рекомендация без авто-изменения недели.',
    ];
    return {
      ...base,
      painWarn,
      energyWarn,
      actions,
      rationale,
      summary: [...summary, actions[actions.length - 1].message],
    };
  };
  if (!plan) return withCheckinWarnings(empty, empty.summary);

  const week1Iso = input?.week1Iso || String((plan.inputSnapshot as any)?.planStartWeek || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week1Iso)) {
    return withCheckinWarnings(
      { ...empty, rationale: [...empty.rationale, 'Нет даты старта плана — план не корректируется.'] },
      ['Нет даты старта плана (week1Iso) — сопоставление «план vs факт» недоступно.'],
    );
  }
  let rows: ArmSetFeedbackRow[] = [];
  try {
    rows = armSetFeedbackFromFacts({
      plan,
      facts,
      week1Iso,
      todayIso: input?.todayIso,
    });
  } catch {
    rows = [];
  }
  if (!rows.length) return withCheckinWarnings({ ...empty, rows }, empty.summary);

  const weeksWithData = Array.from(
    new Set(rows.filter((r) => (Number(r.doneSets) || 0) > 0).map((r) => Number(r.week) || 1)),
  ).sort((a, b) => a - b);
  if (!weeksWithData.length) {
    return withCheckinWarnings({ ...empty, rows }, [
      'Факт по упражнениям плана не найден — корректировки не нужны.',
      ...(painWarn || energyWarn ? ['Чек-ины требуют внимания — см. рекомендацию по восстановлению.'] : []),
    ]);
  }
  const latestWeek = weeksWithData[weeksWithData.length - 1];
  const totalWeeks = plan.weeks.length;
  const targetWeek = latestWeek < totalWeeks ? latestWeek + 1 : null;

  // Сводка по последней неделе с фактом (по строкам упражнений).
  const latestRows = rows.filter((r) => (Number(r.week) || 1) === latestWeek);
  const overall = summarizeRows(latestRows);
  const compliancePct = overall.planned > 0 ? Math.round((overall.done / overall.planned) * 1000) / 10 : null;

  const actions: ArmClosedLoopAction[] = [];
  const rationale: string[] = [
    'Замкнутый цикл ARM: оценка факта последней завершённой недели и ограниченные корректировки следующей (не более 3; эвристика/практика).',
  ];
  const targetWk: ArmWeek | undefined =
    targetWeek != null ? plan.weeks.find((w) => Number(w.week) === targetWeek) : undefined;
  const targetIsHard =
    !!targetWk && (targetWk.phase === 'deload' || targetWk.phase === 'peaking' || targetWk.deload || targetWk.taper);

  if (targetWeek != null && targetWk) {
    // Агрегация по мышцам за последнюю неделю с фактом.
    const byMuscle = new Map<string, { planned: number; done: number; statuses: ArmSetFeedbackStatus[] }>();
    for (const r of latestRows) {
      const m = String(r.muscle || 'unknown');
      const b = byMuscle.get(m) || { planned: 0, done: 0, statuses: [] };
      b.planned += Number(r.plannedSets) || 0;
      b.done += Number(r.doneSets) || 0;
      b.statuses.push(r.status);
      byMuscle.set(m, b);
    }
    const muscles = Array.from(byMuscle.entries()).sort((a, b) => {
      const ra = a[1].planned > 0 ? a[1].done / a[1].planned : 1;
      const rb = b[1].planned > 0 ? b[1].done / b[1].planned : 1;
      return ra - rb || a[0].localeCompare(b[0]);
    });

    // 1) Недобор объёма (выполнено < 70% плана при плане ≥3 сетов) → −1 сет следующей недели.
    if (!targetIsHard) {
      for (const [muscle, b] of muscles) {
        if (actions.length >= 3) break;
        if (b.planned >= 3 && b.done > 0 && b.done / b.planned < 0.7) {
          actions.push({
            id: `cl:reduce:${targetWeek}:${muscle}`,
            kind: 'reduce_volume',
            muscle,
            week: targetWeek,
            deltaSets: -1,
            message: `Н${latestWeek}→Н${targetWeek}: ${muscle} выполнен на ${Math.round((b.done / b.planned) * 100)}% плана — −1 сет в следующей неделе (практика/эвристика).`,
            applyable: true,
          });
          rationale.push(`${muscle}: недобор объёма (${b.done}/${b.planned}) → консервативное снижение на 1 сет.`);
        }
      }
    }
    // 2) Перевыполнение/запас (status ahead при выполненном плане) → +1 сет основной мышце (если неделя не делод/пик).
    if (!targetIsHard && actions.length < 3) {
      for (const [muscle, b] of Array.from(byMuscle.entries()).sort((a, b) => {
        const ra = a[1].planned > 0 ? a[1].done / a[1].planned : 0;
        const rb = b[1].planned > 0 ? b[1].done / b[1].planned : 0;
        return rb - ra || a[0].localeCompare(b[0]);
      })) {
        if (actions.length >= 3) break;
        const aheadCount = b.statuses.filter((s) => s === 'ahead').length;
        if (b.planned >= 3 && b.done >= b.planned && aheadCount > 0) {
          actions.push({
            id: `cl:increase:${targetWeek}:${muscle}`,
            kind: 'increase_volume',
            muscle,
            week: targetWeek,
            deltaSets: 1,
            message: `Н${latestWeek}→Н${targetWeek}: ${muscle} с запасом (ahead) — +1 сет в следующей неделе (эвристика, не в делод/пик).`,
            applyable: true,
          });
          rationale.push(`${muscle}: факт с запасом (ahead ${aheadCount}) → +1 сет при отсутствии делода/пика.`);
          break; // не более одного повышения за цикл
        }
      }
    }
  } else {
    rationale.push('План завершён или достигнута последняя неделя — объёмные корректировки не применяются.');
  }

  const summary: string[] = [
    `Факт: неделя ${latestWeek}, выполнено ${overall.done}/${overall.planned} сетов${compliancePct != null ? ` (${compliancePct}%)` : ''}; статус: ${overall.status}.`,
  ];
  if (actions.length === 0) summary.push('Корректировки не требуются.');
  else for (const a of actions) summary.push(a.message);

  return withCheckinWarnings(
    {
      hasData: true,
      latestWeek,
      targetWeek,
      compliancePct,
      plannedSets: overall.planned,
      doneSets: overall.done,
      status: overall.status,
      painWarn,
      energyWarn,
      rows,
      actions,
      summary,
      rationale,
    },
    summary,
  );
}

/** Стабильная подпись применимых действий решения (для идемпотентности применения). */
export function armClosedLoopSignature(decision: ArmClosedLoopDecision | null | undefined): string {
  const actions = (decision?.actions || [])
    .filter((a) => a.applyable && a.kind !== 'recovery' && a.week != null && a.muscle)
    .map((a) => `${a.id}:${a.week}:${a.muscle}:${a.kind}:${a.deltaSets ?? 0}`)
    .sort();
  return actions.join('|');
}

/**
 * Применяет applyable-действия решения к клону плана:
 *  - reduce_volume: −1 сет у упражнений целевой мышцы в целевой неделе (мин. 1);
 *  - increase_volume: +1 сет у основного упражнения мышцы (копия последнего сета, до 12).
 * Инвариант sets === workSets.length сохраняется; повторное применение того же
 * решения (та же подпись в generationMeta.closedLoopSig) — no-op.
 */
export function applyArmClosedLoopDecision(plan: ArmPlan, decision: ArmClosedLoopDecision | null | undefined): ArmPlan {
  if (!plan || !Array.isArray(plan.weeks)) return plan;
  const next: ArmPlan = JSON.parse(JSON.stringify(plan));
  const actions = (decision?.actions || []).filter(
    (a) => a.applyable && a.kind !== 'recovery' && a.week != null && a.muscle,
  );
  if (!actions.length) return next;
  const sig = armClosedLoopSignature(decision);
  if (sig && (plan.generationMeta as any)?.closedLoopSig === sig) return next;
  const appliedLines: string[] = [];
  for (const action of actions) {
    const wk = next.weeks.find((w) => Number(w.week) === Number(action.week));
    if (!wk) continue;
    const exercises = wk.sessions.flatMap((s) => s.exercises || []).filter((ex) => String(ex.muscle) === action.muscle);
    if (!exercises.length) continue;
    if (action.kind === 'reduce_volume') {
      const target = exercises.slice().sort((a, b) => (Number(b.sets) || 0) - (Number(a.sets) || 0))[0];
      // Без workSets структуру подходов не трогаем — иначе sets разойдётся с workSets.length.
      if (target && Array.isArray(target.workSets) && target.workSets.length > 1) {
        const keep = Math.max(1, target.workSets.length - 1);
        target.workSets = target.workSets.slice(0, keep);
        target.sets = target.workSets.length;
        target.comment = `${target.comment || ''} Замкнутый цикл: −1 сет (недобор по факту).`.trim();
        appliedLines.push(`−1 сет: ${action.muscle} (нед ${wk.week})`);
      }
    } else if (action.kind === 'increase_volume') {
      const mrv =
        Number((next.volumeTargets as any)?.[action.muscle!]?.mrv) ||
        Number((next.mrvByMuscle as any)?.[action.muscle!]) ||
        0;
      const curMuscleSets = exercises.reduce((acc, e) => acc + (Number(e.sets) || 0), 0);
      if (mrv > 0 && curMuscleSets + 1 > mrv) continue;
      const target = exercises.find((e) => e.role === 'primary') || exercises[0];
      if (target && Array.isArray(target.workSets) && target.workSets.length > 0 && target.workSets.length < 12) {
        const sets = [...target.workSets];
        const last = sets[sets.length - 1];
        sets.push(
          last ? { ...last } : ({ reps: target.repsRange?.[0] || 8, rir: Number(target.rir) || 2, weight: 0 } as any),
        );
        target.workSets = sets;
        target.sets = sets.length;
        target.comment = `${target.comment || ''} Замкнутый цикл: +1 сет (запас по факту).`.trim();
        appliedLines.push(`+1 сет: ${action.muscle} (нед ${wk.week})`);
      }
    }
  }
  if (appliedLines.length) {
    next.rationale = [
      ...(Array.isArray(next.rationale) ? next.rationale : []),
      `Замкнутый цикл (факт→план): ${appliedLines.join('; ')} (эвристика/практика).`,
    ];
    next.generationMeta = {
      ...(next.generationMeta || { version: 2 }),
      version: 2,
      appliedRules: Array.from(new Set([...(next.generationMeta?.appliedRules || []), 'closedLoop'])),
      ...(sig ? { closedLoopSig: sig } : {}),
    } as any;
  }
  return next;
}
