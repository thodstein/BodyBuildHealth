/**
 * bb-builder-post.ts — поздние пост-финализационные проходы BB-плана:
 *  - закрепление специфических методологий (HIT Heavy Duty / SMH / Myo-rep match);
 *  - жёсткий бюджет времени сессии (`enforceMaxSessionMinutes`).
 * Вынесено из `bb-builder.engine.ts`.
 */

import type { SessionMethodology } from './bb-session-order.engine';
import { syncBBPlanSetShape } from './bb-validator.engine';
import { estimateSessionTimeWithSupersets, applySupersetPairsToSession } from './bb-fatigue.engine';
import type { BBPlan, BBSession } from './bb-builder.engine';

/**
 * Позднее закрепление специфических методологий (HIT Heavy Duty / SMH / Myo-rep match)
 * ПОСЛЕ всех гарантирующих/добавляющих проходов (`arm-guarantee`, `auto-MEV-feeder`, `finalizeBBPlan`).
 * Единый источник для `buildBBPlan`, `programToBBPlan` и `convertCycleToBBPlan`.
 */
export function applyLateMethodologyEnforcement(
  plan: BBPlan,
  effMethodology?: SessionMethodology | string,
  tempoProfile?: string,
  opts?: { preserveHigherRir?: boolean },
): boolean {
  if (
    effMethodology !== 'hit_heavy_duty' &&
    effMethodology !== 'smh_lengthened' &&
    effMethodology !== 'myo_rep_match'
  ) {
    return false;
  }
  let methAdjusted = false;
  for (const w of plan.weeks || []) {
    const wAny: any = w;
    if (wAny.deload || wAny.phase === 'deload') continue;
    const isHitProtectedWeek =
      wAny.isDeloadLike ||
      wAny.taper ||
      wAny.taperApplied ||
      wAny.cruiseWeek ||
      wAny.peakWeek ||
      wAny.contestPhase;
    if (effMethodology === 'hit_heavy_duty' && isHitProtectedWeek) continue;
    for (const s of w.sessions || []) {
      for (const ex of s.exercises || []) {
        if ((ex as any).warmupActivator) continue;
        const cmt = String(ex.comment || '');
        const safetyProtected =
          (ex as any).rehabProtected === true ||
          (ex as any).painRelief === true ||
          /(?:^|[^а-яё])(?:реабилитац|рехаб|болевой|болезненн|боль(?![шн])|пкт|круиз|dup.*лёгк|щадящ)/i.test(cmt);
        if (effMethodology === 'hit_heavy_duty') {
          if (safetyProtected) continue;
          const targetSets = Math.min(2, Math.max(1, ex.sets || 2));
          if (ex.sets !== targetSets) {
            ex.sets = targetSets;
            methAdjusted = true;
          }
          if (Array.isArray(ex.workSets) && ex.workSets.length > ex.sets) {
            ex.workSets = ex.workSets.slice(0, ex.sets);
          }
          if (!opts?.preserveHigherRir) {
            if (typeof ex.rir !== 'number' || ex.rir > 1) {
              ex.rir = 1;
              methAdjusted = true;
            }
            for (const ws of ex.workSets || []) {
              if (typeof ws.rir !== 'number' || ws.rir > 1) ws.rir = 1;
            }
          }
          if (ex.role === 'primary') {
            ex.restSeconds = Math.max(180, ex.restSeconds || 0);
            for (const ws of ex.workSets || []) {
              ws.restSeconds = Math.max(180, ws.restSeconds || 0);
            }
          }
          if (!(ex.comment || '').includes('HIT Heavy Duty')) {
            ex.comment = ex.comment
              ? `${ex.comment} · HIT Heavy Duty (1–2 отказных подхода)`
              : 'HIT Heavy Duty (1–2 отказных подхода)';
          }
        } else if (effMethodology === 'smh_lengthened') {
          const hasExplicitTempoProfile = !!tempoProfile && tempoProfile !== 'auto';
          const isNegativeTempo = ex.tempoSpec === '4-2-1-0' || (ex as any).negativeTempo === true;
          if (!hasExplicitTempoProfile && !isNegativeTempo && !safetyProtected && !wAny.isDeloadLike) {
            if (ex.tempoSpec !== '3-1-1-0') {
              ex.tempoSpec = '3-1-1-0';
              methAdjusted = true;
            }
            for (const ws of ex.workSets || []) {
              if ((ws as any).tempo !== '3-1-1-0') {
                (ws as any).tempo = '3-1-1-0';
                methAdjusted = true;
              }
            }
          }
          if (!(ex.comment || '').includes('SMH')) {
            ex.comment = ex.comment
              ? `${ex.comment} · SMH: акцент на растянутую фазу (пауза 1 с внизу)`
              : 'SMH: акцент на растянутую фазу (пауза 1 с внизу)';
          }
        } else if (effMethodology === 'myo_rep_match') {
          const nm = String(ex.exerciseName || ex.name || '');
          const isIso =
            String((ex as any).exerciseType || '').toLowerCase() === 'isolation' ||
            (ex.role === 'accessory' &&
              /разгиб|сгиб|развод|сведен|мах|отвед|тяга к лицу|кроссовер|подъём на носки|пуловер|шраг|fly|curl|raise|extension|pushdown/i.test(
                nm,
              ));
          if (isIso) {
            const lo = Math.max(12, ex.repsRange?.[0] || 12);
            const hi = Math.max(15, lo + 3, ex.repsRange?.[1] || 15);
            ex.repsRange = [lo, hi];
            if ((ex.sets || 0) > 3) {
              ex.sets = 3;
              if (Array.isArray(ex.workSets)) ex.workSets = ex.workSets.slice(0, 3);
            }
            for (const ws of ex.workSets || []) {
              if ((Number(ws.reps) || 0) < lo) ws.reps = lo;
            }
            if (!(ex.comment || '').includes('Myo-rep match')) {
              ex.comment = ex.comment
                ? `${ex.comment} · Myo-rep match: 1 активационный + мини-сеты по 3–5 повт.`
                : 'Myo-rep match: 1 активационный + мини-сеты по 3–5 повт.';
            }
            methAdjusted = true;
          }
        }
      }
    }
  }
  if (methAdjusted) syncBBPlanSetShape(plan);
  return methAdjusted;
}

/**
 * Жёсткий бюджет времени сессии (`maxSessionMinutes`): суперсеты-антагонисты +
 * поэтапное бережное сжатие подсобки и запасного отдыха без осиротевших пар.
 */
export function enforceMaxSessionMinutes(
  plan: BBPlan,
  maxSessionMinutes?: number,
  methodology?: SessionMethodology | string,
): boolean {
  if (!maxSessionMinutes || maxSessionMinutes < 20) return false;
  const budgetSec = maxSessionMinutes * 60;
  let timeTrimApplied = false;

  const cleanupOrphanSupersets = (session: BBSession) => {
    const counts = new Map<number, number>();
    for (const e of session.exercises) {
      const g = Number((e as any).supersetGroup || 0);
      if (g > 0) counts.set(g, (counts.get(g) || 0) + 1);
    }
    for (const e of session.exercises) {
      const g = Number((e as any).supersetGroup || 0);
      if (g > 0 && (counts.get(g) || 0) < 2) {
        delete (e as any).supersetGroup;
        delete (e as any).supersetSlot;
        delete (e as any).supersetWith;
        if ((Number(e.restSeconds) || 0) < 60) {
          e.restSeconds = 60;
          for (const ws of e.workSets || []) ws.restSeconds = 60;
        }
      }
    }
  };

  for (const w of plan.weeks || []) {
    for (const s of w.sessions || []) {
      if (estimateSessionTimeWithSupersets(s).supersetSeconds <= budgetSec) continue;
      const paired = applySupersetPairsToSession(s, maxSessionMinutes, { methodology });
      if (paired.pairsApplied > 0) timeTrimApplied = true;
      while (estimateSessionTimeWithSupersets(s).supersetSeconds > budgetSec) {
        const victim =
          [...s.exercises]
            .reverse()
            .find((e) => !(e as any).warmupActivator && e.role === 'accessory' && (e.sets || 0) > 2) ||
          [...s.exercises].reverse().find((e) => !(e as any).warmupActivator && (e.sets || 0) > 2);
        if (!victim) break;
        victim.sets -= 1;
        if (Array.isArray(victim.workSets) && victim.workSets.length > victim.sets) {
          victim.workSets = victim.workSets.slice(0, victim.sets);
        }
        timeTrimApplied = true;
      }
      let guard = 60;
      while (estimateSessionTimeWithSupersets(s).supersetSeconds > budgetSec && guard-- > 0) {
        const accDown = [...s.exercises]
          .reverse()
          .find((e) => !(e as any).warmupActivator && e.role === 'accessory' && (e.sets || 0) > 1);
        if (accDown) {
          accDown.sets -= 1;
          if (Array.isArray(accDown.workSets) && accDown.workSets.length > accDown.sets) {
            accDown.workSets = accDown.workSets.slice(0, accDown.sets);
          }
          timeTrimApplied = true;
          continue;
        }
        const workingExs = s.exercises.filter((e) => !(e as any).warmupActivator);
        if (workingExs.length > 3) {
          const muscleCounts = new Map<string, number>();
          for (const e of workingExs) {
            const m = String(e.muscle || '');
            muscleCounts.set(m, (muscleCounts.get(m) || 0) + 1);
          }
          const dropVictim =
            [...s.exercises]
              .reverse()
              .find(
                (e) =>
                  !(e as any).warmupActivator &&
                  e.role === 'accessory' &&
                  (muscleCounts.get(String(e.muscle || '')) || 0) > 1,
              ) || [...s.exercises].reverse().find((e) => !(e as any).warmupActivator && e.role === 'accessory');
          if (dropVictim) {
            const idx = s.exercises.indexOf(dropVictim);
            if (idx >= 0) {
              s.exercises.splice(idx, 1);
              cleanupOrphanSupersets(s);
              applySupersetPairsToSession(s, maxSessionMinutes, { methodology });
              timeTrimApplied = true;
              continue;
            }
          }
        }
        let bestRestEx: (typeof s.exercises)[number] | null = null;
        let bestSlack = 0;
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          const restFloor =
            e.role === 'primary' && methodology === 'hit_heavy_duty' ? 180 : e.role === 'accessory' ? 60 : 90;
          const cur = e.restSeconds || 0;
          const slack = cur - restFloor;
          if (slack > 0 && cur > (bestRestEx?.restSeconds || 0)) {
            bestRestEx = e;
            bestSlack = slack;
          }
        }
        if (bestRestEx && bestSlack > 0) {
          const restFloor =
            bestRestEx.role === 'primary' && methodology === 'hit_heavy_duty'
              ? 180
              : bestRestEx.role === 'accessory'
                ? 60
                : 90;
          const nextRest = Math.max(restFloor, (bestRestEx.restSeconds || restFloor) - 15);
          bestRestEx.restSeconds = nextRest;
          for (const ws of bestRestEx.workSets || []) {
            ws.restSeconds = nextRest;
          }
          timeTrimApplied = true;
          continue;
        }
        break;
      }
      cleanupOrphanSupersets(s);
    }
  }
  if (timeTrimApplied) {
    syncBBPlanSetShape(plan);
    if (!Array.isArray(plan.rationale)) plan.rationale = [];
    const msg = `⏱ Бюджет ${maxSessionMinutes} мин: применены суперсеты/сжатие подсобки для соблюдения лимита времени.`;
    if (!plan.rationale.includes(msg)) plan.rationale.push(msg);
  }
  return timeTrimApplied;
}
