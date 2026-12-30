/**
 * joint-load-insights.engine.ts — J-05: JSI/нагрузка и корреляции.
 *
 * Чистый детерминированный движок (без React/UI и без чтения localStorage):
 *  - теплокарта 8 суставов за 7 дней (нагрузка по эвристике «упражнение → суставы»,
 *    последняя боль, средняя боль за 7 дней, уровень 0–4 от максимума нагрузки);
 *  - недельная нагрузка за 4 календарные недели (Пн–Вс) по суставам и суммарно;
 *  - корреляции Пирсона по дням за 28 дней: боль ↔ сон, боль ↔ нагрузка, боль ↔ сессии;
 *  - предупреждения (не диагноз): боль ≥7/10, рост боли ≥ +2 за 7 дней, возможный
 *    перегруз сустава (нагрузка недели > 1.5× среднего за предыдущие 3 недели при боли ≥4/10).
 *
 * Формула нагрузки сета — относительная метрика приложения (не медицинская шкала):
 *   weightKg > 0 → weightKg × reps; weightKg = 0 (вес тела) → reps.
 * Сет без положительных повторов (reps <= 0, NaN, отсутствует) не считается; тренировка
 * без хотя бы одного валидного сета не образует сессию.
 * Упражнение, отнесённое к нескольким суставам, учитывается в каждом из них;
 * нераспознанные упражнения идут в общую нагрузку, но не в суставную теплокарту.
 *
 * Пороги боли 7 (alert) / 4 (watch) согласованы с pain-insights.engine (7/4) и
 * joint-symptom-log.engine; порог перегруза 1.5× и границы силы корреляции
 * (0.2 / 0.4 / 0.6) — эвристика приложения. Корреляция не означает причину.
 *
 * @module joint-load-insights-engine
 */

import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';

export type JointLoadJointId = 'shoulder' | 'elbow' | 'wrist' | 'spine' | 'hip' | 'knee' | 'ankle' | 'neck';

export const JOINT_IDS: readonly JointLoadJointId[] = [
  'shoulder',
  'elbow',
  'wrist',
  'spine',
  'hip',
  'knee',
  'ankle',
  'neck',
];

export const JOINT_LABELS_RU: Record<JointLoadJointId, string> = {
  shoulder: 'Плечо',
  elbow: 'Локоть',
  wrist: 'Запястье',
  spine: 'Поясница',
  hip: 'Тазобедренный',
  knee: 'Колено',
  ankle: 'Голеностоп',
  neck: 'Шея',
};

export interface JointLoadWorkoutSet {
  weightKg?: number;
  reps?: number;
}

export interface JointLoadWorkoutExercise {
  exerciseName?: string;
  name?: string;
  muscleGroup?: string;
  sets?: JointLoadWorkoutSet[];
}

export interface JointLoadWorkout {
  date: string;
  exercises?: JointLoadWorkoutExercise[];
}

export interface JointLoadSleep {
  date: string;
  hours?: number;
}

/** Минимальная форма записи боли (структурно совместима с JointSymptomEntry). */
export interface JointSymptomEntryLike {
  date: string;
  joint: string;
  pain: number;
}

export interface JointLoadInsightsInput {
  today: string;
  symptoms: JointSymptomEntryLike[];
  workouts: JointLoadWorkout[];
  sleep: JointLoadSleep[];
}

export interface JointLoadInsightsOptions {
  selectedJoint?: string | null;
}

/** Доп. подсказки классификатора (каталожные поля movementPattern/group), опциональны. */
export interface JointExerciseLike {
  exerciseName?: string;
  name?: string;
  muscleGroup?: string;
  movementPattern?: string;
}

export type JointLoadLevel = 0 | 1 | 2 | 3 | 4;

export interface JointHeatmapPain {
  date: string;
  pain: number;
}

export interface JointHeatmapRow {
  joint: JointLoadJointId;
  label: string;
  /** Нагрузка за 7 дней (относительные единицы: вес × повторы; вес тела → повторы). */
  load7d: number;
  sets7d: number;
  /** Последняя запись боли по суставу (за всю историю, не старше today). */
  painLatest: JointHeatmapPain | null;
  /** Средняя боль за 7 дней (today−6…today), иначе null. */
  painAvg7d: number | null;
  /** Доля от максимальной нагрузки 7 дней: 0 — нет, 1 <25%, 2 <50%, 3 <75%, 4 ≥75%. */
  level: JointLoadLevel;
  daysSincePain: number | null;
}

export type JointLoadWeekByJoint = Record<JointLoadJointId, number>;

export interface JointWeeklyLoad {
  weekStart: string;
  byJoint: JointLoadWeekByJoint;
  totalLoad: number;
  sessions: number;
  sets: number;
}

export interface JointWeeklyTotal {
  weekStart: string;
  load: number;
  sets: number;
  sessions: number;
}

export type JointLoadCorrelationId = 'pain_sleep' | 'pain_load' | 'pain_sessions';

export type JointLoadCorrelationStrength = 'none' | 'weak' | 'moderate' | 'strong' | 'unknown';

export interface JointLoadCorrelation {
  id: JointLoadCorrelationId;
  label: string;
  r: number | null;
  n: number;
  strength: JointLoadCorrelationStrength;
  text: string;
}

export type JointLoadAlertTone = 'danger' | 'warn' | 'info';

export interface JointLoadAlert {
  id: string;
  tone: JointLoadAlertTone;
  text: string;
}

export interface JointLoadInsightsSummary {
  symptoms: number;
  workouts: number;
  sleepDays: number;
  jointsWithPain: number;
  jointsWithLoad: number;
  sessions7d: number;
  sets7d: number;
  load7d: number;
  alerts: number;
}

export interface JointLoadInsightsResult {
  heatmap: JointHeatmapRow[];
  weeklyJointLoad: JointWeeklyLoad[];
  weeklyTotals: JointWeeklyTotal[];
  correlations: JointLoadCorrelation[];
  alerts: JointLoadAlert[];
  hasData: boolean;
  summary: JointLoadInsightsSummary;
}

/* ── Константы-пороги (эвристика приложения, не диагноз) ─────────────────── */

const PAIN_ALERT_THRESHOLD = 7; // как pain-insights.engine (alert ≥7) / watch ≥4
const PAIN_WATCH_THRESHOLD = 4;
const PAIN_GROWTH_DELTA = 2;
const OVERLOAD_RATIO = 1.5; // эвристика приложения: неделя > 1.5× среднего за 3 недели
const CORRELATION_MIN_N = 5;
const CORRELATION_WINDOW_DAYS = 28;
const HEATMAP_WINDOW_DAYS = 7;
const STRENGTH_BOUNDS = { weak: 0.2, moderate: 0.4, strong: 0.6 } as const;
const WEEK_COUNT = 4;

const STRENGTH_LABEL: Record<JointLoadCorrelationStrength, string> = {
  none: 'связи не видно',
  weak: 'слабая',
  moderate: 'умеренная',
  strong: 'заметная',
  unknown: 'нет данных',
};

/* ── Утилиты ─────────────────────────────────────────────────────────────── */

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function round1(value: number): number {
  const out = Math.round(value * 10) / 10;
  return out === 0 ? 0 : out;
}

function round2(value: number): number {
  const out = Math.round(value * 100) / 100;
  return out === 0 ? 0 : out;
}

function fmtNum(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '0';
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
}

function isoDayNumber(iso: string): number {
  const parts = iso.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function isJointId(value: string): value is JointLoadJointId {
  return (JOINT_IDS as readonly string[]).includes(value);
}

function emptyByJoint(): JointLoadWeekByJoint {
  const out = {} as JointLoadWeekByJoint;
  for (const joint of JOINT_IDS) out[joint] = 0;
  return out;
}

function addJointValue(map: Partial<Record<JointLoadJointId, number>>, joint: JointLoadJointId, value: number): void {
  map[joint] = (map[joint] ?? 0) + value;
}

/* ── Эвристика «упражнение → суставы» (ориентир приложения) ─────────────── */

function normalizeExerciseName(ex: JointExerciseLike): string {
  const raw =
    typeof ex.exerciseName === 'string' && ex.exerciseName.trim().length > 0
      ? ex.exerciseName
      : typeof ex.name === 'string'
        ? ex.name
        : '';
  return raw.trim().toLowerCase().replace(/ё/g, 'е');
}

/**
 * Осевая (компрессионная) нагрузка на позвоночник по названию — эвристика приложения.
 * Жим ног, разгибания ног, выпады/болгарские приседы — не осевые.
 */
export function isAxialLoadExercise(ex: JointExerciseLike | null | undefined): boolean {
  if (!ex || typeof ex !== 'object') return false;
  const nm = normalizeExerciseName(ex);
  if (!nm) return false;
  if (/жим.*ног|leg.?press|разгибани.*ног|leg.?extension|выпад|лунг|lunge|болгар|bulgarian/.test(nm)) return false;
  return /присед|squat|становая|станов[аоуы]|deadlift|румын|rdl|гудморнинг|good.?morning|жим.*стоя|армейск|overhead|\bohp\b|шраги|shrug|переноск|carry|прогулк/.test(
    nm,
  );
}

/**
 * Эвристическая привязка упражнения к суставам по названию / muscleGroup / pattern.
 * Это ориентир приложения, а не анатомический расчёт. Неизвестное → [].
 * Порядок результата детерминирован (порядок правил, без дублей).
 */
export function jointsForExercise(ex: JointExerciseLike | null | undefined): JointLoadJointId[] {
  if (!ex || typeof ex !== 'object') return [];
  const nm = normalizeExerciseName(ex);
  const mg = typeof ex.muscleGroup === 'string' ? ex.muscleGroup.trim().toLowerCase().replace(/ё/g, 'е') : '';
  const mp = typeof ex.movementPattern === 'string' ? ex.movementPattern.trim().toLowerCase() : '';
  if (!nm && !mg && !mp) return [];

  const out: JointLoadJointId[] = [];
  const add = (...ids: JointLoadJointId[]): void => {
    for (const id of ids) {
      if (!out.includes(id)) out.push(id);
    }
  };

  if (nm) {
    const hamHack = /гакк.*бицепс|hack.*(ham|бицепс)|колодец|колодце/.test(nm);
    const hamBiceps = /бицепс.*(бедр|ног)|biceps.*(femor|fem|leg)|hamstring/.test(nm);

    // 1. Приседы / выпады / жим ног / разгибания ног (квадрицепс-доминантные).
    if (hamHack) {
      add('hip', 'spine');
    } else if (
      /присед|squat|выпад|лунг|lunge|болгар|bulgarian|жим.*ног|leg.?press|разгибани.*ног|leg.?extension|выпрям.*ног|зашагиван|step.?up|гакк|hack.?squat/.test(
        nm,
      )
    ) {
      add('hip', 'knee');
      if (isAxialLoadExercise(ex)) add('spine');
    }

    // 2. Hinge / задняя цепь.
    if (
      /становая|станов[аоуы]|deadlift|румын|rdl|гудморнинг|good.?morning|гиперэкстенз|back.?extension|разгибани.*спин|ягодичн.*мост|glute.?bridge|hip.?thrust|толчок.*бедр|сгибани.*ног|leg.?curl|pull.?through|между.?ног/.test(
        nm,
      ) ||
      hamHack
    ) {
      add('hip', 'spine');
    }

    // 3. Жимы / отжимания / сведения / махи в стороны (плечо + локоть).
    const isArmOnlyName =
      !hamBiceps &&
      /бицепс|biceps|трицепс|triceps|французск|skull.?crush|разгибани.*(рук|триц|блок|канат|v-?рукоят|из-?за.*голов)|сгибани.*(рук|биц|гантел|штанг)|кист|запяст|предплеч|wrist|forearm|хват|жим.*узк|close.?grip|jm.?жим/.test(
        nm,
      );
    const isPushName =
      /жим.*(леж|наклон|гантел|штанг|сидя|стоя|смит)|bench|incline|decline|брусь|dips|отжиман|push.?up|сведени|сведен|fly|пек.?дек|pec.?deck|махи.*сторон|разведен.*(сторон|гантел)|\braise\b|армейск|arnold|арнольд|overhead|\bohp\b|chest.?press/.test(
        nm,
      ) &&
      !/жим.*ног|leg.?press|французск|трицепс|узк|close.?grip|calf|calves|икр|носок|носки|носками|leg.*raise/.test(nm);
    if (isPushName && !isArmOnlyName) add('shoulder', 'elbow');

    // 4. Тяги / подтягивания / пулдауны / шраги (спина только для тяги в наклоне/становой).
    const isPullName =
      /тяга|\brow\b|подтягиван|pull.?up|chin.?up|пулдаун|pulldown|шраг|shrug|пуловер|pullover|face.?pull|лиц.*тяга|к.?лицу/.test(
        nm,
      );
    if (isPullName) {
      if (/наклон|bent|становая|станов[аоуы]|deadlift|т-?гриф|t.?bar|румын|rdl|pendlay|пендл/.test(nm)) add('spine');
      add('elbow', 'shoulder');
      if (/шраг|shrug/.test(nm)) add('neck');
    }

    // 5. Руки: бицепс/трицепс/предплечья/кисти/хват.
    if (isArmOnlyName) add('elbow', 'wrist');

    // 6. Икры / стопы / прыжки.
    if (
      /икр|икронож|голен|голеностоп|calf|calves|подъем.*нос|носки|носок|носками|toe.?press|прыжк|jump|скакалк|плиометри|plyo/.test(
        nm,
      )
    ) {
      add('ankle');
    }

    // 7. Кор / пресс / планка / антиротация.
    if (
      /пресс|планк|plank|скручиван|кранч|crunch|подъем.*ног|подъе.*ног|leg.?raise|вакуум|dead.?bug|мертв.*жук|антирот|анти-?рот|паллоф|ролик|ab.?wheel|лодочк|hollow/.test(
        nm,
      )
    ) {
      add('spine');
    }

    // 8. Шея.
    if (/шея|шеи|шею|neck|воротник|трапец/.test(nm)) add('neck');

    // 9. Кардио / ходьба / бег.
    if (
      /кардио|cardio|ходьб|\bwalk\b|бег|пробежк|\brun(?:ning)?\b|\bjog\b|эллипт|велосипед|велотренаж|cycle|гребл|rower|истек|stepper|treadmill/.test(
        nm,
      )
    ) {
      add('knee', 'ankle', 'hip');
    }
  }

  if (out.length > 0) return out;

  // Fallback по muscleGroup, если название не распознано.
  if (mg) {
    if (/chest|груд|shoulder|delt|плеч|дельт/.test(mg)) add('shoulder', 'elbow');
    else if (/trap|трапец/.test(mg)) add('shoulder', 'elbow', 'neck');
    else if (/back|спин|широч|lats/.test(mg)) add('elbow', 'shoulder');
    else if (/arms|biceps|triceps|forearm|рук|бицепс|трицепс|предплеч/.test(mg)) add('elbow', 'wrist');
    else if (/core|abs|пресс|кор/.test(mg)) add('spine');
    else if (/glute|ягодиц|hamstring|бицепс бедр/.test(mg)) add('hip', 'knee');
    else if (/quad|квадр|leg|ног|бедр/.test(mg)) add('hip', 'knee');
    else if (/calf|calves|икр|голен/.test(mg)) add('ankle');
    else if (/neck|шея/.test(mg)) add('neck');
  }

  if (out.length > 0) return out;

  // Fallback по movementPattern (если передан).
  if (mp) {
    if (/squat|lunge|glute_squat/.test(mp)) add('hip', 'knee');
    else if (/hinge/.test(mp)) add('hip', 'spine');
    else if (/push|isolation_chest|isolation_shoulders/.test(mp)) add('shoulder', 'elbow');
    else if (/pull|isolation_back/.test(mp)) add('elbow', 'shoulder');
    else if (/isolation_arms/.test(mp)) add('elbow', 'wrist');
    else if (/isolation_calves/.test(mp)) add('ankle');
    else if (/core|anti_rotation|rotation/.test(mp)) add('spine');
    else if (/isolation_legs|isolation_glutes|adduction/.test(mp)) add('hip', 'knee');
    else if (/carry/.test(mp)) add('spine', 'shoulder', 'hip');
  }

  return out;
}

/* ── Разбор входных данных ───────────────────────────────────────────────── */

interface PainPoint {
  date: string;
  pain: number;
}

interface NormalizedSymptom {
  date: string;
  joint: JointLoadJointId;
  pain: number;
}

interface ParsedWorkout {
  date: string;
  load: number;
  sets: number;
  jointLoad: Partial<Record<JointLoadJointId, number>>;
  jointSets: Partial<Record<JointLoadJointId, number>>;
}

/** Нагрузка одного сета по формуле приложения (относительные единицы). */
function setLoadValue(rawSet: unknown): number | null {
  if (!rawSet || typeof rawSet !== 'object') return null;
  const st = rawSet as { weightKg?: unknown; reps?: unknown };
  const weightRaw = finiteNumber(st.weightKg);
  const repsRaw = finiteNumber(st.reps);
  if (weightRaw !== null && weightRaw < 0) return null;
  // Без положительных повторов сет не считается: не даёт нагрузку и не увеличивает подходы.
  if (repsRaw === null || repsRaw <= 0) return null;
  const weight = weightRaw !== null && weightRaw > 0 ? weightRaw : 0;
  const load = weight > 0 ? weight * repsRaw : repsRaw;
  return Number.isFinite(load) ? load : null;
}

function parseSymptoms(rawList: unknown, today: string): NormalizedSymptom[] {
  if (!Array.isArray(rawList)) return [];
  const byKey = new Map<string, NormalizedSymptom>();
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as { date?: unknown; joint?: unknown; pain?: unknown };
    if (typeof rec.date !== 'string' || !isIsoDate(rec.date)) continue;
    if (rec.date > today) continue;
    if (typeof rec.joint !== 'string') continue;
    const jointKey = rec.joint.trim();
    if (!isJointId(jointKey)) continue;
    const pain = finiteNumber(rec.pain);
    if (pain === null || pain < 0 || pain > 10) continue;
    byKey.set(`${rec.date}|${jointKey}`, { date: rec.date, joint: jointKey, pain });
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.joint.localeCompare(b.joint));
}

function parseWorkouts(rawList: unknown, today: string): ParsedWorkout[] {
  if (!Array.isArray(rawList)) return [];
  const out: ParsedWorkout[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as { date?: unknown; exercises?: unknown };
    if (typeof rec.date !== 'string' || !isIsoDate(rec.date)) continue;
    if (rec.date > today) continue;
    const rawExercises: unknown[] = Array.isArray(rec.exercises) ? rec.exercises : [];
    let load = 0;
    let sets = 0;
    const jointLoad: Partial<Record<JointLoadJointId, number>> = {};
    const jointSets: Partial<Record<JointLoadJointId, number>> = {};
    for (const exRaw of rawExercises) {
      if (!exRaw || typeof exRaw !== 'object') continue;
      const ex = exRaw as { exerciseName?: unknown; name?: unknown; muscleGroup?: unknown; sets?: unknown };
      const rawSets: unknown[] = Array.isArray(ex.sets) ? ex.sets : [];
      let exLoad = 0;
      let exSets = 0;
      for (const setRaw of rawSets) {
        const value = setLoadValue(setRaw);
        if (value === null) continue;
        exLoad += value;
        exSets += 1;
      }
      load += exLoad;
      sets += exSets;
      if (exLoad > 0 || exSets > 0) {
        const joints = jointsForExercise({
          exerciseName: typeof ex.exerciseName === 'string' ? ex.exerciseName : undefined,
          name: typeof ex.name === 'string' ? ex.name : undefined,
          muscleGroup: typeof ex.muscleGroup === 'string' ? ex.muscleGroup : undefined,
        });
        for (const joint of joints) {
          addJointValue(jointLoad, joint, exLoad);
          addJointValue(jointSets, joint, exSets);
        }
      }
    }
    // Тренировка без единого валидного сета не учитывается как сессия.
    if (sets === 0) continue;
    out.push({ date: rec.date, load, sets, jointLoad, jointSets });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function parseSleep(rawList: unknown, today: string): Map<string, number> {
  const map = new Map<string, number>();
  if (!Array.isArray(rawList)) return map;
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as { date?: unknown; hours?: unknown };
    if (typeof rec.date !== 'string' || !isIsoDate(rec.date)) continue;
    if (rec.date > today) continue;
    const hours = finiteNumber(rec.hours);
    if (hours === null || hours < 0 || hours > 24) continue;
    map.set(rec.date, hours);
  }
  return map;
}

/* ── Уровень теплокарты ──────────────────────────────────────────────────── */

function levelForLoad(load: number, maxLoad: number): JointLoadLevel {
  if (!(load > 0) || !(maxLoad > 0)) return 0;
  const share = load / maxLoad;
  if (share < 0.25) return 1;
  if (share < 0.5) return 2;
  if (share < 0.75) return 3;
  return 4;
}

/* ── Корреляции ──────────────────────────────────────────────────────────── */

function strengthFromAbsR(absR: number): JointLoadCorrelationStrength {
  if (absR < STRENGTH_BOUNDS.weak) return 'none';
  if (absR < STRENGTH_BOUNDS.moderate) return 'weak';
  if (absR < STRENGTH_BOUNDS.strong) return 'moderate';
  return 'strong';
}

function buildCorrelation(
  id: JointLoadCorrelationId,
  label: string,
  pairs: Array<[number, number]>,
): JointLoadCorrelation {
  const n = pairs.length;
  if (n < CORRELATION_MIN_N) {
    return {
      id,
      label,
      r: null,
      n,
      strength: 'unknown',
      text: `мало данных (n=${n}, нужно ≥${CORRELATION_MIN_N})`,
    };
  }
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of pairs) {
    sumX += x;
    sumY += y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (!(varX > 1e-12) || !(varY > 1e-12)) {
    return {
      id,
      label,
      r: null,
      n,
      strength: 'unknown',
      text: `нет разброса данных (n=${n})`,
    };
  }
  const raw = cov / Math.sqrt(varX * varY);
  if (!Number.isFinite(raw)) {
    return {
      id,
      label,
      r: null,
      n,
      strength: 'unknown',
      text: `нет разброса данных (n=${n})`,
    };
  }
  const clamped = Math.max(-1, Math.min(1, raw));
  const r = round2(clamped);
  const strength = strengthFromAbsR(Math.abs(r));
  return {
    id,
    label,
    r,
    n,
    strength,
    text: `r = ${r.toFixed(2)} · n = ${n} · ${STRENGTH_LABEL[strength]} (корреляция ≠ причина)`,
  };
}

/* ── Основной расчёт ─────────────────────────────────────────────────────── */

/**
 * Строит теплокарту суставов, недельную нагрузку, корреляции и предупреждения.
 * Пустой/битый вход не бросает; все числа конечные или null; порядок детерминирован.
 * `today` — локальная дата YYYY-MM-DD (невалидная заменяется на локальную сегодняшнюю).
 */
export function buildJointLoadInsights(
  input: JointLoadInsightsInput,
  options: JointLoadInsightsOptions = {},
): JointLoadInsightsResult {
  const rawToday = input && typeof input.today === 'string' ? input.today.trim() : '';
  const today = isIsoDate(rawToday) ? rawToday : localIsoDate();

  const symptoms = parseSymptoms(input?.symptoms, today);
  const workouts = parseWorkouts(input?.workouts, today);
  const sleepMap = parseSleep(input?.sleep, today);

  const rawSelected = typeof options?.selectedJoint === 'string' ? options.selectedJoint.trim() : '';
  const selectedJoint: JointLoadJointId | null = rawSelected && isJointId(rawSelected) ? rawSelected : null;

  const start7 = shiftIsoDate(today, -(HEATMAP_WINDOW_DAYS - 1));
  const corrStart = shiftIsoDate(today, -(CORRELATION_WINDOW_DAYS - 1));

  // Группировка боли по суставам и по датам.
  const painByJoint = new Map<JointLoadJointId, PainPoint[]>();
  const painByDateAll = new Map<string, { sum: number; count: number }>();
  for (const entry of symptoms) {
    let list = painByJoint.get(entry.joint);
    if (!list) {
      list = [];
      painByJoint.set(entry.joint, list);
    }
    list.push({ date: entry.date, pain: entry.pain });
    const agg = painByDateAll.get(entry.date) ?? { sum: 0, count: 0 };
    agg.sum += entry.pain;
    agg.count += 1;
    painByDateAll.set(entry.date, agg);
  }
  for (const list of painByJoint.values()) list.sort((a, b) => a.date.localeCompare(b.date));

  // Недельные корзины: 4 календарные недели Пн–Вс, заканчивая неделей today.
  const currentMonday = mondayOfIso(today) ?? today;
  const weekStarts: string[] = [];
  for (let i = WEEK_COUNT - 1; i >= 0; i -= 1) {
    weekStarts.push(shiftIsoDate(currentMonday, -7 * i));
  }
  const weekEnds = weekStarts.map((start) => shiftIsoDate(start, 6));
  const weekIndexOf = (date: string): number => {
    for (let i = 0; i < weekStarts.length; i += 1) {
      if (date >= weekStarts[i] && date <= weekEnds[i]) return i;
    }
    return -1;
  };

  // Нагрузка 7 дней по суставам + суммарно.
  const load7ByJoint = new Map<JointLoadJointId, number>();
  const sets7ByJoint = new Map<JointLoadJointId, number>();
  for (const joint of JOINT_IDS) {
    load7ByJoint.set(joint, 0);
    sets7ByJoint.set(joint, 0);
  }
  let sessions7d = 0;
  let sets7dTotal = 0;
  let load7dTotal = 0;
  for (const workout of workouts) {
    if (workout.date < start7 || workout.date > today) continue;
    sessions7d += 1;
    sets7dTotal += workout.sets;
    load7dTotal += workout.load;
    for (const joint of JOINT_IDS) {
      const jl = workout.jointLoad[joint] ?? 0;
      const js = workout.jointSets[joint] ?? 0;
      load7ByJoint.set(joint, (load7ByJoint.get(joint) ?? 0) + jl);
      sets7ByJoint.set(joint, (sets7ByJoint.get(joint) ?? 0) + js);
    }
  }

  // Теплокарта.
  let maxLoad7d = 0;
  for (const joint of JOINT_IDS) {
    const value = load7ByJoint.get(joint) ?? 0;
    if (value > maxLoad7d) maxLoad7d = value;
  }
  const heatmap: JointHeatmapRow[] = JOINT_IDS.map((joint) => {
    const all = painByJoint.get(joint) ?? [];
    const latest = all.length > 0 ? all[all.length - 1] : null;
    const inWindow = all.filter((p) => p.date >= start7 && p.date <= today);
    const painAvg7d =
      inWindow.length > 0 ? round1(inWindow.reduce((sum, p) => sum + p.pain, 0) / inWindow.length) : null;
    const loadRaw = load7ByJoint.get(joint) ?? 0;
    return {
      joint,
      label: JOINT_LABELS_RU[joint],
      load7d: round1(loadRaw),
      sets7d: sets7ByJoint.get(joint) ?? 0,
      painLatest: latest ? { date: latest.date, pain: latest.pain } : null,
      painAvg7d,
      level: levelForLoad(loadRaw, maxLoad7d),
      daysSincePain: latest ? isoDayNumber(today) - isoDayNumber(latest.date) : null,
    };
  });

  // Недельная нагрузка.
  const weeklyJointLoad: JointWeeklyLoad[] = weekStarts.map((weekStart) => ({
    weekStart,
    byJoint: emptyByJoint(),
    totalLoad: 0,
    sessions: 0,
    sets: 0,
  }));
  for (const workout of workouts) {
    const idx = weekIndexOf(workout.date);
    if (idx < 0) continue;
    const bucket = weeklyJointLoad[idx];
    bucket.sessions += 1;
    bucket.sets += workout.sets;
    bucket.totalLoad += workout.load;
    for (const joint of JOINT_IDS) {
      const jl = workout.jointLoad[joint] ?? 0;
      if (jl > 0) bucket.byJoint[joint] += jl;
    }
  }
  for (const bucket of weeklyJointLoad) {
    bucket.totalLoad = round1(bucket.totalLoad);
    for (const joint of JOINT_IDS) bucket.byJoint[joint] = round1(bucket.byJoint[joint]);
  }
  const weeklyTotals: JointWeeklyTotal[] = weeklyJointLoad.map((week) => ({
    weekStart: week.weekStart,
    load: week.totalLoad,
    sets: week.sets,
    sessions: week.sessions,
  }));

  // Дневные ряды для корреляций.
  const selectedJointData = selectedJoint ? (painByJoint.get(selectedJoint) ?? []) : [];
  const selectedJointHasWindowData = selectedJointData.some((p) => p.date >= corrStart && p.date <= today);
  const activeJointForCorrelation: JointLoadJointId | null = selectedJointHasWindowData ? selectedJoint : null;
  const painDaily = new Map<string, number>();
  if (activeJointForCorrelation) {
    for (const p of painByJoint.get(activeJointForCorrelation) ?? []) {
      if (p.date >= corrStart && p.date <= today) painDaily.set(p.date, p.pain);
    }
  } else {
    for (const [date, agg] of painByDateAll) {
      if (date >= corrStart && date <= today && agg.count > 0) painDaily.set(date, agg.sum / agg.count);
    }
  }
  const painDates = [...painDaily.keys()].sort((a, b) => a.localeCompare(b));

  const loadDaily = new Map<string, number>();
  const sessionsDaily = new Map<string, number>();
  for (const workout of workouts) {
    if (workout.date < corrStart || workout.date > today) continue;
    loadDaily.set(workout.date, (loadDaily.get(workout.date) ?? 0) + workout.load);
    sessionsDaily.set(workout.date, (sessionsDaily.get(workout.date) ?? 0) + 1);
  }

  const sleepPairs: Array<[number, number]> = [];
  const loadPairs: Array<[number, number]> = [];
  const sessionPairs: Array<[number, number]> = [];
  for (const date of painDates) {
    const pain = painDaily.get(date);
    if (pain === undefined) continue;
    const hours = sleepMap.get(date);
    if (hours !== undefined) sleepPairs.push([pain, hours]);
    loadPairs.push([pain, loadDaily.get(date) ?? 0]);
    sessionPairs.push([pain, sessionsDaily.get(date) ?? 0]);
  }

  const correlations: JointLoadCorrelation[] = [
    buildCorrelation('pain_sleep', 'Боль ↔ сон', sleepPairs),
    buildCorrelation('pain_load', 'Боль ↔ нагрузка', loadPairs),
    buildCorrelation('pain_sessions', 'Боль ↔ сессии', sessionPairs),
  ];

  // Предупреждения.
  const alerts: JointLoadAlert[] = [];
  const heatByJoint = new Map(heatmap.map((row) => [row.joint, row]));

  // 1) Боль ≥7/10 по последней записи за 7 дней — danger.
  for (const joint of JOINT_IDS) {
    const list = painByJoint.get(joint) ?? [];
    const latest = list.length > 0 ? list[list.length - 1] : null;
    if (!latest || latest.date < start7 || latest.date > today) continue;
    if (latest.pain >= PAIN_ALERT_THRESHOLD) {
      alerts.push({
        id: `pain_high_${joint}`,
        tone: 'danger',
        text: `Боль ${JOINT_LABELS_RU[joint]} ≥${PAIN_ALERT_THRESHOLD}/10: тренировку сустава остановить, при сохранении — к врачу`,
      });
    }
  }

  // 2) Рост боли ≥ +2 за 7 дней при последней ≥4 — warn.
  for (const joint of JOINT_IDS) {
    const list = painByJoint.get(joint) ?? [];
    if (list.length < 2) continue;
    const latest = list[list.length - 1];
    if (latest.date < start7 || latest.date > today) continue;
    const targetDay = isoDayNumber(latest.date) - 7;
    let prev = list[0];
    let bestDiff = Math.abs(isoDayNumber(prev.date) - targetDay);
    for (let i = 1; i < list.length - 1; i += 1) {
      const diff = Math.abs(isoDayNumber(list[i].date) - targetDay);
      if (diff < bestDiff) {
        prev = list[i];
        bestDiff = diff;
      }
    }
    const delta = latest.pain - prev.pain;
    if (delta >= PAIN_GROWTH_DELTA && latest.pain >= PAIN_WATCH_THRESHOLD) {
      alerts.push({
        id: `pain_growth_${joint}`,
        tone: 'warn',
        text: `Боль ${JOINT_LABELS_RU[joint]} растёт (+${fmtNum(delta, 1)} за 7 дн.) — снизить нагрузку/проверить чек-ин`,
      });
    }
  }

  // 3) Возможный перегруз: нагрузка текущей недели > 1.5× среднего за предыдущие 3 недели + боль ≥4/10 за 7 дней.
  const currentWeek = weeklyJointLoad[weeklyJointLoad.length - 1];
  const prevWeeks = weeklyJointLoad.slice(0, weeklyJointLoad.length - 1);
  for (const joint of JOINT_IDS) {
    const painAvg7d = heatByJoint.get(joint)?.painAvg7d ?? null;
    if (painAvg7d === null || painAvg7d < PAIN_WATCH_THRESHOLD) continue;
    const currentLoad = currentWeek?.byJoint[joint] ?? 0;
    if (!(currentLoad > 0) || prevWeeks.length === 0) continue;
    const prevAvg = prevWeeks.reduce((sum, week) => sum + (week.byJoint[joint] ?? 0), 0) / prevWeeks.length;
    if (!(prevAvg > 0)) continue;
    if (currentLoad > OVERLOAD_RATIO * prevAvg) {
      const pct = Math.round((currentLoad / prevAvg - 1) * 100);
      alerts.push({
        id: `overload_${joint}`,
        tone: 'warn',
        text: `Возможный перегруз ${JOINT_LABELS_RU[joint]}: нагрузка +${pct}% к среднему при боли ${fmtNum(painAvg7d, 1)}/10`,
      });
    }
  }

  const jointsWithPain = heatmap.filter((row) => row.painLatest !== null).length;
  const jointsWithLoad = heatmap.filter((row) => row.load7d > 0).length;
  const hasData = symptoms.length > 0 || workouts.length > 0;

  const summary: JointLoadInsightsSummary = {
    symptoms: symptoms.length,
    workouts: workouts.length,
    sleepDays: sleepMap.size,
    jointsWithPain,
    jointsWithLoad,
    sessions7d,
    sets7d: sets7dTotal,
    load7d: round1(load7dTotal),
    alerts: alerts.length,
  };

  return {
    heatmap,
    weeklyJointLoad,
    weeklyTotals,
    correlations,
    alerts,
    hasData,
    summary,
  };
}
