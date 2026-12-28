/**
 * diagnostic-studio-adapter-arm.ts — снимок этапов для «Арм · Армрестлинг/армлифтинг».
 *
 * Волна 2–3 студии: собирает факты, «Причину» (гипотезы по мёртвым точкам),
 * «Коррекцию», «Упражнения», «Технику» и «Динамику» из существующего состояния
 * `he_arm_diagnostics_hub_v4` (+ P1-настройки `he_arm_diagnostics_hub_p1`) и
 * движков ARM. Формулы и пороги не копируются: вызовы идут в те же движки, что
 * и у хаба (`diagnoseArmWeakCause`, `rankCorrectionsForArm`, `ARM_CORRECTIONS`,
 * `estimateArmAngles`, `diagnoseVbt`, `buildDynamicReport`, …).
 *
 * Адаптер только читает localStorage (никогда не пишет) и не гейтит чтение уже
 * сохранённых данных согласием: пустые ключи → честный пустой снимок с заметкой.
 */
import { getArmExerciseById } from '../../../core/exercise-catalog-arm';
import {
  ARM_BIOMECH,
  ARM_WEAK_POINTS,
  isArmWeakPoint,
  vbtThresholdForWeakPoint,
  phaseForArmAngle,
  autoValidateArmAngles,
  type ArmWeakPoint,
} from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_CORRECTIONS, type ArmCorrectionInfo } from '../../../engines/arm/arm-weakpoint-corrections';
import { diagnoseArmWeakCause, type ArmWeakCauseResult } from '../../../engines/arm/arm-weak-cause.engine';
import { rankCorrectionsForArm, type ArmRankedCorrection } from '../../../engines/arm/arm-correction-rank.engine';
import { doseForCause, doseLabel } from '../../../engines/arm/arm-correction-dose.engine';
import { drillsForPhase, roleLabel } from '../../../engines/arm/arm-correction-pro2.engine';
import {
  estimateArmAngles,
  validateArmAngles,
  recommendAnglesForTechnique,
  type ArmWorkingDirection,
} from '../../../engines/arm/arm-motion-capture.engine';
import { diagnoseVbt, type VbtAdvice } from '../../../engines/arm/arm-vbt-capture.engine';
import {
  buildDynamicReport,
  type ArmDynamicTest,
  type ArmForceTrial,
} from '../../../engines/arm/arm-dynamic-force.engine';
import { resolveArmLevelByTests } from '../../../engines/arm/arm-benchmarks.engine';
import { estimateForceVector } from '../../../engines/arm/arm-force-capture.engine';
import { assessArmMobility, mobilityFailForWeakPoint } from '../../../engines/arm/arm-mobility.engine';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import {
  armVolumeHistory28d,
  detectArmWeakByE1rm,
  type ArmDiarySession,
  type ArmMuscleTrend,
} from '../../../engines/arm/arm-diary-weak-detection.engine';
import {
  computeArmPerMuscleACWR,
  worstArmAcwrZone,
  type ArmAcwrDaySession,
  type ArmMuscleAcwr,
} from '../../../engines/arm/arm-acwr.engine';
import {
  buildWeeklyStats,
  fatigueTrend,
  forceTrend,
  type WeeklyForceStats,
} from '../../../engines/arm/arm-force-history.store';
import { bilateralTrend, type BilateralHistEntry } from '../../../engines/arm/arm-bilateral.engine';
import { PLATFORM_WR, type PlatformLogEntry } from '../../../engines/arm/arm-platform.engine';
import { redFlagLabel } from '../../../engines/arm/arm-redflags.store';
import { isArmMatchPhase, diagnoseMatchPhase } from '../../../engines/arm/arm-match-phases.engine';
import { auditArmPlan } from '../../../engines/arm/arm-plan-audit.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import { DIAG_CORE_EVIDENCE_IDS } from './diagnostic-studio-evidence';
import { isoDay, readJsonArray, readJsonRecord } from './diagnostic-studio-stages';
import type { DiagConfidence } from './diagnostic-studio-case';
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
import {
  HUB_DIRECTION_RU,
  HUB_TECHNIQUE_RU,
  WP_LABEL_SHORT,
  armExerciseRu,
  causeRu,
  fTestRu,
  matchPhaseRu,
  mobilityFailRu,
} from './arm-hub-shared';

const ARM_KEY = 'he_arm_diagnostics_hub_v4';
const ARM_P1_KEY = 'he_arm_diagnostics_hub_p1';
const SRC = 'he_arm_diagnostics_hub_v4';
const SRC_P1 = 'he_arm_diagnostics_hub_p1';
/** Ключи тех же сторов, что читают движки ARM (сами лоадеры гейтятся согласием — читаем сырой JSON). */
const FORCE_TRIALS_KEY = 'he_arm_force_trials';
const MEASURE_HIST_KEY = 'he_arm_measure_history';
const BILATERAL_HIST_KEY = 'he_arm_asymmetry_hist';
const PLATFORM_LOG_KEY = 'he_arm_platform_log';
const REDFLAGS_KEY = 'he_arm_diag_redflags';

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

/** Строковое поле состояния: пусто/не строка → '' (число → строка, устойчивость к битому JSON). */
function textOf(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

/** Необязательное число из строкового поля хаба: пусто/нечисло → null (не 0). */
function optNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Положительное число (0/отрицательное/пусто → null). */
function posNum(v: unknown): number | null {
  const n = optNum(v);
  return n != null && n > 0 ? n : null;
}

function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
}

function parseSleepHours(v: unknown): number | null {
  const n = optNum(v);
  return n != null && n > 0 && n <= 24 ? n : null;
}

function parsePainScore(v: unknown): number | null {
  const n = optNum(v);
  return n != null && n >= 0 && n <= 10 ? n : null;
}

/** Число повторов VBT: целое положительное (как parseInt в хабе, но пусто → null). */
function numOfReps(v: unknown): number | null {
  const n = optNum(v);
  if (n == null || n <= 0) return null;
  return Math.trunc(n);
}

/** Числовая уверенность движка (0..1) → три уровня кейса (честная граница). */
function confidenceFromNumber(n: number): DiagConfidence {
  if (!Number.isFinite(n)) return 'low';
  if (n >= 0.75) return 'high';
  if (n >= 0.5) return 'medium';
  return 'low';
}

function weakPointsOf(st: Rec): ArmWeakPoint[] {
  const arr = strArr(st.weakPoints).map((x) => x.trim());
  return Array.from(new Set(arr))
    .filter((x): x is ArmWeakPoint => isArmWeakPoint(x))
    .slice(0, 3);
}

function profileOf(): { equipment?: string[]; mobility: string[] } {
  const p = readJsonRecord('he_profile_v2') ?? {};
  const settings = isRec(p.settings) ? p.settings : {};
  const trainingSrc = isRec(settings.training) ? settings.training : isRec(p.training) ? p.training : {};
  const healthSrc = isRec(settings.health) ? settings.health : isRec(p.health) ? p.health : {};
  const eqRaw = trainingSrc.equipment;
  const equipment = Array.isArray(eqRaw) ? eqRaw.map((x) => String(x)).filter(Boolean) : undefined;
  const mobility = Array.from(
    new Set([...strArr(healthSrc.mobilityRestrictions), ...strArr(trainingSrc.mobilityRestrictions)]),
  );
  return { equipment: equipment && equipment.length ? equipment : undefined, mobility };
}

function readArmPlan(): Rec | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan');
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRec(parsed)) return null;
    const inner = parsed.plan;
    if (isRec(inner) && Array.isArray(inner.weeks)) return inner;
    if (Array.isArray(parsed.weeks)) return parsed;
    return null;
  } catch {
    return null;
  }
}

function inPlanIdsOf(plan: Rec | null): string[] {
  const ids = new Set<string>();
  if (!plan || !Array.isArray(plan.weeks)) return [];
  for (const w of plan.weeks) {
    if (!isRec(w) || !Array.isArray(w.sessions)) continue;
    for (const s of w.sessions) {
      if (!isRec(s) || !Array.isArray(s.exercises)) continue;
      for (const ex of s.exercises) {
        if (!isRec(ex)) continue;
        const id = ex.exerciseId;
        if (typeof id === 'string' && id) ids.add(id);
      }
    }
  }
  return Array.from(ids);
}

/** Доза базы точки — тот же формат, что `baseDoseLabel` в `arm-hub-correction-tab.tsx`. */
function baseDoseLabel(c: ArmCorrectionInfo): string {
  const parts: string[] = [
    `${c.sets}×${c.repsRange[0]}–${c.repsRange[1]} @${Math.round(c.intensityPct * 100)}%`,
    `RIR ${c.rir}`,
  ];
  if (c.holdSeconds) parts.push(`холд ${c.holdSeconds}с`);
  if (c.tempo) parts.push(c.tempo);
  return parts.join(' · ');
}

export function buildArmSnapshot(now: Date = new Date()): DiagDirectionSnapshot {
  const st: Rec = readJsonRecord(ARM_KEY) ?? {};
  const p1: Rec = readJsonRecord(ARM_P1_KEY) ?? {};
  const facts: DiagFactItem[] = [];
  const gaps: DiagGapItem[] = [];
  const hypotheses: DiagHypothesisItem[] = [];
  const corrections: DiagCorrectionItem[] = [];
  const exercises: DiagDirectionSnapshot['exercises'] = [];
  const redFlags: string[] = [];

  const todayIso = isoDay(now);
  const weakPoints = weakPointsOf(st);
  const profile = profileOf();
  const plan = readArmPlan();
  let armAudit: ReturnType<typeof auditArmPlan> = null;
  if (plan) {
    try {
      armAudit = auditArmPlan(plan as never);
    } catch {
      armAudit = null;
    }
  }
  const inPlanIds = inPlanIdsOf(plan);

  // ── P1: мобильность (ROM-тест), сон, боль ──────────────────────────────
  const mobWristFlex = p1.mobWristFlex !== false;
  const mobWristExt = p1.mobWristExt !== false;
  const mobPron = p1.mobPron !== false;
  const mobSup = p1.mobSup !== false;
  const mobElbow = p1.mobElbow !== false;
  const mobRetest: '' | 'better' | 'same' = p1.mobRetest === 'better' || p1.mobRetest === 'same' ? p1.mobRetest : '';
  // Дефолты P1 — «всё ок» (true); снимок считает тест пройденным только при отличии.
  const mobTouched = !mobWristFlex || !mobWristExt || !mobPron || !mobSup || !mobElbow || !!mobRetest;
  let armMobility: ReturnType<typeof assessArmMobility> | null = null;
  if (mobTouched) {
    try {
      armMobility = assessArmMobility({
        wristFlexOk: mobWristFlex,
        wristExtOk: mobWristExt,
        pronOk: mobPron,
        supOk: mobSup,
        elbowExtOk: mobElbow,
        reverseRetest: mobRetest,
      });
    } catch {
      armMobility = null;
    }
  }
  const sleep = parseSleepHours(p1.sleepHours);
  const painElbow = parsePainScore(p1.painElbow);
  const painWrist = parsePainScore(p1.painWrist);
  const mvPhaseRaw = textOf(p1.mvPhase).toLowerCase();
  const mvPhase = isArmMatchPhase(mvPhaseRaw) ? mvPhaseRaw : null;

  // ── Углы РУ/РА/кисти (дефолты хаба 110°/90°/10° не считаем данными) ─────
  const elbowNum = posNum(st.elbowDeg);
  const foreNum = optNum(st.forearmDeg);
  const wristNum = optNum(st.wristDeg);
  const dirRaw = textOf(st.direction);
  const direction: ArmWorkingDirection = dirRaw === 'to_little' || dirRaw === 'to_thumb' ? dirRaw : 'to_middle';
  const anglesEntered =
    (elbowNum != null && elbowNum !== 110) ||
    (foreNum != null && foreNum !== 90) ||
    (wristNum != null && wristNum !== 10) ||
    direction !== 'to_middle';
  const techniqueName = textOf(st.technique) || 'balanced';
  let angles: ReturnType<typeof estimateArmAngles> | null = null;
  let angleValid: ReturnType<typeof validateArmAngles> | null = null;
  let recAngles: ReturnType<typeof recommendAnglesForTechnique> | null = null;
  let autoPoint: ArmWeakPoint | null = null;
  if (anglesEntered) {
    angles = estimateArmAngles({
      elbowDeg: elbowNum ?? 110,
      forearmDeg: foreNum ?? 90,
      wristDeg: wristNum ?? 10,
      direction,
    });
    angleValid = validateArmAngles(angles);
    recAngles = recommendAnglesForTechnique(techniqueName);
    try {
      autoPoint = phaseForArmAngle({
        elbowDeg: angles.elbowDeg,
        wristDeg: angles.wristDeg,
        forearmDeg: angles.forearmDeg,
        technique: techniqueName,
      });
    } catch {
      autoPoint = null;
    }
  }

  // ── Тесты силы F/t (4 теста Bezkorovainyi) + асимметрия L/R ────────────
  const bwNum = posNum(st.bwKg) ?? 80;
  const sideKg = posNum(st.sideKg);
  const backKg = posNum(st.backKg);
  const leftKg = posNum(st.leftKg);
  const rightKg = posNum(st.rightKg);
  const dynamicTrials: ArmForceTrial[] = [];
  const addTrial = (exercise: ArmDynamicTest, kgKey: string, msKey: string, tKey: string) => {
    const kg = posNum(st[kgKey]);
    const ms = posNum(st[msKey]);
    if (kg == null || ms == null) return;
    const t = posNum(st[tKey]);
    dynamicTrials.push({
      exercise,
      forceKg: kg,
      timeMs: ms,
      bwKg: bwNum,
      ...(t != null ? { t05FMs: t } : {}),
    });
  };
  addTrial('finger_flex', 'fingerKg', 'fingerMs', 'fingerT05Ms');
  addTrial('hammer', 'hammerKg', 'hammerMs', 'hammerT05Ms');
  addTrial('hook', 'hookKg', 'hookMs', 'hookT05Ms');
  addTrial('cup', 'cupKg', 'cupMs', 'cupT05Ms');
  if (leftKg != null && rightKg != null) {
    // Как в хабе: синтетические L/R-пробы дают только асимметрию, не метрики F/t.
    dynamicTrials.push({ exercise: 'hook', forceKg: leftKg, timeMs: 1200, bwKg: bwNum, hand: 'left', synthetic: true });
    dynamicTrials.push({
      exercise: 'hook',
      forceKg: rightKg,
      timeMs: 1200,
      bwKg: bwNum,
      hand: 'right',
      synthetic: true,
    });
  }
  let dynamicReport: ReturnType<typeof buildDynamicReport> | null = null;
  try {
    dynamicReport = buildDynamicReport(dynamicTrials);
  } catch {
    dynamicReport = null;
  }
  let asymPct: number | null = null;
  if (leftKg != null && rightKg != null) {
    try {
      asymPct = estimateForceVector({ leftKg, rightKg }).asymmetryPct ?? null;
    } catch {
      asymPct = null;
    }
    if (asymPct == null && dynamicReport?.asymmetry) asymPct = dynamicReport.asymmetry.asymmetryPct;
  }

  // ── VBT: потеря скорости best → last (как в хабе) ──────────────────────
  let vbt: VbtAdvice | null = null;
  {
    const vw = posNum(st.vbtWeight);
    const vr = numOfReps(st.vbtReps);
    const vv = optNum(st.vbtVel);
    if (vw != null && vr != null && vv != null) {
      const wp0 = weakPoints[0];
      const ex0 = wp0 ? ARM_CORRECTIONS[wp0]?.exercises[0] : undefined;
      const v2 = posNum(st.vbtVel2);
      const mk = (vel: number) => ({ weight: vw, reps: vr, velocityMs: vel, exerciseId: ex0, weakPoint: wp0 });
      try {
        vbt = diagnoseVbt(v2 != null ? [mk(vv), mk(v2)] : [mk(vv)]);
      } catch {
        vbt = null;
      }
    }
  }

  // ── Уровень по бенчмаркам (вход причины strength) ──────────────────────
  const benchRes = (() => {
    try {
      const coc = optNum(st.cocLevel);
      return resolveArmLevelByTests({
        wristCurlLb: posNum(st.wristCurlLb) ?? undefined,
        pronHoldSec: posNum(st.pronHoldSec) ?? undefined,
        cupHoldSec: posNum(st.cupHoldSec) ?? undefined,
        cocLevel: coc != null && coc >= 0 ? coc : undefined,
        rtKg: posNum(st.rtKg) ?? undefined,
        sideKg: sideKg ?? undefined,
        bwKg: bwNum,
      });
    } catch {
      return { level: 'beginner' as const, avgScore: 0, details: [] };
    }
  })();

  // ── ACWR (sRPE-дневник) и tendon-ACWR — как в хабе (факт, без новых порогов) ──
  let acwr: { ratio: number } | null = null;
  try {
    const srpe = loadSRPESessions();
    if (srpe.length >= 2) {
      const r = acuteChronicRatio(toDailyLoads(srpe));
      acwr = { ratio: Math.round(r.ratio * 100) / 100 };
    }
  } catch {
    acwr = null;
  }
  let tendonAcwr: { ratio: number } | null = null;
  try {
    const srpe = loadSRPESessions() as unknown as Array<Record<string, unknown>>;
    if (srpe.length >= 3) {
      const TENDON = new Set([
        'wrist_flexors',
        'wrist_extensors',
        'pronators',
        'supinators',
        'risers',
        'thumb',
        'ulnar_deviators',
        'radial_deviators',
      ]);
      const tendonOnly = srpe.filter((s) => {
        if (!Array.isArray(s.exercises)) return true;
        return (s.exercises as unknown[]).some((e) => isRec(e) && TENDON.has(String(e.muscle ?? '')));
      });
      if (tendonOnly.length >= 3) {
        const dl = toDailyLoads(tendonOnly as never);
        if (dl.length >= 5) {
          const r = acuteChronicRatio(dl);
          tendonAcwr = { ratio: Math.round(r.ratio * 100) / 100 };
        }
      }
    }
  } catch {
    tendonAcwr = null;
  }

  // ── Дневник → объём 28д, e1RM-тренды, per-muscle ACWR ──────────────────
  let diarySessions: ArmDiarySession[] = [];
  try {
    diarySessions = loadHubDiarySessions() as unknown as ArmDiarySession[];
  } catch {
    diarySessions = [];
  }
  let hist: Record<string, number[]> = {};
  try {
    hist = armVolumeHistory28d(diarySessions, todayIso);
  } catch {
    hist = {};
  }
  let diaryTrends: ArmMuscleTrend[] = [];
  try {
    diaryTrends = detectArmWeakByE1rm(diarySessions, todayIso);
  } catch {
    diaryTrends = [];
  }
  let perMuscleAcwr: Record<string, ArmMuscleAcwr> = {};
  try {
    perMuscleAcwr = computeArmPerMuscleACWR(diarySessions as unknown as ArmAcwrDaySession[], todayIso);
  } catch {
    try {
      perMuscleAcwr = computeArmPerMuscleACWR([]);
    } catch {
      perMuscleAcwr = {};
    }
  }

  // ── 01 Факты ────────────────────────────────────────────────────────────
  for (const wp of weakPoints) {
    facts.push({
      id: `weak:${wp}`,
      kind: 'test',
      label: `Мёртвая точка: ${WP_LABEL_SHORT[wp]}`,
      value: 'отмечена в хабе',
      sourceRef: `${SRC} · arm-biomechanics.engine.ts`,
    });
  }
  if (!weakPoints.length) {
    gaps.push({
      id: 'weak',
      label: 'Не отмечены мёртвые точки (1–3) — выбери в «Кисть/Ротация»',
      tab: 'wrist',
    });
  }

  if (plan && armAudit) {
    facts.push({
      id: 'plan-coverage',
      kind: 'diary',
      label: 'Покрытие мёртвых точек планом',
      value: `${armAudit.covered.length}/${ARM_WEAK_POINTS.length} (${armAudit.coveragePct}%)`,
      numeric: armAudit.coveragePct,
      unit: '%',
      sourceRef: 'he_arm_plan_saved · arm-plan-audit.engine.ts',
    });
  } else if (!plan) {
    gaps.push({
      id: 'plan',
      label: 'План арм не найден — покрытие точек по плану недоступно (причина по объёму будет неполной)',
    });
  }

  const axleImpl = textOf(st.axleImpl) || 'saxon';
  const axleLabel = axleImpl === 'apollon' ? "Apollon's Axle" : 'Saxon bar';
  const MEASURES: Array<{
    key: string;
    label: string;
    unit: string;
    allowZero?: boolean;
    skipDefault?: string;
  }> = [
    { key: 'rtKg', label: 'Rolling Thunder', unit: 'кг' },
    { key: 'axleKg', label: axleLabel, unit: 'кг' },
    { key: 'excalKg', label: 'Excalibur', unit: 'кг' },
    { key: 'pinchSec', label: 'Pinch hold', unit: 'с' },
    { key: 'sideKg', label: 'Боковое давление', unit: 'кг' },
    { key: 'backKg', label: 'Тяга на себя (back pressure)', unit: 'кг' },
    { key: 'leftKg', label: 'Сила левой', unit: 'кг' },
    { key: 'rightKg', label: 'Сила правой', unit: 'кг' },
    // Вес тела по умолчанию '80' — это дефолт хаба, не замер: не отдаём как данные.
    { key: 'bwKg', label: 'Вес тела', unit: 'кг', skipDefault: '80' },
    { key: 'wristCurlLb', label: 'Wrist curl 1ПМ', unit: 'lb' },
    { key: 'pronHoldSec', label: 'Pronation hold', unit: 'с' },
    { key: 'cupHoldSec', label: 'Cup hold', unit: 'с' },
    { key: 'cocLevel', label: 'CoC уровень', unit: 'ур.', allowZero: true },
    { key: 'erKg', label: 'Внешняя ротация плеча', unit: 'кг' },
    { key: 'irKg', label: 'Внутренняя ротация плеча', unit: 'кг' },
  ];
  let measureCount = 0;
  for (const m of MEASURES) {
    const raw = st[m.key];
    if (m.skipDefault != null && textOf(raw) === m.skipDefault) continue;
    const n = optNum(raw);
    if (n == null) continue;
    if (!(m.allowZero ? n >= 0 : n > 0)) continue;
    measureCount += 1;
    facts.push({
      id: `m:${m.key}`,
      kind: 'measure',
      label: m.label,
      value: `${n} ${m.unit}`,
      numeric: n,
      unit: m.unit,
      sourceRef: SRC,
    });
  }
  if (!measureCount) {
    gaps.push({
      id: 'measurements',
      label: 'Нет замеров хвата/давления — заполни RT, Axle, Pinch, Side/Back в «Хват»/«Давление»',
      tab: 'grip',
    });
  }

  if (angles && angleValid) {
    facts.push({
      id: 'angles',
      kind: 'measure',
      label: 'Углы РУ/РА/кисти',
      value: `локоть ${angles.elbowDeg}° · предплечье ${angles.forearmDeg}° · кисть ${angles.wristDeg}° · ${
        HUB_DIRECTION_RU[angles.direction] ?? angles.direction
      }`,
      sourceRef: `${SRC} · arm-motion-capture.engine.ts`,
    });
    facts.push({
      id: 'angles-valid',
      kind: 'test',
      label: 'Проверка углов РУ',
      value: angleValid.valid ? 'в допуске' : angleValid.warnings.join(' · '),
      sourceRef: 'arm-motion-capture.engine.ts',
    });
  } else {
    gaps.push({
      id: 'angles',
      label: 'Углы РУ/РА/кисти не введены — в хабе стоят дефолтные 110°/90°/10°',
      tab: 'wrist',
    });
  }

  if (asymPct != null) {
    facts.push({
      id: 'asym',
      kind: 'measure',
      label: 'Асимметрия L/R',
      value: `${asymPct}%`,
      numeric: asymPct,
      unit: '%',
      sourceRef: `${SRC} · arm-force-capture.engine.ts`,
    });
  }

  const forceTestIds: ArmDynamicTest[] = ['finger_flex', 'hammer', 'hook', 'cup'];
  let forceTestsCount = 0;
  if (dynamicReport) {
    for (const id of forceTestIds) {
      const m = dynamicReport.metrics[id];
      if (!m) continue;
      forceTestsCount += 1;
      facts.push({
        id: `ft:${id}`,
        kind: 'test',
        label: `F/t: ${fTestRu(id)}`,
        value: `${m.ftIndex} кг/с · F ${m.fMax} кг за ${m.tMax} мс`,
        numeric: m.ftIndex,
        unit: 'кг/с',
        sourceRef: `${SRC} · arm-dynamic-force.engine.ts`,
      });
    }
    if (dynamicReport.avgFt != null) {
      facts.push({
        id: 'ft-avg',
        kind: 'test',
        label: 'F/t — среднее по 4 тестам',
        value: `${dynamicReport.avgFt} кг/с`,
        numeric: dynamicReport.avgFt,
        unit: 'кг/с',
        sourceRef: 'arm-dynamic-force.engine.ts',
      });
    }
  }
  if (!forceTestsCount) {
    gaps.push({
      id: 'force',
      label: 'Нет тестов силы F/t (4 теста: пальцы/молот/крюк/кисть) — заполни в «Сила»',
      tab: 'strength',
    });
  }

  if (vbt && vbt.velocityLossPct != null) {
    facts.push({
      id: 'vbt-loss',
      kind: 'test',
      label: 'VBT: потеря скорости',
      value: `${vbt.velocityLossPct}%`,
      numeric: vbt.velocityLossPct,
      unit: '%',
      sourceRef: `${SRC} · arm-vbt-capture.engine.ts`,
    });
  }
  if (vbt && vbt.e1RM != null) {
    facts.push({
      id: 'vbt-e1rm',
      kind: 'test',
      label: 'VBT: e1RM (Epley, оценка)',
      value: `${vbt.e1RM} кг`,
      numeric: vbt.e1RM,
      unit: 'кг',
      sourceRef: 'arm-vbt-capture.engine.ts',
    });
  }
  if (!vbt || vbt.velocityLossPct == null) {
    gaps.push({
      id: 'vbt',
      label: 'VBT: нет двух замеров скорости (best → last) — потеря не рассчитана',
      tab: 'grip',
    });
  }

  if (armMobility) {
    const failsRu = armMobility.fails.map((f) => mobilityFailRu(f)).join(', ');
    facts.push({
      id: 'mobility',
      kind: 'test',
      label: 'ROM-тест мобильности',
      value: `${armMobility.score}/100 · провалов ${armMobility.failedCount}${failsRu ? ` (${failsRu})` : ''}`,
      numeric: armMobility.score,
      unit: 'из 100',
      sourceRef: `${SRC_P1} · arm-mobility.engine.ts`,
    });
  } else {
    gaps.push({
      id: 'mobility',
      label: 'Мобильность не отмечена — ROM-тест (кисть/предплечье/локоть) не пройден',
      tab: 'recovery',
    });
  }

  if (sleep != null) {
    facts.push({
      id: 'sleep',
      kind: 'diary',
      label: 'Сон (P1)',
      value: `${sleep} ч`,
      numeric: sleep,
      unit: 'ч',
      sourceRef: SRC_P1,
    });
  }

  // ── Red flags: скрининг из стора + боль P1 (только наличие, без порогов) ──
  try {
    const log = readJsonArray(REDFLAGS_KEY);
    const lastEntry = log.length ? log[log.length - 1] : null;
    if (isRec(lastEntry)) {
      for (const id of strArr(lastEntry.ids)) {
        redFlags.push(
          `Red-flag: ${redFlagLabel(id)} — сначала врач + return-to-pull, тесты после (скрининг, не диагноз)`,
        );
      }
    }
  } catch {
    /* битый лог red-flags — без флагов */
  }
  if (painElbow != null && painElbow > 0) {
    redFlags.push(
      `Боль в локте ${painElbow}/10 (P1) — учесть в нагрузке; при острой/ночной боли остановить тесты и к врачу (не диагноз)`,
    );
  }
  if (painWrist != null && painWrist > 0) {
    redFlags.push(
      `Боль в кисти ${painWrist}/10 (P1) — учесть в нагрузке; при острой/ночной боли остановить тесты и к врачу (не диагноз)`,
    );
  }

  // ── 02 Причина: гипотезы по мёртвым точкам (входы как в хабе) ──────────
  const causesByWp = new Map<ArmWeakPoint, ArmWeakCauseResult>();
  const sideRef = Math.max(30, bwNum * 0.6);
  const backRef = Math.max(40, bwNum * 0.8);
  const sideR = sideKg != null ? sideKg / sideRef : null;
  const backR = backKg != null ? backKg / backRef : null;
  for (const wp of weakPoints) {
    const bio = ARM_BIOMECH[wp];
    const factSetsWeek = armAudit?.byPoint?.[wp]?.setsLastWeek ?? null;
    const m0 = bio?.weakMuscles?.[0];
    const h = m0 && hist[m0] ? hist[m0] : [];
    const trend = diaryTrends.find((t) => bio?.weakMuscles?.includes(t.muscle));
    const th = vbtThresholdForWeakPoint(wp);
    const gz = acwr ? (acwr.ratio >= 1.5 ? 'danger' : acwr.ratio >= 1.3 ? 'caution' : 'ok') : null;
    const pmz = worstArmAcwrZone(perMuscleAcwr, bio?.weakMuscles ?? []);
    const rankZ = (z: string) => (z === 'danger' || z === 'dangerous' ? 2 : z === 'caution' ? 1 : 0);
    const acwrMerged = [gz, pmz].filter((z): z is string => !!z).sort((a, b) => rankZ(b) - rankZ(a))[0] ?? null;
    const refRatio = wp.startsWith('side_')
      ? sideR
      : wp.startsWith('back_')
        ? backR
        : sideR != null && backR != null
          ? Math.min(sideR, backR)
          : (sideR ?? backR);
    try {
      const res = diagnoseArmWeakCause({
        point: wp,
        factSetsWeek,
        hist28: h.length ? h : factSetsWeek != null ? [factSetsWeek] : [],
        e1rmDeltaPct: trend ? trend.deltaPct : null,
        e1rmSessions: trend ? trend.sessions : 0,
        acwrZone: acwrMerged,
        tendonAcwrZone: tendonAcwr
          ? tendonAcwr.ratio >= 1.5
            ? 'danger'
            : tendonAcwr.ratio >= 1.3
              ? 'caution'
              : 'ok'
          : null,
        mobilityFail: mobilityFailForWeakPoint(armMobility?.fails ?? [], wp),
        vbtLossPct: vbt?.velocityLossPct ?? null,
        vbtWarnPct: th.warnPct,
        vbtStopPct: th.stopPct,
        sleepHours: sleep,
        benchLevel: benchRes.level,
        sideBackRefRatio: refRatio,
      });
      causesByWp.set(wp, res);
      const conf = confidenceFromNumber(res.confidence);
      hypotheses.push({
        id: `cause:${wp}`,
        label: `${WP_LABEL_SHORT[wp]}: ${causeRu(res.cause)} — ${res.fix}`,
        confidence: conf,
        supporting: res.evidence.length ? res.evidence : [causeRu(res.cause)],
        ...(conf === 'low'
          ? { contradicting: ['уверенность низкая (< 0.5): сигналов мало — проверь причину повторным замером'] }
          : {}),
        causeRef: `arm:${res.cause}`,
      });
    } catch {
      /* движок не смог собрать вход — гипотезу не выдумываем */
    }
  }

  // ── 03 Коррекция: топ-3 по мёртвым точкам (ранжир движка) ──────────────
  const invalidAngles = new Set<string>();
  if (anglesEntered && angles) {
    try {
      const rows = autoValidateArmAngles(
        { elbow: angles.elbowDeg, wrist: angles.wristDeg, forearm: angles.forearmDeg },
        weakPoints,
      );
      for (const r of rows) if (!r.valid) invalidAngles.add(String(r.weakPoint));
    } catch {
      /* без углового бонуса ранжира */
    }
  }
  const levelRaw = textOf(st.level);
  const failurePoint = textOf(st.failurePoint).toLowerCase();
  const mobilityRestrictions = Array.from(new Set([...profile.mobility, ...(armMobility?.fails ?? [])]));
  const rankedByWp = new Map<ArmWeakPoint, ArmRankedCorrection[]>();
  const rankedAll: Array<{ wp: ArmWeakPoint; item: ArmRankedCorrection }> = [];
  for (const wp of weakPoints) {
    try {
      const list = rankCorrectionsForArm(wp, {
        level: levelRaw || undefined,
        cause: causesByWp.get(wp)?.cause,
        asymPct,
        inPlanIds,
        equipment: profile.equipment,
        mobilityRestrictions,
        failurePoint: failurePoint || null,
        matchPhase: mvPhase,
        angleOutOfRange: invalidAngles.has(wp),
        vbtLossPct: vbt?.velocityLossPct ?? null,
      });
      rankedByWp.set(wp, list);
      for (const item of list) rankedAll.push({ wp, item });
    } catch {
      /* пул недоступен — коррекции не выдумываем */
    }
  }
  rankedAll.sort((a, b) => b.item.score - a.item.score);
  rankedAll.slice(0, 3).forEach(({ wp, item }, idx) => {
    const cause = causesByWp.get(wp)?.cause ?? null;
    let dose: string | undefined;
    try {
      const d = doseForCause(wp, cause);
      if (d) dose = doseLabel(d);
    } catch {
      dose = undefined;
    }
    const bio = ARM_BIOMECH[wp];
    corrections.push({
      id: `corr:${wp}:${item.id}`,
      priority: (idx + 1) as 1 | 2 | 3,
      title: `${WP_LABEL_SHORT[wp]} · ${item.name || armExerciseRu(item.id)}`,
      goal: `Закрыть мёртвую точку: ${WP_LABEL_SHORT[wp]}`,
      ...(dose ? { dose } : {}),
      ...(bio?.loadCues ? { cue: bio.loadCues } : {}),
      why: item.reason,
      sourceRef: 'arm-correction-rank.engine.ts · arm-correction-dose.engine.ts',
      targetTab: 'correction',
      exerciseId: item.id,
    });
  });

  // ── 04 Упражнения: 2 на мёртвую точку из ранжира/ARM_CORRECTIONS ────────
  for (const wp of weakPoints) {
    const info = ARM_CORRECTIONS[wp];
    if (!info) continue;
    const ranked = rankedByWp.get(wp) ?? [];
    const ids = ranked.length ? ranked.slice(0, 2).map((r) => r.id) : info.exercises.slice(0, 2);
    for (const id of ids) {
      const cat = getArmExerciseById(id);
      const ru = armExerciseRu(id);
      const title = ru !== id ? ru : cat?.name || id;
      const role = roleLabel(id);
      const cue = ARM_BIOMECH[wp]?.loadCues;
      exercises.push({
        id: `ex:${wp}:${id}`,
        title,
        target: role !== '—' ? `${WP_LABEL_SHORT[wp]} · ${role}` : WP_LABEL_SHORT[wp],
        dosage: baseDoseLabel(info),
        ...(cue ? { cue } : {}),
        exerciseId: id,
        sourceRef: 'arm-weakpoint-corrections.ts · arm-correction-rank.engine.ts',
      });
    }
  }

  // ── 05 Техника: фаза срыва → дриллы; иначе углы РУ вне допуска ─────────
  let technique: DiagTechniqueItem | null = null;
  const phaseRaw = failurePoint || mvPhaseRaw;
  if (phaseRaw) {
    const drills = drillsForPhase(phaseRaw);
    const drillLine = drills.length ? drills.map((d) => `${d.label} — ${d.dose}`).join(' · ') : undefined;
    if (isArmMatchPhase(phaseRaw)) {
      const mp = diagnoseMatchPhase({
        failPhase: phaseRaw,
        failDetail: textOf(p1.mvDetail) || null,
        technique: techniqueName,
      });
      technique = {
        error: `Точка срыва: ${matchPhaseRu(phaseRaw)}`,
        cue: mp.note,
        ...(drillLine ? { drill: drillLine } : {}),
        recheck: 'Повторить фазу и сравнить журнал схваток / Table-IQ',
        sourceRef: 'arm-match-phases.engine.ts · arm-correction-pro2.engine.ts',
      };
    } else {
      technique = {
        error: `Точка срыва: ${matchPhaseRu(phaseRaw)}`,
        cue: 'Фаза срыва не из канона (setup / readygo / start / mid / pin) — уточни фазу в «Коррекции»',
        ...(drillLine ? { drill: drillLine } : {}),
        recheck: 'Отметить фазу срыва в «Коррекции» и повторить схватку',
        sourceRef: 'arm-correction-pro2.engine.ts',
      };
    }
  } else if (anglesEntered && angles && angleValid && !angleValid.valid) {
    const rec = recAngles ?? recommendAnglesForTechnique(techniqueName);
    const recDirLabel = rec.direction ? (HUB_DIRECTION_RU[rec.direction] ?? rec.direction) : '';
    const recParts: string[] = [];
    if (rec.elbowDeg != null) recParts.push(`локоть ${rec.elbowDeg}°`);
    if (rec.forearmDeg != null) recParts.push(`предплечье ${rec.forearmDeg}°`);
    if (recDirLabel) recParts.push(`направление ${recDirLabel}`);
    const techLabel = HUB_TECHNIQUE_RU[techniqueName] ?? techniqueName;
    technique = {
      error: `Углы РУ вне допуска: ${angleValid.warnings.join(' · ')}`,
      cue: `Рекомендация для техники «${techLabel}»: ${recParts.join(' · ') || 'нет данных'}`,
      ...(autoPoint ? { drill: `Проверить точку: ${WP_LABEL_SHORT[autoPoint]}` } : {}),
      recheck: 'Перепроверить углы РУ/РА/кисти в «Кисть/Ротация»',
      sourceRef: 'arm-motion-capture.engine.ts · arm-biomechanics.engine.ts',
    };
  }

  // ── 06 Динамика: история силы/замеров/асимметрии/помоста ───────────────
  const series: DiagDynamicsSeries[] = [];
  const deltas: DiagDynamicsDelta[] = [];

  // Сила F/t по неделям (he_arm_force_trials; лоадер гейтится согласием — читаем сырой JSON)
  try {
    const trialsRaw = readJsonArray(FORCE_TRIALS_KEY) as unknown as ArmForceTrial[];
    const stats: WeeklyForceStats[] = buildWeeklyStats(Array.isArray(trialsRaw) ? trialsRaw : [], 12);
    const pts = stats
      .filter((s) => s.avg > 0)
      .map((s) => ({ at: s.weekStartIso, label: `нед ${s.week}`, value: s.avg }));
    if (pts.length) series.push({ id: 'force-avg', label: 'Сила F: среднее за неделю', unit: 'кг', points: pts });
    const ft = fatigueTrend(stats);
    if (ft) deltas.push({ id: 'fatigue', label: 'Усталость F', text: ft.text, tone: ft.improving ? 'ok' : 'warn' });
    const tr = forceTrend(stats);
    if (tr) {
      deltas.push({
        id: 'force',
        label: 'Сила F (среднее/макс)',
        text: tr.text,
        tone: tr.avgDelta > 0 ? 'ok' : tr.avgDelta < 0 ? 'warn' : 'muted',
      });
    }
  } catch {
    /* истории силы нет */
  }

  // Снапшоты замеров хвата/давления (he_arm_measure_history)
  try {
    const rows = readJsonArray(MEASURE_HIST_KEY)
      .filter(isRec)
      .filter((r) => typeof r.date === 'string' && r.date.length > 0);
    const measureSeries: Array<{ key: string; id: string; label: string }> = [
      { key: 'rtKg', id: 'measure-rt', label: 'Хват: Rolling Thunder' },
      { key: 'sideKg', id: 'measure-side', label: 'Боковое давление' },
      { key: 'backKg', id: 'measure-back', label: 'Тяга на себя' },
    ];
    for (const ms of measureSeries) {
      const pts: Array<{ at: string; value: number }> = [];
      for (const r of rows) {
        const v = posNum(r[ms.key]);
        if (v == null) continue;
        pts.push({ at: String(r.date).slice(0, 10), value: v });
      }
      if (!pts.length) continue;
      series.push({ id: ms.id, label: ms.label, unit: 'кг', points: pts });
      if (pts.length >= 2) {
        const d = Math.round((pts[pts.length - 1].value - pts[0].value) * 10) / 10;
        deltas.push({
          id: ms.id,
          label: ms.label,
          text: `Δ ${d >= 0 ? '+' : ''}${d} кг за ${pts.length} зам.`,
          tone: d > 0 ? 'ok' : d < 0 ? 'warn' : 'muted',
        });
      }
    }
  } catch {
    /* истории замеров нет */
  }

  // Асимметрия L/R (he_arm_asymmetry_hist)
  try {
    const raw = readJsonArray(BILATERAL_HIST_KEY);
    const bilat: BilateralHistEntry[] = [];
    for (const e of raw) {
      if (!isRec(e) || typeof e.date !== 'string') continue;
      const pct = Number(e.asymmetryPct);
      if (!Number.isFinite(pct)) continue;
      bilat.push({
        date: e.date,
        leftKg: Number(e.leftKg) || 0,
        rightKg: Number(e.rightKg) || 0,
        asymmetryPct: pct,
      });
    }
    if (bilat.length) {
      series.push({
        id: 'asym',
        label: 'Асимметрия L/R',
        unit: '%',
        points: bilat.map((e) => ({ at: e.date, value: e.asymmetryPct })),
      });
      const tr = bilateralTrend(bilat);
      if (tr) deltas.push({ id: 'asym', label: 'Асимметрия L/R', text: tr.text, tone: tr.improving ? 'ok' : 'warn' });
    }
  } catch {
    /* истории асимметрии нет */
  }

  // Журнал помоста (he_arm_platform_log): успешные попытки по снарядам
  try {
    const raw = readJsonArray(PLATFORM_LOG_KEY) as unknown as PlatformLogEntry[];
    const log = (Array.isArray(raw) ? raw : []).filter(
      (e) =>
        e &&
        typeof e.date === 'string' &&
        Number.isFinite(Number(e.weightKg)) &&
        Number(e.weightKg) > 0 &&
        e.success !== false,
    );
    if (log.length) {
      const byImpl = new Map<string, Array<{ at: string; value: number }>>();
      for (const e of log) {
        const impl = typeof e.implement === 'string' && e.implement ? e.implement : 'rolling_thunder';
        const list = byImpl.get(impl) ?? [];
        list.push({ at: String(e.date).slice(0, 10), value: Math.round(Number(e.weightKg) * 10) / 10 });
        byImpl.set(impl, list);
      }
      for (const [impl, pts] of byImpl) {
        const name = PLATFORM_WR[impl]?.name ?? impl;
        series.push({ id: `platform:${impl}`, label: `Помост: ${name}`, unit: 'кг', points: pts });
        if (pts.length >= 2) {
          const d = Math.round((pts[pts.length - 1].value - pts[0].value) * 10) / 10;
          deltas.push({
            id: `platform:${impl}`,
            label: `Помост: ${name}`,
            text: `Δ ${d >= 0 ? '+' : ''}${d} кг за ${pts.length} попыток`,
            tone: d > 0 ? 'ok' : d < 0 ? 'warn' : 'muted',
          });
        }
      }
    }
  } catch {
    /* журнала помоста нет */
  }

  const dynamicsNote =
    series.length || deltas.length
      ? undefined
      : 'Истории пока нет: сохрани замеры силы/хвата/асимметрии или попытки помоста в хабе — после повторного теста здесь появится дельта.';

  const hasAnyData =
    weakPoints.length > 0 ||
    measureCount > 0 ||
    anglesEntered ||
    forceTestsCount > 0 ||
    !!plan ||
    sleep != null ||
    armMobility != null ||
    asymPct != null ||
    (painElbow != null && painElbow > 0) ||
    (painWrist != null && painWrist > 0) ||
    (vbt != null && (vbt.velocityLossPct != null || vbt.e1RM != null));
  const note = hasAnyData
    ? undefined
    : 'Данных пока мало: отметь мёртвую точку и заполни замеры в хабе «Арм-диагностика».';

  return {
    direction: 'arm',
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
          id: 'strength',
          label: 'Сила F/t (4 теста)',
          tab: 'strength',
          hint: 'Повторить 4 теста F/t и сравнить среднее',
        },
        { id: 'grip', label: 'Хват/замеры', tab: 'grip', hint: 'Повторить RT/Axle/Pinch и сохранить замер' },
        { id: 'asym', label: 'Асимметрия', tab: 'strength', hint: 'Повторить замер L/R и сравнить Δ' },
      ],
      ...(dynamicsNote ? { note: dynamicsNote } : {}),
    },
    evidenceIds: [...DIAG_CORE_EVIDENCE_IDS],
    ...(note ? { note } : {}),
  };
}
