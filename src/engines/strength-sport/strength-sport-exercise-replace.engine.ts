/**
 * strength-sport-exercise-replace.engine.ts — замена упражнения в плане ТА/стронга
 * (движковая часть P1-8; UI подключается отдельно).
 *
 * Правила:
 *  - план не мутируется: копируется только ветка неделя → сессия → упражнение;
 *  - сохраняются role/character/reps/rir/tempo/restSeconds/comment; sets всегда равен
 *    числу workSets; если старые workSets пусты, а sets > 0 — сеты синтезируются;
 *  - если у старого подхода pct>0 и для нового лифта есть реальный ПМ
 *    (basePmFallbackKey == null), вес считается общим резолвером builder
 *    (resolveStrengthSportWeight: вариант/прогрессия/фолбэк снарядов/female/травмы,
 *    округление 2.5 кг; в faithful-цикле — tmFactor без прогрессии);
 *    placeholder-фолбэк (60/80/100/120) или неизвестный/non-PM id — вес остаётся прежним
 *    с предупреждением, pmBasis='kept';
 *  - замена на bodyweight-упражнение (каталог loadModel='bodyweight' или bodyweight:true
 *    в шаблоне цикла) — вес 0, чужой pct очищен, без предупреждения про ПМ/placeholder;
 *  - warmupSets старого упражнения не переносятся;
 *  - замена на другой паттерн разрешена с предупреждением (не блокирует).
 *
 * Только чтение каталога (SS_EX_META) для подсказок альтернатив.
 */

import type { StrengthSportExercise, StrengthSportPlan, StrengthSportSet } from './strength-sport.types';
import { basePmFallbackKey, SS_EX_META, resolveStrengthSportWeight } from './strength-sport-pool.engine';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { getSSCycleById } from '../../data/ss-cycles/ss-cycle-index';
import type { SSCycleTemplate, SSExerciseSpec } from '../../data/ss-cycles/ss-types';

export interface ExerciseLocation {
  week: number;
  day: number;
  exerciseId: string;
}

export interface ExerciseReplacement {
  id: string;
  name: string;
  group?: string;
  pattern?: string;
}

export interface ExerciseAlternative {
  id: string;
  name: string;
  note?: string;
  /** Каталог SS_EX_META: чтобы замена знала реальный паттерн/группу и предупреждала о смене. */
  group?: string;
  pattern?: string;
}

export interface ReplaceExerciseResult {
  ok: boolean;
  /** Новый план (вход не мутируется). */
  plan?: StrengthSportPlan;
  warnings: string[];
  error?: string;
  /** Как изменились веса: какой ПМ использован (или 'kept'). */
  pmBasis?: 'replaced_pm' | 'kept';
}

const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';

interface LocatedExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportPlan['weeksData'][number];
  session: StrengthSportPlan['weeksData'][number]['sessions'][number];
  exercise: StrengthSportExercise;
}

function locateExercise(
  plan: StrengthSportPlan | null | undefined,
  loc: ExerciseLocation | null | undefined,
): LocatedExercise | null {
  if (!plan || !Array.isArray(plan.weeksData) || !loc) return null;
  const weekNum = Number(loc.week);
  const dayNum = Number(loc.day);
  const exId = typeof loc.exerciseId === 'string' ? loc.exerciseId : '';
  if (!Number.isFinite(weekNum) || !Number.isFinite(dayNum) || !exId) return null;
  const weekIndex = plan.weeksData.findIndex((w) => w && Number(w.week) === weekNum);
  if (weekIndex < 0) return null;
  const week = plan.weeksData[weekIndex];
  if (!Array.isArray(week.sessions)) return null;
  const sessionIndex = week.sessions.findIndex((s) => s && Number(s.day) === dayNum);
  if (sessionIndex < 0) return null;
  const session = week.sessions[sessionIndex];
  if (!Array.isArray(session.exercises)) return null;
  const exerciseIndex = session.exercises.findIndex((e) => e && e.id === exId);
  if (exerciseIndex < 0) return null;
  return {
    weekIndex,
    sessionIndex,
    exerciseIndex,
    week,
    session,
    exercise: session.exercises[exerciseIndex],
  };
}

/** Найти упражнение в плане по неделе/дню/id; null если не найдено. */
export function findExerciseInPlan(
  plan: StrengthSportPlan | null | undefined,
  loc: ExerciseLocation,
): StrengthSportExercise | null {
  return locateExercise(plan, loc)?.exercise ?? null;
}

function movementTags(text: string): Set<string> {
  const t = String(text ?? '').toLowerCase();
  const tags = new Set<string>();
  if (t.includes('snatch')) tags.add('snatch');
  if (t.includes('clean')) tags.add('clean');
  if (t.includes('jerk')) tags.add('jerk');
  if (t.includes('squat')) tags.add('squat');
  if ((t.includes('press') && !t.startsWith('leg_press')) || t.includes('ohp') || t.includes('push')) {
    tags.add('press');
  }
  if (t.includes('pull') || t.includes('deadlift') || t.includes('rdl') || t.includes('hinge') || t.includes('row')) {
    tags.add('pull');
  }
  if (
    /yoke|farmer|frame|husafell|conan|shield|duck|zercher|sandbag|keg|stone|atlas|tire|sled|truck|arm_over|car_deadlift|carry|viking|circus|log_/.test(
      t,
    )
  ) {
    tags.add('strongman');
  }
  if (t.includes('lunge') || t.includes('split')) tags.add('lunge');
  return tags;
}

const FALLBACK_ALTERNATIVE_IDS = ['back_squat', 'snatch', 'clean_and_jerk', 'deadlift', 'ohp', 'front_squat'];
const MAX_ALTERNATIVES = 12;

/**
 * Альтернативы по семейству движения / паттерну / группе (из каталога SS_EX_META).
 * Исключает сам id, без дублей; порядок детерминирован (счёт совпадения, затем каталог).
 */
export function suggestExerciseAlternatives(
  exercise: Pick<StrengthSportExercise, 'id' | 'name' | 'group' | 'pattern'>,
): ExerciseAlternative[] {
  const selfId = String(exercise?.id ?? '').trim();
  const group = String(exercise?.group ?? '').trim();
  const pattern = String(exercise?.pattern ?? '').trim();
  const tags = movementTags(`${selfId} ${pattern}`);

  const scored: Array<{ id: string; name: string; note: string; score: number; order: number }> = [];
  let order = 0;
  for (const [cid, meta] of Object.entries(SS_EX_META)) {
    const idx = order++;
    if (!cid || cid === selfId) continue;
    const candTags = movementTags(`${cid} ${meta.pattern}`);
    const shared = [...tags].filter((t) => candTags.has(t));
    let score = shared.length * 50;
    if (pattern && meta.pattern === pattern) score += 8;
    if (group && meta.group === group) score += 4;
    if (score <= 0) continue;
    let note: string;
    if (shared.length > 0) note = `семейство: ${shared.join(', ')}`;
    else if (pattern && meta.pattern === pattern) note = `паттерн: ${pattern}`;
    else note = `группа: ${group}`;
    scored.push({ id: cid, name: meta.name || cid, note, score, order: idx });
  }

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  if (scored.length > 0) {
    return scored.slice(0, MAX_ALTERNATIVES).map((s) => ({
      id: s.id,
      name: s.name,
      note: s.note,
      group: SS_EX_META[s.id]?.group,
      pattern: SS_EX_META[s.id]?.pattern,
    }));
  }

  // Нет совпадений по паттерну/группе (неизвестный id) — базовые варианты каталога.
  const fallback: ExerciseAlternative[] = [];
  for (const cid of FALLBACK_ALTERNATIVE_IDS) {
    if (cid === selfId || !SS_EX_META[cid]) continue;
    fallback.push({
      id: cid,
      name: SS_EX_META[cid].name || cid,
      note: 'базовый вариант',
      group: SS_EX_META[cid].group,
      pattern: SS_EX_META[cid].pattern,
    });
  }
  return fallback;
}

function parseFirstInt(raw: unknown, fallback: number): number {
  const m = String(raw ?? '').match(/\d+/);
  if (!m) return fallback;
  const n = parseInt(m[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function findCycleExerciseSpec(
  template: SSCycleTemplate | undefined,
  id: string,
  week: number,
  day: number,
): SSExerciseSpec | undefined {
  if (!template) return undefined;
  const weeks = template.weeks || [];
  const sameWeek = weeks[week - 1];
  if (sameWeek) {
    const sameDay = sameWeek[day - 1];
    const dayHit = sameDay?.exercises?.find((e) => e.id === id);
    if (dayHit) return dayHit;
    for (const d of sameWeek) {
      const hit = d.exercises?.find((e) => e.id === id);
      if (hit) return hit;
    }
  }
  for (const wk of weeks) {
    for (const d of wk) {
      const hit = d.exercises?.find((e) => e.id === id);
      if (hit) return hit;
    }
  }
  return undefined;
}

/**
 * Заменить упражнение в плане по локации.
 * Возвращает новый план (вход не мутируется) либо ошибку.
 */
export function replaceExerciseInPlan(
  plan: StrengthSportPlan,
  loc: ExerciseLocation,
  replacement: ExerciseReplacement,
): ReplaceExerciseResult {
  const found = locateExercise(plan, loc);
  if (!found) return { ok: false, warnings: [], error: ERROR_NOT_FOUND };

  const rep = replacement ?? ({} as ExerciseReplacement);
  const rid = String(rep.id ?? '').trim();
  const rname = String(rep.name ?? '').trim();
  if (!rid) return { ok: false, warnings: [], error: 'Не указан id нового упражнения' };
  if (!rname) return { ok: false, warnings: [], error: 'Не указано название нового упражнения' };
  const old = found.exercise;
  if (rid === old.id) {
    return { ok: false, warnings: [], error: 'Упражнение не изменилось: выбран тот же id' };
  }

  const nextGroup = typeof rep.group === 'string' && rep.group.trim() ? rep.group : old.group;
  const nextPattern = typeof rep.pattern === 'string' && rep.pattern.trim() ? rep.pattern : old.pattern;

  const warnings: string[] = [];
  let usedReplacedPm = false;
  let warnedMissingPm = false;

  const wm = plan.workMax || {};
  const snapAny: any = (plan as any).inputSnapshot || {};
  const weekNumRaw = Number(found.week?.week ?? loc.week);
  const weekNum = Number.isFinite(weekNumRaw) ? weekNumRaw : 1;
  const dayNumRaw = Number(found.session?.day ?? loc.day);
  const dayNum = Number.isFinite(dayNumRaw) && dayNumRaw > 0 ? dayNumRaw : 1;
  const cycleId = typeof snapAny.cycleId === 'string' ? snapAny.cycleId : undefined;
  const faithfulCycle = !!cycleId && (snapAny.cycleMode == null || snapAny.cycleMode === 'faithful');
  const cycleTemplate = cycleId ? getSSCycleById(cycleId) : undefined;
  const cycleSpec = cycleId ? findCycleExerciseSpec(cycleTemplate, rid, weekNum, dayNum) : undefined;
  // Неизвестный id (нет в SS_EX_META) или bodyweight-упражнение не получают ПМ из
  // basePmFor: иначе неизвестный id унаследовал бы фолбэк backSquat.
  const templateBodyweight = !!cycleSpec?.bodyweight;
  const isBodyweightTarget = isBodyweightExerciseSS(rid) || templateBodyweight;
  const knownLift = Object.prototype.hasOwnProperty.call(SS_EX_META, rid) && !isBodyweightTarget;
  // В цикле явный ex.base из шаблона (при реальном ПМ ключа) — не placeholder.
  const templateBaseKey = cycleSpec?.base;
  const explicitTemplateBase = !!(templateBaseKey && Number((wm as any)[templateBaseKey]) > 0);
  const fb = knownLift ? (explicitTemplateBase ? null : basePmFallbackKey(rid, wm)) : null;
  const useRealPm = knownLift && fb == null;
  const snapWeeks = Number(snapAny.weeks);
  const planWeeks = Number(plan.weeks);
  const totalWeeks =
    Number.isFinite(snapWeeks) && snapWeeks > 0
      ? snapWeeks
      : Number.isFinite(planWeeks) && planWeeks > 0
        ? planWeeks
        : weekNum;
  // Вес нового упражнения — через единый резолвер builder:
  // builder: basePmFor × variantPmFactor × pmForWeek по inputSnapshot;
  // цикл: basePmFor (или ex.base × baseMult) × tmFactor, faithful — без прогрессии,
  // adapt — с pmForWeek. Плюс STRONG_FALLBACK_COEFF без спец-снарядов,
  // female-коэффициенты, gentleFactor травм и округление 2.5 кг — как у builder.
  const weightInput: any = {
    ...snapAny,
    weeks: totalWeeks,
    level: snapAny.level ?? plan.level,
    goal: snapAny.goal ?? plan.goal,
    workMax: wm,
  };
  const weightOpts = cycleId
    ? {
        cycle: true,
        faithful: faithfulCycle,
        tmFactor: cycleTemplate?.meta.tmFactor ?? 1,
        base: cycleSpec?.base,
        baseMult: cycleSpec?.baseMult,
      }
    : undefined;

  const oldWorkSets = Array.isArray(old.workSets) ? old.workSets : [];
  let sourceSets: StrengthSportSet[];
  if (oldWorkSets.length > 0) {
    sourceSets = oldWorkSets;
  } else {
    const oldSetsN = Number(old.sets);
    const count = Number.isFinite(oldSetsN) && oldSetsN > 0 ? Math.floor(oldSetsN) : 0;
    if (count > 0) {
      const reps = parseFirstInt(old.reps, 5);
      const oldPctRaw = (old as any).pct;
      const oldPct = typeof oldPctRaw === 'number' && Number.isFinite(oldPctRaw) ? oldPctRaw : 0;
      sourceSets = Array.from({ length: count }, () => ({
        reps,
        rir: old.rir,
        weight: old.weight,
        pct: oldPct,
      }));
    } else {
      sourceSets = [];
    }
  }

  const newWorkSets: StrengthSportSet[] = sourceSets.map((set) => {
    const s = set ?? ({} as StrengthSportSet);
    if (isBodyweightTarget) {
      // Bodyweight: снаряд не назначается — вес 0, чужой pct старого упражнения
      // очищен; ПМ/placeholder тут не при чём (предупреждения нет).
      const { pct: _oldPct, ...rest } = s as any;
      return { ...rest, weight: 0 } as StrengthSportSet;
    }
    const pct = typeof s.pct === 'number' && Number.isFinite(s.pct) ? s.pct : 0;
    if (pct > 0 && useRealPm) {
      const resolvedWeight = resolveStrengthSportWeight(rid, weightInput, pct / 100, weekNum, weightOpts);
      if (resolvedWeight > 0) {
        usedReplacedPm = true;
        return { ...s, weight: resolvedWeight };
      }
    }
    if (pct > 0) {
      if (!warnedMissingPm) {
        warnedMissingPm = true;
        warnings.push(`ПМ для «${rname}» не найден (placeholder) — вес оставлен как был, проверьте вручную`);
      }
      // Вес оставлен (bodyweight/неизвестный id/placeholder) — чужой pct не сохраняем:
      // он относился к старому упражнению и врал бы в аудите/печати.
      const { pct: _oldPct, ...rest } = s as any;
      return rest as StrengthSportSet;
    }
    return { ...s };
  });

  if (nextPattern !== old.pattern) {
    warnings.push(`Замена на другой паттерн (${old.pattern} → ${nextPattern}) — проверьте распределение`);
  }

  const firstWeight = newWorkSets.length > 0 ? newWorkSets[0].weight : old.weight;
  const { warmupSets: _oldWarmupSets, ...oldBase } = old;
  const newExercise: StrengthSportExercise = {
    ...oldBase,
    id: rid,
    name: rname,
    group: nextGroup,
    pattern: nextPattern,
    sets: newWorkSets.length,
    workSets: newWorkSets,
    weight: isBodyweightTarget ? 0 : typeof firstWeight === 'number' ? firstWeight : old.weight,
  };

  const newSession = {
    ...found.session,
    exercises: found.session.exercises.map((e, i) => (i === found.exerciseIndex ? newExercise : e)),
  };
  const newWeek = {
    ...found.week,
    sessions: found.week.sessions.map((s, i) => (i === found.sessionIndex ? newSession : s)),
  };
  // Недельные суммы обязаны следовать за новыми workSets (вес/тоннаж замены).
  recomputeWeekTotals(newWeek);
  const newWeeksData = plan.weeksData.map((w, i) => (i === found.weekIndex ? newWeek : w));
  const newPlan: StrengthSportPlan = { ...plan, weeksData: newWeeksData };

  return {
    ok: true,
    plan: newPlan,
    warnings,
    pmBasis: usedReplacedPm ? 'replaced_pm' : 'kept',
  };
}
