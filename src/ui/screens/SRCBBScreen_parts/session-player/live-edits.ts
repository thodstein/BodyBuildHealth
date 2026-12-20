/**
 * live-edits.ts — чистые функции «гибкого зала»: внеплановые подходы/упражнения
 * и порядок упражнений живут в живой сессии, план (`he_pl_runtime`) не меняется.
 *
 * effective day = план дня + extraSets/extraExercises/order из session.liveEdits +
 * фактические подходы сверх плана (например, дописанные с виджета). Если правок
 * нет — возвращается исходный объект дня (мемоизация и старые тесты не страдают).
 */
import type { PlayerDay, PlayerExercise, PlayerSet } from '../SessionPlayer';
import type {
  LiveExtraExerciseMeta,
  LiveExtraSetTarget,
  LiveSessionEdits,
  WorkoutSession,
} from '../../../../engines/workout-logger.engine';

const norm = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export function emptyLiveEdits(): LiveSessionEdits {
  return { extraSets: {}, extraExercises: [], order: [] };
}

export function hasLiveEdits(edits: LiveSessionEdits | null | undefined): boolean {
  if (!edits) return false;
  return (
    (Array.isArray(edits.order) && edits.order.length > 0) ||
    (Array.isArray(edits.extraExercises) && edits.extraExercises.length > 0) ||
    Object.values(edits.extraSets ?? {}).some((list) => Array.isArray(list) && list.length > 0)
  );
}

function extraSetToPlayerSet(t: LiveExtraSetTarget, fallbackRest?: number): PlayerSet & { extra?: boolean } {
  const rir = Number.isFinite(Number(t.rir)) ? Math.max(0, Math.min(10, Math.round(Number(t.rir)))) : 2;
  return {
    weight: Math.max(0, Number(t.weight) || 0),
    reps: Math.max(1, Math.round(Number(t.reps) || 1)),
    rir,
    ...(typeof t.restSeconds === 'number'
      ? { restSeconds: t.restSeconds }
      : fallbackRest != null
        ? { restSeconds: fallbackRest }
        : {}),
    ...(t.setType ? { setType: t.setType } : {}),
    ...(t.side ? { side: t.side } : {}),
    extra: true,
  } as PlayerSet & { extra?: boolean };
}

function actualToPlayerSet(st: WorkoutSession['exercises'][number]['sets'][number]): PlayerSet & { extra?: boolean } {
  return {
    weight: Math.max(0, Number(st.weightKg) || 0),
    reps: Math.max(1, Number(st.reps) || 1),
    rir: st.rirMissing ? 2 : Math.max(0, Math.min(10, Number(st.rir) || 0)),
    ...(st.setType ? { setType: st.setType } : {}),
    ...(st.side ? { side: st.side } : {}),
    extra: true,
  } as PlayerSet & { extra?: boolean };
}

/** Подменённое имя планового упражнения (для ключей extraSets/order). */
function shownNameFor(session: WorkoutSession | null | undefined, planName: string): string {
  const swap = (session?.swaps || []).find((s) => s && s.from === planName);
  return swap?.to || planName;
}

function findSessionExercise(session: WorkoutSession | null | undefined, name: string) {
  const key = norm(name);
  if (!key) return undefined;
  return (session?.exercises || []).find((ex) => norm(ex.exerciseName) === key);
}

function extraTargetsFor(edits: LiveSessionEdits | null | undefined, names: string[]): LiveExtraSetTarget[] {
  const map = edits?.extraSets || {};
  for (const name of names) {
    const list = map[name];
    if (Array.isArray(list) && list.length > 0) return list;
    const foundKey = Object.keys(map).find((k) => norm(k) === norm(name));
    if (foundKey && Array.isArray(map[foundKey]) && map[foundKey].length > 0) return map[foundKey];
  }
  return [];
}

/** Применить правки живой сессии к дню плеера (не мутирует входные объекты). */
export function applyLiveEditsToDay(
  day: PlayerDay | null | undefined,
  session: WorkoutSession | null | undefined,
): PlayerDay {
  if (!day) return day as unknown as PlayerDay;
  if (!day.exercises) return day;
  const edits = session?.liveEdits;
  const hasEdits = hasLiveEdits(edits);
  let hasOverflow = false;
  for (const ex of day.exercises) {
    if (ex.warmupActivator) continue;
    const shown = shownNameFor(session, ex.name);
    const sesEx = findSessionExercise(session, shown);
    if (!sesEx) continue;
    const totalTargets = (ex.targetSets?.length || 0) + extraTargetsFor(edits, [shown, ex.name]).length;
    const maxSetNumber = (sesEx.sets || []).reduce((m, st) => Math.max(m, Number(st.setNumber) || 0), 0);
    if (maxSetNumber > totalTargets) {
      hasOverflow = true;
      break;
    }
  }
  // Ключи плана: исходное имя И фактическое (после swap). Исходное имя нужно, чтобы
  // старая запись split-замены не считалась «внеплановым упражнением» и не раздувала
  // знаменатель подходов (2/3, а не 2/5).
  const planAllKeys = new Set<string>();
  day.exercises
    .filter((ex) => !ex.warmupActivator)
    .forEach((ex) => {
      const a = norm(ex.name);
      const b = norm(shownNameFor(session, ex.name));
      if (a) planAllKeys.add(a);
      if (b) planAllKeys.add(b);
    });
  if (!hasEdits && !hasOverflow) {
    // Всё же есть внеплановое упражнение в сессии (например, дописанное с виджета)?
    const hasOffPlan = (session?.exercises || []).some((ex) => {
      const k = norm(ex.exerciseName);
      return !!k && !planAllKeys.has(k) && (ex.sets || []).length > 0;
    });
    if (!hasOffPlan) return day;
  }

  const nextExercises: PlayerExercise[] = day.exercises.map((ex) => {
    if (ex.warmupActivator) return ex;
    const shown = shownNameFor(session, ex.name);
    const sesEx = findSessionExercise(session, shown);
    const extras = extraTargetsFor(edits, [shown, ex.name]);
    const baseTargets = Array.isArray(ex.targetSets) ? ex.targetSets : [];
    let targets: PlayerSet[] = [...baseTargets, ...extras.map((t) => extraSetToPlayerSet(t, ex.restSec))];
    // Фактические подходы с номером больше длины целей (виджет/прошлая версия):
    // синтезируем цель, чтобы подход не потерялся в UI.
    const maxSetNumber = (sesEx?.sets || []).reduce((m, st) => Math.max(m, Number(st.setNumber) || 0), 0);
    if (maxSetNumber > targets.length) {
      const byNumber = new Map<number, WorkoutSession['exercises'][number]['sets'][number]>();
      (sesEx?.sets || []).forEach((st) => byNumber.set(Number(st.setNumber), st));
      for (let n = targets.length + 1; n <= maxSetNumber; n += 1) {
        const actual = byNumber.get(n);
        targets.push(
          actual
            ? actualToPlayerSet(actual)
            : ({
                weight: baseTargets[0]?.weight ?? 0,
                reps: baseTargets[0]?.reps ?? 1,
                rir: baseTargets[0]?.rir ?? 2,
                extra: true,
              } as PlayerSet),
        );
      }
    }
    const changed =
      extras.length > 0 ||
      targets.length !== baseTargets.length ||
      (maxSetNumber > 0 && maxSetNumber > baseTargets.length + extras.length);
    if (!changed) return ex;
    return { ...ex, targetSets: targets };
  });

  // Внеплановые упражнения: из liveEdits + фактические упражнения сессии вне плана.
  const planShownKeys = planAllKeys;
  const addedKeys = new Set<string>();
  const added: PlayerExercise[] = [];
  const addExtraExercise = (meta: { name: string; muscleGroup?: string; pattern?: string }) => {
    const name = String(meta.name ?? '').trim();
    const key = norm(name);
    if (!name || !key || planShownKeys.has(key) || addedKeys.has(key)) return;
    addedKeys.add(key);
    const sesEx = findSessionExercise(session, name);
    const extras = extraTargetsFor(edits, [name]);
    const targets: PlayerSet[] = extras.map((t) => extraSetToPlayerSet(t));
    const maxSetNumber = (sesEx?.sets || []).reduce((m, st) => Math.max(m, Number(st.setNumber) || 0), 0);
    if (maxSetNumber > targets.length) {
      const byNumber = new Map<number, WorkoutSession['exercises'][number]['sets'][number]>();
      (sesEx?.sets || []).forEach((st) => byNumber.set(Number(st.setNumber), st));
      for (let n = targets.length + 1; n <= maxSetNumber; n += 1) {
        const actual = byNumber.get(n);
        targets.push(actual ? actualToPlayerSet(actual) : ({ weight: 20, reps: 10, rir: 2, extra: true } as PlayerSet));
      }
    }
    const muscle = sesEx?.muscleGroup || meta.muscleGroup || '';
    added.push({
      name,
      muscleGroup: muscle,
      muscle,
      targetSets: targets,
      isExtra: true,
    } as PlayerExercise);
  };
  (edits?.extraExercises || []).forEach(addExtraExercise);
  (session?.exercises || []).forEach((ex) => {
    const key = norm(ex.exerciseName);
    if (!key || planShownKeys.has(key) || addedKeys.has(key)) return;
    if ((ex.sets || []).length === 0) return;
    addExtraExercise({ name: ex.exerciseName, muscleGroup: ex.muscleGroup, pattern: ex.pattern });
  });

  let result = added.length > 0 ? [...nextExercises, ...added] : nextExercises;

  // Порядок: только если есть явный order; неупомянутые (и активаторы) — в конце.
  const order = edits?.order || [];
  if (order.length > 0) {
    const rank = new Map<string, number>();
    order.forEach((name, i) => rank.set(norm(name), i));
    const positioned = result.map((ex, i) => ({
      ex,
      i,
      r: rank.get(norm(shownNameFor(session, ex.name))) ?? Number.MAX_SAFE_INTEGER,
    }));
    positioned.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r - b.r));
    result = positioned.map((p) => p.ex);
  }
  return { ...day, exercises: result };
}

/** Список фактических имён упражнений дня в текущем порядке (для ↑↓). */
export function orderedExerciseNames(day: PlayerDay | null | undefined): string[] {
  return (day?.exercises || []).filter((ex) => !ex.warmupActivator).map((ex) => ex.name);
}

export function appendExtraExerciseMeta(
  edits: LiveSessionEdits | null | undefined,
  meta: LiveExtraExerciseMeta,
): LiveSessionEdits {
  const base = edits || {};
  const list = Array.isArray(base.extraExercises) ? base.extraExercises : [];
  return {
    ...base,
    extraExercises: [...list.filter((x) => norm(x.name) !== norm(meta.name)), meta],
    extraSets: {
      ...(base.extraSets || {}),
      [meta.name]: [...(base.extraSets?.[meta.name] || [])],
    },
  };
}

export function addExtraSetTarget(
  edits: LiveSessionEdits | null | undefined,
  exerciseName: string,
  target: LiveExtraSetTarget,
): LiveSessionEdits {
  const base = edits || {};
  const prev = base.extraSets?.[exerciseName] || [];
  return {
    ...base,
    extraSets: {
      ...(base.extraSets || {}),
      [exerciseName]: [...prev, target],
    },
  };
}
