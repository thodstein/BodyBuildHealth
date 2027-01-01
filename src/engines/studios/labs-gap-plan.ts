/**
 * labs-gap-plan.ts — L5 «План добора анализов» студии «Здоровье» (HS-1).
 *
 * Чего не хватает для полной панели фазы (`REQUIRED_LABS_PER_PHASE`) и для
 * активных препаратов (`DRUG_LAB_TRIGGERS`/`getActiveDrugTriggers`). Своих
 * списков и порогов не заводит: берёт существующие константы/триггеры.
 */
import type { CourseEntry, LabPoint } from '../../core/types';
import { REQUIRED_LABS_PER_PHASE, ucumInfo } from '../../core/constants';
import { getActiveDrugTriggers } from '../labs-schedule.engine';

export type LabGapPriority = 'phase' | 'drug';

export interface LabGapItem {
  code: string;
  label: string;
  priorities: LabGapPriority[];
  /** Причины: фаза/триггер препарата. */
  reasons: string[];
  /** Еженедельная частота контроля (только для триггеров препаратов). */
  frequencyWeeks?: number;
}

export interface LabsGapPlan {
  phaseKey: string;
  phaseLabel: string;
  /** Сколько маркеров фазы уже есть в анализах. */
  done: number;
  /** Сколько всего требуется фазой. */
  required: number;
  /** Доля покрытия фазы, 0–100. */
  coveragePct: number;
  /** Недостающие маркеры (сначала фаза, потом препараты), по алфавиту внутри группы. */
  items: LabGapItem[];
  /** Причины триггеров препаратов (для пояснения в UI). */
  drugReasons: string[];
}

export const LABS_PHASE_LABELS: Record<string, string> = {
  baseline: 'Базовая (до курса)',
  on_cycle: 'На курсе',
  bridge: 'Мост',
  fertility: 'Фертильность',
  pct: 'ПКТ',
  post_pct: 'После ПКТ',
};

/** Фаза профиля/курса → ключ `REQUIRED_LABS_PER_PHASE` (как в labs-schedule). */
export function normalizeLabsPhaseKey(phase?: string | null, onCourse?: boolean): string {
  const p = String(phase || '')
    .trim()
    .toLowerCase();
  if (p in REQUIRED_LABS_PER_PHASE) return p;
  if (p.includes('fertility')) return 'fertility';
  if (p.includes('post_pct') || p.includes('после')) return 'post_pct';
  if (p.includes('pct') || p.includes('пкт')) return 'pct';
  if (p.includes('bridge') || p.includes('мост')) return 'bridge';
  if (p.includes('on_cycle') || p.includes('cycle') || p.includes('курс')) return 'on_cycle';
  if (p.includes('base') || p.includes('базов')) return 'baseline';
  return onCourse ? 'on_cycle' : 'baseline';
}

/**
 * План добора: недостающие маркеры фазы + доп. анализы активных препаратов.
 * Маркер, который нужен и фазой, и препаратом, попадает один раз с двумя причинами.
 */
export function buildLabsGapPlan(input: {
  labs?: LabPoint[] | null;
  phase?: string | null;
  course?: CourseEntry[] | null;
}): LabsGapPlan {
  const has = new Set<string>();
  for (const p of input.labs || []) {
    const c = String(p?.code || '')
      .trim()
      .toUpperCase();
    if (c) has.add(c);
  }
  const course = input.course || [];
  const onCourse = course.length > 0;
  const phaseKey = normalizeLabsPhaseKey(input.phase, onCourse);
  const requiredCodes = (REQUIRED_LABS_PER_PHASE[phaseKey] || REQUIRED_LABS_PER_PHASE.baseline || []).map((c) =>
    String(c).toUpperCase(),
  );

  const map = new Map<string, LabGapItem>();
  const ensure = (code: string): LabGapItem => {
    const upper = code.toUpperCase();
    let item = map.get(upper);
    if (!item) {
      item = {
        code: upper,
        label: ucumInfo(upper)?.name || upper,
        priorities: [],
        reasons: [],
      };
      map.set(upper, item);
    }
    return item;
  };

  let done = 0;
  for (const code of requiredCodes) {
    if (has.has(code)) {
      done += 1;
      continue;
    }
    const item = ensure(code);
    if (!item.priorities.includes('phase')) item.priorities.push('phase');
    const reason = `Фаза «${LABS_PHASE_LABELS[phaseKey] || phaseKey}»`;
    if (!item.reasons.includes(reason)) item.reasons.push(reason);
  }

  const drugReasons: string[] = [];
  for (const trig of getActiveDrugTriggers(course)) {
    if (trig.reason && !drugReasons.includes(trig.reason)) drugReasons.push(trig.reason);
    for (const code of trig.extraLabs || []) {
      const upper = String(code || '')
        .trim()
        .toUpperCase();
      if (!upper || has.has(upper)) continue;
      const item = ensure(upper);
      if (!item.priorities.includes('drug')) item.priorities.push('drug');
      if (!item.reasons.includes(trig.reason)) item.reasons.push(trig.reason);
      if (item.frequencyWeeks == null || trig.frequencyWeeks < item.frequencyWeeks) {
        item.frequencyWeeks = trig.frequencyWeeks;
      }
    }
  }

  const rank: Record<LabGapPriority, number> = { phase: 0, drug: 1 };
  const items = [...map.values()].sort(
    (a, b) => rank[a.priorities[0] || 'drug'] - rank[b.priorities[0] || 'drug'] || a.label.localeCompare(b.label, 'ru'),
  );

  const required = requiredCodes.length;
  return {
    phaseKey,
    phaseLabel: LABS_PHASE_LABELS[phaseKey] || phaseKey,
    done,
    required,
    coveragePct: required > 0 ? Math.round((done / required) * 100) : 0,
    items,
    drugReasons,
  };
}
