/**
 * diagnostic-studio-case.ts — «Диагностический кейс» студии (волна 4).
 *
 * Сквозной локальный кейс одного направления: факты → гипотезы → коррекции →
 * упражнения → техника → повторные проверки. Кейс НЕ считает пороги и НЕ
 * дублирует движки: он связывает результаты существующих хабов и историю.
 *
 * Инварианты:
 *  - храним только на устройстве (`he_diag_cases_v1`), без сети и без облака;
 *  - минимум полей: никаких ФИО/контактов/свободных заметок «на всякий случай»;
 *  - повреждённый JSON и чужие поля не ломают чтение (валидация + обрезка);
 *  - запись — атомарная (одна операция setItem), ошибки квоты не бросаем наружу;
 *  - статус «retest-due» вычисляется по дате, а не только хранится.
 */
import type { DiagDirectionId } from './diagnostic-studio-model';
import { diagDayMs } from './diagnostic-studio-i18n';

export const DIAG_CASES_KEY = 'he_diag_cases_v1';
export const DIAG_CASE_SCHEMA = 'bodybuildhealth.diagcase.v1';
/** Больше 50 кейсов на устройстве не держим: старые draft-кейсы вытесняются. */
export const DIAG_CASES_MAX = 50;

export type DiagCaseStatus = 'draft' | 'active' | 'retest-due' | 'closed';
export type DiagConfidence = 'low' | 'medium' | 'high';
export type DiagFactKind = 'test' | 'measure' | 'video' | 'diary' | 'profile';

export interface DiagCaseRedFlag {
  id: string;
  at: string;
  action: 'stop' | 'refer';
  label?: string;
}

export interface DiagCaseFact {
  id: string;
  kind: DiagFactKind;
  label: string;
  value: number | string | boolean;
  unit?: string;
  at: string;
  /** Откуда факт: ключ localStorage, имя движка или файл — для прозрачности. */
  sourceRef?: string;
}

export interface DiagCaseHypothesis {
  id: string;
  label: string;
  causeRef?: string;
  confidence: DiagConfidence;
  supportingFactIds: string[];
  contradictingFactIds: string[];
  /** Сигналы движка словами (не всегда ссылаются на конкретный факт кейса). */
  supportingNotes?: string[];
  contradictingNotes?: string[];
}

export interface DiagCaseCorrection {
  id: string;
  priority: 1 | 2 | 3;
  title: string;
  goal?: string;
  dose?: string;
  cue?: string;
  why?: string;
  regression?: string;
  progression?: string;
  exerciseId?: string;
  targetTab?: string;
  appliedAt?: string;
  appliedVia?: string;
  sourceRef?: string;
}

export interface DiagCaseExercise {
  id: string;
  title: string;
  target?: string;
  dosage?: string;
  cue?: string;
  regression?: string;
  progression?: string;
  equipment?: string;
  /** id упражнения в каталоге / «Лаборатории упражнений» для deep-link. */
  exerciseId?: string;
  sourceRef?: string;
}

export interface DiagCaseTechnique {
  error: string;
  cue: string;
  drill?: string;
  recheck?: string;
  sourceRef?: string;
}

export interface DiagCaseRetest {
  id: string;
  /** Какой факт повторяем (id факта или метка теста). */
  factId: string;
  dueAt: string;
  doneAt?: string;
  /** Только при сопоставимых условиях (метрика/единицы/условия). */
  delta?: number;
  unit?: string;
  conditions?: string;
}

export interface DiagnosticCase {
  id: string;
  direction: DiagDirectionId;
  createdAt: string;
  updatedAt: string;
  status: Exclude<DiagCaseStatus, 'retest-due'> | 'retest-due';
  redFlags: DiagCaseRedFlag[];
  facts: DiagCaseFact[];
  hypotheses: DiagCaseHypothesis[];
  corrections: DiagCaseCorrection[];
  exercises: DiagCaseExercise[];
  technique?: DiagCaseTechnique;
  retests: DiagCaseRetest[];
  /** Ссылки на реестр доказательности (`diagnostic-studio-evidence`). */
  evidenceIds?: string[];
}

export interface DiagCaseImportResult {
  added: number;
  updated: number;
  skipped: number;
  error?: string;
}

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;
type FullStorage = Pick<Storage, 'getItem' | 'setItem'>;

const DIRECTIONS = new Set<string>(['bb', 'movement', 'wl', 'strongman', 'arm', 'armlift']);
const STATUSES = new Set<string>(['draft', 'active', 'retest-due', 'closed']);
const CONFIDENCE = new Set<string>(['low', 'medium', 'high']);
const FACT_KINDS = new Set<string>(['test', 'measure', 'video', 'diary', 'profile']);

const asString = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return undefined;
  return s.length > max ? s.slice(0, max) : s;
};

const asIso = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return undefined;
  return new Date(t).toISOString();
};

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Дата или ISO-момент: «YYYY-MM-DD» остаётся календарным днём как есть
 * (иначе UTC-полночь сдвигала бы день в отрицательных часовых поясах),
 * полный момент нормализуется в ISO.
 */
const asDayOrIso = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (DAY_ONLY.test(s)) return Number.isFinite(Date.parse(s)) ? s : undefined;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return undefined;
  return new Date(t).toISOString();
};

const clampNum = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
};

let idCounter = 0;

/** Локальный идентификатор: crypto при наличии, иначе счётчик + время. */
export function diagId(prefix = 'dc'): string {
  idCounter += 1;
  try {
    const c = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: Crypto }).crypto : undefined;
    if (c && typeof c.getRandomValues === 'function') {
      const buf = new Uint8Array(6);
      c.getRandomValues(buf);
      const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${prefix}_${Date.now().toString(36)}_${hex}`;
    }
  } catch {
    /* среда без crypto */
  }
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function sanitizeRedFlags(v: unknown): DiagCaseRedFlag[] {
  if (!Array.isArray(v)) return [];
  const out: DiagCaseRedFlag[] = [];
  for (const raw of v.slice(0, 20)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = asString(r.id, 64);
    const at = asIso(r.at);
    const action = r.action === 'stop' || r.action === 'refer' ? r.action : null;
    if (!id || !at || !action) continue;
    const label = asString(r.label, 160);
    out.push(label ? { id, at, action, label } : { id, at, action });
  }
  return out;
}

function sanitizeFacts(v: unknown): DiagCaseFact[] {
  if (!Array.isArray(v)) return [];
  const out: DiagCaseFact[] = [];
  for (const raw of v.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = asString(r.id, 64);
    const label = asString(r.label, 200);
    const at = asDayOrIso(r.at);
    const kind = FACT_KINDS.has(String(r.kind)) ? (r.kind as DiagFactKind) : null;
    const val = r.value;
    const okVal =
      typeof val === 'boolean' ||
      (typeof val === 'number' && Number.isFinite(val)) ||
      (typeof val === 'string' && val.trim().length > 0 && val.length <= 200);
    if (!id || !label || !at || !kind || !okVal) continue;
    const fact: DiagCaseFact = { id, kind, label, value: typeof val === 'string' ? val.trim().slice(0, 200) : val, at };
    const unit = asString(r.unit, 24);
    const sourceRef = asString(r.sourceRef, 240);
    if (unit) fact.unit = unit;
    if (sourceRef) fact.sourceRef = sourceRef;
    out.push(fact);
  }
  return out;
}

function sanitizeHypotheses(v: unknown): DiagCaseHypothesis[] {
  if (!Array.isArray(v)) return [];
  const out: DiagCaseHypothesis[] = [];
  for (const raw of v.slice(0, 30)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = asString(r.id, 64);
    const label = asString(r.label, 240);
    const confidence = CONFIDENCE.has(String(r.confidence)) ? (r.confidence as DiagConfidence) : null;
    if (!id || !label || !confidence) continue;
    const ids = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr
            .map((x) => asString(x, 64))
            .filter((x): x is string => !!x)
            .slice(0, 60)
        : [];
    const notes = (arr: unknown): string[] | undefined => {
      if (!Array.isArray(arr)) return undefined;
      const list = arr
        .map((x) => asString(x, 240))
        .filter((x): x is string => !!x)
        .slice(0, 30);
      return list.length ? list : undefined;
    };
    const h: DiagCaseHypothesis = {
      id,
      label,
      confidence,
      supportingFactIds: ids(r.supportingFactIds),
      contradictingFactIds: ids(r.contradictingFactIds),
    };
    const causeRef = asString(r.causeRef, 120);
    if (causeRef) h.causeRef = causeRef;
    const supNotes = notes(r.supportingNotes);
    const conNotes = notes(r.contradictingNotes);
    if (supNotes) h.supportingNotes = supNotes;
    if (conNotes) h.contradictingNotes = conNotes;
    out.push(h);
  }
  return out;
}

function sanitizeCorrections(v: unknown): DiagCaseCorrection[] {
  if (!Array.isArray(v)) return [];
  const out: DiagCaseCorrection[] = [];
  for (const raw of v.slice(0, 60)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = asString(r.id, 64);
    const title = asString(r.title, 240);
    const pr = clampNum(r.priority, 1, 3);
    if (!id || !title || pr === undefined) continue;
    const c: DiagCaseCorrection = { id, title, priority: Math.round(pr) as 1 | 2 | 3 };
    const opt: Array<[keyof DiagCaseCorrection, string, number]> = [
      ['goal', 'goal', 200],
      ['dose', 'dose', 200],
      ['cue', 'cue', 200],
      ['why', 'why', 240],
      ['regression', 'regression', 200],
      ['progression', 'progression', 200],
      ['exerciseId', 'exerciseId', 120],
      ['targetTab', 'targetTab', 60],
      ['sourceRef', 'sourceRef', 240],
    ];
    for (const [key, field, max] of opt) {
      const val = asString(r[field], max);
      if (val) (c as unknown as Record<string, unknown>)[key] = val;
    }
    const appliedAt = asIso(r.appliedAt);
    const appliedVia = asString(r.appliedVia, 120);
    if (appliedAt) c.appliedAt = appliedAt;
    if (appliedVia) c.appliedVia = appliedVia;
    out.push(c);
  }
  return out;
}

function sanitizeExercises(v: unknown): DiagCaseExercise[] {
  if (!Array.isArray(v)) return [];
  const out: DiagCaseExercise[] = [];
  for (const raw of v.slice(0, 60)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = asString(r.id, 64);
    const title = asString(r.title, 240);
    if (!id || !title) continue;
    const ex: DiagCaseExercise = { id, title };
    const opt: Array<[keyof DiagCaseExercise, string, number]> = [
      ['target', 'target', 200],
      ['dosage', 'dosage', 200],
      ['cue', 'cue', 200],
      ['regression', 'regression', 200],
      ['progression', 'progression', 200],
      ['equipment', 'equipment', 120],
      ['exerciseId', 'exerciseId', 120],
      ['sourceRef', 'sourceRef', 240],
    ];
    for (const [key, field, max] of opt) {
      const val = asString(r[field], max);
      if (val) (ex as unknown as Record<string, unknown>)[key] = val;
    }
    out.push(ex);
  }
  return out;
}

function sanitizeTechnique(v: unknown): DiagCaseTechnique | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const error = asString(r.error, 240);
  const cue = asString(r.cue, 240);
  if (!error || !cue) return undefined;
  const t: DiagCaseTechnique = { error, cue };
  const drill = asString(r.drill, 240);
  const recheck = asString(r.recheck, 240);
  const sourceRef = asString(r.sourceRef, 240);
  if (drill) t.drill = drill;
  if (recheck) t.recheck = recheck;
  if (sourceRef) t.sourceRef = sourceRef;
  return t;
}

function sanitizeRetests(v: unknown): DiagCaseRetest[] {
  if (!Array.isArray(v)) return [];
  const out: DiagCaseRetest[] = [];
  for (const raw of v.slice(0, 60)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = asString(r.id, 64);
    const factId = asString(r.factId, 120);
    const dueAt = asDayOrIso(r.dueAt);
    if (!id || !factId || !dueAt) continue;
    const rt: DiagCaseRetest = { id, factId, dueAt };
    const doneAt = asDayOrIso(r.doneAt);
    if (doneAt) rt.doneAt = doneAt;
    const delta = typeof r.delta === 'number' && Number.isFinite(r.delta) ? r.delta : undefined;
    if (delta !== undefined) rt.delta = delta;
    const unit = asString(r.unit, 24);
    if (unit) rt.unit = unit;
    const conditions = asString(r.conditions, 200);
    if (conditions) rt.conditions = conditions;
    out.push(rt);
  }
  return out;
}

/** Валидация и очистка кейса из неизвестного JSON: чужие поля отбрасываются. */
export function sanitizeDiagCase(raw: unknown): DiagnosticCase | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id, 64);
  const direction = DIRECTIONS.has(String(r.direction)) ? (r.direction as DiagDirectionId) : null;
  const createdAt = asIso(r.createdAt);
  const updatedAt = asIso(r.updatedAt) ?? createdAt;
  if (!id || !direction || !createdAt || !updatedAt) return null;
  const status = STATUSES.has(String(r.status)) ? (r.status as DiagCaseStatus) : 'draft';
  const out: DiagnosticCase = {
    id,
    direction,
    createdAt,
    updatedAt,
    status: status as DiagnosticCase['status'],
    redFlags: sanitizeRedFlags(r.redFlags),
    facts: sanitizeFacts(r.facts),
    hypotheses: sanitizeHypotheses(r.hypotheses),
    corrections: sanitizeCorrections(r.corrections),
    exercises: sanitizeExercises(r.exercises),
    retests: sanitizeRetests(r.retests),
  };
  const technique = sanitizeTechnique(r.technique);
  if (technique) out.technique = technique;
  if (Array.isArray(r.evidenceIds)) {
    const ids = r.evidenceIds
      .map((x) => asString(x, 80))
      .filter((x): x is string => !!x)
      .slice(0, 40);
    if (ids.length) out.evidenceIds = ids;
  }
  return out;
}

export function parseDiagCases(raw: string | null): DiagnosticCase[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { cases?: unknown }).cases)
        ? (parsed as { cases: unknown[] }).cases
        : [];
    const out: DiagnosticCase[] = [];
    const seen = new Set<string>();
    for (const item of list.slice(0, DIAG_CASES_MAX * 2)) {
      const c = sanitizeDiagCase(item);
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
    return out.slice(0, DIAG_CASES_MAX);
  } catch {
    return [];
  }
}

function defaultStorage(): FullStorage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadDiagCases(storage?: ReadableStorage): DiagnosticCase[] {
  try {
    const store = storage ?? defaultStorage();
    if (!store) return [];
    return parseDiagCases(store.getItem(DIAG_CASES_KEY));
  } catch {
    return [];
  }
}

export function saveDiagCases(cases: readonly DiagnosticCase[], storage?: WritableStorage): boolean {
  try {
    const store = storage ?? defaultStorage();
    if (!store) return false;
    const payload = JSON.stringify({ schema: DIAG_CASE_SCHEMA, cases: cases.slice(0, DIAG_CASES_MAX) });
    store.setItem(DIAG_CASES_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

export function createDiagCase(direction: DiagDirectionId, now: Date = new Date()): DiagnosticCase {
  const iso = now.toISOString();
  return {
    id: diagId('case'),
    direction,
    createdAt: iso,
    updatedAt: iso,
    status: 'active',
    redFlags: [],
    facts: [],
    hypotheses: [],
    corrections: [],
    exercises: [],
    retests: [],
  };
}

/**
 * Вставка/обновление кейса. Чужие поля не сохраняются; при переполнении
 * вытесняются самые старые draft-кейсы (закрытые и активные не трогаем).
 */
export function upsertDiagCase(next: DiagnosticCase, storage?: FullStorage): DiagnosticCase[] {
  const clean = sanitizeDiagCase(next);
  if (!clean) return loadDiagCases(storage);
  const list = loadDiagCases(storage).filter((c) => c.id !== clean.id);
  list.unshift(clean);
  let trimmed = list;
  if (list.length > DIAG_CASES_MAX) {
    const draftIdx = [...list].reverse().findIndex((c) => c.status === 'draft');
    if (draftIdx >= 0) {
      const dropIndex = list.length - 1 - draftIdx;
      trimmed = list.filter((_, i) => i !== dropIndex);
    } else {
      trimmed = list.slice(0, DIAG_CASES_MAX);
    }
  }
  saveDiagCases(trimmed, storage);
  return trimmed;
}

export function removeDiagCase(id: string, storage?: FullStorage): DiagnosticCase[] {
  const next = loadDiagCases(storage).filter((c) => c.id !== id);
  saveDiagCases(next, storage);
  return next;
}

export function effectiveCaseStatus(c: DiagnosticCase, now: number = Date.now()): DiagCaseStatus {
  if (c.status === 'closed') return 'closed';
  if (c.status === 'draft') return 'draft';
  // «YYYY-MM-DD» — локальная полночь этого дня (не UTC), полный ISO — момент времени.
  const due = c.retests.some((r) => !r.doneAt && (diagDayMs(r.dueAt) ?? Infinity) <= now);
  return due ? 'retest-due' : 'active';
}

/** Ближайший незакрытый ретест кейса (или null). */
export function nextCaseRetest(c: DiagnosticCase): DiagCaseRetest | null {
  const pending = c.retests
    .filter((r) => !r.doneAt)
    .sort((a, b) => (diagDayMs(a.dueAt) ?? Infinity) - (diagDayMs(b.dueAt) ?? Infinity));
  return pending[0] ?? null;
}

/**
 * Есть ли доступная запись в localStorage (проба запись+удаление служебного ключа).
 * Нужна, чтобы UI не врал «кейс сохранён» в приватном режиме/при квоте.
 */
export function canPersistDiagCases(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const probe = 'he_diag_cases_probe_v1';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/** Покрытие шести этапов кейса — для честного прогресса «что уже есть». */
export function caseStageCoverage(
  c: DiagnosticCase,
): Record<'diagnose' | 'cause' | 'correct' | 'exercise' | 'technique' | 'retest', boolean> {
  return {
    diagnose: c.facts.length > 0 || c.redFlags.length > 0,
    cause: c.hypotheses.length > 0,
    correct: c.corrections.length > 0,
    exercise: c.exercises.length > 0 || c.corrections.some((x) => !!x.exerciseId),
    technique: !!c.technique,
    retest: c.retests.length > 0,
  };
}

/** Безопасный экспорт кейса: только известные поля, без id сессий и лишнего. */
export function exportDiagCaseJson(c: DiagnosticCase, now: Date = new Date()): string {
  const clean = sanitizeDiagCase(c);
  return JSON.stringify({ schema: DIAG_CASE_SCHEMA, exportedAt: now.toISOString(), case: clean }, null, 2);
}

/** Импорт JSON одного кейса или массива/обёртки { cases }. Ошибки — честным текстом. */
export function importDiagCases(json: string, storage?: FullStorage): DiagCaseImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { added: 0, updated: 0, skipped: 0, error: 'invalid-json' };
  }
  const items: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? Array.isArray((parsed as { cases?: unknown }).cases)
        ? ((parsed as { cases: unknown[] }).cases as unknown[])
        : (parsed as { case?: unknown }).case
          ? [(parsed as { case: unknown }).case]
          : [parsed]
      : [];
  const current = loadDiagCases(storage);
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of items.slice(0, DIAG_CASES_MAX)) {
    const c = sanitizeDiagCase(item);
    if (!c) {
      skipped += 1;
      continue;
    }
    const idx = current.findIndex((x) => x.id === c.id);
    if (idx >= 0) {
      // Не перезаписываем более свежую локальную версию.
      if (Date.parse(c.updatedAt) > Date.parse(current[idx].updatedAt)) {
        current[idx] = c;
        updated += 1;
      } else {
        skipped += 1;
      }
    } else if (current.length < DIAG_CASES_MAX) {
      current.push(c);
      added += 1;
    } else {
      skipped += 1;
    }
  }
  if (added || updated) saveDiagCases(current, storage);
  return { added, updated, skipped };
}
