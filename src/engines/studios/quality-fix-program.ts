/**
 * quality-fix-program.ts — мост «UserProgram ↔ очередь авто-исправлений»
 * (quality-diff.engine).
 *
 * Чистый иммутабельный слой без DOM:
 *  - fixPlanFromUserProgram — представительная неделя программы → FixPlan:
 *    ББ/hybrid — сессии недели (блок → упражнение, sets = block.sets.length);
 *    ПЛ — дни customWeeks (упражнение, sets = Σ set.sets).
 *    Выбор недели: первая рабочая (не-делод) неделя; если весь цикл — делоды,
 *    берётся первая неделя. Нет пригодной недели/упражнений → null.
 *  - applyFixToUserProgram — глубокая копия программы, в которой правка
 *    применена ко ВСЕМ неделям, где упражнение существует (dayIndex — слот
 *    сессии/дня). Подходы удерживаются в [1, 20] (границы приложения, не
 *    медицинская норма; 0 подходов — ошибка BLOCK_EMPTY_SETS в program-store);
 *    цель не найдена → структурная копия без изменений.
 */
import type { UserProgram } from '../user-program/user-program.types';
import type { FixPlan, FixPlanDay, FixPlanExercise, QualityFix } from './quality-diff.engine';

type Division = 'bb' | 'pl';

const MIN_SETS = 1;
const MAX_SETS = 20;
const DELOAD_PHASE = 'deload';

function normSpaces(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function lowerSpaces(value: unknown): string {
  return normSpaces(value).toLowerCase();
}

function isDeloadWeek(week: any): boolean {
  return !!week && (week.deload === true || week.phase === DELOAD_PHASE);
}

/** Представительная неделя: первая не-делод (рабочая), иначе первая. */
function pickWeek<T>(weeks: T[]): T | null {
  if (!Array.isArray(weeks) || weeks.length === 0) return null;
  return weeks.find((w) => !isDeloadWeek(w)) || weeks[0] || null;
}

function bbWeeksOf(program: UserProgram | null | undefined): any[] {
  const bbWeeks = (program as any)?.bb?.weeks;
  if (Array.isArray(bbWeeks) && bbWeeks.length > 0) return bbWeeks;
  const hybridWeeks = (program as any)?.hybrid?.bbWeeks;
  if (Array.isArray(hybridWeeks) && hybridWeeks.length > 0) return hybridWeeks;
  return [];
}

function plWeeksOf(program: UserProgram | null | undefined): any[] {
  const weeks = (program as any)?.pl?.customWeeks;
  return Array.isArray(weeks) ? weeks : [];
}

function plSetTotal(ex: any): number {
  const sets = Array.isArray(ex?.sets) ? ex.sets : [];
  let total = 0;
  for (const s of sets) {
    const n = Number(s?.sets);
    if (Number.isFinite(n) && n > 0) total += n;
  }
  return total;
}

function normalizeDivision(division: Division): Division {
  return division === 'pl' ? 'pl' : 'bb';
}

function deepClone(value: unknown, seen: Map<object, unknown> = new Map()): unknown {
  if (value == null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime());
  const known = seen.get(value);
  if (known !== undefined) return known;
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    seen.set(value, out);
    for (const item of value) out.push(deepClone(item, seen));
    return out;
  }
  const out: Record<string, unknown> = {};
  seen.set(value, out);
  for (const key of Object.keys(value)) {
    out[key] = deepClone((value as Record<string, unknown>)[key], seen);
  }
  return out;
}

function cloneProgram<T>(value: T): T {
  if (value == null || typeof value !== 'object') return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    // Несериализуемая программа (цикл/BigInt): структурная глубокая копия — исходник
    // никогда не мутируется правкой (раньше возвращался сам объект).
    return deepClone(value) as T;
  }
}

/**
 * Проекция UserProgram в FixPlan по представительной неделе.
 * null — нет пригодной недели или ни одного упражнения с подходами.
 */
export function fixPlanFromUserProgram(program: UserProgram | null | undefined, division: Division): FixPlan | null {
  if (!program) return null;
  const div = normalizeDivision(division);

  if (div === 'bb') {
    const week = pickWeek(bbWeeksOf(program));
    if (!week) return null;
    const sessions: any[] = Array.isArray(week.sessions) ? week.sessions : [];
    const days: FixPlanDay[] = sessions.map((session) => {
      const exercises: FixPlanExercise[] = [];
      for (const block of Array.isArray(session?.blocks) ? session.blocks : []) {
        const name = normSpaces(block?.exerciseName);
        const sets = Array.isArray(block?.sets) ? block.sets.length : 0;
        if (!name || sets <= 0) continue;
        const muscle = lowerSpaces(block?.muscle);
        exercises.push(muscle ? { name, sets, muscle } : { name, sets });
      }
      const dayName = normSpaces(session?.name);
      return dayName ? { name: dayName, exercises } : { exercises };
    });
    const hasExercise = days.some((day) => day.exercises.some((ex) => ex.sets > 0));
    return hasExercise ? { days } : null;
  }

  const week = pickWeek(plWeeksOf(program));
  if (!week) return null;
  const rawDays: any[] = Array.isArray(week.days) ? week.days : [];
  const days: FixPlanDay[] = rawDays.map((day) => {
    const exercises: FixPlanExercise[] = [];
    for (const ex of Array.isArray(day?.exercises) ? day.exercises : []) {
      const name = normSpaces(ex?.name);
      const sets = plSetTotal(ex);
      if (!name || sets <= 0) continue;
      const muscle = lowerSpaces(ex?.muscle || ex?.lift || 'core');
      exercises.push(muscle ? { name, sets, muscle } : { name, sets });
    }
    const dayName = normSpaces(day?.name);
    return dayName ? { name: dayName, exercises } : { exercises };
  });
  const hasExercise = days.some((day) => day.exercises.some((ex) => ex.sets > 0));
  return hasExercise ? { days } : null;
}

function setsDeltaOf(fix: QualityFix): number {
  const raw = Number(fix.setsDelta);
  const rounded = Number.isFinite(raw) ? Math.round(raw) : 0;
  if (fix.kind === 'add_sets') return rounded > 0 ? rounded : 1;
  if (fix.kind === 'remove_sets') return rounded < 0 ? -rounded : 1;
  return 0;
}

function scopeByDay<T>(items: T[], dayIndex: unknown): T[] | null {
  if (dayIndex === undefined || dayIndex === null) return items;
  if (typeof dayIndex !== 'number' || !Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex >= items.length) {
    return null;
  }
  return [items[dayIndex]];
}

function findBbTarget(sessions: any[], fix: QualityFix, kind: string): any | null {
  const rawName = kind === 'swap' ? normSpaces(fix.from) || normSpaces(fix.exerciseName) : normSpaces(fix.exerciseName);
  const nameWanted = rawName.toLowerCase();
  const muscleWanted = lowerSpaces(fix.muscle);
  const candidates: any[] = [];
  for (const session of sessions) {
    for (const block of Array.isArray(session?.blocks) ? session.blocks : []) {
      if (block && typeof block === 'object' && Array.isArray(block.sets) && block.sets.length > 0) {
        candidates.push(block);
      }
    }
  }
  if (nameWanted) {
    for (const block of candidates) {
      if (lowerSpaces(block.exerciseName) === nameWanted) return block;
    }
    return null;
  }
  if (muscleWanted) {
    for (const block of candidates) {
      if (lowerSpaces(block.muscle) === muscleWanted) return block;
    }
  }
  return null;
}

function applyToBbWeek(week: any, fix: QualityFix, kind: string, delta: number, swapTo: string): void {
  const sessions: any[] = Array.isArray(week?.sessions) ? week.sessions : [];
  if (sessions.length === 0) return;
  const scoped = scopeByDay(sessions, fix.dayIndex);
  if (!scoped) return;
  const block = findBbTarget(scoped, fix, kind);
  if (!block) return;
  if (kind === 'swap') {
    block.exerciseName = swapTo;
    return;
  }
  const before = block.sets.length;
  if (kind === 'add_sets') {
    const target = Math.min(MAX_SETS, before + delta);
    if (target <= before) return;
    const last = block.sets[before - 1];
    const template = last && typeof last === 'object' ? last : { reps: 8, rir: 2 };
    while (block.sets.length < target) block.sets.push({ ...template });
  } else {
    const target = Math.max(MIN_SETS, before - delta);
    if (target < before) block.sets = block.sets.slice(0, target);
  }
}

function findPlTarget(days: any[], fix: QualityFix, kind: string): any | null {
  const rawName = kind === 'swap' ? normSpaces(fix.from) || normSpaces(fix.exerciseName) : normSpaces(fix.exerciseName);
  const nameWanted = rawName.toLowerCase();
  const muscleWanted = lowerSpaces(fix.muscle);
  const candidates: any[] = [];
  for (const day of days) {
    for (const ex of Array.isArray(day?.exercises) ? day.exercises : []) {
      if (ex && typeof ex === 'object' && plSetTotal(ex) > 0) candidates.push(ex);
    }
  }
  if (nameWanted) {
    for (const ex of candidates) {
      if (lowerSpaces(ex.name) === nameWanted) return ex;
    }
    return null;
  }
  if (muscleWanted) {
    for (const ex of candidates) {
      if (lowerSpaces(ex.muscle || ex.lift || 'core') === muscleWanted) return ex;
    }
  }
  return null;
}

function applyToPlWeek(week: any, fix: QualityFix, kind: string, delta: number, swapTo: string): void {
  const days: any[] = Array.isArray(week?.days) ? week.days : [];
  if (days.length === 0) return;
  const scoped = scopeByDay(days, fix.dayIndex);
  if (!scoped) return;
  const ex = findPlTarget(scoped, fix, kind);
  if (!ex) return;
  if (kind === 'swap') {
    ex.name = swapTo;
    return;
  }
  if (!Array.isArray(ex.sets) || ex.sets.length === 0) return;
  const total = plSetTotal(ex);
  if (total <= 0) return;
  const rawTarget = kind === 'add_sets' ? total + delta : total - delta;
  const desired = kind === 'add_sets' ? Math.min(MAX_SETS, rawTarget) : Math.max(MIN_SETS, rawTarget);
  const change = desired - total;
  if (change === 0) return;
  if (change > 0) {
    const first = ex.sets[0];
    if (!first || typeof first !== 'object') return;
    const cur = Number.isFinite(Number(first.sets)) ? Math.max(0, Number(first.sets)) : 0;
    first.sets = cur + change;
    return;
  }
  let need = -change;
  for (const s of ex.sets) {
    if (need <= 0) break;
    if (!s || typeof s !== 'object') continue;
    const cur = Number.isFinite(Number(s.sets)) ? Math.max(0, Number(s.sets)) : 0;
    const take = Math.min(cur, need);
    s.sets = cur - take;
    need -= take;
  }
}

/**
 * Применить QualityFix к копии UserProgram: дельта подходов (add_sets/remove_sets)
 * и замена имени (swap) применяются ко всем неделям, где цель найдена.
 * Исходная программа не мутируется; цель не найдена → структурная копия без изменений.
 */
export function applyFixToUserProgram(program: UserProgram, fix: QualityFix, division: Division): UserProgram {
  const cloned = cloneProgram(program);
  if (!cloned || typeof cloned !== 'object') return cloned;
  if (!fix || typeof fix !== 'object') return cloned;
  const kind = typeof fix.kind === 'string' ? fix.kind : '';
  if (kind !== 'add_sets' && kind !== 'remove_sets' && kind !== 'swap') return cloned;
  const swapTo = normSpaces(fix.to);
  if (kind === 'swap' && !swapTo) return cloned;
  const delta = kind === 'swap' ? 0 : setsDeltaOf(fix);
  const div = normalizeDivision(division);
  const weeks = div === 'bb' ? bbWeeksOf(cloned) : plWeeksOf(cloned);
  for (const week of weeks) {
    if (div === 'bb') applyToBbWeek(week, fix, kind, delta, swapTo);
    else applyToPlWeek(week, fix, kind, delta, swapTo);
  }
  return cloned;
}
