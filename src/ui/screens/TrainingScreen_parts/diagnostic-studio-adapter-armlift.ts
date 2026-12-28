/**
 * diagnostic-studio-adapter-armlift.ts — снимок этапов для «Армлифтинга».
 *
 * Волна 2–3 студии: собирает «Причину», «Коррекцию», «Упражнения», «Технику»
 * и «Динамику» из существующего состояния хаба (`he_armlifting_diag_v1`,
 * `he_armlifting_diag2_v1`, журнал помоста, история диагнозов, план Арм) и
 * проверенных движков армлифтинга. Формулы и пороги не копируются: вызовы
 * идут в те же движки, что и у хаба (`buildArmliftingReport`,
 * `diagnoseArmlift`, `diagnoseArmliftCause`, `rankArmliftCorrections`, …).
 * Если данных нет — снимок остаётся пустым с честными пробелами и заметкой,
 * а не с выдуманными числами. Только чтение: localStorage не изменяется.
 */
import { localIsoDate } from '../../../core/local-date';
import { getArmExerciseById } from '../../../core/exercise-catalog-arm';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import { loadPlatformLog, type PlatformLogEntry } from '../../../engines/arm/arm-platform.engine';
import { buildArmliftingReport, liftTrendFromLog } from '../../../engines/arm/armlifting-diagnostics.engine';
import { diagnosticCompleteness } from '../../../engines/arm/armlift-completeness.engine';
import { diagnoseArmlift, ARMLIFT_WEAK_LINK_SHORT_RU } from '../../../engines/arm/armlift-diagnosis.engine';
import {
  ARMLIFT_CAUSE_RU,
  countGripSessions,
  diagnoseArmliftCause,
  flexExtRatio,
} from '../../../engines/arm/armlift-cause.engine';
import {
  rankArmliftCorrections,
  type ArmliftCorrection,
  type ArmliftRankCtx,
} from '../../../engines/arm/armlift-correction.engine';
import {
  ARMLIFT_LEVEL_RU,
  benchmarkCoc,
  benchmarkFarmerHold,
  benchmarkPinchHold,
  benchmarkSilverHold,
  overallGripLevel,
} from '../../../engines/arm/armlift-benchmarks.engine';
import {
  ARMLIFT_DIAG_IMPLEMENT_OPTS,
  ARMLIFT_FAILURES,
  ARMLIFT_FAULTS,
  failuresFor,
  faultsFor,
  relevantTestsFor,
} from '../../../engines/arm/armlift-failure-modes.engine';
import { attemptTimelineFor } from '../../../engines/arm/armlift-attempt-timeline.engine';
import { analyzeArmliftVideo } from '../../../engines/arm/armlift-video-flags.engine';
import { assessArmliftHand, holdCurveFor } from '../../../engines/arm/armlift-hand.engine';
import { assessArmliftMobility } from '../../../engines/arm/armlift-mobility.engine';
import { assessArmliftConditions, type ArmliftRtVersion } from '../../../engines/arm/armlift-conditions.engine';
import {
  ARMLIFT_PAIN_ZONES,
  assessArmliftPainMap,
  type ArmliftPainZone,
} from '../../../engines/arm/armlift-pain-map.engine';
import {
  completenessTrend,
  historyDeltaFor,
  lastSnapshotFor,
  loadDiagHistory,
  retestReliability,
  retestVerdict,
  weeksBetween,
  type ArmliftDiagSnapshot,
} from '../../../engines/arm/armlift-history.engine';
import { ARMLIFT_AUDIT_LINKS, auditArmliftPlan } from '../../../engines/arm/armlift-plan-audit.engine';
import { armliftClassFor } from '../../../engines/arm/armlift-weight-class.engine';
import { DIAG_CORE_EVIDENCE_IDS } from './diagnostic-studio-evidence';
import { normalizeConfidence, readJsonRecord, strOf } from './diagnostic-studio-stages';
import type {
  DiagCorrectionItem,
  DiagDirectionSnapshot,
  DiagDynamicsDelta,
  DiagDynamicsModel,
  DiagDynamicsSeries,
  DiagExerciseItem,
  DiagFactItem,
  DiagGapItem,
  DiagHypothesisItem,
  DiagRetestItem,
  DiagTechniqueItem,
  DiagTone,
} from './diagnostic-studio-stages';

const STORAGE_KEY = 'he_armlifting_diag_v1';
const DIAG_KEY = 'he_armlifting_diag2_v1';
const PREF_KEY = 'he_armlift_preferred_corr_v1';
const PROFILE_KEY = 'he_profile_v2';

type Rec = Record<string, unknown>;

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

const readRaw = (key: string): string | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

/** Число из строки/числа; пустая строка и мусор → null (0 сохраняется: CoC Trainer = 0). */
const numStr = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

const posNum = (v: unknown): number | null => {
  const n = numStr(v);
  return n != null && n > 0 ? n : null;
};

const boolOf = (v: unknown): boolean => v === true;

const scoreToConfidence = (score: number): 'high' | 'medium' | 'low' =>
  score >= 0.75 ? 'high' : score >= 0.5 ? 'medium' : 'low';

/** Пользовательские подписи тегов сессии (id в данных не меняем). */
const ARMLIFT_DAY_TAG_RU: Record<string, string> = {
  SupportGrip: 'хват/поддержка',
  PinchGrip: 'щипок',
  CrushGrip: 'дробление',
  GripHeavy: 'хват — тяж',
};

const implLabel = (id: string): string => ARMLIFT_DIAG_IMPLEMENT_OPTS.find((o) => o.id === id)?.label ?? id;

const weakLinkRu = (id: string): string => (ARMLIFT_WEAK_LINK_SHORT_RU as Record<string, string>)[id] ?? id;

const causeRu = (id: string): string => ARMLIFT_CAUSE_RU[id] ?? id;

interface LiftView {
  rtKg: number | null;
  rtL: number | null;
  rtR: number | null;
  axleKg: number | null;
  axleImpl: 'saxon' | 'apollon';
  pinchSec: number | null;
  pinchKg: number | null;
  pinchL: number | null;
  pinchR: number | null;
  cocLevel: number | null;
  silverSec: number | null;
  silverGripper: string;
  excalKg: number | null;
  hubKg: number | null;
  hubL: number | null;
  hubR: number | null;
  raptorKg: number | null;
  crushKg: number | null;
  clockKg: number | null;
  anvilKg: number | null;
  medleyKg: number | null;
  sex: 'male' | 'female';
  bwKg: number | null;
  age: number | null;
  gripKg: number | null;
}

/** Частичный/битый JSON читаем мягко: чужие типы → null/дефолт, без исключений. */
function readLiftView(raw: Rec | null): LiftView {
  const r = raw ?? {};
  const coc = numStr(r.cocLevel);
  const gripRaw = strOf(r.silverGripper);
  return {
    rtKg: posNum(r.rtKg),
    rtL: posNum(r.rtL),
    rtR: posNum(r.rtR),
    axleKg: posNum(r.axleKg),
    axleImpl: strOf(r.axleImpl) === 'apollon' ? 'apollon' : 'saxon',
    pinchSec: posNum(r.pinchSec),
    pinchKg: posNum(r.pinchKg),
    pinchL: posNum(r.pinchL),
    pinchR: posNum(r.pinchR),
    cocLevel: coc != null && coc >= 0 ? coc : null,
    silverSec: posNum(r.silverSec),
    silverGripper: ['2', '3', '4'].includes(gripRaw) ? gripRaw : '3',
    excalKg: posNum(r.excalKg),
    hubKg: posNum(r.hubKg),
    hubL: posNum(r.hubL),
    hubR: posNum(r.hubR),
    raptorKg: posNum(r.raptorKg),
    crushKg: posNum(r.crushKg),
    clockKg: posNum(r.clockKg),
    anvilKg: posNum(r.anvilKg),
    medleyKg: posNum(r.medleyKg),
    sex: strOf(r.sex) === 'female' ? 'female' : 'male',
    bwKg: posNum(r.bwKg),
    age: posNum(r.age),
    gripKg: posNum(r.gripKg),
  };
}

interface DiagView {
  implement: string;
  failurePoint: string;
  faultIds: string[];
  pinchHoldSec: number | null;
  farmerHoldSec: number | null;
  pinchSubSec: number | null;
  farmerSubSec: number | null;
  flexHoldSec: number | null;
  extHoldSec: number | null;
  wristExtWeak: boolean;
  thumbStiff: boolean;
  wristExtLimited: boolean;
  wristFlexLimited: boolean;
  wristExtDeg: number | null;
  wristFlexDeg: number | null;
  thumbOppOk: boolean;
  hipHingePoor: boolean;
  pain: boolean;
  elbowPain: boolean;
  skinTear: boolean;
  thumbWebPain: boolean;
  specWeeks: 4 | 6;
  condRtVersion: ArmliftRtVersion;
  condUncalib: boolean;
  condLiquid: boolean;
  condCold: boolean;
  condDiameterMm: number | null;
  condPlateCorrectionKg: number | null;
  handSpanCm: number | null;
  handPalmCm: number | null;
  handThumbCm: number | null;
  painZones: ArmliftPainZone[];
  condNumb: boolean;
  condSwell: boolean;
  condNight: boolean;
  videoWristDeg: number | null;
  videoParallelBad: boolean;
}

const isDiagImplement = (id: string): boolean => ARMLIFT_DIAG_IMPLEMENT_OPTS.some((o) => o.id === id);

function readDiagView(raw: Rec | null): DiagView {
  const r = raw ?? {};
  const implRaw = strOf(r.implement);
  const faultIds = Array.isArray(r.faultIds)
    ? r.faultIds.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
    : [];
  const zonesRaw = Array.isArray(r.painZones) ? r.painZones.filter((x): x is string => typeof x === 'string') : [];
  const zones = zonesRaw.filter((id): id is ArmliftPainZone => ARMLIFT_PAIN_ZONES.some((z) => z.id === id));
  const rtVerRaw = strOf(r.condRtVersion);
  const condRtVersion: ArmliftRtVersion =
    rtVerRaw === 'v1' || rtVerRaw === 'v2' || rtVerRaw === 'v3' ? rtVerRaw : 'unknown';
  return {
    implement: isDiagImplement(implRaw) ? implRaw : 'rolling_thunder',
    failurePoint: strOf(r.failurePoint),
    faultIds,
    pinchHoldSec: numStr(r.pinchHoldSec),
    farmerHoldSec: numStr(r.farmerHoldSec),
    pinchSubSec: numStr(r.pinchSubSec),
    farmerSubSec: numStr(r.farmerSubSec),
    flexHoldSec: numStr(r.flexHoldSec),
    extHoldSec: numStr(r.extHoldSec),
    wristExtWeak: boolOf(r.wristExtWeak),
    thumbStiff: boolOf(r.thumbStiff),
    wristExtLimited: boolOf(r.wristExtLimited),
    wristFlexLimited: boolOf(r.wristFlexLimited),
    wristExtDeg: numStr(r.wristExtDeg),
    wristFlexDeg: numStr(r.wristFlexDeg),
    thumbOppOk: r.thumbOppOk !== false,
    hipHingePoor: boolOf(r.hipHingePoor),
    pain: boolOf(r.pain),
    elbowPain: boolOf(r.elbowPain),
    skinTear: boolOf(r.skinTear),
    thumbWebPain: boolOf(r.thumbWebPain),
    specWeeks: r.specWeeks === 6 ? 6 : 4,
    condRtVersion,
    condUncalib: boolOf(r.condUncalib),
    condLiquid: boolOf(r.condLiquid),
    condCold: boolOf(r.condCold),
    condDiameterMm: numStr(r.condDiameterMm),
    condPlateCorrectionKg: numStr(r.condPlateCorrectionKg),
    handSpanCm: numStr(r.handSpanCm),
    handPalmCm: numStr(r.handPalmCm),
    handThumbCm: numStr(r.handThumbCm),
    painZones: zones,
    condNumb: boolOf(r.condNumb),
    condSwell: boolOf(r.condSwell),
    condNight: boolOf(r.condNight),
    videoWristDeg: numStr(r.videoWristDeg),
    videoParallelBad: boolOf(r.videoParallelBad),
  };
}

/** Оборудование из профиля (как в адаптере ТА); нет — движок не штрафует. */
function profileEquipment(): string[] | undefined {
  const p = readJsonRecord(PROFILE_KEY) ?? {};
  const settings = p.settings as Rec | undefined;
  const training = (settings?.training as Rec | undefined) ?? (p.training as Rec | undefined) ?? {};
  const eqRaw = training.equipment;
  const list = Array.isArray(eqRaw) ? eqRaw.map((x) => String(x)).filter(Boolean) : [];
  return list.length ? list : undefined;
}

/** План Арм (`he_arm_plan_saved` → `he_arm_last_plan`), как его читает хаб. */
function readArmliftPlan(): Rec | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan');
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Rec;
    const nested = obj.plan;
    if (nested && typeof nested === 'object' && Array.isArray((nested as Rec).weeks)) return nested as Rec;
    if (Array.isArray(obj.weeks)) return obj;
    return null;
  } catch {
    return null;
  }
}

function planExerciseIds(plan: unknown): string[] {
  const out = new Set<string>();
  const weeks = (plan as { weeks?: unknown } | null)?.weeks;
  if (!Array.isArray(weeks)) return [];
  for (const wk of weeks) {
    const sessions = (wk as Rec | null)?.sessions;
    if (!Array.isArray(sessions)) continue;
    for (const s of sessions) {
      const list = (s as Rec | null)?.exercises;
      if (!Array.isArray(list)) continue;
      for (const ex of list) {
        const id = strOf((ex as Rec | null)?.exerciseId);
        if (id) out.add(id);
      }
    }
  }
  return Array.from(out);
}

function applyPreferred<T extends { id: string }>(list: T[], pref: string): T[] {
  if (!pref) return list;
  const hit = list.find((c) => c.id === pref);
  if (!hit) return list;
  return [hit, ...list.filter((c) => c.id !== pref)];
}

type FailureLookup = ReturnType<typeof failuresFor>[number];
type FaultLookup = ReturnType<typeof faultsFor>[number];

function findFailure(implement: string, id: string): FailureLookup | null {
  const own = failuresFor(implement).find((f) => f.id === id);
  if (own) return own;
  for (const list of Object.values(ARMLIFT_FAILURES)) {
    const hit = list.find((f) => f.id === id);
    if (hit) return hit;
  }
  return null;
}

function failureLabel(implement: string, id: string): string {
  return findFailure(implement, id)?.label ?? id;
}

function findFault(implement: string, id: string): FaultLookup | null {
  const own = faultsFor(implement).find((f) => f.id === id);
  if (own) return own;
  for (const list of Object.values(ARMLIFT_FAULTS)) {
    const hit = list.find((f) => f.id === id);
    if (hit) return hit;
  }
  return null;
}

function faultLabel(implement: string, id: string): string {
  return findFault(implement, id)?.label ?? id;
}

/** Машинные id движка в строке истории → русские подписи (как localizeArmliftText хаба). */
const HISTORY_DELTA_RU: Record<string, string> = {
  ...(ARMLIFT_WEAK_LINK_SHORT_RU as Record<string, string>),
  ...ARMLIFT_CAUSE_RU,
};

function localizeHistoryDelta(text: string): string {
  let out = text;
  for (const [id, ru] of Object.entries(HISTORY_DELTA_RU)) {
    if (!id || !ru) continue;
    out = out.replace(new RegExp(`\\b${id}\\b`, 'g'), ru);
  }
  return out;
}

export function buildArmliftSnapshot(now: Date = new Date()): DiagDirectionSnapshot {
  const lift = readLiftView(readJsonRecord(STORAGE_KEY));
  const diag = readDiagView(readJsonRecord(DIAG_KEY));
  const implement = diag.implement;
  const hasDiagInput =
    Boolean(diag.failurePoint) ||
    diag.faultIds.length > 0 ||
    diag.pinchHoldSec != null ||
    diag.farmerHoldSec != null ||
    diag.flexHoldSec != null ||
    diag.extHoldSec != null ||
    diag.wristExtWeak ||
    diag.thumbStiff ||
    diag.wristExtLimited ||
    diag.wristFlexLimited ||
    diag.hipHingePoor ||
    diag.pain ||
    diag.elbowPain ||
    diag.skinTear ||
    diag.thumbWebPain ||
    diag.wristExtDeg != null ||
    diag.wristFlexDeg != null ||
    diag.thumbOppOk === false ||
    lift.cocLevel != null ||
    lift.silverSec != null;

  const facts: DiagFactItem[] = [];
  const gaps: DiagGapItem[] = [];
  const hypotheses: DiagHypothesisItem[] = [];
  const corrections: DiagCorrectionItem[] = [];
  const exercises: DiagExerciseItem[] = [];

  // ── 01 Замеры снарядов: отчёт хаба ────────────────────────────────────
  const report = safe<ReturnType<typeof buildArmliftingReport> | null>(
    () =>
      buildArmliftingReport({
        rtKg: lift.rtKg ?? undefined,
        rtL: lift.rtL ?? undefined,
        rtR: lift.rtR ?? undefined,
        axleKg: lift.axleKg ?? undefined,
        axleImpl: lift.axleImpl,
        pinchSec: lift.pinchSec ?? undefined,
        pinchKg: lift.pinchKg ?? undefined,
        pinchL: lift.pinchL ?? undefined,
        pinchR: lift.pinchR ?? undefined,
        cocLevel: lift.cocLevel ?? undefined,
        silverSec: lift.silverSec ?? undefined,
        silverGripper: lift.silverGripper,
        excalKg: lift.excalKg ?? undefined,
        hubKg: lift.hubKg ?? undefined,
        hubL: lift.hubL ?? undefined,
        hubR: lift.hubR ?? undefined,
        raptorKg: lift.raptorKg ?? undefined,
        crushKg: lift.crushKg ?? undefined,
        clockKg: lift.clockKg ?? undefined,
        anvilKg: lift.anvilKg ?? undefined,
        saxonMedleyKg: lift.medleyKg ?? undefined,
        sex: lift.sex,
      }),
    null,
  );

  const asymForDiag = (() => {
    if (!report) return null;
    const vals = [report.rtAsymPct, report.hubAsymPct, report.pinchAsymPct].filter((v): v is number => v != null);
    return vals.length ? Math.max(...vals) : null;
  })();

  if (report) {
    for (const row of report.rows) {
      const pct = row.scorePct;
      facts.push({
        id: `lift:${row.implement}`,
        kind: 'measure',
        label: `Снаряд: ${row.label}`,
        value:
          pct != null ? `${row.display} · ${pct}%${row.internal ? ' (ориентир)' : ' WR'}` : `${row.display} · без %`,
        ...(pct != null ? { numeric: pct, unit: '%' } : {}),
        sourceRef: 'he_armlifting_diag_v1 · armlifting-diagnostics.engine.ts',
      });
    }
    if (report.filled > 0) {
      const weakestId = report.weakestWr || report.weakest;
      const wRow = weakestId ? report.rows.find((r) => r.implement === weakestId) : null;
      if (wRow) {
        facts.push({
          id: 'weakest',
          kind: 'test',
          label: 'Слабейший снаряд',
          value: `${wRow.label} · ${wRow.display}${wRow.scorePct != null ? ` (${wRow.scorePct}%)` : ''}`,
          ...(wRow.scorePct != null ? { numeric: wRow.scorePct, unit: '%' } : {}),
          sourceRef: 'armlifting-diagnostics.engine.ts',
        });
      }
      facts.push({
        id: 'verdict',
        kind: 'test',
        label: 'Вердикт по замерам',
        value: report.verdict,
        sourceRef: 'armlifting-diagnostics.engine.ts',
      });
      if (report.totalKg > 0) {
        facts.push({
          id: 'total-kg',
          kind: 'measure',
          label: 'Сумма кг-снарядов',
          value: `${report.totalKg} кг`,
          numeric: report.totalKg,
          unit: 'кг',
          sourceRef: 'armlifting-diagnostics.engine.ts',
        });
      }
      if (report.avgWrPct != null) {
        facts.push({
          id: 'avg-wr',
          kind: 'test',
          label: 'Среднее по %WR',
          value: `${report.avgWrPct}%`,
          numeric: report.avgWrPct,
          unit: '%',
          sourceRef: 'armlifting-diagnostics.engine.ts',
        });
      }
      if (asymForDiag != null) {
        const parts: string[] = [];
        if (report.rtAsymPct != null) parts.push(`RT ${report.rtAsymPct}%`);
        if (report.hubAsymPct != null) parts.push(`Hub ${report.hubAsymPct}%`);
        if (report.pinchAsymPct != null) parts.push(`Pinch ${report.pinchAsymPct}%`);
        facts.push({
          id: 'asym',
          kind: 'measure',
          label: 'Асимметрия рук (макс.)',
          value: `${asymForDiag}%${parts.length ? ` · ${parts.join(' · ')}` : ''}`,
          numeric: asymForDiag,
          unit: '%',
          sourceRef: 'armlifting-diagnostics.engine.ts',
        });
      }
    } else {
      gaps.push({
        id: 'pomost',
        label: 'Замеры снарядов не заполнены — введи хотя бы один снаряд в «Замерах»',
        tab: 'pomost',
      });
    }
  } else {
    gaps.push({
      id: 'pomost',
      label: 'Замеры снарядов не удалось рассчитать — проверь данные «Замеров»',
      tab: 'pomost',
    });
  }

  // ── Профиль и условия ─────────────────────────────────────────────────
  const bw = lift.bwKg;
  if (bw != null) {
    const cls = safe(() => armliftClassFor(bw, lift.sex), null);
    facts.push({
      id: 'bw',
      kind: 'profile',
      label: 'Вес тела',
      value: `${bw} кг${cls ? ` · класс ${cls.label}` : ''}`,
      numeric: bw,
      unit: 'кг',
      sourceRef: 'he_armlifting_diag_v1 · armlift-weight-class.engine.ts',
    });
  }
  const gripKg = lift.gripKg;
  if (gripKg != null) {
    facts.push({
      id: 'grip-kg',
      kind: 'measure',
      label: 'Кистевой динамометр (справочно)',
      value: `${gripKg} кг`,
      numeric: gripKg,
      unit: 'кг',
      sourceRef: 'he_armlifting_diag_v1',
    });
  }

  // ── Мобильность и полнота диагностики ─────────────────────────────────
  const mobility = safe(
    () =>
      assessArmliftMobility({
        wristExtDeg: diag.wristExtDeg,
        wristFlexDeg: diag.wristFlexDeg,
        thumbOppOk: diag.thumbOppOk,
      }),
    { fails: [] as string[], passed: true, notes: [] as string[] },
  );
  const hasMobilityData = Boolean(
    diag.wristExtDeg != null ||
    diag.wristFlexDeg != null ||
    diag.thumbOppOk === false ||
    diag.thumbStiff ||
    diag.wristExtLimited ||
    diag.wristFlexLimited ||
    mobility.fails.length > 0,
  );
  const completeness = safe(
    () =>
      diagnosticCompleteness({
        implement,
        failurePoint: diag.failurePoint || undefined,
        pinchHoldSec: diag.pinchHoldSec,
        farmerHoldSec: diag.farmerHoldSec,
        cocLevel: lift.cocLevel,
        silverSec: lift.silverSec,
        hasMobilityData,
      }),
    { pct: 0, missing: [] as string[] },
  );
  if (completeness.pct > 0) {
    facts.push({
      id: 'completeness',
      kind: 'test',
      label: 'Полнота диагностики',
      value: `${completeness.pct}%`,
      numeric: completeness.pct,
      unit: '%',
      sourceRef: 'armlift-completeness.engine.ts',
    });
  }
  for (const m of completeness.missing) {
    if (m === 'точка срыва') {
      gaps.push({
        id: 'failure-point',
        label: 'Не отмечена точка срыва — выбери её во вкладке «Диагностика»',
        tab: 'diag',
      });
    } else if (m === 'мобильность') {
      gaps.push({
        id: 'mobility',
        label: 'Мобильность не отмечена — введи градусы кисти и оппозицию большого в «Диагностике»',
        tab: 'diag',
      });
    } else if (m.startsWith('релевантный тест')) {
      gaps.push({
        id: 'relevant-test',
        label: `Нет релевантного теста (${m}) — заполни холд/CoC/Silver в «Диагностике»`,
        tab: 'diag',
      });
    } else {
      gaps.push({
        id: `missing:${m}`,
        label: `Не заполнено: ${m} — добей во вкладке «Диагностика»`,
        tab: 'diag',
      });
    }
  }

  // ── Тесты и факты диагностики ─────────────────────────────────────────
  const pinchBench = safe<ReturnType<typeof benchmarkPinchHold>>(() => benchmarkPinchHold(diag.pinchHoldSec), null);
  if (diag.pinchHoldSec != null) {
    facts.push({
      id: 'pinch-hold',
      kind: 'test',
      label: 'Pinch-hold (тест диагностики)',
      value: `${diag.pinchHoldSec} с${pinchBench ? ` · уровень: ${ARMLIFT_LEVEL_RU[pinchBench]}` : ''}`,
      numeric: diag.pinchHoldSec,
      unit: 'с',
      sourceRef: 'he_armlifting_diag2_v1 · armlift-benchmarks.engine.ts',
    });
  }
  const farmerBench = safe<ReturnType<typeof benchmarkFarmerHold>>(() => benchmarkFarmerHold(diag.farmerHoldSec), null);
  if (diag.farmerHoldSec != null) {
    facts.push({
      id: 'farmer-hold',
      kind: 'test',
      label: 'Farmer-hold (тест диагностики)',
      value: `${diag.farmerHoldSec} с${farmerBench ? ` · уровень: ${ARMLIFT_LEVEL_RU[farmerBench]}` : ''}`,
      numeric: diag.farmerHoldSec,
      unit: 'с',
      sourceRef: 'he_armlifting_diag2_v1 · armlift-benchmarks.engine.ts',
    });
  }
  if (diag.flexHoldSec != null) {
    facts.push({
      id: 'flex-hold',
      kind: 'test',
      label: 'Сгибатели: холд',
      value: `${diag.flexHoldSec} с`,
      numeric: diag.flexHoldSec,
      unit: 'с',
      sourceRef: 'he_armlifting_diag2_v1',
    });
  }
  if (diag.extHoldSec != null) {
    facts.push({
      id: 'ext-hold',
      kind: 'test',
      label: 'Разгибатели: холд',
      value: `${diag.extHoldSec} с`,
      numeric: diag.extHoldSec,
      unit: 'с',
      sourceRef: 'he_armlifting_diag2_v1',
    });
  }
  const extRatio = safe<number | null>(() => flexExtRatio(diag.flexHoldSec, diag.extHoldSec), null);
  if (extRatio != null) {
    facts.push({
      id: 'flex-ext-ratio',
      kind: 'test',
      label: 'Баланс сгибатели/разгибатели',
      value: `${extRatio}`,
      numeric: extRatio,
      sourceRef: 'armlift-cause.engine.ts',
    });
  }
  if (mobility.notes.length) {
    facts.push({
      id: 'mobility',
      kind: 'test',
      label: 'Мобильность под хват',
      value: mobility.notes.join(' · '),
      sourceRef: 'armlift-mobility.engine.ts',
    });
  } else if (diag.wristExtDeg != null || diag.wristFlexDeg != null) {
    facts.push({
      id: 'mobility',
      kind: 'test',
      label: 'Мобильность под хват',
      value: `разгибание ${diag.wristExtDeg ?? '—'}° · сгибание ${diag.wristFlexDeg ?? '—'}°`,
      sourceRef: 'armlift-mobility.engine.ts',
    });
  }

  const relTests = safe<string[]>(() => relevantTestsFor(implement), []);
  const holdCurve = safe<ReturnType<typeof holdCurveFor>>(() => {
    if (relTests.includes('Pinch-hold')) return holdCurveFor(diag.pinchHoldSec, diag.pinchSubSec);
    if (relTests.includes('Farmer-hold')) return holdCurveFor(diag.farmerHoldSec, diag.farmerSubSec);
    return null;
  }, null);
  if (holdCurve) {
    facts.push({
      id: 'hold-curve',
      kind: 'test',
      label: 'Холд-кривая (макс vs 70%)',
      value: holdCurve.note,
      numeric: holdCurve.ratio,
      sourceRef: 'armlift-hand.engine.ts',
    });
  }

  const conditions = safe<ReturnType<typeof assessArmliftConditions> | null>(
    () =>
      assessArmliftConditions({
        implement,
        rtVersion: diag.condRtVersion,
        uncalibratedPlates: diag.condUncalib,
        liquidChalk: diag.condLiquid,
        coldGym: diag.condCold,
        barDiameterMm: diag.condDiameterMm,
        plateCorrectionKg: diag.condPlateCorrectionKg,
      }),
    null,
  );
  const conditionsTouched =
    diag.condRtVersion !== 'unknown' ||
    diag.condUncalib ||
    diag.condLiquid ||
    diag.condCold ||
    diag.condDiameterMm != null ||
    diag.condPlateCorrectionKg != null;
  if (conditions?.trainingOnly && (conditionsTouched || (implement === 'rolling_thunder' && hasDiagInput))) {
    facts.push({
      id: 'conditions',
      kind: 'test',
      label: 'Условия замера',
      value: conditions.conditionsNote,
      sourceRef: 'armlift-conditions.engine.ts',
    });
  }

  const handMeasured = diag.handSpanCm != null || diag.handPalmCm != null || diag.handThumbCm != null;
  const hand = safe<ReturnType<typeof assessArmliftHand> | null>(
    () =>
      assessArmliftHand({
        implement,
        spanCm: diag.handSpanCm,
        palmCm: diag.handPalmCm,
        thumbCm: diag.handThumbCm,
      }),
    null,
  );
  if (hand && handMeasured) {
    facts.push({
      id: 'hand',
      kind: 'measure',
      label: 'Кисть (антропометрия)',
      value: hand.handNote,
      sourceRef: 'armlift-hand.engine.ts',
    });
  }

  if (diag.failurePoint) {
    facts.push({
      id: 'failure-point',
      kind: 'test',
      label: `Точка срыва (${implLabel(implement)})`,
      value: failureLabel(implement, diag.failurePoint),
      sourceRef: 'he_armlifting_diag2_v1 · armlift-failure-modes.engine.ts',
    });
  }
  const faultLabels = diag.faultIds.map((id) => faultLabel(implement, id));
  if (diag.faultIds.length) {
    facts.push({
      id: 'faults',
      kind: 'test',
      label: 'Фолы техники',
      value: `${diag.faultIds.length}: ${faultLabels.join(', ')}`,
      numeric: diag.faultIds.length,
      sourceRef: 'he_armlifting_diag2_v1 · armlift-failure-modes.engine.ts',
    });
  }

  const videoFlags = safe<ReturnType<typeof analyzeArmliftVideo>>(
    () =>
      analyzeArmliftVideo({
        wristDeg: diag.videoWristDeg,
        parallelOk: diag.videoParallelBad ? false : null,
      }),
    null,
  );
  if (videoFlags) {
    facts.push({
      id: 'video',
      kind: 'video',
      label: 'Видео-флаги',
      value: videoFlags.note,
      sourceRef: 'armlift-video-flags.engine.ts',
    });
  }

  // ── План Арм (аудит покрытия звеньев) ─────────────────────────────────
  const plan = readArmliftPlan();
  const planAudit = plan ? safe(() => auditArmliftPlan(plan), null) : null;
  if (!plan) {
    gaps.push({
      id: 'plan',
      label: 'Нет плана Арм — собери план в Арм-конструкторе (дисциплина «Армлифтинг»), чтобы видеть покрытие звеньев',
    });
  } else if (planAudit) {
    facts.push({
      id: 'plan',
      kind: 'diary',
      label: 'План Арм: покрытие звеньев',
      value: `${planAudit.covered.length}/${ARMLIFT_AUDIT_LINKS.length} (${planAudit.coveragePct}%) · сетов ${planAudit.totalSets}`,
      numeric: planAudit.coveragePct,
      unit: '%',
      sourceRef: 'armlift-plan-audit.engine.ts',
    });
  } else {
    gaps.push({
      id: 'plan',
      label: 'План Арм пуст или не разобран — пересобери план в Арм-конструкторе (дисциплина «Армлифтинг»)',
    });
  }
  const inPlanIds = plan ? planExerciseIds(plan) : [];

  // ── Журнал помоста, sRPE (ACWR) ───────────────────────────────────────
  const log: PlatformLogEntry[] = safe<PlatformLogEntry[]>(() => loadPlatformLog(), []);
  const trends = safe<ReturnType<typeof liftTrendFromLog>>(() => liftTrendFromLog(log), []);
  let sessions28d: number | null = null;
  if (log.length) {
    sessions28d = safe<number | null>(() => countGripSessions(log, implement), null);
  }
  const matchedTrend =
    trends.find((t) => t.implement === implement) ||
    trends.find((t) => t.implement === `${implement}_L`) ||
    trends.find((t) => t.implement === `${implement}_R`) ||
    null;
  const logStats = {
    sessions28d,
    trendDeltaPct: matchedTrend ? matchedTrend.deltaPct : null,
    gripFreqPerWeek: sessions28d != null ? Math.round((sessions28d / 4) * 10) / 10 : null,
  };
  if (sessions28d != null) {
    facts.push({
      id: 'grip-sessions',
      kind: 'diary',
      label: 'Хват-сессий за 28 дней (журнал помоста)',
      value: `${sessions28d}${logStats.gripFreqPerWeek != null ? ` · ${logStats.gripFreqPerWeek}×/нед` : ''}`,
      numeric: sessions28d,
      sourceRef: 'he_arm_platform_log · armlift-cause.engine.ts',
    });
  }
  const acwrZone = safe<string | null>(() => {
    const sess = loadSRPESessions();
    if (!sess.length) return null;
    return acuteChronicRatio(toDailyLoads(sess)).zone;
  }, null);

  // ── 02 Причина: гипотезы диагноза и причины ───────────────────────────
  let diagnosis: ReturnType<typeof diagnoseArmlift> | null = null;
  let cause: ReturnType<typeof diagnoseArmliftCause> | null = null;
  if (hasDiagInput) {
    diagnosis = safe<ReturnType<typeof diagnoseArmlift> | null>(
      () =>
        diagnoseArmlift({
          implement,
          failurePoint: diag.failurePoint || undefined,
          faultIds: diag.faultIds,
          pinchHoldSec: diag.pinchHoldSec,
          farmerHoldSec: diag.farmerHoldSec,
          wristExtWeak: diag.wristExtWeak,
          asymmetryPct: asymForDiag,
          thumbStiff: diag.thumbStiff,
          wristExtLimited: diag.wristExtLimited,
          wristFlexLimited: diag.wristFlexLimited,
          hipHingePoor: diag.hipHingePoor,
          pain: diag.pain,
        }),
      null,
    );
    cause = safe<ReturnType<typeof diagnoseArmliftCause> | null>(
      () =>
        diagnoseArmliftCause({
          implement,
          failurePoint: diag.failurePoint || undefined,
          faultIds: diag.faultIds,
          pinchHoldSec: diag.pinchHoldSec,
          farmerHoldSec: diag.farmerHoldSec,
          wristExtWeak: diag.wristExtWeak,
          cocLevel: lift.cocLevel,
          silverSec: lift.silverSec,
          gripSessions28d: logStats.sessions28d,
          trendDeltaPct: logStats.trendDeltaPct,
          asymmetryPct: asymForDiag,
          thumbStiff: diag.thumbStiff,
          wristExtLimited: diag.wristExtLimited,
          wristFlexLimited: diag.wristFlexLimited,
          hipHingePoor: diag.hipHingePoor,
          gripFreqPerWeek: logStats.gripFreqPerWeek,
          flexHoldSec: diag.flexHoldSec,
          extHoldSec: diag.extHoldSec,
          mobilityFails: mobility.fails,
          pinchL: lift.pinchL,
          pinchR: lift.pinchR,
          silverGripper: lift.silverGripper,
          acwrZone,
          elbowPain: diag.elbowPain,
          pain: diag.pain,
          skinTear: diag.skinTear,
          thumbWebPain: diag.thumbWebPain,
          holdCurve: holdCurve ? { curve: holdCurve.curve, ratio: holdCurve.ratio, note: holdCurve.note } : null,
        }),
      null,
    );
    if (cause) {
      const pct = Math.round(cause.confidence * 100);
      hypotheses.push({
        id: 'cause',
        label: `${causeRu(cause.cause)} (${pct}%) — ${cause.fix}`,
        confidence: scoreToConfidence(cause.confidence),
        supporting: cause.evidence,
        contradicting: [
          cause.confidence < 0.5
            ? `Оценка движка ${pct}% — гипотеза, не диагноз; данных мало`
            : `Вероятностная оценка движка ${pct}% — гипотеза, не диагноз`,
        ],
        causeRef: `armlift:${cause.cause}`,
      });
    }
    if (diagnosis) {
      hypotheses.push({
        id: 'diag',
        label: diagnosis.title,
        confidence: normalizeConfidence(diagnosis.confidence),
        supporting: diagnosis.cues,
        contradicting: [diagnosis.ruleNote],
        causeRef: `armlift:${diagnosis.weakLink}`,
      });
    }
    if (!diagnosis) {
      gaps.push({
        id: 'diag-engine',
        label: 'Движок диагностики не собрал вход — проверь точку срыва и тесты в «Диагностике»',
        tab: 'diag',
      });
    }
  } else {
    gaps.push({
      id: 'diag',
      label: 'Диагностика движений не заполнена — отметь точку срыва, фолы или холд-тест во вкладке «Диагностика»',
      tab: 'diag',
    });
  }

  // ── 03 Коррекция: топ-3 (ранжир движка, ⭐-предпочтение первым) ───────
  if (hasDiagInput && diagnosis) {
    const levels = safe<Array<ReturnType<typeof benchmarkPinchHold>>>(
      () => [
        benchmarkPinchHold(diag.pinchHoldSec),
        benchmarkFarmerHold(diag.farmerHoldSec),
        benchmarkCoc(lift.cocLevel),
        benchmarkSilverHold(lift.silverSec),
      ],
      [],
    );
    const corrLevel = safe<ReturnType<typeof overallGripLevel>>(() => overallGripLevel(levels), null);
    const equipment = profileEquipment();
    const causeKind = cause?.cause;
    const rankCtx: ArmliftRankCtx = {
      ...(equipment ? { equipment } : {}),
      ...(causeKind && causeKind !== 'pain' ? { cause: causeKind } : {}),
      ...(asymForDiag != null ? { asymPct: asymForDiag } : {}),
      ...(inPlanIds.length ? { inPlanIds } : {}),
      ...(diag.failurePoint ? { failurePoint: diag.failurePoint } : {}),
      extImbalance: extRatio != null && extRatio > 1.5,
      cocLevel: lift.cocLevel,
      holdCurve: holdCurve?.curve ?? null,
      ...(corrLevel ? { level: corrLevel } : {}),
      gentleOnly: causeKind === 'pain',
    };
    const pref = strOf(readRaw(PREF_KEY));
    const ranked3 = safe<ArmliftCorrection[]>(
      () => rankArmliftCorrections(diagnosis!.weakLink, implement, rankCtx),
      [],
    );
    const ordered3 = applyPreferred(ranked3, pref);
    const ranked4 = safe<ArmliftCorrection[]>(
      () => rankArmliftCorrections(diagnosis!.weakLink, implement, rankCtx, 4),
      [],
    );
    const ordered4 = applyPreferred(ranked4, pref);

    ordered3.forEach((c, idx) => {
      const whyParts: string[] = [];
      if (c.fixesPhase.length) {
        whyParts.push(`чинит: ${c.fixesPhase.map((fp) => failureLabel(implement, fp)).join(', ')}`);
      }
      if (c.dayTag) whyParts.push(`сессия: ${ARMLIFT_DAY_TAG_RU[c.dayTag] ?? c.dayTag}`);
      if (c.freq) whyParts.push(`частота: ${c.freq}`);
      const cue = c.cues?.[0] || c.warmup;
      corrections.push({
        id: `corr:${c.id}`,
        priority: (idx + 1) as 1 | 2 | 3,
        title: c.title,
        goal: `Закрыть слабое звено: ${weakLinkRu(diagnosis!.weakLink)}`,
        dose: `${c.protocol} · ${c.dose}`,
        ...(cue ? { cue } : {}),
        ...(c.progression ? { progression: c.progression } : {}),
        ...(whyParts.length ? { why: whyParts.join(' · ') } : {}),
        sourceRef: c.source,
        targetTab: 'corr',
        exerciseId: c.exId,
      });
    });

    // ── 04 Упражнения: те же коррекции (до 4), имена из каталога ARM ─────
    for (const c of ordered4.slice(0, 4)) {
      if (!c.exId) continue;
      const cat = getArmExerciseById(c.exId);
      const nameRu = (cat as unknown as { nameRu?: string } | undefined)?.nameRu;
      const cue = c.cues?.[0] || c.warmup;
      exercises.push({
        id: `ex:${c.id}`,
        title: nameRu || cat?.name || c.title,
        target: `${weakLinkRu(diagnosis!.weakLink)} · ${implLabel(implement)}`,
        dosage: `${c.protocol} · ${c.dose}${c.freq ? ` · ${c.freq}` : ''}`,
        ...(cue ? { cue } : {}),
        ...(c.progression ? { progression: c.progression } : {}),
        ...(cat?.equipment ? { equipment: cat.equipment } : {}),
        exerciseId: c.exId,
        sourceRef: `${c.source} · armlift-correction.engine.ts`,
      });
    }
  }

  // ── 05 Техника: точка срыва, фолы, таймлайн, видео-флаги ──────────────
  let technique: DiagTechniqueItem | null = null;
  if (diag.failurePoint || diag.faultIds.length || videoFlags) {
    const timeline = safe<ReturnType<typeof attemptTimelineFor>>(() => attemptTimelineFor(implement), []);
    let phase = diag.failurePoint ? (timeline.find((p) => p.id === diag.failurePoint) ?? null) : null;
    if (!phase) {
      for (const fid of diag.faultIds) {
        const hit = timeline.find((p) => p.faultIds.includes(fid));
        if (hit) {
          phase = hit;
          break;
        }
      }
    }
    const errorParts: string[] = [];
    if (diag.failurePoint) errorParts.push(`Точка срыва: ${failureLabel(implement, diag.failurePoint)}`);
    if (faultLabels.length) errorParts.push(`Фолы: ${faultLabels.join(', ')}`);
    if (videoFlags) errorParts.push(`Видео: ${videoFlags.note}`);
    const faultCues = diag.faultIds.map((id) => findFault(implement, id)?.cue).filter((c): c is string => !!c);
    const cue =
      diagnosis?.cues[0] ||
      faultCues[0] ||
      (phase ? `Держи фазу «${phase.label}»: ${phase.good}` : 'Чистое выполнение по правилам снаряда');
    let drill: string | undefined;
    if (phase) {
      const links = phase.weakLinks.map((w) => weakLinkRu(w));
      drill = `${phase.label}: ${phase.good}${links.length ? ` · звенья: ${links.join(', ')}` : ''}`;
    }
    if (errorParts.length) {
      technique = {
        error: errorParts.join(' · '),
        cue,
        ...(drill ? { drill } : {}),
        recheck: 'Повторить замеры/видео и сравнить',
        sourceRef: `armlift-failure-modes.engine.ts · armlift-attempt-timeline.engine.ts${videoFlags ? ' · armlift-video-flags.engine.ts' : ''}`,
      };
    }
  }

  // ── Красные флаги: боль/кожа/зоны → стоп и к врачу ────────────────────
  const redFlags: string[] = [];
  if (diag.pain) {
    redFlags.push(
      'красный флаг: отмечена боль при хвате — остановиться, хват не грузить; при отёке/онемении — к врачу',
    );
  }
  if (diag.elbowPain) {
    redFlags.push('красный флаг: боль в локте/запястье при хвате — остановиться; при сохранении боли — к врачу');
  }
  if (diag.skinTear) {
    redFlags.push('красный флаг: сорвана мозоль/кожа — щипок запрещён до заживления, остановиться');
  }
  if (diag.thumbWebPain) {
    redFlags.push('красный флаг: болит перепонка большого пальца — щипок запрещён, остановиться');
  }
  const painMap = safe<ReturnType<typeof assessArmliftPainMap> | null>(
    () =>
      assessArmliftPainMap({
        zones: diag.painZones,
        numbness: diag.condNumb,
        swelling: diag.condSwell,
        nightPain: diag.condNight,
      }),
    null,
  );
  if (painMap?.stop && painMap.stopNote) {
    redFlags.push(`красный флаг: ${painMap.stopNote} — остановиться / к врачу`);
  } else if (painMap && painMap.unload.length) {
    redFlags.push(`красный флаг: боль — ${painMap.unloadNote} — остановиться на провокации, при ухудшении к врачу`);
  }

  // ── 06 Динамика: история диагнозов, ретест, журнал помоста ────────────
  const series: DiagDynamicsSeries[] = [];
  const deltas: DiagDynamicsDelta[] = [];
  let diagDue: string | null = null;

  const history: ArmliftDiagSnapshot[] = safe(() => loadDiagHistory(), [] as ArmliftDiagSnapshot[]);
  if (history.length) {
    const snapshots = history.filter(
      (s) => s && s.implement === implement && s.completenessPct != null && Number.isFinite(Number(s.completenessPct)),
    );
    if (snapshots.length) {
      series.push({
        id: 'completeness',
        label: 'Полнота диагностики',
        unit: '%',
        points: snapshots.map((s) => ({
          at: s.date,
          value: Number(s.completenessPct),
          ...(s.weakLink ? { label: weakLinkRu(s.weakLink) } : {}),
        })),
      });
    }
    const cTrend = safe<number[]>(() => completenessTrend(history, implement), []);
    if (cTrend.length >= 2) {
      const diff = cTrend[cTrend.length - 1] - cTrend[0];
      deltas.push({
        id: 'completeness',
        label: 'Полнота диагностики',
        text: `${cTrend[0]}% → ${cTrend[cTrend.length - 1]}% (Δ ${diff >= 0 ? '+' : ''}${diff} п.п. за ${cTrend.length} замеров)`,
        tone: diff > 0 ? 'ok' : diff < 0 ? 'warn' : 'muted',
      });
    }
    const hDelta = safe<string | null>(() => historyDeltaFor(history, implement), null);
    if (hDelta) {
      deltas.push({
        id: 'history',
        label: 'Смена звена/причины',
        text: localizeHistoryDelta(hDelta),
        tone: /держится/.test(hDelta) ? 'muted' : 'info',
      });
    }
  }

  const prevSnap = safe<ArmliftDiagSnapshot | null>(() => lastSnapshotFor(implement, false), null);
  if (prevSnap) {
    const weeks = safe(() => weeksBetween(prevSnap.date, localIsoDate(now)), 0);
    const pairs: Array<[string, number | null | undefined, number | null]> = [
      ['Pinch', prevSnap.pinchHoldSec, diag.pinchHoldSec],
      ['Farmer', prevSnap.farmerHoldSec, diag.farmerHoldSec],
      ['CoC', prevSnap.cocLevel, lift.cocLevel],
      ['Silver', prevSnap.silverSec, lift.silverSec],
    ];
    const valid = pairs.filter(([, p, c]) => p != null && c != null && Number(p) > 0 && Number(c) > 0);
    for (const [name, p, c] of valid) {
      const verdict = safe<ReturnType<typeof retestVerdict>>(() => retestVerdict(p, c, weeks), {
        verdict: 'no_data',
        text: 'Нет пары замеров — вердикта нет',
      });
      const rel = safe<ReturnType<typeof retestReliability>>(() => retestReliability(p, c), {
        cvPct: null,
        warning: null,
      });
      const warn = rel.warning ? ` · ${rel.warning}` : '';
      const tone: DiagTone =
        verdict.verdict === 'up'
          ? 'ok'
          : verdict.verdict === 'deload'
            ? 'danger'
            : verdict.verdict === 'stagnant'
              ? 'warn'
              : 'muted';
      deltas.push({
        id: `retest:${name.toLowerCase()}`,
        label: `Ретест: ${name}`,
        text: `${verdict.text}${warn} · прошлый снапшот ${prevSnap.date}`,
        tone,
      });
    }
    if (!valid.length && weeks >= 4) {
      diagDue = `Прошло ${weeks} нед с замера ${prevSnap.date} — пора перетест`;
    }
  }

  const baseImpl = implement.replace(/_[LR]$/, '');
  const implLog = log.filter(
    (e) =>
      e &&
      typeof e.date === 'string' &&
      e.success === true &&
      String(e.implement || 'rolling_thunder').replace(/_[LR]$/, '') === baseImpl &&
      Number.isFinite(Number(e.weightKg)) &&
      Number(e.weightKg) > 0,
  );
  if (implLog.length) {
    series.push({
      id: `log:${implement}`,
      label: `Журнал помоста: ${implLabel(implement)}`,
      unit: 'кг',
      points: implLog.map((e) => ({ at: e.date, value: Number(e.weightKg) })),
    });
  }
  if (matchedTrend) {
    const dKg = matchedTrend.deltaKg;
    const dPct = matchedTrend.deltaPct;
    deltas.push({
      id: 'log-trend',
      label: `Тренд по журналу: ${implLabel(implement)}`,
      text: `${dKg >= 0 ? '+' : ''}${dKg} кг (${dPct >= 0 ? '+' : ''}${dPct}%) · ${matchedTrend.firstKg} → ${matchedTrend.lastKg} кг за ${matchedTrend.n} успешных попыток`,
      tone: dKg > 0 ? 'ok' : dKg < 0 ? 'warn' : 'muted',
    });
  }

  const dynamicsNote =
    series.length || deltas.length
      ? undefined
      : 'Истории пока нет: сохрани снапшот диагностики и повтори замеры — после этого появится дельта и вердикт ретеста.';
  const retests: DiagRetestItem[] = [
    { id: 'pomost', label: 'Замеры снарядов', tab: 'pomost', hint: 'Обновить замеры снарядов и сравнить с прошлыми' },
    {
      id: 'diag',
      label: 'Диагностика',
      tab: 'diag',
      hint: diagDue ?? 'Повторить точку срыва и холд-тесты, сохранить снапшот',
    },
    { id: 'corr', label: 'Коррекция', tab: 'corr', hint: 'Перенести топ-3 коррекций в Арм-конструктор' },
  ];
  const dynamics: DiagDynamicsModel = {
    series,
    deltas,
    retests,
    ...(dynamicsNote ? { note: dynamicsNote } : {}),
  };

  const note =
    !report?.filled && !hasDiagInput
      ? 'Данных пока мало: введи замеры снарядов в «Замерах» и заполни «Диагностику» (точка срыва, фолы, холд-тесты).'
      : undefined;

  return {
    direction: 'armlift',
    builtAt: now.toISOString(),
    facts,
    gaps,
    redFlags: Array.from(new Set(redFlags)),
    hypotheses,
    corrections,
    exercises,
    technique,
    dynamics,
    evidenceIds: [...DIAG_CORE_EVIDENCE_IDS],
    ...(note ? { note } : {}),
  };
}
