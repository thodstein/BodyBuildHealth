/**
 * health-watch.engine.ts — P3 «Что изменилось» студии «Здоровье» (HS-волна 1).
 *
 * Собирает ленту событий по живым данным: выход/возврат маркера из нормы,
 * скачок >30–50%, монотонный тренд 3+ точки, новый симптом, скачок боли,
 * скачок веса, просроченные анализы. Детерминированные id + локальная память
 * «просмотрено» (`he_health_watch_v1`), чтобы лента не повторяла одно и то же.
 *
 * Чистые функции (`buildHealthWatch`) отделены от localStorage-хелперов.
 */
import type { LabPoint } from '../../core/types';
import type { LabCompositeResult } from '../lab-analysis.engine';
import type { UnifiedHealthEntry } from '../health-diary.engine';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';

export type HealthWatchKind =
  | 'labs-overdue'
  | 'marker-out'
  | 'marker-jump'
  | 'marker-trend'
  | 'new-symptom'
  | 'pain-spike'
  | 'pain-new-zone'
  | 'weight-jump';

export type HealthWatchSeverity = 'info' | 'warn' | 'high';

export type HealthWatchSection = 'pulse' | 'labs' | 'body' | 'supps' | 'prevention';

export interface HealthWatchEvent {
  id: string;
  kind: HealthWatchKind;
  severity: HealthWatchSeverity;
  title: string;
  detail: string;
  date?: string;
  section: HealthWatchSection;
}

export interface HealthWatchWeightPoint {
  date?: string;
  weight?: number;
}

export interface HealthWatchOverdue {
  system: string;
  name: string;
  count: number;
  markers: string[];
  criticalCount?: number;
}

export interface HealthWatchInput {
  labs?: LabPoint[];
  labAnalysis?: LabCompositeResult | null;
  entries?: UnifiedHealthEntry[];
  weightLog?: HealthWatchWeightPoint[];
  overdue?: HealthWatchOverdue[];
  now?: Date;
}

export const HEALTH_WATCH_KEY = 'he_health_watch_v1';

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function pctChange(prev: number, last: number): number | null {
  if (!Number.isFinite(prev) || !Number.isFinite(last) || prev === 0) return null;
  return ((last - prev) / Math.abs(prev)) * 100;
}

/** Маркеры с историей (>= 2 точек) → скачки и монотонные тренды. */
function buildMarkerEvents(labs: LabPoint[]): HealthWatchEvent[] {
  const out: HealthWatchEvent[] = [];
  const byCode = new Map<string, Array<{ date: string; value: number; name: string }>>();
  for (const p of labs || []) {
    const code = String(p.code || '').toUpperCase();
    if (!code || !Number.isFinite(Number(p.value)) || !p.date) continue;
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code)!.push({ date: String(p.date), value: Number(p.value), name: String(p.name || p.code) });
  }
  for (const [code, points] of byCode) {
    const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length < 2) continue;
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const change = pctChange(prev.value, last.value);
    if (change != null && Math.abs(change) >= 30) {
      out.push({
        id: `marker-jump:${code}:${last.date}`,
        kind: 'marker-jump',
        severity: Math.abs(change) >= 50 ? 'high' : 'warn',
        title: `${last.name}: ${change > 0 ? '+' : ''}${Math.round(change)}% за визит`,
        detail: `${round1(prev.value)} → ${round1(last.value)} (${prev.date} → ${last.date})`,
        date: last.date,
        section: 'labs',
      });
    }
    if (sorted.length >= 3) {
      const tail = sorted.slice(-3);
      const inc = tail[0].value < tail[1].value && tail[1].value < tail[2].value;
      const dec = tail[0].value > tail[1].value && tail[1].value > tail[2].value;
      const span = pctChange(tail[0].value, tail[2].value);
      if ((inc || dec) && span != null && Math.abs(span) >= 10) {
        out.push({
          id: `marker-trend:${code}:${tail[2].date}`,
          kind: 'marker-trend',
          severity: 'info',
          title: `${tail[2].name}: устойчивый ${inc ? 'рост' : 'спад'} 3 визита подряд`,
          detail: `${tail.map((t) => round1(t.value)).join(' → ')} (${tail[0].date} → ${tail[2].date})`,
          date: tail[2].date,
          section: 'labs',
        });
      }
    }
  }
  return out;
}

/** Новые симптомы: в последние 14 дней, но не встречались ранее (в выборке 90 дней). */
function buildSymptomEvents(entries: UnifiedHealthEntry[], now: Date): HealthWatchEvent[] {
  const today = localIsoDate(now);
  const from14 = shiftIsoDate(today, -13);
  const from90 = shiftIsoDate(today, -89);
  const recentNames = new Map<string, { name: string; severity: number; date: string }>();
  const oldNames = new Set<string>();
  for (const e of entries || []) {
    const date = String(e?.date || '');
    if (!date || date < from90 || date > today) continue;
    for (const s of e.symptoms || []) {
      const name = String(s.name || '').trim();
      if (!name) continue;
      if (date >= from14) {
        const cur = recentNames.get(name);
        const sev = Number(s.severity) || 1;
        if (!cur || sev > cur.severity || date < cur.date) recentNames.set(name, { name, severity: sev, date });
      } else {
        oldNames.add(name);
      }
    }
  }
  const out: HealthWatchEvent[] = [];
  for (const [name, info] of recentNames) {
    if (oldNames.has(name)) continue;
    out.push({
      id: `new-symptom:${name}`,
      kind: 'new-symptom',
      severity: info.severity >= 3 ? 'warn' : 'info',
      title: `Новый симптом: ${name}`,
      detail: `Впервые отмечен ${info.date} · выраженность ${info.severity}/5`,
      date: info.date,
      section: 'body',
    });
  }
  return out;
}

/** Боль: средняя за 7 дней vs предыдущие 7 дней; новые зоны за 7 дней. */
function buildPainEvents(entries: UnifiedHealthEntry[], now: Date): HealthWatchEvent[] {
  const today = localIsoDate(now);
  const from7 = shiftIsoDate(today, -6);
  const prev7From = shiftIsoDate(today, -13);
  const prev7To = shiftIsoDate(today, -7);
  const from30 = shiftIsoDate(today, -29);
  const lastWeek: UnifiedHealthEntry[] = [];
  const prevWeek: UnifiedHealthEntry[] = [];
  const zones30 = new Set<string>();
  for (const e of entries || []) {
    const date = String(e?.date || '');
    if (!date || !e.pain || !Number.isFinite(Number(e.pain.totalScore))) continue;
    if (date >= from7 && date <= today) lastWeek.push(e);
    else if (date >= prev7From && date <= prev7To) prevWeek.push(e);
    if (date >= from30 && date < from7) for (const z of Object.keys(e.pain.zones || {})) zones30.add(z);
  }
  const out: HealthWatchEvent[] = [];
  const avg = (arr: UnifiedHealthEntry[]) =>
    arr.length ? arr.reduce((s, e) => s + Number(e.pain?.totalScore || 0), 0) / arr.length : null;
  const lastAvg = avg(lastWeek);
  const prevAvg = avg(prevWeek);
  if (lastAvg != null && prevAvg != null && lastAvg - prevAvg >= 2) {
    out.push({
      id: `pain-spike:${today}`,
      kind: 'pain-spike',
      severity: lastAvg >= 6 ? 'high' : 'warn',
      title: `Боль усилилась: ${round1(prevAvg)} → ${round1(lastAvg)}`,
      detail: 'Средняя оценка боли за 7 дней выросла на 2+ балла к прошлой неделе',
      date: today,
      section: 'body',
    });
  }
  const newZones = new Set<string>();
  for (const e of lastWeek) {
    for (const z of Object.keys(e.pain?.zones || {})) {
      if (!zones30.has(z)) newZones.add(z);
    }
  }
  for (const z of newZones) {
    out.push({
      id: `pain-new-zone:${z}`,
      kind: 'pain-new-zone',
      severity: 'info',
      title: `Новая зона боли: ${z}`,
      detail: 'Зона появилась за последние 7 дней и не отмечалась в прошлом месяце',
      date: today,
      section: 'body',
    });
  }
  return out;
}

/** Вес: скачок >= 3% за последние 7 дней относительно среднего до этого. */
function buildWeightEvents(points: HealthWatchWeightPoint[], now: Date): HealthWatchEvent[] {
  const today = localIsoDate(now);
  const from7 = shiftIsoDate(today, -6);
  const from30 = shiftIsoDate(today, -29);
  const clean = (points || [])
    .map((p) => ({ date: String(p.date || ''), weight: Number(p.weight) }))
    .filter((p) => p.date && Number.isFinite(p.weight) && p.weight > 0 && p.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (clean.length < 3) return [];
  const recent = clean.filter((p) => p.date >= from7);
  const before = clean.filter((p) => p.date < from7 && p.date >= from30);
  if (recent.length === 0 || before.length === 0) return [];
  const last = recent[recent.length - 1];
  const baseAvg = before.reduce((s, p) => s + p.weight, 0) / before.length;
  const change = ((last.weight - baseAvg) / baseAvg) * 100;
  if (Math.abs(change) < 3) return [];
  return [
    {
      id: `weight-jump:${last.date}`,
      kind: 'weight-jump',
      severity: Math.abs(change) >= 5 ? 'warn' : 'info',
      title: `Вес изменился на ${change > 0 ? '+' : ''}${round1(change)}%`,
      detail: `${round1(baseAvg)} кг → ${round1(last.weight)} кг (${last.date})`,
      date: last.date,
      section: 'pulse',
    },
  ];
}

/** Выход маркера из нормы по последнему разбору анализов. */
function buildMarkerOutEvents(labAnalysis: LabCompositeResult | null | undefined): HealthWatchEvent[] {
  const out: HealthWatchEvent[] = [];
  for (const it of labAnalysis?.interpretations || []) {
    if (it.status === 'normal') continue;
    const sev: HealthWatchSeverity = it.status === 'critical_high' ? 'high' : 'warn';
    out.push({
      id: `marker-out:${it.code}:${it.status}`,
      kind: 'marker-out',
      severity: sev,
      title: `${it.code}: ${it.status === 'low' ? 'ниже нормы' : it.status === 'critical_high' ? 'критически высоко' : 'выше нормы'}`,
      detail: `${round1(it.value)} · ${it.mechanism} · риск: ${Math.round(it.riskPercent)}%`,
      section: 'labs',
    });
  }
  return out;
}

const SEV_RANK: Record<HealthWatchSeverity, number> = { high: 3, warn: 2, info: 1 };

/** Полная лента «Что изменилось», отсортированная по важности и свежести. */
export function buildHealthWatch(input: HealthWatchInput): HealthWatchEvent[] {
  const now = input.now || new Date();
  const events: HealthWatchEvent[] = [];
  for (const o of input.overdue || []) {
    events.push({
      id: `labs-overdue:${o.system}`,
      kind: 'labs-overdue',
      severity: (o.criticalCount || 0) > 0 ? 'high' : 'warn',
      title: `Просрочены анализы: ${o.name}`,
      detail: `${o.count} марк. не сданы: ${o.markers.slice(0, 5).join(', ')}${o.markers.length > 5 ? '…' : ''}`,
      section: 'prevention',
    });
  }
  events.push(...buildMarkerOutEvents(input.labAnalysis));
  events.push(...buildMarkerEvents(input.labs || []));
  events.push(...buildSymptomEvents(input.entries || [], now));
  events.push(...buildPainEvents(input.entries || [], now));
  events.push(...buildWeightEvents(input.weightLog || [], now));

  const seen = new Set<string>();
  const uniq = events.filter((e) => {
    if (seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
  return uniq.sort((a, b) => {
    const s = SEV_RANK[b.severity] - SEV_RANK[a.severity];
    if (s !== 0) return s;
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
}

/* ── Память «просмотрено» (he_health_watch_v1) ───────────────────────────── */

export function getHealthWatchSeen(): Record<string, string> {
  try {
    const raw = localStorage.getItem(HEALTH_WATCH_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const src = (parsed as { seen?: Record<string, string> }).seen ?? parsed;
      if (src && typeof src === 'object' && !Array.isArray(src)) return src as Record<string, string>;
    }
  } catch {
    /* приватный режим / битый JSON */
  }
  return {};
}

/** Помечает события просмотренными. Возвращает новую карту. */
export function markHealthWatchSeen(ids: string[], now: Date = new Date()): Record<string, string> {
  const next = { ...getHealthWatchSeen() };
  const stamp = now.toISOString();
  for (const id of ids) {
    if (id) next[id] = stamp;
  }
  try {
    localStorage.setItem(HEALTH_WATCH_KEY, JSON.stringify({ seen: next }));
  } catch {
    /* квота/приватный режим */
  }
  return next;
}

/** Непросмотренные события ленты. */
export function filterUnseenWatch(events: HealthWatchEvent[], seen: Record<string, string> = getHealthWatchSeen()) {
  return events.filter((e) => !seen[e.id]);
}
