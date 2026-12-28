/**
 * diagnostic-studio-adapter-wl.ts — снимок этапов для «ТА · Тяжёлая атлетика».
 *
 * Волна 2–3 студии: собирает «Причину» (диагноз слабых фаз), «Коррекцию»,
 * «Упражнения», «Технику» и «Динамику» из существующего состояния
 * `he_wl_diagnostics_hub_v1` и проверенных движков ТА. Формулы не копируются:
 * вызовы идут в те же движки, что и у хаба (`diagnoseTAWeakCause`,
 * `rankCorrectionsForTA`, `correctivesForWeakPoint`, …). Если данных нет —
 * снимок остаётся пустым с честной заметкой, а не с выдуманными числами.
 */
import { getExerciseByIdFull } from '../../../core/exercise-catalog';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import {
  BAR_PATH_CORRECTION,
  BAR_PATH_LABELS,
  diagnoseBarPath,
} from '../../../engines/strength-sport/strength-sport-diagnostics';
import {
  assessOHS,
  diagnoseKneeToWallBilateral,
  ohsScoreTrend,
  TA_OHS_HIST_KEY,
  type OHSSnapshot,
} from '../../../engines/strength-sport/strength-sport-ohs.engine';
import {
  splitJerkTrend,
  type SplitJerkSnapshot,
} from '../../../engines/strength-sport/strength-sport-ta-asymmetry.engine';
import {
  correctivesForWeakPoint,
  seasonPhaseForCompetition,
} from '../../../engines/strength-sport/strength-sport-ta-corrective.engine';
import { rankCorrectionsForTA } from '../../../engines/strength-sport/strength-sport-ta-correction-rank.engine';
import { diagnoseTAImtp } from '../../../engines/strength-sport/strength-sport-ta-imtp.engine';
import { auditTAPlan } from '../../../engines/strength-sport/strength-sport-ta-plan-audit.engine';
import { pciFromTrackings } from '../../../engines/strength-sport/strength-sport-ta-bar-consistency.engine';
import {
  taPhaseTrend,
  TA_PHASE_HIST_KEY,
  type TAPhaseSnapshot,
} from '../../../engines/strength-sport/strength-sport-ta-phase-history.engine';
import { loadTAProgress, taProgressTrend } from '../../../engines/strength-sport/strength-sport-ta-progress.engine';
import {
  taPullPowerTrend,
  TA_PULLPOWER_HIST_KEY,
  type TAPullPowerSnapshot,
} from '../../../engines/strength-sport/strength-sport-ta-pullpower-history.engine';
import { attemptBaseDivergence } from '../../../engines/strength-sport/strength-sport-ta-strength-base.engine';
import {
  diagnoseTAWeakCause,
  TA_WEAK_CAUSE_LABELS,
  type TAWeakCause,
} from '../../../engines/strength-sport/strength-sport-ta-weak-cause.engine';
import {
  computeFvR2,
  diagnoseVelocityLossSS,
  thresholdForTALift,
} from '../../../engines/strength-sport/strength-sport-vbt.engine';
import { loadBarTracking } from '../../../engines/strength-sport/strength-sport-video.engine';
import { WL_WEAKPOINT_LABELS, type WLWeakPoint } from '../../../engines/strength-sport/strength-sport-weakpoint';
import { DIAG_CORE_EVIDENCE_IDS } from './diagnostic-studio-evidence';
import { normalizeConfidence, numOf, readJsonArray, readJsonRecord, strOf } from './diagnostic-studio-stages';
import type {
  DiagCorrectionItem,
  DiagDirectionSnapshot,
  DiagDynamicsDelta,
  DiagDynamicsSeries,
  DiagFactItem,
  DiagGapItem,
  DiagHypothesisItem,
  DiagTechniqueItem,
} from './diagnostic-studio-stages';

const WL_KEY = 'he_wl_diagnostics_hub_v1';
const SRC = 'he_wl_diagnostics_hub_v1';
const SPLIT_JERK_HIST_KEY = 'he_ta_split_jerk_hist';

type Rec = Record<string, unknown>;

const arrStr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const numField = (st: Rec, key: string): number | null => numOf(st[key]);

function weakPointsOf(st: Rec): WLWeakPoint[] {
  const all = [
    ...arrStr(st.snatchWeak),
    ...arrStr(st.cleanWeak),
    ...arrStr(st.jerkWeak),
    ...arrStr(st.auxWeak),
  ] as WLWeakPoint[];
  return Array.from(new Set(all))
    .filter((w) => !!WL_WEAKPOINT_LABELS[w])
    .slice(0, 3);
}

function profileOf(): {
  weightKg: number | null;
  sex: 'male' | 'female' | null;
  equipment?: string[];
  mobility: string[];
} {
  const p = readJsonRecord('he_profile_v2') ?? {};
  const personal =
    ((p.settings as Rec | undefined)?.personal as Rec | undefined) ?? (p.personal as Rec | undefined) ?? {};
  const training =
    ((p.settings as Rec | undefined)?.training as Rec | undefined) ?? (p.training as Rec | undefined) ?? {};
  const w = numOf(personal.weight);
  const sex = personal.sex === 'female' || personal.sex === 'male' ? personal.sex : null;
  const eqRaw = training.equipment;
  const equipment = Array.isArray(eqRaw) ? eqRaw.map((x) => String(x)).filter(Boolean) : undefined;
  const mobRaw = training.mobilityRestrictions ?? (p.health as Rec | undefined)?.mobilityRestrictions;
  const mobility = Array.isArray(mobRaw) ? mobRaw.map((x) => String(x)) : [];
  return { weightKg: w, sex, equipment: equipment && equipment.length ? equipment : undefined, mobility };
}

function planOf(): Rec | null {
  const j = readJsonRecord('he_strength_sport_plan_v1');
  if (!j) return null;
  if (j.weeksData) return j;
  const plan = j.plan as Rec | undefined;
  if (plan && plan.weeksData) return plan;
  return null;
}

function causeInputSnapshot(
  st: Rec,
  wp: WLWeakPoint,
  ctx: {
    perWeek: number | null;
    acwrZone: string | null;
    vbtLossPct: number | null;
    ohsFailed: number | null;
    isppRatio: number | null;
    imtpStrengthDeficit: boolean;
    baseDivergenceKg: number | null;
  },
) {
  return diagnoseTAWeakCause({
    zone: wp,
    factSetsPerWeek: ctx.perWeek,
    acwrZone: ctx.acwrZone,
    vbtLossPct: ctx.vbtLossPct,
    ohsFailed: ctx.ohsFailed,
    isppRatio: ctx.isppRatio,
    barPathDeviation: strOf(st.barPath) || null,
    imtpStrengthDeficit: ctx.imtpStrengthDeficit,
    baseDivergenceKg: ctx.baseDivergenceKg,
  });
}

export function buildWlSnapshot(now: Date = new Date()): DiagDirectionSnapshot {
  const st = readJsonRecord(WL_KEY) ?? {};
  const facts: DiagFactItem[] = [];
  const gaps: DiagGapItem[] = [];
  const hypotheses: DiagHypothesisItem[] = [];
  const corrections: DiagCorrectionItem[] = [];
  const factsEvidence = new Set<string>(DIAG_CORE_EVIDENCE_IDS);

  const weakPoints = weakPointsOf(st);
  const profile = profileOf();
  const planData = planOf();
  const planAudit = auditTAPlan(planData as never);
  const taLevel = (planData?.inputSnapshot as Rec | undefined)?.level ?? planData?.level ?? 'intermediate';
  const compDate =
    ((planData?.inputSnapshot as Rec | undefined)?.competitionDate as string | undefined) ??
    (planData?.competitionDate as string | undefined) ??
    null;
  let seasonPhase: 'comp' | null = null;
  try {
    seasonPhase = seasonPhaseForCompetition(compDate || null);
  } catch {
    seasonPhase = null;
  }

  // ACWR по дневниковым sRPE — только если сессий достаточно (как в хабе).
  let acwrZone: string | null = null;
  try {
    const srpe = loadSRPESessions();
    if (srpe.length >= 2) acwrZone = acuteChronicRatio(toDailyLoads(srpe as never)).zone;
  } catch {
    acwrZone = null;
  }

  // OHS: считаем только если пользователь реально отмечал скрининг (дефолты — «чисто»).
  const ohsTouched =
    st.ohsHeelsFlat === false ||
    st.ohsKneeValgus === true ||
    st.ohsHipBelowParallel === false ||
    st.ohsTrunkUpright === false ||
    st.ohsArmsOverMidfoot === false ||
    st.ohsLumbarNeutral === false ||
    !!strOf(st.kneeToWallL) ||
    !!strOf(st.kneeToWallR) ||
    !!strOf(st.ankleDeg) ||
    !!strOf(st.heelRetest);
  let ohs: ReturnType<typeof assessOHS> | null = null;
  if (ohsTouched) {
    try {
      const ktw = diagnoseKneeToWallBilateral(numField(st, 'kneeToWallL'), numField(st, 'kneeToWallR'));
      ohs = assessOHS({
        heelsFlat: st.ohsHeelsFlat !== false,
        kneeValgus: st.ohsKneeValgus === true,
        hipBelowParallel: st.ohsHipBelowParallel !== false,
        trunkUpright: st.ohsTrunkUpright !== false,
        armsOverMidfoot: st.ohsArmsOverMidfoot !== false,
        lumbarNeutral: st.ohsLumbarNeutral !== false,
        kneeToWallCm: ktw.worseCm,
        ankleDorsiflexDeg: numField(st, 'ankleDeg'),
        heelRaiseRetest: st.heelRetest === 'better' ? true : st.heelRetest === 'same' ? false : null,
      });
    } catch {
      ohs = null;
    }
  }

  // VBT: потеря скорости best → last.
  const vbtBest = numField(st, 'vbtBest');
  const vbtLast = numField(st, 'vbtLast');
  const vbtWeight = numField(st, 'vbtWeight');
  const barLift = strOf(st.barLift) || 'snatch';
  let vbtLoss: ReturnType<typeof diagnoseVelocityLossSS> | null = null;
  if (vbtBest != null && vbtLast != null && vbtBest > 0) {
    try {
      const thr = thresholdForTALift(barLift);
      vbtLoss = diagnoseVelocityLossSS(vbtBest, vbtLast, thr as never, vbtWeight ?? undefined, barLift);
    } catch {
      vbtLoss = null;
    }
  }

  // FvR2 → база рывка → расхождение с ручной заявкой (как в хабе).
  let fvr: ReturnType<typeof computeFvR2> | null = null;
  {
    const l80 = numField(st, 'fvrLoad80');
    const v80 = numField(st, 'fvrVmax80');
    const l110 = numField(st, 'fvrLoad110');
    const v110 = numField(st, 'fvrVmax110');
    const hAcc = numField(st, 'fvrHAcc');
    const vt = numField(st, 'vbtVthres');
    if (l80 != null && v80 != null && l110 != null && v110 != null && vt != null) {
      try {
        fvr = computeFvR2({
          load80: l80,
          vmax80: v80,
          load110: l110,
          vmax110: v110,
          hAcc: hAcc ? hAcc : 0.8,
          vThres: vt,
        });
      } catch {
        fvr = null;
      }
    }
  }
  const snatchManual = numField(st, 'taSnatchMax');
  let snatchDiv: { divergent: boolean; diffKg: number | null; text: string | null } = {
    divergent: false,
    diffKg: null,
    text: null,
  };
  try {
    const fvrBase = strOf(st.fvrLift) === 'snatch' ? (fvr?.snatchTh ?? null) : null;
    snatchDiv = attemptBaseDivergence(fvrBase, snatchManual, 'snatch') as typeof snatchDiv;
  } catch {
    /* нет базы — нет кросс-чека */
  }

  // IMTP → профиль силы (strength_deficit).
  let imtpStrengthDeficit = false;
  const ispp = numField(st, 'isppKg');
  const imtpKg = numField(st, 'imtpKg');
  const isppRatio = ispp != null && imtpKg != null && imtpKg > 0 ? ispp / imtpKg : null;
  {
    try {
      const hasAny = [
        'imtpKg',
        'imtpRfd',
        'imtpDur',
        'imtpCountermove',
        'imtpBw',
        'ifpKg',
        'imtpImpulse',
        'ipstKg',
      ].some((k) => !!st[k]);
      if (hasAny) {
        const res = diagnoseTAImtp({
          peakForceN: imtpKg != null ? imtpKg * 9.81 : null,
          bodyweightKg: numField(st, 'imtpBw') ?? profile.weightKg ?? null,
          rfdNs: numField(st, 'imtpRfd'),
          durationS: numField(st, 'imtpDur'),
          countermovement: st.imtpCountermove === true,
          ifpPeakN: numField(st, 'ifpKg') != null ? (numField(st, 'ifpKg') as number) * 9.81 : null,
          impulseNs: numField(st, 'imtpImpulse'),
          ipstPeakN: numField(st, 'ipstKg') != null ? (numField(st, 'ipstKg') as number) * 9.81 : null,
        });
        imtpStrengthDeficit = res?.profile === 'strength_deficit';
      }
    } catch {
      imtpStrengthDeficit = false;
    }
  }

  // ── 01 Факты ──────────────────────────────────────────────────────────
  for (const wp of weakPoints) {
    facts.push({
      id: `weak:${wp}`,
      kind: 'test',
      label: `Слабая фаза: ${WL_WEAKPOINT_LABELS[wp]}`,
      value: 'отмечена в хабе',
      sourceRef: SRC,
    });
  }
  if (!weakPoints.length) {
    gaps.push({
      id: 'weak',
      label: 'Не отмечены слабые фазы — отметь фазу в «Рывок/Взятие/Толчок/База»',
      tab: 'snatch',
    });
  }

  if (ohs) {
    facts.push({
      id: 'ohs',
      kind: 'test',
      label: 'OHS-скрининг (6 сегментов)',
      value: `${ohs.totalScore}/6 · провалов ${ohs.failed}`,
      numeric: ohs.totalScore,
      unit: 'из 6',
      sourceRef: 'he_wl_diagnostics_hub_v1 · strength-sport-ohs.engine.ts',
    });
  } else {
    gaps.push({ id: 'ohs', label: 'OHS не отмечен — мобильность не проверена', tab: 'mobility' });
  }

  if (vbtLoss) {
    facts.push({
      id: 'vbt-loss',
      kind: 'test',
      label: `VBT: потеря скорости (${barLift === 'jerk' ? 'толчок' : barLift === 'clean' ? 'взятие' : 'рывок'})`,
      value: `${vbtLoss.lossPct}%`,
      numeric: vbtLoss.lossPct,
      unit: '%',
      sourceRef: 'he_wl_diagnostics_hub_v1 · strength-sport-vbt.engine.ts',
    });
  } else {
    gaps.push({ id: 'vbt', label: 'VBT: нет пары best/last (или пиковой скорости)', tab: 'vbt' });
  }

  const rotL = numField(st, 'leftMax');
  const rotR = numField(st, 'rightMax');
  if (rotL && rotR) {
    const diff = Math.round((Math.abs(rotL - rotR) / Math.max(rotL, rotR)) * 1000) / 10;
    facts.push({
      id: 'lr-asym',
      kind: 'measure',
      label: 'Асимметрия сторон (макс. вес)',
      value: `${diff}%`,
      numeric: diff,
      unit: '%',
      sourceRef: SRC,
    });
  }

  if (isppRatio != null) {
    facts.push({
      id: 'ispp-ratio',
      kind: 'test',
      label: 'ISPP / IMTP',
      value: `${Math.round(isppRatio * 100)}%`,
      numeric: Math.round(isppRatio * 100),
      unit: '%',
      sourceRef: SRC,
    });
  }

  if (strOf(st.barPath)) {
    facts.push({
      id: 'bar-path',
      kind: 'test',
      label: 'Траектория штанги',
      value: BAR_PATH_LABELS[strOf(st.barPath) as keyof typeof BAR_PATH_LABELS] ?? strOf(st.barPath),
      sourceRef: SRC,
    });
  }

  if (!planData) {
    gaps.push({
      id: 'plan',
      label: 'План ТА не найден — покрытие фаз по плану недоступно (причина по объёму будет неполной)',
    });
  } else if (planAudit.workWeeks > 0) {
    facts.push({
      id: 'plan-weeks',
      kind: 'diary',
      label: 'Рабочих недель в плане ТА',
      value: `${planAudit.workWeeks}`,
      numeric: planAudit.workWeeks,
      sourceRef: 'strength-sport-ta-plan-audit.engine.ts',
    });
  }

  // ── 02 Причина: гипотезы по каждой слабой фазе ───────────────────────
  const causeByWp = new Map<WLWeakPoint, ReturnType<typeof diagnoseTAWeakCause>>();
  for (const wp of weakPoints) {
    const cov = planAudit.byPhase?.[wp];
    const perWeek = cov && planAudit.workWeeks > 0 ? cov.sets / planAudit.workWeeks : null;
    try {
      const res = causeInputSnapshot(st, wp, {
        perWeek,
        acwrZone,
        vbtLossPct: vbtLoss?.lossPct ?? null,
        ohsFailed: ohs?.failed ?? null,
        isppRatio,
        imtpStrengthDeficit,
        baseDivergenceKg: snatchDiv.divergent ? snatchDiv.diffKg : null,
      });
      causeByWp.set(wp, res);
      hypotheses.push({
        id: `cause:${wp}`,
        label: `${WL_WEAKPOINT_LABELS[wp]}: ${TA_WEAK_CAUSE_LABELS[res.cause]} — ${res.text}`,
        confidence: normalizeConfidence(res.confidence),
        supporting: res.signals.length ? res.signals : [TA_WEAK_CAUSE_LABELS[res.cause]],
        contradicting: res.signals.length ? [] : ['сигналов мало — уверенность низкая'],
        causeRef: `ta:${res.cause}`,
      });
    } catch {
      /* движок не смог собрать вход — гипотезу не выдумываем */
    }
  }

  // ── 03 Коррекция: топ-3 по слабым фазам (ранжир движка) ──────────────
  const ranked: Array<{ wp: WLWeakPoint; item: ReturnType<typeof rankCorrectionsForTA>[number] }> = [];
  for (const wp of weakPoints) {
    try {
      const list = rankCorrectionsForTA(wp, {
        equipment: profile.equipment,
        mobilityRestrictions: profile.mobility,
        cause: (causeByWp.get(wp)?.cause ?? null) as TAWeakCause | null,
        seasonPhase,
      });
      for (const item of list) ranked.push({ wp, item });
    } catch {
      /* пул недоступен — коррекции не выдумываем */
    }
  }
  ranked.sort((a, b) => (b.item.score ?? 0) - (a.item.score ?? 0));
  const top3 = ranked.slice(0, 3);
  top3.forEach(({ wp, item }, idx) => {
    const p = item.protocol;
    corrections.push({
      id: `corr:${wp}:${item.id}`,
      priority: (idx + 1) as 1 | 2 | 3,
      title: `${WL_WEAKPOINT_LABELS[wp]} · ${item.name}`,
      goal: `Закрыть слабую фазу: ${WL_WEAKPOINT_LABELS[wp]}`,
      dose: `${p.sets}×${p.reps} @ ${p.pct}% · RIR ${p.rir} · темп ${p.tempo} · отдых ${p.restSeconds} с`,
      cue: item.rationale,
      why: item.rationale,
      sourceRef: 'strength-sport-ta-correction-rank.engine.ts',
      targetTab: 'correction',
      exerciseId: item.id,
    });
  });

  // ── 04 Упражнения: библиотека коррекций ТА ────────────────────────────
  const exercises: DiagDirectionSnapshot['exercises'] = [];
  for (const wp of weakPoints) {
    try {
      const picks = correctivesForWeakPoint(wp, {
        cause: (causeByWp.get(wp)?.cause ?? null) as never,
        level: taLevel as never,
        mobilityRestrictions: profile.mobility,
        equipment: profile.equipment,
        limit: 2,
      });
      for (const c of picks) {
        const p = c.protocolAdj;
        exercises.push({
          id: `ex:${wp}:${c.id}`,
          title: c.nameRu,
          target: `${WL_WEAKPOINT_LABELS[wp]} · ${c.phase}`,
          dosage: `${p.sets}×${p.reps} @ ${p.pct}% · RIR ${p.rir} · темп ${p.tempo} · отдых ${p.restSeconds} с`,
          cue: c.cues[0],
          regression: c.regression,
          progression: c.progression,
          sourceRef: `strength-sport-ta-corrective.engine.ts · ${c.source}`,
        });
      }
    } catch {
      /* библиотека недоступна — пусто */
    }
  }

  // ── 05 Техника: траектория штанги и OHS-драйвер ───────────────────────
  let technique: DiagTechniqueItem | null = null;
  const barPath = strOf(st.barPath);
  if (barPath && barPath in BAR_PATH_LABELS) {
    const dev = barPath as keyof typeof BAR_PATH_LABELS;
    const corrIds = BAR_PATH_CORRECTION[dev] ?? [];
    const names = corrIds.map((id) => getExerciseByIdFull(id)?.name ?? null).filter((x): x is string => !!x);
    const weak = diagnoseBarPath(barLift, dev).weak;
    technique = {
      error: `Траектория: ${BAR_PATH_LABELS[dev]}`,
      cue: names.length
        ? `Коррекции: ${names.join(' · ')}${weak ? ` · слабая фаза: ${WL_WEAKPOINT_LABELS[weak]}` : ''}`
        : `Коррекции: ${corrIds.join(', ')}`,
      drill: corrIds.length ? `Дрилл: ${corrIds.slice(0, 2).join(' → ')}` : undefined,
      recheck: 'Повторить видео/траекторию (xLoop, yMax, пик. скорость) и сравнить с прошлым замером',
      sourceRef: 'strength-sport-diagnostics.ts · strength-sport-barpath.engine.ts',
    };
  } else if (ohs && ohs.failed > 0) {
    const faults = (ohs.segments ?? []).filter((s) => !s.pass).map((s) => s.fault || s.driver || s.segment);
    technique = {
      error: `OHS: ${faults.join(' · ')}`,
      cue: ohs.primaryDriver ? `Драйвер: ${ohs.primaryDriver}` : ohs.recommendation,
      drill: ohs.needsPhysio ? undefined : ohs.recommendation,
      recheck: 'Повторить OHS-скрининг и снять снапшот в «Мобильности»',
      sourceRef: 'strength-sport-ohs.engine.ts',
    };
  }

  // ── 06 Динамика: история и честные дельты ─────────────────────────────
  const series: DiagDynamicsSeries[] = [];
  const deltas: DiagDynamicsDelta[] = [];

  // OHS-история
  const ohsHist = readJsonArray(TA_OHS_HIST_KEY) as unknown as OHSSnapshot[];
  const ohsPoints = Array.isArray(ohsHist)
    ? ohsHist
        .filter((h) => h && typeof h.date === 'string' && typeof h.score === 'number')
        .map((h) => ({ at: h.date, value: h.score as number }))
    : [];
  if (ohsPoints.length) {
    series.push({ id: 'ohs', label: 'OHS-скрининг', unit: 'из 6', points: ohsPoints });
    const tr = ohsScoreTrend(ohsHist);
    if (tr) {
      deltas.push({
        id: 'ohs',
        label: 'OHS-тренд',
        text: `Δ ${tr.delta >= 0 ? '+' : ''}${tr.delta}/6 за ${tr.n} замеров`,
        tone: tr.delta > 0 ? 'ok' : tr.delta < 0 ? 'warn' : 'muted',
      });
    }
  }

  // История слабых фаз
  const phaseHist = readJsonArray(TA_PHASE_HIST_KEY) as unknown as TAPhaseSnapshot[];
  if (phaseHist.length >= 2) {
    try {
      const t = taPhaseTrend(phaseHist);
      if (t) {
        deltas.push({
          id: 'phase',
          label: 'Слабые фазы',
          text: t.text || `Закрыто ${t.resolved}, держится ${t.persistent}`,
          tone: (t.resolved ?? 0) >= (t.fresh ?? 0) ? 'ok' : 'warn',
        });
      }
    } catch {
      /* нет тренда */
    }
  }

  // Сумма двоеборья / Sinclair
  try {
    const progHist = loadTAProgress();
    const progPoints = progHist
      .filter((p) => p && typeof p.date === 'string')
      .map((p) => ({ at: p.date, value: Math.round((p.snatchKg + p.cleanJerkKg) * 10) / 10 }));
    if (progPoints.length) {
      series.push({ id: 'total', label: 'Сумма двоеборья', unit: 'кг', points: progPoints });
      const sex = (strOf(st.progSex) || profile.sex || 'male') as string;
      const tr = taProgressTrend(progHist, sex, strOf(st.progCycle) || null);
      if (tr) {
        deltas.push({
          id: 'total',
          label: 'Сумма двоеборья',
          text: `Δ ${tr.totalDelta >= 0 ? '+' : ''}${tr.totalDelta} кг за ${tr.n} снимков`,
          tone: tr.totalDelta > 0 ? 'ok' : tr.totalDelta < 0 ? 'warn' : 'muted',
        });
      }
    }
  } catch {
    /* история недоступна */
  }

  // Split-jerk асимметрия
  const jerkHist = readJsonArray(SPLIT_JERK_HIST_KEY) as unknown as SplitJerkSnapshot[];
  if (jerkHist.length >= 2) {
    try {
      const tr = splitJerkTrend(jerkHist);
      if (tr) {
        deltas.push({
          id: 'split-jerk',
          label: 'Split-jerk асимметрия',
          text: `Δ ${tr.deltaPp >= 0 ? '+' : ''}${tr.deltaPp} п.п. за ${tr.n} замеров`,
          tone: tr.deltaPp <= 0 ? 'ok' : 'warn',
        });
      }
    } catch {
      /* нет тренда */
    }
  }

  // Мощность тяги
  const powerHist = readJsonArray(TA_PULLPOWER_HIST_KEY) as unknown as TAPullPowerSnapshot[];
  if (powerHist.length >= 2) {
    try {
      const tr = taPullPowerTrend(powerHist);
      if (tr) {
        deltas.push({
          id: 'pull-power',
          label: 'Мощность тяги',
          text: `Δ ${tr.deltaW >= 0 ? '+' : ''}${tr.deltaW} Вт за ${tr.n} замеров`,
          tone: tr.deltaW >= 0 ? 'ok' : 'muted',
        });
      }
    } catch {
      /* нет тренда */
    }
  }

  // Стабильность траектории (PCI) по трекингам
  try {
    const trackings = loadBarTracking();
    const loops = trackings.map((h) => h.xLoop).filter((v) => Number.isFinite(v));
    if (loops.length >= 2) {
      const pci = pciFromTrackings(loops);
      if (pci) {
        deltas.push({
          id: 'pci',
          label: 'Стабильность траектории (PCI)',
          text: `${pci.text} · трекингов: ${loops.length}`,
          tone: pci.pci >= 75 ? 'ok' : pci.pci >= 60 ? 'warn' : 'danger',
        });
      }
    }
  } catch {
    /* трекингов нет */
  }

  const dynamicsNote =
    series.length || deltas.length
      ? undefined
      : 'Истории пока нет: сохрани снапшот OHS / фаз / суммы в хабе — после повторного теста здесь появится дельта.';

  return {
    direction: 'wl',
    builtAt: now.toISOString(),
    facts,
    gaps,
    redFlags: [],
    hypotheses,
    corrections,
    exercises,
    technique,
    dynamics: {
      series,
      deltas,
      retests: [
        { id: 'ohs', label: 'OHS-скрининг', tab: 'mobility', hint: 'Снять снапшот OHS после повторного теста' },
        { id: 'vbt', label: 'VBT: потеря скорости', tab: 'vbt', hint: 'Ввести best/last и сравнить' },
        { id: 'phase', label: 'Слабая фаза', tab: 'correction', hint: 'Отметить фазы заново и сохранить снапшот' },
      ],
      ...(dynamicsNote ? { note: dynamicsNote } : {}),
    },
    evidenceIds: Array.from(factsEvidence),
    ...(ohsTouched || weakPoints.length ? {} : { note: 'Данных пока мало: отметь слабую фазу и пройди скрининг.' }),
  };
}
