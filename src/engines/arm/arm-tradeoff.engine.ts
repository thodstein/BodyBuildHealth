/**
 * arm-tradeoff.engine.ts — донорское перераспределение для арм-планировщика.
 * Зеркало bb-tradeoff.engine.ts — per-week снятие прямых изоляций донора до MEV.
 */
import type { ArmExercise, ArmPlan, ArmSet, ArmWeek } from './arm-types';
import { getArmLandmarks } from './arm-volume-landmarks.engine';
import { aggregateArmVolume, perExerciseCap, sessionLimitsForArm } from './arm-volume.engine';

export interface ArmTradeoffPolicy {
  mode: 'none' | 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor';
  donorMuscles: string[];
  preserveIndirect?: boolean;
}

export function normalizeArmTradeoff(policy: any): ArmTradeoffPolicy {
  if (!policy || !policy.donorMuscles || policy.donorMuscles.length === 0) return { mode: 'none', donorMuscles: [] };
  const mode = policy.mode === 'remove_direct_when_indirect_covers_floor' ? 'remove_direct_when_indirect_covers_floor'
    : policy.mode === 'reduce_direct_to_floor' ? 'reduce_direct_to_floor' : 'none';
  return { mode, donorMuscles: policy.donorMuscles.map((s: string) => s.toLowerCase()), preserveIndirect: !!policy.preserveIndirect };
}

/** Синхронно меняет sets и workSets: добавленные сеты клонируют последний шаблон. */
function resizeArmExerciseSets(ex: ArmExercise, nextSets: number): void {
  const target = Math.max(0, Math.round(nextSets));
  const existing = Array.isArray(ex.workSets) ? ex.workSets : [];
  if (target <= existing.length) {
    ex.workSets = existing.slice(0, target);
  } else {
    const last = existing[existing.length - 1];
    const template: ArmSet = last
      ? { ...last }
      : {
          reps: Array.isArray(ex.repsRange) ? ex.repsRange[0] : 8,
          rir: Number.isFinite(Number(ex.rir)) ? Number(ex.rir) : 2,
          weight: 0,
        };
    const next = existing.slice();
    for (let i = existing.length; i < target; i++) next.push({ ...template });
    ex.workSets = next;
  }
  ex.sets = target;
}

/** Косвенная нагрузка на мышцу: свежий расчёт по упражнениям + fallback на weeklyVolume. */
function indirectVolumeFor(plan: ArmPlan, wk: ArmWeek, muscle: string): { indirect: number; known: boolean } {
  let indirect = 0;
  let known = false;
  try {
    const row = aggregateArmVolume([wk as any])[muscle];
    if (row) {
      indirect = Math.max(0, Number(row.effectiveSets || 0) - Number(row.directSets || 0));
      known = true;
    }
  } catch {
    /* ниже — fallback на снимок weeklyVolume */
  }
  if (indirect <= 0) {
    const snap = (plan as any).weeklyVolume?.[wk.week]?.[muscle];
    if (snap && Number.isFinite(Number(snap.effectiveSets)) && Number.isFinite(Number(snap.directSets))) {
      const snapIndirect = Math.max(0, Number(snap.effectiveSets) - Number(snap.directSets));
      if (snapIndirect > indirect) {
        indirect = snapIndirect;
        known = true;
      }
    }
  }
  return { indirect, known };
}

/**
 * Снимает донорские сеты за неделю и возвращает фактически снятое количество.
 * Пол упражнения — 1 сет; цель по неделе зависит от режима и косвенной нагрузки.
 */
function trimDonorWeek(plan: ArmPlan, wk: ArmWeek, policy: ArmTradeoffPolicy, level: string): number {
  let removed = 0;
  const donors = new Set(policy.donorMuscles.map((s) => String(s).toLowerCase()));
  for (const donor of donors) {
    const donorExercises: ArmExercise[] = [];
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        if (String(ex.muscle).toLowerCase() === donor) donorExercises.push(ex);
      }
    }
    if (donorExercises.length === 0) continue;
    const lm = getArmLandmarks(level, donor);
    const directNow = donorExercises.reduce((a, e) => a + Math.max(0, Number(e.sets) || 0), 0);
    let targetDirect: number;
    if (policy.mode === 'remove_direct_when_indirect_covers_floor') {
      const cov = indirectVolumeFor(plan, wk, donor);
      if (cov.known && cov.indirect + 1e-9 >= lm.mev) {
        // Косвенная нагрузка уже закрывает MEV — прямую можно снять до пола 1 сет/упр.
        targetDirect = donorExercises.length;
      } else if (cov.known) {
        // Частичная косвенная нагрузка: прямую снижаем только до остатка пола.
        targetDirect = Math.max(donorExercises.length, Math.ceil(lm.mev - cov.indirect));
      } else {
        // Нет данных о косвенной — безопасный фолбэк: прямую держим на MEV.
        targetDirect = lm.mev;
      }
      // Даже если снимать нечего (direct уже <= target), донор с косвенной
      // нагрузкой не должен добиваться MEV-floor'ом (иначе effective > MRV).
      if (cov.known && targetDirect < lm.mev) {
        const marked: string[] = Array.isArray((wk as any).__armTradeoffIndirectDonors)
          ? (wk as any).__armTradeoffIndirectDonors
          : [];
        if (!marked.includes(donor)) marked.push(donor);
        (wk as any).__armTradeoffIndirectDonors = marked;
      }
    } else {
      targetDirect = lm.mev;
    }
    let need = Math.max(0, directNow - targetDirect);
    for (const ex of donorExercises) {
      if (need <= 0) break;
      const cur = Math.max(0, Number(ex.sets) || 0);
      const canRemove = Math.max(0, cur - 1);
      const cut = Math.min(need, canRemove);
      if (cut <= 0) continue;
      resizeArmExerciseSets(ex, cur - cut);
      need -= cut;
      removed += cut;
    }
  }
  return removed;
}

/**
 * Переносит ровно `budget` снятых сетов в целевые мышцы в пределах MRV,
 * per-exercise cap и лимита сетов сессии; workSets синхронизируются.
 */
function transferRemovedSets(
  plan: ArmPlan,
  wk: ArmWeek,
  targets: string[],
  budget: number,
  level: string,
): number {
  let remaining = Math.max(0, Math.round(budget));
  if (remaining <= 0) return 0;
  const targetList = Array.from(new Set(targets.map((t) => String(t).toLowerCase()).filter(Boolean)));
  if (targetList.length === 0) return 0;
  const weeklyByMuscle: Record<string, number> = {};
  for (const sess of wk.sessions) {
    for (const ex of sess.exercises) {
      const m = String(ex.muscle).toLowerCase();
      weeklyByMuscle[m] = (weeklyByMuscle[m] || 0) + Math.max(0, Number(ex.sets) || 0);
    }
  }
  let transferred = 0;
  for (const sess of wk.sessions) {
    if (remaining <= 0) break;
    const limits = sessionLimitsForArm({
      level,
      discipline: plan.discipline,
      sessionTag: sess.sessionTag,
      recoveryMult: Number((plan as any).recoveryMult) || undefined,
      coveragePriority: !!(plan.inputSnapshot as any)?.coveragePriority,
    });
    let sessionSets = sess.exercises.reduce((a, e) => a + Math.max(0, Number(e.sets) || 0), 0);
    for (const t of targetList) {
      if (remaining <= 0) break;
      const lm = getArmLandmarks(level, t);
      const mrv = Number((plan as any).mrvByMuscle?.[t] ?? lm.mrv);
      if (!Number.isFinite(mrv) || mrv <= 0) continue;
      const cap = perExerciseCap(t, level);
      for (const ex of sess.exercises) {
        if (remaining <= 0) break;
        if (String(ex.muscle).toLowerCase() !== t) continue;
        const roomMrv = Math.max(0, mrv - (weeklyByMuscle[t] || 0));
        if (roomMrv <= 0) break;
        const cur = Math.max(0, Number(ex.sets) || 0);
        const roomEx = Math.max(0, cap - cur);
        if (roomEx <= 0) continue;
        const roomSess = Math.max(0, limits.maxSets - sessionSets);
        if (roomSess <= 0) break;
        const add = Math.min(remaining, roomMrv, roomEx, roomSess);
        if (add <= 0) continue;
        resizeArmExerciseSets(ex, cur + add);
        weeklyByMuscle[t] = (weeklyByMuscle[t] || 0) + add;
        sessionSets += add;
        remaining -= add;
        transferred += add;
      }
    }
  }
  return transferred;
}

export function applyArmTradeoffToPlan(
  plan: ArmPlan,
  schedule: { blocks: Array<{ weekStart: number; weekEnd: number; targets: string[]; tradeoff?: any }> },
  level: string,
): ArmPlan {
  if (!plan || !Array.isArray(plan.weeks)) return plan;
  if (!schedule || !Array.isArray(schedule.blocks) || schedule.blocks.length === 0) return plan;
  if ((plan as any)._tradeoffApplied) return plan;

  let applied = false;
  for (const block of schedule.blocks) {
    const policy = normalizeArmTradeoff(block.tradeoff);
    if (policy.mode === 'none' || policy.donorMuscles.length === 0) continue;
    const targets = Array.from(
      new Set((block.targets || []).map((s: string) => String(s).toLowerCase()).filter(Boolean)),
    );
    if (targets.length === 0) continue;

    for (let w = block.weekStart; w <= block.weekEnd; w++) {
      const week = plan.weeks.find((x) => x.week === w);
      if (!week) continue;
      const removed = trimDonorWeek(plan, week, policy, level);
      if (removed > 0) {
        applied = true;
        transferRemovedSets(plan, week, targets, removed, level);
      }
    }
  }
  if (applied) (plan as any)._tradeoffApplied = true;
  return plan;
}
