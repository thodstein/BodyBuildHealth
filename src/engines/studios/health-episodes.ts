/**
 * health-episodes.ts — D4 «Эпизоды» студии «Здоровье» (HS-2, волна 23).
 *
 * Группирует дни с болью/симптомами из дневника здоровья (`he_health_diary`)
 * в эпизоды: разрыв больше 7 дней начинает новый эпизод. Для каждого эпизода:
 * даты, число дней с записями, пик боли 0–10, зоны с пиком (лейблы из карты тела
 * `health-body-map.engine.ts`, легаси-зоны раскладываются без потерь), симптомы,
 * статус (`active` ≤ 3 дн. от конца, `recent` ≤ 30 дн., иначе `resolved`) и
 * связанные аннотации (курс/инъекции/ПКТ/БАД) в датах эпизода.
 *
 * Чистый модуль: без React/localStorage/сети. Все значения — из переданных записей.
 */
import type { HealthAnnotation } from './health-annotations';
import { BODY_ZONE_BY_ID, normalizeZonesToDetail } from './health-body-map.engine';
import { isIsoDate, localIsoDate } from '../../core/local-date';

export type HealthEpisodeStatus = 'active' | 'resolved' | 'recent';

export const HEALTH_EPISODE_STATUS_LABELS: Record<HealthEpisodeStatus, string> = {
  active: 'активный',
  recent: 'недавний',
  resolved: 'завершён',
};

/** Разрыв строго больше этого числа дней начинает новый эпизод. */
export const EPISODE_GAP_DAYS = 7;
/** Эпизод «активен», если последняя запись была не раньше этого окна (дней назад). */
export const EPISODE_ACTIVE_DAYS = 3;
/** Эпизод «недавний», если последняя запись была не раньше этого окна (дней назад). */
export const EPISODE_RECENT_DAYS = 30;

export interface HealthEpisodeZone {
  zone: string;
  label: string;
  peak: number;
}

export interface HealthEpisode {
  id: string;
  start: string;
  end: string;
  /** Число календарных дней с записями боли/симптомов внутри эпизода. */
  days: number;
  peakPain: number;
  zones: HealthEpisodeZone[];
  symptoms: string[];
  status: HealthEpisodeStatus;
  linkedAnnotations: HealthAnnotation[];
}

export interface HealthEpisodeOptions {
  now?: Date;
  /** Переопределение порога разрыва (дней); по умолчанию 7. */
  gapDays?: number;
  /** Переопределение окна «активный» (дней); по умолчанию 3. */
  activeDays?: number;
  /** Переопределение окна «недавний» (дней); по умолчанию 30. */
  recentDays?: number;
}

export interface HealthEpisodeEntryLike {
  date?: string;
  pain?: { zones?: Record<string, number>; totalScore?: number } | null;
  symptoms?: Array<{ name?: string; severity?: number }> | null;
}

export interface HealthEpisodesSummary {
  total: number;
  active: number;
  recent: number;
  resolved: number;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Разница календарных дней `b - a` по ISO-датам (UTC-полночь, без DST-сдвигов). */
export function daysBetweenIso(a: string, b: string): number {
  const ma = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(a || ''));
  const mb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b || ''));
  if (!ma || !mb) return Number.NaN;
  const ta = Date.UTC(Number(ma[1]), Number(ma[2]) - 1, Number(ma[3])) / 86400000;
  const tb = Date.UTC(Number(mb[1]), Number(mb[2]) - 1, Number(mb[3])) / 86400000;
  return Math.round(tb - ta);
}

/**
 * Интенсивность боли за день 0–10: максимум по зонам (если зоны есть),
 * иначе `totalScore`, ограниченный 0–10. Нет записи о боли — `null`.
 */
export function dailyPainScore(pain?: { zones?: Record<string, number>; totalScore?: number } | null): number | null {
  if (!pain) return null;
  let peak = 0;
  let hasZone = false;
  for (const raw of Object.values(pain.zones || {})) {
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    hasZone = true;
    if (v > peak) peak = v;
  }
  if (hasZone) return round1(Math.max(0, Math.min(10, peak)));
  const total = Number(pain.totalScore);
  if (Number.isFinite(total)) return round1(Math.max(0, Math.min(10, total)));
  return null;
}

interface EpisodeDay {
  date: string;
  pain: number;
  symptoms: string[];
  zones: Array<{ zone: string; value: number }>;
}

function collectEpisodeDays(entries: HealthEpisodeEntryLike[] | null | undefined): EpisodeDay[] {
  const byDate = new Map<string, EpisodeDay>();
  for (const e of entries || []) {
    if (!e) continue;
    const date = typeof e.date === 'string' ? e.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    const pain = dailyPainScore(e.pain) ?? 0;
    const symptomNames = (Array.isArray(e.symptoms) ? e.symptoms : [])
      .map((s) => String(s?.name ?? '').trim())
      .filter(Boolean);
    if (pain <= 0 && symptomNames.length === 0) continue;
    const zones: Array<{ zone: string; value: number }> = [];
    if (e.pain?.zones) {
      const normalized = normalizeZonesToDetail(e.pain.zones);
      for (const [zone, raw] of Object.entries(normalized)) {
        const value = Number(raw);
        if (Number.isFinite(value) && value > 0) zones.push({ zone, value: Math.min(10, value) });
      }
    }
    const existing = byDate.get(date);
    if (!existing) {
      byDate.set(date, { date, pain, symptoms: [...new Set(symptomNames)], zones });
      continue;
    }
    // Одна запись на дату в unified-дневнике, но вход может содержать дубли — сливаем.
    existing.pain = Math.max(existing.pain, pain);
    for (const name of symptomNames) {
      if (!existing.symptoms.includes(name)) existing.symptoms.push(name);
    }
    for (const z of zones) {
      const cur = existing.zones.find((x) => x.zone === z.zone);
      if (cur) cur.value = Math.max(cur.value, z.value);
      else existing.zones.push(z);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Строит эпизоды боли/симптомов из записей дневника и аннотаций.
 * Сортировка: новые эпизоды первыми (по `start`/`end` desc).
 */
export function buildHealthEpisodes(
  entries: HealthEpisodeEntryLike[] | null | undefined,
  annotations?: HealthAnnotation[] | null,
  opts: HealthEpisodeOptions = {},
): HealthEpisode[] {
  const now = opts.now || new Date();
  const today = localIsoDate(now);
  const gapDays =
    Number.isFinite(Number(opts.gapDays)) && Number(opts.gapDays) >= 0
      ? Math.floor(Number(opts.gapDays))
      : EPISODE_GAP_DAYS;
  const activeDays =
    Number.isFinite(Number(opts.activeDays)) && Number(opts.activeDays) >= 0
      ? Math.floor(Number(opts.activeDays))
      : EPISODE_ACTIVE_DAYS;
  const recentDays =
    Number.isFinite(Number(opts.recentDays)) && Number(opts.recentDays) >= 0
      ? Math.floor(Number(opts.recentDays))
      : EPISODE_RECENT_DAYS;

  const days = collectEpisodeDays(entries);
  if (days.length === 0) return [];

  const groups: EpisodeDay[][] = [];
  let current: EpisodeDay[] = [];
  let prevDate = '';
  for (const day of days) {
    if (current.length > 0) {
      const gap = daysBetweenIso(prevDate, day.date);
      if (Number.isFinite(gap) && gap > gapDays) {
        groups.push(current);
        current = [];
      }
    }
    current.push(day);
    prevDate = day.date;
  }
  if (current.length > 0) groups.push(current);

  const usableAnnotations = (annotations || []).filter(
    (a): a is HealthAnnotation =>
      !!a && a.kind !== 'symptom' && typeof a.date === 'string' && isIsoDate(a.date.slice(0, 10)),
  );

  const episodes: HealthEpisode[] = groups.map((group) => {
    const start = group[0].date;
    const end = group[group.length - 1].date;
    let peakPain = 0;
    const zoneAcc = new Map<string, { peak: number; days: number }>();
    const symptomCount = new Map<string, number>();

    for (const day of group) {
      if (day.pain > peakPain) peakPain = day.pain;
      for (const z of day.zones) {
        const cur = zoneAcc.get(z.zone);
        if (!cur) zoneAcc.set(z.zone, { peak: z.value, days: 1 });
        else {
          cur.peak = Math.max(cur.peak, z.value);
          cur.days += 1;
        }
      }
      for (const name of day.symptoms) symptomCount.set(name, (symptomCount.get(name) || 0) + 1);
    }

    const zones: HealthEpisodeZone[] = [...zoneAcc.entries()]
      .map(([zone, acc]) => ({
        zone,
        label: BODY_ZONE_BY_ID[zone]?.label || zone,
        peak: round1(acc.peak),
        days: acc.days,
      }))
      .sort((a, b) => b.peak - a.peak || b.days - a.days || a.label.localeCompare(b.label, 'ru'))
      .map(({ zone, label, peak }) => ({ zone, label, peak }));

    const symptoms = [...symptomCount.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
      .map(([name]) => name);

    const linkedAnnotations = usableAnnotations
      .filter((a) => {
        const d = a.date.slice(0, 10);
        return d >= start && d <= end;
      })
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || String(a.id).localeCompare(String(b.id)),
      );

    const sinceEndRaw = daysBetweenIso(end, today);
    const sinceEnd = Number.isFinite(sinceEndRaw) ? Math.max(0, sinceEndRaw) : Number.POSITIVE_INFINITY;
    const status: HealthEpisodeStatus =
      sinceEnd <= activeDays ? 'active' : sinceEnd <= recentDays ? 'recent' : 'resolved';

    return {
      id: `ep:${start}:${end}`,
      start,
      end,
      days: group.length,
      peakPain: round1(peakPain),
      zones,
      symptoms,
      status,
      linkedAnnotations,
    };
  });

  return episodes.sort((a, b) => b.start.localeCompare(a.start) || b.end.localeCompare(a.end));
}

/** Счётчики эпизодов по статусам для шапки раздела. */
export function summarizeHealthEpisodes(episodes: HealthEpisode[]): HealthEpisodesSummary {
  const out: HealthEpisodesSummary = { total: 0, active: 0, recent: 0, resolved: 0 };
  for (const ep of episodes || []) {
    out.total += 1;
    out[ep.status] += 1;
  }
  return out;
}
