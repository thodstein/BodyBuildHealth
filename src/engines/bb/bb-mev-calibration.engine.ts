/**
 * bb-mev-calibration.engine.ts — Personal MEV Finder (Epic A, план BB-AUTO-PROFESSIONAL-AUDIT).
 *
 * Протокол калибровки личного Minimum Effective Volume (RP-парадигма Israetel):
 *  - старт с популяционного MEV−2 на каждую мышцу;
 *  - каждую неделю +1 рабочий сет на мышцу, ПОКА сигнал восстановления не деградирует;
 *  - сигнал деградации: soreness ≥3/5 ИЛИ performance <3/5 (pump ≥3 считается нормой для роста);
 *  - при 2 подряд неделях деградации (или завершении всего мезо) — фиксируем MEV =
 *    сеты последней недели БЕЗ деградации;
 *  - результат переживает пересборку и используется buildBBVolumeTarget как оверрайд
 *    популяционной таблицы (внутри существующих капов, потолок MRV не растёт выше +30%).
 *
 * Капы НЕ меняются (см. план §3): калибровка — персонализация нижней границы
 * внутри sessionLimitsFor, не сдвиг потолка.
 */

import { getVolumeLandmarks, normMuscle, type MuscleVolumeLandmarks } from '../volume-landmarks.engine';

/** Сигнал недели калибровки (0-5 шкалы, как в RP-вопросах). */
export interface MEVSignal {
  /** Качество накачки/стимула: 0-5. 3+ = достаточный стимул (норма). */
  pump: number;
  /** Крепатура: 0-5. 2 = норма, 3+ = повышенная (сигнал деградации). */
  soreness: number;
  /** Относительная производительность к ожидаемой: 0-5. 3 = на уровне. <3 = падение. */
  performance: number;
}

/** Заполненная неделя калибровки. */
export interface MEVCalibrationWeek {
  weekNumber: number;
  signal: MEVSignal;
  completed: boolean;
}

export interface MEVCalibration {
  id: string;
  /** Уровень на момент старта (beginner/intermediate/advanced/enhanced). */
  level: string;
  startedAt: string;
  /** Стартовые сеты на мышцу = популяционный MEV − 2 (флор 2). */
  startSetsByMuscle: Record<string, number>;
  /** Недели протокола (по одной на неделю калибровочного мезо). */
  weeks: MEVCalibrationWeek[];
  resolvedAt?: string;
  /** Зафиксированный личный MEV на мышцу (после resolveMEVAfterCalibration). */
  userMevByMuscle?: Record<string, number>;
  /** Откалиброванные MAV/MRV (например, снижение MRV при высоком RIR≤1 без роста e1RM). */
  userMavByMuscle?: Record<string, number>;
  userMrvByMuscle?: Record<string, number>;
}

export const MEV_CALIBRATION_STORAGE_KEY = 'he_bb_mev_calibration';
const STORAGE_KEY = MEV_CALIBRATION_STORAGE_KEY;

function clamp01to5(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
}

/** Сигнал деградации (крепатура ≥3 ИЛИ производительность <3). */
export function mevSignalDegradation(sig: MEVSignal): boolean {
  const s = Number(sig?.soreness) >= 3 || Number(sig?.performance) < 3;
  return s;
}

/** Стартовые сеты = популяционный MEV − 2 (флор 2) на каждую каноническую мышцу уровня. */
export function startSetsForCalibration(level: string, muscles: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of muscles) {
    const canon = normMuscle(m);
    const lm = getVolumeLandmarks(level, canon);
    out[canon] = lm ? Math.max(2, lm.mev - 2) : 2;
  }
  return out;
}

/** Новый протокол калибровки. */
export function buildMEVCalibration(
  level: string,
  muscles: string[],
  startedAt = new Date().toISOString(),
): MEVCalibration {
  return {
    id: `mev-${Date.now()}`,
    level,
    startedAt,
    startSetsByMuscle: startSetsForCalibration(level, muscles),
    weeks: [],
  };
}

/** Добавить неделю протокола; при 2 подряд деградациях — авто-разрешение. */
export function recordMEVCalibrationWeek(cal: MEVCalibration, signal: MEVSignal, weekNumber?: number): MEVCalibration {
  const weekNo = weekNumber || cal.weeks.length + 1;
  const completed =
    !!signal &&
    (Number.isFinite(signal.pump) || Number.isFinite(signal.soreness) || Number.isFinite(signal.performance));
  const next: MEVCalibration = {
    ...cal,
    weeks: [
      ...cal.weeks,
      {
        weekNumber: weekNo,
        signal: completed
          ? {
              pump: clamp01to5(signal?.pump),
              soreness: clamp01to5(signal?.soreness),
              performance: clamp01to5(signal?.performance),
            }
          : { pump: 0, soreness: 0, performance: 0 },
        completed,
      },
    ],
  };
  // Две подряд недели деградации → авто-фиксация MEV.
  const w = next.weeks;
  if (w.length >= 2 && mevSignalDegradation(w[w.length - 1].signal) && mevSignalDegradation(w[w.length - 2].signal)) {
    return resolveMEVAfterCalibration(next);
  }
  return next;
}

/**
 * Разрешить протокол → userMevByMuscle.
 * MEV = сеты последней недели БЕЗ деградации (start + (k-1), где k — первая деградировавшая).
 * Если деградаций не было — MEV = start + число заполненных недель (каждая неделя = +1 сет).
 */
export function resolveMEVAfterCalibration(cal: MEVCalibration): MEVCalibration {
  const resolved: MEVCalibration = { ...cal, resolvedAt: new Date().toISOString(), userMevByMuscle: {} };
  const out: Record<string, number> = {};
  for (const [muscle, start] of Object.entries(cal.startSetsByMuscle)) {
    let mev = start;
    for (const wk of cal.weeks) {
      if (!wk.completed) break;
      if (mevSignalDegradation(wk.signal)) break; // MEV зафиксирован на прошлой неделе
      mev = mev + 1;
    }
    out[muscle] = mev;
  }
  resolved.userMevByMuscle = out;
  return resolved;
}

/** Флаг завершения калибровки. */
export function isMEVCalibrationComplete(cal: MEVCalibration | null | undefined): boolean {
  return !!cal && !!cal.resolvedAt && !!cal.userMevByMuscle;
}

/** Текущее состояние протокола (сколько недель заполнено / заполнено ли мезо). */
export function mevCalibrationProgress(cal: MEVCalibration | null | undefined): {
  weeksDone: number;
  resolved: boolean;
} {
  if (!cal) return { weeksDone: 0, resolved: false };
  return { weeksDone: cal.weeks.length, resolved: !!cal.resolvedAt };
}

/**
 * Персональные landmarks для мышцы из калибровки.
 * MEV — зафиксированный личный; MAV/MRV масштабируются сохранённым отношением таблицы,
 * но потолок MRV не растёт выше +30% популяционного (внутри капов, план §3).
 */
export function personalLandmarksFor(
  level: string,
  muscle: string,
  rotationDays: number,
  cal: MEVCalibration | null | undefined,
): MuscleVolumeLandmarks | null {
  if (!isMEVCalibrationComplete(cal)) return null;
  const canon = normMuscle(muscle);
  const userMev = cal?.userMevByMuscle?.[canon];
  if (!Number.isFinite(userMev) || !(userMev as number)) return null;
  const table = getVolumeLandmarks(level, canon);
  if (!table || table.mev <= 0) return null;
  const ratio = (userMev as number) / table.mev;
  const mev = Math.max(2, Math.round(userMev as number));
  const explicitMav = cal?.userMavByMuscle?.[canon];
  const explicitMrv = cal?.userMrvByMuscle?.[canon];
  const mav =
    Number.isFinite(explicitMav) && (explicitMav as number) > 0
      ? Math.max(mev + 1, Math.round(explicitMav as number))
      : Math.max(mev + 1, Math.round(table.mav * ratio));
  const mrv =
    Number.isFinite(explicitMrv) && (explicitMrv as number) > 0
      ? Math.max(mav + 1, Math.round(explicitMrv as number))
      : Math.max(mav + 1, Math.round(table.mrv * ratio));
  // Потолок: не выше +30% популяционного MRV (защита капов), сохраняем инвариант mev <= mav <= mrv.
  const cap = Math.round(table.mrv * 1.3);
  const mrvFinal = Math.min(cap, mrv);
  const mavFinal = Math.min(mav, mrvFinal);
  const mevFinal = Math.min(mev, mavFinal);
  const out: MuscleVolumeLandmarks = { mev: mevFinal, mav: mavFinal, mrv: mrvFinal };
  if (!rotationDays || rotationDays === 7) return out;
  const f = rotationDays / 7;
  return { mev: Math.round(mevFinal * f), mav: Math.round(mavFinal * f), mrv: Math.round(mrvFinal * f) };
}

/** Один калиброванный landmark: personal если есть, иначе популяционный. */
export function calibratedLandmarksFor(
  level: string,
  muscle: string,
  rotationDays: number,
  cal: MEVCalibration | null | undefined,
): MuscleVolumeLandmarks | null {
  const personal = personalLandmarksFor(level, muscle, rotationDays, cal);
  if (personal) return personal;
  const table = getVolumeLandmarks(level, muscle);
  if (!table) return null;
  if (!rotationDays || rotationDays === 7) return { ...table };
  const f = rotationDays / 7;
  return { mev: Math.round(table.mev * f), mav: Math.round(table.mav * f), mrv: Math.round(table.mrv * f) };
}

// ── Хранение ──────────────────────────────────────────────────────────────

function readJSONSafe<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

/** Сохранить протокол. */
export function saveMEVCalibration(cal: MEVCalibration): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cal));
  } catch {
    /* quota — молча, не критично */
  }
}

/** Загрузить протокол (null — нет). */
export function loadMEVCalibration(): MEVCalibration | null {
  const raw = readJSONSafe<MEVCalibration | null>(STORAGE_KEY, null);
  if (!raw || typeof raw.startSetsByMuscle !== 'object') return null;
  return raw;
}

/** Сбросить протокол. */
export function clearMEVCalibration(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* noop */
  }
}

/** Получить все мышцы уровня (для визарда старта калибровки). */
export function allCalibrationMuscles(_level: string): string[] {
  return ['chest', 'back', 'quads', 'hamstrings', 'shoulders', 'biceps', 'triceps', 'glutes', 'calves', 'abs'];
}

export interface DiaryVolumeInferenceResult {
  adjustedLandmarks: Record<string, { mev: number; mav: number; mrv: number }>;
  confidence: 'low' | 'medium' | 'high';
  notes: string[];
  suggestedCalibration: MEVCalibration;
  /** Сколько тренировок реально попало в окно инференса (свежие); 0 — дневник пуст/устарел. */
  recentSessionsAnalyzed: number;
}

/**
 * Автообучение личных объёмных ориентиров (MEV/MAV/MRV) по дневнику тренировок
 * за последние weeksWindow недель: оценивает выполненный недельный объём по мышцам,
 * частоту RIR <= 1 (признак перегрузки/околоотказа) и прирост e1RM.
 */
export function inferPersonalVolumeFromDiary(
  sessions: Array<{
    date?: string;
    exercises?: Array<{
      muscle?: string;
      muscleGroup?: string;
      sets?: Array<{ weightKg?: number; weight?: number; reps?: number; rir?: number }>;
    }>;
  }>,
  weeksWindow = 8,
  level: string = 'intermediate',
): DiaryVolumeInferenceResult {
  const safeWindow = Math.max(1, Math.min(16, Math.round(weeksWindow || 8)));
  const cutoffMs = Date.now() - safeWindow * 7 * 86400 * 1000;
  const recent = (Array.isArray(sessions) ? sessions : []).filter((s) => {
    if (!s || !Array.isArray(s.exercises)) return false;
    if (!s.date) return true;
    const ms = Date.parse(String(s.date).slice(0, 10));
    return !Number.isFinite(ms) || ms >= cutoffMs;
  });

  const muscleWeekSets = new Map<string, number>();
  const exerciseEarlyE1rm = new Map<string, number>();
  const exerciseLateE1rm = new Map<string, number>();
  const muscleRirLow = new Map<string, number>();
  const muscleRirTotal = new Map<string, number>();

  const ordered = [...recent].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const halfIdx = ordered.length >= 2 ? Math.floor(ordered.length / 2) : -1;

  ordered.forEach((sess, idx) => {
    for (const ex of sess.exercises || []) {
      const canon = normMuscle(String((ex as any).muscle || ex.muscleGroup || ''));
      if (!canon) continue;
      const setsArr = Array.isArray(ex.sets) ? ex.sets : [];
      if (setsArr.length === 0) continue;
      muscleWeekSets.set(canon, (muscleWeekSets.get(canon) || 0) + setsArr.length);
      const exKey = `${canon}::${String((ex as any).exerciseId || (ex as any).name || (ex as any).exerciseName || canon)
        .toLowerCase()
        .trim()}`;
      for (const st of setsArr) {
        const w = Number(st?.weightKg ?? (st as any)?.weight ?? 0);
        const r = Number(st?.reps ?? 0);
        const rir = Number(st?.rir);
        const isRirMissing = (st as any)?.rirMissing === true;
        if (w > 0 && r > 0 && halfIdx > 0) {
          const e1rm = w * (1 + r / 30);
          const targetMap = idx < halfIdx ? exerciseEarlyE1rm : exerciseLateE1rm;
          if (e1rm > (targetMap.get(exKey) || 0)) targetMap.set(exKey, e1rm);
        }
        if (!isRirMissing && Number.isFinite(rir) && rir >= 0 && rir <= 6) {
          muscleRirTotal.set(canon, (muscleRirTotal.get(canon) || 0) + 1);
          if (rir <= 1) muscleRirLow.set(canon, (muscleRirLow.get(canon) || 0) + 1);
        }
      }
    }
  });

  // Сравниваем e1RM ТОЛЬКО внутри одного и того же упражнения (без сравнения жима ногами против выпадов).
  const gainsByMuscle = new Map<string, number[]>();
  for (const [exKey, earlyVal] of exerciseEarlyE1rm.entries()) {
    const lateVal = exerciseLateE1rm.get(exKey);
    if (earlyVal > 0 && lateVal && lateVal > 0) {
      const m = exKey.split('::')[0];
      const gain = (lateVal - earlyVal) / earlyVal;
      const arr = gainsByMuscle.get(m) || [];
      arr.push(gain);
      gainsByMuscle.set(m, arr);
    }
  }

  const parsedDates = ordered
    .map((s) => (s.date ? Date.parse(String(s.date).slice(0, 10)) : NaN))
    .filter((ms) => Number.isFinite(ms));
  const spanDays =
    parsedDates.length >= 2
      ? Math.max(1, Math.round((Math.max(...parsedDates) - Math.min(...parsedDates)) / 86400000) + 1)
      : 0;
  const weeksObserved =
    spanDays > 0
      ? Math.max(1, Math.min(safeWindow, Math.ceil(spanDays / 7)))
      : Math.max(1, Math.min(safeWindow, Math.ceil(ordered.length / 3) || 1));

  const adjustedLandmarks: Record<string, { mev: number; mav: number; mrv: number }> = {};
  const userMevByMuscle: Record<string, number> = {};
  const userMavByMuscle: Record<string, number> = {};
  const userMrvByMuscle: Record<string, number> = {};
  const notes: string[] = [];

  for (const m of allCalibrationMuscles(level)) {
    const base = getVolumeLandmarks(level, m) || { mev: 6, mav: 12, mrv: 18 };
    const totalSets = muscleWeekSets.get(m) || 0;
    const weeklyAvg = totalSets / weeksObserved;
    const lowRirShare =
      (muscleRirTotal.get(m) || 0) > 0 ? (muscleRirLow.get(m) || 0) / (muscleRirTotal.get(m) || 1) : 0;
    const gains = gainsByMuscle.get(m) || [];
    const sortedGains = [...gains].sort((a, b) => a - b);
    const e1rmGain = sortedGains.length > 0 ? sortedGains[Math.floor(sortedGains.length / 2)] : 0;

    let mev = base.mev;
    let mav = base.mav;
    let mrv = base.mrv;

    if (totalSets >= 6) {
      if (e1rmGain >= 0.03 && weeklyAvg <= base.mav) {
        mev = Math.max(2, Math.min(base.mav - 2, Math.round(weeklyAvg * 0.75)));
        mav = Math.max(mev + 2, Math.round((base.mav + weeklyAvg) / 2));
        notes.push(
          `${m}: прогресс e1RM +${Math.round(e1rmGain * 100)}% при ~${weeklyAvg.toFixed(1)} сет/нед → MEV=${mev}`,
        );
      } else if (lowRirShare > 0.5 && e1rmGain <= 0) {
        mrv = Math.max(base.mev + 2, Math.round(base.mrv * 0.85));
        mav = Math.min(mrv - 1, base.mav);
        notes.push(`${m}: частый отказ (RIR≤1) без роста e1RM → потолок MRV снижен до ${mrv}`);
      } else if (weeklyAvg > base.mav && e1rmGain >= 0) {
        mav = Math.min(Math.round(base.mrv * 1.15), Math.round(weeklyAvg));
        mrv = Math.min(Math.round(base.mrv * 1.25), Math.max(base.mrv, mav + 2));
      }
    }
    const clampedMrv = Math.min(Math.round(base.mrv * 1.3), Math.max(mev + 2, mrv));
    const clampedMav = Math.max(mev + 1, Math.min(clampedMrv - 1, mav));
    const clampedMev = Math.max(2, Math.min(clampedMav - 1, mev));
    adjustedLandmarks[m] = { mev: clampedMev, mav: clampedMav, mrv: clampedMrv };
    userMevByMuscle[m] = clampedMev;
    userMavByMuscle[m] = clampedMav;
    userMrvByMuscle[m] = clampedMrv;
  }

  const confidence: 'low' | 'medium' | 'high' = ordered.length >= 12 ? 'high' : ordered.length >= 5 ? 'medium' : 'low';
  if (notes.length === 0) {
    notes.push(
      ordered.length === 0
        ? 'Дневник пуст — использованы популяционные ориентиры уровня.'
        : `Проанализировано ${ordered.length} тренировок: серьёзных отклонений от базовых норм не выявлено.`,
    );
  }

  return {
    adjustedLandmarks,
    confidence,
    notes,
    recentSessionsAnalyzed: ordered.length,
    suggestedCalibration: {
      id: `diary-mev-${Date.now()}`,
      level,
      startedAt: new Date().toISOString(),
      startSetsByMuscle: userMevByMuscle,
      weeks: [],
      resolvedAt: new Date().toISOString(),
      userMevByMuscle,
      userMavByMuscle,
      userMrvByMuscle,
    },
  };
}

export interface MesocycleAutoCalibrationResult extends DiaryVolumeInferenceResult {
  mesocyclesAnalyzed: number;
  persisted: boolean;
}

/**
 * Кросс-мезоцикловая авто-калибровка MEV/MAV/MRV по завершённым мезоциклам
 * (разбивает хронологию дневника на 4-недельные окна, сравнивает переносимый
 * объём, долю RIR≤1 и динамику e1RM между ранними и поздними мезоциклами).
 */
export function calibrateFromCompletedMesocycles(
  sessions: Array<{
    date?: string;
    exercises?: Array<{
      id?: string;
      exerciseId?: string;
      name?: string;
      exerciseName?: string;
      muscle?: string;
      muscleGroup?: string;
      sets?: Array<{ weightKg?: number; weight?: number; reps?: number; rir?: number; rirMissing?: boolean }>;
    }>;
  }>,
  level: string = 'intermediate',
  opts?: { minWeeks?: number; persist?: boolean },
): MesocycleAutoCalibrationResult {
  const minWeeks = Math.max(4, Math.min(24, Math.round(opts?.minWeeks ?? 8)));
  const allOrdered = (Array.isArray(sessions) ? sessions : [])
    .filter((s) => s && Array.isArray(s.exercises) && s.exercises.length > 0)
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  // «Свежесть» определяется без оглядки на всю историю: только последние 16 недель от now.
  // Устаревшие записи не влияют на окно инференса и метрики.
  const nowMs = Date.now();
  const MAX_WINDOW_MS = 16 * 7 * 86400000;
  const fresh = allOrdered.filter((s) => {
    if (!s.date) return true;
    const ms = Date.parse(String(s.date).slice(0, 10));
    return !Number.isFinite(ms) || ms >= nowMs - MAX_WINDOW_MS;
  });
  // Окно инференса по свежему спану (minWeeks..16 недель), затем ordered — строго внутри окна.
  const freshParsed = fresh
    .map((s) => (s.date ? Date.parse(String(s.date).slice(0, 10)) : NaN))
    .filter(Number.isFinite);
  const freshSpanDays =
    freshParsed.length >= 2
      ? Math.max(1, Math.round((Math.max(...freshParsed) - Math.min(...freshParsed)) / 86400000) + 1)
      : 0;
  const freshSpanWeeks =
    freshSpanDays > 0 ? Math.max(1, Math.ceil(freshSpanDays / 7)) : Math.max(1, Math.ceil(fresh.length / 3));
  const rawWindowWeeks = Math.max(minWeeks, Math.min(24, freshSpanWeeks));
  const safeWindowWeeks = Math.max(1, Math.min(16, Math.round(rawWindowWeeks || 8)));
  const cutoffMs = nowMs - safeWindowWeeks * 7 * 86400000;
  // Свежие сессии в окне инференса: по ним считаются span/мезоциклы/кросс-мезо/confidence/persist.
  const ordered = allOrdered.filter((s) => {
    if (!s.date) return true;
    const ms = Date.parse(String(s.date).slice(0, 10));
    return !Number.isFinite(ms) || ms >= cutoffMs;
  });

  const parsedMs = ordered.map((s) => (s.date ? Date.parse(String(s.date).slice(0, 10)) : NaN)).filter(Number.isFinite);
  const spanDays =
    parsedMs.length >= 2 ? Math.max(1, Math.round((Math.max(...parsedMs) - Math.min(...parsedMs)) / 86400000) + 1) : 0;
  const spanWeeks = spanDays > 0 ? Math.max(1, Math.ceil(spanDays / 7)) : Math.max(1, Math.ceil(ordered.length / 3));
  const mesocyclesAnalyzed =
    ordered.length < 4 ? 0 : Math.max(1, Math.floor(Math.max(spanWeeks, Math.ceil(ordered.length / 3)) / 4));

  // Передаём уже клампнутое окно: внутренний cutoff inferPersonalVolumeFromDiary совпадает с внешним,
  // поэтому recentSessionsAnalyzed === ordered.length.
  const baseInference = inferPersonalVolumeFromDiary(ordered, safeWindowWeeks, level);

  // Кросс-мезо тренд: сравниваем 1-й блок (ранний) с последним блоком при >= 2 мезоциклах.
  const refinedLandmarks: Record<string, { mev: number; mav: number; mrv: number }> = {
    ...baseInference.adjustedLandmarks,
  };
  const notes = [...baseInference.notes];

  if (mesocyclesAnalyzed >= 2 && ordered.length >= 8) {
    const splitAt = Math.floor(ordered.length / 2);
    // Оба среза — с тем же окном, что и у ordered: иначе cutoff от now отсекает ранний срез целиком
    // (сравнение шло бы с популяцией, а не с ранним мезоциклом); weeksObserved считается от спана среза.
    const earlyInf = inferPersonalVolumeFromDiary(ordered.slice(0, splitAt), safeWindowWeeks, level);
    const lateInf = inferPersonalVolumeFromDiary(ordered.slice(splitAt), safeWindowWeeks, level);

    for (const m of allCalibrationMuscles(level)) {
      const base = getVolumeLandmarks(level, m) || { mev: 6, mav: 12, mrv: 18 };
      const cur = refinedLandmarks[m] || { ...base };
      const early = earlyInf.adjustedLandmarks[m] || base;
      const late = lateInf.adjustedLandmarks[m] || base;

      let mev = cur.mev;
      let mav = cur.mav;
      let mrv = cur.mrv;

      // Если во 2-м мезо вырос переносимый MAV при сохранении контроля -> мягко поднимаем MAV/MRV.
      if (late.mav > early.mav && late.mrv >= early.mrv) {
        mav = Math.round((cur.mav + late.mav) / 2);
        mrv = Math.max(mav + 2, Math.round((cur.mrv + late.mrv) / 2));
        notes.push(`${m}: кросс-мезо прогрессия (${mesocyclesAnalyzed} мезо) → MAV=${mav}, MRV=${mrv}`);
      } else if (late.mrv < early.mrv) {
        // Системная усталость во 2-м мезо -> сдвигаем MRV вниз и MEV на безопасный уровень.
        mrv = Math.max(base.mev + 2, Math.min(cur.mrv, late.mrv));
        mav = Math.min(mrv - 1, Math.round((cur.mav + late.mav) / 2));
        notes.push(`${m}: кросс-мезо усталость → потолок MRV скорректирован до ${mrv}`);
      }

      const maxCap = Math.round(base.mrv * 1.3);
      const clampedMrv = Math.min(maxCap, Math.max(4, mrv));
      const clampedMav = Math.max(3, Math.min(clampedMrv - 1, mav));
      const clampedMev = Math.max(2, Math.min(clampedMav - 1, mev));
      refinedLandmarks[m] = { mev: clampedMev, mav: clampedMav, mrv: clampedMrv };
      baseInference.suggestedCalibration.userMevByMuscle![m] = clampedMev;
      baseInference.suggestedCalibration.userMavByMuscle![m] = clampedMav;
      baseInference.suggestedCalibration.userMrvByMuscle![m] = clampedMrv;
    }
  }

  const confidence: 'low' | 'medium' | 'high' =
    mesocyclesAnalyzed >= 2 && ordered.length >= 12
      ? 'high'
      : baseInference.confidence === 'high' || ordered.length >= 6
        ? 'medium'
        : 'low';

  let persisted = false;
  if (opts?.persist && confidence !== 'low') {
    saveMEVCalibration(baseInference.suggestedCalibration);
    persisted = true;
  }

  return {
    adjustedLandmarks: refinedLandmarks,
    confidence,
    notes,
    suggestedCalibration: baseInference.suggestedCalibration,
    mesocyclesAnalyzed,
    persisted,
    recentSessionsAnalyzed: baseInference.recentSessionsAnalyzed,
  };
}
