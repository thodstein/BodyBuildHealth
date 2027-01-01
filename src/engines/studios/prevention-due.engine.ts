/**
 * prevention-due.engine.ts — Pr1/Pr4 студии «Здоровье» (HS-волна 1).
 *
 * Календарь «сдать / пройти»: 4 состояния (просрочено → сейчас → скоро → план).
 * Источник — требования анализов по фазе (`REQUIRED_LABS_PER_PHASE`), фактически
 * сданные маркеры (`labs` из labs_log) и 4-недельный шаг пересдачи (Pr4).
 *
 * Чистый модуль: никаких обращений к localStorage/сети.
 */
import type { LabPoint } from '../../core/types';
import { REQUIRED_LABS_PER_PHASE } from '../../core/constants';
import { LAB_MARKER_MAP } from '../../data/lab-marker-map';

export type PreventionState = 'overdue' | 'now' | 'soon' | 'planned';

export const PREVENTION_STATE_LABELS: Record<PreventionState, string> = {
  overdue: 'Просрочено',
  now: 'Сейчас',
  soon: 'Скоро',
  planned: 'План',
};

export const PREVENTION_STATE_RANK: Record<PreventionState, number> = {
  overdue: 0,
  now: 1,
  soon: 2,
  planned: 3,
};

export interface PreventionItem {
  id: string;
  title: string;
  state: PreventionState;
  /** Дата, к которой привязано действие (ISO), если есть. */
  dueDate?: string;
  detail: string;
  markers?: string[];
  source: 'labs' | 'retest';
}

export interface PreventionInput {
  labs?: LabPoint[];
  phase?: string;
  now?: Date;
}

/** Фаза профиля → ключ REQUIRED_LABS_PER_PHASE. Пустая фаза = «вне курса» → baseline. */
export function resolvePreventionPhaseKey(phase?: string): string {
  const p = (phase || '').toLowerCase();
  if (p === 'course' || p === 'on_cycle') return 'on_cycle';
  if (p === 'bridge') return 'bridge';
  if (p === 'pct') return 'pct';
  if (p === 'post_pct') return 'post_pct';
  if (p === 'fertility') return 'fertility';
  return 'baseline';
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysBetween(fromIso: string, to: Date): number {
  const t = new Date(fromIso + 'T00:00:00').getTime();
  if (Number.isNaN(t)) return Number.NaN;
  return Math.floor((to.getTime() - t) / 86400000);
}

function systemName(system: string): string {
  const s = String(system || '').toLowerCase();
  const map: Record<string, string> = {
    hepatic: 'Печень',
    cardio: 'Сердце и сосуды',
    renal: 'Почки',
    endocrine: 'Гормоны',
    hematologic: 'Кровь',
    metabolic: 'Метаболизм',
    inflammatory: 'Воспаление',
    thyroid: 'Щитовидная железа',
    other: 'Прочее',
  };
  return map[s] || s || 'Прочее';
}

/**
 * План «сдать / пересдать»: группы несданных маркеров по системам (по требованиям
 * текущей фазы) + ближайшая пересдача панели (шаг 4 недели от последнего бланка).
 */
export function buildPreventionPlan(input: PreventionInput): PreventionItem[] {
  const now = input.now || new Date();
  const labs = input.labs || [];
  const present = new Set<string>();
  let lastDate = '';
  for (const p of labs) {
    const code = String(p?.code || '').toUpperCase();
    if (code) present.add(code);
    const d = String(p?.date || '');
    if (d && d > lastDate) lastDate = d;
  }
  const phaseKey = resolvePreventionPhaseKey(input.phase);
  const required = REQUIRED_LABS_PER_PHASE[phaseKey] || [];
  const missing = required.filter((c) => !present.has(String(c).toUpperCase()));
  const hasLabs = labs.length > 0;
  const weeksSince = lastDate ? Math.max(0, daysBetween(lastDate, now) / 7) : Number.POSITIVE_INFINITY;

  const items: PreventionItem[] = [];

  // Группы несданных маркеров по системам.
  const bySystem = new Map<string, string[]>();
  for (const code of missing) {
    const info = LAB_MARKER_MAP.find((m) => String(m.marker || '').toUpperCase() === code.toUpperCase());
    const sys = String(info?.system || 'other').toLowerCase();
    if (!bySystem.has(sys)) bySystem.set(sys, []);
    bySystem.get(sys)!.push(String(info?.name || code));
  }
  let stateForMissing: PreventionState;
  if (!hasLabs) stateForMissing = 'overdue';
  else if (weeksSince >= 8) stateForMissing = 'overdue';
  else if (weeksSince >= 4) stateForMissing = 'now';
  else stateForMissing = 'planned';
  for (const [sys, names] of bySystem) {
    items.push({
      id: `labs:${phaseKey}:${sys}`,
      title: `Досдать: ${systemName(sys)}`,
      state: stateForMissing,
      dueDate: lastDate ? addDaysIso(lastDate, 28) : undefined,
      detail: `${names.length} марк. вне последнего бланка: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}`,
      markers: names,
      source: 'labs',
    });
  }

  // Pr4: пересдача панели — 4 недели от последнего бланка.
  if (lastDate) {
    const dueDate = addDaysIso(lastDate, 28);
    const daysUntil = daysBetween(dueDate, now) * -1; // >0 — срок ещё не пришёл
    let state: PreventionState = 'planned';
    if (daysUntil <= 0) state = 'overdue';
    else if (daysUntil <= 7) state = 'now';
    else if (daysUntil <= 30) state = 'soon';
    items.push({
      id: 'retest:panel',
      title: 'Пересдача панели анализов',
      state,
      dueDate,
      detail: `Последний бланк: ${lastDate} · следующая точка: ${dueDate} (шаг 4 недели)`,
      source: 'retest',
    });
  }

  return items
    .sort((a, b) => PREVENTION_STATE_RANK[a.state] - PREVENTION_STATE_RANK[b.state] || a.id.localeCompare(b.id))
    .slice(0, 12);
}

export function summarizePrevention(items: PreventionItem[]): Record<PreventionState, number> {
  const out: Record<PreventionState, number> = { overdue: 0, now: 0, soon: 0, planned: 0 };
  for (const it of items) out[it.state] += 1;
  return out;
}
