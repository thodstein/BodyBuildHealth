/**
 * health-annotations.ts — L3 «Тренд с разметкой событий» студии «Здоровье» (HS-1).
 *
 * Единый источник событий-меток для графика маркера: старт курса, инъекции,
 * ПКТ, старт БАД (дневник поддержки), симптомы (дневник здоровья). Ничего не
 * выдумывает: события только из переданных записей с датой. Чистый модуль без
 * localStorage/React (чтение дневников — в UI-обвязке).
 */
import type { CourseEntry } from '../../core/types';

export type HealthAnnotationKind = 'course' | 'injection' | 'pct' | 'supp_start' | 'symptom';

export interface HealthAnnotation {
  id: string;
  /** ISO-дата YYYY-MM-DD. */
  date: string;
  kind: HealthAnnotationKind;
  label: string;
  detail?: string;
}

export interface InjectionLike {
  date?: string;
  substance?: string;
  dose?: string;
}

export interface SupportDiaryDayLike {
  date?: string;
  substances?: Record<string, { taken?: boolean; dose?: number } | undefined>;
}

export interface SymptomEntryLike {
  date?: string;
  symptoms?: unknown[];
}

export interface AnnotationInput {
  course?: CourseEntry[] | null;
  injections?: InjectionLike[] | null;
  supportDiary?: SupportDiaryDayLike[] | null;
  entries?: SymptomEntryLike[] | null;
  /** Дата старта ПКТ (если известна). */
  pctStartDate?: string | null;
  extra?: HealthAnnotation[] | null;
}

export const ANNOTATION_KIND_LABELS: Record<HealthAnnotationKind, string> = {
  course: 'Курс',
  injection: 'Инъекции',
  pct: 'ПКТ',
  supp_start: 'БАД',
  symptom: 'Симптомы',
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isoDate(v: unknown): string {
  const s = typeof v === 'string' ? v.slice(0, 10) : '';
  return ISO_DATE_RE.test(s) ? s : '';
}

/** Человеческое имя вещества из `course`/инъекций: id → подпись. */
function substanceLabel(id: string | undefined): string {
  const s = String(id || '').trim();
  return s || 'препарат';
}

/**
 * Собирает метки событий, отсортированные по дате (и виду). Дубликаты
 * «дата + вид + подпись» схлопываются.
 */
export function buildHealthAnnotations(input: AnnotationInput): HealthAnnotation[] {
  const out: HealthAnnotation[] = [];
  const seen = new Set<string>();
  const push = (a: HealthAnnotation) => {
    if (!a.date || !ISO_DATE_RE.test(a.date)) return;
    const key = `${a.date}|${a.kind}|${a.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(a);
  };

  for (const c of input.course || []) {
    const d = isoDate(c?.startDate);
    if (!d) continue;
    const name = substanceLabel(c?.substanceId);
    push({ id: `course:${c.id || name}:${d}`, date: d, kind: 'course', label: `Старт курса: ${name}` });
  }

  // Инъекции: одна метка на дату, с перечнем веществ (до 3 в подписи).
  const injByDate = new Map<string, Set<string>>();
  for (const inj of input.injections || []) {
    const d = isoDate(inj?.date);
    if (!d) continue;
    if (!injByDate.has(d)) injByDate.set(d, new Set());
    const set = injByDate.get(d)!;
    const name = substanceLabel(inj?.substance);
    const dose = String(inj?.dose || '').trim();
    set.add(dose ? `${name} ${dose}` : name);
  }
  for (const [d, set] of injByDate) {
    const list = [...set];
    const short = list.slice(0, 3).join(', ');
    const tail = list.length > 3 ? ` +${list.length - 3}` : '';
    push({
      id: `injection:${d}`,
      date: d,
      kind: 'injection',
      label: `Инъекции: ${short}${tail}`,
      detail: list.length > 3 ? list.join(', ') : undefined,
    });
  }

  const pct = isoDate(input.pctStartDate);
  if (pct) push({ id: `pct:${pct}`, date: pct, kind: 'pct', label: 'Старт ПКТ' });

  // Старт БАД: первая дата, когда вещество отмечено принятым.
  const firstSupp = new Map<string, string>();
  for (const day of input.supportDiary || []) {
    const d = isoDate(day?.date);
    if (!d) continue;
    for (const [sid, rec] of Object.entries(day?.substances || {})) {
      if (!rec || rec.taken !== true) continue;
      const key = String(sid || '').trim();
      if (!key) continue;
      const prev = firstSupp.get(key);
      if (!prev || d < prev) firstSupp.set(key, d);
    }
  }
  for (const [sid, d] of firstSupp) {
    push({ id: `supp:${sid}:${d}`, date: d, kind: 'supp_start', label: `БАД: ${sid} (старт)` });
  }

  // Симптомы: даты дневника, где отмечен хотя бы один симптом.
  for (const e of input.entries || []) {
    const d = isoDate(e?.date);
    if (!d) continue;
    const n = Array.isArray(e?.symptoms) ? e!.symptoms!.length : 0;
    if (n <= 0) continue;
    push({ id: `symptom:${d}`, date: d, kind: 'symptom', label: `Симптомы: ${n}` });
  }

  for (const ex of input.extra || []) push(ex);

  out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
  return out;
}

/** Метки в диапазоне дат включительно. */
export function annotationsInRange(
  annotations: HealthAnnotation[],
  fromIso: string,
  toIso: string,
): HealthAnnotation[] {
  return (annotations || []).filter((a) => a.date >= fromIso && a.date <= toIso);
}

/** Серия маркера по датам (по возрастанию даты); точки одного дня — последняя. */
export function markerSeries(
  labs:
    | Array<{ code?: string; value?: number; date?: string; unit?: string; refLow?: number; refHigh?: number }>
    | null
    | undefined,
  code: string,
): Array<{ date: string; value: number; unit?: string; refLow?: number; refHigh?: number }> {
  const c = String(code || '')
    .trim()
    .toUpperCase();
  const byDate = new Map<string, { date: string; value: number; unit?: string; refLow?: number; refHigh?: number }>();
  for (const p of labs || []) {
    if (
      String(p?.code || '')
        .trim()
        .toUpperCase() !== c
    )
      continue;
    const d = isoDate(p?.date);
    const v = Number(p?.value);
    if (!d || !Number.isFinite(v)) continue;
    byDate.set(d, {
      date: d,
      value: v,
      unit: p?.unit,
      refLow: Number.isFinite(Number(p?.refLow)) ? Number(p?.refLow) : undefined,
      refHigh: Number.isFinite(Number(p?.refHigh)) ? Number(p?.refHigh) : undefined,
    });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Коды маркеров с 2+ точками (пригодные для графика), по числу точек. */
export function markersWithSeries(
  labs: Array<{ code?: string; value?: number; date?: string }> | null | undefined,
): Array<{ code: string; points: number }> {
  const counts = new Map<string, Set<string>>();
  for (const p of labs || []) {
    const c = String(p?.code || '')
      .trim()
      .toUpperCase();
    const d = isoDate(p?.date);
    if (!c || !d || !Number.isFinite(Number(p?.value))) continue;
    if (!counts.has(c)) counts.set(c, new Set());
    counts.get(c)!.add(d);
  }
  return [...counts.entries()]
    .filter(([, dates]) => dates.size >= 2)
    .map(([code, dates]) => ({ code, points: dates.size }))
    .sort((a, b) => b.points - a.points || a.code.localeCompare(b.code));
}
