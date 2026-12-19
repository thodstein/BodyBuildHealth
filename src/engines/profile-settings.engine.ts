/**
 * Profile Settings Engine — User preferences, daily metrics, goals.
 *
 * Manages:
 *  - Daily metrics (sleep, HRV, water, steps, weight)
 *  - Training preferences (days, session length, equipment)
 *  - Nutrition targets (kcal, protein, fat, carbs)
 *  - Recovery tracking (stress, soreness, energy)
 *  - Goal tracking with progress
 *
 * Stores in localStorage under 'he_profile_metrics'.
 *
 * @module profile-settings-engine
 */

import { getWeightLog, saveWeightLogSync, WEIGHT_LOG_KEY, type WeightEntry } from './profile-store';
import { parseLocalIsoDate } from '../core/local-date';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface DailyMetrics {
  date: string;
  sleepHours: number;
  sleepQuality: number; // 1-5
  restingHR: number;
  hrvMs: number;
  weightKg: number;
  waterLiters: number;
  steps: number;
  subjectiveEnergy: number; // 1-5
  subjectiveSoreness: number; // 1-5
  subjectiveStress: number; // 1-5
  notes: string;
}

export interface TrainingPreferences {
  daysPerWeek: number;
  sessionLengthMin: number;
  preferredTime: 'morning' | 'afternoon' | 'evening' | 'any';
  equipment: string[];
  gymType: 'home' | 'commercial' | 'both';
  focusAreas: string[];
  avoidExercises: string[];
}

export interface NutritionTargets {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  waterLiters: number;
  mealsPerDay: number;
  dietType: 'standard' | 'keto' | 'carnivore' | 'vegan' | 'intermittent_fasting' | 'flexible';
  fastingWindow?: number; // hours for IF
}

export interface BodyGoals {
  targetWeight: number;
  targetBodyFat: number;
  deadline: string; // ISO date
  rate: number; // kg/week
  startWeight: number;
  startBodyFat: number;
}

export interface MetricsHistory {
  dailyMetrics: DailyMetrics[];
  weeklyAverages: {
    sleep: number;
    hrv: number;
    weight: number;
    water: number;
    energy: number;
    soreness: number;
    stress: number;
  }[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Storage
// ═══════════════════════════════════════════════════════════════════════════

const METRICS_KEY = 'he_daily_metrics';

export function loadMetrics(): DailyMetrics[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(METRICS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((m) => m && typeof m === 'object') : [];
  } catch {
    return [];
  }
}

export function saveMetric(metric: DailyMetrics): DailyMetrics[] {
  const metrics = loadMetrics();
  const idx = metrics.findIndex((m) => m.date === metric.date);
  if (idx >= 0) metrics[idx] = metric;
  else metrics.push(metric);
  metrics.sort((a, b) => a.date.localeCompare(b.date));
  localStorage.setItem(METRICS_KEY, JSON.stringify(metrics.slice(-365)));
  return metrics;
}

/** Сегодня по ЛОКАЛЬНОМУ времени (YYYY-MM-DD) — как дневники Профиля (todayIso). */
export function todayLocalIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Честная пустая метрика: ничего не выдумываем (0 = «нет данных»). */
export function emptyDailyMetric(date: string): DailyMetrics {
  return {
    date,
    sleepHours: 0,
    sleepQuality: 0,
    restingHR: 0,
    hrvMs: 0,
    weightKg: 0,
    waterLiters: 0,
    steps: 0,
    subjectiveEnergy: 0,
    subjectiveSoreness: 0,
    subjectiveStress: 0,
    notes: '',
  };
}

export function getTodayMetric(): DailyMetrics {
  const today = todayLocalIso();
  const metrics = loadMetrics();
  const existing = metrics.find((m) => m.date === today);
  if (existing) return existing;
  // Без записи чек-ина подтягиваем только реальные данные дневников профиля
  // (вес/сон/пульс за сегодня); остальное остаётся 0, а не «7 ч / 80 кг / 5000 шагов».
  return pullFromProfileDiaries(emptyDailyMetric(today));
}

// ═══════════════════════════════════════════════════════════════════════════
// Analytics
// ═══════════════════════════════════════════════════════════════════════════

export function getMetricsHistory(): MetricsHistory {
  const metrics = loadMetrics();
  const weeklyAverages: MetricsHistory['weeklyAverages'] = [];

  // Group by week
  const weekMap = new Map<number, DailyMetrics[]>();
  for (const m of metrics) {
    const d = new Date(m.date);
    const weekNum = Math.floor(d.getTime() / (7 * 24 * 3600 * 1000));
    if (!weekMap.has(weekNum)) weekMap.set(weekNum, []);
    weekMap.get(weekNum)!.push(m);
  }

  for (const [, weekMetrics] of weekMap) {
    const n = weekMetrics.length;
    weeklyAverages.push({
      sleep: weekMetrics.reduce((s, m) => s + m.sleepHours, 0) / n,
      hrv: weekMetrics.reduce((s, m) => s + m.hrvMs, 0) / n,
      weight: weekMetrics.reduce((s, m) => s + m.weightKg, 0) / n,
      water: weekMetrics.reduce((s, m) => s + m.waterLiters, 0) / n,
      energy: weekMetrics.reduce((s, m) => s + m.subjectiveEnergy, 0) / n,
      soreness: weekMetrics.reduce((s, m) => s + m.subjectiveSoreness, 0) / n,
      stress: weekMetrics.reduce((s, m) => s + m.subjectiveStress, 0) / n,
    });
  }

  return { dailyMetrics: metrics, weeklyAverages };
}

/** 7-day rolling averages. Каждое поле усредняется только по реальным (ненулевым)
 *  значениям: нули из записей, где поле не заполнено, не занижают среднее. */
export function getRollingAverages(): { sleep: number; hrv: number; weight: number; water: number } {
  const metrics = loadMetrics().slice(-7);
  if (!metrics.length) return { sleep: 0, hrv: 0, weight: 0, water: 0 };
  const positive = (pick: (m: DailyMetrics) => number): number[] =>
    metrics.map(pick).filter((v) => Number.isFinite(v) && v > 0);
  const avg = (vals: number[]): number => (vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0);
  return {
    sleep: Math.round(avg(positive((m) => m.sleepHours)) * 10) / 10,
    hrv: Math.round(avg(positive((m) => m.hrvMs))),
    weight: Math.round(avg(positive((m) => m.weightKg)) * 10) / 10,
    water: Math.round(avg(positive((m) => m.waterLiters)) * 10) / 10,
  };
}

/** Номер локального календарного дня (без UTC-сдвига полуночи). */
function localDayNumber(iso: string): number | null {
  const local = parseLocalIsoDate(iso);
  if (local) return Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()) / 86400000;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 86400000) : null;
}

/** Weight trend (linear regression over N точек с реальным весом), кг/нед.
 *  X — реальные календарные дни от первой точки, поэтому разреженные даты
 *  (раз в 10 дней) не превращают −0.1 кг/день в −1 кг/день. */
export function computeWeightTrend(points: { date?: string; weightKg: number }[], days: number = 7): number {
  const valid = points
    .filter((m) => m && Number.isFinite(m.weightKg) && m.weightKg > 0)
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    .slice(-Math.max(1, days));
  if (valid.length < 3) return 0;

  const dayNums = valid.map((p) => localDayNumber(String(p.date || '')));
  const allDated = dayNums.every((d) => d !== null);
  const xs = allDated ? dayNums.map((d) => (d as number) - (dayNums[0] as number)) : valid.map((_, i) => i);
  const n = valid.length;
  let sumX = 0,
    sumY = 0,
    sumXY = 0,
    sumX2 = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i];
    const y = valid[i].weightKg;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumX2 += x * x;
  }

  const denom = n * sumX2 - sumX * sumX;
  if (!denom) return 0;
  const slope = (n * sumXY - sumX * sumY) / denom; // kg/day
  return Math.round(slope * 7 * 100) / 100; // kg/week
}

/** Weight trend (linear regression over N дней) */
export function weightTrend(days: number = 7): number {
  return computeWeightTrend(loadMetrics(), days);
}

/** Goal progress in % (0 — нет/некорректна цель или вес). */
export function goalProgress(currentWeight: number, goal: Pick<BodyGoals, 'startWeight' | 'targetWeight'>): number {
  if (!goal || !Number.isFinite(currentWeight) || currentWeight <= 0) return 0;
  const start = Number(goal.startWeight);
  const target = Number(goal.targetWeight);
  if (!Number.isFinite(start) || !Number.isFinite(target) || start <= 0 || target <= 0) return 0;
  const total = start - target;
  if (Math.abs(total) < 0.1) return 100;
  return Math.round(Math.min(100, Math.max(0, ((start - currentWeight) / total) * 100)));
}

export type GoalStartSource = 'explicit' | 'createdAt' | 'earliest' | 'none';

export interface GoalStartWeightInput {
  startWeight?: unknown;
  createdAt?: unknown;
  startedAt?: unknown;
}

export interface GoalStartWeight {
  startWeight: number;
  source: GoalStartSource;
}

/** ISO-день (YYYY-MM-DD) из даты/таймстампа цели; пустая строка, если дата невалидна. */
function goalIsoDay(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : '';
  }
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const prefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (prefix) return prefix[1];
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Стартовый вес для прогресса к цели:
 *  1) явный startWeight, сохранённый вместе с целью;
 *  2) createdAt/startedAt цели → первый вес на/после даты установки цели;
 *  3) иначе — самый ранний вес истории (честный fallback, без выдуманных чисел).
 * Некорректные/неположительные значения игнорируются; 0/none — если весов нет.
 */
export function resolveGoalStartWeight(
  goal: GoalStartWeightInput | null | undefined,
  weightSeries: { date?: string; weightKg: number }[],
): GoalStartWeight {
  const explicit = Number(goal?.startWeight);
  if (Number.isFinite(explicit) && explicit > 0) return { startWeight: explicit, source: 'explicit' };

  const valid = (Array.isArray(weightSeries) ? weightSeries : [])
    .filter((p) => p && Number.isFinite(p.weightKg) && p.weightKg > 0)
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  if (!valid.length) return { startWeight: 0, source: 'none' };

  const goalDay = goalIsoDay(goal?.createdAt ?? goal?.startedAt);
  if (goalDay) {
    const firstAfter = valid.find((p) => {
      const day = goalIsoDay(p.date);
      return !!day && day >= goalDay;
    });
    if (firstAfter) return { startWeight: firstAfter.weightKg, source: 'createdAt' };
  }
  return { startWeight: valid[0].weightKg, source: 'earliest' };
}

/** Estimated weeks to goal (0 — нет цели/веса). */
export function weeksToGoal(
  currentWeight: number,
  goal: Pick<BodyGoals, 'targetWeight'>,
  trendKgPerWeek: number,
): number {
  const target = Number(goal?.targetWeight);
  if (!Number.isFinite(currentWeight) || currentWeight <= 0 || !Number.isFinite(target) || target <= 0) return 0;
  const remaining = Math.abs(currentWeight - target);
  if (remaining < 0.05) return 0;
  const rate = Math.abs(trendKgPerWeek);
  // Тренд уходит от цели (или стоит на месте) — ETA не существует.
  if (rate > 0.05 && (target - currentWeight) * trendKgPerWeek <= 0) return 0;
  return Math.round(remaining / (rate > 0.05 ? rate : 0.3));
}

// ═══════════════════════════════════════════════════════════════════════════
// Quick daily check-in form data
// ═══════════════════════════════════════════════════════════════════════════

export function quickCheckin(data: Partial<DailyMetrics>): DailyMetrics {
  const today = getTodayMetric();
  const merged = { ...today, ...data, date: today.date };
  saveMetric(merged);
  return merged;
}

/** Get all-time stats. Дни считаются по уникальным датам; серия — в днях. */
export function getAllTimeStats(): {
  totalDays: number;
  bestSleep: number;
  bestHRV: number;
  lowestWeight: number;
  highestWeight: number;
  longestStreak: number;
} {
  const metrics = loadMetrics().filter((m) => typeof m.date === 'string' && !!m.date);
  if (!metrics.length)
    return { totalDays: 0, bestSleep: 0, bestHRV: 0, lowestWeight: 0, highestWeight: 0, longestStreak: 0 };

  const dates = Array.from(new Set(metrics.map((m) => m.date))).sort();
  let run = 1,
    longestStreak = 1;
  for (let i = 1; i < dates.length; i++) {
    const prev = Date.parse(dates[i - 1]);
    const curr = Date.parse(dates[i]);
    const diff = (curr - prev) / 86400000;
    if (Number.isFinite(diff) && diff > 0 && diff <= 1.1) run++;
    else {
      if (run > longestStreak) longestStreak = run;
      run = 1;
    }
  }
  if (run > longestStreak) longestStreak = run;

  const positive = (pick: (m: DailyMetrics) => number): number[] =>
    metrics.map(pick).filter((v) => Number.isFinite(v) && v > 0);
  const sleeps = positive((m) => m.sleepHours);
  const hrvs = positive((m) => m.hrvMs);
  const weights = positive((m) => m.weightKg);

  return {
    totalDays: dates.length,
    bestSleep: sleeps.length ? Math.max(...sleeps) : 0,
    bestHRV: hrvs.length ? Math.max(...hrvs) : 0,
    lowestWeight: weights.length ? Math.min(...weights) : 0,
    highestWeight: weights.length ? Math.max(...weights) : 0,
    longestStreak,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Синхронизация с дневниками профиля (Профиль → Дневники)
// Канонические ключи: he_weight_log (вес), he_sleep_diary (сон), he_bp_diary (пульс).
// Чек-ин пишет/читает ТЕ ЖЕ записи, что и модалки дневников Профиля — данные
// не дублируются и видны в обоих местах.
// ═══════════════════════════════════════════════════════════════════════════

const SLEEP_DIARY_KEY = 'he_sleep_diary';
const BP_DIARY_KEY = 'he_bp_diary';
const WEIGHT_ARCHIVE_KEY = 'he_weight_log_archive';

function readDiaryEntries<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Подтянуть сегодняшние значения из дневников профиля (вес/сон/пульс).
 *  Заполняет только те поля, для которых в дневниках есть запись на дату m.date. */
export function pullFromProfileDiaries(m: DailyMetrics): DailyMetrics {
  const merged = { ...m };
  try {
    const today = m.date;
    const weight = getWeightLog().find((e) => e.date === today);
    if (weight && weight.weight > 0) merged.weightKg = weight.weight;
    const sleep = readDiaryEntries<{ date: string; hours?: number; quality?: number }>(SLEEP_DIARY_KEY).find(
      (e) => e.date === today,
    );
    if (sleep && typeof sleep.hours === 'number' && sleep.hours > 0) merged.sleepHours = sleep.hours;
    if (sleep && typeof sleep.quality === 'number' && sleep.quality > 0) merged.sleepQuality = sleep.quality;
    const bp = readDiaryEntries<{ date: string; pulse?: number }>(BP_DIARY_KEY).find((e) => e.date === today);
    if (bp && typeof bp.pulse === 'number' && bp.pulse > 0) merged.restingHR = bp.pulse;
  } catch {
    /* ignore */
  }
  return merged;
}

/** Слить ИСТОРИЮ дневников профиля в чек-ин (he_daily_metrics) с честным исходом:
 *  ok=false при ошибке записи (quota/parse), created — число созданных записей. */
export function syncHistoryFromProfileDiariesChecked(): { ok: boolean; created: number } {
  try {
    const metrics = loadMetrics();
    const byDate = new Map(metrics.map((m) => [m.date, m]));
    const created = new Set<string>();
    const ensure = (date: string): DailyMetrics | null => {
      if (!date) return null;
      let m = byDate.get(date);
      if (!m) {
        // Новые записи из дневников: незаполненные поля — 0, а не выдуманные
        // «нормы» (они попадали в отчёты и статистику как введённые данные).
        m = emptyDailyMetric(date);
        byDate.set(date, m);
        created.add(date);
      }
      return m;
    };
    for (const w of getWeightLog()) {
      if (!(w.weight > 0)) continue;
      const m = ensure(w.date);
      if (m && created.has(w.date)) m.weightKg = w.weight;
    }
    for (const s of readDiaryEntries<{ date?: string; hours?: number; quality?: number }>(SLEEP_DIARY_KEY)) {
      const hasHours = typeof s.hours === 'number' && s.hours > 0;
      const hasQuality = typeof s.quality === 'number' && s.quality > 0;
      // Запись без измеряемых полей (заметка/пустой черновик) не должна
      // создавать нулевую строку he_daily_metrics и раздувать totalDays/streak.
      if (!hasHours && !hasQuality) continue;
      const m = ensure(s.date || '');
      if (m && created.has(s.date || '')) {
        if (hasHours) m.sleepHours = s.hours as number;
        if (hasQuality) m.sleepQuality = s.quality as number;
      }
    }
    for (const b of readDiaryEntries<{ date?: string; pulse?: number }>(BP_DIARY_KEY)) {
      if (!(typeof b.pulse === 'number' && b.pulse > 0)) continue;
      const m = ensure(b.date || '');
      if (m && created.has(b.date || '')) m.restingHR = b.pulse as number;
    }
    if (created.size > 0) {
      const merged = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-365);
      localStorage.setItem(METRICS_KEY, JSON.stringify(merged));
    }
    return { ok: true, created: created.size };
  } catch {
    return { ok: false, created: 0 };
  }
}

/** Слить ИСТОРИЮ дневников профиля в чек-ин (he_daily_metrics):
 *  для дат, которых нет в чек-ине, создаются записи с весом/сном/пульсом из дневников —
 *  тренды и статистика чек-ина начинают учитывать данные, введённые в Профиле.
 *  Существующие записи чек-ина не перезаписываются. Возвращает число созданных записей. */
export function syncHistoryFromProfileDiaries(): number {
  return syncHistoryFromProfileDiariesChecked().created;
}

/** Записать чек-ин в дневники профиля: вес → he_weight_log, сон → he_sleep_diary,
 *  пульс → he_bp_diary. Записи обновляются (upsert по дате), существующие поля
 *  (замеры/пробуждения/АД) сохраняются. Возвращает, какие дневники затронуты. */
export function pushToProfileDiaries(m: DailyMetrics): { weight: boolean; sleep: boolean; bp: boolean } {
  const out = { weight: false, sleep: false, bp: false };
  try {
    if (m.weightKg > 0) {
      const log = getWeightLog();
      const idx = log.findIndex((e) => e.date === m.date);
      const merged: WeightEntry = idx >= 0 ? { ...log[idx], weight: m.weightKg } : { date: m.date, weight: m.weightKg };
      saveWeightLogSync([...log.filter((_, i) => i !== idx), merged]);
      out.weight = true;
    }
    if (m.sleepHours > 0) {
      const diary = readDiaryEntries<{ date: string; hours?: number; quality?: number }>(SLEEP_DIARY_KEY);
      const idx = diary.findIndex((e) => e && e.date === m.date);
      const entry = { ...(idx >= 0 ? diary[idx] : {}), date: m.date, hours: m.sleepHours };
      if (m.sleepQuality > 0) entry.quality = m.sleepQuality;
      if (idx >= 0) diary[idx] = entry;
      else diary.push(entry);
      localStorage.setItem(SLEEP_DIARY_KEY, JSON.stringify(diary));
      out.sleep = true;
    }
    if (m.restingHR > 0) {
      const bp = readDiaryEntries<{ date: string; pulse?: number }>(BP_DIARY_KEY);
      const idx = bp.findIndex((e) => e && e.date === m.date);
      const entry = { ...(idx >= 0 ? bp[idx] : {}), date: m.date, pulse: m.restingHR };
      if (idx >= 0) bp[idx] = entry;
      else bp.push(entry);
      localStorage.setItem(BP_DIARY_KEY, JSON.stringify(bp));
      out.bp = true;
    }
  } catch {
    /* ignore */
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Честное (транзакционное) сохранение чек-ина
// ═══════════════════════════════════════════════════════════════════════════

export interface CheckinCommitResult {
  ok: boolean;
  metric: DailyMetrics;
  pushed: { weight: boolean; sleep: boolean; bp: boolean };
  error?: string;
  /** Откат после ошибки записи не удался: часть ключей осталась как есть. */
  rollbackFailed?: boolean;
}

export interface CheckinCommitOptions {
  syncToDiaries?: boolean;
  /** Дневниковые поля, реально изменённые пользователем. undefined — все непустые поля merged. */
  pushDiaryFields?: { weight?: boolean; sleep?: boolean; bp?: boolean };
}

function snapshotCheckinKeys(keys: string[]): Record<string, string | null> {
  const snap: Record<string, string | null> = {};
  for (const k of keys) {
    try {
      snap[k] = localStorage.getItem(k);
    } catch {
      snap[k] = null;
    }
  }
  return snap;
}

/** Откат к снимку. НИКОГДА не удаляет ключ, значение которого было в снимке:
 *  если восстановление не удалось (quota), оставляем хранилище как есть
 *  и возвращаем false, чтобы вызывающий мог сообщить о сбое отката. */
function restoreCheckinKeys(snap: Record<string, string | null>): boolean {
  let ok = true;
  for (const [k, v] of Object.entries(snap)) {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      ok = false;
    }
  }
  return ok;
}

/**
 * Сохранить чек-ин дня честно: quickCheckin (he_daily_metrics) + при
 * syncToDiaries=true pushToProfileDiaries (вес/сон/пульс в дневники).
 * При любой ошибке записи (quota) все затронутые ключи откатываются к снимку,
 * ok=false и error — UI не показывает успех и сохраняет введённые значения.
 */
export function commitQuickCheckin(data: Partial<DailyMetrics>, opts: CheckinCommitOptions = {}): CheckinCommitResult {
  const syncToDiaries = opts.syncToDiaries !== false;
  const before = getTodayMetric();
  const snap = snapshotCheckinKeys([METRICS_KEY, WEIGHT_LOG_KEY, WEIGHT_ARCHIVE_KEY, SLEEP_DIARY_KEY, BP_DIARY_KEY]);
  let merged: DailyMetrics;
  try {
    merged = quickCheckin(data);
  } catch {
    const restored = restoreCheckinKeys(snap);
    return {
      ok: false,
      metric: before,
      pushed: { weight: false, sleep: false, bp: false },
      rollbackFailed: !restored,
      error: restored
        ? 'Не удалось сохранить чек-ин: недостаточно места на устройстве'
        : 'Не удалось сохранить чек-ин: недостаточно места на устройстве; откат не удался',
    };
  }
  if (!syncToDiaries) {
    return { ok: true, metric: merged, pushed: { weight: false, sleep: false, bp: false } };
  }
  const sel = opts.pushDiaryFields;
  const toPush: DailyMetrics = sel
    ? {
        ...merged,
        weightKg: sel.weight ? merged.weightKg : 0,
        sleepHours: sel.sleep ? merged.sleepHours : 0,
        restingHR: sel.bp ? merged.restingHR : 0,
      }
    : merged;
  let pushed = { weight: false, sleep: false, bp: false };
  try {
    pushed = pushToProfileDiaries(toPush);
  } catch {
    pushed = { weight: false, sleep: false, bp: false };
  }
  const wantWeight = sel ? !!sel.weight : merged.weightKg > 0;
  const wantSleep = sel ? !!sel.sleep : merged.sleepHours > 0;
  const wantBp = sel ? !!sel.bp : merged.restingHR > 0;
  const failed =
    (wantWeight && merged.weightKg > 0 && !pushed.weight) ||
    (wantSleep && merged.sleepHours > 0 && !pushed.sleep) ||
    (wantBp && merged.restingHR > 0 && !pushed.bp);
  if (failed) {
    const restored = restoreCheckinKeys(snap);
    return {
      ok: false,
      metric: before,
      pushed: { weight: false, sleep: false, bp: false },
      rollbackFailed: !restored,
      error: restored
        ? 'Не удалось записать чек-ин в дневники: недостаточно места на устройстве'
        : 'Не удалось записать чек-ин в дневники: недостаточно места на устройстве; откат не удался',
    };
  }
  return { ok: true, metric: merged, pushed };
}
