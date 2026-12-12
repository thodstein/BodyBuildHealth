import type { BBExercise, BBSession } from './bb-builder.engine';
import { parseTempoTutPerRep } from './bb-tempo-rest';

export interface BBExerciseCost {
  systemic: number;
  axial: number;
  joint: number;
  local: number;
  timeSeconds: number;
  tutSeconds?: number;
}

export interface BBSessionCost extends BBExerciseCost {
  exerciseCount: number;
  tutSeconds: number;
}

export interface BBFatigueBudget {
  maxTimeSeconds?: number;
  maxAxial?: number;
  minSetsPerExercise?: number;
  maxExercises?: number;
  maxWorkingSets?: number;
  /** MEV-guard: минимум рабочих сетов на упражнение по мышце (ceil(MEV/частота)).
   *  Бюджет не режет ниже — иначе natural-планы получают deficit. */
  minSetsByMuscle?: Record<string, number>;
}

function catalogType(exercise: BBExercise): string {
  return String((exercise as any).type || (exercise as any).exerciseType || '').toLowerCase();
}

export function estimateBBExerciseCost(exercise: BBExercise): BBExerciseCost {
  const name = String(exercise.name || '').toLowerCase();
  const rawSets = exercise.sets ?? exercise.workSets?.length ?? 0;
  const sets = Number.isFinite(Number(rawSets)) ? Math.max(0, Number(rawSets)) : 0;
  const rawReps = exercise.workSets?.[0]?.reps ?? exercise.repsRange?.[0] ?? 8;
  const reps = Number.isFinite(Number(rawReps)) ? Math.max(1, Number(rawReps)) : 8;
  const rawRir = exercise.rir ?? 2;
  const rir = Number.isFinite(Number(rawRir)) ? Math.max(0, Math.min(5, Number(rawRir))) : 2;
  const isolation = catalogType(exercise) === 'isolation' || /curl|сгибан|разгибан|raise|мах|fly|развод|шраг|pushdown|crunch|скручив/i.test(name);
  const axial = /присед|squat|станов|deadlift|румын|rdl|good.?morning|гудморнинг|тяга.*наклон/i.test(name) ? sets * 2 : 0;
  const systemicBase = isolation ? 1.0 : 2.0;
  const proximity = 1 + Math.max(0, 2 - rir) * 0.2;
  const local = sets * (isolation ? 1 : 1.25) * proximity;
  const systemic = sets * systemicBase * proximity;
  const joint = sets * (isolation ? 0.8 : 1.2) * (/француз|behind neck|за голов|upright|подбород/i.test(name) ? 1.35 : 1);
  const rawRest = exercise.restSeconds;
  const rest = Number.isFinite(Number(rawRest)) ? Number(rawRest) : (exercise.character === 'тяж' ? 180 : exercise.character === 'памп' ? 75 : 90);
  const rawTempo = exercise.workSets?.[0]?.tempo || (exercise as any).tempoSpec;
  const tutPerRep = parseTempoTutPerRep(rawTempo, reps >= 15 ? 3 : 4);
  const tutSeconds = sets * Math.max(15, reps * tutPerRep);
  const timeSeconds = tutSeconds + sets * rest + 60;
  return { systemic, axial, joint, local, timeSeconds, tutSeconds };
}

export function estimateBBSessionCost(session: BBSession): BBSessionCost {
  const total: BBSessionCost = { systemic: 0, axial: 0, joint: 0, local: 0, timeSeconds: 0, tutSeconds: 0, exerciseCount: session.exercises.length };
  for (const exercise of session.exercises) {
    const cost = estimateBBExerciseCost(exercise);
    total.systemic += cost.systemic;
    total.axial += cost.axial;
    total.joint += cost.joint;
    total.local += cost.local;
    total.timeSeconds += cost.timeSeconds;
    total.tutSeconds += cost.tutSeconds || 0;
  }
  return total;
}

/** СУПЕРСЕТ-ОПТИМИЗАТОР (P1): оценка времени сессии с учётом суперсетов-антагонистов.
 *  Пары (supersetGroup) выполняются A1/B1/A2/B2 — отдых идёт только ПОСЛЕ второго
 *  упражнения пары, т.е. экономится время второго элемента пары. */
export interface BBSupersetTimeEstimate {
  baseSeconds: number;
  supersetSeconds: number;
  savedSeconds: number;
  pairs: number;
}

export function estimateSessionTimeWithSupersets(session: BBSession): BBSupersetTimeEstimate {
  const base = estimateBBSessionCost(session).timeSeconds;
  // Группируем упражнения с общим supersetGroup (>0).
  const groups = new Map<number, BBExercise[]>();
  for (const ex of session.exercises) {
    const g = Number((ex as any).supersetGroup ?? 0);
    if (g > 0) {
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(ex);
    }
  }
  let preReducedSaved = 0;
  let unreducedSaved = 0;
  let pairs = 0;
  for (const [, exs] of groups) {
    if (exs.length < 2) continue;
    const first = exs[0];
    const second = exs[1];
    const sets = Math.max(0, Math.min(first.sets || first.workSets?.length || 0, second.sets || second.workSets?.length || 0) || second.sets || second.workSets?.length || 0);
    const firstRest = Number.isFinite(Number(first.restSeconds)) ? Number(first.restSeconds) : 60;
    const secondRest = Number.isFinite(Number(second.restSeconds)) ? Number(second.restSeconds) : 60;
    if (firstRest <= 25) {
      // Отдых первого элемента пары уже сжат до 0–20с (applySupersetPairsToSession / ручной суперсет) —
      // estimateBBSessionCost уже учитывает реальную сумму (firstRest + secondRest), повторно вычитать secondRest нельзя.
      preReducedSaved += sets * Math.max(0, secondRest - firstRest);
    } else {
      unreducedSaved += sets * Math.max(0, Math.min(secondRest, firstRest - 20));
    }
    pairs += 1;
  }
  const supersetSeconds = Math.max(0, base - unreducedSaved);
  return {
    baseSeconds: base + preReducedSaved,
    supersetSeconds,
    savedSeconds: preReducedSaved + unreducedSaved,
    pairs,
  };
}

/** СУПЕРСЕТ-ОПТИМИЗАТОР (P1): авто-предложение пар-антагонистов, чтобы уложить
 *  сессию в лимит времени. Возвращает пары (мышечные антагонисты) + экономию.
 *  Не мутирует сессию — рекомендация (в отличие от applyDUPOverlay). */
export interface BBSupersetSuggestion {
  pairs: Array<{ a: string; b: string; aExercise?: string; bExercise?: string; savedSeconds: number }>;
  totalSavedSeconds: number;
  estimatedMinutes: number;
}

/** Классические антагонистские пары по мышцам (Zhang 2025: антагонисты сохраняют объём нагрузки; синергисты вроде спины+плеч исключены). */
const ANTAGONIST_PAIRS: Array<[string, string]> = [
  ['chest', 'back'],
  ['biceps', 'triceps'],
  ['quads', 'hamstrings'],
];

function isHeavyCompoundForSuperset(ex: BBExercise): boolean {
  if (ex.role === 'primary') return true;
  const nm = String(ex.name || ex.exerciseName || '').toLowerCase();
  const isBar = /штанг|barbell|т-?гриф|t-?bar|ссб|ssb|safety.?squat/i.test(nm);
  const isAxial = /присед|squat|станов|deadlift|румын|rdl|good.?morning|гудморнинг|тяга.*наклон|жим.*лёжа|жим.*лежа|армейский/i.test(nm);
  return isBar && isAxial;
}

export function suggestSupersetPairs(
  session: BBSession,
  maxMinutes: number,
  opts?: { methodology?: string },
): BBSupersetSuggestion {
  const estimate = estimateSessionTimeWithSupersets(session);
  const overSeconds = Math.max(0, estimate.supersetSeconds - maxMinutes * 60);
  if (overSeconds <= 0) return { pairs: [], totalSavedSeconds: 0, estimatedMinutes: Math.max(1, Math.round(estimate.supersetSeconds / 60)) };

  const byMuscle = new Map<string, BBExercise[]>();
  for (const ex of session.exercises) {
    if ((ex as any).warmupActivator || (ex as any).supersetGroup) continue; // уже в паре/разминка
    if (isHeavyCompoundForSuperset(ex)) continue; // тяжёлую базу и осевые движения не суём в суперсеты
    if (opts?.methodology === 'hit_heavy_duty' && (Number(ex.restSeconds) || 0) >= 180) continue;
    if (!byMuscle.has(ex.muscle)) byMuscle.set(ex.muscle, []);
    byMuscle.get(ex.muscle)!.push(ex);
  }

  const pairs: BBSupersetSuggestion['pairs'] = [];
  let saved = 0;
  for (const [m1, m2] of ANTAGONIST_PAIRS) {
    if (saved >= overSeconds) break;
    const exs1 = byMuscle.get(m1) || [], exs2 = byMuscle.get(m2) || [];
    if (!exs1.length || !exs2.length) continue;
    // Подбираем пару с минимальной разницей в подходах (предпочтительно изоляцию в конце).
    let bestI = exs1.length - 1;
    let bestJ = exs2.length - 1;
    let bestDiff = Infinity;
    for (let i = exs1.length - 1; i >= 0; i--) {
      for (let j = exs2.length - 1; j >= 0; j--) {
        const diff = Math.abs((exs1[i].sets || 2) - (exs2[j].sets || 2));
        if (diff < bestDiff) {
          bestDiff = diff;
          bestI = i;
          bestJ = j;
        }
      }
    }
    const bestA = exs1.splice(bestI, 1)[0];
    const bestB = exs2.splice(bestJ, 1)[0];
    const sets = Math.min(bestA.sets || bestA.workSets?.length || 0, bestB.sets || bestB.workSets?.length || 0);
    const restA = Number.isFinite(Number(bestA.restSeconds)) ? Number(bestA.restSeconds) : 75;
    const restB = Number.isFinite(Number(bestB.restSeconds)) ? Number(bestB.restSeconds) : 75;
    const s = Math.max(0, sets * Math.max(0, Math.min(restB, restA - 20)));
    pairs.push({ a: m1, b: m2, aExercise: bestA.name, bExercise: bestB.name, savedSeconds: s });
    saved += s;
  }
  return {
    pairs,
    totalSavedSeconds: saved,
    estimatedMinutes: Math.max(1, Math.round((estimate.supersetSeconds - saved) / 60)),
  };
}

/**
 * Применить рекомендованные пары суперсетов-антагонистов непосредственно к сессии
 * (устанавливает `supersetGroup`, `supersetSlot`, `supersetWith`, переносит
 * партнёров подряд и экономит отдых).
 */
export function applySupersetPairsToSession(
  session: BBSession,
  maxMinutes?: number,
  opts?: { methodology?: string },
): { pairsApplied: number; savedSeconds: number; estimatedMinutes: number } {
  const before = estimateSessionTimeWithSupersets(session);
  const limit = Number.isFinite(Number(maxMinutes)) && Number(maxMinutes) > 0
    ? Number(maxMinutes)
    : Math.max(20, Math.round(before.baseSeconds / 60) - 5);
  const suggestion = suggestSupersetPairs(session, limit, opts);
  if (!suggestion.pairs.length) {
    return {
      pairsApplied: 0,
      savedSeconds: before.savedSeconds,
      estimatedMinutes: Math.max(1, Math.round(before.supersetSeconds / 60)),
    };
  }
  let nextGroup = session.exercises.reduce((m, e: any) => Math.max(m, Number(e.supersetGroup || 0)), 0) + 1;
  let applied = 0;
  for (const pair of suggestion.pairs) {
    const a = session.exercises.find((e: any) => !(e as any).warmupActivator && !(e as any).supersetGroup && e.name === pair.aExercise && e.muscle === pair.a);
    const b = session.exercises.find((e: any) => !(e as any).warmupActivator && !(e as any).supersetGroup && e !== a && e.name === pair.bExercise && e.muscle === pair.b);
    if (!a || !b) continue;
    (a as any).supersetGroup = nextGroup;
    (a as any).supersetSlot = 0;
    (a as any).supersetWith = b.name;
    // Короткий переход к партнёру (20с вместо 0с — валидно и реалистично для смены снаряда).
    const transRest = Math.min(20, Math.max(20, Number(a.restSeconds) || 20));
    (a as any).restSeconds = transRest;
    if (Array.isArray(a.workSets)) for (const ws of a.workSets) ws.restSeconds = transRest;
    (b as any).supersetGroup = nextGroup;
    (b as any).supersetSlot = 1;
    (b as any).supersetWith = a.name;
    if (!String(a.comment || '').includes('Суперсет')) {
      a.comment = a.comment ? `${a.comment} · 🔗 Суперсет А1 с «${b.name}»` : `🔗 Суперсет А1 с «${b.name}»`;
    }
    if (!String(b.comment || '').includes('Суперсет')) {
      b.comment = b.comment ? `${b.comment} · 🔗 Суперсет А2 после «${a.name}»` : `🔗 Суперсет А2 после «${a.name}»`;
    }
    // Ставим партнёра B сразу после A для корректного порядка в плане/плеере.
    const idxA = session.exercises.indexOf(a);
    const idxB = session.exercises.indexOf(b);
    if (idxA >= 0 && idxB >= 0 && idxB !== idxA + 1) {
      session.exercises.splice(idxB, 1);
      const nextA = session.exercises.indexOf(a);
      session.exercises.splice(nextA + 1, 0, b);
    }
    nextGroup += 1;
    applied += 1;
  }
  const after = estimateSessionTimeWithSupersets(session);
  return {
    pairsApplied: applied,
    savedSeconds: after.savedSeconds,
    estimatedMinutes: Math.max(1, Math.round(after.supersetSeconds / 60)),
  };
}

/**
 * Сокращает сессию до бюджета без потери primary или единственного стимула
 * мышцы. Сначала уменьшаются сеты вторичных pump/isolation движений, затем
 * удаляются резервные упражнения.
 */
export function fitBBSessionToBudget(session: BBSession, budget: BBFatigueBudget = {}): { removed: BBExercise[]; cost: BBSessionCost } {
    const maxTime = budget.maxTimeSeconds ?? 100 * 60;
  const maxAxial = budget.maxAxial ?? 16;
  const minSets = Math.max(1, budget.minSetsPerExercise ?? 2);
  const maxExercises = Math.max(1, budget.maxExercises ?? 10);
  const maxWorkingSets = Math.max(1, budget.maxWorkingSets ?? 24);
  const removed: BBExercise[] = [];
  // Нижняя граница сетов по мышце (MEV-guard): floor = max(minSets, guard мышцы).
  const floorFor = (muscle: string): number => Math.max(minSets, budget.minSetsByMuscle?.[muscle] ?? minSets);
  const muscles = () => new Set(session.exercises.map(exercise => exercise.muscle));
  const exerciseSetCount = (exercise: BBExercise): number => Math.max(0, exercise.sets || exercise.workSets?.length || 0);
  const totalWorkingSets = (): number => session.exercises.reduce((sum, exercise) => sum + exerciseSetCount(exercise), 0);
  // Разминочное упражнение не входит в лимит упражнений и рабочий бюджет.
  const workingExercises = (): BBExercise[] => session.exercises.filter(exercise => !(exercise as any).warmupActivator);
  const muscleSetsInSession = (muscle: string): number =>
    workingExercises()
      .filter(e => e.muscle === muscle)
      .reduce((sum, e) => sum + exerciseSetCount(e), 0);
  const syncSets = (exercise: BBExercise, sets: number): void => {
    const target = Math.max(minSets, sets);
    exercise.sets = target;
    const current = exercise.workSets || [];
    const template = current[current.length - 1] || {
      reps: exercise.repsRange?.[0] || 8,
      rir: exercise.rir ?? 2,
      weight: 0,
    };
    exercise.workSets = current.slice(0, target);
    while (exercise.workSets.length < target) exercise.workSets.push({ ...template });
  };
  const removable = (exercise: BBExercise): number => {
    // Разминочное упражнение не удаляется (не входит в рабочий бюджет).
    if ((exercise as any).warmupActivator) return -Infinity;
    // Мышца с повышенным MEV-флором (guard > базового minSets): её ПОСЛЕДНЕЕ
    // упражнение не удаляется — иначе план получает deficit (0 сетов мышцы).
    // Малые группы + glutes: константный guard может быть сжат масштабированием
    // sessionGuard под лимит — защищаем последний стимул независимо от floor.
    const floorRaised = floorFor(exercise.muscle) > minSets;
    const lastForMuscle = workingExercises().filter(e => e.muscle === exercise.muscle).length <= 1;
    const smallGuarded = ['chest', 'back', 'quads', 'hamstrings', 'calves', 'traps', 'forearms', 'abs', 'glutes'].includes(exercise.muscle);
    if (lastForMuscle && !(exercise as any).optional && (floorRaised || smallGuarded)) return -Infinity;
    const cost = estimateBBExerciseCost(exercise);
    const finisher = exercise.character === 'памп' || exercise.repsRange?.[0] >= 15 ? 20 : 0;
    const accessory = exercise.role === 'accessory' ? 10 : 0;
    const isolation = catalogType(exercise) === 'isolation' ? 5 : 0;
    // Keep categorical priorities dominant while normalizing continuous costs
    // to comparable 0-10 ranges for deterministic ranking.
    const normalizedSystemic = Math.min(10, cost.systemic / 2);
    const normalizedTime = Math.min(10, cost.timeSeconds / 600 * 10);
    return finisher + accessory + isolation + normalizedSystemic + normalizedTime;
  };
  const reducible = (exercise: BBExercise): number => {
    if ((exercise as any).warmupActivator) return -Infinity;
    if (exercise.role === 'primary') return -Infinity;
    if (Number((exercise as any).schemeAssignedSets) > 0) return -Infinity;
    if (exerciseSetCount(exercise) <= minSets) return -Infinity;
    // P2: сравниваем общий объём мышцы в сессии с полом мышцы (а не сеты 1 упражнения).
    if (muscleSetsInSession(exercise.muscle) - 1 < floorFor(exercise.muscle)) return -Infinity;
    const finisher = exercise.character === 'памп' || exercise.repsRange?.[0] >= 15 ? 20 : 0;
    const isolation = catalogType(exercise) === 'isolation' ? 10 : 0;
    return finisher + isolation + estimateBBExerciseCost(exercise).timeSeconds / 120;
  };
  while (session.exercises.length > 1) {
    const cost = estimateBBSessionCost(session);
    // Лимит упражнений/сетов считает только рабочие упражнения (без warmup).
    const workingCount = workingExercises().length;
    const workingSets = workingExercises().reduce((sum, ex) => sum + exerciseSetCount(ex), 0);
    if (workingCount <= maxExercises && workingSets <= maxWorkingSets && cost.timeSeconds <= maxTime && cost.axial <= maxAxial) break;
    const axialOnlyExceeded = budget.maxAxial != null
      && cost.axial > maxAxial
      && workingCount <= maxExercises
      && workingSets <= maxWorkingSets
      && cost.timeSeconds <= maxTime;
    const present = muscles();
    const setCandidates = session.exercises
      .map((exercise, index) => ({ exercise, index, score: reducible(exercise) }))
      .filter(item => Number.isFinite(item.score))
      .filter(item => !axialOnlyExceeded || estimateBBExerciseCost(item.exercise).axial > 0)
      .sort((a, b) => b.score - a.score);
    const setCandidate = (workingSets > maxWorkingSets || workingCount <= maxExercises) ? setCandidates[0] : undefined;
    if (setCandidate) {
      syncSets(setCandidate.exercise, exerciseSetCount(setCandidate.exercise) - 1);
      continue;
    }
    const candidates = session.exercises
      .map((exercise, index) => ({ exercise, index, score: removable(exercise) }))
      .filter(item => Number.isFinite(item.score))
      .filter(item => item.exercise.role !== 'primary')
      .filter(item => !axialOnlyExceeded || estimateBBExerciseCost(item.exercise).axial > 0)
      .filter(item => session.exercises.filter(ex => ex.muscle === item.exercise.muscle).length > 1 || present.size > 1)
      .sort((a, b) => b.score - a.score);
    const candidate = candidates[0];
    if (!candidate) break;
    removed.push(...session.exercises.splice(candidate.index, 1));
  }
    return { removed, cost: estimateBBSessionCost(session) };
}
