/**
 * trigger-point-log.engine.ts — JT W2/W5: дневник эпизодов миофасциальной боли.
 *
 * Чистый детерминированный движок (без React/UI/сети):
 *  - валидация записи (дата YYYY-MM-DD, 1–3 области из 16, боль 0–10 целая,
 *    мышца-кандидат опционально, «что помогло» опционально, заметка ≤ 500);
 *  - хранение в localStorage под `he_trigger_point_log_v1` (upsert по id, сортировка по дате);
 *  - тренд за 14 дней, Δ7 (последняя запись против ближайшей к −7 дням), средняя за 7 дней;
 *  - «частая область» и heatmap областей («Моя карта боли»);
 *  - экспорт JSON и текстовой сводки для врача/тренера (с дисклеймером «не диагноз»).
 *
 * `he_pain_diary` (9 зон дневника здоровья) не дублируется и не изменяется — это
 * отдельный источник.
 *
 * @module trigger-point-log-engine
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import type { BodyPainRegionId } from '../../data/myofascial/types';

export const TP_LOG_KEY = 'he_trigger_point_log_v1';
export const TP_LOG_NOTE_MAX = 500;
export const TP_LOG_MAX_AREAS = 3;
export const TP_LOG_DISCLAIMER_RU =
  'Дневник триггерных точек — не диагноз и не медицинская рекомендация; при острой боли, онемении, слабости или после травмы обратитесь к врачу.';

export const TP_AREA_IDS: BodyPainRegionId[] = [
  'head',
  'neck',
  'shoulder',
  'upper_arm',
  'forearm',
  'hand',
  'chest',
  'upper_back',
  'mid_back',
  'lower_back',
  'abdomen',
  'hip',
  'thigh',
  'knee',
  'lower_leg',
  'foot',
];

export const TP_AREA_LABELS_RU: Record<BodyPainRegionId, string> = {
  head: 'Голова / лицо',
  neck: 'Шея',
  shoulder: 'Плечо',
  upper_arm: 'Плечо–предплечье (верх руки)',
  forearm: 'Предплечье',
  hand: 'Кисть',
  chest: 'Грудь',
  upper_back: 'Верх спины / лопатки',
  mid_back: 'Середина спины',
  lower_back: 'Поясница',
  abdomen: 'Живот',
  hip: 'Тазобедренный сустав',
  thigh: 'Бедро',
  knee: 'Колено',
  lower_leg: 'Голень',
  foot: 'Стопа',
};

export interface TriggerPointLogEntry {
  id: string;
  date: string;
  areas: BodyPainRegionId[];
  pain: number;
  muscleId?: string;
  helped?: string;
  note?: string;
  createdAt?: string;
}

export interface TriggerPointLogValidation {
  ok: boolean;
  errors: string[];
  entry?: TriggerPointLogEntry;
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* quota / приватный режим / SSR — молча */
  }
}

function isAreaId(v: unknown): v is BodyPainRegionId {
  return typeof v === 'string' && (TP_AREA_IDS as string[]).includes(v);
}

/** Стабильный id записи: дата + области (отсортированы) + мышца. */
export function triggerPointEntryId(date: string, areas: BodyPainRegionId[], muscleId?: string): string {
  const a = [...areas].sort().join('+');
  return `${date}|${a}${muscleId ? `|${muscleId}` : ''}`;
}

export function validateTriggerPointEntry(raw: Partial<TriggerPointLogEntry>): TriggerPointLogValidation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Запись должна быть объектом'] };
  }
  const errors: string[] = [];

  const date = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!isIsoDate(date)) errors.push('Дата должна быть в формате YYYY-MM-DD');

  const areasRaw = Array.isArray(raw.areas) ? raw.areas : [];
  const areas: BodyPainRegionId[] = [];
  for (const a of areasRaw) {
    if (!isAreaId(a)) {
      errors.push('Область боли — из списка 16 областей');
      continue;
    }
    if (!areas.includes(a)) areas.push(a);
  }
  if (areas.length === 0) errors.push('Укажите хотя бы одну область боли');
  if (areas.length > TP_LOG_MAX_AREAS) errors.push(`Областей — не больше ${TP_LOG_MAX_AREAS}`);

  const pain = raw.pain;
  if (typeof pain !== 'number' || !Number.isFinite(pain) || !Number.isInteger(pain) || pain < 0 || pain > 10) {
    errors.push('Боль должна быть целым числом от 0 до 10');
  }

  let muscleId: string | undefined;
  if (raw.muscleId !== undefined && raw.muscleId !== null) {
    if (typeof raw.muscleId !== 'string') errors.push('Мышца-кандидат должна быть строкой');
    else if (raw.muscleId.trim().length > 0) muscleId = raw.muscleId.trim();
  }

  let helped: string | undefined;
  if (raw.helped !== undefined && raw.helped !== null) {
    if (typeof raw.helped !== 'string') errors.push('«Что помогло» должно быть строкой');
    else if (raw.helped.trim().length > 0) helped = raw.helped.trim();
  }

  let note: string | undefined;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') {
      errors.push('Заметка должна быть строкой');
    } else {
      const trimmed = raw.note.trim();
      if (trimmed.length > TP_LOG_NOTE_MAX) errors.push(`Заметка не должна превышать ${TP_LOG_NOTE_MAX} символов`);
      else if (trimmed.length > 0) note = trimmed;
    }
  }

  let createdAt: string | undefined;
  if (typeof raw.createdAt === 'string' && raw.createdAt.trim().length > 0) createdAt = raw.createdAt.trim();

  if (errors.length > 0) return { ok: false, errors };

  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id.trim() : triggerPointEntryId(date, areas, muscleId);
  const entry: TriggerPointLogEntry = { id, date, areas, pain: pain as number };
  if (muscleId !== undefined) entry.muscleId = muscleId;
  if (helped !== undefined) entry.helped = helped;
  if (note !== undefined) entry.note = note;
  if (createdAt !== undefined) entry.createdAt = createdAt;
  return { ok: true, errors: [], entry };
}

function sortEntries(list: TriggerPointLogEntry[]): TriggerPointLogEntry[] {
  return [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function loadTriggerPointLog(): TriggerPointLogEntry[] {
  const raw = storageGet(TP_LOG_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const byId = new Map<string, TriggerPointLogEntry>();
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const res = validateTriggerPointEntry(item as Partial<TriggerPointLogEntry>);
    if (!res.ok || !res.entry) continue;
    byId.set(res.entry.id, res.entry);
  }
  return sortEntries([...byId.values()]);
}

/** Upsert записи по id (замена существующей), сортировка по дате. */
export function saveTriggerPointEntry(entry: Partial<TriggerPointLogEntry>): TriggerPointLogEntry[] {
  const current = loadTriggerPointLog();
  const res = validateTriggerPointEntry(entry);
  if (!res.ok || !res.entry) return current;
  const clean = res.entry;
  const idx = current.findIndex((e) => e.id === clean.id);
  const prevCreatedAt = idx >= 0 ? current[idx].createdAt : undefined;
  const next: TriggerPointLogEntry = {
    ...clean,
    createdAt: clean.createdAt ?? prevCreatedAt ?? new Date().toISOString(),
  };
  if (idx >= 0) current[idx] = next;
  else current.push(next);
  const sorted = sortEntries(current);
  storageSet(TP_LOG_KEY, JSON.stringify(sorted));
  return sorted;
}

export function deleteTriggerPointEntry(id: string): TriggerPointLogEntry[] {
  const key = typeof id === 'string' ? id.trim() : '';
  const current = loadTriggerPointLog().filter((e) => e.id !== key);
  storageSet(TP_LOG_KEY, JSON.stringify(current));
  return current;
}

// ═══════════════════════════════════════════════════════════════════════════
// Trend / heatmap
// ═══════════════════════════════════════════════════════════════════════════

export type TriggerPointTrendDirection = 'improving' | 'worsening' | 'stable' | 'no_data';

export interface TriggerPointDayPoint {
  date: string;
  /** Средняя боль за день (по записям дня). */
  pain: number;
  entries: number;
}

export interface TriggerPointTrend {
  points: TriggerPointDayPoint[];
  /** Последняя запись в окне. */
  latestPain: number | null;
  latestDate: string | null;
  /** Последняя боль − боль ближайшей записи к −7 дням. */
  delta7: number | null;
  avg7: number | null;
  direction: TriggerPointTrendDirection;
}

function isoDayNumber(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

/** Тренд за окно `days` (по умолчанию 14) по переданным записям. */
export function triggerPointTrendFromEntries(
  entries: TriggerPointLogEntry[],
  days = 14,
  now?: string,
): TriggerPointTrend {
  const safeNow = typeof now === 'string' && isIsoDate(now) ? now : localIsoDate();
  const windowDays = Math.max(1, Math.min(366, Number.isFinite(days) ? Math.floor(days) : 14));
  const start = shiftIsoDate(safeNow, -(windowDays - 1));
  const inWindow = (Array.isArray(entries) ? entries : [])
    .map((e) => validateTriggerPointEntry(e))
    .filter((r): r is { ok: true; errors: string[]; entry: TriggerPointLogEntry } => r.ok && !!r.entry)
    .map((r) => r.entry)
    .filter((e) => e.date >= start && e.date <= safeNow)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  if (inWindow.length === 0) {
    return { points: [], latestPain: null, latestDate: null, delta7: null, avg7: null, direction: 'no_data' };
  }

  const byDate = new Map<string, number[]>();
  for (const e of inWindow) {
    const list = byDate.get(e.date) || [];
    list.push(e.pain);
    byDate.set(e.date, list);
  }
  const points: TriggerPointDayPoint[] = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, list]) => ({
      date,
      pain: Math.round((list.reduce((s, v) => s + v, 0) / list.length) * 10) / 10,
      entries: list.length,
    }));

  const last = inWindow[inWindow.length - 1];
  const latestPain = last.pain;

  const weekStart = shiftIsoDate(safeNow, -6);
  const week = inWindow.filter((e) => e.date >= weekStart);
  const avg7 = week.length > 0 ? Math.round((week.reduce((s, e) => s + e.pain, 0) / week.length) * 10) / 10 : null;

  let delta7: number | null = null;
  if (inWindow.length >= 2) {
    const previous = inWindow.slice(0, -1);
    const targetDay = isoDayNumber(last.date) - 7;
    let best = previous[0];
    let bestDiff = Math.abs(isoDayNumber(best.date) - targetDay);
    for (const e of previous.slice(1)) {
      const diff = Math.abs(isoDayNumber(e.date) - targetDay);
      if (diff < bestDiff) {
        best = e;
        bestDiff = diff;
      }
    }
    delta7 = latestPain - best.pain;
  }

  let direction: TriggerPointTrendDirection;
  if (delta7 === null) direction = 'stable';
  else if (delta7 <= -1) direction = 'improving';
  else if (delta7 >= 1) direction = 'worsening';
  else direction = 'stable';

  return { points, latestPain, latestDate: last.date, delta7, avg7, direction };
}

export function triggerPointTrend(days = 14, now?: string): TriggerPointTrend {
  return triggerPointTrendFromEntries(loadTriggerPointLog(), days, now);
}

export interface TriggerPointAreaStats {
  area: BodyPainRegionId;
  count: number;
  lastDate: string;
  avgPain: number;
  maxPain: number;
}

/** Статистика по областям («Моя карта боли»): частота, последняя дата, средняя/макс. боль. */
export function triggerPointAreaStats(entries: TriggerPointLogEntry[]): TriggerPointAreaStats[] {
  const acc = new Map<
    BodyPainRegionId,
    { count: number; lastDate: string; sumPain: number; painCount: number; maxPain: number }
  >();
  for (const item of Array.isArray(entries) ? entries : []) {
    const res = validateTriggerPointEntry(item);
    if (!res.ok || !res.entry) continue;
    const e = res.entry;
    for (const a of e.areas) {
      const cur = acc.get(a) || { count: 0, lastDate: '', sumPain: 0, painCount: 0, maxPain: 0 };
      cur.count += 1;
      if (e.date > cur.lastDate) cur.lastDate = e.date;
      cur.sumPain += e.pain;
      cur.painCount += 1;
      if (e.pain > cur.maxPain) cur.maxPain = e.pain;
      acc.set(a, cur);
    }
  }
  return [...acc.entries()]
    .map(([area, v]) => ({
      area,
      count: v.count,
      lastDate: v.lastDate,
      avgPain: Math.round((v.sumPain / Math.max(1, v.painCount)) * 10) / 10,
      maxPain: v.maxPain,
    }))
    .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate) || a.area.localeCompare(b.area));
}

/** Самая частая область (или null, если записей нет). */
export function mostFrequentArea(entries: TriggerPointLogEntry[]): TriggerPointAreaStats | null {
  return triggerPointAreaStats(entries)[0] ?? null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════════════════════════════════

export interface TriggerPointExport {
  version: 1;
  exportedAt: string;
  disclaimer: string;
  entries: TriggerPointLogEntry[];
}

export function buildTriggerPointExportJson(entries: TriggerPointLogEntry[], nowIso?: string): string {
  const payload: TriggerPointExport = {
    version: 1,
    exportedAt: nowIso ?? new Date().toISOString(),
    disclaimer: TP_LOG_DISCLAIMER_RU,
    entries: sortEntries(entries),
  };
  return JSON.stringify(payload, null, 2);
}

export interface TriggerPointSummaryOptions {
  /** Подписи мышц по id (из muscles.json); нет — показываем id. */
  muscleName?: (id: string) => string | undefined;
  now?: string;
}

/** Текстовая сводка для врача/тренера: тренд, частые области, последние записи, дисклеймер. */
export function buildTriggerPointSummaryText(
  entries: TriggerPointLogEntry[],
  opts: TriggerPointSummaryOptions = {},
): string {
  const list = sortEntries(
    (Array.isArray(entries) ? entries : [])
      .map((e) => validateTriggerPointEntry(e))
      .filter((r) => r.ok && !!r.entry)
      .map((r) => r.entry as TriggerPointLogEntry),
  );
  const lines: string[] = [];
  lines.push('Сводка дневника триггерных точек');
  lines.push(TP_LOG_DISCLAIMER_RU);
  lines.push('');
  if (list.length === 0) {
    lines.push('Записей пока нет.');
    return lines.join('\n');
  }
  const dates = list.map((e) => e.date).sort();
  lines.push(`Период: ${dates[0]} — ${dates[dates.length - 1]} · записей: ${list.length}`);
  const trend = triggerPointTrendFromEntries(list, 14, opts.now);
  if (trend.latestPain != null) {
    const delta = trend.delta7 == null ? '—' : `${trend.delta7 > 0 ? '+' : ''}${trend.delta7}`;
    lines.push(
      `Тренд 14 дн.: последняя боль ${trend.latestPain}/10 (${trend.latestDate}), Δ7 ${delta}, средняя за 7 дн. ${
        trend.avg7 == null ? '—' : trend.avg7
      }/10.`,
    );
  }
  const stats = triggerPointAreaStats(list);
  if (stats.length > 0) {
    lines.push('');
    lines.push('Частые области:');
    for (const s of stats.slice(0, 5)) {
      lines.push(
        `  • ${TP_AREA_LABELS_RU[s.area]} — ${s.count} раз(а), средняя боль ${s.avgPain}/10, макс ${s.maxPain}/10, последняя ${s.lastDate}`,
      );
    }
  }
  lines.push('');
  lines.push('Последние записи:');
  for (const e of list.slice(-10).reverse()) {
    const areas = e.areas.map((a) => TP_AREA_LABELS_RU[a]).join(', ');
    const parts = [`${e.date}: ${areas} — боль ${e.pain}/10`];
    if (e.muscleId) parts.push(`мышца: ${opts.muscleName?.(e.muscleId) || e.muscleId}`);
    if (e.helped) parts.push(`помогло: ${e.helped}`);
    if (e.note) parts.push(`заметка: ${e.note}`);
    lines.push(`  ${parts.join(' · ')}`);
  }
  lines.push('');
  lines.push('Обсудите эти записи с врачом или тренером; они не заменяют осмотр.');
  return lines.join('\n');
}
