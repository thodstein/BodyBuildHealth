/**
 * strength-sport-sm-mock.engine.ts — mock-старт стронга = симуляция ивентов.
 *
 * Mock-неделя стронга (лог/тяга/переноски/камни/медли) — это НЕ IWF 3+3 и не
 * «соревновательный контекст»: это соревновательный день по ивентам. Сводка
 * строится из ФАКТИЧЕСКИХ сетов mock-недели плана (buildStrongmanMockFromWeek):
 * веса/pct/повторы/дистанции не додумываются — только то, что лежит в workSets.
 * buildStrongmanMock — только fallback-проекция «по ПМ» для случая, когда в
 * неделе не размечено ни одного ивента; такая сводка честно помечается в note.
 */
import {
  SM_EVENT_LABEL,
  SM_EVENT_STEP,
  buildSMEventPlan,
  buildStoneLadder,
  buildMedleyPlan,
  type SMStrategy,
} from './strength-sport-strongman-attempts.engine';
import { EVENT_META } from './strength-sport-event-types';
import { basePmFor } from './strength-sport-pool.engine';
import type { StrengthSportSet, StrengthSportWeek, StrengthSportWorkMax } from './strength-sport.types';

export type StrengthSportStrongmanMockKind = 'max' | 'reps' | 'carry' | 'ladder' | 'medley';

export interface StrengthSportStrongmanMockEvent {
  id: string;
  label: string;
  kind: StrengthSportStrongmanMockKind;
  pm?: number;
  attempts?: number[];
  weight?: number;
  reps?: number;
  pct?: number;
  distanceM?: number;
  timeCapS?: number;
  ladder?: number[];
  medley?: {
    events: { id: string; weight: number; distanceM: number; timeCapS: number }[];
    totalTimeS: number;
    timeCapS: number;
  };
  note?: string;
}

export interface StrengthSportStrongmanMock {
  strategy: SMStrategy;
  /** Номер mock-недели плана; у fallback-проекции по ПМ недели нет. */
  week?: number;
  events: StrengthSportStrongmanMockEvent[];
  totalLoadKg: number;
  note: string;
  warnings: string[];
}

// Max-ивент: заявка = reps===1 с pct>=90% из недели.
const SM_MOCK_MAX_IDS = new Set([
  'log_press',
  'axle_press',
  'circus_db_press',
  'circus_db_medley',
  'deadlift_max',
  'deadlift',
  'axle_deadlift',
  'car_deadlift_18',
  'car_deadlift_side',
  'viking_press',
]);
// Камни/загрузка: ступени = веса сетов недели.
const SM_MOCK_STONE_IDS = new Set(['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'stone_lift']);
// Переноски: вес/дистанция/кап — из недели.
const SM_MOCK_CARRY_IDS = new Set([
  'yoke_walk',
  'farmers_walk_heavy',
  'frame_carry',
  'husafell_carry',
  'sandbag_load',
  'sandbag_over_bar',
  'sandbag_carry',
  'keg_over_bar',
  'keg_load',
  'keg_toss',
  'truck_pull',
  'arm_over_arm',
  'conan_wheel',
  'shield_carry',
  'zercher_carry',
  'duck_walk',
  'sled_push_sprint',
  'sled_drag',
  'sled_push',
]);
// Ивент-снаряд, который сам по себе медли.
const SM_MOCK_MEDLEY_IDS = new Set(['circus_db_medley']);

/** id, который считается соревновательным ивентом стронга (не аксессуар). */
export function isStrongmanMockEventId(id: string): boolean {
  return SM_MOCK_MAX_IDS.has(id) || SM_MOCK_STONE_IDS.has(id) || SM_MOCK_CARRY_IDS.has(id) || id === 'deadlift';
}

// Единицы проекции для fallback (когда в неделе нет явных ивентов).
const PROJECTION_DISTANCE: Record<string, number> = {
  yoke_walk: 20,
  farmers_walk_heavy: 40,
  frame_carry: 20,
  husafell_carry: 20,
  sandbag_load: 15,
  keg_over_bar: 10,
  sandbag_carry: 30,
  conan_wheel: 30,
};
const PROJECTION_CAP: Record<string, number> = {
  yoke_walk: 60,
  farmers_walk_heavy: 75,
  frame_carry: 60,
  husafell_carry: 60,
  sandbag_load: 60,
  keg_over_bar: 60,
  sandbag_carry: 60,
  conan_wheel: 90,
};

function pctOfSet(s: StrengthSportSet, pm: number): number {
  const pct = Number(s.pct);
  if (Number.isFinite(pct) && pct > 0) return pct;
  const w = Number(s.weight);
  if (pm > 0 && Number.isFinite(w) && w > 0) return Math.round((w / pm) * 100);
  return 0;
}

function uniqNumbers(values: number[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (!(Number.isFinite(v) && v > 0)) continue;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

function roundHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

function pmFor(id: string, wm: StrengthSportWorkMax): number {
  try {
    const pm = Number(basePmFor(id, wm));
    return Number.isFinite(pm) && pm > 0 ? pm : 0;
  } catch {
    return 0;
  }
}

function totalLoadOf(events: StrengthSportStrongmanMockEvent[]): number {
  // Считаем каждый ивент один раз: medley ссылается на те же carry-события,
  // а fallback с одним circus_db_medley не должен давать «0 кг».
  const counted = new Set<string>();
  let sum = 0;
  for (const e of events) {
    if (e.kind === 'medley' && e.medley) {
      for (const sub of e.medley.events) {
        if (counted.has(sub.id)) continue;
        counted.add(sub.id);
        sum += Number(sub.weight || 0);
      }
      continue;
    }
    if (counted.has(e.id)) continue;
    counted.add(e.id);
    if (e.kind === 'max' && e.attempts?.length) sum += Number(e.attempts[e.attempts.length - 1] || 0);
    else if (e.kind === 'ladder' && e.ladder?.length) sum += Math.max(...e.ladder);
    else sum += Number(e.weight || 0);
  }
  return roundHalf(sum);
}

/**
 * Сводка mock-недели стронга по фактическим упражнениям недели плана.
 * Ничего не выдумывает: только workSets с весом > 0; упражнения без веса
 * пропускаются. Возвращает null, если в неделе нет ни одного ивента с весом —
 * тогда caller решает, строить ли fallback-проекцию.
 */
export function buildStrongmanMockFromWeek(
  week: StrengthSportWeek | undefined | null,
  workMax: StrengthSportWorkMax,
  strategy: SMStrategy = 'balanced',
): StrengthSportStrongmanMock | null {
  if (!week) return null;
  const byId = new Map<string, { name: string; sets: StrengthSportSet[] }>();
  const carrySessions: { day: number; ids: string[] }[] = [];

  for (const sess of week.sessions || []) {
    const sessionCarries: string[] = [];
    for (const ex of sess.exercises || []) {
      if (!isStrongmanMockEventId(ex.id)) continue;
      const sets = (ex.workSets || []).filter((s) => Number(s.weight) > 0);
      if (!sets.length) continue;
      const cur = byId.get(ex.id);
      if (cur) cur.sets.push(...sets);
      else byId.set(ex.id, { name: ex.name || ex.id, sets: [...sets] });
      if (SM_MOCK_CARRY_IDS.has(ex.id)) sessionCarries.push(ex.id);
    }
    const uniqCarries = [...new Set(sessionCarries)];
    if (uniqCarries.length >= 2) carrySessions.push({ day: sess.day, ids: uniqCarries });
  }

  const events: StrengthSportStrongmanMockEvent[] = [];
  const warnings: string[] = [];

  for (const [id, info] of byId) {
    const pm = pmFor(id, workMax);
    const sets = info.sets;
    const first = sets[0];
    const label = SM_EVENT_LABEL[id] || info.name || id;
    const singles = sets.filter((s) => Number(s.reps) === 1 && pctOfSet(s, pm) >= 90);

    if (SM_MOCK_MAX_IDS.has(id) && singles.length > 0) {
      // Заявки — уникальные веса в порядке возрастания, а не первые три сета:
      // в неделе бывает 3×1 на 90% + 1 на 92%, и топ-сет не должен теряться.
      const attempts = uniqNumbers(singles.map((s) => Number(s.weight))).sort((a, b) => a - b).slice(0, 3);
      const topSet = singles.reduce((a, b) => (Number(b.weight) > Number(a.weight) ? b : a));
      events.push({
        id,
        label,
        kind: 'max',
        pm: pm || undefined,
        attempts,
        weight: Math.max(...attempts),
        pct: pctOfSet(topSet, pm),
        note: `Попытки из сетов недели: ${attempts.join(' / ')} кг`,
      });
      continue;
    }
    if (SM_MOCK_STONE_IDS.has(id)) {
      const ladder = uniqNumbers(sets.map((s) => Number(s.weight)));
      events.push({
        id,
        label,
        kind: 'ladder',
        pm: pm || undefined,
        weight: Math.max(...ladder),
        ladder,
        pct: pctOfSet(first, pm),
        timeCapS: first.timeCapS,
        note: ladder.length >= 2 ? 'Ступени = веса сетов недели' : 'Серия на одном весе (ступеней в неделе нет)',
      });
      continue;
    }
    if (SM_MOCK_CARRY_IDS.has(id)) {
      events.push({
        id,
        label,
        kind: 'carry',
        pm: pm || undefined,
        weight: Number(first.weight),
        reps: first.reps,
        pct: pctOfSet(first, pm),
        distanceM: first.distanceM ?? EVENT_META[id]?.defaultDistanceM,
        timeCapS: first.timeCapS ?? EVENT_META[id]?.defaultTimeCapS,
        note: 'Вес / дистанция / кап — из недели',
      });
      continue;
    }
    events.push({
      id,
      label,
      kind: 'reps',
      pm: pm || undefined,
      weight: Number(first.weight),
      reps: first.reps,
      pct: pctOfSet(first, pm),
      timeCapS: first.timeCapS,
      note: `Повторы/время из недели${first.timeCapS ? ` · cap ${first.timeCapS}с` : ''}`,
    });
  }

  // Медли: ≥2 переноски в одной сессии дают последовательность (веса/дистанции — фактические).
  for (const { day, ids } of carrySessions) {
    const sub = ids
      .map((id) => events.find((e) => e.id === id && e.kind === 'carry'))
      .filter((e): e is StrengthSportStrongmanMockEvent => !!e);
    if (sub.length < 2) continue;
    events.push({
      id: `medley_day_${day}`,
      label: `Медли (день ${day})`,
      kind: 'medley',
      medley: {
        events: sub.map((e) => ({
          id: e.id,
          weight: Number(e.weight || 0),
          distanceM: Number(e.distanceM || 0),
          timeCapS: Number(e.timeCapS || 0),
        })),
        // Оценку времени не выдумываем: в неделе размечены только капы отдельных ивентов.
        totalTimeS: 0,
        timeCapS: 0,
      },
      note: 'Последовательность ивентов одной сессии; веса/дистанции — фактические, оценка времени в неделе не задана',
    });
  }

  if (!events.length) return null;
  return {
    strategy,
    week: week.week,
    events,
    totalLoadKg: totalLoadOf(events),
    note: `Mock-неделя ${week.week}: веса/повторы — фактические сеты недели (симуляция ивентов, не IWF 3+3)`,
    warnings,
  };
}

/**
 * Fallback-проекция mock-старта «по ПМ» (только когда в mock-неделе нет явных
 * ивентов): max → камни → переноски → медли, максимум 6 событий.
 * Эти веса НЕ фактические — в note это прямо сказано.
 */
export function buildStrongmanMock(
  workMax: StrengthSportWorkMax,
  eventIds: string[],
  strategy: SMStrategy = 'balanced',
): StrengthSportStrongmanMock | null {
  // Без ПМ basePmFor вернёт placeholder 60/80/100/120 — это не проекция атлета.
  const hasAnyMax = Object.values(workMax || {}).some((v) => Number.isFinite(Number(v)) && Number(v) > 0);
  if (!hasAnyMax) return null;
  const ids = [...new Set((eventIds || []).filter((id) => typeof id === 'string' && isStrongmanMockEventId(id)))];
  const maxIds = ids.filter((id) => SM_MOCK_MAX_IDS.has(id) && !SM_MOCK_MEDLEY_IDS.has(id) && pmFor(id, workMax) > 0);
  const stoneIds = ids.filter((id) => SM_MOCK_STONE_IDS.has(id) && !maxIds.includes(id) && pmFor(id, workMax) > 0);
  const carryIds = ids.filter((id) => SM_MOCK_CARRY_IDS.has(id) && !maxIds.includes(id) && pmFor(id, workMax) > 0);
  const medleyIds = ids.filter((id) => SM_MOCK_MEDLEY_IDS.has(id) && pmFor(id, workMax) > 0);

  const ordered = [...maxIds.slice(0, 3), ...stoneIds, ...carryIds];
  const medleyPlanned = medleyIds.length > 0 || carryIds.length >= 2;
  const selected = ordered.slice(0, medleyPlanned ? 5 : 6);

  const events: StrengthSportStrongmanMockEvent[] = [];
  const warnings: string[] = [];
  const projectionNote = 'Проекция по ПМ — не фактические веса недели';

  for (const id of selected) {
    const pm = pmFor(id, workMax);
    const label = SM_EVENT_LABEL[id] || id;
    if (maxIds.includes(id)) {
      const plan = buildSMEventPlan(id, pm, strategy);
      if (!plan) continue;
      const attempts = [plan.attempts.opener, plan.attempts.second, plan.attempts.third];
      events.push({
        id,
        label,
        kind: 'max',
        pm,
        attempts,
        weight: Math.max(...attempts),
        pct: Math.round((Math.max(...attempts) / pm) * 100),
        note: projectionNote,
      });
      continue;
    }
    if (stoneIds.includes(id)) {
      const ladder = buildStoneLadder(pm, 5, 5);
      events.push({
        id,
        label,
        kind: 'ladder',
        pm,
        weight: Math.max(...ladder),
        ladder,
        note: projectionNote,
      });
      continue;
    }
    const step = SM_EVENT_STEP[id] || 5;
    const pct = strategy === 'conservative' ? 0.85 : strategy === 'aggressive' ? 0.95 : 0.9;
    events.push({
      id,
      label,
      kind: 'carry',
      pm,
      weight: Math.round((pm * pct) / step) * step,
      reps: 1,
      pct: Math.round(pct * 100),
      distanceM: PROJECTION_DISTANCE[id] ?? EVENT_META[id]?.defaultDistanceM ?? 20,
      timeCapS: PROJECTION_CAP[id] ?? EVENT_META[id]?.defaultTimeCapS ?? 60,
      note: projectionNote,
    });
  }

  const medleyCarryIds = carryIds.filter((id) => selected.includes(id));
  const medleyIdsForPlan = medleyIds.length ? medleyIds : medleyCarryIds.length >= 2 ? medleyCarryIds : [];
  if (medleyIdsForPlan.length) {
    const plan = buildMedleyPlan(
      medleyIdsForPlan.map((id) => ({
        id,
        pm: pmFor(id, workMax),
        distanceM: PROJECTION_DISTANCE[id],
      })),
      strategy,
    );
    if (plan) {
      events.push({
        id: medleyIdsForPlan.length === 1 ? medleyIdsForPlan[0] : 'medley',
        label: medleyIdsForPlan.length === 1 ? SM_EVENT_LABEL[medleyIdsForPlan[0]] || 'Медли' : 'Медли',
        kind: 'medley',
        medley: { events: plan.events, totalTimeS: plan.totalTimeS, timeCapS: plan.timeCapS },
        note: projectionNote,
      });
    }
  }

  if (!events.length) {
    warnings.push('ПМ ивентов не заданы — mock-старт стронга не построен');
    return null;
  }
  return {
    strategy,
    week: undefined,
    events: events.slice(0, 6),
    totalLoadKg: totalLoadOf(events),
    note: 'Проекция по ПМ: в mock-неделе нет явных ивентов — веса не фактические (не IWF 3+3)',
    warnings,
  };
}
