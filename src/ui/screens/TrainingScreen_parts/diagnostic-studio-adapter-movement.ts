/**
 * diagnostic-studio-adapter-movement.ts — снимок этапов для «ПЛ · Движение».
 *
 * Волна 2–3 студии: собирает «Причину» (гипотезы по фазе, траектории, VBT,
 * лимитерам и слабым группам), «Коррекцию», «Упражнения», «Технику» и
 * «Динамику» из существующего состояния `he_lift_master_v1` и движков
 * «Мастера движения». Формулы не копируются: вызовы идут в те же движки, что и
 * у `LiftMasterCard` (`unifiedLiftDiagnosis`, `diagnoseLift`, `diagnoseVelocity`,
 * `analyzeLimiterForLift`, `detectWeakMusclesByE1rm`, …).
 *
 * Правила:
 *  - только чтение localStorage (ни одной записи);
 *  - битый/частичный JSON не ломает снимок — возвращается валидный пустой;
 *  - движок движения не отдаёт уверенность — она честно помечена как ориентир
 *    по фактам, без выдуманных порогов;
 *  - нет входных данных — нет гипотез/коррекций/упражнений, только пробелы.
 */
import { getExerciseByIdFull } from '../../../core/exercise-catalog';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import { WEAK_POINTS_BY_LIFT, type Lift, type WeakPoint } from '../../../engines/lms/weakpoint-pl';
import {
  BAR_PATH_ISSUES,
  barPathAnalysis,
  barPathIssuesForLift,
  diagnoseLift,
  type BarPathAnalysis,
  type BarPathIssue,
  type LiftDiagnosis,
} from '../../../engines/pro/lift-diagnostics.engine';
import {
  LIMITER_CATEGORY_MAP,
  analyzeLimiterForLift,
  limiterOptionById,
  resolveLimiterExercise,
  type LimiterExerciseItem,
  type LimiterOption,
  type LimiterProtocol,
} from '../../../engines/pro/limiter-calculator.engine';
import { diagnoseAsymmetry } from '../../../engines/pro/pl-asymmetry.engine';
import { RED_FLAGS, checkRedFlags, type RedFlagId } from '../../../engines/pro/pl-red-flags.engine';
import { unifiedLiftDiagnosis, type UnifiedLiftDiagnosis } from '../../../engines/pro/unified-lift-diagnosis.engine';
import { diagnoseVelocity, velocityLoss, type VelocityLossThreshold } from '../../../engines/pro/vbt.engine';
import {
  WEAK_MUSCLE_GROUP_LABELS,
  detectWeakMusclesByE1rm,
  diffWeakE1rm,
  type E1rmSnapshot,
  type WeakMuscleSession,
  type WeakMuscleSignal,
} from '../../../engines/pro/weak-muscle-detection.engine';
import { DIAG_CORE_EVIDENCE_IDS } from './diagnostic-studio-evidence';
import { readJsonArray, readJsonRecord, strOf } from './diagnostic-studio-stages';
import type {
  DiagCorrectionItem,
  DiagDirectionSnapshot,
  DiagDynamicsDelta,
  DiagDynamicsSeries,
  DiagExerciseItem,
  DiagFactItem,
  DiagGapItem,
  DiagHypothesisItem,
  DiagRetestItem,
  DiagTechniqueItem,
  DiagTone,
} from './diagnostic-studio-stages';

const MASTER_KEY = 'he_lift_master_v1';
const HISTORY_KEY = 'he_lift_master_history_v1';
const TREND_KEY = 'he_lift_master_trend_v1';
const SNAPS_KEY = 'he_lift_tech_snaps_v1';
const QUEUE_KEY = 'he_planner_apply_queue';
const LAST_APPLY_KEY = 'he_planner_apply';
const SRC = 'he_lift_master_v1';
const HONESTY_NOTE = 'уверенность не рассчитана движком — ориентир по фактам';
const MAX_HYPOTHESES = 4;
const MAX_CORRECTIONS = 3;
const MAX_EXERCISES = 4;

type Rec = Record<string, unknown>;

const LIFT_RU: Record<Lift, string> = {
  bench: 'Жим лёжа',
  squat: 'Присед',
  deadlift: 'Становая тяга (классика)',
  ohp: 'Жим стоя',
  row: 'Тяга в наклоне',
  pulldown: 'Тяга верхнего блока',
  incline_press: 'Жим на наклонной',
  sumo: 'Становая тяга (сумо)',
  biceps: 'Подъём на бицепс',
  triceps: 'Трицепс',
  calf: 'Икры',
  shrug: 'Шраги (трапеции)',
};

const PHASE_RU: Record<string, string> = {
  off_chest: 'Сход с груди',
  mid: 'Средняя точка',
  lockout: 'Дожим',
  start: 'Старт',
  bottom: 'Низ (выход из ямы)',
  sumo_start: 'Сумо: старт',
  sumo_mid: 'Сумо: середина',
  sumo_lockout: 'Сумо: дожим',
  ohp_start: 'Старт с плеч',
  ohp_mid: 'Середина',
  ohp_lockout: 'Дожим вверх',
  row_start: 'Старт (съём)',
  row_mid: 'Середина',
  row_squeeze: 'Сведение лопаток',
  pd_top: 'Верх (старт)',
  pd_mid: 'Середина',
  pd_squeeze: 'Сведение к груди',
  inc_off: 'Сход с груди (верх)',
  inc_mid: 'Середина',
  inc_lockout: 'Дожим',
  biceps_start: 'Старт',
  biceps_mid: 'Середина',
  biceps_top: 'Пик',
  triceps_start: 'Разгибание: старт',
  triceps_mid: 'Разгибание: середина',
  triceps_lockout: 'Разгибание: дожим',
  calf_bottom: 'Икры: низ (растяжение)',
  calf_mid: 'Икры: середина',
  calf_top: 'Икры: верх (пик)',
  shrug_start: 'Шраги: старт',
  shrug_mid: 'Шраги: середина',
  shrug_top: 'Шраги: пик (удержание)',
};

const ISSUE_RU: Record<BarPathIssue, string> = {
  forward_drift: 'Уход штанги вперёд',
  hips_shoot_up: 'Таз выстреливает вверх',
  good_morning: 'Good-morning присед',
  bar_loops: 'Петлеобразная траектория',
  asymmetric: 'Асимметрия сторон',
};

const MEET_STRATEGY_RU: Record<string, string> = {
  conservative: 'консервативная',
  balanced: 'сбалансированная',
  aggressive: 'агрессивная',
};

const VBT_GOAL_RU: Record<string, string> = {
  strength: 'сила',
  speed: 'скорость',
  mass: 'масса',
};

const VBT_METRIC_RU: Record<string, string> = {
  mcv: 'средняя (MCV)',
  mpv: 'MPV',
  peak: 'пиковая',
};

const ASYM_SIDE_RU: Record<'left' | 'right', string> = {
  left: 'левая',
  right: 'правая',
};

const isLift = (v: unknown): v is Lift => typeof v === 'string' && Object.prototype.hasOwnProperty.call(LIFT_RU, v);

function toNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function rawNumStr(v: unknown): string {
  if (typeof v === 'string') return v.trim().slice(0, 20);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function roundTo(n: number, digits = 1): number {
  const k = 10 ** digits;
  return Math.round(n * k) / k;
}

function validTs(ts: number): boolean {
  return Number.isFinite(ts) && ts > 0 && ts <= 8640000000000000;
}

/** Правдоподобные пределы метрик истории — как в `LiftMasterCard.inRange`. */
function inRange(v: unknown, min: number, max: number): number | null {
  const n = toNum(v);
  if (n == null) return null;
  return n >= min && n <= max ? roundTo(n, 1) : null;
}

function normName(s: string): string {
  return s.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function slug(s: string): string {
  const out = s
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return out || 'x';
}

/** Формат протокола лимитера — тот же, что в `LiftMasterCard.protocolText`. */
function protocolText(p: LimiterProtocol): string {
  const base = `${p.sets}×${p.reps} @${Math.round(p.pct * 100)}% RIR ${p.rir}`;
  const extras = [
    p.holdSec ? `удержание ${p.holdSec}с` : '',
    p.tempo ? `темп ${p.tempo}` : '',
    p.rest ? `отдых ${p.rest}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return extras ? `${base} · ${extras}` : base;
}

type AnalyzedOption = { option: LimiterOption; items: LimiterExerciseItem[] };

interface SelectedLimiter {
  option: LimiterOption;
  names: string[];
}

interface ParsedHistory {
  ts: number;
  e1rmBest: number | null;
  slowPct: number | null;
  xLoopCm: number | null;
  vmaxMS: number | null;
}

interface TechSnap {
  date: string;
  issuesCount: number;
}

type MetricKey = 'e1rmBest' | 'slowPct' | 'xLoopCm' | 'vmaxMS';

function matchOptionByName(name: string, analyzed: AnalyzedOption[]): AnalyzedOption | undefined {
  const t = normName(name);
  if (!t) return undefined;
  return analyzed.find(
    (a) => a.items.some((it) => normName(it.exercise.name) === t) || a.option.assistance.some((n) => normName(n) === t),
  );
}

function catalogIdOf(id: string | undefined): string | undefined {
  if (!id) return undefined;
  try {
    return getExerciseByIdFull(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

function resolveExerciseName(name: string): { id?: string; exerciseName: string; equipment?: string } {
  try {
    const ex = resolveLimiterExercise(name);
    if (ex) return { id: ex.id, exerciseName: ex.name, equipment: ex.equipment };
  } catch {
    /* пул упражнений недоступен — остаётся имя из движка */
  }
  return { exerciseName: name };
}

function catalogIdForName(name: string, analyzed: AnalyzedOption[]): string | undefined {
  const hit = matchOptionByName(name, analyzed);
  const item = hit?.items.find((it) => normName(it.exercise.name) === normName(name)) ?? hit?.items[0] ?? null;
  const fromItem = catalogIdOf(item?.exercise.id);
  if (fromItem) return fromItem;
  return catalogIdOf(resolveExerciseName(name).id);
}

function safeDiagnoseLift(lift: Lift, phase: WeakPoint): LiftDiagnosis | null {
  try {
    return diagnoseLift(lift, phase);
  } catch {
    return null;
  }
}

function cleanThreshold(raw: unknown): VelocityLossThreshold {
  const n = toNum(raw);
  return n != null && n >= 5 && n <= 60 ? (Math.round(n) as VelocityLossThreshold) : 20;
}

function parseSelectedLimiters(st: Rec, lift: Lift): SelectedLimiter[] {
  const map = st.selectedGeom;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  const out: SelectedLimiter[] = [];
  const seen = new Set<string>();
  for (const [key, value] of Object.entries(map as Rec)) {
    if (!Array.isArray(value)) continue;
    const parts = key.split('|');
    if (parts.length < 3 || parts[0] !== lift) continue;
    const option = limiterOptionById(parts.slice(2).join('|'));
    if (!option || option.lift !== lift || seen.has(option.id)) continue;
    const names = value
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => x.trim())
      .slice(0, 12);
    if (!names.length) continue;
    seen.add(option.id);
    out.push({ option, names });
  }
  return out;
}

function parseHistory(lift: Lift): ParsedHistory[] {
  const out: ParsedHistory[] = [];
  for (const raw of readJsonArray(HISTORY_KEY)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const r = raw as Rec;
    if (r.lift !== lift) continue;
    const ts = toNum(r.ts);
    if (ts == null || !validTs(ts)) continue;
    const e1rm = toNum(r.e1rmBest);
    out.push({
      ts,
      e1rmBest: e1rm != null && e1rm > 0 ? roundTo(e1rm, 1) : null,
      slowPct: inRange(r.slowPct, 0, 100),
      xLoopCm: inRange(r.xLoopCm, 0, 200),
      vmaxMS: inRange(r.vmaxMS, 0, 10),
    });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** `he_lift_master_trend_v1` — один `E1rmSnapshot` (или массив, берём последний валидный). */
function parseTrendSnapshot(): E1rmSnapshot | null {
  const single = readJsonRecord(TREND_KEY);
  const list: unknown[] = single ? [single] : readJsonArray(TREND_KEY);
  let found: E1rmSnapshot | null = null;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const r = raw as Rec;
    const ts = toNum(r.ts);
    if (ts == null || !validTs(ts)) continue;
    const e1rmsRaw = r.e1rms;
    if (!e1rmsRaw || typeof e1rmsRaw !== 'object' || Array.isArray(e1rmsRaw)) continue;
    const e1rms: Record<string, number> = {};
    for (const [group, value] of Object.entries(e1rmsRaw as Rec)) {
      const n = toNum(value);
      if (n != null && n > 0) e1rms[group] = n;
    }
    if (Object.keys(e1rms).length) found = { ts, e1rms };
  }
  return found;
}

function parseTechSnaps(lift: Lift): TechSnap[] {
  const map = readJsonRecord(SNAPS_KEY);
  if (!map) return [];
  const rawList = map[lift];
  if (!Array.isArray(rawList)) return [];
  const out: TechSnap[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const r = raw as Rec;
    const date = strOf(r.date).slice(0, 10);
    const issuesCount = toNum(r.issuesCount);
    if (!date || issuesCount == null || issuesCount < 0) continue;
    out.push({ date, issuesCount });
  }
  return out.sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
}

/** Есть ли в очереди/последней заявке планировщика пакет «Мастера движения» по этому лифту. */
function hasPlannerEntry(lift: Lift): boolean {
  const liftRu = LIFT_RU[lift];
  const prefix = `${lift}|`;
  const matches = (entry: unknown): boolean => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const r = entry as Rec;
    const label = strOf(r.label);
    if (label.includes(`Мастер ${liftRu}`) || label.includes(`Диагностика ${liftRu}`)) return true;
    const data = r.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    for (const field of ['diagnosticExerciseMap', 'limiterExerciseMap']) {
      const map = (data as Rec)[field];
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        if (Object.keys(map as Rec).some((k) => k.startsWith(prefix))) return true;
      }
    }
    return false;
  };
  if (readJsonArray(QUEUE_KEY).some(matches)) return true;
  const last = readJsonRecord(LAST_APPLY_KEY);
  return !!last && matches(last);
}

function deltaTone(delta: number, upIsGood: boolean): DiagTone {
  if (delta === 0) return 'muted';
  return delta > 0 === upIsGood ? 'ok' : 'warn';
}

function historyDeltaText(metric: MetricKey, delta: number, n: number): string {
  const sign = delta > 0 ? '+' : '';
  switch (metric) {
    case 'e1rmBest':
      return `Δ e1RM ${sign}${delta} кг за ${n} срезов`;
    case 'slowPct':
      return `Δ медленных отрезков ${sign}${delta} п.п. за ${n} срезов`;
    case 'xLoopCm':
      return `Δ xLoop ${sign}${delta} см за ${n} срезов`;
    default:
      return `Δ vmax ${sign}${delta} м/с за ${n} срезов`;
  }
}

interface CorrectionSeed {
  id: string;
  title: string;
  goal?: string;
  dose?: string;
  cue?: string;
  why?: string;
  sourceRef: string;
  exerciseId?: string;
}

export function buildMovementSnapshot(now: Date = new Date()): DiagDirectionSnapshot {
  const raw = readJsonRecord(MASTER_KEY);
  const hasState = !!raw && Object.keys(raw).length > 0;
  const st: Rec = raw ?? {};

  const rawLift = strOf(st.lift);
  const liftValid = isLift(rawLift);
  const lift: Lift = liftValid ? (rawLift as Lift) : 'bench';

  // perLift — сохранённые фазы/отклонения по лифтам; для текущего лифта
  // верхнеуровневые поля главнее, perLift используем только как фолбэк при их отсутствии.
  const perLiftMap =
    st.perLift && typeof st.perLift === 'object' && !Array.isArray(st.perLift) ? (st.perLift as Rec) : null;
  const perLiftEntryRaw = perLiftMap ? perLiftMap[lift] : null;
  const perLiftEntry =
    perLiftEntryRaw && typeof perLiftEntryRaw === 'object' && !Array.isArray(perLiftEntryRaw)
      ? (perLiftEntryRaw as Rec)
      : null;

  const phasesForLift = (WEAK_POINTS_BY_LIFT[lift] ?? []) as readonly string[];
  const rawPhase = 'phase' in st ? st.phase : perLiftEntry?.phase;
  const phase: WeakPoint | '' =
    typeof rawPhase === 'string' && phasesForLift.includes(rawPhase) ? (rawPhase as WeakPoint) : '';

  const allowedIssues = barPathIssuesForLift(lift) as readonly string[];
  const rawIssues = 'issues' in st ? st.issues : perLiftEntry?.issues;
  const issues: BarPathIssue[] = Array.isArray(rawIssues)
    ? Array.from(
        new Set(rawIssues.filter((x): x is BarPathIssue => typeof x === 'string' && allowedIssues.includes(x))),
      )
    : [];

  const vbtBestStr = rawNumStr(st.vbtBest);
  const vbtLastStr = rawNumStr(st.vbtLast);
  const vbtWeightStr = rawNumStr(st.vbtWeight);
  const vbtGoalRaw = strOf(st.vbtGoal).slice(0, 20);
  const vbtGoal = vbtGoalRaw || 'strength';
  const vbtMetricSet = st.vbtMetric === 'mcv' || st.vbtMetric === 'mpv' || st.vbtMetric === 'peak';
  const vbtMetric = st.vbtMetric === 'peak' ? 'peak' : st.vbtMetric === 'mpv' ? 'mpv' : 'mcv';
  const vbtThresholdRaw = toNum(st.vbtThreshold);
  const vbtThresholdSet = vbtThresholdRaw != null && vbtThresholdRaw >= 5 && vbtThresholdRaw <= 60;
  const vbtThreshold = cleanThreshold(st.vbtThreshold);

  const bestNum = toNum(vbtBestStr);
  const lastNum = toNum(vbtLastStr);
  const weightNum = toNum(vbtWeightStr);
  const bestVal = bestNum != null && bestNum > 0 ? bestNum : null;
  const lastVal = lastNum != null && lastNum > 0 ? lastNum : null;
  const weightKg = weightNum != null && weightNum > 0 ? weightNum : null;
  const vbtPairValid = bestVal != null && lastVal != null && lastVal <= bestVal;

  const weakMuscleGroups = Array.isArray(st.weakMuscleGroups)
    ? Array.from(
        new Set(
          st.weakMuscleGroups.filter(
            (g): g is string =>
              typeof g === 'string' && Object.prototype.hasOwnProperty.call(WEAK_MUSCLE_GROUP_LABELS, g),
          ),
        ),
      )
    : [];

  const asymL = rawNumStr(st.asymL);
  const asymR = rawNumStr(st.asymR);
  const asymLeft = toNum(asymL);
  const asymRight = toNum(asymR);
  const asymSide: 'left' | 'right' | null = st.asymSide === 'left' || st.asymSide === 'right' ? st.asymSide : null;
  let asym: ReturnType<typeof diagnoseAsymmetry> = null;
  if (asymLeft != null && asymRight != null && asymLeft > 0 && asymRight > 0) {
    try {
      asym = diagnoseAsymmetry(asymLeft, asymRight);
    } catch {
      asym = null;
    }
  }

  const rawRedFlags = Array.isArray(st.redFlags) ? st.redFlags : [];
  const validFlagIds = rawRedFlags.filter(
    (x): x is RedFlagId => typeof x === 'string' && RED_FLAGS.some((f) => f.id === x),
  );
  const flagRes = checkRedFlags(validFlagIds);
  const redFlags = [
    ...flagRes.stopItems.map((label) => `красный флаг: ${label} — остановиться и к врачу`),
    ...flagRes.cautionItems.map((label) => `красный флаг: ${label} — снизить интенсивность и наблюдать`),
  ];

  const meetDate = strOf(st.meetDate).slice(0, 10);
  const meetStrategyRaw = strOf(st.meetStrategy);
  const meetStrategyPresent = meetStrategyRaw in MEET_STRATEGY_RU;
  const meetStrategy = meetStrategyPresent ? meetStrategyRaw : 'balanced';
  const meetMaxS = rawNumStr(st.meetMaxS);
  const meetMaxB = rawNumStr(st.meetMaxB);
  const meetMaxD = rawNumStr(st.meetMaxD);

  const selectedLimiters = parseSelectedLimiters(st, lift);

  // Дневник (живой he_workout_log_v2 через общий адаптер) — для слабых групп по e1RM.
  let diarySessions: WeakMuscleSession[] = [];
  try {
    diarySessions = loadHubDiarySessions();
  } catch {
    diarySessions = [];
  }
  let weakSignals: WeakMuscleSignal[] = [];
  try {
    weakSignals = detectWeakMusclesByE1rm(diarySessions);
  } catch {
    weakSignals = [];
  }

  let vbtDiag: ReturnType<typeof diagnoseVelocity> | null = null;
  if (vbtPairValid && bestVal != null && lastVal != null) {
    try {
      vbtDiag = diagnoseVelocity(lift, bestVal, lastVal, weightKg ?? undefined, vbtThreshold);
    } catch {
      vbtDiag = null;
    }
  }

  const hasPhaseInput = !!phase;
  const hasIssueInput = issues.length > 0;
  const hasVbtInput = vbtPairValid;
  const hasLimiterInput = selectedLimiters.length > 0;
  const hasDiagInput =
    hasState && (hasPhaseInput || hasIssueInput || hasVbtInput || hasLimiterInput || weakSignals.length > 0);
  const phaseBacked = hasPhaseInput || hasIssueInput || hasVbtInput;

  // ── Динамика: история, снимки техники, тренд слабых групп ──────────────
  const history = parseHistory(lift);
  const series: DiagDynamicsSeries[] = [];
  const deltas: DiagDynamicsDelta[] = [];

  const metricDefs: ReadonlyArray<{ id: MetricKey; label: string; unit: string; upIsGood: boolean }> = [
    { id: 'e1rmBest', label: 'e1RM (лучший срез)', unit: 'кг', upIsGood: true },
    { id: 'slowPct', label: 'Медленные отрезки (heat)', unit: '%', upIsGood: false },
    { id: 'xLoopCm', label: 'Петля штанги (xLoop)', unit: 'см', upIsGood: false },
    { id: 'vmaxMS', label: 'Пиковая скорость (vmax)', unit: 'м/с', upIsGood: true },
  ];
  for (const def of metricDefs) {
    const points = history
      .filter((h) => h[def.id] != null)
      .map((h) => ({ at: new Date(h.ts).toISOString(), value: h[def.id] as number }));
    if (!points.length) continue;
    series.push({ id: def.id, label: def.label, unit: def.unit, points });
    if (points.length >= 2) {
      const first = points[0].value;
      const last = points[points.length - 1].value;
      const delta = roundTo(last - first, def.id === 'vmaxMS' ? 2 : 1);
      deltas.push({
        id: def.id,
        label: def.label,
        text: historyDeltaText(def.id, delta, points.length),
        tone: deltaTone(delta, def.upIsGood),
      });
    }
  }

  const snaps = parseTechSnaps(lift);
  if (snaps.length >= 2) {
    const first = snaps[0];
    const last = snaps[snaps.length - 1];
    const delta = last.issuesCount - first.issuesCount;
    deltas.push({
      id: 'techIssues',
      label: 'Снимки техники (замечаний)',
      text: `Δ замечаний ${delta > 0 ? '+' : ''}${delta} за ${snaps.length} снимков (${first.issuesCount} → ${last.issuesCount})`,
      tone: deltaTone(delta, false),
    });
  }

  const trendSnap = parseTrendSnapshot();
  if (trendSnap && diarySessions.length > 0) {
    try {
      for (const d of diffWeakE1rm(trendSnap, weakSignals).slice(0, 4)) {
        if (d.deltaPct != null && d.after != null) {
          deltas.push({
            id: `weak:${d.group}`,
            label: `Слабая группа: ${d.label}`,
            text: `Δ e1RM ${d.before} → ${d.after} кг (${d.deltaPct >= 0 ? '+' : ''}${d.deltaPct}%)`,
            tone: deltaTone(d.deltaPct, true),
          });
        } else if (d.recovered) {
          deltas.push({
            id: `weak:${d.group}`,
            label: `Слабая группа: ${d.label}`,
            text: `e1RM ${d.before} кг → группа не в слабых (восстановилась или мало данных)`,
            tone: 'ok',
          });
        }
      }
    } catch {
      /* тренд недоступен — дельту не выдумываем */
    }
  }

  const retests: DiagRetestItem[] = [
    {
      id: 'vbt',
      label: 'VBT: best/last',
      tab: 'workspace',
      hint: 'Ввести лучший и последний повтор (м/с) в блоке 7 «VBT» — потеря скорости пересчитается движком.',
    },
    {
      id: 'issues',
      label: 'Повторить разбор траектории',
      tab: 'workspace',
      hint: 'Отметить отклонения в блоке 5 «Движение штанги» и сравнить с прошлым разбором.',
    },
    {
      id: 'history',
      label: 'Недельный срез',
      tab: 'workspace',
      hint: 'Сохранить недельный срез (e1RM, фаза, bar-path, heat) — дельта появится со вторым срезом.',
    },
  ];
  const dynamicsNote =
    series.length || deltas.length
      ? undefined
      : 'Истории пока нет: недельные срезы (e1RM, bar-path, heat) и снимки техники появятся после сохранения в хабе «Движение» — тогда появится честная дельта.';

  // ── 01 Факты ──────────────────────────────────────────────────────────
  const facts: DiagFactItem[] = [];
  if (liftValid) {
    facts.push({
      id: 'lift',
      kind: 'profile',
      label: 'Выбранное движение',
      value: LIFT_RU[lift],
      sourceRef: SRC,
    });
  }
  if (phase) {
    facts.push({
      id: 'phase',
      kind: 'test',
      label: 'Фаза срыва',
      value: PHASE_RU[phase] ?? phase,
      sourceRef: SRC,
    });
  }
  if (issues.length) {
    facts.push({
      id: 'issues',
      kind: 'test',
      label: 'Отклонения траектории (bar-path)',
      value: issues.map((i) => ISSUE_RU[i] ?? i).join(' · '),
      numeric: issues.length,
      sourceRef: SRC,
    });
  }
  if (weakMuscleGroups.length) {
    facts.push({
      id: 'weak-groups',
      kind: 'test',
      label: 'Слабые группы (отмечены в хабе)',
      value: weakMuscleGroups.map((g) => WEAK_MUSCLE_GROUP_LABELS[g] ?? g).join(', '),
      sourceRef: SRC,
    });
  }
  if (asym) {
    const weakerRu = ASYM_SIDE_RU[asym.weaker];
    const manualPart = asymSide ? ` · вручную отмечено: ${ASYM_SIDE_RU[asymSide]}` : '';
    facts.push({
      id: 'asym',
      kind: 'measure',
      label: 'Асимметрия сторон (L/R)',
      value: `L ${asymLeft} / R ${asymRight} → ${asym.pct}% · слабее ${weakerRu} (${asym.verdict})${manualPart}`,
      numeric: asym.pct,
      unit: '%',
      sourceRef: `${SRC} · pl-asymmetry.engine.ts`,
    });
  } else if (asymSide) {
    facts.push({
      id: 'asym-side',
      kind: 'test',
      label: 'Слабее сторона (отмечено вручную)',
      value: ASYM_SIDE_RU[asymSide],
      sourceRef: SRC,
    });
  }
  if (bestVal != null) {
    facts.push({
      id: 'vbt-best',
      kind: 'test',
      label: 'VBT: лучший повтор',
      value: `${bestVal} м/с`,
      numeric: bestVal,
      unit: 'м/с',
      sourceRef: SRC,
    });
  }
  if (lastVal != null) {
    facts.push({
      id: 'vbt-last',
      kind: 'test',
      label: 'VBT: последний повтор',
      value: `${lastVal} м/с`,
      numeric: lastVal,
      unit: 'м/с',
      sourceRef: SRC,
    });
  }
  if (vbtDiag) {
    const weightPart = weightKg != null ? ` · ${weightKg} кг` : '';
    facts.push({
      id: 'vbt-loss',
      kind: 'test',
      label: `VBT: потеря скорости (порог ${vbtThreshold}%)`,
      value: `${vbtDiag.lossPct}% · ${vbtDiag.zone}${weightPart}${vbtDiag.exceeded ? ' · порог превышен' : ''}`,
      numeric: vbtDiag.lossPct,
      unit: '%',
      sourceRef: `${SRC} · vbt.engine.ts`,
    });
  }
  if (hasState && (vbtGoalRaw || vbtMetricSet || vbtThresholdSet)) {
    facts.push({
      id: 'vbt-settings',
      kind: 'profile',
      label: 'VBT: настройки',
      value: `цель ${VBT_GOAL_RU[vbtGoal] ?? vbtGoal} · метрика ${VBT_METRIC_RU[vbtMetric] ?? vbtMetric} · порог ${vbtThreshold}%`,
      sourceRef: SRC,
    });
  }
  if (meetDate) {
    facts.push({
      id: 'meet-date',
      kind: 'profile',
      label: 'Дата старта',
      value: meetDate,
      sourceRef: SRC,
    });
  }
  if (meetStrategyPresent) {
    facts.push({
      id: 'meet-strategy',
      kind: 'profile',
      label: 'Стратегия старта',
      value: MEET_STRATEGY_RU[meetStrategy] ?? meetStrategy,
      sourceRef: SRC,
    });
  }
  for (const [id, label, rawVal] of [
    ['meet-squat', 'Соревновательный ПМ: присед', meetMaxS],
    ['meet-bench', 'Соревновательный ПМ: жим', meetMaxB],
    ['meet-dead', 'Соревновательный ПМ: тяга', meetMaxD],
  ] as const) {
    const n = toNum(rawVal);
    if (n == null || n <= 0) continue;
    facts.push({ id, kind: 'profile', label, value: `${n} кг`, numeric: n, unit: 'кг', sourceRef: SRC });
  }
  if (weakSignals.length) {
    facts.push({
      id: 'weak-diary',
      kind: 'diary',
      label: 'Дневник: слабые группы по e1RM',
      value: weakSignals
        .map(
          (s) =>
            `${s.label} (${s.deltaPct >= 0 ? '+' : ''}${s.deltaPct}%, ${s.status === 'weak' ? 'просадка' : 'плато'})`,
        )
        .join(' · '),
      sourceRef: 'he_workout_log_v2 · weak-muscle-detection.engine.ts',
    });
  }
  if (history.length) {
    facts.push({
      id: 'history',
      kind: 'diary',
      label: 'История диагностики (недельные срезы)',
      value: `${history.length} записей`,
      numeric: history.length,
      sourceRef: HISTORY_KEY,
    });
  }

  // ── Пробелы (честно: чего не хватает) ─────────────────────────────────
  const gaps: DiagGapItem[] = [];
  if (!phase) {
    gaps.push({
      id: 'phase',
      label: 'Фаза срыва не выбрана — угловая диагностика и подбор коррекций неполные',
      tab: 'workspace',
    });
  }
  if (!issues.length) {
    gaps.push({
      id: 'issues',
      label: 'Отклонения траектории не отмечены — bar-path не разобран',
      tab: 'workspace',
    });
  }
  if (!vbtPairValid) {
    const invalidOrder = bestVal != null && lastVal != null && lastVal > bestVal;
    gaps.push({
      id: 'vbt',
      label: invalidOrder
        ? 'VBT: последний повтор быстрее лучшего — проверь ввод (последний не может быть быстрее лучшего)'
        : 'VBT: нет пары «лучший/последний» — потеря скорости не рассчитана',
      tab: 'workspace',
    });
  }
  if (!history.length) {
    gaps.push({
      id: 'history',
      label: 'Истории срезов нет — динамика появится после недельного среза в хабе',
      tab: 'workspace',
    });
  }
  if (!hasPlannerEntry(lift)) {
    gaps.push({
      id: 'plan',
      label: 'Коррекции не отправлены в ПЛ-план — отметь упражнения и нажми «Добавить в ПЛ-авто» в хабе',
      tab: 'workspace',
    });
  }

  // ── 02–04 Причина, коррекции, упражнения ──────────────────────────────
  const hypotheses: DiagHypothesisItem[] = [];
  const corrections: DiagCorrectionItem[] = [];
  const exercises: DiagExerciseItem[] = [];

  let diag: UnifiedLiftDiagnosis | null = null;
  let barPathResult: BarPathAnalysis | null = null;
  if (issues.length > 0) {
    try {
      barPathResult = barPathAnalysis(lift, issues);
    } catch {
      barPathResult = null;
    }
  }

  if (hasDiagInput) {
    try {
      diag = unifiedLiftDiagnosis({
        lift,
        phase: phase || undefined,
        barPathIssues: issues,
        vbtBest: bestVal != null ? String(bestVal) : undefined,
        vbtLast: lastVal != null ? String(lastVal) : undefined,
        vbtWeight: weightKg != null ? String(weightKg) : undefined,
        vbtThreshold,
        sessions: diarySessions,
      });
    } catch {
      diag = null;
    }
  }

  if (diag) {
    let analyzed: AnalyzedOption[] = [];
    try {
      analyzed = Object.values(analyzeLimiterForLift(lift)).flat();
    } catch {
      analyzed = [];
    }

    const eff = diag.phases.effectivePhase;
    const movement = diag.phases.movement;
    const sticking = diag.phases.stickingDiagnosis ?? movement?.sticking ?? null;
    const stuck = sticking ?? (eff ? safeDiagnoseLift(lift, eff) : null);
    const phaseName = eff ? (PHASE_RU[eff] ?? eff) : '';
    const bp = diag.barPath.analysis ?? barPathResult;

    // Гипотезы: фаза → траектория → VBT → выбранные лимитеры → слабые группы → геометрия.
    if (phaseBacked && eff && movement) {
      const why = sticking?.biomechanicalReason || movement.weakPoint.description || movement.weakPoint.rationale || '';
      const supporting: string[] = [];
      if (phase) supporting.push(`выбрана фаза: ${phaseName}`);
      if (sticking) {
        supporting.push(
          `угол ${sticking.angleRangeDeg[0]}°–${sticking.angleRangeDeg[1]}° · сустав: ${sticking.keyJoint}`,
        );
        if (sticking.weakMuscles.length) {
          supporting.push(`слабые мышцы фазы: ${sticking.weakMuscles.join(', ')}`);
        }
      } else if (movement.weakPoint.description) {
        supporting.push(`описание фазы: ${movement.weakPoint.description}`);
      }
      if (vbtDiag?.suggestedPhase === eff) {
        supporting.push(`VBT: потеря ${vbtDiag.lossPct}% при пороге ${vbtThreshold}% указывает на эту фазу`);
      }
      if (!supporting.length) supporting.push(`фаза по движку: ${phaseName}`);
      const backedByVbt = !!vbtDiag?.suggestedPhase && vbtDiag.suggestedPhase === eff;
      hypotheses.push({
        id: `phase:${eff}`,
        label: `Фаза срыва «${phaseName}»: ${why}`,
        confidence: phase || backedByVbt ? 'medium' : 'low',
        supporting,
        contradicting: [HONESTY_NOTE],
        causeRef: `phase:${eff}`,
      });
    }

    if (bp) {
      for (const d of bp.diagnoses.slice(0, 2)) {
        if (hypotheses.length >= MAX_HYPOTHESES) break;
        const issueRu = ISSUE_RU[d.issue] ?? d.issue;
        const supporting = [`отмечено отклонение: ${issueRu}`];
        if (d.relatedPhase) {
          supporting.push(`связанная фаза: ${PHASE_RU[d.relatedPhase] ?? d.relatedPhase}`);
        }
        hypotheses.push({
          id: `barPath:${d.issue}`,
          label: `Траектория «${issueRu}»: ${d.cause} → ${d.correction}`,
          confidence: 'medium',
          supporting,
          contradicting: [HONESTY_NOTE],
          causeRef: `barPath:${d.issue}`,
        });
      }
    }

    if (vbtDiag && bestVal != null && lastVal != null && hypotheses.length < MAX_HYPOTHESES) {
      const support = [`лучший ${bestVal} → последний ${lastVal} м/с`, `порог потери скорости ${vbtThreshold}%`];
      if (weightKg != null) support.push(`вес ${weightKg} кг`);
      if (vbtDiag.exceeded) support.push('порог превышен');
      if (vbtDiag.e1RMByVelocity != null) support.push(`e1RM по скорости: ${vbtDiag.e1RMByVelocity} кг`);
      const phaseHint = vbtDiag.suggestedPhase
        ? `; вероятная фаза срыва: ${PHASE_RU[vbtDiag.suggestedPhase] ?? vbtDiag.suggestedPhase}`
        : '';
      hypotheses.push({
        id: 'vbt:velocity_loss',
        label: `VBT: потеря скорости ${vbtDiag.lossPct}% — ${vbtDiag.zone}${phaseHint}`,
        confidence: 'medium',
        supporting: support,
        contradicting: [HONESTY_NOTE],
        causeRef: 'vbt:velocity_loss',
      });
    }

    for (const sel of selectedLimiters) {
      if (hypotheses.length >= MAX_HYPOTHESES) break;
      const catLabel = LIMITER_CATEGORY_MAP[sel.option.category]?.label ?? sel.option.category;
      hypotheses.push({
        id: `limiter:${sel.option.id}`,
        label: `Лимитер «${sel.option.label}»: ${sel.option.description}`,
        confidence: 'medium',
        supporting: [`выбран в хабе: ${sel.names.join(', ')}`, `категория: ${catLabel}`, `метод: ${sel.option.method}`],
        contradicting: [HONESTY_NOTE],
        causeRef: `limiter:${sel.option.id}`,
      });
    }

    for (const sig of weakSignals) {
      if (hypotheses.length >= MAX_HYPOTHESES) break;
      const statusRu = sig.status === 'weak' ? 'просадка e1RM' : 'плато';
      const support = [
        `e1RM ${sig.currentE1rm} кг против ${sig.priorE1rm} кг (${sig.deltaPct >= 0 ? '+' : ''}${sig.deltaPct}%)`,
        `сессий в окне: ${sig.sessions}`,
      ];
      if (weakMuscleGroups.includes(sig.group)) support.push('группа отмечена в хабе');
      hypotheses.push({
        id: `weak:${sig.group}`,
        label: `Слабая группа «${sig.label}»: ${statusRu}`,
        confidence: sig.status === 'weak' ? 'medium' : 'low',
        supporting: support,
        contradicting: [HONESTY_NOTE],
        causeRef: `weak:${sig.group}`,
      });
    }

    if (
      phaseBacked &&
      !selectedLimiters.length &&
      diag.limiter.techniqueGeometry.length > 0 &&
      hypotheses.length < MAX_HYPOTHESES
    ) {
      const geo = diag.limiter.techniqueGeometry;
      const names = geo
        .slice(0, 3)
        .map((g) => g.option.label)
        .join('; ');
      hypotheses.push({
        id: 'limiter:technique_geometry',
        label: `Геометрия техники ${LIFT_RU[lift]}: проверь ${geo.length} парам. (${names}${geo.length > 3 ? '…' : ''})`,
        confidence: 'low',
        supporting: [`параметров геометрии для ${LIFT_RU[lift]}: ${geo.length}`],
        contradicting: [HONESTY_NOTE],
        causeRef: 'limiter:technique_geometry',
      });
    }
    hypotheses.splice(MAX_HYPOTHESES);

    // Коррекции: фаза/мёртвая точка → выбранные лимитеры → траектория.
    const corrSeeds: CorrectionSeed[] = [];
    if (phaseBacked && eff && stuck) {
      stuck.corrections.forEach((name, idx) => {
        const hit = matchOptionByName(name, analyzed);
        const exId = catalogIdForName(name, analyzed);
        corrSeeds.push({
          id: `corr:phase:${eff}:${idx + 1}`,
          title: name,
          goal: `Фаза срыва: ${phaseName}`,
          ...(hit ? { dose: protocolText(hit.option.protocol) } : {}),
          cue: stuck.loadCues,
          why: stuck.biomechanicalReason,
          sourceRef: 'lift-diagnostics.engine.ts',
          ...(exId ? { exerciseId: exId } : {}),
        });
      });
    }
    for (const sel of selectedLimiters) {
      const firstCandidate = sel.names[0] ?? sel.option.assistance[0] ?? '';
      const exId = firstCandidate ? catalogIdForName(firstCandidate, analyzed) : undefined;
      corrSeeds.push({
        id: `corr:limiter:${sel.option.id}`,
        title: sel.option.label,
        goal: `Лимитер · ${LIMITER_CATEGORY_MAP[sel.option.category]?.label ?? sel.option.category}`,
        dose: protocolText(sel.option.protocol),
        cue: sel.option.method,
        why: sel.option.rationale,
        sourceRef: 'limiter-calculator.engine.ts',
        ...(exId ? { exerciseId: exId } : {}),
      });
    }
    if (bp) {
      for (const d of bp.diagnoses) {
        const assistName = BAR_PATH_ISSUES[d.issue]?.assistanceByLift?.[lift]?.[0] ?? d.assistance?.[0] ?? '';
        const exId = assistName ? catalogIdForName(assistName, analyzed) : undefined;
        corrSeeds.push({
          id: `corr:barpath:${d.issue}`,
          title: `Коррекция траектории: ${ISSUE_RU[d.issue] ?? d.issue}`,
          goal: `Траектория штанги · ${LIFT_RU[lift]}`,
          cue: d.correction,
          why: d.cause,
          sourceRef: 'lift-diagnostics.engine.ts',
          ...(exId ? { exerciseId: exId } : {}),
        });
      }
    }
    const seenCorr = new Set<string>();
    for (const seed of corrSeeds) {
      if (corrections.length >= MAX_CORRECTIONS) break;
      const key = normName(seed.title);
      if (!key || seenCorr.has(key)) continue;
      seenCorr.add(key);
      const priority = (corrections.length + 1) as 1 | 2 | 3;
      corrections.push({
        id: seed.id,
        priority,
        title: seed.title,
        ...(seed.goal ? { goal: seed.goal } : {}),
        ...(seed.dose ? { dose: seed.dose } : {}),
        ...(seed.cue ? { cue: seed.cue } : {}),
        ...(seed.why ? { why: seed.why } : {}),
        ...(seed.sourceRef ? { sourceRef: seed.sourceRef } : {}),
        targetTab: 'workspace',
        ...(seed.exerciseId ? { exerciseId: seed.exerciseId } : {}),
      });
    }

    // Упражнения: 2–4 из фазы/выбранных лимитеров/траектории.
    const seenEx = new Set<string>();
    const pushResolvedExercise = (params: {
      name: string;
      target: string;
      option?: LimiterOption;
      cue?: string;
      sourceRef: string;
    }): void => {
      if (exercises.length >= MAX_EXERCISES) return;
      const nameKey = normName(params.name);
      if (!nameKey) return;
      const opt = params.option ?? matchOptionByName(params.name, analyzed)?.option;
      const optItems = opt ? (analyzed.find((a) => a.option.id === opt.id)?.items ?? []) : [];
      const item = optItems.find((it) => normName(it.exercise.name) === nameKey) ?? optItems[0];
      const resolved = item
        ? {
            id: item.exercise.id,
            exerciseName: item.exercise.name,
            equipment: item.exercise.equipment,
          }
        : resolveExerciseName(params.name);
      const title = resolved.exerciseName || params.name;
      const titleKey = normName(title);
      if (!titleKey || seenEx.has(titleKey)) return;
      seenEx.add(titleKey);
      const protocol = opt?.protocol;
      const cue = params.cue || item?.rationale || opt?.rationale;
      const exerciseId = catalogIdOf(resolved.id);
      exercises.push({
        id: `ex:${lift}:${slug(title)}`,
        title,
        target: params.target,
        ...(protocol ? { dosage: protocolText(protocol) } : {}),
        ...(cue ? { cue } : {}),
        ...(resolved.equipment ? { equipment: resolved.equipment } : {}),
        ...(exerciseId ? { exerciseId } : {}),
        sourceRef: opt ? 'limiter-calculator.engine.ts' : params.sourceRef,
      });
    };

    if (phaseBacked && eff) {
      const target = `Фаза ${phaseName} · ${LIFT_RU[lift]}`;
      for (const name of (movement?.weakPoint.assistance ?? []).slice(0, 2)) {
        pushResolvedExercise({
          name,
          target,
          cue: movement?.weakPoint.rationale,
          sourceRef: 'weakpoint-pl.ts',
        });
      }
    }
    for (const sel of selectedLimiters) {
      const catLabel = LIMITER_CATEGORY_MAP[sel.option.category]?.label ?? sel.option.category;
      const target = `Лимитер · ${catLabel} · ${LIFT_RU[lift]}`;
      for (const name of sel.names) {
        pushResolvedExercise({
          name,
          target,
          option: sel.option,
          sourceRef: 'limiter-calculator.engine.ts',
        });
      }
    }
    if (phaseBacked && eff) {
      const target = `Фаза ${phaseName} · ${LIFT_RU[lift]}`;
      for (const name of (stuck?.corrections ?? []).slice(0, 2)) {
        pushResolvedExercise({
          name,
          target,
          cue: stuck?.loadCues,
          sourceRef: 'lift-diagnostics.engine.ts',
        });
      }
    }
    if (bp) {
      for (const d of bp.diagnoses) {
        const names = BAR_PATH_ISSUES[d.issue]?.assistanceByLift?.[lift] ?? d.assistance ?? [];
        for (const name of names.slice(0, 2)) {
          pushResolvedExercise({
            name,
            target: `Траектория: ${ISSUE_RU[d.issue] ?? d.issue} · ${LIFT_RU[lift]}`,
            cue: d.correction,
            sourceRef: 'lift-diagnostics.engine.ts',
          });
        }
      }
    }
  }

  // ── 05 Техника: траектория → VBT → null ───────────────────────────────
  let technique: DiagTechniqueItem | null = null;
  const bpTech = barPathResult ?? diag?.barPath.analysis ?? null;
  if (hasDiagInput && bpTech && bpTech.diagnoses.length > 0) {
    const labels = bpTech.diagnoses.map((d) => ISSUE_RU[d.issue] ?? d.issue);
    const cues = bpTech.diagnoses.map((d) => d.correction).filter(Boolean);
    const first = bpTech.diagnoses[0];
    const related = first.relatedPhase ? safeDiagnoseLift(lift, first.relatedPhase) : null;
    const issueAssists = BAR_PATH_ISSUES[first.issue]?.assistanceByLift?.[lift] ?? first.assistance ?? [];
    const drill = related?.corrections[0] ?? issueAssists[0] ?? '';
    technique = {
      error: labels.join(' · '),
      cue: cues.join(' ') || related?.loadCues || 'Коррекция траектории по движку bar-path.',
      ...(drill ? { drill } : {}),
      recheck: 'Повторить разбор в «Движении» и сравнить VBT/траекторию',
      sourceRef: 'lift-diagnostics.engine.ts · bar-path',
    };
  } else if (hasDiagInput && vbtPairValid && vbtDiag && bestVal != null && lastVal != null) {
    const vl = velocityLoss([bestVal, lastVal], vbtThreshold);
    const parts: string[] = [vbtDiag.zone];
    if (vbtDiag.exceeded) {
      parts.push(`порог потери скорости ${vbtThreshold}% превышен — подход остановить`);
    } else if (vl && vl.remainingReps != null) {
      parts.push(`до порога ${vbtThreshold}% осталось ≈${vl.remainingReps} повт.`);
    }
    if (vbtDiag.suggestedPhase) {
      parts.push(`вероятная фаза срыва: ${PHASE_RU[vbtDiag.suggestedPhase] ?? vbtDiag.suggestedPhase}`);
    }
    const drillPhase = vbtDiag.suggestedPhase ?? (diag?.phases.effectivePhase || null);
    const drill = drillPhase ? (safeDiagnoseLift(lift, drillPhase)?.corrections[0] ?? '') : '';
    technique = {
      error: `Потеря скорости ${vbtDiag.lossPct}%`,
      cue: parts.join(' · '),
      ...(drill ? { drill } : {}),
      recheck: 'Повторить разбор в «Движении» и сравнить VBT/траекторию',
      sourceRef: 'vbt.engine.ts',
    };
  }

  const stateNote = !hasState
    ? 'Данных «Мастера движения» пока нет: открой «Движение», выбери лифт, отметь фазу/траекторию и введи VBT.'
    : !hasDiagInput
      ? 'Данных для разбора мало: отметь фазу срыва, отклонения траектории или пару VBT.'
      : undefined;

  return {
    direction: 'movement',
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
      retests,
      ...(dynamicsNote ? { note: dynamicsNote } : {}),
    },
    evidenceIds: [...DIAG_CORE_EVIDENCE_IDS],
    ...(stateNote ? { note: stateNote } : {}),
  };
}
