/**
 * pl-source-index.engine.ts — индекс реальных блоков/недель/дней ПЛ-каталога.
 *
 * Второй путь ПЛ-авто (docs/PL-AUTO-SECOND-PATH-ANALYSIS-2026-12-21.md) не
 * изобретает проценты и повторы: он собирает план из реальных недель/дней
 * `LMS_CYCLES`. Этот модуль — детерминированный read-only индекс:
 *   - метрики каждой недели/дня по каноническим формулам `lms-metrics.engine`;
 *   - эмпирические ориентиры (P10/медиана/P90) по периоду и дням в неделю;
 *   - резолвинг упражнений через каталог (`findCatalogExerciseByLabel`);
 *   - предупреждения о неполных данных (нерезолвленные имена, нет load).
 *
 * Оригиналы заморожены и не мутируются; индекс мемоизируется.
 */
import { LMS_CYCLES, normalizeCycleDirection } from '../../data/lms-cycles/lms-cycle-index';
import type { SRDaySpec, SRLevel, SRPeriod, SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import type { Exercise } from '../../core/types';
import { findCatalogExerciseByLabel } from './lms-builder.engine';
import { isPseudoExercise } from './lms-metrics.engine';
import { detectLift } from './lms-to-pl';
import { derivePattern } from '../movement-pattern';
import type {
  PLMainLiftSets,
  PLMetricRange,
  PLSourceBlock,
  PLSourceBlockMetrics,
  PLSourceBucketStats,
  PLSourceDayMetrics,
  PLSourceDaySnapshot,
  PLSourceIndex,
  PLSourceWeekMetrics,
  PLSourceWeekSnapshot,
  PLSynthDayRole,
} from './pl-synth-types';

export const PL_SOURCE_INDEX_VERSION = 1;

export function isPLSynthEligibleCycle(cycle: SRCycleTemplate): boolean {
  if (!cycle?.meta) return false;
  if (normalizeCycleDirection(cycle.meta.direction) === 'bodybuilding') return false;
  // Армрестлинг живёт в своём планировщике; в ПЛ-синтезе он не должен
  // подмешиваться в троеборные блоки (см. отчёт P2-2).
  if (cycle.meta.direction === 'armwrestling') return false;
  return true;
}

/** Резолв имени упражнения из раскладки источника в запись каталога. */
export function resolvePLSourceExercise(name: string): Exercise | null {
  if (!name || isPseudoExercise(name)) return null;
  return findCatalogExerciseByLabel(name);
}

export function getPLSourceExercisePattern(name: string): string {
  const ex = resolvePLSourceExercise(name);
  if (!ex) return '';
  return String(ex.movementPattern || derivePattern(ex) || '').toLowerCase();
}

export function getPLSourceExerciseEquipment(name: string): string {
  const ex = resolvePLSourceExercise(name);
  if (!ex) return '';
  return String(ex.equipment || '').toLowerCase();
}

function emptyMainLifts(): PLMainLiftSets {
  return { squat: 0, bench: 0, deadlift: 0 };
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

interface AccMetrics {
  sets: number;
  kpsh: number;
  pctWeighted: number;
  repsWeighted: number;
  rirWeighted: number;
  rirSets: number;
  mainLiftSets: PLMainLiftSets;
  exerciseCount: number;
  loadKnown: boolean;
  unresolved: Set<string>;
}

function emptyAcc(): AccMetrics {
  return {
    sets: 0,
    kpsh: 0,
    pctWeighted: 0,
    repsWeighted: 0,
    rirWeighted: 0,
    rirSets: 0,
    mainLiftSets: emptyMainLifts(),
    exerciseCount: 0,
    loadKnown: false,
    unresolved: new Set(),
  };
}

function addExerciseToAcc(acc: AccMetrics, exercise: SRDaySpec['exercises'][number]): void {
  if (!exercise || !exercise.name || isPseudoExercise(exercise.name)) return;
  const cat = resolvePLSourceExercise(exercise.name);
  if (!cat) acc.unresolved.add(exercise.name);
  else acc.exerciseCount += 1;
  if (exercise.load) acc.loadKnown = true;
  const lift = detectLift(exercise.name, exercise.group || '');
  for (const s of exercise.sets ?? []) {
    const sets = num(s.sets);
    const reps = num(s.reps);
    const pct = Number.isFinite(Number(s.pct)) && Number(s.pct) > 0 ? Number(s.pct) : 0;
    acc.sets += sets;
    acc.kpsh += reps * sets;
    acc.pctWeighted += pct * sets;
    acc.repsWeighted += reps * sets;
    if (lift) acc.mainLiftSets[lift === 'dead' ? 'deadlift' : lift] += sets;
    if (s.rir != null && Number.isFinite(Number(s.rir))) {
      acc.rirWeighted += Number(s.rir) * sets;
      acc.rirSets += sets;
    }
  }
}

function accToMetrics(acc: AccMetrics): {
  sets: number;
  kpsh: number;
  avgPct: number;
  avgReps: number;
  rirAvg: number | null;
  mainLiftSets: PLMainLiftSets;
} {
  const sets = Math.round(acc.sets * 100) / 100;
  return {
    sets,
    kpsh: Math.round(acc.kpsh * 100) / 100,
    avgPct: sets > 0 ? Math.round((acc.pctWeighted / sets) * 10000) / 10000 : 0,
    avgReps: sets > 0 ? Math.round((acc.repsWeighted / sets) * 100) / 100 : 0,
    rirAvg: acc.rirSets > 0 ? Math.round((acc.rirWeighted / acc.rirSets) * 100) / 100 : null,
    mainLiftSets: { ...acc.mainLiftSets },
  };
}

function roleForMainLifts(sets: PLMainLiftSets, hasRealExercises: boolean): PLSynthDayRole {
  if (!hasRealExercises) return 'other';
  const total = sets.squat + sets.bench + sets.deadlift;
  if (total <= 0) return 'accessory';
  const values: Array<[Exclude<PLSynthDayRole, 'mixed' | 'accessory' | 'other'>, number]> = [
    ['squat', sets.squat],
    ['bench', sets.bench],
    ['deadlift', sets.deadlift],
  ];
  const sorted = [...values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (sorted[1][1] > 0 && sorted[1][1] >= sorted[0][1] * 0.25) return 'mixed';
  return sorted[0][0];
}

function daySnapshot(
  cycle: SRCycleTemplate,
  weekIndex: number,
  dayIndex: number,
  day: SRDaySpec | null | undefined,
): PLSourceDaySnapshot {
  const acc = emptyAcc();
  for (const ex of day?.exercises ?? []) addExerciseToAcc(acc, ex);
  const m = accToMetrics(acc);
  const metrics: PLSourceDayMetrics = {
    sets: m.sets,
    kpsh: m.kpsh,
    avgPct: m.avgPct,
    avgReps: m.avgReps,
    mainLiftSets: m.mainLiftSets,
    mainLiftCount: [m.mainLiftSets.squat, m.mainLiftSets.bench, m.mainLiftSets.deadlift].filter((v) => v > 0).length,
    exerciseCount: acc.exerciseCount,
    loadKnown: acc.loadKnown,
  };
  return {
    id: `${cycle.meta.id}:w${weekIndex + 1}:d${dayIndex + 1}`,
    cycleId: cycle.meta.id,
    cycleTitle: cycle.meta.title,
    period: cycle.meta.period,
    level: cycle.meta.level,
    direction: cycle.meta.direction,
    sessionsPerWeek: cycle.meta.sessionsPerWeek,
    weekIndex,
    dayIndex,
    layout: day ?? ({ name: '', exercises: [] } as SRDaySpec),
    metrics,
    role: roleForMainLifts(metrics.mainLiftSets, acc.exerciseCount > 0),
    unresolvedExercises: [...acc.unresolved].sort(),
  };
}

function weekSnapshot(cycle: SRCycleTemplate, weekIndex: number, layout: SRDaySpec[]): PLSourceWeekSnapshot {
  const safeLayout: SRDaySpec[] = Array.isArray(layout) ? layout : [];
  const acc = emptyAcc();
  for (const day of safeLayout) for (const ex of day?.exercises ?? []) addExerciseToAcc(acc, ex);
  const m = accToMetrics(acc);
  const metrics: PLSourceWeekMetrics = {
    weekIndex,
    weekNumber: weekIndex + 1,
    days: safeLayout.length,
    ...m,
    unresolvedExercises: [...acc.unresolved].sort(),
  };
  return {
    cycleId: cycle.meta.id,
    cycleTitle: cycle.meta.title,
    period: cycle.meta.period,
    level: cycle.meta.level,
    direction: cycle.meta.direction,
    sessionsPerWeek: cycle.meta.sessionsPerWeek,
    weekIndex,
    weekNumber: weekIndex + 1,
    layout: safeLayout,
    metrics,
  };
}

function rangeOf(values: number[]): PLMetricRange {
  if (values.length === 0) return { p10: 0, p50: 0, p90: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * q)));
    return Math.round(sorted[idx] * 100) / 100;
  };
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9) };
}

function bucketOf(weeks: PLSourceWeekSnapshot[]): PLSourceBucketStats {
  return {
    count: weeks.length,
    sets: rangeOf(weeks.map((w) => w.metrics.sets)),
    kpsh: rangeOf(weeks.map((w) => w.metrics.kpsh)),
    avgPct: rangeOf(weeks.map((w) => w.metrics.avgPct)),
  };
}

function blockMetricsOf(weekSnapshots: PLSourceWeekSnapshot[]): PLSourceBlockMetrics {
  const n = Math.max(1, weekSnapshots.length);
  const sumLift = (pick: (m: PLSourceWeekMetrics) => number): number =>
    Math.round((weekSnapshots.reduce((sum, w) => sum + pick(w.metrics), 0) / n) * 100) / 100;
  const totalDays = weekSnapshots.reduce((sum, w) => sum + Math.max(1, w.metrics.days), 0);
  const daysWith = (lift: keyof PLMainLiftSets): number =>
    weekSnapshots.reduce(
      (sum, w) =>
        sum +
        (Array.isArray(w.layout) ? w.layout : []).filter((d) =>
          (d?.exercises ?? []).some((e) => {
            const detected = detectLift(e.name, e.group || '');
            return detected === (lift === 'deadlift' ? 'dead' : lift);
          }),
        ).length,
      0,
    );
  const unresolved = [...new Set(weekSnapshots.flatMap((w) => w.metrics.unresolvedExercises))].sort();
  return {
    setsPerWeek: sumLift((m) => m.sets),
    kpshPerWeek: sumLift((m) => m.kpsh),
    avgPct: sumLift((m) => m.avgPct),
    avgReps: sumLift((m) => m.avgReps),
    mainLiftSetsPerWeek: {
      squat: sumLift((m) => m.mainLiftSets.squat),
      bench: sumLift((m) => m.mainLiftSets.bench),
      deadlift: sumLift((m) => m.mainLiftSets.deadlift),
    },
    mainLiftFrequency: {
      squat: totalDays > 0 ? Math.round((daysWith('squat') / totalDays) * 1000) / 1000 : 0,
      bench: totalDays > 0 ? Math.round((daysWith('bench') / totalDays) * 1000) / 1000 : 0,
      deadlift: totalDays > 0 ? Math.round((daysWith('deadlift') / totalDays) * 1000) / 1000 : 0,
    },
    unresolvedExercises: unresolved,
  };
}

/**
 * Чистая сборка индекса (без кэша — для тестов и проверок).
 */
export function buildPLSourceIndex(): PLSourceIndex {
  const cycles: SRCycleTemplate[] = [];
  const blocks: PLSourceBlock[] = [];
  const weeks: PLSourceWeekSnapshot[] = [];
  const days: PLSourceDaySnapshot[] = [];
  const warnings: string[] = [];
  const skipped: Array<{ cycleId: string; reason: string }> = [];

  for (const cycle of LMS_CYCLES) {
    if (normalizeCycleDirection(cycle.meta.direction) === 'bodybuilding') continue;
    if (!isPLSynthEligibleCycle(cycle)) {
      skipped.push({ cycleId: cycle.meta.id, reason: `направление ${cycle.meta.direction} вне ПЛ-синтеза` });
      continue;
    }
    cycles.push(cycle);
    if (!Array.isArray(cycle.weeks) || cycle.weeks.length === 0) {
      skipped.push({
        cycleId: cycle.meta.id,
        reason: 'нет явной многонедельной раскладки (week1+прогрессия) — не блок для синтеза',
      });
      continue;
    }

    const weekSnapshots: PLSourceWeekSnapshot[] = [];
    cycle.weeks.forEach((layout, wi) => {
      const snap = weekSnapshot(cycle, wi, layout);
      weekSnapshots.push(snap);
      weeks.push(snap);
      (Array.isArray(layout) ? layout : []).forEach((day, di) => days.push(daySnapshot(cycle, wi, di, day)));
    });

    const metrics = blockMetricsOf(weekSnapshots);
    const blockWarnings: string[] = [];
    if (!metrics.unresolvedExercises.length) {
      // пусто — все имена разрешены
    } else {
      blockWarnings.push(
        `вне каталога: ${metrics.unresolvedExercises.slice(0, 8).join(', ')}${metrics.unresolvedExercises.length > 8 ? '…' : ''}`,
      );
    }
    if (!weekSnapshots.some((w) => (w.layout ?? []).some((d) => (d.exercises ?? []).some((e) => e.load)))) {
      // load-тег не обязателен: роль дня определяется по detectLift/составу, но фиксируем факт.
    }
    const block: PLSourceBlock = {
      id: `${cycle.meta.id}:1-${cycle.weeks.length}`,
      cycleId: cycle.meta.id,
      cycleTitle: cycle.meta.title,
      period: cycle.meta.period,
      level: cycle.meta.level,
      direction: cycle.meta.direction,
      sessionsPerWeek: cycle.meta.sessionsPerWeek,
      weeks: cycle.weeks.length,
      startWeek: 1,
      endWeek: cycle.weeks.length,
      template: cycle,
      weekSnapshots,
      metrics,
      warnings: blockWarnings,
    };
    blocks.push(block);
    if (blockWarnings.length > 0) warnings.push(`${cycle.meta.id}: ${blockWarnings.join(' · ')}`);
  }

  const groups = new Map<string, PLSourceWeekSnapshot[]>();
  const groupsDays = new Map<string, PLSourceWeekSnapshot[]>();
  for (const w of weeks) {
    const key = String(w.period);
    const kd = `${w.period}|${w.sessionsPerWeek}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(w);
    if (!groupsDays.has(kd)) groupsDays.set(kd, []);
    groupsDays.get(kd)!.push(w);
  }
  const byPeriod: Record<string, PLSourceBucketStats> = {};
  for (const [key, ws] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    byPeriod[key] = bucketOf(ws);
  }
  const byPeriodDays: Record<string, PLSourceBucketStats> = {};
  for (const [key, ws] of [...groupsDays.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    byPeriodDays[key] = bucketOf(ws);
  }

  const sortedWeeks = [...weeks].sort((a, b) => a.cycleId.localeCompare(b.cycleId) || a.weekIndex - b.weekIndex);
  const sortedDays = [...days].sort(
    (a, b) => a.cycleId.localeCompare(b.cycleId) || a.weekIndex - b.weekIndex || a.dayIndex - b.dayIndex,
  );

  return {
    version: PL_SOURCE_INDEX_VERSION,
    cycles: [...cycles].sort((a, b) => a.meta.id.localeCompare(b.meta.id)),
    blocks: [...blocks].sort((a, b) => a.cycleId.localeCompare(b.cycleId) || a.startWeek - b.startWeek),
    weeks: sortedWeeks,
    days: sortedDays,
    stats: { byPeriod, byPeriodDays },
    warnings: warnings.sort(),
    skipped: skipped.sort((a, b) => a.cycleId.localeCompare(b.cycleId)),
  };
}

let cachedIndex: PLSourceIndex | null = null;

/** Мемоизированный индекс; вызывающий не должен мутировать результат. */
export function getPLSourceIndex(): PLSourceIndex {
  if (!cachedIndex) cachedIndex = buildPLSourceIndex();
  return cachedIndex;
}

/** Сброс кэша (только для тестов/диагностики). */
export function clearPLSourceIndexCache(): void {
  cachedIndex = null;
}

/** Эмпирические ориентиры периода (при наличии — по точному числу дней в неделю). */
export function getPLSourceBucketStats(
  index: PLSourceIndex,
  period: string,
  daysPerWeek?: number,
): PLSourceBucketStats | null {
  if (daysPerWeek != null) {
    const exact = index.stats.byPeriodDays[`${period}|${daysPerWeek}`];
    if (exact && exact.count > 0) return exact;
  }
  return index.stats.byPeriod[period] ?? null;
}

export function formatPLMainLiftSets(sets: PLMainLiftSets): string {
  return `присед ${sets.squat} · жим ${sets.bench} · тяга ${sets.deadlift}`;
}

/** Уровень-бакет для сравнения (тот же канон beginner/intermediate/advanced). */
export function plSynthLevelBand(level: string): 'beginner' | 'intermediate' | 'advanced' {
  const l = (level || '').toLowerCase();
  if (l === 'novice' || l === 'beginner' || l === 'новичок') return 'beginner';
  if (l === 'intermediate' || l === 'ii-kms' || l === 'средний') return 'intermediate';
  if (
    l === 'kms-ms' ||
    l === 'ii-ms' ||
    l === 'kms-msmk' ||
    l === 'ms-msmk' ||
    l === 'advanced' ||
    l === 'enhanced' ||
    l === 'elite' ||
    l === 'кмс-мс' ||
    l === 'мс-мсмк' ||
    l === 'кмс-мсмк'
  )
    return 'advanced';
  return 'intermediate';
}

/** Все доступные упражнения каталога с нужным substitutionGroup (без опоры на новые API). */
export function catalogBySubstitutionGroup(group: string): Exercise[] {
  return EXERCISE_CATALOG.filter((e) => e.substitutionGroup === group);
}

/** Все имена в блоках индекса (для тестов полноты/резолва). */
export function collectPLSourceExerciseNames(index: PLSourceIndex): string[] {
  return [
    ...new Set(
      index.weeks.flatMap((w) =>
        (Array.isArray(w.layout) ? w.layout : []).flatMap((d) => (d?.exercises ?? []).map((e) => e.name)),
      ),
    ),
  ].sort();
}

export type { SRDaySpec, SRLevel, SRPeriod };
