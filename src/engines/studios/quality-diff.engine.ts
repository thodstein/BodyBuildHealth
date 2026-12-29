/**
 * quality-diff.engine.ts — L-Q2: очередь авто-исправлений плана с diff и undo.
 *
 * Чистый иммутабельный слой:
 *  - buildQualityFixQueue — детерминированная очередь исправлений (≤6) из
 *    замечаний качества: мало объёма → +1 подход, много → −1 подход,
 *    явная замена упражнения (kind='swap' с to) → swap;
 *  - applyQualityFix — новое дерево плана без мутации входа;
 *  - buildQualityFixDiff — построчные изменения «было → стало»;
 *  - applyQualityFixWithUndo — применение + откат к снимку оригинала.
 *
 * Пороговые значения (подходы 1..10, добавление до 6) — границы приложения
 * для безопасной правки, не медицинская норма.
 */

export interface FixPlanExercise {
  name: string;
  sets: number;
  muscle?: string;
  pattern?: string;
}

export interface FixPlanDay {
  name?: string;
  exercises: FixPlanExercise[];
}

export interface FixPlan {
  days: FixPlanDay[];
}

export interface QualityIssueLike {
  id?: string;
  kind?: string;
  message?: string;
  severity?: string;
  muscle?: string;
  dayIndex?: number;
  exerciseName?: string;
  from?: string;
  to?: string;
}

export type QualityFixKind = 'add_sets' | 'remove_sets' | 'swap' | 'move_day';

export interface QualityFix {
  id: string;
  kind: QualityFixKind;
  title: string;
  reason: string;
  dayIndex?: number;
  exerciseName?: string;
  muscle?: string;
  setsDelta?: number;
  from?: string;
  to?: string;
}

export interface QualityDiffLine {
  field: string;
  before: string;
  after: string;
}

export interface QualityDiffResult {
  fixId: string;
  title: string;
  lines: QualityDiffLine[];
  summary: string;
  changed: boolean;
}

const MAX_FIXES = 6;
const MAX_SETS = 10;
const MIN_SETS = 1;
const ADD_SETS_CAP = 6;
const LOW_TEXT_RE = /<\s*(?:mev|mv)\b/i;
const LOW_MORE_RE =
  /(?:low\s*volume|under[-\s]?volume|volume\s*(?:is\s*)?(?:too\s*)?low|too\s+low|insufficient|below\s+(?:mev|minimum|target)|недостаточ|недогруз|низк\w*\s+объ[её]м|объ[её]м\w*\s+(?:низк|мал|недостат)|ниже\s+(?:mev|mv|нормы|минимума|целев)|меньше\s+(?:mev|mv|нормы|минимума|нужного)|мало\s+(?:подходов|объ[её]ма))/i;
const HIGH_TEXT_RE =
  /(?:>\s*(?:mrv|mav|max)\b|over[-\s]?volume|too\s+(?:much|high)|excessive|high\s*volume|превыш|перегруз|слишком\s+(?:много|высок|больш)|выше\s+(?:mrv|mav|нормы|максимума|целев)|много\s+подходов|сверх\s+нормы|высок\w*\s+объ[её]м|объ[её]м\w*\s+(?:высок|велик|избыточ))/i;

const LOW_VOLUME_KINDS: ReadonlySet<string> = new Set(['low_volume', 'volume_low', 'under_volume', 'volume_under']);
const HIGH_VOLUME_KINDS: ReadonlySet<string> = new Set([
  'high_volume',
  'volume_high',
  'over_volume',
  'volume_over',
  'excess_volume',
]);

// ═══════════════════════════════════════════════════════════════════════════
// Помощники
// ═══════════════════════════════════════════════════════════════════════════

function normText(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normSpaces(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function lowerSpaces(value: unknown): string {
  return normSpaces(value).toLowerCase();
}

function planDays(plan: FixPlan): FixPlanDay[] {
  return plan && Array.isArray(plan.days) ? plan.days : [];
}

function validDayIndex(dayIndex: unknown, dayCount: number): number | undefined {
  return typeof dayIndex === 'number' && Number.isInteger(dayIndex) && dayIndex >= 0 && dayIndex < dayCount
    ? dayIndex
    : undefined;
}

function sanitizeSets(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return MIN_SETS;
  return Math.max(MIN_SETS, Math.min(MAX_SETS, Math.round(n)));
}

function dayLabel(day: FixPlanDay | undefined, index: number): string {
  const name = typeof day?.name === 'string' ? day.name.trim() : '';
  return name || `День ${index + 1}`;
}

interface TargetRef {
  dayIndex: number;
  exerciseIndex: number;
}

interface TargetQuery {
  dayIndex?: number;
  exerciseName?: string;
  muscle?: string;
}

/**
 * Поиск упражнения в плане: при заданном dayIndex — строго в этом дне
 * (невалидный индекс = цели нет), иначе по дням сверху вниз. Имя важнее мышцы.
 */
function resolveTarget(plan: FixPlan, query: TargetQuery): TargetRef | null {
  const days = planDays(plan);
  if (days.length === 0) return null;
  let scope: number[];
  if (query.dayIndex !== undefined) {
    const dayIndex = validDayIndex(query.dayIndex, days.length);
    if (dayIndex === undefined) return null;
    scope = [dayIndex];
  } else {
    scope = days.map((_, i) => i);
  }
  const nameWanted = lowerSpaces(query.exerciseName);
  if (nameWanted) {
    for (const di of scope) {
      const exercises = Array.isArray(days[di]?.exercises) ? days[di].exercises : [];
      for (let ei = 0; ei < exercises.length; ei++) {
        if (lowerSpaces(exercises[ei]?.name) === nameWanted) return { dayIndex: di, exerciseIndex: ei };
      }
    }
    return null;
  }
  const muscleWanted = normText(query.muscle);
  if (muscleWanted) {
    for (const di of scope) {
      const exercises = Array.isArray(days[di]?.exercises) ? days[di].exercises : [];
      for (let ei = 0; ei < exercises.length; ei++) {
        if (normText(exercises[ei]?.muscle) === muscleWanted) return { dayIndex: di, exerciseIndex: ei };
      }
    }
  }
  return null;
}

function resolveIssueTarget(plan: FixPlan, issue: QualityIssueLike): TargetRef | null {
  const days = planDays(plan);
  const dayIndex = validDayIndex(issue.dayIndex, days.length);
  const exerciseName = normSpaces(issue.exerciseName);
  if (exerciseName) {
    const byName = resolveTarget(plan, { dayIndex, exerciseName });
    if (byName) return byName;
  }
  const muscle = normSpaces(issue.muscle);
  if (muscle) return resolveTarget(plan, { dayIndex, muscle });
  return null;
}

function detectVolumeDirection(issue: QualityIssueLike): 'low' | 'high' | null {
  const kind = normText(issue.kind);
  if (LOW_VOLUME_KINDS.has(kind)) return 'low';
  if (HIGH_VOLUME_KINDS.has(kind)) return 'high';

  const id = normText(issue.id);
  if (id) {
    if (/vol_low|low_volume|under_volume/.test(id)) return 'low';
    if (/vol_high|vol_over|high_volume|over_volume/.test(id)) return 'high';
  }

  const severity = normText(issue.severity);
  if (severity === 'low' || severity === 'under' || severity === 'below' || severity === 'too_low') return 'low';
  if (severity === 'high' || severity === 'over' || severity === 'above' || severity === 'excess') return 'high';

  const message = typeof issue.message === 'string' ? issue.message : '';
  if (!message) return null;
  if (LOW_TEXT_RE.test(message) || LOW_MORE_RE.test(message)) return 'low';
  if (HIGH_TEXT_RE.test(message)) return 'high';
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Клонирование и очередь исправлений
// ═══════════════════════════════════════════════════════════════════════════

/** Глубокая копия структуры плана (дни + упражнения); вход не меняется. */
export function cloneFixPlan(plan: FixPlan): FixPlan {
  const days = plan && Array.isArray(plan.days) ? plan.days : [];
  return {
    days: days.map((day) => {
      const exercises = day && Array.isArray(day.exercises) ? day.exercises : [];
      const clonedExercises: FixPlanExercise[] = exercises.map((ex) => ({
        ...(ex && typeof ex === 'object' ? ex : { name: '', sets: 0 }),
      }));
      const name = day?.name;
      return name !== undefined ? { name, exercises: clonedExercises } : { exercises: clonedExercises };
    }),
  };
}

/** Детерминированная очередь исправлений (не больше 6) из замечаний качества. */
export function buildQualityFixQueue(plan: FixPlan, issues: QualityIssueLike[]): QualityFix[] {
  const fixes: QualityFix[] = [];
  const list = Array.isArray(issues) ? issues : [];
  const days = planDays(plan);
  const seen = new Set<string>();

  for (const issue of list) {
    if (fixes.length >= MAX_FIXES) break;
    if (!issue || typeof issue !== 'object') continue;
    const kindRaw = normText(issue.kind);

    if (kindRaw === 'swap') {
      const to = normSpaces(issue.to);
      if (!to) continue;
      const nameForSwap = normSpaces(issue.from) || normSpaces(issue.exerciseName);
      const dayIndex = validDayIndex(issue.dayIndex, days.length);
      const ref = resolveTarget(plan, {
        dayIndex,
        exerciseName: nameForSwap,
        muscle: nameForSwap ? undefined : normSpaces(issue.muscle),
      });
      if (!ref) continue;
      const ex = days[ref.dayIndex]?.exercises?.[ref.exerciseIndex];
      const fromName = normSpaces(ex?.name);
      if (!fromName || lowerSpaces(fromName) === lowerSpaces(to)) continue;
      const key = `swap|${ref.dayIndex}|${lowerSpaces(fromName)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const message = typeof issue.message === 'string' ? issue.message.trim() : '';
      fixes.push({
        id: `swap:${ref.dayIndex}:${fromName}`,
        kind: 'swap',
        title: 'Заменить упражнение',
        reason: message || `Заменить «${fromName}» на «${to}»`,
        dayIndex: ref.dayIndex,
        exerciseName: fromName,
        ...(normSpaces(issue.muscle) ? { muscle: normSpaces(issue.muscle) } : {}),
        from: fromName,
        to,
      });
      continue;
    }

    const direction = detectVolumeDirection(issue);
    if (!direction) continue;
    const ref = resolveIssueTarget(plan, issue);
    if (!ref) continue;
    const ex = days[ref.dayIndex]?.exercises?.[ref.exerciseIndex];
    const name = normSpaces(ex?.name);
    if (!name) continue;
    const currentSets = sanitizeSets(ex?.sets);
    const kind: QualityFixKind = direction === 'low' ? 'add_sets' : 'remove_sets';
    if (kind === 'add_sets' && currentSets >= ADD_SETS_CAP) continue;
    if (kind === 'remove_sets' && currentSets <= MIN_SETS) continue;
    const key = `${kind}|${ref.dayIndex}|${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const message = typeof issue.message === 'string' ? issue.message.trim() : '';
    const title = kind === 'add_sets' ? 'Добавить подход' : 'Убрать подход';
    const defaultReason =
      kind === 'add_sets' ? 'Объём ниже целевого — добавляем подход' : 'Объём выше целевого — убираем подход';
    fixes.push({
      id: `${kind}:${ref.dayIndex}:${name}`,
      kind,
      title,
      reason: message || defaultReason,
      dayIndex: ref.dayIndex,
      exerciseName: name,
      ...(normSpaces(issue.muscle) ? { muscle: normSpaces(issue.muscle) } : {}),
      setsDelta: kind === 'add_sets' ? 1 : -1,
    });
  }

  return fixes;
}

// ═══════════════════════════════════════════════════════════════════════════
// Применение, diff и undo
// ═══════════════════════════════════════════════════════════════════════════

function applySetsFix(plan: FixPlan, fix: QualityFix): { target: TargetRef | null; before: number; after: number } {
  const ref = resolveTarget(plan, {
    dayIndex: fix.dayIndex,
    exerciseName: fix.exerciseName,
    muscle: fix.exerciseName ? undefined : fix.muscle,
  });
  if (!ref) return { target: null, before: 0, after: 0 };
  const ex = plan.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex];
  if (!ex) return { target: null, before: 0, after: 0 };
  const before = sanitizeSets(ex.sets);
  const rawDelta =
    typeof fix.setsDelta === 'number' && Number.isFinite(fix.setsDelta)
      ? Math.round(fix.setsDelta)
      : fix.kind === 'add_sets'
        ? 1
        : -1;
  let after = before;
  if (fix.kind === 'add_sets') {
    const delta = rawDelta > 0 ? rawDelta : 1;
    if (before < ADD_SETS_CAP) after = Math.min(ADD_SETS_CAP, before + delta);
  } else {
    const delta = rawDelta < 0 ? -rawDelta : 1;
    after = Math.max(MIN_SETS, before - delta);
  }
  ex.sets = after;
  return { target: ref, before, after };
}

/** Новый план после исправления; исходный план и fix не мутируются. */
export function applyQualityFix(plan: FixPlan, fix: QualityFix): FixPlan {
  const next = cloneFixPlan(plan);
  if (!fix || typeof fix !== 'object') return next;
  const days = next.days;
  if (days.length === 0) return next;

  if (fix.kind === 'move_day') {
    const src = validDayIndex(fix.dayIndex, days.length);
    if (src === undefined) return next;
    const dstRaw = typeof fix.to === 'string' && /^\d+$/.test(fix.to.trim()) ? Number(fix.to.trim()) : Number.NaN;
    if (!Number.isInteger(dstRaw) || dstRaw < 0 || dstRaw >= days.length || dstRaw === src) return next;
    const [moved] = days.splice(src, 1);
    days.splice(dstRaw, 0, moved);
    return next;
  }

  if (fix.kind === 'swap') {
    const to = normSpaces(fix.to);
    if (!to) return next;
    const nameFrom = normSpaces(fix.from) || normSpaces(fix.exerciseName);
    const ref = resolveTarget(next, {
      dayIndex: fix.dayIndex,
      exerciseName: nameFrom,
      muscle: nameFrom ? undefined : fix.muscle,
    });
    if (!ref) return next;
    const ex = next.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex];
    if (!ex) return next;
    ex.name = to;
    return next;
  }

  if (fix.kind === 'add_sets' || fix.kind === 'remove_sets') {
    applySetsFix(next, fix);
    return next;
  }

  return next;
}

/** Построчный diff «было → стало» для исправления; missing target → changed:false. */
export function buildQualityFixDiff(plan: FixPlan, fix: QualityFix): QualityDiffResult {
  const result: QualityDiffResult = {
    fixId: typeof fix?.id === 'string' ? fix.id : '',
    title: typeof fix?.title === 'string' ? fix.title : '',
    lines: [],
    summary: '',
    changed: false,
  };
  if (!fix || typeof fix !== 'object') {
    result.summary = 'Изменений нет: исправление не задано';
    return result;
  }

  const before = cloneFixPlan(plan);
  const after = applyQualityFix(before, fix);
  const lines: QualityDiffLine[] = [];
  let summary = '';

  if (fix.kind === 'move_day') {
    const beforeOrder = before.days.map((d, i) => dayLabel(d, i)).join(' → ');
    const afterOrder = after.days.map((d, i) => dayLabel(d, i)).join(' → ');
    if (beforeOrder !== afterOrder) {
      lines.push({ field: 'day_order', before: beforeOrder, after: afterOrder });
      summary = `Порядок дней: ${beforeOrder} → ${afterOrder}`;
    }
  } else if (fix.kind === 'swap') {
    const nameFrom = normSpaces(fix.from) || normSpaces(fix.exerciseName);
    const ref = resolveTarget(before, {
      dayIndex: fix.dayIndex,
      exerciseName: nameFrom,
      muscle: nameFrom ? undefined : fix.muscle,
    });
    if (ref) {
      const oldName = String(before.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex]?.name ?? '');
      const newName = String(after.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex]?.name ?? '');
      if (oldName !== newName) {
        lines.push({ field: 'name', before: oldName, after: newName });
        summary = `${dayLabel(before.days[ref.dayIndex], ref.dayIndex)}: замена «${oldName}» → «${newName}»`;
      }
    }
  } else if (fix.kind === 'add_sets' || fix.kind === 'remove_sets') {
    const ref = resolveTarget(before, {
      dayIndex: fix.dayIndex,
      exerciseName: fix.exerciseName,
      muscle: fix.exerciseName ? undefined : fix.muscle,
    });
    if (ref) {
      const oldSets = sanitizeSets(before.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex]?.sets);
      const newSets = sanitizeSets(after.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex]?.sets);
      const exerciseName = String(before.days[ref.dayIndex]?.exercises?.[ref.exerciseIndex]?.name ?? '');
      if (oldSets !== newSets) {
        lines.push({ field: 'sets', before: String(oldSets), after: String(newSets) });
        summary = `${exerciseName}: подходы ${oldSets} → ${newSets}`;
      }
    }
  }

  result.lines = lines;
  result.changed = lines.length > 0;
  result.summary = result.changed ? summary : `Изменений нет: ${fix.title || 'без названия'}`;
  return result;
}

/** Применить исправление и получить изолированный откат к исходному состоянию. */
export function applyQualityFixWithUndo(
  plan: FixPlan,
  fix: QualityFix,
): { next: FixPlan; undo: () => FixPlan; diff: QualityDiffResult } {
  const snapshot = cloneFixPlan(plan);
  const next = applyQualityFix(plan, fix);
  const diff = buildQualityFixDiff(plan, fix);
  const undo = (): FixPlan => cloneFixPlan(snapshot);
  return { next, undo, diff };
}
