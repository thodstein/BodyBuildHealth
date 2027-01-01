/**
 * health-neuro.engine.ts — B8 «Нейро и психика» студии «Здоровье»
 * (Training Ledger v2, волна 23 / HS-2).
 *
 * Агрегация нейро-раздела дневника здоровья (`he_health_diary` → `entry.neuro`):
 * дни с записями, средний/максимальный балл 0–10, последняя дата, число дней
 * с записями за последние 7 дней, топ симптомов и тренд «последние 7 дней с
 * записями vs предыдущие 7». Это наблюдение по дневнику, не диагноз.
 *
 * Ключи и русские подписи симптомов синхронизированы с `NEURO_SYMPTOMS`
 * (`src/ui/screens/ProfileScreen_v2/diary-modals.tsx`):
 *   anxiety, insomnia, mood_swings, irritability, headache, low_libido,
 *   fatigue, concentration, depression, sweating.
 * Неизвестный ключ не отбрасывается и не переименовывается — показывается как есть.
 *
 * Правила расчёта (покрыты тестами):
 *  • Окно наблюдения: последние `days` календарных дней включительно (по умолчанию
 *    30, кламп 1..365, локальная «сегодня» из `opts.now`).
 *  • День с нейро-записью = запись в окне, где `entry.neuro` — объект с числовым
 *    `totalScore` (балл клампится 0..10). `totalScore: 0` — валидная запись и
 *    учитывается в среднем (как и в дневнике боли).
 *  • Несколько записей на одну дату: берётся запись с самым свежим `updatedAt`
 *    (при равенстве — последняя во входном массиве), день считается один раз.
 *  • `avgScore` — среднее по дням с записями (round1); `maxScore` — максимум;
 *    при отсутствии записей оба `null`. `lastDate` — последняя дата записи в окне.
 *  • `recent7` — число дней с нейро-записями за последние 7 календарных дней
 *    (сегодня − 6 … сегодня; внутри окна).
 *  • Тренд: средний балл последних 7 дней с записями (сегодня − 6 … сегодня) против
 *    предыдущих 7 (сегодня − 13 … сегодня − 7). Если в любом из окон меньше 2 точек
 *    — `'nodata'`; иначе разница ≥ +0.5 → `'up'` (симптомы усиливаются),
 *    ≤ −0.5 → `'down'`, иначе `'stable'`.
 *  • `topSymptoms` — по дням с отмеченным `true` симптомом; `count` — число дней,
 *    `daysPct` — доля от `daysWithNeuro` в процентах (целое, Math.round).
 *    Сортировка: по числу дней, затем по ключу.
 *
 * Чистый модуль: без React/localStorage/сети.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import type { UnifiedHealthEntry } from '../health-diary.engine';

/** Русские подписи нейро-симптомов (синхронизировано с NEURO_SYMPTOMS). */
export const NEURO_SYMPTOM_LABELS: Record<string, string> = {
  anxiety: 'Тревожность',
  insomnia: 'Бессонница',
  mood_swings: 'Перепады настроения',
  irritability: 'Раздражительность',
  headache: 'Головная боль',
  low_libido: 'Снижение либидо',
  fatigue: 'Усталость',
  concentration: 'Трудности с концентрацией',
  depression: 'Подавленное настроение',
  sweating: 'Потливание',
};

/** Осторожная формулировка для UI: наблюдение по дневнику, не диагноз. */
export const HEALTH_NEURO_DISCLAIMER =
  'Наблюдение по дневнику, не диагноз. При стойких или тяжёлых симптомах обратитесь к врачу.';

export const NEURO_DEFAULT_DAYS = 30;
export const NEURO_MAX_DAYS = 365;
/** Порог изменения среднего балла (в любую сторону) для тренда 7 vs 7. */
export const NEURO_TREND_DELTA = 0.5;

export type NeuroTrend = 'up' | 'down' | 'stable' | 'nodata';

export const NEURO_TREND_LABELS: Record<NeuroTrend, string> = {
  up: 'растёт',
  down: 'снижается',
  stable: 'стабильно',
  nodata: 'мало данных',
};

export interface NeuroSymptomRow {
  key: string;
  label: string;
  count: number;
  daysPct: number;
}

export interface NeuroSummary {
  windowDays: number;
  daysWithNeuro: number;
  avgScore: number | null;
  maxScore: number | null;
  lastDate: string | null;
  /** Число дней с нейро-записями за последние 7 календарных дней. */
  recent7: number;
  topSymptoms: NeuroSymptomRow[];
  trend: NeuroTrend;
}

export interface NeuroSummaryOptions {
  /** Окно наблюдения в днях; невалидное/≤0 → 30, кламп 1..365. */
  days?: number;
  /** Точка отсчёта «сегодня» (для детерминированных тестов). */
  now?: Date;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function resolveWindowDays(days?: number): number {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return NEURO_DEFAULT_DAYS;
  return Math.min(NEURO_MAX_DAYS, Math.max(1, Math.floor(n)));
}

interface NeuroDayRecord {
  date: string;
  score: number;
  symptoms: Record<string, boolean>;
  updatedAt: string;
}

/**
 * Сводка нейро-раздела дневника за окно. Чистая функция: не читает storage.
 */
export function buildNeuroSummary(
  entries: UnifiedHealthEntry[] | null | undefined,
  opts: NeuroSummaryOptions = {},
): NeuroSummary {
  const safeOpts = opts && typeof opts === 'object' ? opts : {};
  const windowDays = resolveWindowDays(safeOpts.days);
  const now = safeOpts.now instanceof Date && Number.isFinite(safeOpts.now.getTime()) ? safeOpts.now : new Date();
  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -(windowDays - 1));

  const byDate = new Map<string, NeuroDayRecord>();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e) continue;
    const rawDate = typeof e.date === 'string' ? e.date.slice(0, 10) : '';
    if (!rawDate || !isIsoDate(rawDate) || rawDate < from || rawDate > today) continue;
    const neuro = e.neuro;
    if (!neuro || typeof neuro !== 'object') continue;
    const scoreRaw = Number(neuro.totalScore);
    if (!Number.isFinite(scoreRaw)) continue;
    const score = round1(Math.max(0, Math.min(10, scoreRaw)));

    const symptoms: Record<string, boolean> = {};
    if (neuro.symptoms && typeof neuro.symptoms === 'object') {
      for (const [rawKey, value] of Object.entries(neuro.symptoms)) {
        const key = String(rawKey || '').trim();
        if (key) symptoms[key] = value === true;
      }
    }
    const updatedAt = typeof e.updatedAt === 'string' ? e.updatedAt : '';
    const prev = byDate.get(rawDate);
    if (!prev || updatedAt >= prev.updatedAt) {
      byDate.set(rawDate, { date: rawDate, score, symptoms, updatedAt });
    }
  }

  const dates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
  const daysWithNeuro = dates.length;
  const records = dates.map((date) => byDate.get(date)!);

  let sum = 0;
  let max = 0;
  for (const rec of records) {
    sum += rec.score;
    if (rec.score > max) max = rec.score;
  }
  const avgScore = daysWithNeuro > 0 ? round1(sum / daysWithNeuro) : null;
  const maxScore = daysWithNeuro > 0 ? round1(max) : null;
  const lastDate = daysWithNeuro > 0 ? dates[dates.length - 1] : null;

  const recent7From = shiftIsoDate(today, -6);
  const recent7 = dates.filter((d) => d >= recent7From && d <= today).length;

  // Тренд: последние 7 дней с записями vs предыдущие 7.
  const prevFrom = shiftIsoDate(today, -13);
  const prevTo = shiftIsoDate(today, -7);
  const recentScores = records.filter((r) => r.date >= recent7From && r.date <= today).map((r) => r.score);
  const prevScores = records.filter((r) => r.date >= prevFrom && r.date <= prevTo).map((r) => r.score);
  let trend: NeuroTrend = 'nodata';
  if (recentScores.length >= 2 && prevScores.length >= 2) {
    const recentAvg = recentScores.reduce((s, v) => s + v, 0) / recentScores.length;
    const prevAvg = prevScores.reduce((s, v) => s + v, 0) / prevScores.length;
    const diff = Math.round((recentAvg - prevAvg) * 100) / 100;
    if (diff >= NEURO_TREND_DELTA) trend = 'up';
    else if (diff <= -NEURO_TREND_DELTA) trend = 'down';
    else trend = 'stable';
  }

  const counts = new Map<string, number>();
  for (const rec of records) {
    for (const [key, on] of Object.entries(rec.symptoms)) {
      if (on) counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  const topSymptoms: NeuroSymptomRow[] = [...counts.entries()]
    .map(([key, count]) => ({
      key,
      label: NEURO_SYMPTOM_LABELS[key] || key,
      count,
      daysPct: daysWithNeuro > 0 ? Math.round((count / daysWithNeuro) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

  return {
    windowDays,
    daysWithNeuro,
    avgScore,
    maxScore,
    lastDate,
    recent7,
    topSymptoms,
    trend,
  };
}
