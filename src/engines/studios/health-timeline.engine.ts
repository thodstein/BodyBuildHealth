/**
 * health-timeline.engine.ts — D1 «Единый таймлайн», D2 «Сравнение периодов»,
 * D3 «Отчёт за период 30/90» студии «Здоровье» (HS-2, волна 23).
 *
 * Чистые функции: на вход данные (`HealthTimelineInput`), без React и без
 * чтений localStorage внутри билдеров. Единственные localStorage-чтения —
 * в `collectHealthTimelineInput()` (дневник, вес, сон, носимые, поддержка,
 * инъекции, профиль), который UI вызывает один раз и передаёт результат в
 * билдеры.
 *
 * Источники фактов (ничего не выдумывается):
 *  - анализы: `interpretLabs` по датам + собственные референсы бланка (`refLow/refHigh`);
 *  - дневник: `UnifiedHealthEntry` (дни с болью/симптомами);
 *  - вес: `he_weight_log` точки от `normalizeWeightPoints`;
 *  - аннотации: `buildHealthAnnotations` (курс/инъекции/ПКТ/старт БАД);
 *  - профилактика: `buildPreventionPlan` (просрочено/сейчас/скоро);
 *  - HRV/сон/шаги: `he_wearable_history_v1` и `he_sleep_diary`.
 * Пустые данные → пустые списки / `null` / «нет данных», не нули.
 */
import type { CourseEntry, LabPoint, UserProfile } from '../../core/types';
import { interpretLabs, type LabCompositeResult } from '../lab-analysis.engine';
import type { UnifiedHealthEntry } from '../health-diary.engine';
import { getUnifiedHealthEntries } from '../health-diary.engine';
import { readDiaryEntries } from '../diary-storage';
import { getProfile } from '../../core/profile-manager';
import { getInjectionDiary } from '../injection-diary.engine';
import { loadWearableHistory } from '../../core/health-telemetry-bridge';
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { RU_DAYS, RU_ITEMS, RU_MARKERS, ruCount } from '../ru-plural';
import {
  ANNOTATION_KIND_LABELS,
  buildHealthAnnotations,
  type HealthAnnotation,
  type HealthAnnotationKind,
  type InjectionLike,
  type SupportDiaryDayLike,
} from './health-annotations';
import {
  buildPreventionPlan,
  PREVENTION_STATE_LABELS,
  type PreventionItem,
  type PreventionState,
} from './prevention-due.engine';
import { BODY_ZONE_BY_ID, normalizeZonesToDetail } from './health-body-map.engine';
import { buildHealthEpisodes, dailyPainScore, daysBetweenIso } from './health-episodes';

/* ── D1: типы таймлайна ─────────────────────────────────────────────────── */

export type HealthTimelineKind = 'lab' | 'symptom' | 'weight' | 'annotation' | 'prevention';
export type HealthTimelineTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

export const HEALTH_TIMELINE_KIND_LABELS: Record<HealthTimelineKind, string> = {
  lab: 'Анализы',
  symptom: 'Симптомы',
  weight: 'Вес',
  annotation: 'Аннотации',
  prevention: 'Профилактика',
};

export const HEALTH_TIMELINE_KINDS: HealthTimelineKind[] = ['lab', 'symptom', 'weight', 'annotation', 'prevention'];

const KIND_RANK: Record<HealthTimelineKind, number> = {
  lab: 0,
  symptom: 1,
  annotation: 2,
  weight: 3,
  prevention: 4,
};

export interface HealthTimelineEvent {
  id: string;
  /** ISO-дата YYYY-MM-DD. */
  date: string;
  kind: HealthTimelineKind;
  title: string;
  detail: string;
  tone: HealthTimelineTone;
  source: string;
}

export interface HealthWeightPointLike {
  date?: string;
  weight?: number;
}

export interface HealthSleepPointLike {
  date?: string;
  hours?: number;
}

export interface HealthWearablePointLike {
  date?: string;
  morningHRV?: number;
  restingHR?: number;
  sleepHours?: number;
  steps?: number;
}

export interface HealthTimelineInput {
  labs?: LabPoint[] | null;
  /** Последний разбор анализов (не обязателен для таймлайна/отчёта). */
  labAnalysis?: LabCompositeResult | null;
  entries?: UnifiedHealthEntry[] | null;
  /** Готовые аннотации; если не заданы — строятся из course/injections/supportDiary. */
  annotations?: HealthAnnotation[] | null;
  course?: CourseEntry[] | null;
  injections?: InjectionLike[] | null;
  supportDiary?: SupportDiaryDayLike[] | null;
  pctStartDate?: string | null;
  prevention?: PreventionItem[] | null;
  weightLog?: HealthWeightPointLike[] | null;
  sleepLog?: HealthSleepPointLike[] | null;
  wearable?: HealthWearablePointLike[] | null;
  phase?: string;
  sex?: 'male' | 'female';
  now?: Date;
}

export interface HealthTimelineOptions {
  /** Окно в днях (7/30/90) или `'all'` — без ограничения по дате. */
  rangeDays?: number | 'all' | null;
  /** Виды событий; `undefined` — все, пустой массив — ни одного. */
  kinds?: HealthTimelineKind[] | null;
}

/* ── Анализы: маркеры вне нормы по датам ────────────────────────────────── */

export type HealthLabMarkerStatus = 'low' | 'high' | 'critical_high' | 'abnormal';

export const HEALTH_LAB_STATUS_LABELS: Record<HealthLabMarkerStatus, string> = {
  low: 'ниже нормы',
  high: 'выше нормы',
  critical_high: 'критически высоко',
  abnormal: 'вне нормы',
};

const LAB_STATUS_RANK: Record<HealthLabMarkerStatus, number> = {
  critical_high: 0,
  high: 1,
  low: 2,
  abnormal: 3,
};

export interface HealthLabOutMarker {
  date: string;
  code: string;
  name: string;
  value: number;
  unit: string;
  status: HealthLabMarkerStatus;
}

function roundNum(v: number, precision: number): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** precision;
  return Math.round(v * f) / f;
}

/**
 * Маркеры вне нормы по датам: на каждую дату запускается существующий
 * `interpretLabs` по точкам этой даты; для кодов, которых нет в разборе,
 * используется референс бланка (`refLow`/`refHigh`) или флаг `isAbnormal`.
 * Сортировка: дата desc, критичность, код.
 */
export function collectLabOutMarkers(
  labs: LabPoint[] | null | undefined,
  sex: 'male' | 'female' = 'male',
): HealthLabOutMarker[] {
  const byDate = new Map<string, LabPoint[]>();
  for (const p of labs || []) {
    if (!p) continue;
    const date = typeof p.date === 'string' ? p.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    if (!Number.isFinite(Number(p.value))) continue;
    const list = byDate.get(date);
    if (list) list.push({ ...p, date });
    else byDate.set(date, [{ ...p, date }]);
  }

  const out: HealthLabOutMarker[] = [];
  for (const [date, group] of [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const byCode = new Map<string, LabPoint>();
    for (const p of group) {
      const code = String(p.code || '')
        .trim()
        .toUpperCase();
      if (code) byCode.set(code, p);
    }
    const assessed = new Set<string>();
    let parsed: LabCompositeResult | null = null;
    try {
      parsed = interpretLabs(group, sex);
    } catch {
      parsed = null;
    }
    for (const it of parsed?.interpretations || []) {
      const code = String(it.code || '')
        .trim()
        .toUpperCase();
      if (!code || assessed.has(code)) continue;
      assessed.add(code);
      if (it.status === 'normal') continue;
      const point = byCode.get(code);
      const rawValue = Number(point?.value);
      out.push({
        date,
        code,
        name: String(point?.name || code),
        value: Number.isFinite(rawValue) ? rawValue : Number(it.value),
        unit: String(point?.unit || ''),
        status: it.status,
      });
    }
    for (const p of group) {
      const code = String(p.code || '')
        .trim()
        .toUpperCase();
      if (!code || assessed.has(code)) continue;
      const v = Number(p.value);
      const lo = Number(p.refLow);
      const hi = Number(p.refHigh);
      const hasLo = p.refLow != null && Number.isFinite(lo);
      const hasHi = p.refHigh != null && Number.isFinite(hi);
      const rangeOk = !(hasLo && hasHi && lo >= hi);
      let status: HealthLabMarkerStatus | null = null;
      if (rangeOk && hasLo && v < lo) status = 'low';
      else if (rangeOk && hasHi && v > hi) status = 'high';
      else if (p.isAbnormal === true) status = 'abnormal';
      if (!status) continue;
      assessed.add(code);
      out.push({
        date,
        code,
        name: String(p.name || code),
        value: v,
        unit: String(p.unit || ''),
        status,
      });
    }
  }

  return out.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      LAB_STATUS_RANK[a.status] - LAB_STATUS_RANK[b.status] ||
      a.code.localeCompare(b.code),
  );
}

/* ── Общие нормализаторы серий ──────────────────────────────────────────── */

export interface NormalizedWeightPoint {
  date: string;
  weight: number;
}

/** Точки веса: валидные даты, вес > 0, одна точка на дату (последняя), по возрастанию даты. */
export function normalizeWeightPoints(weightLog: HealthWeightPointLike[] | null | undefined): NormalizedWeightPoint[] {
  const byDate = new Map<string, number>();
  for (const p of weightLog || []) {
    const date = typeof p?.date === 'string' ? p.date.slice(0, 10) : '';
    const weight = Number(p?.weight);
    if (!isIsoDate(date) || !Number.isFinite(weight) || weight <= 0) continue;
    byDate.set(date, weight);
  }
  return [...byDate.entries()].map(([date, weight]) => ({ date, weight })).sort((a, b) => a.date.localeCompare(b.date));
}

interface SeriesMaps {
  hrv: Map<string, number>;
  steps: Map<string, number>;
  sleep: Map<string, number>;
}

function collectWearableSeries(input: HealthTimelineInput): SeriesMaps {
  const hrv = new Map<string, number>();
  const steps = new Map<string, number>();
  const sleep = new Map<string, number>();
  for (const w of input.wearable || []) {
    if (!w) continue;
    const date = typeof w.date === 'string' ? w.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    const h = Number(w.morningHRV);
    if (Number.isFinite(h) && h > 0) hrv.set(date, h);
    const s = Number(w.steps);
    if (Number.isFinite(s) && s > 0) steps.set(date, s);
    const sh = Number(w.sleepHours);
    if (Number.isFinite(sh) && sh > 0 && sh <= 24) sleep.set(date, sh);
  }
  // Дневник сна приоритетнее носимого за тот же день.
  for (const p of input.sleepLog || []) {
    const date = typeof p?.date === 'string' ? p.date.slice(0, 10) : '';
    const h = Number(p?.hours);
    if (!isIsoDate(date) || !Number.isFinite(h) || h <= 0 || h > 24) continue;
    sleep.set(date, h);
  }
  return { hrv, steps, sleep };
}

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

/* ── D1: сборка событий ─────────────────────────────────────────────────── */

function resolveAnnotations(input: HealthTimelineInput): HealthAnnotation[] {
  if (Array.isArray(input.annotations)) return input.annotations;
  return buildHealthAnnotations({
    course: input.course,
    injections: input.injections,
    supportDiary: input.supportDiary,
    entries: input.entries,
    pctStartDate: input.pctStartDate,
  });
}

function hasAnyHealthData(input: HealthTimelineInput): boolean {
  return Boolean(
    (input.labs && input.labs.length) ||
    (input.entries && input.entries.length) ||
    (input.weightLog && input.weightLog.length) ||
    (input.sleepLog && input.sleepLog.length) ||
    (input.wearable && input.wearable.length) ||
    (input.course && input.course.length) ||
    (input.injections && input.injections.length) ||
    (input.supportDiary && input.supportDiary.length) ||
    input.pctStartDate,
  );
}

function resolvePrevention(input: HealthTimelineInput): PreventionItem[] {
  if (Array.isArray(input.prevention)) return input.prevention;
  // На полностью пустом профиле профилактика не выдумывает события (пусто → EmptyState).
  if (!hasAnyHealthData(input)) return [];
  return buildPreventionPlan({ labs: input.labs || [], phase: input.phase || '', now: input.now || new Date() });
}

function buildLabEvents(labs: LabPoint[] | null | undefined, sex: 'male' | 'female'): HealthTimelineEvent[] {
  const out: HealthTimelineEvent[] = [];
  const markers = collectLabOutMarkers(labs, sex);
  const byDate = new Map<string, HealthLabOutMarker[]>();
  for (const m of markers) {
    const list = byDate.get(m.date);
    if (list) list.push(m);
    else byDate.set(m.date, [m]);
  }
  const allDates = new Set<string>();
  for (const p of labs || []) {
    const d = typeof p?.date === 'string' ? p.date.slice(0, 10) : '';
    if (isIsoDate(d)) allDates.add(d);
  }
  for (const date of [...allDates].sort((a, b) => b.localeCompare(a))) {
    const list = byDate.get(date) || [];
    if (list.length > 0) {
      const hasCritical = list.some((m) => m.status === 'critical_high');
      out.push({
        id: `lab:${date}`,
        date,
        kind: 'lab',
        title: `Анализы: ${ruCount(list.length, RU_MARKERS)} вне нормы`,
        detail: list
          .map(
            (m) => `${m.code} ${fmtNum(m.value)}${m.unit ? ` ${m.unit}` : ''} — ${HEALTH_LAB_STATUS_LABELS[m.status]}`,
          )
          .join(' · '),
        tone: hasCritical ? 'danger' : 'warn',
        source: 'анализы (labs_log)',
      });
    } else {
      const group = (labs || []).filter((p) => String(p?.date || '').slice(0, 10) === date);
      out.push({
        id: `lab:${date}:ok`,
        date,
        kind: 'lab',
        title: 'Анализы: вне нормы не выявлено',
        detail: `Маркеров в бланке: ${group.length}`,
        tone: 'ok',
        source: 'анализы (labs_log)',
      });
    }
  }
  return out;
}

function buildSymptomEvents(entries: UnifiedHealthEntry[] | null | undefined): HealthTimelineEvent[] {
  const out: HealthTimelineEvent[] = [];
  for (const e of entries || []) {
    if (!e) continue;
    const date = typeof e.date === 'string' ? e.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    const pain = dailyPainScore(e.pain);
    const hasPain = pain != null && pain > 0;
    const symptoms = (Array.isArray(e.symptoms) ? e.symptoms : []).filter((s) => s && String(s.name ?? '').trim());
    if (!hasPain && symptoms.length === 0) continue;

    const details: string[] = [];
    if (hasPain) {
      const zones = normalizeZonesToDetail(e.pain?.zones);
      const zoneParts = Object.entries(zones)
        .filter(([, v]) => Number.isFinite(Number(v)) && Number(v) > 0)
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .map(([z, v]) => `${BODY_ZONE_BY_ID[z]?.label || z} ${fmtNum(Number(v))}/10`);
      if (zoneParts.length > 0) details.push(zoneParts.join(', '));
      else details.push(`боль ${fmtNum(pain as number)}/10`);
    }
    if (symptoms.length > 0) {
      details.push(symptoms.map((s) => `${String(s.name).trim()} ${Number(s.severity) || 1}/5`).join(', '));
    }
    const title = hasPain
      ? `Боль ${fmtNum(pain as number)}/10${symptoms.length > 0 ? ` · симптомов ${symptoms.length}` : ''}`
      : `Симптомы: ${symptoms
          .map((s) => String(s.name).trim())
          .slice(0, 3)
          .join(', ')}${symptoms.length > 3 ? '…' : ''}`;
    const maxSeverity = symptoms.reduce((m, s) => Math.max(m, Number(s.severity) || 1), 0);
    const danger = (hasPain && (pain as number) >= 7) || maxSeverity >= 4;
    out.push({
      id: `symptom:${date}`,
      date,
      kind: 'symptom',
      title,
      detail: details.join(' · '),
      tone: danger ? 'danger' : 'warn',
      source: 'дневник здоровья',
    });
  }
  return out;
}

function buildWeightEvents(weightLog: HealthWeightPointLike[] | null | undefined): HealthTimelineEvent[] {
  const points = normalizeWeightPoints(weightLog);
  const out: HealthTimelineEvent[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    const prev = i > 0 ? points[i - 1] : null;
    const delta = prev ? roundNum(point.weight - prev.weight, 2) : null;
    out.push({
      id: `weight:${point.date}`,
      date: point.date,
      kind: 'weight',
      title: `Вес: ${fmtNum(point.weight)} кг`,
      detail:
        delta == null
          ? 'Первая точка веса'
          : `Δ ${delta > 0 ? '+' : ''}${fmtNum(delta)} кг к прошлой точке (${fmtNum(prev!.weight)} кг)`,
      tone: 'neutral',
      source: 'вес (he_weight_log)',
    });
  }
  return out;
}

const ANNOTATION_TONE: Record<HealthAnnotationKind, HealthTimelineTone> = {
  course: 'signal',
  injection: 'signal',
  pct: 'warn',
  supp_start: 'ok',
  symptom: 'warn',
};

function buildAnnotationEvents(annotations: HealthAnnotation[]): HealthTimelineEvent[] {
  const out: HealthTimelineEvent[] = [];
  for (const a of annotations || []) {
    if (!a) continue;
    // Симптомные дни уже приходят из дневника (kind 'symptom') — без дубля.
    if (a.kind === 'symptom') continue;
    const date = typeof a.date === 'string' ? a.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    const kindLabel = ANNOTATION_KIND_LABELS[a.kind] || String(a.kind || 'событие');
    out.push({
      id: `annotation:${a.id}`,
      date,
      kind: 'annotation',
      title: a.label || kindLabel,
      detail: a.detail || `Тип: ${kindLabel}`,
      tone: ANNOTATION_TONE[a.kind] || 'neutral',
      source: `аннотация · ${kindLabel}`,
    });
  }
  return out;
}

const PREVENTION_STATE_ORDER: PreventionState[] = ['overdue', 'now', 'soon'];

/**
 * Профилактика агрегируется по состоянию (просрочено / сейчас / скоро), чтобы
 * 10+ групп «досдать» на пустом профиле не забивали таймлайн одною датой.
 * Срок overdue-события — самый поздний срок среди просроченных пунктов.
 */
function buildPreventionEvents(items: PreventionItem[] | null | undefined, today: string): HealthTimelineEvent[] {
  const grouped: Partial<Record<PreventionState, PreventionItem[]>> = {};
  for (const it of items || []) {
    if (!it || !it.id) continue;
    if (it.state !== 'overdue' && it.state !== 'now' && it.state !== 'soon') continue;
    if (!grouped[it.state]) grouped[it.state] = [];
    grouped[it.state]!.push(it);
  }
  const out: HealthTimelineEvent[] = [];
  for (const state of PREVENTION_STATE_ORDER) {
    const list = grouped[state];
    if (!list || list.length === 0) continue;
    let date = today;
    if (state === 'overdue') {
      const dueDates = list
        .map((it) => (typeof it.dueDate === 'string' && isIsoDate(it.dueDate) && it.dueDate <= today ? it.dueDate : ''))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
      if (dueDates.length > 0) date = dueDates[dueDates.length - 1];
    }
    const tone: HealthTimelineTone = state === 'overdue' ? 'danger' : state === 'now' ? 'warn' : 'signal';
    const titles = list.map((it) => it.title);
    const detail =
      state === 'soon'
        ? list
            .map((it) => `${it.title}${it.dueDate ? ` (срок ${it.dueDate})` : ''}`)
            .slice(0, 5)
            .join('; ')
        : `${titles.slice(0, 5).join('; ')}${titles.length > 5 ? '…' : ''}`;
    const stateWord = state === 'overdue' ? 'просрочено' : state === 'now' ? 'сейчас' : 'скоро';
    out.push({
      id: `prevention:${state}`,
      date,
      kind: 'prevention',
      title: `Профилактика: ${stateWord} ${ruCount(list.length, RU_ITEMS)}`,
      detail,
      tone,
      source: 'профилактика',
    });
  }
  return out;
}

/**
 * D1: единый таймлайн событий здоровья (сортировка по дате desc).
 * Диапазон 7/30/90 считается от `input.now` включительно; `'all'` — без окна.
 */
export function buildHealthTimeline(
  input: HealthTimelineInput,
  opts: HealthTimelineOptions = {},
): HealthTimelineEvent[] {
  const now = input.now || new Date();
  const today = localIsoDate(now);
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const all: HealthTimelineEvent[] = [
    ...buildLabEvents(input.labs, sex),
    ...buildSymptomEvents(input.entries),
    ...buildWeightEvents(input.weightLog),
    ...buildAnnotationEvents(resolveAnnotations(input)),
    ...buildPreventionEvents(resolvePrevention(input), today),
  ];
  // Дедупликация по id (на случай дублей аннотаций/точек).
  const byId = new Map<string, HealthTimelineEvent>();
  for (const ev of all) {
    if (!ev || !isIsoDate(ev.date)) continue;
    if (!byId.has(ev.id)) byId.set(ev.id, ev);
  }
  let list = [...byId.values()];

  if (Array.isArray(opts.kinds)) {
    const allowed = new Set(opts.kinds);
    list = list.filter((ev) => allowed.has(ev.kind));
  }
  const range = opts.rangeDays;
  if (typeof range === 'number' && Number.isFinite(range) && range > 0) {
    const from = shiftIsoDate(today, -(Math.floor(range) - 1));
    list = list.filter((ev) => ev.date >= from && ev.date <= today);
  }
  return list.sort(
    (a, b) => b.date.localeCompare(a.date) || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.id.localeCompare(b.id),
  );
}

/* ── Сбор входных данных (единственное место чтения localStorage) ───────── */

export interface HealthInputSeed {
  labs?: LabPoint[] | null;
  course?: CourseEntry[] | null;
  profile?: UserProfile | null;
  now?: Date;
}

/**
 * Собирает `HealthTimelineInput` из живых локальных источников:
 * дневник здоровья, вес (`he_weight_log`), сон (`he_sleep_diary`), носимые
 * (`he_wearable_history_v1`), дневник поддержки (`he_support_diary`), инъекции
 * (`he_injection_diary`), профиль (фаза/пол/дата ПКТ). Анализы и курс приходят
 * из UI (`useDataLink`, IndexedDB). Никаких выдуманных значений.
 */
export function collectHealthTimelineInput(seed: HealthInputSeed = {}): HealthTimelineInput {
  let profile: UserProfile | null = seed.profile ?? null;
  if (!profile) {
    try {
      profile = getProfile();
    } catch {
      profile = null;
    }
  }
  const settings = (profile?.settings || {}) as {
    pharma?: Record<string, unknown>;
    personal?: Record<string, unknown>;
  };
  const pharma = settings.pharma || {};
  const personal = settings.personal || {};
  const phase = typeof pharma.phase === 'string' ? pharma.phase : '';
  const pctStartDate = typeof pharma.pctStartDate === 'string' ? pharma.pctStartDate : null;
  const sex: 'male' | 'female' = personal.sex === 'female' ? 'female' : 'male';

  let entries: UnifiedHealthEntry[] = [];
  try {
    entries = getUnifiedHealthEntries();
  } catch {
    entries = [];
  }
  let injections: InjectionLike[] = [];
  try {
    injections = getInjectionDiary().map((i) => ({ date: i.date, substance: i.substance, dose: i.dose }));
  } catch {
    injections = [];
  }
  let supportDiary: SupportDiaryDayLike[] = [];
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_support_diary') : null;
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) supportDiary = parsed as SupportDiaryDayLike[];
  } catch {
    supportDiary = [];
  }
  const weightLog = readDiaryEntries<HealthWeightPointLike>('he_weight_log');
  const sleepLog = readDiaryEntries<HealthSleepPointLike>('he_sleep_diary');
  let wearable: HealthWearablePointLike[] = [];
  try {
    wearable = loadWearableHistory();
  } catch {
    wearable = [];
  }
  const now = seed.now || new Date();
  const course = seed.course || [];
  const labs = seed.labs || [];
  const annotations = buildHealthAnnotations({
    course,
    injections,
    supportDiary,
    entries,
    pctStartDate,
  });
  return {
    labs,
    entries,
    annotations,
    course,
    injections,
    supportDiary,
    pctStartDate,
    weightLog,
    sleepLog,
    wearable,
    phase,
    sex,
    now,
  };
}

/* ── D2: сравнение периодов ─────────────────────────────────────────────── */

export type HealthMetricDirection = 'better' | 'worse' | 'flat' | 'nodata';
export type HealthMetricBetterWhen = 'lower' | 'higher' | 'neutral';

export const HEALTH_METRIC_DIRECTION_LABELS: Record<HealthMetricDirection, string> = {
  better: 'лучше',
  worse: 'хуже',
  flat: 'без динамики',
  nodata: 'нет данных',
};

export interface HealthPeriodMetric {
  id: string;
  label: string;
  unit: string;
  precision: number;
  betterWhen: HealthMetricBetterWhen;
  a: number | null;
  b: number | null;
  delta: number | null;
  deltaPct: number | null;
  direction: HealthMetricDirection;
}

export interface HealthPeriodInfo {
  from: string;
  to: string;
  days: number;
}

export interface HealthPeriodComparison {
  a: HealthPeriodInfo;
  b: HealthPeriodInfo;
  metrics: HealthPeriodMetric[];
}

export interface HealthCompareOptions {
  aFrom: string;
  aTo: string;
  bFrom: string;
  bTo: string;
}

/** Подпись направления: для веса (betterWhen='neutral') — «без оценки». */
export function healthMetricDirectionLabel(m: Pick<HealthPeriodMetric, 'direction' | 'betterWhen'>): string {
  if (m.direction === 'flat' && m.betterWhen === 'neutral') return 'без оценки';
  return HEALTH_METRIC_DIRECTION_LABELS[m.direction];
}

interface RangeInfo {
  from: string;
  to: string;
  valid: boolean;
}

function normalizeRange(fromIso: string, toIso: string): RangeInfo {
  const f = String(fromIso || '').slice(0, 10);
  const t = String(toIso || '').slice(0, 10);
  if (!isIsoDate(f) || !isIsoDate(t)) return { from: f, to: t, valid: false };
  if (f > t) return { from: t, to: f, valid: true };
  return { from: f, to: t, valid: true };
}

function rangeDays(r: RangeInfo): number {
  if (!r.valid) return 0;
  const diff = daysBetweenIso(r.from, r.to);
  return Number.isFinite(diff) ? diff + 1 : 0;
}

function inRange(date: string, r: RangeInfo): boolean {
  return r.valid && !!date && date >= r.from && date <= r.to;
}

interface PeriodAggregate {
  weightAvg: number | null;
  weightLast: number | null;
  painAvg: number | null;
  symptomDays: number | null;
  labsOut: number | null;
  hrvAvg: number | null;
  sleepAvg: number | null;
  stepsAvg: number | null;
  diaryDays: number;
  weightPoints: number;
  labVisits: number;
}

function avgOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function aggregatePeriod(input: HealthTimelineInput, r: RangeInfo): PeriodAggregate {
  const empty: PeriodAggregate = {
    weightAvg: null,
    weightLast: null,
    painAvg: null,
    symptomDays: null,
    labsOut: null,
    hrvAvg: null,
    sleepAvg: null,
    stepsAvg: null,
    diaryDays: 0,
    weightPoints: 0,
    labVisits: 0,
  };
  if (!r.valid) return empty;

  // Вес.
  const weights = normalizeWeightPoints(input.weightLog).filter((p) => inRange(p.date, r));
  const wAvg = avgOf(weights.map((p) => p.weight));
  const weightAvg = wAvg == null ? null : roundNum(wAvg, 1);
  const weightLast = weights.length > 0 ? roundNum(weights[weights.length - 1].weight, 1) : null;

  // Дневник: боль и симптомы.
  const entriesIn = (input.entries || []).filter((e) => {
    const d = typeof e?.date === 'string' ? e.date.slice(0, 10) : '';
    return inRange(d, r);
  });
  const painScores: number[] = [];
  const symptomDates = new Set<string>();
  for (const e of entriesIn) {
    const d = e.date.slice(0, 10);
    const score = dailyPainScore(e.pain);
    if (score != null) painScores.push(score);
    if (Array.isArray(e.symptoms) && e.symptoms.some((s) => String(s?.name ?? '').trim())) symptomDates.add(d);
  }
  const pAvg = avgOf(painScores);
  const painAvg = pAvg == null ? null : roundNum(pAvg, 1);
  const symptomDays = entriesIn.length > 0 ? symptomDates.size : null;

  // Анализы: последний бланк в периоде.
  const labDates = new Set<string>();
  for (const p of input.labs || []) {
    const d = typeof p?.date === 'string' ? p.date.slice(0, 10) : '';
    if (inRange(d, r)) labDates.add(d);
  }
  const labVisits = labDates.size;
  let labsOut: number | null = null;
  if (labVisits > 0) {
    const latestDate = [...labDates].sort((a, b) => b.localeCompare(a))[0];
    const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
    labsOut = collectLabOutMarkers(input.labs, sex).filter((m) => m.date === latestDate).length;
  }

  // Восстановление: HRV/шаги/сон.
  const series = collectWearableSeries(input);
  const pickInRange = (map: Map<string, number>): number[] => {
    const values: number[] = [];
    for (const [date, value] of map) if (inRange(date, r) && Number.isFinite(value) && value > 0) values.push(value);
    return values;
  };
  const hrv = avgOf(pickInRange(series.hrv));
  const steps = avgOf(pickInRange(series.steps));
  const sleep = avgOf(pickInRange(series.sleep));

  return {
    weightAvg,
    weightLast,
    painAvg,
    symptomDays,
    labsOut,
    hrvAvg: hrv == null ? null : roundNum(hrv, 0),
    sleepAvg: sleep == null ? null : roundNum(sleep, 1),
    stepsAvg: steps == null ? null : roundNum(steps, 0),
    diaryDays: entriesIn.length,
    weightPoints: weights.length,
    labVisits,
  };
}

interface MetricDef {
  id: string;
  label: string;
  unit: string;
  precision: number;
  betterWhen: HealthMetricBetterWhen;
  value: (a: PeriodAggregate) => number | null;
}

const METRIC_DEFS: MetricDef[] = [
  {
    id: 'weight_avg',
    label: 'Вес · средний',
    unit: 'кг',
    precision: 1,
    betterWhen: 'neutral',
    value: (a) => a.weightAvg,
  },
  {
    id: 'weight_last',
    label: 'Вес · последний',
    unit: 'кг',
    precision: 1,
    betterWhen: 'neutral',
    value: (a) => a.weightLast,
  },
  {
    id: 'pain_avg',
    label: 'Боль · средняя',
    unit: '/10',
    precision: 1,
    betterWhen: 'lower',
    value: (a) => a.painAvg,
  },
  {
    id: 'symptom_days',
    label: 'Дней с симптомами',
    unit: 'дн.',
    precision: 0,
    betterWhen: 'lower',
    value: (a) => a.symptomDays,
  },
  {
    id: 'labs_out',
    label: 'Маркеров вне нормы',
    unit: 'шт.',
    precision: 0,
    betterWhen: 'lower',
    value: (a) => a.labsOut,
  },
  {
    id: 'hrv_avg',
    label: 'HRV · средний',
    unit: 'мс',
    precision: 0,
    betterWhen: 'higher',
    value: (a) => a.hrvAvg,
  },
  {
    id: 'sleep_avg',
    label: 'Сон · средний',
    unit: 'ч',
    precision: 1,
    betterWhen: 'higher',
    value: (a) => a.sleepAvg,
  },
  {
    id: 'steps_avg',
    label: 'Шаги · средние',
    unit: 'шаг',
    precision: 0,
    betterWhen: 'higher',
    value: (a) => a.stepsAvg,
  },
];

function buildPeriodMetric(def: MetricDef, rawA: number | null, rawB: number | null): HealthPeriodMetric {
  const a = rawA == null || !Number.isFinite(rawA) ? null : roundNum(rawA, def.precision);
  const b = rawB == null || !Number.isFinite(rawB) ? null : roundNum(rawB, def.precision);
  let delta: number | null = null;
  let deltaPct: number | null = null;
  let direction: HealthMetricDirection = 'nodata';
  if (a != null && b != null) {
    delta = roundNum(b - a, def.precision);
    deltaPct = a !== 0 ? roundNum(((b - a) / Math.abs(a)) * 100, 1) : null;
    if (def.betterWhen === 'neutral' || delta === 0) direction = 'flat';
    else if (def.betterWhen === 'lower') direction = delta < 0 ? 'better' : 'worse';
    else direction = delta > 0 ? 'better' : 'worse';
  }
  return {
    id: def.id,
    label: def.label,
    unit: def.unit,
    precision: def.precision,
    betterWhen: def.betterWhen,
    a,
    b,
    delta,
    deltaPct,
    direction,
  };
}

/**
 * D2: сравнение периодов A и B по метрикам. Δ = B − A.
 * Направление «лучше/хуже» выставляется только там, где правило однозначно
 * (боль/симптомы/маркеры вне нормы — меньше лучше; HRV/сон/шаги — больше лучше);
 * для веса — нейтрально `flat` («без оценки»). Нет данных → `nodata`, не 0.
 */
export function compareHealthPeriods(input: HealthTimelineInput, opts: HealthCompareOptions): HealthPeriodComparison {
  const aRange = normalizeRange(opts.aFrom, opts.aTo);
  const bRange = normalizeRange(opts.bFrom, opts.bTo);
  const aAgg = aggregatePeriod(input, aRange);
  const bAgg = aggregatePeriod(input, bRange);
  const metrics = METRIC_DEFS.map((def) => buildPeriodMetric(def, def.value(aAgg), def.value(bAgg)));
  return {
    a: { from: aRange.from, to: aRange.to, days: rangeDays(aRange) },
    b: { from: bRange.from, to: bRange.to, days: rangeDays(bRange) },
    metrics,
  };
}

/* ── D3: отчёт за период 30/90 ──────────────────────────────────────────── */

export type HealthReportDays = 30 | 90;
export const HEALTH_REPORT_DAYS: readonly HealthReportDays[] = [30, 90];

export interface HealthPeriodReportCounts {
  events: number;
  diaryDays: number;
  painDays: number;
  symptomDays: number;
  labVisits: number;
  /** Все маркеры вне нормы за все бланки периода. */
  labsOut: number;
  weightPoints: number;
  episodes: number;
  preventionOverdue: number;
}

export interface HealthReportLabOut extends HealthLabOutMarker {
  statusLabel: string;
}

export interface HealthReportZone {
  zone: string;
  label: string;
  peak: number;
  days: number;
  avg: number;
}

export interface HealthReportPreventionItem {
  id: string;
  title: string;
  state: PreventionState;
  stateLabel: string;
  dueDate: string | null;
  detail: string;
}

export interface HealthPeriodReport {
  schema: 'he.health.period-report.v1';
  days: HealthReportDays;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  generatedAt: string;
  counts: HealthPeriodReportCounts;
  metrics: HealthPeriodMetric[];
  topChanges: HealthPeriodMetric[];
  labsOut: HealthReportLabOut[];
  topPainZones: HealthReportZone[];
  prevention: HealthReportPreventionItem[];
  conclusions: string[];
}

function buildReportConclusions(args: {
  days: HealthReportDays;
  from: string;
  to: string;
  counts: HealthPeriodReportCounts;
  metrics: HealthPeriodMetric[];
  labsOut: HealthReportLabOut[];
  topPainZones: HealthReportZone[];
  prevention: HealthReportPreventionItem[];
}): string[] {
  const { days, from, to, counts, metrics, labsOut, topPainZones, prevention } = args;
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const painM = byId.get('pain_avg');
  const symM = byId.get('symptom_days');
  const weightM = byId.get('weight_avg');
  const hrvM = byId.get('hrv_avg');
  const sleepM = byId.get('sleep_avg');
  const stepsM = byId.get('steps_avg');

  const base: string[] = [];

  // 1. Анализы.
  if (counts.labVisits === 0) {
    base.push('Анализов за период нет — сдайте базовую панель, чтобы в отчёте появились маркеры и их динамика.');
  } else if (counts.labsOut === 0) {
    base.push(`Анализы: визитов ${counts.labVisits}, вне нормы маркеров не выявлено.`);
  } else {
    const codes = [...new Set(labsOut.map((l) => l.code))].slice(0, 5).join(', ');
    base.push(
      `Анализы: вне нормы ${ruCount(counts.labsOut, RU_MARKERS)} (${codes}) — обсудите интерпретацию с врачом и сравните с прошлым бланком.`,
    );
  }

  // 2. Боль.
  if (counts.painDays === 0) {
    base.push(
      'Боль: дней с болью за период не отмечено — при появлении боли фиксируйте её в дневнике и на карте тела.',
    );
  } else {
    const top = topPainZones[0];
    const trend =
      painM && painM.direction !== 'nodata' && painM.a != null && painM.b != null
        ? `; средняя ${fmtNum(painM.a)} → ${fmtNum(painM.b)}/10 к прошлому периоду (${healthMetricDirectionLabel(painM)})`
        : '';
    base.push(
      `Боль: ${ruCount(counts.painDays, RU_DAYS)} с болью${top ? `, чаще всего — ${top.label} (пик ${fmtNum(top.peak)}/10, ${ruCount(top.days, RU_DAYS)})` : ''}${trend}.`,
    );
  }

  // 3. Симптомы.
  if (counts.symptomDays === 0) {
    base.push(
      counts.diaryDays === 0
        ? 'Дневник здоровья за период пуст — записи о симптомах и боли не велись.'
        : 'Симптомы: дней с симптомами не отмечено.',
    );
  } else {
    const trend = symM && symM.a != null && symM.b != null ? ` (в прошлом периоде: ${fmtNum(symM.a)})` : '';
    base.push(`Симптомы: ${ruCount(counts.symptomDays, RU_DAYS)} с симптомами${trend}.`);
  }

  // Дополнительные наблюдения (до 4 базовых пунктов + итоговая строка = 3–5 выводов).
  const extra: string[] = [];

  if (counts.weightPoints > 0 && weightM && weightM.b != null) {
    const prev = weightM.a != null ? `; в прошлом периоде ${fmtNum(weightM.a)} кг` : '';
    const deltaPart =
      weightM.delta != null && weightM.delta !== 0
        ? `, Δ ${weightM.delta > 0 ? '+' : ''}${fmtNum(weightM.delta)} кг`
        : '';
    extra.push(`Вес: средний ${fmtNum(weightM.b)} кг за период${deltaPart}${prev} (без оценки «хорошо/плохо»).`);
  }

  const recoveryParts: string[] = [];
  if (hrvM?.b != null) recoveryParts.push(`HRV ${fmtNum(hrvM.b)} мс`);
  if (sleepM?.b != null) recoveryParts.push(`сон ${fmtNum(sleepM.b)} ч`);
  if (stepsM?.b != null) recoveryParts.push(`шаги ${fmtNum(stepsM.b)}`);
  if (recoveryParts.length > 0) {
    const dirs = [hrvM, sleepM, stepsM]
      .filter((m): m is HealthPeriodMetric => !!m && m.direction !== 'nodata')
      .map((m) => `${m.label.split(' · ')[0]}: ${healthMetricDirectionLabel(m)}`);
    extra.push(`Восстановление: ${recoveryParts.join(', ')}${dirs.length ? ` (${dirs.join(', ')})` : ''}.`);
  }

  if (prevention.length > 0) {
    const overdue = prevention.filter((p) => p.state === 'overdue').length;
    const now = prevention.filter((p) => p.state === 'now').length;
    const soon = prevention.filter((p) => p.state === 'soon').length;
    extra.push(`Профилактика: просрочено ${overdue}, сейчас ${now}, скоро ${soon} — начните с просроченных пунктов.`);
  } else {
    extra.push('Профилактика: активных пунктов «сдать/пройти» нет.');
  }

  const summary = `Итого за ${days} дн. (${from} — ${to}): событий ${counts.events}, записей дневника ${counts.diaryDays}, визитов анализов ${counts.labVisits}, точек веса ${counts.weightPoints}, эпизодов ${counts.episodes}.`;
  const merged = [...base, ...extra];
  const head = merged.slice(0, 4);
  const out = [...head, summary].slice(0, 5);
  return out;
}

/**
 * D3: структурный отчёт за 30 или 90 дней (текущий период vs предыдущий той же
 * длины). Все числа — из входных данных; при отсутствии данных — `null`/0 счётчики
 * и честные выводы.
 */
export function buildHealthPeriodReport(input: HealthTimelineInput, days: HealthReportDays): HealthPeriodReport {
  const span: HealthReportDays = days === 90 ? 90 : 30;
  const now = input.now || new Date();
  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -(span - 1));
  const previousTo = shiftIsoDate(from, -1);
  const previousFrom = shiftIsoDate(previousTo, -(span - 1));
  const comparison = compareHealthPeriods(input, {
    aFrom: previousFrom,
    aTo: previousTo,
    bFrom: from,
    bTo: today,
  });

  const entries = input.entries || [];
  const labs = input.labs || [];
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const inCur = (d: string): boolean => isIsoDate(d) && d >= from && d <= today;

  const entriesIn = entries.filter((e) => inCur(typeof e?.date === 'string' ? e.date.slice(0, 10) : ''));
  const diaryDays = entriesIn.length;
  const painDates = new Set<string>();
  const symptomDates = new Set<string>();
  for (const e of entriesIn) {
    const d = e.date.slice(0, 10);
    const score = dailyPainScore(e.pain);
    if (score != null && score > 0) painDates.add(d);
    if (Array.isArray(e.symptoms) && e.symptoms.some((s) => String(s?.name ?? '').trim())) symptomDates.add(d);
  }

  const labDates = new Set<string>();
  for (const p of labs) {
    const d = typeof p?.date === 'string' ? p.date.slice(0, 10) : '';
    if (inCur(d)) labDates.add(d);
  }
  const markersAll = collectLabOutMarkers(labs, sex).filter((m) => inCur(m.date));
  const labsOut: HealthReportLabOut[] = markersAll.map((m) => ({
    ...m,
    statusLabel: HEALTH_LAB_STATUS_LABELS[m.status],
  }));

  const weightPoints = normalizeWeightPoints(input.weightLog).filter((p) => inCur(p.date));
  const episodes = buildHealthEpisodes(entries, resolveAnnotations(input), { now });
  const episodesIn = episodes.filter((ep) => ep.end >= from && ep.start <= today);

  const preventionItems = resolvePrevention(input);
  const prevention: HealthReportPreventionItem[] = preventionItems
    .filter((it) => !!it && !!it.id)
    .map((it) => ({
      id: it.id,
      title: it.title,
      state: it.state,
      stateLabel: PREVENTION_STATE_LABELS[it.state],
      dueDate: it.dueDate || null,
      detail: it.detail,
    }));
  const preventionOverdue = prevention.filter((p) => p.state === 'overdue').length;

  const timelineEvents = buildHealthTimeline(input, { rangeDays: span });

  const zoneAcc = new Map<string, { peak: number; sum: number; days: number }>();
  for (const e of entriesIn) {
    if (!e.pain?.zones) continue;
    const normalized = normalizeZonesToDetail(e.pain.zones);
    for (const [zone, raw] of Object.entries(normalized)) {
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) continue;
      const v = Math.min(10, value);
      const cur = zoneAcc.get(zone) || { peak: 0, sum: 0, days: 0 };
      cur.peak = Math.max(cur.peak, v);
      cur.sum += v;
      cur.days += 1;
      zoneAcc.set(zone, cur);
    }
  }
  const topPainZones: HealthReportZone[] = [...zoneAcc.entries()]
    .map(([zone, acc]) => ({
      zone,
      label: BODY_ZONE_BY_ID[zone]?.label || zone,
      peak: roundNum(acc.peak, 1),
      days: acc.days,
      avg: roundNum(acc.sum / acc.days, 1),
    }))
    .sort((a, b) => b.peak - a.peak || b.days - a.days || b.avg - a.avg || a.label.localeCompare(b.label, 'ru'))
    .slice(0, 5);

  const counts: HealthPeriodReportCounts = {
    events: timelineEvents.length,
    diaryDays,
    painDays: painDates.size,
    symptomDays: symptomDates.size,
    labVisits: labDates.size,
    labsOut: markersAll.length,
    weightPoints: weightPoints.length,
    episodes: episodesIn.length,
    preventionOverdue,
  };

  const metrics = comparison.metrics;
  const topChanges = metrics
    .filter((m) => m.delta != null && m.delta !== 0)
    .sort(
      (a, b) =>
        Math.abs(b.deltaPct ?? 0) - Math.abs(a.deltaPct ?? 0) ||
        Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0) ||
        a.label.localeCompare(b.label, 'ru'),
    )
    .slice(0, 3);

  const conclusions = buildReportConclusions({
    days: span,
    from,
    to: today,
    counts,
    metrics,
    labsOut,
    topPainZones,
    prevention,
  });

  return {
    schema: 'he.health.period-report.v1',
    days: span,
    from,
    to: today,
    previousFrom,
    previousTo,
    generatedAt: now.toISOString(),
    counts,
    metrics,
    topChanges,
    labsOut,
    topPainZones,
    prevention,
    conclusions,
  };
}

/* ── D3: рендер отчёта (HTML / текст / CSV) ─────────────────────────────── */

/** Экранирование пользовательских строк в автономном HTML отчёта. */
export function escapeHealthReportHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function fmtMetricValue(v: number | null, precision: number): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return String(roundNum(v, precision));
}

function fmtMetricDelta(m: HealthPeriodMetric): string {
  if (m.delta == null || !Number.isFinite(m.delta)) return '—';
  const sign = m.delta > 0 ? '+' : '';
  const pct = m.deltaPct != null ? ` (${m.deltaPct > 0 ? '+' : ''}${fmtNum(m.deltaPct)}%)` : '';
  return `${sign}${fmtNum(m.delta)}${m.unit ? ` ${m.unit}` : ''}${pct}`;
}

export function healthReportFileBase(report: Pick<HealthPeriodReport, 'days'>): string {
  return `health-report-${report.days}`;
}

const REPORT_CSS = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;padding:24px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f6f7f9;color:#101828}
main{max-width:860px;margin:0 auto;background:#fff;border:1px solid #d0d5dd;border-radius:14px;padding:24px}
h1{font-size:22px;line-height:1.2;margin:0 0 6px}
h2{font-size:16px;margin:22px 0 8px;padding-bottom:4px;border-bottom:1px solid #e4e7ec}
.meta{color:#475467;font-size:12px}
.muted{color:#667085;font-size:12px}
.note{border:1px solid #d0d5dd;background:#f9fafb;border-radius:10px;padding:10px 12px;font-size:12px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.card{border:1px solid #e4e7ec;border-radius:10px;padding:8px 10px}
.card b{display:block;font-size:20px;line-height:1.2;font-variant-numeric:tabular-nums}
.card span{font-size:11px;color:#667085}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{border:1px solid #e4e7ec;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f2f4f7}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
ul,ol{margin:4px 0 8px;padding-left:20px}
li{margin:2px 0}
.dir-better{color:#137a38;font-weight:600}
.dir-worse{color:#b42318;font-weight:600}
.dir-flat,.dir-nodata{color:#667085}
@media print{body{padding:0;background:#fff}main{border:0;border-radius:0;padding:0}h2{break-after:avoid}li,tr,.card{break-inside:avoid}}
@media (prefers-color-scheme:dark){body{background:#0b0f14;color:#e6edf3}main{background:#111820;border-color:#2a3542}h2{border-color:#2a3542}.meta,.muted,.card span{color:#9aa7b4}.note{background:#0f1620;border-color:#2a3542}th{background:#0f1620}th,td,.card{border-color:#2a3542}.dir-better{color:#3ddc84}.dir-worse{color:#ff5c69}}
`;

/**
 * Чистый рендер отчёта в автономный HTML (для печати/PDF): без сети и внешних
 * ресурсов, все пользовательские строки экранированы, светлая/тёмная печать.
 */
export function renderHealthPeriodReportHtml(report: HealthPeriodReport): string {
  const esc = escapeHealthReportHtml;
  const metricsRows = report.metrics
    .map(
      (m) =>
        `<tr><td>${esc(m.label)}</td><td class="num">${esc(fmtMetricValue(m.a, m.precision))}${m.unit ? ` ${esc(m.unit)}` : ''}</td><td class="num">${esc(fmtMetricValue(m.b, m.precision))}${m.unit ? ` ${esc(m.unit)}` : ''}</td><td class="num">${esc(fmtMetricDelta(m))}</td><td class="dir-${esc(m.direction)}">${esc(healthMetricDirectionLabel(m))}</td></tr>`,
    )
    .join('');

  const changesBlock = report.topChanges.length
    ? `<ul>${report.topChanges
        .map(
          (m) =>
            `<li><b>${esc(m.label)}</b>: ${esc(fmtMetricValue(m.a, m.precision))} → ${esc(fmtMetricValue(m.b, m.precision))}${m.unit ? ` ${esc(m.unit)}` : ''} · ${esc(fmtMetricDelta(m))} · <span class="dir-${esc(m.direction)}">${esc(healthMetricDirectionLabel(m))}</span></li>`,
        )
        .join('')}</ul>`
    : '<p class="muted">Существенных изменений между периодами нет или данных недостаточно.</p>';

  const labsBlock = report.labsOut.length
    ? `<table><thead><tr><th>Дата</th><th>Код</th><th>Маркер</th><th class="num">Значение</th><th>Статус</th></tr></thead><tbody>${report.labsOut
        .map(
          (m) =>
            `<tr><td>${esc(m.date)}</td><td>${esc(m.code)}</td><td>${esc(m.name)}</td><td class="num">${esc(fmtNum(m.value))}${m.unit ? ` ${esc(m.unit)}` : ''}</td><td>${esc(m.statusLabel)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : `<p class="muted">${esc(report.counts.labVisits === 0 ? 'Анализов за период нет.' : 'Маркеров вне нормы не выявлено.')}</p>`;

  const zonesBlock = report.topPainZones.length
    ? `<table><thead><tr><th>Зона</th><th class="num">Пик /10</th><th class="num">Дней</th><th class="num">Средняя /10</th></tr></thead><tbody>${report.topPainZones
        .map(
          (z) =>
            `<tr><td>${esc(z.label)}</td><td class="num">${esc(fmtNum(z.peak))}</td><td class="num">${esc(String(z.days))}</td><td class="num">${esc(fmtNum(z.avg))}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p class="muted">Зон боли за период нет.</p>';

  const preventionBlock = report.prevention.length
    ? `<table><thead><tr><th>Пункт</th><th>Статус</th><th>Срок</th></tr></thead><tbody>${report.prevention
        .map(
          (p) =>
            `<tr><td>${esc(p.title)}<br><span class="muted">${esc(p.detail)}</span></td><td>${esc(p.stateLabel)}</td><td>${esc(p.dueDate || '—')}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p class="muted">Активных пунктов профилактики нет.</p>';

  const conclusionsBlock = report.conclusions.length
    ? `<ol>${report.conclusions.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>`
    : '<p class="muted">Данных для выводов недостаточно.</p>';

  const cards: Array<{ label: string; value: string }> = [
    { label: 'событий', value: String(report.counts.events) },
    { label: 'дней с болью', value: String(report.counts.painDays) },
    { label: 'дней с симптомами', value: String(report.counts.symptomDays) },
    { label: 'маркеров вне нормы', value: String(report.counts.labsOut) },
    { label: 'точек веса', value: String(report.counts.weightPoints) },
    { label: 'эпизодов', value: String(report.counts.episodes) },
    { label: 'просрочено профилактики', value: String(report.counts.preventionOverdue) },
  ];
  const cardsBlock = cards
    .map((c) => `<div class="card"><b>${esc(c.value)}</b><span>${esc(c.label)}</span></div>`)
    .join('');

  const title = `Отчёт «Здоровье» за ${report.days} дн.`;
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<p class="meta">Период: ${esc(report.from)} — ${esc(report.to)} · сравнение с ${esc(report.previousFrom)} — ${esc(report.previousTo)} · сформирован ${esc(report.generatedAt)}</p>
<p class="note">Отчёт носит информационный характер и не является диагнозом или лечением. Интерпретацию анализов и боли обсуждайте с врачом; при острой боли, травме или ухудшении состояния обратитесь к специалисту.</p>
<section data-report-section="summary"><h2>Сводка</h2><div class="cards">${cardsBlock}</div></section>
<section data-report-section="dynamics"><h2>Динамика к прошлому периоду (Δ = B − A)</h2><table><thead><tr><th>Метрика</th><th class="num">A · прошлый период</th><th class="num">B · текущий период</th><th class="num">Δ</th><th>Направление</th></tr></thead><tbody>${metricsRows}</tbody></table></section>
<section data-report-section="changes"><h2>Топ-3 изменения</h2>${changesBlock}</section>
<section data-report-section="labs"><h2>Анализы вне нормы</h2>${labsBlock}</section>
<section data-report-section="pain"><h2>Топ зон боли</h2>${zonesBlock}</section>
<section data-report-section="prevention"><h2>Профилактика</h2>${preventionBlock}</section>
<section data-report-section="conclusions"><h2>Выводы и рекомендации</h2>${conclusionsBlock}</section>
<p class="muted">BodyBuildHealth · Студия «Здоровье» · офлайн, без сети</p>
</main>
</body>
</html>`;
}

/** Текстовый фолбэк отчёта (для шаринга/буфера при заблокированном окне печати). */
export function renderHealthPeriodReportText(report: HealthPeriodReport): string {
  const lines: string[] = [];
  lines.push(`Отчёт «Здоровье» за ${report.days} дн. (${report.from} — ${report.to})`);
  lines.push(
    `Событий: ${report.counts.events} · дней с болью: ${report.counts.painDays} · дней с симптомами: ${report.counts.symptomDays} · маркеров вне нормы: ${report.counts.labsOut} · точек веса: ${report.counts.weightPoints} · эпизодов: ${report.counts.episodes}`,
  );
  lines.push('Динамика (A прошлый → B текущий):');
  for (const m of report.metrics) {
    lines.push(
      `- ${m.label}: ${fmtMetricValue(m.a, m.precision)} → ${fmtMetricValue(m.b, m.precision)}${m.unit ? ` ${m.unit}` : ''}; Δ ${fmtMetricDelta(m)}; ${healthMetricDirectionLabel(m)}`,
    );
  }
  if (report.labsOut.length > 0) {
    lines.push(
      `Анализы вне нормы: ${report.labsOut.map((l) => `${l.date} ${l.code} ${fmtNum(l.value)} (${l.statusLabel})`).join('; ')}`,
    );
  }
  if (report.topPainZones.length > 0) {
    lines.push(
      `Топ зон боли: ${report.topPainZones.map((z) => `${z.label} пик ${fmtNum(z.peak)}/10, ${z.days} дн.`).join('; ')}`,
    );
  }
  lines.push('Выводы:');
  report.conclusions.forEach((c, i) => lines.push(`${i + 1}. ${c}`));
  lines.push('Отчёт информационный, не диагноз.');
  return lines.join('\n');
}

/** Строки CSV отчёта (табличный экспорт: сводка, динамика, изменения, анализы, боль, профилактика, выводы). */
export function healthPeriodReportCsvRows(report: HealthPeriodReport): string[][] {
  const rows: string[][] = [];
  rows.push(['секция', 'id', 'показатель', 'значение', 'единица', 'период/дата', 'направление', 'комментарий']);
  rows.push([
    'отчёт',
    'period',
    'Период',
    `${report.from} — ${report.to}`,
    'дн.',
    String(report.days),
    '',
    `сформирован ${report.generatedAt}; сравнение с ${report.previousFrom} — ${report.previousTo}`,
  ]);
  const counts: Array<[string, string, number]> = [
    ['events', 'Событий за период', report.counts.events],
    ['diaryDays', 'Записей дневника', report.counts.diaryDays],
    ['painDays', 'Дней с болью', report.counts.painDays],
    ['symptomDays', 'Дней с симптомами', report.counts.symptomDays],
    ['labVisits', 'Визитов анализов', report.counts.labVisits],
    ['labsOut', 'Маркеров вне нормы', report.counts.labsOut],
    ['weightPoints', 'Точек веса', report.counts.weightPoints],
    ['episodes', 'Эпизодов боли/симптомов', report.counts.episodes],
    ['preventionOverdue', 'Просрочено профилактики', report.counts.preventionOverdue],
  ];
  for (const [id, label, value] of counts) {
    rows.push(['сводка', id, label, String(value), '', `${report.from} — ${report.to}`, '', '']);
  }
  for (const m of report.metrics) {
    rows.push([
      'динамика',
      m.id,
      m.label,
      fmtMetricValue(m.b, m.precision),
      m.unit,
      `${report.previousFrom} — ${report.previousTo} → ${report.from} — ${report.to}`,
      healthMetricDirectionLabel(m),
      `A=${fmtMetricValue(m.a, m.precision)}; B=${fmtMetricValue(m.b, m.precision)}; Δ=${fmtMetricDelta(m)}`,
    ]);
  }
  for (const m of report.topChanges) {
    rows.push([
      'топ-изменение',
      m.id,
      m.label,
      fmtMetricValue(m.b, m.precision),
      m.unit,
      `${report.previousFrom} — ${report.previousTo} → ${report.from} — ${report.to}`,
      healthMetricDirectionLabel(m),
      `A=${fmtMetricValue(m.a, m.precision)}; Δ=${fmtMetricDelta(m)}`,
    ]);
  }
  for (const l of report.labsOut) {
    rows.push(['анализы', `${l.date}:${l.code}`, l.name, fmtNum(l.value), l.unit, l.date, l.statusLabel, l.code]);
  }
  for (const z of report.topPainZones) {
    rows.push([
      'боль',
      z.zone,
      z.label,
      fmtNum(z.peak),
      '/10',
      `${report.from} — ${report.to}`,
      '',
      `дней=${z.days}; средняя=${fmtNum(z.avg)}`,
    ]);
  }
  for (const p of report.prevention) {
    rows.push(['профилактика', p.id, p.title, p.stateLabel, '', p.dueDate || '', p.state, p.detail]);
  }
  report.conclusions.forEach((c, i) => {
    rows.push(['вывод', `c${i + 1}`, c, '', '', `${report.from} — ${report.to}`, '', '']);
  });
  return rows;
}

/** CSV отчёта (разделитель — запятая, RFC-экранирование кавычек/переносов). */
export function buildHealthPeriodReportCsv(report: HealthPeriodReport): string {
  return healthPeriodReportCsvRows(report)
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}
