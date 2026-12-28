/**
 * diagnostic-studio-adapter-bb.ts — снимок этапов для «Бодибилдинг».
 *
 * Волна 2–3 студии: собирает факты, «Причину» (гипотезы движка слабых зон),
 * «Коррекцию» (топ-3 библиотеки/ранжира), «Упражнения», «Технику» и
 * «Динамику» из существующего состояния `he_bb_diagnostics_hub_v1` и
 * проверенных движков ББ. Формулы и пороги не копируются: вызовы идут в те же
 * движки, что и у хаба (`buildBBDiagnosticsReport`, `diagnoseWeakCausesBatch`,
 * `rankCorrectives`, `correctiveDose`, `diagnoseExercise`, …).
 *
 * Только чтение: localStorage не изменяется. Пустой/битый стор — валидный
 * снимок с честными пробелами и заметкой, а не выдуманные числа.
 */
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { localIsoDateOffset } from '../../../core/local-date';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import { aggregateBBVolume, normalizeBBMuscle } from '../../../engines/bb/bb-volume.engine';
import { analyzeBBBalance } from '../../../engines/bb/bb-balance.engine';
import { computePerMuscleACWR } from '../../../engines/bb/bb-progression-feedback.engine';
import { buildBBDiagnosticsReport } from '../../../engines/bb/bb-diagnostics-hub.engine';
import { auditPlanExercises } from '../../../engines/bb/bb-plan-exercise-audit.engine';
import { canonicalMuscle } from '../../../engines/bb/bb-specialization.engine';
import { granularZoneOf, isGranularZone } from '../../../engines/bb/bb-granular-zone.engine';
import {
  diagnoseWeakCausesBatch,
  type WeakCause,
  type WeakCauseResult,
} from '../../../engines/bb/bb-weak-cause.engine';
import { e1rmTrend28d, volumeHistory28d } from '../../../engines/bb/bb-weak-detection.engine';
import { rankCorrectionsForWeak, type RankCtx } from '../../../engines/bb/bb-correction-rank.engine';
import {
  correctiveById,
  correctiveDose,
  rankCorrectives,
  type BBCorrective,
  type BBCorrPhase,
  type BBScreenSignals,
} from '../../../engines/bb/bb-corrective.engine';
import { diagnoseExercise } from '../../../engines/bb/bb-exercise-diagnosis.engine';
import { prescribeCorrections } from '../../../engines/bb/bb-exercise-correction.engine';
import { getProfExecutionProfile } from '../../../engines/bb/bb-execution-prof.engine';
import { buildExerciseInstructions } from '../../../engines/bb/bb-exercise-instructions.engine';
import { HEAD_FUNCTIONS, weakHeadForZone } from '../../../engines/bb/bb-stimulus-target.engine';
import { assessBbRedFlags } from '../../../engines/bb/bb-red-flags.engine';
import { assessBbReadiness } from '../../../engines/bb/bb-readiness.engine';
import { assessOHS } from '../../../engines/strength-sport/strength-sport-ohs.engine';
import {
  movementDelta,
  resolveMovementDriver,
  singleLegVerdict,
  teenLoadedGate,
  type MovementSnapshot,
} from '../../../engines/bb/bb-movement-screen.engine';
import { benchScreenVerdict } from '../../../engines/bb/bb-bench-screen.engine';
import { adductorVerdict, nheVerdict } from '../../../engines/bb/bb-posterior-readiness.engine';
import { painMonitorLine, painMonitorVerdict } from '../../../engines/bb/bb-pain-monitor.engine';
import { hingeVerdict, loadedHingeVerdict } from '../../../engines/bb/bb-hinge-screen.engine';
import { ERIR_RATIO_MIN, erIrVerdict, shoulderWallVerdict } from '../../../engines/bb/bb-shoulder-screen.engine';
import { ybtLqVerdict } from '../../../engines/bb/bb-ybt-lq.engine';
import { diagHistoryTrend, readDiagHistory } from '../../../engines/bb/bb-diag-history.engine';
import { measureDeltas, type MeasureSnapshot } from '../../../engines/bb/bb-symmetry.engine';
import { summarizeLrDirection, type BbLrSnapshot } from '../../../engines/bb/bb-lr-history.engine';
import { loadBbLvpProfiles } from '../../../engines/bb/bb-lvp.engine';
import { bbNum } from './bb-hub-controls';
import {
  DEFAULT_STATE,
  STORAGE_KEY,
  circRu,
  ktwOf,
  loadBbHubState,
  readSavedBbPlan,
  weakRu,
  type BBState,
} from './bb-hub-state';
import { DIAG_CORE_EVIDENCE_IDS } from './diagnostic-studio-evidence';
import { emptySnapshot, numOf, readJsonArray, readJsonRecord, strOf } from './diagnostic-studio-stages';
import type { DiagConfidence } from './diagnostic-studio-case';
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
} from './diagnostic-studio-stages';

type Rec = Record<string, unknown>;

const SRC = STORAGE_KEY;

/** Ключи окружностей (без heightCm/weightKg — у них в DEFAULT_STATE есть подсказки-заглушки). */
const CIRC_KEYS = [
  'neck',
  'chest',
  'waist',
  'hips',
  'bicepL',
  'bicepR',
  'thighL',
  'thighR',
  'calfL',
  'calfR',
  'forearmL',
  'forearmR',
  'shoulderWidth',
] as const;

/** Ключи скрининга: сравнение с DEFAULT_STATE отделяет реальный ввод от дефолтов. */
const SCREEN_KEYS: ReadonlyArray<keyof BBState> = [
  'ohsHeelsFlat',
  'ohsKneeValgus',
  'ohsHipBelowParallel',
  'ohsTrunkUpright',
  'ohsArmsOverMidfoot',
  'ohsLumbarNeutral',
  'kneeToWallCm',
  'ankleDeg',
  'heelRetest',
  'shoulderFlexDeg',
  'ktwL',
  'ktwR',
  'handsOnHipsBetter',
  'splitL',
  'splitR',
  'rdlL',
  'rdlR',
  'fppaL',
  'fppaR',
  'shBackOnWall',
  'shHeadOnWall',
  'shBicepsAtEars',
  'shRibsDown',
  'shNoShrug',
  'rotL',
  'rotR',
  'hingeDowel',
  'sqBody',
  'sqBar',
  'sqWork',
  'ybtL',
  'ybtR',
  'shinCm',
  'painArc',
  'scapWinging',
  'videoTwoAngles',
  'ktwStraightL',
  'ktwStraightR',
  'hipFlexDeg',
  'ppTilt',
  'rdlLoaded',
  'floorLoaded',
  'erKg',
  'irKg',
  'benchGripCm',
  'benchTouch',
  'benchScapula',
  'benchAbduction',
  'benchElbowsBelow',
  'benchPain',
  'pmLoc',
  'pmDuring',
  'pmMorning',
  'pmRising',
  'pmNight',
  'pmSharp',
  'nheL',
  'nheR',
  'nheAngle',
  'addL',
  'addR',
  'cphLevel',
  'ybtPmL',
  'ybtPmR',
  'ybtPlL',
  'ybtPlR',
  'limbCm',
];

const WEAK_CAUSE_RU: Record<WeakCause, string> = {
  volume: 'объём',
  activation: 'активация',
  recovery: 'восстановление',
  technique: 'техника',
  genetics: 'генетика',
};

const PHASE_RU: Record<BBCorrPhase, string> = {
  technique: 'техника',
  strength: 'сила',
  stability: 'стабильность',
};

const ACTION_TYPE_RU: Record<string, string> = {
  substitute: 'замена',
  add: 'добавить',
  modifyPattern: 'паттерн',
  modifyExecution: 'техника',
  modifyTempo: 'темп',
  modifyROM: 'амплитуда',
  modifyLoad: 'нагрузка',
  mobilitySwap: 'замена по мобильности',
  unilateral: 'одностороннее',
};

/** OHS-коды снимка скрининга (для серии «OHS» в динамике). */
const OHS_FAIL_CODES = new Set(['heels', 'valgus', 'depth', 'trunk', 'arms', 'lumbar', 'ankle_asym', 'ppt']);

const nonNeg = (v: unknown): number | null => {
  const n = bbNum(v as string | number | null | undefined);
  return n != null && n >= 0 ? n : null;
};

const pos = (v: unknown): number | null => {
  const n = bbNum(v as string | number | null | undefined);
  return n != null && n > 0 ? n : null;
};

function safe<T>(fn: () => T, fallback: T): T {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

/** Уверенность движка (0..1) → три уровня кейса. Границы — контракт адаптера. */
function confidenceFromUnit(v: number): DiagConfidence {
  if (!Number.isFinite(v)) return 'low';
  return v >= 0.75 ? 'high' : v >= 0.55 ? 'medium' : 'low';
}

interface BbProfile {
  level: string;
  equipment?: string[];
  mobility: string[];
  sex: 'male' | 'female' | '';
  sleepHours: number | null;
  age: number | null;
}

function readProfile(st: BBState): BbProfile {
  const p = readJsonRecord('he_profile_v2') ?? {};
  const settings = (p.settings && typeof p.settings === 'object' ? p.settings : {}) as Rec;
  const personal = ((settings.personal as Rec | undefined) ?? (p.personal as Rec | undefined) ?? {}) as Rec;
  const training = ((settings.training as Rec | undefined) ?? (p.training as Rec | undefined) ?? {}) as Rec;
  const lifestyle = ((settings.lifestyle as Rec | undefined) ?? (p.lifestyle as Rec | undefined) ?? {}) as Rec;
  const level = strOf(training.level) || 'intermediate';
  const eqRaw = training.equipment;
  const equipment = Array.isArray(eqRaw) ? eqRaw.map((x) => String(x)).filter(Boolean) : [];
  const mobRaw = training.mobilityRestrictions ?? (p.health as Rec | undefined)?.mobilityRestrictions;
  const mobility = Array.isArray(mobRaw) ? mobRaw.map((x) => String(x)).filter(Boolean) : [];
  const sexRaw = personal.sex;
  const sex: BbProfile['sex'] =
    sexRaw === 'female' || sexRaw === 'male' ? sexRaw : st.sex === 'female' || st.sex === 'male' ? st.sex : '';
  const sleep = numOf(lifestyle.sleepHours);
  const age = numOf(personal.age);
  return {
    level,
    equipment: equipment.length ? equipment : undefined,
    mobility,
    sex,
    sleepHours: sleep != null && sleep > 0 ? sleep : null,
    age: age != null && age > 0 ? age : null,
  };
}

function measOf(st: BBState): Record<string, number> {
  const out: Record<string, number> = {};
  const circ = st.circ;
  if (!circ || typeof circ !== 'object') return out;
  for (const [k, v] of Object.entries(circ)) {
    const n = bbNum(v as string | number | null | undefined);
    if (n != null && n > 0) out[k] = n;
  }
  return out;
}

function hasRealScreenInputs(st: BBState): boolean {
  for (const k of SCREEN_KEYS) {
    if ((st[k] as unknown) !== (DEFAULT_STATE[k] as unknown)) return true;
  }
  return false;
}

function findCatalog(idOrName: string) {
  const low = String(idOrName || '').toLowerCase();
  if (!low) return null;
  return EXERCISE_CATALOG.find((c) => c.id.toLowerCase() === low || c.name.toLowerCase() === low) ?? null;
}

interface SelectedExercise {
  id: string;
  catalogId: string;
  name: string;
  muscle: string;
  sets?: number;
  rir?: number;
  tempo?: string;
  pauseSeconds?: number;
  stretchPhase?: boolean;
}

function resolveSelectedExercise(st: BBState, plan: Rec | null): SelectedExercise | null {
  const rawId = strOf(st.exerciseSelectedId);
  if (!rawId) return null;
  const low = rawId.toLowerCase();
  if (plan && Array.isArray(plan.weeks)) {
    for (const w of plan.weeks as unknown[]) {
      if (!w || typeof w !== 'object') continue;
      const sessions = Array.isArray((w as Rec).sessions) ? ((w as Rec).sessions as unknown[]) : [];
      for (const s of sessions) {
        if (!s || typeof s !== 'object') continue;
        const exList = Array.isArray((s as Rec).exercises) ? ((s as Rec).exercises as unknown[]) : [];
        for (const ex of exList) {
          if (!ex || typeof ex !== 'object') continue;
          const r = ex as Rec;
          const curId = String(r.exerciseName || r.id || r.name || '').toLowerCase();
          if (curId !== low) continue;
          const id = String(r.exerciseName || r.id || rawId);
          const name = String(r.name || r.exerciseName || rawId);
          const cat = findCatalog(id) ?? findCatalog(name);
          const workSets = Array.isArray(r.workSets) ? r.workSets.length : null;
          return {
            id,
            catalogId: cat?.id ?? id,
            name,
            muscle: String(r.muscle || ''),
            sets: numOf(r.sets) ?? workSets ?? 3,
            rir: numOf(r.rir) ?? 2,
            tempo: strOf(r.tempo) || undefined,
            pauseSeconds: numOf(r.pauseSeconds) ?? undefined,
            stretchPhase: typeof r.stretchPhase === 'boolean' ? r.stretchPhase : undefined,
          };
        }
      }
    }
  }
  const cat = EXERCISE_CATALOG.find((c) => c.id === rawId);
  if (cat) return { id: cat.id, catalogId: cat.id, name: cat.name, muscle: cat.group, sets: 3, rir: 2 };
  return null;
}

function weakHeadForMuscle(muscle: string, weakZones: string[]): string | null {
  try {
    const m = String(muscle || '').toLowerCase();
    const LEGS = new Set(['quads', 'hamstrings', 'glutes', 'calves', 'legs']);
    for (const z of weakZones) {
      const h = weakHeadForZone(z);
      if (!h) continue;
      const hm = HEAD_FUNCTIONS[h]?.muscle || '';
      if (hm === m || (LEGS.has(hm) && LEGS.has(m))) return h;
    }
  } catch {
    /* нет головки — не выдумываем */
  }
  return null;
}

function parseScreenHistory(): MovementSnapshot[] {
  const raw = readJsonArray('he_bb_screen_history');
  const out: MovementSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Rec;
    const date = strOf(r.date);
    if (!date || !Array.isArray(r.fails)) continue;
    const fails = (r.fails as unknown[]).filter((x): x is string => typeof x === 'string');
    const v = numOf(r.v);
    out.push(v != null ? { date, fails, v } : { date, fails });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function parseMeasureHistory(): MeasureSnapshot[] {
  const raw = readJsonArray('he_bb_measure_history');
  const out: MeasureSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Rec;
    const date = strOf(r.date);
    const measRaw = r.meas;
    if (!date || !measRaw || typeof measRaw !== 'object' || Array.isArray(measRaw)) continue;
    const meas: Record<string, number> = {};
    for (const [k, v] of Object.entries(measRaw as Rec)) {
      const n = numOf(v);
      if (n != null && n > 0) meas[k] = n;
    }
    if (Object.keys(meas).length) out.push({ date, meas });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function parseLrHistory(): BbLrSnapshot[] {
  const raw = readJsonArray('he_bb_lr_history');
  const out: BbLrSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Rec;
    const date = strOf(r.date);
    const group = strOf(r.group);
    if (!date || !group) continue;
    out.push({
      date,
      group,
      weakSide: r.weakSide === 'left' || r.weakSide === 'right' ? r.weakSide : null,
      asymPct: numOf(r.asymPct),
      verdict: strOf(r.verdict),
    });
  }
  return out;
}

type CorrectionPick =
  | { kind: 'lib'; zone: string; corr: BBCorrective; why: string[]; score: number }
  | { kind: 'cat'; zone: string; id: string; name: string; reason: string; score: number };

function buildDynamics(): {
  series: DiagDynamicsSeries[];
  deltas: DiagDynamicsDelta[];
  retests: DiagRetestItem[];
  note?: string;
} {
  const series: DiagDynamicsSeries[] = [];
  const deltas: DiagDynamicsDelta[] = [];

  // 1) История балла диагностики (append-only, дедуп по дню).
  const diagHistory = safe(() => readDiagHistory(), []);
  if (diagHistory.length) {
    series.push({
      id: 'score',
      label: 'Балл ББ-диагностики',
      unit: 'из 100',
      points: diagHistory.map((e) => ({ at: e.date, value: e.score })),
    });
    const trend = safe(() => diagHistoryTrend(diagHistory), null);
    if (trend && trend.delta != null) {
      deltas.push({
        id: 'score',
        label: 'Балл диагностики',
        text: trend.text,
        tone: trend.delta > 0 ? 'ok' : trend.delta < 0 ? 'warn' : 'muted',
      });
    }
  }

  // 2) Снимки скрининга: OHS-провалы + дельта между последними двумя снимками.
  const screenHistory = parseScreenHistory();
  if (screenHistory.length) {
    series.push({
      id: 'ohs',
      label: 'OHS-скрининг: провалов',
      unit: 'шт',
      points: screenHistory.map((s) => ({
        at: s.date,
        value: s.fails.filter((c) => OHS_FAIL_CODES.has(c)).length,
      })),
    });
    if (screenHistory.length >= 2) {
      const prev = screenHistory[screenHistory.length - 2];
      const last = screenHistory[screenHistory.length - 1];
      const d = safe(() => movementDelta(prev, last.fails), null);
      if (d) {
        deltas.push({
          id: 'screening',
          label: 'Скрининг',
          text: d.text,
          tone: d.regressed.length ? 'warn' : d.fixed.length ? 'ok' : 'muted',
        });
      }
    }
  }

  // 3) Снимки замеров: серии по метрикам + дельты старый→новый снимок.
  const measureHistory = parseMeasureHistory();
  if (measureHistory.length) {
    const keys = new Set<string>();
    for (const snap of measureHistory) for (const k of Object.keys(snap.meas)) keys.add(k);
    for (const k of keys) {
      const points = measureHistory
        .filter((s) => Number.isFinite(s.meas[k]) && s.meas[k] > 0)
        .map((s) => ({ at: s.date, value: s.meas[k] }));
      if (!points.length) continue;
      series.push({
        id: `measure:${k}`,
        label: circRu(k),
        unit: k === 'weightKg' ? 'кг' : 'см',
        points,
      });
    }
    if (measureHistory.length >= 2) {
      const prev = measureHistory[measureHistory.length - 2];
      const last = measureHistory[measureHistory.length - 1];
      const md = safe(
        () => measureDeltas(prev, last.meas),
        {} as Record<string, { from: number; to: number; deltaPct: number }>,
      );
      for (const [k, d] of Object.entries(md).slice(0, 4)) {
        const goodUp = k !== 'waist';
        const good = d.deltaPct === 0 ? null : d.deltaPct > 0 === goodUp;
        deltas.push({
          id: `measure:${k}`,
          label: `Замер: ${circRu(k)}`,
          text: `${circRu(k)} ${d.from}→${d.to}${k === 'weightKg' ? ' кг' : ' см'} (${d.deltaPct > 0 ? '+' : ''}${d.deltaPct}%)`,
          tone: good == null ? 'muted' : good ? 'ok' : 'warn',
        });
      }
    }
  }

  // 4) История направления перекоса L/R (если есть).
  const lrHistory = parseLrHistory();
  if (lrHistory.length) {
    const groups: string[] = [];
    for (const s of lrHistory) if (!groups.includes(s.group)) groups.push(s.group);
    for (const g of groups.slice(0, 2)) {
      const dir = safe(() => summarizeLrDirection(lrHistory, g), null);
      if (!dir) continue;
      deltas.push({
        id: `lr:${g}`,
        label: 'Перекос L/R',
        text: dir.text,
        tone: dir.persistent ? 'warn' : dir.flipped ? 'muted' : 'info',
      });
    }
  }

  const note =
    series.length || deltas.length
      ? undefined
      : 'Истории пока нет: сохрани снимок скрининга, замеров или зайди в диагностику — после повторного теста появится дельта.';

  const retests: DiagRetestItem[] = [
    { id: 'screening', label: 'Скрининг OHS + односторонние', tab: 'screening' },
    { id: 'measure', label: 'Замеры', tab: 'symmetry' },
    { id: 'diag', label: 'Повторный разбор', tab: 'weak' },
  ];

  return { series, deltas, retests, ...(note ? { note } : {}) };
}

export function buildBbSnapshot(now: Date = new Date()): DiagDirectionSnapshot {
  try {
    return buildSnapshot(now);
  } catch {
    return emptySnapshot('bb', now, 'Не удалось собрать снимок ББ-диагностики — данные не изменены.');
  }
}

function buildSnapshot(now: Date): DiagDirectionSnapshot {
  const st = loadBbHubState();
  const profile = readProfile(st);
  const plan = readSavedBbPlan() as Rec | null;
  const diarySessions = safe(() => loadHubDiarySessions(), []);
  const measNum = measOf(st);

  const circValues: string[] = [];
  for (const k of ['heightCm', 'weightKg', ...CIRC_KEYS]) {
    const v = measNum[k];
    if (v != null && v > 0) {
      // heightCm/weightKg в DEFAULT_STATE — подсказки-заглушки (175/80), не измерение.
      if (k === 'heightCm' || k === 'weightKg') {
        if (String(st.circ?.[k] ?? '') === String(DEFAULT_STATE.circ[k] ?? '')) continue;
      }
      circValues.push(`${circRu(k)} ${v}${k === 'weightKg' ? ' кг' : ' см'}`);
    }
  }
  const hasRealMeas = circValues.length > 0;
  const hasCircumf = ['chest', 'waist', 'bicepL', 'bicepR', 'thighL', 'thighR'].some((k) => (measNum[k] ?? 0) > 0);
  const screenTouched = !!st.screenTouched || hasRealScreenInputs(st);
  const weakManual = Array.isArray(st.weakManual) ? st.weakManual.map(String).filter(Boolean) : [];

  // ── Скрининг / вердикты ──────────────────────────────────────────────
  const ktw = ktwOf(st);
  const ankleDeg = bbNum(st.ankleDeg);
  const shoulderFlexDeg = bbNum(st.shoulderFlexDeg);
  const heelRetest = st.heelRetest === 'better' ? 'better' : st.heelRetest === 'same' ? 'same' : null;

  const ohs = screenTouched
    ? safe(
        () =>
          assessOHS({
            heelsFlat: st.ohsHeelsFlat,
            kneeValgus: st.ohsKneeValgus,
            hipBelowParallel: st.ohsHipBelowParallel,
            trunkUpright: st.ohsTrunkUpright,
            armsOverMidfoot: st.ohsArmsOverMidfoot,
            lumbarNeutral: st.ohsLumbarNeutral,
            kneeToWallCm: ktw.eff,
            ankleDorsiflexDeg: ankleDeg,
            shoulderFlexionDeg: shoulderFlexDeg,
            heelRaiseRetest: heelRetest === 'better' ? true : heelRetest === 'same' ? false : null,
          }),
        null,
      )
    : null;

  const moveDriver = safe(
    () =>
      resolveMovementDriver({
        heelsFlat: st.ohsHeelsFlat,
        kneeValgus: st.ohsKneeValgus,
        hipBelowParallel: st.ohsHipBelowParallel,
        trunkUpright: st.ohsTrunkUpright,
        armsOverMidfoot: st.ohsArmsOverMidfoot,
        lumbarNeutral: st.ohsLumbarNeutral,
        kneeToWallCm: ktw.eff,
        kneeToWallL: ktw.l,
        kneeToWallR: ktw.r,
        ankleDeg,
        heelRetest,
        handsOnHipsBetter: st.handsOnHipsBetter || null,
        ktwStraightL: bbNum(st.ktwStraightL),
        ktwStraightR: bbNum(st.ktwStraightR),
        hipFlexionDeg: bbNum(st.hipFlexDeg),
        ppTilt: st.ppTilt,
        tested: screenTouched,
      }),
    null,
  );

  const singleLeg = safe(
    () =>
      singleLegVerdict({
        splitSquatL: st.splitL || null,
        splitSquatR: st.splitR || null,
        rdlL: st.rdlL || null,
        rdlR: st.rdlR || null,
        fppaL: nonNeg(st.fppaL),
        fppaR: nonNeg(st.fppaR),
      }),
    null,
  );

  const painInput = {
    location: st.pmLoc || null,
    during010: nonNeg(st.pmDuring),
    nextMorning010: nonNeg(st.pmMorning),
    weeksRising: st.pmRising,
    nightPain: st.pmNight,
    sharp: st.pmSharp,
  };
  const painVerdict = safe(() => painMonitorVerdict(painInput), {
    tested: false,
    level: 'not_tested' as const,
    text: '',
    advice: '',
  });
  const painLine = safe(() => painMonitorLine(painInput), '');

  const teenGate = safe(() => teenLoadedGate(profile.age), { blocked: false, note: '' });
  const benchV = safe(
    () =>
      benchScreenVerdict({
        gripCm: pos(st.benchGripCm),
        biacromialCm: pos(st.circ.shoulderWidth),
        touchPoint: st.benchTouch || null,
        scapula: st.benchScapula || null,
        abductionDeg: pos(st.benchAbduction),
        elbowsBelowBench: st.benchElbowsBelow,
        pain: st.benchPain,
      }),
    null,
  );
  const nheV = safe(
    () =>
      nheVerdict({
        repsL: nonNeg(st.nheL),
        repsR: nonNeg(st.nheR),
        breakAngleL: nonNeg(st.nheAngle),
        breakAngleR: nonNeg(st.nheAngle),
      }),
    { tested: false, level: 'not_tested' as const, asymReps: null, weakSide: null, text: '', dose: null },
  );
  const adductorV = safe(
    () => adductorVerdict({ squeezeL: pos(st.addL), squeezeR: pos(st.addR), cphLevel: st.cphLevel || null }),
    { tested: false, asymPct: null, weakSide: null, level: 'not_tested' as const, text: '' },
  );
  const erIrV = teenGate.blocked ? null : safe(() => erIrVerdict({ erKg: pos(st.erKg), irKg: pos(st.irKg) }), null);
  const hingeV = safe(() => hingeVerdict(st.hingeDowel || null), {
    pass: true,
    locus: 'not_tested' as const,
    text: '',
  });
  const shoulderV = screenTouched
    ? safe(
        () =>
          shoulderWallVerdict({
            backOnWall: st.shBackOnWall,
            headOnWall: st.shHeadOnWall,
            bicepsAtEars: st.shBicepsAtEars,
            ribsDown: st.shRibsDown,
            noShrug: st.shNoShrug,
          }),
        null,
      )
    : null;
  const ybtV = safe(
    () =>
      ybtLqVerdict({
        antL: bbNum(st.ybtL),
        antR: bbNum(st.ybtR),
        shinCm: bbNum(st.shinCm),
        pmL: bbNum(st.ybtPmL),
        pmR: bbNum(st.ybtPmR),
        plL: bbNum(st.ybtPlL),
        plR: bbNum(st.ybtPlR),
        limbCm: bbNum(st.limbCm),
      }),
    { tested: false, asymCm: null, compositePct: null, compositeFull: false, warn: false, text: '' },
  );
  const loadedHingeV = teenGate.blocked
    ? null
    : safe(() => loadedHingeVerdict({ rdl: st.rdlLoaded || null, floor: st.floorLoaded || null }), null);

  // ── Дневник: окно 7 дней (как в use-bb-hub-live) ─────────────────────
  const factVolume = (() => {
    if (!diarySessions.length) return null;
    try {
      const from = localIsoDateOffset(-7);
      const recent = diarySessions.filter((s) => {
        const d = String(s.date || '').slice(0, 10);
        return !!d && d >= from;
      });
      if (!recent.length) return null;
      const exercises = recent.flatMap((s) =>
        (s.exercises || [])
          .map((ex) => ({
            name: String(ex.exerciseName || ex.name || ''),
            muscle: normalizeBBMuscle(String(ex.muscle || ex.muscleGroup || '')),
            sets: Array.isArray(ex.sets) ? ex.sets.length : Math.max(0, Number(ex.sets) || 0),
            rir: Number((ex as { rir?: unknown }).rir) || 2,
            role: 'accessory' as const,
          }))
          .filter((e) => !!e.muscle && e.sets > 0),
      );
      if (!exercises.length) return null;
      return aggregateBBVolume([{ exercises }]);
    } catch {
      return null;
    }
  })();
  const perMuscleAcwr = diarySessions.length
    ? safe(() => computePerMuscleACWR(diarySessions as never), {} as Record<string, { ratio: number; zone: string }>)
    : {};
  const balance = plan && Array.isArray(plan.weeks) ? safe(() => analyzeBBBalance(plan as never), null) : null;
  const planAudit = plan ? safe(() => auditPlanExercises(plan), null) : null;
  const lvpSaved = safe(() => Object.keys(loadBbLvpProfiles()).length, 0);

  // ── Отчёт хаба (те же входы, что в BBDiagnosticsHub) ─────────────────
  const report = buildBBDiagnosticsReport({
    level: profile.level,
    factVolume: factVolume as never,
    sessions: diarySessions as never,
    meas: measNum,
    heightCm: measNum.heightCm ?? null,
    plan: (plan ?? null) as never,
    balance: balance as never,
    perMuscleAcwr: perMuscleAcwr as never,
    mobilityFails: screenTouched && ohs ? ohs.failed : 0,
    vbtLossPct: null,
    hasDiary: diarySessions.length > 0,
    hasCircumf,
    hasVbt: lvpSaved > 0,
    manualWeak: weakManual,
  });

  const weakZones = report.weakZonesGranular.slice(0, 2);
  const asymVals = Object.entries(report.symmetry.ratios)
    .filter(([k]) => k.endsWith('_asym'))
    .map(([, v]) => Number(v))
    .filter((n) => Number.isFinite(n));
  const asymMax = asymVals.length ? Math.max(...asymVals) : null;

  const zoneBucket = (z: string) => {
    if (!planAudit) return null;
    try {
      if (isGranularZone(z)) return planAudit.byZone?.[z] ?? null;
      return planAudit.byMuscle?.[canonicalMuscle(z)] ?? planAudit.byMuscle?.[z] ?? null;
    } catch {
      return null;
    }
  };

  const hist28 = safe(() => volumeHistory28d(diarySessions as never), {} as Record<string, number[]>);
  const e1rmTrend = safe(() => e1rmTrend28d(diarySessions as never), {} as ReturnType<typeof e1rmTrend28d>);

  // ── 01 Факты и пробелы ───────────────────────────────────────────────
  const facts: DiagFactItem[] = [];
  const gaps: DiagGapItem[] = [];

  for (const c of report.weakCandidates.slice(0, 2)) {
    const zone = c.granular || c.muscle;
    const manual = c.source === 'manual';
    facts.push({
      id: `weak:${zone}`,
      kind: 'test',
      label: `Слабая зона: ${weakRu(zone)}`,
      value: manual ? 'отмечена в хабе' : c.deltaPct != null ? `${c.deltaPct}%` : c.reason,
      ...(c.deltaPct != null ? { numeric: c.deltaPct, unit: '%' } : {}),
      sourceRef: `${SRC} · bb-weak-detection.engine.ts`,
    });
  }
  if (!weakZones.length) {
    gaps.push({
      id: 'weak',
      label: 'Слабые зоны не выбраны — отметь 1–2 во вкладке «Слабые»',
      tab: 'weak',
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
    gaps.push({
      id: 'screening',
      label: 'Скрининг не пройден — OHS и односторонние тесты не отмечены',
      tab: 'screening',
    });
  }

  if (screenTouched && moveDriver?.tested && moveDriver.driver !== 'none') {
    facts.push({
      id: 'driver',
      kind: 'test',
      label: 'Драйвер ограничения движения',
      value: moveDriver.label,
      sourceRef: 'he_bb_diagnostics_hub_v1 · bb-movement-screen.engine.ts',
    });
  }

  if (screenTouched && singleLeg?.tested) {
    facts.push({
      id: 'single-leg',
      kind: 'test',
      label: 'Односторонний скрининг',
      value: singleLeg.text,
      sourceRef: 'he_bb_diagnostics_hub_v1 · bb-movement-screen.engine.ts',
    });
  }

  if (painVerdict.tested) {
    facts.push({
      id: 'pain-monitor',
      kind: 'test',
      label: 'Боль-мониторинг',
      value: painLine || painVerdict.text,
      sourceRef: 'he_bb_diagnostics_hub_v1 · bb-pain-monitor.engine.ts',
    });
  }

  if (hasRealMeas) {
    const shown = circValues.slice(0, 8).join(' · ') + (circValues.length > 8 ? ` … (+${circValues.length - 8})` : '');
    facts.push({
      id: 'measure',
      kind: 'measure',
      label: `Замеры (${circValues.length})`,
      value: shown,
      sourceRef: SRC,
    });
    if (report.symmetry.tested) {
      facts.push({
        id: 'symmetry',
        kind: 'measure',
        label: 'Симметрия и пропорции',
        value: `${report.symmetry.score}/100 · ${report.symmetry.issues[0] ?? 'замечаний нет'}`,
        numeric: report.symmetry.score,
        unit: 'из 100',
        sourceRef: 'bb-symmetry.engine.ts',
      });
    }
  } else {
    gaps.push({
      id: 'measure',
      label: 'Нет замеров обхватов — внеси в «Пропорциях»',
      tab: 'symmetry',
    });
  }

  if (plan) {
    const planWeeks = Array.isArray(plan.weeks) ? (plan.weeks as unknown[]).length : 0;
    if (planWeeks > 0) {
      facts.push({
        id: 'plan-weeks',
        kind: 'diary',
        label: 'Недель в плане ББ',
        value: `${planWeeks}`,
        numeric: planWeeks,
        unit: 'недель',
        sourceRef: 'he_bb_plan_saved · bb-plan-exercise-audit.engine.ts',
      });
    }
  } else {
    gaps.push({
      id: 'plan',
      label: 'План ББ не найден — причина по объёму и углам будет неполной',
    });
  }

  if (diarySessions.length) {
    facts.push({
      id: 'diary',
      kind: 'diary',
      label: 'Записей в дневнике тренировок',
      value: `${diarySessions.length}`,
      numeric: diarySessions.length,
      unit: 'сессий',
      sourceRef: 'hub-diary.engine.ts',
    });
  } else {
    gaps.push({
      id: 'diary',
      label: 'Дневник пуст — объём и e1RM-тренд недоступны',
      tab: 'volume',
    });
  }

  const noDataAtAll =
    !screenTouched &&
    diarySessions.length === 0 &&
    !hasRealMeas &&
    !strOf(st.exerciseSelectedId) &&
    weakManual.length === 0 &&
    !st.poseResults?.front &&
    !st.poseResults?.side &&
    !plan;

  if (!noDataAtAll) {
    facts.push({
      id: 'score',
      kind: 'test',
      label: 'RSS-балл ББ-диагностики',
      value: `${report.score.score}/100 · проверка ${Math.round(report.score.verification * 100)}%`,
      numeric: report.score.score,
      unit: 'из 100',
      sourceRef: 'bb-diagnostics-hub.engine.ts · bb-scoring.engine.ts',
    });
  }

  // ── 02 Причина: гипотезы по слабым зонам (движок причин) ─────────────
  const hypotheses: DiagHypothesisItem[] = [];
  const weakCauses: Record<string, WeakCauseResult> = weakZones.length
    ? safe(
        () =>
          diagnoseWeakCausesBatch(weakZones, {
            level: profile.level,
            factVolume: factVolume as never,
            perMuscleAcwr: perMuscleAcwr as never,
            sleepHours: profile.sleepHours,
            vbtLossPct: null,
            hist28,
            e1rmTrend,
            meas: measNum,
            heightCm: measNum.heightCm ?? bbNum(st.circ.heightCm),
            wristCm: bbNum(st.wristCm),
            canonicalOf: canonicalMuscle,
            auditFor: (z) => {
              const aud = zoneBucket(z);
              if (!aud) return null;
              return {
                lengthened: aud.lengthened > 0,
                singleAngle: aud.angleCoverage.total > 1 && aud.angleCoverage.covered === 1 && aud.totalSets >= 6,
                missingStrict: aud.strictCoverage.missing.length > 0,
                avgSfr: aud.avgSfr ?? null,
                tempoMissing: aud.totalSets >= 6 && (aud.tempoSets ?? 0) === 0,
              };
            },
          }),
        {},
      )
    : {};

  for (const zone of weakZones) {
    const res = weakCauses[zone];
    if (!res) continue;
    hypotheses.push({
      id: `cause:${zone}`,
      label: `${weakRu(zone)}: ${WEAK_CAUSE_RU[res.cause] ?? res.cause} (${Math.round(res.confidence * 100)}%)`,
      confidence: confidenceFromUnit(res.confidence),
      supporting: res.evidence,
      contradicting: res.noData ? ['данных мало (noData)'] : [],
      causeRef: res.cause,
    });
  }

  // ── 03 Коррекция: библиотека/ранжир + доза движка ────────────────────
  const inPlanIds: string[] = [];
  if (plan && Array.isArray(plan.weeks)) {
    for (const w of plan.weeks as unknown[]) {
      if (!w || typeof w !== 'object') continue;
      const sessions = Array.isArray((w as Rec).sessions) ? ((w as Rec).sessions as unknown[]) : [];
      for (const s of sessions) {
        if (!s || typeof s !== 'object') continue;
        const exList = Array.isArray((s as Rec).exercises) ? ((s as Rec).exercises as unknown[]) : [];
        for (const ex of exList) {
          if (!ex || typeof ex !== 'object') continue;
          const r = ex as Rec;
          const id = String(r.exerciseName || r.id || r.name || '').trim();
          if (id) inPlanIds.push(id);
        }
      }
    }
  }

  const painWorst = (() => {
    const p1 = nonNeg(st.pmDuring);
    const p2 = nonNeg(st.pmMorning);
    return p1 != null || p2 != null ? Math.max(p1 ?? 0, p2 ?? 0) : null;
  })();
  const hasAcwr = Object.keys(perMuscleAcwr).length > 0;
  const acwrDanger = Object.values(perMuscleAcwr).filter((v) => v?.zone === 'dangerous').length;
  const readiness = safe(
    () =>
      assessBbReadiness({
        sleepHours: profile.sleepHours,
        pain010: painWorst,
        vbtLossPct: null,
        dangerMuscles: hasAcwr ? acwrDanger : null,
      }),
    { level: 'yellow' as const, reasons: [], advice: '', tested: false, noData: true },
  );
  const doseFlags = {
    readinessRed: readiness.level === 'red',
    painYellow: painVerdict.level === 'yellow',
    painRed: painVerdict.level === 'red',
  };
  const painLevel: 'green' | 'yellow' | 'red' =
    painVerdict.level === 'red' || painVerdict.level === 'yellow' ? painVerdict.level : 'green';

  const signalsFor = (zone: string, cause: WeakCause | null): BBScreenSignals => ({
    zones: [zone],
    driver: moveDriver?.tested && moveDriver.driver !== 'none' ? moveDriver.driver : null,
    benchLevel: benchV?.level ?? null,
    nheWeak: nheV.level === 'weak' || nheV.level === 'very_weak',
    addWeak: adductorV.level === 'weak',
    erirLow: !!(erIrV && erIrV.ratio != null && erIrV.ratio < ERIR_RATIO_MIN),
    painLevel,
    hingeFail: hingeV.pass === false,
    shoulderFail: !!(shoulderV && shoulderV.tested && shoulderV.pass === false),
    ybtAsym: !!(ybtV.tested && ybtV.warn),
    asym: report.symmetry.issues.some((x) => x.toLowerCase().includes('асимметрия')),
    teenBlocked: teenGate.blocked,
    shoulderPain: st.pmLoc === 'shoulder' && (painLevel === 'yellow' || painLevel === 'red'),
    loadedFail: !!(loadedHingeV && !teenGate.blocked && loadedHingeV.degraded),
    cause,
    level: profile.level,
    equipment: profile.equipment,
    inPlanIds,
  });

  const libPicks: Array<Extract<CorrectionPick, { kind: 'lib' }>> = [];
  const catPicks: Array<Extract<CorrectionPick, { kind: 'cat' }>> = [];
  for (const zone of weakZones) {
    const cause = weakCauses[zone]?.cause ?? null;
    let ranked: Array<{ corr: BBCorrective; score: number; why: string[] }> = [];
    try {
      ranked = rankCorrectives(signalsFor(zone, cause));
    } catch {
      ranked = [];
    }
    const prefId = String((st.prefCorr || {})[zone] || '').trim();
    if (prefId) {
      const pi = ranked.findIndex((r) => r.corr.id === prefId);
      if (pi > 0) ranked = [ranked[pi], ...ranked.filter((_, i) => i !== pi)];
    }
    if (ranked.length) {
      for (const r of ranked.slice(0, 3)) {
        libPicks.push({ kind: 'lib', zone, corr: r.corr, why: r.why, score: r.score });
      }
      continue;
    }
    // Запасной путь — каталожный ранжир (тот же движок, что у хаба).
    try {
      const aud = zoneBucket(zone);
      const ctx: RankCtx = {
        cause: cause ?? undefined,
        weakHead: weakHeadForZone(zone),
        asymPct: asymMax,
        level: profile.level,
        equipment: profile.equipment,
        mobilityRestrictions: profile.mobility,
        missingAngles: aud?.angleCoverage.missing ?? [],
        missingStrict: aud?.strictCoverage.missing ?? [],
        missingShort: (aud?.totalSets ?? 0) >= 6 && (aud?.shortened ?? 0) === 0,
        inPlanIds,
        sex: profile.sex || undefined,
      };
      for (const r of rankCorrectionsForWeak(zone, plan, ctx).slice(0, 3)) {
        catPicks.push({ kind: 'cat', zone, id: r.id, name: r.name, reason: r.reason, score: r.score });
      }
    } catch {
      /* пул недоступен — коррекции не выдумываем */
    }
  }
  libPicks.sort((a, b) => b.score - a.score);
  const topPicks: CorrectionPick[] = [...libPicks, ...catPicks].slice(0, 3);

  const corrections: DiagCorrectionItem[] = [];
  topPicks.forEach((pick, idx) => {
    const cause = weakCauses[pick.zone]?.cause ?? null;
    const goal = weakCauses[pick.zone]?.fix || `Закрыть слабую зону: ${weakRu(pick.zone)}`;
    const priority = (idx + 1) as 1 | 2 | 3;
    if (pick.kind === 'lib') {
      const dose = safe(() => correctiveDose(pick.corr, cause, doseFlags), null);
      corrections.push({
        id: `corr:${pick.zone}:${pick.corr.id}`,
        priority,
        title: `${weakRu(pick.zone)} · ${pick.corr.title}`,
        goal,
        dose: dose
          ? `${dose.sets}×${dose.repsMin}–${dose.repsMax} RIR${dose.rir} ${dose.tempo} · отдых ${pick.corr.protocol.restSec} с${dose.note ? ` · ${dose.note}` : ''}`
          : undefined,
        cue: pick.corr.cues.join(' · '),
        regression: pick.corr.regression || undefined,
        progression: pick.corr.progression || undefined,
        why: pick.why.join(' + ') || undefined,
        sourceRef: `bb-corrective.engine.ts · ${pick.corr.source}`,
        targetTab: 'weak',
        exerciseId: pick.corr.exerciseId,
      });
    } else {
      corrections.push({
        id: `corr:${pick.zone}:${pick.id}`,
        priority,
        title: `${weakRu(pick.zone)} · ${pick.name}`,
        goal,
        cue: pick.reason,
        why: pick.reason,
        sourceRef: 'bb-correction-rank.engine.ts',
        targetTab: 'weak',
        exerciseId: pick.id,
      });
    }
  });

  // ── 04–05 Упражнения и техника ───────────────────────────────────────
  const exercises: DiagExerciseItem[] = [];
  let technique: DiagTechniqueItem | null = null;
  const selected = resolveSelectedExercise(st, plan);
  const selectedRawId = strOf(st.exerciseSelectedId);

  if (selected) {
    const cat = EXERCISE_CATALOG.find((c) => c.id === selected.catalogId) ?? null;
    const selectedZone = cat
      ? safe(
          () =>
            granularZoneOf(
              {
                id: cat.id,
                name: cat.name,
                targetMuscle: (cat as { targetMuscle?: string }).targetMuscle,
                substitutionGroup: (cat as { substitutionGroup?: string }).substitutionGroup,
                muscle: cat.group,
              },
              cat.group,
            ),
          null,
        )
      : null;
    const selAud = (selectedZone && zoneBucket(selectedZone)) || zoneBucket(selected.muscle);
    const singleAngleMuscle = planAudit
      ? (Object.entries(planAudit.byMuscle).find(
          ([, bm]) => bm.angleCoverage.total > 1 && bm.angleCoverage.covered === 1 && bm.totalSets >= 6,
        )?.[0] ?? null)
      : null;
    const weakHead = weakHeadForMuscle(selected.muscle, weakZones);

    const diagnosis = selected.muscle
      ? safe(
          () =>
            diagnoseExercise(
              {
                id: selected.catalogId,
                name: selected.name,
                muscle: selected.muscle,
                sets: selected.sets,
                rir: selected.rir,
                tempo: selected.tempo,
                pauseSeconds: selected.pauseSeconds,
                stretchPhase: selected.stretchPhase,
              },
              {
                goal: 'hypertrophy',
                level: profile.level,
                weakZones,
                weakMusclesCanonical: report.weakMusclesCanonical,
                muscle: selected.muscle,
                mobilityFails: ohs?.failed ?? 0,
                asymPct: asymMax,
                planTempo: selected.tempo || null,
                planPauseSeconds: selected.pauseSeconds ?? null,
                planReps: 10,
                singleAngleMuscle,
                uncoveredSubregions: selAud?.regionalCoverage.missing || [],
                strictMissing: selAud?.strictCoverage.missing || [],
                weakHead,
                cheating: st.stimCheating || null,
                rangeFull: st.stimShortRom ? false : null,
                setupIssues: st.stimSetupNote.trim() ? [st.stimSetupNote.trim()] : undefined,
              },
            ),
          null,
        )
      : null;

    const actions = diagnosis
      ? safe(
          () =>
            prescribeCorrections(
              diagnosis,
              {
                id: selected.catalogId,
                name: selected.name,
                muscle: selected.muscle,
                tempo: selected.tempo,
                pauseSeconds: selected.pauseSeconds,
              },
              {
                goal: 'hypertrophy',
                level: profile.level,
                muscle: selected.muscle,
                weakHead,
                asymPct: asymMax,
                equipment: profile.equipment,
                mobilityRestrictions: profile.mobility,
                missingAngles: selAud?.angleCoverage.missing || [],
                missingStrict: selAud?.strictCoverage.missing || [],
                sex: profile.sex || undefined,
              },
            ),
          [],
        )
      : [];

    const prof = safe(() => getProfExecutionProfile(selected.muscle || ''), null);
    const instr = safe(
      () =>
        buildExerciseInstructions({
          exerciseId: selected.catalogId || undefined,
          exerciseName: selected.name,
          muscle: selected.muscle || undefined,
        }),
      null,
    );

    // Техника: только из выдачи движков (диагноз/ошибки PROF/инструкции).
    const issue =
      diagnosis?.issues?.[0] ||
      (diagnosis?.flags?.[0] ? flagRuSafe(diagnosis.flags[0]) : '') ||
      diagnosis?.profGaps?.[0]?.issue ||
      instr?.mistakes?.[0] ||
      prof?.errors?.[0] ||
      '';
    const cue = prof?.cues?.[0] || instr?.cues?.[0] || actions[0]?.execCues?.[0] || '';
    if (issue && cue) {
      const firstAction = actions[0];
      const drill = firstAction
        ? firstAction.targetName
          ? `${firstAction.targetName} — ${firstAction.reason}`
          : firstAction.reason
        : undefined;
      // В PROF-профиле поля retest нет — берём ре-тест из библиотеки коррекций
      // (движковый corrective.retest), иначе честно не заполняем.
      const retest =
        actions.map((a) => (a.targetId ? correctiveById(a.targetId)?.retest : null)).find((x): x is string => !!x) ||
        correctiveById(selected.catalogId || selected.id)?.retest ||
        undefined;
      technique = {
        error: issue,
        cue,
        ...(drill ? { drill } : {}),
        ...(retest ? { recheck: retest } : {}),
        sourceRef: 'bb-exercise-diagnosis.engine.ts · bb-execution-prof.engine.ts',
      };
    }

    const rawEq: unknown = (cat as { equipment?: unknown } | null)?.equipment;
    const equipment = Array.isArray(rawEq)
      ? rawEq.map(String).filter(Boolean).join(', ') || undefined
      : rawEq
        ? String(rawEq)
        : undefined;
    exercises.push({
      id: `ex:selected:${selected.id}`,
      title: selected.name,
      target: selected.muscle ? weakRu(selected.muscle) : undefined,
      dosage: instr?.tempo ? `темп ${instr.tempo}` : prof?.tempo ? `темп ${prof.tempo}` : undefined,
      cue: prof?.cues?.[0] ?? instr?.cues?.[0],
      progression: instr?.progression || undefined,
      equipment,
      exerciseId: selected.catalogId || selected.id,
      sourceRef: `bb-exercise-instructions.engine.ts · ${instr?.source ?? 'prof'}`,
    });
    for (const a of actions.slice(0, 3)) {
      exercises.push({
        id: `ex:action:${a.type}:${a.targetId || selected.id}`,
        title: a.targetName || `${selected.name} · ${ACTION_TYPE_RU[a.type] || 'коррекция'}`,
        target: selected.muscle ? weakRu(selected.muscle) : undefined,
        dosage: a.type === 'modifyTempo' && a.tempo ? `темп ${a.tempo}` : a.rom,
        cue: a.execCues?.[0] || a.reason,
        exerciseId: a.targetId || selected.catalogId || selected.id,
        sourceRef: 'bb-exercise-correction.engine.ts',
      });
    }
  } else {
    // Нет выбранного упражнения — показываем коррекционные концепции по слабым зонам.
    for (const pick of topPicks) {
      if (pick.kind === 'lib') {
        const dose = safe(() => correctiveDose(pick.corr, weakCauses[pick.zone]?.cause ?? null, doseFlags), null);
        exercises.push({
          id: `ex:corr:${pick.zone}:${pick.corr.id}`,
          title: pick.corr.title,
          target: `${weakRu(pick.zone)} · ${PHASE_RU[pick.corr.phase]}`,
          dosage: dose ? `${dose.sets}×${dose.repsMin}–${dose.repsMax} RIR${dose.rir} ${dose.tempo}` : undefined,
          cue: pick.corr.cues[0],
          regression: pick.corr.regression || undefined,
          progression: pick.corr.progression || undefined,
          exerciseId: pick.corr.exerciseId,
          sourceRef: `bb-corrective.engine.ts · ${pick.corr.source}`,
        });
      } else {
        exercises.push({
          id: `ex:cat:${pick.zone}:${pick.id}`,
          title: pick.name,
          target: weakRu(pick.zone),
          cue: pick.reason,
          exerciseId: pick.id,
          sourceRef: 'bb-correction-rank.engine.ts',
        });
      }
    }
    gaps.push({
      id: 'exercise',
      label: selectedRawId
        ? 'Упражнение не найдено в плане или каталоге — выбери упражнение в «Разборе»'
        : 'Выбери упражнение в «Разборе» — техника и персональный разбор недоступны',
      tab: 'exercise',
    });
  }

  // ── Красные флаги (скрининг, не диагноз) ─────────────────────────────
  const redFlagResult = safe(
    () =>
      assessBbRedFlags({
        acutePain: !!st.acutePain,
        swelling: !!st.swelling,
        numbness: !!st.numbness,
        jointClickPain: !!st.jointClickPain,
      }),
    null,
  );
  const redFlags = redFlagResult?.active
    ? redFlagResult.items.map((item) => `красный флаг: ${item} — остановиться и к врачу`)
    : [];

  // ── 06 Динамика ──────────────────────────────────────────────────────
  const dynamics = buildDynamics();

  const evidenceIds = Array.from(new Set<string>([...DIAG_CORE_EVIDENCE_IDS, 'fms-scoring']));

  return {
    direction: 'bb',
    builtAt: now.toISOString(),
    facts,
    gaps,
    redFlags,
    hypotheses,
    corrections,
    exercises,
    technique,
    dynamics,
    evidenceIds,
    ...(noDataAtAll
      ? { note: 'Данных пока мало: пройди скрининг, отметь слабые зоны, внеси замеры или заполни дневник.' }
      : {}),
  };
}

/** Русская подпись флага диагноза (как в хабе); движковый id не показываем. */
function flagRuSafe(flag: string): string {
  const map: Record<string, string> = {
    lowSFRHighFatigue: 'низкий SFR при высокой усталости',
    wrongProfileForGoal: 'профиль не под гипертрофию',
    jointRisk: 'риск сустава',
    uncoveredSubregion: 'не закрыт подрегион',
    missingStrict: 'нет строгой группы',
    singleAngle: 'один угол',
    unilateralGap: 'нужна односторонняя работа',
    patternMismatch: 'несовпадение паттерна',
    tempoMismatch: 'темп не тот',
    romGap: 'неполная амплитуда',
    executionGap: 'техника выполнения',
    mindMuscleGap: 'связь с мышцей',
    tutGap: 'время под нагрузкой',
    profGap: 'разрыв PROF-техники',
    wrongHead: 'бьёт мимо слабой головки',
    setupRisk: 'риск сетапа',
    resistanceLineGap: 'линия сопротивления мимо',
    romShort: 'амплитуда укорочена',
    stabilityGap: 'не хватает стабильности',
    rirMismatch: 'RIR не тот',
    synergistTakeover: 'нагрузку забирают соседи',
  };
  return map[flag] || 'замечание движка';
}
