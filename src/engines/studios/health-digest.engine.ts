/**
 * health-digest.engine.ts — P6 «Дайджест недели» студии «Здоровье» (HS-волна 23).
 *
 * Сводка за последние 7 дней по живым данным: индекс здоровья и его дельта к
 * прошлому недельному снимку, лента изменений (`health-watch`), боль/симптомы
 * из дневника, новые анализы и просрочки профилактики (`prevention-due`).
 * Все строки «главное за неделю» и «что дальше» строятся только из реальных
 * событий/счётчиков — без выдуманных чисел и рекомендаций.
 *
 * Чистая `buildWeeklyDigest(input, now?)` отделена от чтения localStorage
 * (`readWeeklyDigest`). Недельный снимок индекса хранится в `he_health_digest_v1`
 * (ключ недели — понедельник локальной недели, до 12 последних снимков).
 * Если данных нет совсем (ни записей дневника, ни анализов, ни снимка индекса) —
 * `empty: true`, и UI показывает EmptyState.
 */
import type { LabPoint } from '../../core/types';
import type { LabCompositeResult } from '../lab-analysis.engine';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../health-diary.engine';
import { getLabDiary } from '../lab-diary.engine';
import { getProfile } from '../../core/profile-manager';
import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';
import { RU_DAYS, ruCount } from '../ru-plural';
import { buildHealthWatch, type HealthWatchEvent } from './health-watch.engine';
import { buildPreventionPlan, summarizePrevention, type PreventionItem } from './prevention-due.engine';
import { computeProfileHealthScore } from './health-pulse.engine';

export const HEALTH_DIGEST_SNAPSHOT_KEY = 'he_health_digest_v1';
const SNAPSHOT_CAP = 12;

export interface HealthDigestSnapshot {
  /** Понедельник календарной недели (YYYY-MM-DD), к которой относится снимок. */
  week: string;
  /** Индекс здоровья 0–100 на момент снимка. */
  score: number;
}

interface DigestSnapshotStore {
  version: 1;
  snapshots: HealthDigestSnapshot[];
}

export interface HealthDigestInput {
  now?: Date;
  /** Текущий индекс здоровья 0–100; null — нет данных для расчёта. */
  scoreNow?: number | null;
  /** Индекс из прошлого недельного снимка; null — прошлого снимка нет. */
  scorePrev?: number | null;
  entries?: UnifiedHealthEntry[] | null;
  labs?: LabPoint[] | null;
  labAnalysis?: LabCompositeResult | null;
  /** Готовый план профилактики; если не передан — строится из labs/phase. */
  prevention?: PreventionItem[] | null;
  /** Фаза профиля (для buildPreventionPlan, если prevention не передан). */
  phase?: string | null;
}

export interface WeeklyDigest {
  /** Начало окна дайджеста (7 дней назад). */
  weekFrom: string;
  /** Конец окна — сегодня. */
  weekTo: string;
  scoreNow: number | null;
  scoreDelta: number | null;
  watchCount: number;
  watchHigh: number;
  painAvg7: number | null;
  painAvgPrev: number | null;
  symptoms7: number;
  labsNew: number;
  preventionOverdue: number;
  doneHighlights: string[];
  nextSteps: string[];
  /** Данных нет совсем (ни дневника, ни анализов, ни снимка индекса). */
  empty: boolean;
}

export interface WeeklyDigestReadOptions {
  /** Живые анализы из `useDataLink().labs`; если пусто — берётся зеркало he_lab_diary. */
  labs?: LabPoint[] | null;
  labAnalysis?: LabCompositeResult | null;
}

function validDate(d: Date | undefined | null): Date | null {
  return d instanceof Date && Number.isFinite(d.getTime()) ? d : null;
}

function resolveNow(a?: Date | null, b?: Date | null): Date {
  return validDate(a) || validDate(b) || new Date();
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function finiteNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function dayOf(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.slice(0, 10) : '';
  return isIsoDate(s) ? s : '';
}

function cleanLabs(labs: LabPoint[] | null | undefined): LabPoint[] {
  const out: LabPoint[] = [];
  for (const p of Array.isArray(labs) ? labs : []) {
    if (!p || p.archived === true) continue;
    const code = typeof p.code === 'string' ? p.code.trim() : '';
    const date = dayOf(p.date);
    if (!code || !date || !Number.isFinite(Number(p.value))) continue;
    out.push(p);
  }
  return out;
}

/**
 * Чистая сборка недельного дайджеста. `now` (второй аргумент) приоритетнее
 * `input.now`. Ничего не пишет в localStorage.
 */
export function buildWeeklyDigest(input: HealthDigestInput = {}, now?: Date): WeeklyDigest {
  const data = input && typeof input === 'object' ? input : {};
  const nowDate = resolveNow(now, data.now);
  const today = localIsoDate(nowDate);
  const weekFrom = shiftIsoDate(today, -6);
  const prevFrom = shiftIsoDate(today, -13);
  const prevTo = shiftIsoDate(today, -7);

  const entries = Array.isArray(data.entries) ? data.entries.filter((e) => e && typeof e.date === 'string') : [];
  const labsAll = cleanLabs(data.labs);
  const labAnalysis = data.labAnalysis ?? null;

  let painSum7 = 0;
  let painN7 = 0;
  let painSumPrev = 0;
  let painNPrev = 0;
  let symptoms7 = 0;
  const diaryDaySet = new Set<string>();
  const painDaySet = new Set<string>();

  for (const e of entries) {
    const d = dayOf(e.date);
    if (!d || d > today) continue;
    if (d >= weekFrom) {
      diaryDaySet.add(d);
      if (e.pain && Number.isFinite(Number(e.pain.totalScore))) {
        painSum7 += Number(e.pain.totalScore);
        painN7 += 1;
        painDaySet.add(d);
      }
      if (Array.isArray(e.symptoms)) symptoms7 += e.symptoms.length;
    } else if (d >= prevFrom && d <= prevTo) {
      if (e.pain && Number.isFinite(Number(e.pain.totalScore))) {
        painSumPrev += Number(e.pain.totalScore);
        painNPrev += 1;
      }
    }
  }

  const painAvg7 = painN7 > 0 ? round1(painSum7 / painN7) : null;
  const painAvgPrev = painNPrev > 0 ? round1(painSumPrev / painNPrev) : null;

  let labsNew = 0;
  for (const p of labsAll) {
    const d = dayOf(p.date);
    if (d && d >= weekFrom && d <= today) labsNew += 1;
  }

  const scoreNow = finiteNumber(data.scoreNow);
  const scorePrev = finiteNumber(data.scorePrev);
  const scoreDelta = scoreNow != null && scorePrev != null ? scoreNow - scorePrev : null;

  const empty = entries.length === 0 && labsAll.length === 0 && scoreNow == null && scorePrev == null;
  if (empty) {
    // Данных нет совсем: не подставляем производные от требований фазы нули/просрочки.
    return {
      weekFrom,
      weekTo: today,
      scoreNow: null,
      scoreDelta: null,
      watchCount: 0,
      watchHigh: 0,
      painAvg7: null,
      painAvgPrev: null,
      symptoms7: 0,
      labsNew: 0,
      preventionOverdue: 0,
      doneHighlights: [],
      nextSteps: [],
      empty: true,
    };
  }

  const prevention: PreventionItem[] = Array.isArray(data.prevention)
    ? data.prevention
    : buildPreventionPlan({ labs: labsAll, phase: String(data.phase ?? ''), now: nowDate });
  const prevSum = summarizePrevention(prevention);
  const preventionOverdue = prevSum.overdue;

  const overdueEvents = prevention
    .filter((it) => it.state === 'overdue')
    .map((it) => ({
      system: it.id,
      name: it.title,
      count: it.markers?.length || 1,
      markers: it.markers || [],
    }));
  const watch: HealthWatchEvent[] = buildHealthWatch({
    labs: labsAll,
    labAnalysis,
    entries,
    overdue: overdueEvents,
    now: nowDate,
  });
  const watchCount = watch.length;
  const watchHigh = watch.filter((ev) => ev.severity === 'high').length;

  const doneHighlights: string[] = [];
  const nextSteps: string[] = [];
  if (diaryDaySet.size > 0) doneHighlights.push(`Дневник заполнен: ${ruCount(diaryDaySet.size, RU_DAYS)}`);
  if (painDaySet.size > 0) doneHighlights.push(`Боль отмечена: ${ruCount(painDaySet.size, RU_DAYS)}`);
  if (symptoms7 > 0) doneHighlights.push(`Симптомов отмечено: ${symptoms7}`);
  if (labsNew > 0) doneHighlights.push(`Сдано анализов за неделю: ${labsNew}`);
  if (scoreDelta != null && scoreDelta > 0) doneHighlights.push(`Индекс здоровья вырос на ${scoreDelta}`);

  for (const ev of watch) {
    if (nextSteps.length >= 3) break;
    if (ev.severity === 'high' || ev.severity === 'warn') nextSteps.push(`Разобрать: ${ev.title}`);
  }
  if (prevSum.overdue > 0) {
    nextSteps.push(`Просрочено пунктов профилактики: ${prevSum.overdue} — откройте «Профилактика»`);
  }
  if (prevSum.now > 0) nextSteps.push(`Пора пройти сейчас: ${prevSum.now} — календарь «Профилактика»`);
  if (labsAll.length === 0) nextSteps.push('Сдать базовую панель анализов');
  if (nextSteps.length === 0) {
    nextSteps.push('Срочных шагов нет — держите ритм дневника и плановой панели');
  }

  return {
    weekFrom,
    weekTo: today,
    scoreNow,
    scoreDelta,
    watchCount,
    watchHigh,
    painAvg7,
    painAvgPrev,
    symptoms7,
    labsNew,
    preventionOverdue,
    doneHighlights,
    nextSteps,
    empty: false,
  };
}

/* ── Снимки индекса (he_health_digest_v1) ───────────────────────────────── */

function normalizeSnapshots(raw: unknown): HealthDigestSnapshot[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const list = (raw as { snapshots?: unknown }).snapshots;
  if (!Array.isArray(list)) return [];
  const byWeek = new Map<string, number>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { week?: unknown; score?: unknown };
    const week = typeof row.week === 'string' && isIsoDate(row.week) ? row.week : '';
    const score = typeof row.score === 'number' && Number.isFinite(row.score) ? row.score : null;
    if (!week || score == null) continue;
    byWeek.set(week, Math.max(0, Math.min(100, Math.round(score))));
  }
  return Array.from(byWeek.entries())
    .map(([week, score]) => ({ week, score }))
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-SNAPSHOT_CAP);
}

/** Снимки недельного индекса (от старых к новым). Битый JSON → []. */
export function readHealthDigestSnapshots(): HealthDigestSnapshot[] {
  try {
    const raw = localStorage.getItem(HEALTH_DIGEST_SNAPSHOT_KEY);
    if (!raw) return [];
    return normalizeSnapshots(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

/**
 * Записать/обновить снимок индекса за календарную неделю `now` (ключ — понедельник).
 * Хранит последние 12 недель; ошибка хранилища → false.
 */
export function recordHealthDigestSnapshot(now: Date | undefined, score: number): boolean {
  if (typeof score !== 'number' || !Number.isFinite(score)) return false;
  const nowDate = resolveNow(now);
  const today = localIsoDate(nowDate);
  const week = mondayOfIso(today) ?? today;
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const existing = readHealthDigestSnapshots();
  const next: DigestSnapshotStore = {
    version: 1,
    snapshots: normalizeSnapshots({
      snapshots: [...existing.filter((s) => s.week !== week), { week, score: clamped }],
    }),
  };
  try {
    localStorage.setItem(HEALTH_DIGEST_SNAPSHOT_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

function previousWeekSnapshot(weekKey: string): HealthDigestSnapshot | null {
  const snapshots = readHealthDigestSnapshots();
  let prev: HealthDigestSnapshot | null = null;
  for (const snap of snapshots) {
    if (snap.week < weekKey) prev = snap;
  }
  return prev;
}

/** Анализы из синхронного зеркала `he_lab_diary` → LabPoint[] (только чтение). */
function labsFromDiary(): LabPoint[] {
  const out: LabPoint[] = [];
  let days: ReturnType<typeof getLabDiary> = [];
  try {
    days = getLabDiary();
  } catch {
    days = [];
  }
  for (const day of Array.isArray(days) ? days : []) {
    if (!day || !isIsoDate(day.date) || !Array.isArray(day.markers)) continue;
    for (let i = 0; i < day.markers.length; i += 1) {
      const m = day.markers[i];
      if (!m || !m.code || !Number.isFinite(Number(m.value))) continue;
      out.push({
        id: `lab-diary:${day.date}:${m.code}:${i}`,
        code: String(m.code),
        name: String(m.name || m.code),
        value: Number(m.value),
        unit: String(m.unit || ''),
        date: day.date,
        phase: 'baseline',
      });
    }
  }
  return out;
}

/**
 * Собрать дайджест из локальных данных (профиль, дневник, зеркало анализов,
 * лента изменений, календарь профилактики). Снимок текущей недели не пишет —
 * его сохраняет `recordHealthDigestSnapshot` (вызывает UI после показа).
 */
export function readWeeklyDigest(now?: Date, opts?: WeeklyDigestReadOptions): WeeklyDigest {
  const nowDate = resolveNow(now);

  let entries: UnifiedHealthEntry[] = [];
  try {
    entries = getUnifiedHealthEntries();
  } catch {
    entries = [];
  }

  const liveLabs = opts && Array.isArray(opts.labs) && opts.labs.length > 0 ? opts.labs : null;
  const labs = liveLabs ?? labsFromDiary();

  let phase = '';
  try {
    const settings = getProfile()?.settings as { pharma?: { phase?: unknown } } | undefined;
    phase = typeof settings?.pharma?.phase === 'string' ? settings.pharma.phase : '';
  } catch {
    phase = '';
  }

  const prevention = buildPreventionPlan({ labs, phase, now: nowDate });

  const hasSource = entries.length > 0 || labs.length > 0;
  let scoreNow: number | null = null;
  if (hasSource) {
    try {
      scoreNow = finiteNumber(computeProfileHealthScore(nowDate)?.overallScore);
    } catch {
      scoreNow = null;
    }
  }

  const today = localIsoDate(nowDate);
  const weekKey = mondayOfIso(today) ?? today;
  const prev = previousWeekSnapshot(weekKey);

  return buildWeeklyDigest(
    {
      now: nowDate,
      scoreNow,
      scorePrev: prev ? prev.score : null,
      entries,
      labs,
      labAnalysis: opts?.labAnalysis ?? null,
      prevention,
    },
    nowDate,
  );
}
