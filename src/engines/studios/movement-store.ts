/**
 * movement-store.ts — JT W12: сохранённые результаты раздела «Движение».
 *
 * Хранилище `he_movement_results_v1` (localStorage): до 30 сессий, новые сверху.
 * Сессия — облегчённый результат анализа (без landmarks): сводка + кривые углов.
 */
import { localIsoDate } from '../../core/local-date';
import type { MovementAnalysis } from './movement-analysis.engine';
import { MOVEMENT_RESULT_DISCLAIMER, type MovementResultJson } from './movement-analysis.engine';

export const MOVEMENT_RESULTS_KEY = 'he_movement_results_v1';
export const MOVEMENT_SESSIONS_MAX = 30;

export interface MovementSession {
  id: string;
  /** Дата сессии YYYY-MM-DD. */
  date: string;
  mode: string;
  createdAt: string;
  /** Сводка без кадров (как в MovementResultJson.summary). */
  summary: MovementResultJson['summary'];
  curves: MovementResultJson['curves'];
}

function storageGet(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(MOVEMENT_RESULTS_KEY);
  } catch {
    return null;
  }
}

function storageSet(v: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MOVEMENT_RESULTS_KEY, v);
  } catch {
    /* квота/приватный режим */
  }
}

export function movementSessionId(date: string, mode: string, createdAt: string): string {
  return `${date}|${mode}|${createdAt}`;
}

/** Построить сессию из результата анализа (сводка без кадров + кривые). */
export function buildMovementSession(analysis: MovementAnalysis, date?: string, nowIso?: string): MovementSession {
  const createdAt = nowIso ?? new Date().toISOString();
  const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localIsoDate();
  const { frames, ...rest } = analysis;
  const summary = {
    ...rest,
    frames: frames.length,
    disclaimer: MOVEMENT_RESULT_DISCLAIMER,
  } as MovementResultJson['summary'];
  const curves = frames.map((f) => ({
    t: Math.round(f.t * 1000) / 1000,
    kneeL: f.kneeL != null ? Math.round(f.kneeL * 10) / 10 : null,
    kneeR: f.kneeR != null ? Math.round(f.kneeR * 10) / 10 : null,
    trunkLean: f.trunkLean != null ? Math.round(f.trunkLean * 10) / 10 : null,
  }));
  return {
    id: movementSessionId(d, analysis.mode, createdAt),
    date: d,
    mode: analysis.mode,
    createdAt,
    summary,
    curves,
  };
}

function isValidSession(raw: unknown): raw is MovementSession {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
    typeof r.mode === 'string' &&
    typeof r.createdAt === 'string' &&
    !!r.summary &&
    typeof r.summary === 'object' &&
    Array.isArray(r.curves)
  );
}

export function loadMovementSessions(): MovementSession[] {
  const raw = storageGet();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: MovementSession[] = [];
    for (const item of parsed) {
      if (!isValidSession(item)) continue;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function saveMovementSession(session: MovementSession): MovementSession[] {
  if (!isValidSession(session)) return loadMovementSessions();
  const cur = loadMovementSessions().filter((s) => s.id !== session.id);
  const next = [session, ...cur].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MOVEMENT_SESSIONS_MAX);
  storageSet(JSON.stringify(next));
  return next;
}

export function deleteMovementSession(id: string): MovementSession[] {
  const next = loadMovementSessions().filter((s) => s.id !== id);
  storageSet(JSON.stringify(next));
  return next;
}

export function latestMovementSession(): MovementSession | null {
  return loadMovementSessions()[0] ?? null;
}

export function clearMovementSessions(): void {
  storageSet('[]');
}
