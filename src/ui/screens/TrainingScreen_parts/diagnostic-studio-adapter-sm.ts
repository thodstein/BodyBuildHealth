/**
 * diagnostic-studio-adapter-sm.ts — снимок этапов для «Стронг · Стронгмен».
 *
 * Волна 2–3 студии: собирает «Причину» (диагноз слабых фаз стронга), «Коррекцию»,
 * «Упражнения», «Технику» и «Динамику» из существующего состояния
 * `he_strongman_diagnostics_hub_v1` и движков Стронга. Формулы и пороги не копируются:
 * вызовы идут в те же движки, что и у хаба (`diagnoseSMWeakCause`,
 * `correctivesForSMWeakPoint`, `smPoseCheckFromCsv`, `diagnoseCarrySway`, …).
 * Если данных нет — снимок остаётся пустым с честной заметкой, а не с выдуманными
 * числами. Адаптер только читает localStorage и никогда не пишет туда.
 */
import { loadHubDiaryFlatEntries } from '../../../engines/hub-diary.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import {
  SM_BIOMECH,
  SM_WEAKPOINT_LABELS,
  diagnoseLogDip,
  isValidSMWeakPoint,
  type SMWeakPoint,
} from '../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import {
  diagnoseSMWeakCause,
  SM_WEAK_CAUSE_LABELS,
  type SMWeakCause,
} from '../../../engines/strength-sport/strength-sport-sm-weak-cause.engine';
import {
  correctivesForSMWeakPoint,
  exIdForSMCorrective,
  smCatalogLookup,
  type SMCorrectiveProtocol,
  type SMCorrectiveRanked,
} from '../../../engines/strength-sport/strength-sport-sm-corrective.engine';
import {
  detectSMWeakFromDiary,
  smLiftKeyForWeakPoint,
  smWeeklySetsByLift,
} from '../../../engines/strength-sport/strength-sport-sm-diary.engine';
import { smPoseCheckFromCsv } from '../../../engines/strength-sport/strength-sport-sm-pose-check.engine';
import {
  diagnoseSMGripAsymmetry,
  smGripTrend,
  type SMGripSnapshot,
} from '../../../engines/strength-sport/strength-sport-sm-asymmetry.engine';
import { diagnoseGripCarry } from '../../../engines/strength-sport/strength-sport-sm-grip-carry.engine';
import { diagnoseYBT } from '../../../engines/strength-sport/strength-sport-sm-ybt.engine';
import {
  loadSMProgress,
  smProgressScore,
  smProgressTrend,
} from '../../../engines/strength-sport/strength-sport-sm-progress.engine';
import { auditSMPlan } from '../../../engines/strength-sport/strength-sport-sm-plan-audit.engine';
import {
  heazlewoodCheck,
  axialMomentCheck,
  mixedGripCheck,
} from '../../../engines/strength-sport/strength-sport-sm-safety.engine';
import { scoreSMBicepsRisk } from '../../../engines/strength-sport/strength-sport-sm-biceps-risk.engine';
import { stoneMoment } from '../../../engines/strength-sport/strength-sport-stone-moment.engine';
import { diagnoseCarrySway } from '../../../engines/strength-sport/strength-sport-video.engine';
import { diagnoseVelocityLossSS } from '../../../engines/strength-sport/strength-sport-vbt.engine';
import { assessOHS, ohsScoreTrend, type OHSSnapshot } from '../../../engines/strength-sport/strength-sport-ohs.engine';
import { DIAG_CORE_EVIDENCE_IDS } from './diagnostic-studio-evidence';
import { normalizeConfidence, numOf, readJsonArray, readJsonRecord, strOf } from './diagnostic-studio-stages';
import type {
  DiagCorrectionItem,
  DiagDirectionSnapshot,
  DiagDynamicsDelta,
  DiagDynamicsSeries,
  DiagExerciseItem,
  DiagFactItem,
  DiagGapItem,
  DiagHypothesisItem,
  DiagTechniqueItem,
} from './diagnostic-studio-stages';

const SM_KEY = 'he_strongman_diagnostics_hub_v1';
const SRC = 'he_strongman_diagnostics_hub_v1';
const SM_OHS_HIST_KEY = 'he_sm_ohs_hist_v1';
const SM_GRIP_HIST_KEY = 'he_sm_grip_hist_v1';
const PLAN_KEY = 'he_strength_sport_plan_v1';

type Rec = Record<string, unknown>;

const arrStr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Число из поля состояния: пустая строка/boolean/мусор → null (а не 0, как у Number('')). */
function numVal(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') return numOf(v);
  return null;
}

const numField = (st: Rec, key: string): number | null => numVal(st[key]);

const posField = (st: Rec, key: string): number | null => {
  const n = numField(st, key);
  return n != null && n > 0 ? n : null;
};

/** ID-опции чипов хаба → SM-фаза (паритет с PRESS_OPTS/CARRY_OPTS/LOAD_OPTS/GRIP_OPTS). */
const SM_OPT_TO_WP: Record<string, SMWeakPoint> = {
  press_start: 'log_dip',
  jerk_lockout: 'log_lockout',
  jerk_drive: 'log_drive',
  log_clean: 'log_clean',
  squat_bottom: 'yoke_pickup',
  squat_mid: 'yoke_walk',
  pull_start: 'farmers_pickup',
  yoke_turn: 'yoke_turn',
  farmers_carry: 'farmers_carry',
  stone_off_floor_opt: 'stone_off_floor',
  stone_load_opt: 'stone_load',
  bag_press: 'stone_lap',
  grip: 'farmers_grip',
  core: 'core_brace',
  conditioning: 'conditioning',
  grip_support: 'grip_support',
};

const SM_EQUIP_RU: Record<string, string> = {
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  machine: 'Тренажёр',
  cable: 'Блоки',
  plate: 'Диски',
  other: 'Прочее',
  bodyweight: 'Свой вес',
  universal: 'Универсальное',
};

const SM_MEASURE_DEFS: Array<{ key: string; label: string; unit: string }> = [
  { key: 'yokeKg', label: 'Йок: рабочий вес', unit: 'кг' },
  { key: 'farmersKg', label: 'Фермер: рабочий вес', unit: 'кг' },
  { key: 'stoneKg', label: 'Камень: рабочий вес', unit: 'кг' },
  { key: 'logKg', label: 'Лог: рабочий вес', unit: 'кг' },
  { key: 'axleKg', label: 'Аксель: рабочий вес', unit: 'кг' },
  { key: 'gripHoldSec', label: 'Хват support: удержание', unit: 'с' },
  { key: 'pinchHoldSec', label: 'Хват pinch: удержание', unit: 'с' },
  { key: 'axleHoldSec', label: 'Хват crush (axle): удержание', unit: 'с' },
  { key: 'corePlankSec', label: 'Кор: планка', unit: 'с' },
  { key: 'farmersHoldSec', label: 'Фермер: холд', unit: 'с' },
  { key: 'logHoldSec', label: 'Лог: холд', unit: 'с' },
  { key: 'deadliftKg', label: 'Тяга (аксель/становая)', unit: 'кг' },
  { key: 'bodyweightKg', label: 'Вес тела', unit: 'кг' },
  { key: 'axleDohKg', label: 'Аксель DOH: вес', unit: 'кг' },
  { key: 'platformHeightCm', label: 'Высота платформы', unit: 'см' },
  { key: 'diameterCm', label: 'Диаметр лога', unit: 'см' },
];

function weakPointsOf(st: Rec): SMWeakPoint[] {
  // Миграция дублей id из loadWeak (как в хабе: press_start/pull_start/squat_bottom → load-опции).
  const loadMigrated = arrStr(st.loadWeak).map((x) =>
    x === 'press_start'
      ? 'bag_press'
      : x === 'pull_start'
        ? 'stone_off_floor_opt'
        : x === 'squat_bottom'
          ? 'stone_load_opt'
          : x,
  );
  const raw = [...arrStr(st.pressWeak), ...arrStr(st.carryWeak), ...loadMigrated, ...arrStr(st.gripWeak)];
  const valid: SMWeakPoint[] = [];
  for (const id of raw) {
    const wp = SM_OPT_TO_WP[id] ?? id;
    if (isValidSMWeakPoint(wp)) valid.push(wp);
  }
  return Array.from(new Set(valid)).slice(0, 4);
}

/** Ограничения подвижности из профиля (как smProfileMobility в хабе). */
function profileMobility(): string[] {
  try {
    const p = readJsonRecord('he_profile_v2') ?? {};
    const settings = (p.settings as Rec | undefined) ?? {};
    const training = ((settings.training as Rec | undefined) ?? (p.training as Rec | undefined) ?? {}) as Rec;
    const health = ((settings.health as Rec | undefined) ?? (p.health as Rec | undefined) ?? {}) as Rec;
    const raw = training.mobilityRestrictions ?? health.mobilityRestrictions;
    return Array.isArray(raw) ? raw.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

function planOf(): Rec | null {
  const j = readJsonRecord(PLAN_KEY);
  if (!j) return null;
  if (j.weeksData) return j;
  const plan = j.plan as Rec | undefined;
  if (plan && plan.weeksData) return plan;
  return null;
}

function doseText(p: SMCorrectiveProtocol): string {
  return `${p.sets}×${p.reps} @ ${p.pct}% · RIR ${p.rir} · темп ${p.tempo} · отдых ${p.restSeconds} с`;
}

function poseTechniqueOf(st: Rec): DiagTechniqueItem | null {
  const csv = strOf(st.poseCsv);
  if (!csv) return null;
  try {
    const lift = strOf(st.poseLift) || 'yoke_walk';
    const sex = strOf(st.poseSex) || null;
    const parsed = smPoseCheckFromCsv(csv, lift, sex);
    if (!parsed || parsed.result.verdict === 'ok') return null;
    const lines = Array.isArray(parsed.result.lines) ? parsed.result.lines : [];
    const issues = lines.filter((l) => !/—\s*норма\b/i.test(l) && !/вариант нормы/i.test(l));
    const issue = issues[0] ?? lines[0];
    if (!issue) return null;
    const parts = String(issue).split(' — ');
    const head = (parts[0] ?? '').trim() || String(issue);
    const tail = parts.slice(1).join(' — ').trim() || 'Сверь углы с нормой и повтори проход';
    const liftLabel = /log|press|axle/i.test(lift) ? 'лог' : /farmer/i.test(lift) ? 'фермер' : 'йок';
    return {
      error: `Углы (${liftLabel}): ${head}`,
      cue: tail,
      recheck: 'Повторить разбор углов по CSV после коррекции и сравнить с прошлым',
      sourceRef: 'strength-sport-sm-pose-check.engine.ts',
    };
  } catch {
    return null;
  }
}

export function buildSmSnapshot(now: Date = new Date()): DiagDirectionSnapshot {
  const st = readJsonRecord(SM_KEY) ?? {};
  const facts: DiagFactItem[] = [];
  const gaps: DiagGapItem[] = [];
  const redFlags: string[] = [];
  const hypotheses: DiagHypothesisItem[] = [];
  const corrections: DiagCorrectionItem[] = [];
  const exercises: DiagExerciseItem[] = [];
  const factsEvidence = new Set<string>(DIAG_CORE_EVIDENCE_IDS);

  const weakPoints = weakPointsOf(st);

  // ── OHS: считаем только если пользователь реально отмечал скрининг (дефолты — «чисто») ──
  const ohsTouched =
    st.ohsHeelsFlat === false ||
    st.ohsKneeValgus === true ||
    st.ohsHipBelowParallel === false ||
    st.ohsTrunkUpright === false ||
    st.ohsArmsOverMidfoot === false ||
    st.ohsLumbarNeutral === false ||
    numField(st, 'kneeToWallCm') != null ||
    numField(st, 'ankleDeg') != null ||
    !!strOf(st.heelRetest);
  let ohs: ReturnType<typeof assessOHS> | null = null;
  if (ohsTouched) {
    try {
      ohs = assessOHS({
        heelsFlat: st.ohsHeelsFlat !== false,
        kneeValgus: st.ohsKneeValgus === true,
        hipBelowParallel: st.ohsHipBelowParallel !== false,
        trunkUpright: st.ohsTrunkUpright !== false,
        armsOverMidfoot: st.ohsArmsOverMidfoot !== false,
        lumbarNeutral: st.ohsLumbarNeutral !== false,
        kneeToWallCm: numField(st, 'kneeToWallCm'),
        ankleDorsiflexDeg: numField(st, 'ankleDeg'),
        heelRaiseRetest: st.heelRetest === 'better' ? true : st.heelRetest === 'same' ? false : null,
      });
    } catch {
      ohs = null;
    }
  }

  // ── Sway / yoke sway ──────────────────────────────────────────────────
  const swayCm = numField(st, 'swayCm') ?? numField(st, 'yokeSwayCm');
  const swayOwn = numField(st, 'swayCm');
  const yokeSwayOwn = numField(st, 'yokeSwayCm');

  // ── VBT: потеря скорости best → last (пороги хаба: carry/stone 15%, log 10%) ──
  const vbtPairs: Array<{
    key: string;
    label: string;
    bestKey: string;
    lastKey: string;
    weightKey: string;
    threshold: number;
    lift: 'yoke_walk' | 'atlas_stone' | 'log_press';
  }> = [
    {
      key: 'yoke',
      label: 'йок',
      bestKey: 'vbtYokeBest',
      lastKey: 'vbtYokeLast',
      weightKey: 'yokeKg',
      threshold: 15,
      lift: 'yoke_walk',
    },
    {
      key: 'stone',
      label: 'камень',
      bestKey: 'vbtStoneBest',
      lastKey: 'vbtStoneLast',
      weightKey: 'stoneKg',
      threshold: 15,
      lift: 'atlas_stone',
    },
    {
      key: 'log',
      label: 'лог',
      bestKey: 'vbtLogBest',
      lastKey: 'vbtLogLast',
      weightKey: 'logKg',
      threshold: 10,
      lift: 'log_press',
    },
  ];
  const vbtResults: Array<{
    key: string;
    label: string;
    lift: string;
    loss: ReturnType<typeof diagnoseVelocityLossSS>;
  }> = [];
  for (const pair of vbtPairs) {
    const best = numField(st, pair.bestKey);
    const last = numField(st, pair.lastKey);
    if (best == null || last == null || best <= 0) continue;
    try {
      const loss = diagnoseVelocityLossSS(
        best,
        last,
        pair.threshold as never,
        posField(st, pair.weightKey) ?? undefined,
        pair.lift,
      );
      if (loss) vbtResults.push({ key: pair.key, label: pair.label, lift: pair.lift, loss });
    } catch {
      /* одна пара не посчиталась — остальные проверяем */
    }
  }
  const primaryVbt = vbtResults[0]?.loss ?? null;

  // ── Хват: асимметрия L/R, провалы tri-modal (как в хабе) ───────────────
  let gripAsym: ReturnType<typeof diagnoseSMGripAsymmetry> = null;
  try {
    gripAsym = diagnoseSMGripAsymmetry({
      leftKg: posField(st, 'leftMax'),
      rightKg: posField(st, 'rightMax'),
    });
  } catch {
    gripAsym = null;
  }
  let gripFails = 0;
  {
    const g = numField(st, 'gripHoldSec');
    const p = numField(st, 'pinchHoldSec');
    const a = numField(st, 'axleHoldSec');
    if (g != null && g < 30) gripFails++;
    if (p != null && p < 20) gripFails++;
    if (a != null && a < 30) gripFails++;
    const gripWeakRaw = arrStr(st.gripWeak);
    if (gripWeakRaw.includes('grip') || gripWeakRaw.includes('grip_support')) gripFails = Math.max(gripFails, 1);
    if (gripFails > 3) gripFails = 3;
  }

  // ── Лог-дип ───────────────────────────────────────────────────────────
  const bwKg = posField(st, 'bodyweightKg');
  const logKg = posField(st, 'logKg');
  const dipCm = posField(st, 'logDipCm');
  const dipMs = posField(st, 'logDipMs');
  let logDip: ReturnType<typeof diagnoseLogDip> = null;
  if (dipCm != null) {
    try {
      logDip = diagnoseLogDip(dipCm, dipMs != null ? dipMs / 1000 : null, bwKg, logKg);
    } catch {
      logDip = null;
    }
  }

  // ── План стронга: аудит покрытия 16 фаз ──────────────────────────────
  const planData = planOf();
  let planAudit: ReturnType<typeof auditSMPlan> | null = null;
  if (planData) {
    try {
      planAudit = auditSMPlan(planData as never);
    } catch {
      planAudit = null;
    }
  }

  // ── 01 Факты ──────────────────────────────────────────────────────────
  for (const wp of weakPoints) {
    facts.push({
      id: `weak:${wp}`,
      kind: 'test',
      label: `Слабая фаза: ${SM_WEAKPOINT_LABELS[wp]}`,
      value: 'отмечена в хабе',
      sourceRef: SRC,
    });
  }
  if (!weakPoints.length) {
    gaps.push({
      id: 'weak',
      label: 'Не отмечены слабые фазы — отметь фазу в «Жим/Переноски/Загрузки/Хват»',
      tab: 'press',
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
      sourceRef: `${SRC} · strength-sport-ohs.engine.ts`,
    });
  } else {
    gaps.push({ id: 'ohs', label: 'OHS не отмечен — мобильность не проверена', tab: 'mobility' });
  }

  for (const def of SM_MEASURE_DEFS) {
    const n = posField(st, def.key);
    if (n == null) continue;
    facts.push({
      id: `measure:${def.key}`,
      kind: 'measure',
      label: def.label,
      value: `${n} ${def.unit}`,
      numeric: n,
      unit: def.unit,
      sourceRef: SRC,
    });
  }

  if (swayOwn != null) {
    facts.push({
      id: 'sway',
      kind: 'video',
      label: 'Sway (качание при переноске)',
      value: `${swayOwn} см`,
      numeric: swayOwn,
      unit: 'см',
      sourceRef: SRC,
    });
  }
  if (yokeSwayOwn != null) {
    facts.push({
      id: 'yoke-sway',
      kind: 'video',
      label: 'Sway йока',
      value: `${yokeSwayOwn} см`,
      numeric: yokeSwayOwn,
      unit: 'см',
      sourceRef: SRC,
    });
  }

  for (const item of vbtResults) {
    facts.push({
      id: `vbt-loss:${item.key}`,
      kind: 'test',
      label: `VBT: потеря скорости (${item.label})`,
      value: `${item.loss.lossPct}%`,
      numeric: item.loss.lossPct,
      unit: '%',
      sourceRef: `${SRC} · strength-sport-vbt.engine.ts`,
    });
  }
  if (!vbtResults.length) {
    gaps.push({
      id: 'vbt',
      label: 'VBT: нет пары best/last (скорость йок/камень/лог)',
      tab: 'video',
    });
  }

  if (gripAsym) {
    facts.push({
      id: 'grip-asym',
      kind: 'measure',
      label: 'Асимметрия хвата L/R',
      value: `${gripAsym.diffPct}%`,
      numeric: gripAsym.diffPct,
      unit: '%',
      sourceRef: `${SRC} · strength-sport-sm-asymmetry.engine.ts`,
    });
  } else {
    gaps.push({ id: 'grip', label: 'Хват: нет пары лев/прав — асимметрия не проверена', tab: 'mobility' });
  }

  if (logDip) {
    facts.push({
      id: 'log-dip',
      kind: 'test',
      label: 'Дип лога (глубина/время)',
      value: logDip.text,
      numeric: logDip.depthCm,
      unit: 'см',
      sourceRef: `${SRC} · strength-sport-sm-biomechanics.engine.ts`,
    });
  }

  if (planData) {
    if (planAudit && planAudit.workWeeks > 0) {
      facts.push({
        id: 'plan-weeks',
        kind: 'diary',
        label: 'Рабочих недель в плане стронга',
        value: `${planAudit.workWeeks}`,
        numeric: planAudit.workWeeks,
        sourceRef: 'strength-sport-sm-plan-audit.engine.ts',
      });
    }
  } else {
    gaps.push({
      id: 'plan',
      label: 'План стронга не найден — покрытие фаз по плану недоступно (причина по объёму будет неполной)',
    });
  }

  // ── 02 Причина: гипотезы по каждой слабой фазе ───────────────────────
  let acwrZone: string | null = null;
  try {
    const srpe = loadSRPESessions();
    if (srpe.length >= 2) {
      const res = acuteChronicRatio(toDailyLoads(srpe as never)) as { zone?: string } | null;
      acwrZone = res && typeof res.zone === 'string' ? res.zone : null;
    }
  } catch {
    acwrZone = null;
  }

  let weeklySetsByLift: Record<string, number> = {};
  let diaryWeaks: Array<{ lift: string; label: string; deltaPct: number }> = [];
  try {
    const logs = loadHubDiaryFlatEntries();
    weeklySetsByLift = smWeeklySetsByLift(logs);
    diaryWeaks = detectSMWeakFromDiary(logs);
  } catch {
    weeklySetsByLift = {};
    diaryWeaks = [];
  }

  let gripLimitsCarry: boolean | null = null;
  try {
    const dropsRaw = numField(st, 'gripDrops');
    const g = diagnoseGripCarry({
      farmersHoldSec: posField(st, 'farmersHoldSec'),
      runTimeSec: posField(st, 'gripRunSec'),
      dropsPerRun: dropsRaw != null && dropsRaw >= 0 ? dropsRaw : null,
      pickupMs: posField(st, 'pickupMs'),
    });
    gripLimitsCarry = g?.gripLimitsCarry ?? null;
  } catch {
    gripLimitsCarry = null;
  }

  let ybtAntAsymCm: number | null = null;
  let ybtUqAsymCm: number | null = null;
  try {
    const ybt = diagnoseYBT({
      antLeftCm: posField(st, 'ybtAntL'),
      antRightCm: posField(st, 'ybtAntR'),
      legLengthCm: posField(st, 'ybtLegLen'),
      pmLeftCm: posField(st, 'ybtPmL'),
      pmRightCm: posField(st, 'ybtPmR'),
      plLeftCm: posField(st, 'ybtPlL'),
      plRightCm: posField(st, 'ybtPlR'),
      uqLeftCm: posField(st, 'ybtUqL'),
      uqRightCm: posField(st, 'ybtUqR'),
    });
    ybtAntAsymCm = ybt?.antAsymCm ?? null;
    ybtUqAsymCm = ybt?.uqAsymCm ?? null;
  } catch {
    ybtAntAsymCm = null;
    ybtUqAsymCm = null;
  }

  const causeByWp = new Map<SMWeakPoint, ReturnType<typeof diagnoseSMWeakCause>>();
  for (const wp of weakPoints) {
    try {
      const liftKey = smLiftKeyForWeakPoint(wp);
      const e1rmDeltaPct =
        diaryWeaks.find((d) => String(d.lift).toLowerCase().includes(String(wp).split('_')[0]))?.deltaPct ?? null;
      const res = diagnoseSMWeakCause({
        zone: wp,
        factSetsPerWeek: (weeklySetsByLift as Record<string, number>)[liftKey] ?? null,
        e1rmDeltaPct,
        e1rmSessions: 2,
        acwrZone,
        vbtLossPct: primaryVbt?.lossPct ?? null,
        ohsFailed: ohs?.failed ?? null,
        gripFails,
        swayCm,
        asymmetryPct: gripAsym?.diffPct ?? null,
        gripLimitsCarry,
        ybtAntAsymCm,
        ybtUqAsymCm,
      });
      causeByWp.set(wp, res);
      hypotheses.push({
        id: `cause:${wp}`,
        label: `${SM_WEAKPOINT_LABELS[wp]}: ${SM_WEAK_CAUSE_LABELS[res.cause]} — ${res.text}`,
        confidence: normalizeConfidence(res.confidence),
        supporting: res.signals.length ? res.signals : [SM_WEAK_CAUSE_LABELS[res.cause]],
        contradicting: res.signals.length ? [] : ['сигналов мало — уверенность низкая'],
        causeRef: `sm:${res.cause}`,
      });
    } catch {
      /* движок не смог собрать вход — гипотезу не выдумываем */
    }
  }

  // ── 03 Коррекция + 04 Упражнения: библиотека коррекций Стронга ───────
  const corrLevel = strOf(st.corrLevel) || 'intermediate';
  const corrEquipment = arrStr(st.corrEquipment);
  const corrFatigue = st.corrFatigue === true;
  const mobilityRestrictions = profileMobility();
  const corrByWp = new Map<SMWeakPoint, SMCorrectiveRanked[]>();
  const flat: Array<{ wp: SMWeakPoint; c: SMCorrectiveRanked }> = [];
  for (const wp of weakPoints) {
    let list: SMCorrectiveRanked[] = [];
    try {
      list = correctivesForSMWeakPoint(wp, {
        cause: (causeByWp.get(wp)?.cause ?? null) as SMWeakCause | null,
        level: corrLevel,
        equipment: corrEquipment,
        fatigueSensitive: corrFatigue,
        mobilityRestrictions,
      });
    } catch {
      list = [];
    }
    corrByWp.set(wp, list);
    for (const c of list) flat.push({ wp, c });
  }
  flat.sort((a, b) => (b.c.score ?? 0) - (a.c.score ?? 0));
  flat.slice(0, 3).forEach(({ wp, c }, idx) => {
    const p = c.protocolAdj ?? c.protocol;
    corrections.push({
      id: `corr:${wp}:${c.id}`,
      priority: (idx + 1) as 1 | 2 | 3,
      title: `${SM_WEAKPOINT_LABELS[wp]} · ${c.target}`,
      goal: `Закрыть слабую фазу: ${SM_WEAKPOINT_LABELS[wp]}`,
      dose: doseText(p),
      cue: c.cues[0] ?? '',
      why: c.doseNote,
      regression: c.regression,
      progression: c.progression,
      sourceRef: 'strength-sport-sm-corrective.engine.ts',
      targetTab: 'correction',
      exerciseId: exIdForSMCorrective(c) || c.id,
    });
  });

  for (const wp of weakPoints) {
    const list = corrByWp.get(wp) ?? [];
    for (const c of list.slice(0, 2)) {
      const exId = exIdForSMCorrective(c) || c.id;
      let equipment: string | undefined;
      try {
        const rawEq = smCatalogLookup(exId).equipment;
        if (rawEq) equipment = SM_EQUIP_RU[rawEq] ?? rawEq;
      } catch {
        equipment = undefined;
      }
      exercises.push({
        id: `ex:${wp}:${c.id}`,
        title: c.target,
        target: SM_WEAKPOINT_LABELS[wp],
        dosage: doseText(c.protocolAdj ?? c.protocol),
        cue: c.cues[0] ?? '',
        regression: c.regression,
        progression: c.progression,
        ...(equipment ? { equipment } : {}),
        exerciseId: exId,
        sourceRef: c.source,
      });
    }
  }

  // ── 05 Техника: CSV углов → sway → дип лога → OHS ─────────────────────
  let technique: DiagTechniqueItem | null = poseTechniqueOf(st);

  if (!technique && swayCm != null && swayCm > 0) {
    try {
      const d = diagnoseCarrySway(swayCm);
      if (d.severity !== 'ok') {
        const bio = SM_BIOMECH.yoke_walk;
        technique = {
          error: `Качание при переноске: ${d.text}`,
          cue: bio.loadCues,
          drill: bio.corrections.length ? `Дрилл: ${bio.corrections.slice(0, 2).join(' → ')}` : undefined,
          recheck: 'Повторить замер sway (видео сбоку, 30 кадр/с) и сравнить с прошлым замером',
          sourceRef: 'strength-sport-video.engine.ts · strength-sport-sm-biomechanics.engine.ts',
        };
      }
    } catch {
      /* диагностика sway недоступна */
    }
  }

  if (!technique && logDip && logDip.verdict !== 'ok') {
    const bio = SM_BIOMECH.log_dip;
    technique = {
      error: logDip.text,
      cue: bio.loadCues,
      drill: bio.corrections.length ? `Дрилл: ${bio.corrections.slice(0, 2).join(' → ')}` : undefined,
      recheck: 'Повторить замер дипа (глубина/время) и сравнить с прошлым замером',
      sourceRef: 'strength-sport-sm-biomechanics.engine.ts',
    };
  }

  if (!technique && ohs && ohs.failed > 0) {
    const faults = (ohs.segments ?? []).filter((s) => !s.pass).map((s) => s.fault || s.driver || s.segment);
    technique = {
      error: `OHS: ${faults.join(' · ')}`,
      cue: ohs.primaryDriver ? `Драйвер: ${ohs.primaryDriver}` : ohs.recommendation,
      drill: ohs.needsPhysio ? undefined : ohs.recommendation,
      recheck: 'Повторить OHS-скрининг и снять снапшот в «Мобильности»',
      sourceRef: 'strength-sport-ohs.engine.ts',
    };
  }

  // ── Красные флаги: безопасность бицепса и осевая нагрузка ─────────────
  const addFlag = (s: string | null | undefined) => {
    if (s && !redFlags.includes(s)) redFlags.push(s);
  };
  const armsBent = st.armsBent === true;
  const mixGrip = strOf(st.mixGrip) || 'overhand';
  const workPct = numField(st, 'workPct');

  try {
    const hz = heazlewoodCheck({
      eventId: 'atlas_stone_load',
      armsBent: armsBent || undefined,
      loadPct: workPct,
    });
    for (const w of hz.warnings) addFlag(w);
  } catch {
    /* noop */
  }
  try {
    addFlag(mixedGripCheck(mixGrip, 'axle_deadlift'));
  } catch {
    /* noop */
  }
  try {
    const axial = axialMomentCheck({
      yokeKg: posField(st, 'yokeKg'),
      bodyweightKg: bwKg,
      carryMeters: (posField(st, 'yokeKg') != null ? 20 : 0) + (posField(st, 'farmersKg') != null ? 40 : 0),
      stoneMomentNm: (() => {
        const s = posField(st, 'stoneKg');
        if (s == null) return null;
        try {
          const sm = stoneMoment({
            loadKg: s,
            diameterCm: posField(st, 'diameterCm') ?? 40,
            torsoAngleDeg: 45,
            heightCm: posField(st, 'platformHeightCm') ?? 140,
            athleteHeightCm: posField(st, 'anthroHeight') ?? 178,
          });
          return sm?.momentNm ?? null;
        } catch {
          return null;
        }
      })(),
      axialSets: (posField(st, 'yokeKg') != null ? 6 : 0) + (posField(st, 'farmersKg') != null ? 6 : 0),
    });
    if (axial.risk === 'high') addFlag(axial.text);
  } catch {
    /* noop */
  }
  try {
    const bicepsRisk = scoreSMBicepsRisk({
      stonePlanned: posField(st, 'stoneKg') != null,
      mixedGrip: mixGrip === 'mixed',
      intensityPct: workPct,
      armsBent,
      gripFails,
      historyBiceps: st.bicepsHistory === true,
    });
    if (bicepsRisk.gate) {
      const line = bicepsRisk.lines[bicepsRisk.lines.length - 1];
      addFlag(line);
    }
  } catch {
    /* noop */
  }

  // ── 06 Динамика: история OHS / прогресса / хвата ──────────────────────
  const series: DiagDynamicsSeries[] = [];
  const deltas: DiagDynamicsDelta[] = [];

  const ohsHist = readJsonArray(SM_OHS_HIST_KEY) as unknown as OHSSnapshot[];
  const ohsPoints = (Array.isArray(ohsHist) ? ohsHist : [])
    .filter(
      (h) =>
        h &&
        typeof h === 'object' &&
        typeof h.date === 'string' &&
        typeof h.score === 'number' &&
        Number.isFinite(h.score),
    )
    .map((h) => ({ at: h.date, value: h.score }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (ohsPoints.length) {
    series.push({ id: 'ohs', label: 'OHS-скрининг', unit: 'из 6', points: ohsPoints });
    if (ohsPoints.length >= 2) {
      try {
        const tr = ohsScoreTrend(ohsHist);
        if (tr) {
          deltas.push({
            id: 'ohs',
            label: 'OHS-тренд',
            text: `Δ ${tr.delta >= 0 ? '+' : ''}${tr.delta}/6 за ${tr.n} замеров`,
            tone: tr.delta > 0 ? 'ok' : tr.delta < 0 ? 'warn' : 'muted',
          });
        }
      } catch {
        /* нет тренда */
      }
    }
  }

  try {
    const progHist = loadSMProgress();
    const progClean = (Array.isArray(progHist) ? progHist : []).filter(
      (e) => e && typeof e === 'object' && typeof e.date === 'string' && e.date.trim() !== '',
    );
    const progPoints = progClean
      .map((e) => ({ at: e.date, value: smProgressScore(e) }))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    if (progPoints.length) {
      series.push({ id: 'progress', label: 'Снапшот прогресса', unit: 'балл', points: progPoints });
      if (progClean.length >= 2) {
        try {
          const tr = smProgressTrend(progClean);
          if (tr) {
            deltas.push({
              id: 'progress',
              label: 'Прогресс (йок/фермер/лог/камень)',
              text: `Δ ${tr.scoreDelta >= 0 ? '+' : ''}${tr.scoreDelta} балла · снимков: ${tr.n}`,
              tone: tr.scoreDelta > 0 ? 'ok' : tr.scoreDelta < 0 ? 'warn' : 'muted',
            });
          }
        } catch {
          /* нет тренда */
        }
      }
    }
  } catch {
    /* история прогресса недоступна */
  }

  const gripHist = readJsonArray(SM_GRIP_HIST_KEY) as unknown as SMGripSnapshot[];
  const gripSnapshotClean = (Array.isArray(gripHist) ? gripHist : []).filter(
    (h) =>
      h &&
      typeof h === 'object' &&
      typeof h.date === 'string' &&
      typeof h.diffPct === 'number' &&
      Number.isFinite(h.diffPct),
  );
  if (gripSnapshotClean.length) {
    series.push({
      id: 'grip',
      label: 'Асимметрия хвата L/R',
      unit: '%',
      points: gripSnapshotClean
        .map((h) => ({ at: h.date, value: h.diffPct }))
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)),
    });
    if (gripSnapshotClean.length >= 2) {
      try {
        const tr = smGripTrend(gripSnapshotClean);
        if (tr) {
          deltas.push({
            id: 'grip',
            label: 'Асимметрия хвата',
            text: `Δ ${tr.deltaPp >= 0 ? '+' : ''}${tr.deltaPp} п.п. за ${tr.n} замеров`,
            tone: tr.deltaPp <= 0 ? 'ok' : 'warn',
          });
        }
      } catch {
        /* нет тренда */
      }
    }
  }

  const dynamicsNote =
    series.length || deltas.length
      ? undefined
      : 'Истории пока нет: сохрани снапшот OHS, прогресса или хвата в хабе — после повторного теста здесь появится дельта.';

  return {
    direction: 'strongman',
    builtAt: now.toISOString(),
    facts,
    gaps,
    redFlags,
    hypotheses,
    corrections,
    exercises,
    technique,
    dynamics: {
      series,
      deltas,
      retests: [
        {
          id: 'ohs',
          label: 'OHS-скрининг',
          tab: 'mobility',
          hint: 'Снять снапшот OHS в «Мобильности» после повторного теста',
        },
        {
          id: 'progress',
          label: 'Снапшот прогресса',
          tab: 'video',
          hint: 'Сохранить снапшот прогресса (йок/фермер/лог/камень) во вкладке «Видео»',
        },
        { id: 'grip', label: 'Хват: лев/прав', tab: 'mobility', hint: 'Снять снапшот хвата L/R в «Мобильности»' },
      ],
      ...(dynamicsNote ? { note: dynamicsNote } : {}),
    },
    evidenceIds: Array.from(factsEvidence),
    ...(ohsTouched || weakPoints.length ? {} : { note: 'Данных пока мало: отметь слабую фазу и пройди OHS-скрининг.' }),
  };
}
