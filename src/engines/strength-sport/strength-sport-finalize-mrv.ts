/**
 * strength-sport-finalize-mrv.ts — per-lift landmarks, MRV enforce и предупреждения недели
 * (вынесено из finalizeStrengthSportPlan без изменения поведения).
 */

import type { StrengthSportPlan } from './strength-sport.types';
import { getWL, getStrong } from './strength-sport-volume';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { CARRY_DIST, carryIds, measureWeek, stoneIds } from './strength-sport-finalize-measure';

export interface FinalizeMrvContext {
  mode: StrengthSportPlan['mode'];
  level: StrengthSportPlan['level'];
  faithfulCycle: boolean;
}

// P1-честность: любая резка sets/distance/reps обязана обновить подпись `reps`
// упражнения — иначе подпись мышц (carry «3×20м» при 2 сетах) врёт факту.
export function syncRepLabels(wk: any): void {
  for (const sess of wk.sessions)
    for (const ex of sess.exercises) {
      const ws0: any = ex.workSets?.[0];
      if (ws0 && ws0.distanceM) {
        ex.reps = `${ex.sets}×${ws0.distanceM}м`;
      } else if (ex.workSets?.length) {
        // подпись из фактических повторов (первый→последний)
        const rs = ex.workSets.map((s: any) => s.reps).filter((r: any) => Number.isFinite(r));
        if (rs.length && rs.every((r: number) => r > 0)) {
          const lo = Math.min(...rs),
            hi = Math.max(...rs);
          ex.reps = lo === hi ? String(lo) : `${lo}-${hi}`;
        }
      }
    }
}

export function enforceWeekMrvAndWarnings(
  wk: any,
  ctx: FinalizeMrvContext,
): { warnings: string[]; metrics: ReturnType<typeof measureWeek> } {
  const { mode, level, faithfulCycle } = ctx;
  const warnings: string[] = [];
  const lvl = level;
  const lmS = getWL(lvl, 'snatch');
  const lmC = getWL(lvl, 'cleanJerk');
  const lmSq = mode === 'strongman' ? getStrong(lvl, 'squat') : getWL(lvl, 'squat');
  const lmPull = getWL(lvl, 'pull');
  const lmPress = mode === 'strongman' ? getStrong(lvl, 'overhead') : getWL(lvl, 'press');
  const lmCarry = getStrong(lvl, 'carry');
  const lmStone = getStrong(lvl, 'stone');
  const lmGrip = getStrong(lvl, 'grip');
  const lmHold = getStrong(lvl, 'hold');
  const lmDrag = getStrong(lvl, 'drag');
  // PRO enforce: если перебор > MRV — режем accessory до MRV (как BB normalizeWeekMrv)
  const enforceCategory = (ids: string[], current: number, mrv: number, isLifts: boolean) => {
    if (faithfulCycle) return; // дословный цикл: раскладку источника не режем (только предупреждаем)
    if (current <= mrv) return;
    let over = current - mrv;
    for (const sess of wk.sessions) {
      for (let i = sess.exercises.length - 1; i >= 0 && over > 0; i--) {
        const ex = sess.exercises[i];
        if (!ids.includes(ex.id)) continue;
        if (
          ex.role !== 'accessory' &&
          sess.exercises.filter((e: any) => ids.includes(e.id) && e.role === 'primary').length <= 1
        )
          continue;
        if (isLifts) {
          // lifts — уменьшаем reps на 1 на сет (снижает lifts на sets)
          for (const ws of ex.workSets) {
            if (ws.reps > 1) {
              ws.reps -= 1;
              over -= 1;
              if (over <= 0) break;
            }
          }
          ex.reps = `${ex.workSets[0]?.reps || 1}-${ex.workSets[0]?.reps || 1}`;
          // P1: если повторы уже на полу 1, но перебор остался — снимаем сеты
          // (иначе «камни 24 > MRV 22» оставалось в плане после enforce).
          while (over > 0 && ex.sets > 2) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            over -= 1;
            ex.reps = `${ex.workSets[0]?.reps || 1}-${ex.workSets[0]?.reps || 1}`;
          }
        } else {
          if (ex.sets > 2) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            over -= 1;
          }
          // P1: если резать сеты больше некуда (всё на полу 2), но перебор
          // остался — режем reps этих подходов (для lifts-категорий это
          // единственный доступный рычаг). Иначе MRV превышается молча
          // (наблюдалось: неделя 3 «камни 24 > MRV 22» после enforce).
          while (over > 0 && ex.sets <= 2) {
            let cut = false;
            for (const ws of ex.workSets) {
              if (ws.reps > 1) {
                ws.reps -= 1;
                over -= 1;
                cut = true;
                if (over <= 0) break;
              }
            }
            if (!cut) break;
            const rs = ex.workSets.map((s: any) => s.reps);
            ex.reps = `${Math.min(...rs)}-${Math.max(...rs)}`;
          }
        }
      }
    }
    recomputeWeekTotals(wk);
  };
  // Метрики до резки — на них решает enforce (сравниваем с MRV).
  let m0 = measureWeek(wk);
  if (lmSq && m0.liftsSquat > lmSq.mrv)
    enforceCategory(
      [
        'back_squat',
        'front_squat',
        'squat',
        'hack_squat',
        'front_squat_clean_grip',
        'overhead_squat_v2',
        'pause_squat',
        'tempo_squat',
      ],
      m0.liftsSquat,
      lmSq.mrv,
      false,
    );
  if (lmPull && m0.liftsPull > lmPull.mrv)
    enforceCategory(
      [
        'snatch_pull',
        'clean_pull',
        'rdl',
        'deadlift',
        'sumo_dl',
        'axle_deadlift',
        'car_deadlift_18',
        'car_deadlift_side',
        'deadlift_max',
        'deficit_pull',
        'pause_pull',
      ],
      m0.liftsPull,
      lmPull.mrv,
      false,
    );
  if (lmPress && m0.liftsOverhead > lmPress.mrv)
    enforceCategory(
      [
        'log_press',
        'axle_press',
        'viking_press',
        'push_press',
        'ohp',
        'circus_db_press',
        'circus_db_medley',
        'push_jerk',
        'split_jerk',
        'db_press',
        'bench_bar',
        'pin_press',
      ],
      m0.liftsOverhead,
      lmPress.mrv,
      false,
    );
  // Камни: раньше был ТОЛЬКО warning без enforce (перебор каждый план не лечился).
  if (lmStone && m0.stoneLifts > lmStone.mrv) enforceCategory(stoneIds, m0.stoneLifts, lmStone.mrv, true);
  if (lmS && m0.liftsSnatch > lmS.mrv)
    enforceCategory(
      [
        'snatch',
        'hang_snatch',
        'power_snatch',
        'muscle_snatch',
        'deficit_snatch',
        'block_snatch',
        'pause_snatch',
        'high_hang_snatch',
      ],
      m0.liftsSnatch,
      lmS.mrv,
      true,
    );
  if (lmC && m0.liftsClean > lmC.mrv)
    enforceCategory(
      [
        'clean_and_jerk',
        'hang_clean',
        'power_clean',
        'muscle_clean',
        'push_jerk',
        'split_jerk',
        'clean_pull',
        'deficit_clean',
        'block_clean',
        'pause_clean',
      ],
      m0.liftsClean,
      lmC.mrv,
      true,
    );
  // Carry: единицы — МЕТРЫ (как warning). Раньше передавались СЕТЫ против mrv/25 —
  // при переборе метров enforce резал не то и не до конца.
  if (!faithfulCycle && lmCarry && m0.carryMeters > lmCarry.mrv) {
    let overM = m0.carryMeters - lmCarry.mrv;
    for (const sess of wk.sessions) {
      for (let i = sess.exercises.length - 1; i >= 0 && overM > 0; i--) {
        const ex = sess.exercises[i];
        if (!carryIds.includes(ex.id)) continue;
        if (
          ex.role !== 'accessory' &&
          sess.exercises.filter((e: any) => carryIds.includes(e.id) && e.role === 'primary').length <= 1
        )
          continue;
        const d = (ex.workSets[0] as any)?.distanceM ?? CARRY_DIST[ex.id] ?? 20;
        // сначала режем длину подхода, потом сеты — как на реальном делоде
        while (overM > 0 && (ex.workSets[0] as any)?.distanceM && (ex.workSets[0] as any).distanceM > 10) {
          (ex.workSets[0] as any).distanceM = Math.max(10, (ex.workSets[0] as any).distanceM - 10);
          overM -= 10;
        }
        if (ex.sets > 2 && overM > 0) {
          ex.sets -= 1;
          ex.workSets = ex.workSets.slice(0, ex.sets);
          overM -= d;
        }
      }
    }
    recomputeWeekTotals(wk);
  }
  if (lmGrip && m0.gripSets > lmGrip.mrv)
    enforceCategory(
      [
        'farmers_walk_heavy',
        'yoke_walk',
        'frame_carry',
        'husafell_carry',
        'zercher_carry',
        'sandbag_carry',
        'conan_wheel',
        'shield_carry',
      ],
      m0.gripSets,
      lmGrip.mrv,
      false,
    );
  if (lmHold && m0.holdSets > lmHold.mrv)
    enforceCategory(['conan_wheel', 'shield_carry'], m0.holdSets, lmHold.mrv, false);
  if (lmDrag && m0.dragMeters > lmDrag.mrv)
    enforceCategory(
      ['truck_pull', 'arm_over_arm', 'sled_drag', 'sled_push'],
      Math.round(m0.dragMeters / 20),
      lmDrag.mrv,
      false,
    );
  // PRO-честность: перебор печатается ПОСЛЕ резки, по фактическому плану.
  // Раньше warning считался на значениях ДО enforce и врал числами.
  const m1 = measureWeek(wk);
  if (lmS && m1.liftsSnatch > lmS.mrv)
    warnings.push(
      `Нед ${wk.week}: рывок ${m1.liftsSnatch} подъёмов > MRV ${lmS.mrv} — перебор (среда не даёт срезать).`,
    );
  if (lmC && m1.liftsClean > lmC.mrv)
    warnings.push(`Нед ${wk.week}: толчок ${m1.liftsClean} подъёмов > MRV ${lmC.mrv}.`);
  // MEV — ориентир рабочей фазы. В тейпере/пике объём сознательно ниже MEV:
  // раньше финальная неделя плана получала «рывок 20 < MEV 25 — недобор объёма».
  const mevPhaseOk = !wk.taper && ['accumulation', 'intensification', 'integration'].includes(String(wk.phase));
  if (lmS && mevPhaseOk && m1.liftsSnatch < lmS.mev && mode !== 'strongman')
    warnings.push(`Нед ${wk.week}: рывок ${m1.liftsSnatch} < MEV ${lmS.mev} — недобор объёма.`);
  if (lmSq && m1.liftsSquat > lmSq.mrv)
    warnings.push(`Нед ${wk.week}: присед ${m1.liftsSquat} сетов > MRV ${lmSq.mrv}.`);
  if (lmPull && m1.liftsPull > lmPull.mrv)
    warnings.push(`Нед ${wk.week}: тяги ${m1.liftsPull} сетов > MRV ${lmPull.mrv}.`);
  if (lmPress && m1.liftsOverhead > lmPress.mrv)
    warnings.push(`Нед ${wk.week}: жим/лог ${m1.liftsOverhead} сетов > MRV ${lmPress.mrv}.`);
  if (lmCarry && m1.carryMeters > lmCarry.mrv)
    warnings.push(`Нед ${wk.week}: переноски ${m1.carryMeters}м > MRV ${lmCarry.mrv}м.`);
  if (lmStone && m1.stoneLifts > lmStone.mrv)
    warnings.push(`Нед ${wk.week}: камни ${m1.stoneLifts} подъёмов > MRV ${lmStone.mrv}.`);
  if (lmGrip && m1.gripSets > lmGrip.mrv)
    warnings.push(`Нед ${wk.week}: хват ${m1.gripSets} сетов > MRV ${lmGrip.mrv} — перебор (фермер+йок+рама).`);
  if (lmHold && m1.holdSets > lmHold.mrv)
    warnings.push(`Нед ${wk.week}: удержания ${m1.holdSets} сетов > MRV ${lmHold.mrv} (Конана/щит).`);
  if (lmDrag && m1.dragMeters > lmDrag.mrv)
    warnings.push(`Нед ${wk.week}: тяга ${m1.dragMeters}м > MRV ${lmDrag.mrv}м (трак/сани).`);
  return { warnings, metrics: m1 };
}
