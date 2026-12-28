/**
 * diagnostic-studio-stages.ts — контракт «снимка этапа» студии (волны 2–3).
 *
 * Адаптеры направлений (`diagnostic-studio-adapter-*.ts`) собирают снимок из
 * существующих localStorage-состояний и движков хабов. Студия ничего не
 * пересчитывает сама: она показывает то, что вернули движки, и честные
 * «данных недостаточно», когда входных данных нет.
 *
 * Правила:
 *  - гипотеза — всегда гипотеза с уверенностью, не диагноз;
 *  - дельта — только при сопоставимых метрике/единицах/условиях;
 *  - пустой снимок — валидный снимок с честной заметкой, а не выдуманные числа.
 */
import type { DiagDirectionId, DiagStageId } from './diagnostic-studio-model';
import type { DiagFactKind, DiagConfidence } from './diagnostic-studio-case';

export type DiagTone = 'ok' | 'warn' | 'danger' | 'info' | 'muted';

export interface DiagFactItem {
  id: string;
  kind: DiagFactKind;
  label: string;
  /** Значение, уже готовое к показу (с единицей, если есть). */
  value: string;
  /** Числовое значение для кейса (если применимо). */
  numeric?: number;
  unit?: string;
  at?: string;
  sourceRef?: string;
}

export interface DiagGapItem {
  id: string;
  label: string;
  /** Вкладка хаба, где это заполняется (если есть). */
  tab?: string;
}

export interface DiagHypothesisItem {
  id: string;
  label: string;
  confidence: DiagConfidence;
  /** Факты/сигналы, которые поддерживают гипотезу. */
  supporting: string[];
  /** Что говорит против / чего не хватает для уверенности. */
  contradicting?: string[];
  /** Движковый id причины (cause id) — для прозрачности. */
  causeRef?: string;
}

export interface DiagCorrectionItem {
  id: string;
  priority: 1 | 2 | 3;
  title: string;
  goal?: string;
  dose?: string;
  cue?: string;
  regression?: string;
  progression?: string;
  /** «Почему это» — rationale движка (если есть). */
  why?: string;
  sourceRef?: string;
  /** Вкладка хаба, где коррекцию можно перенести в план. */
  targetTab?: string;
  /** id упражнения каталога для deep-link в «Лабораторию упражнений». */
  exerciseId?: string;
}

export interface DiagExerciseItem {
  id: string;
  title: string;
  target?: string;
  dosage?: string;
  cue?: string;
  regression?: string;
  progression?: string;
  equipment?: string;
  exerciseId?: string;
  sourceRef?: string;
}

export interface DiagTechniqueItem {
  error: string;
  cue: string;
  drill?: string;
  recheck?: string;
  sourceRef?: string;
}

export interface DiagDynamicsPoint {
  at: string;
  label?: string;
  value: number;
}

export interface DiagDynamicsSeries {
  id: string;
  label: string;
  unit?: string;
  points: DiagDynamicsPoint[];
}

export interface DiagDynamicsDelta {
  id: string;
  label: string;
  text: string;
  tone: DiagTone;
}

export interface DiagRetestItem {
  id: string;
  label: string;
  /** Вкладка хаба, где выполняется повторный тест. */
  tab?: string;
  hint?: string;
}

export interface DiagDynamicsModel {
  series: DiagDynamicsSeries[];
  deltas: DiagDynamicsDelta[];
  retests: DiagRetestItem[];
  /** Честная заметка, почему сравнения нет (если так). */
  note?: string;
}

export interface DiagDirectionSnapshot {
  direction: DiagDirectionId;
  builtAt: string;
  facts: DiagFactItem[];
  gaps: DiagGapItem[];
  /** Красные флаги (строки-предупреждения: остановиться / к врачу). */
  redFlags: string[];
  hypotheses: DiagHypothesisItem[];
  corrections: DiagCorrectionItem[];
  exercises: DiagExerciseItem[];
  technique: DiagTechniqueItem | null;
  dynamics: DiagDynamicsModel;
  evidenceIds: string[];
  /** Пояснение о полноте данных (например, «профиль не заполнен»). */
  note?: string;
}

export const DIAG_CONFIDENCE_RU: Record<DiagConfidence, string> = {
  low: 'низкая',
  medium: 'средняя',
  high: 'высокая',
};

export const DIAG_CONFIDENCE_EN: Record<DiagConfidence, string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
};

/** Движковые шкалы уверенности → три уровня кейса. */
export function normalizeConfidence(value: unknown): DiagConfidence {
  const s = String(value ?? '').toLowerCase();
  if (s === 'high' || s === 'высокая') return 'high';
  if (s === 'med' || s === 'medium' || s === 'средняя') return 'medium';
  return 'low';
}

export function emptyDynamics(note?: string): DiagDynamicsModel {
  return { series: [], deltas: [], retests: [], ...(note ? { note } : {}) };
}

export function emptySnapshot(
  direction: DiagDirectionId,
  now: Date = new Date(),
  note?: string,
): DiagDirectionSnapshot {
  return {
    direction,
    builtAt: now.toISOString(),
    facts: [],
    gaps: [],
    redFlags: [],
    hypotheses: [],
    corrections: [],
    exercises: [],
    technique: null,
    dynamics: emptyDynamics(),
    evidenceIds: [],
    ...(note ? { note } : {}),
  };
}

/** Безопасный парсинг JSON из localStorage в адаптерах. */
export function readJsonRecord(key: string): Record<string, unknown> | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function readJsonArray(key: string): unknown[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Число из значения поля: пустое/отсутствующее/нечисловое → null (никогда не 0
 * «по умолчанию» — иначе пустое поле превращается в выдуманный замер).
 */
export function numOf(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' && typeof v !== 'boolean') return null;
  const s = String(v).trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function strOf(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** Сегодняшняя ISO-дата (локальная полночь) для сроков ретеста. */
export function isoDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
