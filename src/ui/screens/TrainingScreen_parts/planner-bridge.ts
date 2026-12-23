/** planner-bridge.ts — канал «калькулятор → планировщик»: калькуляторы пишут
 * корректировку/рекомендацию, планировщик (ПЛ/ББ/ручной) читает и применяет.
 * localStorage + CustomEvent, без дублей состояния.
 *
 * Поддерживаемые kind:
 *  - split     : { cycle: string[][], name }                       — структура дней (группы мышц)
 *  - pm        : { squat?, bench?, dead?, lift?, value? }          — предельные максимумы (все или один)
 *  - weakpoints: { groups: string[], lift?, plWeakPoints?, diagnosticExerciseMap?, diagnosticDayMap?, weakGroupExerciseMap?, weakGroupDayMap? } — слабые группы + диагностика движения (карточка «Слабые мышцы → Слабые точки → Мёртвые точки → Движение штанги»)
 *  - pri       : { volumeMult, rirShift, volumeSets? }             — готовность → объём/RIR;
 *                volumeSets — абсолютная цель «сет/мышцу/нед» (MRV/мезо-карточки, работает и на ПЛ)
 *  - tempo     : { eccentric, bottomPause, concentric, topPause, label, mode? } — темп повторений
 *  - tempo_rollback: {} — откат последнего применения темпа (снимок he_tempo_prev_v1)
 *  - rir       : { rirShift, label }                               — корректировка RIR
 *  - deload    : { volumeMult, rirShift, weeks: number[], label }  — делод-недели
 *  - volume    : { sets: Record<string, number>, label }           — целевой объём по группам
 *  - peak      : { volumeMult, rirTarget, label }                   — пиковая неделя (объём ↓, RIR→target)
 *  - methodology: { methodName, category }                          — набор методик (из библиотеки)
 *  - program   : { cycleId }                                       — программа/цикл целиком (заменяет)
 *  - design    : { design: MacrocycleDesign, fillExercises?, daysPerWeek?, level?, goal? } — применить дизайн периодизации к новой/текущей программе
 *  - macrocycle: { macro: Macrocycle, level?, goal?, daysPerWeek? } — применить макроцикл ПЛ-авто как ББ-программу
 *  - cardio    : { cycleId?, cycle? } — подключить CardioCycle к силовому плану (ссылка, не копия)
 *  - annual_block: { blockKey, program? } — блок годового плана: загрузить в редактор;
 *                  при сохранении программы изменения возвращаются в блок (he_annual_block_pending)
 *  - arm_cycle: { cycleId } — именной цикл арм-библиотеки → ArmAutoConstructor (ставит cycId)
 *  - ss_cycle  : { cycleId } — интернет-цикл ТА/стронга → StrengthSportConstructor (ставит cycleId+режим)
 *  - combat_cycle: { cycleId } — именной цикл единоборств → CombatConstructor (ставит discipline/goal/level/weeks/days/patternId)
 *  - combat_plan : { planId } — «← В план» после сессии единоборств → CombatConstructor (загрузка плана/варианта по id)
 */
const KEY = 'he_planner_apply';
type Listener = (payload: PlannerApply | null) => void;

export type PlannerApplyKind =
  | 'split'
  | 'pri'
  | 'weakpoints'
  | 'pm'
  | 'tempo'
  | 'tempo_rollback'
  | 'rir'
  | 'deload'
  | 'volume'
  | 'peak'
  | 'methodology'
  | 'program'
  | 'design'
  | 'macrocycle'
  | 'cardio'
  | 'annual_block'
  | 'limiter'
  | 'bb_nutrition'
  | 'arm_cycle'
  | 'ss_cycle'
  | 'combat_cycle'
  | 'combat_plan'
  | 'cycle';

export interface SplitPayload {
  cycle: string[][];
  name?: string;
}
export interface PmPayload {
  squat?: number;
  bench?: number;
  dead?: number;
  lift?: string;
  value?: number;
}
/**
 * Неделя спец-блока армлифтинга в мосте (зеркало `ArmliftSpecWeek`).
 * Аудит 2026-10 было→стало: тип объявлял только `{week,focus,target,volume}`,
 * а хаб отправляет ещё `targetSets`/`dayMap`/`detail` — получатель терял их молча.
 */
export interface ArmliftSpecWeekPayload {
  week: number;
  focus: string;
  target: string;
  volume: string;
  targetSets?: Record<string, number>;
  dayMap?: Record<string, string>;
  detail?: string;
}
export interface WeakpointsPayload {
  groups?: string[];
  lift?: string;
  orthopedic?: unknown;
  currentPain?: string[];
  diagnosticExerciseMap?: Record<string, string[]>;
  diagnosticDayMap?: Record<string, number[]>;
  plWeakPoints?: { lift: string; weakPoint: string; days?: number[] }[];
  weakGroupExerciseMap?: Record<string, string[]>;
  weakGroupDayMap?: Record<string, number[]>;
  /** Movement PRO P2/P4/P5 (LiftMasterCard/PlDeadpoints → ПЛ/ручной): всё опционально, приёмник валидирует. */
  diagnosticWeakSide?: 'left' | 'right' | null;
  diagnosticProtocolMap?: Record<string, { pct?: number; reps?: number; sets?: number; rir?: number }>;
  redBlocked?: boolean;
  /** ББ-диагностика (BBDiagnosticsHub → BbAutoConstructor, kind 'weakpoints', source 'intellectual').
   *  Все поля опциональны — ПЛ/ручной путь их игнорирует. Раньше ехали через `as any` с обеих сторон. */
  weakPoints?: string[];
  weakZonesGranular?: string[];
  weakMusclesCanonical?: string[];
  preferredExerciseIds?: string[];
  exerciseSwap?: { oldId: string; newId: string };
  labDiagnosis?: unknown;
  labCorrection?: { type: string; targetId?: string | null; targetName?: string } & Record<string, unknown>;
  labDelta?: unknown;
  bbDiagScore?: number;
  bbDiagLevel?: string;
  verification?: unknown;
  /** Э0.6: каналы, реально заполненные в хабе (video/vbt/mobility/grip) — чтобы
   *  в плане называть, чего именно не хватает, а не выводить «35%» из воздуха. */
  verificationChannels?: string[];
  symmetry?: unknown;
  stimulus?: unknown;
  perMuscleAcwr?: Record<string, { ratio: number; zone: string }>;
  ohs?: { totalScore: number; failed: number };
  vbt?: { lossPct: number; zone: string } | null;
  /** Движения ББ v2 (BBDiagnosticsHub → BbAutoConstructor): драйвер скрининга + односторонний + VBT-флаг (всё опционально). */
  movementDriver?: { driver: string; label: string; fix: string; confidence: number } | null;
  singleLeg?: { weakSide: 'left' | 'right' | null; text: string } | null;
  /** D1–D5 (BBDiagnosticsHub → BbAutoConstructor): плечо/шарнир/YBT/лопатка/видео/замены — всё опционально. */
  shoulder?: { pass: boolean; locus: string; text: string } | null;
  hinge?: { pass?: boolean; locus?: string; text: string; loaded?: string } | null;
  ybt?: { tested: boolean; asymCm: number | null; compositePct: number | null; text: string } | null;
  scapPain?: { painArc: boolean; winging: boolean; text: string | null } | null;
  videoStandard?: string | null;
  driverSubs?: { prefer: string[]; avoid: string[]; note: string } | null;
  asymPriority?: string | null;
  /** R1–R8 PRO-2 (BBDiagnosticsHub → BbAutoConstructor): жим/боль-мониторинг/задняя цепь/
   *  шарнир под весом/ER:IR/скрининг-приоритет — всё опционально, приёмник только сохраняет/показывает. */
  bench?: { level: string; text: string } | null;
  painMon?: string | null;
  /** G5: структурированный вердикт монитора боли (хаб) — уровень + локация + крепатура.
   *  Без него `applyRecoveryRelief` в движке не срабатывал (только текстовая строка). */
  painLevel?: 'green' | 'yellow' | 'red' | null;
  painLocation?: string | null;
  soreness010?: number | null;
  posterior?: { nhe?: string | null; adductor?: string | null } | null;
  loadedHinge?: { text: string } | null;
  erir?: { text: string } | null;
  screenPriority?: string[] | null;
  /** W5 (11.10.2026): статус диагностики — info-слой приёмника (bits/persist), сборку не меняет.
   *  Отдельным ключом, а НЕ legacy-каналом `readiness` (сон/боль/скорость — чужие хабы). */
  diagStatus?: { screenTouched: boolean; readinessLevel: string; readinessNoData: boolean; ybtCompositeFull: boolean };
  /** @deprecated D1 (§9 BB-AUTO-EXHAUSTIVE-PRO): приёмник не читает (хаб всегда шлёт `null`
   *  by design — VBT живёт в Анализе силы). Оставлено для совместимости сохранённых payload'ов;
   *  новым кодом не заполнять. */
  vbtLossPct?: number | null;
  weakCauses?: unknown;
  weakHeads?: string[];
  /** PRO-CORR: детали коррекций библиотеки (хаб шлёт, приёмник/экспорт читают; без — тихо). */
  /** K7: детали коррекций — + опциональная реальная доза (вес/отдых/повторы/альтернатива); старый формат без них цел. */
  correctiveDetail?: Array<{
    id: string;
    zone: string;
    exerciseId: string;
    protocol: string;
    cues: string[];
    source: string;
    weightHint?: number | null;
    bodyweight?: boolean;
    restSec?: number;
    reps?: number;
    repsMax?: number;
    rir?: number;
    phase?: string;
    level?: string;
    alt?: string[];
  }> | null;
  /** Форма свободная (движок SpecBlock: weeks/lengthWeeks/donors/dayMap/rationale);
   *  приёмник валидирует поля перед применением. */
  specBlock?: unknown;
  sleepHours?: number | null;
  /** PRO-2 (BBDiagnosticsHub P1–P5/P7 → BbAutoConstructor): всё опционально, приёмник только сохраняет. */
  lrVerdicts?: Array<{
    group: string;
    left: number;
    right: number;
    asymPct: number | null;
    weakSide: string | null;
    verdict: string;
    topUpSets: number;
    text: string;
  }>;
  /** LEGACY-чтение: movement-мост v2 эти поля НЕ шлёт (нагрузка — чужие хабы).
   * Оставлены для чтения старых сохранённых payloads; новым кодом не заполнять. */
  readiness?: { level: string; advice: string; reasons: string[] };
  redFlags?: { active: boolean; blocked: boolean; items: string[]; text: string };
  barPath?: { xLoop: number; yMax: number; type: string; text: string } | null;
  poseAngles?: { hip?: number; knee?: number; ankle?: number; shoulder?: number; n: number } | null;
  teenNote?: string | null;
  /** PRO-3 (BBDiagnosticsHub R1–R7 → BbAutoConstructor): LEGACY-чтение, см. выше. */
  lvp?: { lift: string; r2: number; e1rm: number | null; text: string } | null;
  tendon?: { elbow: string; shoulder: string; elbowLevel: string; shoulderLevel: string } | null;
  returnTo?: {
    text: string;
    stages: Array<{
      stage: number;
      title: string;
      volume: string;
      rir: string;
      note: string;
      action?: { volumeMult: number; rirShift: number; bannedPatterns: string[] };
    }>;
  } | null;
  /** S3: активная ступень возврата (ручной выбор 1–3) + её исполняемое действие. */
  returnStage?: string | null;
  returnAction?: { volumeMult: number; rirShift: number; bannedPatterns: string[] } | null;
  /** Острая готовность → вставка: объём ×0.75 + RIR+1 при red (применяется к коррекциям, не к мезоциклу). */
  readinessAction?: { level: string; volumeMult: number; rirShift: number } | null;
  /** Добивка слабой стороны: группа → сторона+сеты (применяется к вставке в пределах бюджета). */
  lrTopUp?: Record<string, { side: 'left' | 'right'; sets: number }>;
  lrDirection?: Array<{ group: string; text: string }>;
  mmc?: string | null;
  workingRange?: string | null;
  /** PRO-3 W-AL (ArmliftingDiagnosticsHub → ArmAutoConstructor) + P4 red-flags: всё опционально. */
  armDiscipline?: string;
  armLiftingVerdict?: string;
  armLifting?: {
    weakest: string | null;
    avgPct: number | null;
    totalKg: number;
    rows: Array<{ implement: string; display: string; scorePct: number | null; level: string; internal: boolean }>;
    weakestWr?: string | null;
    avgWrPct?: number | null;
    avgInternalPct?: number | null;
    prescription?: string;
    weightClass?: string;
    rulesNote?: string;
    lms?: { label: string; steps: number[] };
    diagWeakLink?: string;
    diagCause?: string;
    diagConfidence?: string;
    diagImplement?: string;
    diagFailurePoint?: string;
    diagFaultIds?: string[];
    diagCues?: string[];
    diagCorrections?: Array<{ id: string; title: string; protocol: string }>;
    diagSpecBlock?: ArmliftSpecWeekPayload[];
    diagCauseDetail?: { cause: string; confidence: number; evidence: string[]; fix: string };
    armliftExercises?: Array<{
      exId: string;
      sets: number;
      dayTag?: string;
      intensityPct?: number;
      rir?: number;
      holdSeconds?: number;
    }>;
    armliftSpec?: Array<{ week: number; targetSets: Record<string, number>; dayMap: Record<string, string> }>;
    armliftWeakArmNote?: string;
    armliftOrderNote?: string;
    armliftCompleteness?: { pct: number; missing: string[] };
  };
  armRedFlags?: string[];
  armProfile?: { leftKg?: number; rightKg?: number; bwKg?: number; rtKg?: number; pinchKg?: number; hubKg?: number };
  /** PRO-5 №5: ось/warmup из humerus-чеклиста хаба (всё опционально, приёмник только добавляет флаги). */
  armAxisCheck?: {
    trunkRotatedTowardAttack?: boolean;
    wristElbowShoulderAligned?: boolean;
    wristBehindShoulder?: boolean;
    fightingFromDefense?: boolean;
    wristExtendedDorsally?: boolean;
    coldNoWarmup?: boolean;
    sideMaxAttempt?: boolean;
  };
  armWarmupDone?: boolean;
  /** J7 орто-скрининг (OrthoScreenCard → конструкторы): всё опционально, приёмники только сохраняют/гарды. */
  orthoFlags?: Array<{ id: string; joint: string; level: string; label: string; action: string }>;
  orthoSummary?: string;
  orthoGuards?: {
    pauseOverhead?: boolean;
    limitDeepSquat?: boolean;
    yokeGate?: boolean;
    closedChainOnly?: boolean;
    blockedPatterns?: string[];
    mobilityAdd?: string[];
  };
  /** PRO combat (диагностика/орто → CombatConstructor, kind 'weakpoints'): всё опционально, приёмник только сохраняет. */
  combatNeckLevel?: number | null;
  combatConcussion?: number | null;
  combatAsymmetry?: 'left' | 'right' | null;
  combatSparringCap?: number | null;
}
export interface PriPayload {
  volumeMult: number;
  rirShift: number;
  /** Абсолютная цель: рабочих сетов на мышцу в неделю (≤ — только сокращение).
   *  Нужна карточкам MRV/мезо/прогрессии: без неё кнопка работала только на ББ. */
  volumeSets?: number;
}
export type TempoApplyMode = 'all' | 'compound' | 'isolation' | 'skip_deload';
/** explosive — «взрывной» темп (X-0-X-0): TempoTab передаёт флаг вместе с нотацией. */
export interface TempoPayload {
  eccentric: number;
  bottomPause?: number;
  concentric: number;
  topPause?: number;
  label?: string;
  mode?: TempoApplyMode;
  explosive?: boolean;
}
/** Откат последнего применения темпа (данные не нужны — читается снимок he_tempo_prev_v1). */
export interface TempoRollbackPayload {
  [key: string]: unknown;
}
export interface RirPayload {
  rirShift: number;
  label?: string;
}
export interface DeloadPayload {
  volumeMult: number;
  rirShift: number;
  weeks: number[];
  label?: string;
}
export interface VolumePayload {
  sets: Record<string, number>;
  label?: string;
}
export interface PeakPayload {
  volumeMult?: number;
  rirTarget?: number;
  label?: string;
  weeks?: unknown;
  protocol?: unknown;
  peakCycleId?: string;
}
export interface MethodologyPayload {
  methodName: string;
  category?: string;
}
export interface ProgramPayload {
  cycleId?: string;
  [key: string]: unknown;
}
export interface DesignPayload {
  design: unknown;
  fillExercises?: boolean;
  daysPerWeek?: number;
  level?: string;
  goal?: string;
}
export interface MacrocyclePayload {
  macro: unknown;
  level?: string;
  goal?: string;
  daysPerWeek?: number;
}
export interface CardioPayload {
  cycleId?: string;
  cycle?: unknown;
}
export interface BBNutritionPayload {
  kcal?: number;
  proteinG?: number;
  trainDays?: number[];
  heavyDays?: number[];
  insulinIU?: number;
  insulinCarbsG?: number;
  weeklySets?: number;
  splitId?: string;
  label?: string;
  weightKg?: number;
  sex?: 'male' | 'female';
  goal?: string;
}
export interface AnnualBlockPayload {
  blockKey: string;
  program?: unknown;
}
/** Именной арм-цикл из каталога библиотеки → конструктор армрестлинга/армлифтинга. */
export interface ArmCyclePayload {
  cycleId: string;
}
/** Интернет-цикл ТА/стронга из каталога библиотеки → конструктор ТА/стронга. */
export interface SSCyclePayload {
  cycleId: string;
}
/** Именной цикл единоборств из библиотеки → CombatConstructor (дисциплина/цель/уровень/недели/дни/паттерн). */
export interface CombatCyclePayload {
  cycleId: string;
}
/** G1: возврат к плану единоборств (баннер «← В план» в зоне выполнения). */
export interface CombatPlanPayload {
  planId: string;
}
/** СРЦ-цикл из «Периодизации» (rankCycles) → ПЛ-авто (выбор цикла + пересборка). */
export interface CyclePayload {
  cycleId: string;
}

/** Калькулятор «Лимитирующие факторы движения»: выбранные упражнения + категорийные протоколы.
 *  key = `${lift}|${category}|${optionId}`. Протокол — из опции (не из раскладки цикла). */
export interface LimiterProtocolShape {
  sets: number;
  reps: number;
  pct: number;
  rir: number;
  tempo?: string;
  rest?: string;
  holdSec?: number;
  note?: string;
}
export interface LimiterPayload {
  limiterExerciseMap?: Record<string, string[]>;
  limiterProtocolMap?: Record<string, { protocol: LimiterProtocolShape; category: string }>;
  limiterDayMap?: Record<string, number[]>;
}

export type PlannerApplyData =
  | SplitPayload
  | PmPayload
  | WeakpointsPayload
  | PriPayload
  | TempoPayload
  | TempoRollbackPayload
  | RirPayload
  | DeloadPayload
  | VolumePayload
  | PeakPayload
  | MethodologyPayload
  | ProgramPayload
  | DesignPayload
  | MacrocyclePayload
  | CardioPayload
  | AnnualBlockPayload
  | LimiterPayload
  | BBNutritionPayload
  | ArmCyclePayload
  | SSCyclePayload
  | CombatCyclePayload
  | CombatPlanPayload
  | CyclePayload;

/** Типобезопасная карта данных для публичного канала. */
export interface PlannerApplyDataByKind {
  split: SplitPayload;
  pm: PmPayload;
  weakpoints: WeakpointsPayload;
  pri: PriPayload;
  tempo: TempoPayload;
  tempo_rollback: TempoRollbackPayload;
  rir: RirPayload;
  deload: DeloadPayload;
  volume: VolumePayload & Record<string, unknown>;
  peak: PeakPayload;
  methodology: MethodologyPayload;
  // Program bridge accepts both a cycle id and a full legacy cycle template.
  program: ProgramPayload;
  design: DesignPayload;
  macrocycle: MacrocyclePayload;
  cardio: CardioPayload;
  annual_block: AnnualBlockPayload;
  limiter: LimiterPayload;
  bb_nutrition: BBNutritionPayload;
  arm_cycle: ArmCyclePayload;
  ss_cycle: SSCyclePayload;
  combat_cycle: CombatCyclePayload;
  combat_plan: CombatPlanPayload;
  cycle: CyclePayload;
}

export type PlannerSource = 'pl-auto' | 'bb-auto' | 'intellectual' | 'manual' | string;

export interface PlannerApply {
  kind: PlannerApplyKind;
  label: string;
  /** Discriminated payload; narrow via `kind` and cast: `(p.data as PmPayload).lift`.
   *  Kept as `any` for backward-compat with existing consumers — see payload interfaces above. */
  data: any;
  ts: number;
  /** Источник вызова: pl-auto / bb-auto / intellectual — для маршрутизации «Применить». */
  source?: PlannerSource;
  /** Для intellectual: id выбранного цикла, к которому применять. */
  targetCycleId?: string;
}

export function getPlannerApply(): PlannerApply | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v;
  } catch {
    return null;
  }
}

export function applyToPlanner<K extends PlannerApplyKind>(p: {
  kind: K;
  label: string;
  data: PlannerApplyDataByKind[K];
  source?: PlannerSource;
  targetCycleId?: string;
}): void {
  let src = p.source;
  if (!src) {
    try {
      const w: any = typeof window !== 'undefined' ? window : {};
      src = w.__planner_source || (localStorage.getItem('he_training_planning_track') as PlannerSource) || undefined;
      if (!src) {
        const tab = w.__intellectual_cycle_id ? 'intellectual' : undefined;
        src = tab;
      }
    } catch {}
  }
  let target = p.targetCycleId;
  if (!target && src === 'intellectual') {
    try {
      const w: any = typeof window !== 'undefined' ? window : {};
      target =
        w.__intellectual_cycle_id ||
        JSON.parse(localStorage.getItem('he_pl_session') || '{}')?.selectedCycleId ||
        undefined;
    } catch {}
  }
  const payload: PlannerApply = { ...p, ts: Date.now(), source: src, targetCycleId: target };
  try {
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('planner-apply', { detail: payload }));
}

export function setPlannerSource(src: PlannerSource, cycleId?: string): void {
  try {
    (window as any).__planner_source = src;
    if (cycleId) (window as any).__intellectual_cycle_id = cycleId;
  } catch {}
}

export function clearPlannerApply(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('planner-apply', { detail: null }));
}

export function subscribePlannerApply(cb: Listener): () => void {
  const handler = (e: Event) => cb((e as CustomEvent).detail ?? getPlannerApply());
  window.addEventListener('planner-apply', handler);
  return () => window.removeEventListener('planner-apply', handler);
}
