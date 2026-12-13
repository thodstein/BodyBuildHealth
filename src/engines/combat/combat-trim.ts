/**
 * combat-trim.ts — срез объёма с сохранением структуры (сессия/неделя).
 *
 * Вынесено из combat-finalize.engine.ts без изменения поведения: `enforceSessionBudget`
 * и его приоритеты удаления (`removalPriority`, `PROTECTED_SCORE`) — один канон на
 * сессионный бюджет и на недельный срез тапера. Финализатор ре-экспортирует
 * `enforceSessionBudget`, поэтому старые импорты продолжают работать.
 */
import type { CombatSession, CombatWeek } from './combat.types';
import { inCombatGroup } from './combat-groups';

/** Порог «не трогать»: единственный стимул мышцы. */
export const PROTECTED_SCORE = 100;

/**
 * P1: оценка темпа повтора (с) — подъём+опускание в среднем темпе. Это допущение
 * движка, а не физиологическая константа: нужно только переводить сеты в минуты.
 */
const WORK_SEC_PER_REP = 3.5;
/** 8′ разминки/переходов на сессию — единая надбавка (задана каноном длительности). */
const SESSION_WARMUP_MIN = 8;
const SESSION_DURATION_MIN = 20;
const SESSION_DURATION_MAX = 120;

/**
 * Длительность сессии по ФАКТУ: Σ(рабочие сеты × (работа + отдых)) + 8′ разминки,
 * кламп 20–120 мин. Работа сета — reps × 3.5с, для изометрий — holdSeconds.
 * Раньше `durationMin = упражнений×10+10` и после тримов/DUP/правок не
 * пересчитывался: UI/печать/XLSX/ICS показывали число, не связанное с планом.
 */
export function recomputeSessionDuration(sess: CombatSession): number {
  let sec = 0;
  for (const ex of sess?.exercises || []) {
    const exRest = Number(ex.restSeconds);
    const fallbackRest = Number.isFinite(exRest) && exRest >= 0 ? exRest : 75;
    for (const s of ex.workSets || []) {
      const hold = Number((s as any).holdSeconds);
      const reps = Number(s.reps);
      const work =
        Number.isFinite(hold) && hold > 0 ? hold : Math.max(0, Number.isFinite(reps) ? reps : 0) * WORK_SEC_PER_REP;
      const rest = Number(s.restSeconds);
      sec += work + (Number.isFinite(rest) && rest > 0 ? rest : fallbackRest);
    }
  }
  const minutes = Math.round(sec / 60) + SESSION_WARMUP_MIN;
  sess.durationMin = Math.max(SESSION_DURATION_MIN, Math.min(SESSION_DURATION_MAX, minutes));
  return sess.durationMin;
}

/** Пересчёт агрегатов недели по факту: иначе печать/XLSX/год и гейты читают старые числа. */
export function recomputeWeekAggregates(wk: CombatWeek): void {
  if (!wk?.sessions) return;
  wk.totalSets = wk.sessions.reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + (e.sets || 0), 0), 0);
  wk.totalTonnage = wk.sessions.reduce(
    (s, sess) => s + sess.exercises.reduce((a, e) => a + e.workSets.reduce((x, ws) => x + ws.weight * ws.reps, 0), 0),
    0,
  );
}

/**
 * Минимальный объём prehab за неделю. Финализатор добивает face_pull до 3×15
 * (плечо/скапула), поэтому срезать prehab ниже этого в тапере бессмысленно:
 * финализация вернула бы сеты обратно, и обещанная кривая объёма стала бы ложью.
 */
const PREHAB_MIN_SETS = 3;

/** «Цена удаления» упражнения: чем выше, тем жальнее удалять.
 *  primary-база и последний стимул мышцы получают высокий балл (их не режем). */
function removalPriority(ex: any, muscleCounts: Map<string, number>): number {
  const grp = ex.group || '';
  let score = 0;
  if ((muscleCounts.get(grp) || 0) <= 1) score += PROTECTED_SCORE; // единственный стимул мышцы
  if (ex.role === 'primary') score += 50; // база
  if (ex.pattern === 'plyo') score += 20; // плиометрика: легко вернуть
  // PRO-6: ротация — основной боевой паттерн (удар/бросок); не срезаем её
  // раньше обычного аксессуара в тапере.
  if (ex.pattern === 'rotation' || inCombatGroup(ex.id, 'rotational')) score += 20;
  if (inCombatGroup(ex.id, 'neck')) score += 40; // шея — превенция травм
  if (inCombatGroup(ex.id, 'grip')) score += 30;
  if (ex.pattern === 'isolation') score += 10;
  score += ex.sets || 0; // многосетные сетим первыми
  return score;
}

/**
 * ПРИМЕНЯЕТ лимиты сессии: удаляет упражнения, пока не влезем в
 * maxSets/maxExercises. Возвращает число удалённых упражнений (0 = уже ок).
 * Раньше превышение только предупреждалось, и перегруженная сессия доходила
 * до пользователя и в печать как есть.
 */
export function enforceSessionBudget(
  sess: CombatSession,
  lim: { maxSets: number; maxExercises: number },
  totalSets?: number,
  note?: (msg: string) => void,
): number {
  const setsOf = (s: CombatSession) => s.exercises.reduce((a, e) => a + (e.sets || 0), 0);
  let total = typeof totalSets === 'number' ? totalSets : setsOf(sess);
  let removed = 0;
  const recount = () => {
    const counts = new Map<string, number>();
    for (const e of sess.exercises) counts.set(e.group || '', (counts.get(e.group || '') || 0) + 1);
    return counts;
  };
  const prune = (overEx: number, overSets: number) => {
    while (sess.exercises.length > overEx || total > overSets) {
      const counts = recount();
      // priority = «цена удаления» (чем ниже, тем легче жертвуем); берём минимальную
      const candidates = sess.exercises.map((ex, i) => ({ ex, i, p: removalPriority(ex, counts) }));
      if (!candidates.length) return;
      candidates.sort((a, b) => a.p - b.p);
      const victim = candidates[0];
      if (victim.p >= PROTECTED_SCORE) return; // всё защищено (единственные стимулы/база) — предупреждение ниже
      note?.(
        `удалён ${victim.ex.name} — ${sess.exercises.length} упр / ${total} сетов > лимита ${overEx} / ${overSets}.`,
      );
      sess.exercises.splice(victim.i, 1);
      total = setsOf(sess);
      removed++;
    }
  };
  prune(lim.maxExercises, lim.maxSets);
  // Если упражнения кончились (всё — последние стимулы своих мышц), уменьшаем
  // СЕТЫ вместо нарушения лимита: лучше 2×6, чем 3×6 при бюджете 14.
  const setFloor = (ex: any) => (ex.role === 'primary' ? 2 : 1);
  while (total > lim.maxSets) {
    const counts = recount();
    const reducible = sess.exercises
      .map((ex, i) => ({ ex, i, p: removalPriority(ex, counts) }))
      .filter((c) => (c.ex.sets || 0) > setFloor(c.ex))
      .sort((a, b) => a.p - b.p);
    if (!reducible.length) break;
    const target = reducible[0].ex;
    target.sets -= 1;
    target.workSets = target.workSets.slice(0, target.sets);
    total = setsOf(sess);
    note?.(`${target.name}: сеты ${target.sets + 1}→${target.sets} ради лимита ${lim.maxSets} (упражнения кончились).`);
  }
  if (sess.exercises.length > lim.maxExercises || total > lim.maxSets) {
    note?.(
      `не влезло в лимит (${lim.maxExercises} упр / ${lim.maxSets} сетов): осталось ${sess.exercises.length} / ${total} — только база и последние стимулы мышц, снизьте сеты вручную.`,
    );
  }
  return removed;
}

export interface TrimWeekResult {
  /** Сколько упражнений снято целиком. */
  removed: number;
  /** Фактический объём недели после среза. */
  achieved: number;
  /** Насколько не удалось дойти до цели (0 = цель достигнута). */
  shortfall: number;
}

/**
 * Канон пика для тапера: максимум сетов по неделям ДО предтапера, без делода и
 * тапера. Тот же критерий использует P1-гейт бой-недели — если он разъедется,
 * гейт и трим будут спорить о разных знаменателях.
 */
export function taperPeakSets(weeksData: CombatWeek[], fw: number): number {
  return Math.max(0, ...weeksData.filter((w) => w.week < fw - 1 && !w.deload && !w.taper).map((w) => w.totalSets || 0));
}

/**
 * Факт-строка тапера по ФАКТИЧЕСКИМ неделям (после трима), а не по множителям:
 * «Тапер-факт: бой-неделя N сетов = X% пика». null — если бой-недели/пика нет.
 */
export function taperFactLine(weeksData: CombatWeek[], fw: number, peak?: number): string | null {
  const fwData = weeksData.find((w) => w.week === fw);
  const peakSets = typeof peak === 'number' ? peak : taperPeakSets(weeksData, fw);
  if (!fwData || fwData.deload || peakSets <= 0 || !(fwData.totalSets || 0)) return null;
  const pct = Math.round(((fwData.totalSets || 0) / peakSets) * 100);
  return `Тапер-факт: бой-неделя ${fw} ${fwData.totalSets} сетов = ${pct}% пика (цель ≤65%, Bosquet −41…−60%)`;
}

/** Приоритетная группа, которую нельзя потерять ни при каком срезе. */
function priorityGroupOf(ex: any): 'neck' | 'grip' | 'core' | null {
  const id = String(ex?.id || '');
  if (inCombatGroup(id, 'neck')) return 'neck';
  if (inCombatGroup(id, 'grip')) return 'grip';
  if (ex?.group === 'core' || inCombatGroup(id, 'core_anti')) return 'core';
  return null;
}

function isPrehab(ex: any): boolean {
  return inCombatGroup(String(ex?.id || ''), 'prehab');
}

/** Пол сета: ниже база не работает, аксессуар держит хотя бы один стимул. */
function setFloorOf(ex: any): number {
  return ex.role === 'primary' ? 2 : 1;
}

/**
 * Срезает неделю до `targetSets` сета, снимая САМЫЕ ДЕШЁВЫЕ (по removalPriority)
 * сеты/упражнения по одному за проход:
 *  - последний стимул группы мышц не удаляется (PROTECTED_SCORE логика);
 *  - приоритетные группы neck/grip/core не теряют последний стимул;
 *  - prehab (face_pull) не опускается ниже 3 сетов за неделю — иначе
 *    финализатор вернёт его обратно и объём перестанет быть срезанным;
 *  - сессия не остаётся без упражнений; пол сета: primary ≥2, accessory ≥1;
 *  - totalSets/totalTonnage пересчитываются по факту.
 *
 * Чистая функция: мутирует только переданную неделю, без дат/случайности.
 */
export function trimWeekToSets(wk: CombatWeek, targetSets: number, note?: (msg: string) => void): TrimWeekResult {
  const sessions = Array.isArray(wk?.sessions) ? wk.sessions : [];
  const totalOf = () => sessions.reduce((a, s) => a + (s.exercises || []).reduce((x, e) => x + (e.sets || 0), 0), 0);
  const target = Math.max(0, Math.round(Number(targetSets) || 0));
  let total = totalOf();
  let removed = 0;

  const weekCounts = () => {
    const counts = new Map<string, number>();
    for (const s of sessions)
      for (const e of s.exercises || []) counts.set(e.group || '', (counts.get(e.group || '') || 0) + 1);
    return counts;
  };
  const weekSetsWhere = (pred: (e: any) => boolean) => {
    let n = 0;
    for (const s of sessions) for (const e of s.exercises || []) if (pred(e)) n += e.sets || 0;
    return n;
  };
  const priorityWeekCount = (group: 'neck' | 'grip' | 'core') => {
    let n = 0;
    for (const s of sessions) for (const e of s.exercises || []) if (priorityGroupOf(e) === group) n++;
    return n;
  };
  const prehabSets = () => weekSetsWhere(isPrehab);

  const canReduceSet = (ex: any) => {
    if ((ex.sets || 0) <= setFloorOf(ex)) return false;
    if (isPrehab(ex) && prehabSets() - 1 < PREHAB_MIN_SETS) return false;
    return true;
  };
  const canRemove = (sess: CombatSession, ex: any) => {
    if (sess.exercises.length <= 1) return false;
    if ((weekCounts().get(ex.group || '') || 0) <= 1) return false; // последний стимул мышцы
    const pg = priorityGroupOf(ex);
    if (pg && priorityWeekCount(pg) <= 1) return false; // последний стимул шеи/хвата/core
    if (isPrehab(ex) && prehabSets() - (ex.sets || 0) < PREHAB_MIN_SETS) return false;
    return true;
  };
  const syncSets = (ex: any) => {
    ex.workSets = (ex.workSets || []).slice(0, ex.sets);
    while (ex.workSets.length < ex.sets) ex.workSets.push({ reps: 5, rir: 2, weight: ex.weight } as any);
  };

  while (total > target) {
    const counts = weekCounts();
    // 1) самый дешёвый СЕТ (пол: primary 2 / accessory 1)
    let bestSet: { ex: any; p: number } | null = null;
    for (const sess of sessions)
      for (const ex of sess.exercises || []) {
        if (!canReduceSet(ex)) continue;
        const p = removalPriority(ex, counts);
        if (!bestSet || p < bestSet.p) bestSet = { ex, p };
      }
    // 2) самое дешёвое УПРАЖНЕНИЕ целиком
    let bestEx: { sess: CombatSession; ex: any; p: number } | null = null;
    for (const sess of sessions)
      for (const ex of sess.exercises || []) {
        if (!canRemove(sess, ex)) continue;
        const p = removalPriority(ex, counts);
        if (!bestEx || p < bestEx.p) bestEx = { sess, ex, p };
      }
    if (!bestSet && !bestEx) break; // остались только защищённые стимулы
    if (bestSet && (!bestEx || bestSet.p <= bestEx.p)) {
      const ex = bestSet.ex;
      const before = ex.sets;
      ex.sets -= 1;
      syncSets(ex);
      total -= 1;
      note?.(`${ex.name}: сеты ${before}→${ex.sets} — цель ${target} сетов недели.`);
      continue;
    }
    const { sess, ex } = bestEx!;
    const drop = ex.sets || 0;
    sess.exercises.splice(sess.exercises.indexOf(ex), 1);
    total -= drop;
    removed++;
    note?.(
      `удалён ${ex.name} (${drop} сетов) — ${sess.exercises.length} упр / ${total} сетов в неделе (цель ${target}).`,
    );
  }

  // Агрегаты недели — по ФАКТУ: иначе печать/XLSX/год и гейт читают старые числа.
  // Длительности сессий — тоже: после среза сетов старое «упражнений×10+10» врало.
  const achieved = totalOf();
  wk.totalSets = achieved;
  recomputeWeekAggregates(wk);
  for (const sess of sessions) recomputeSessionDuration(sess);
  return { removed, achieved, shortfall: Math.max(0, achieved - target) };
}
