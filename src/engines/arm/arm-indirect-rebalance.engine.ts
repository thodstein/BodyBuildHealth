/**
 * arm-indirect-rebalance.engine.ts — indirect-aware баланс эффективного объёма.
 *
 * Вынесено из arm-finalize без смены поведения (roadmap P1-5): финализатор чистит
 * неделю после сборки, а хаб-инъекция добавляет коррекции ПОСЛЕ него — поэтому
 * тот же расчёт нужен и в arm-diagnostics-injection.
 *
 * Проблема: target задавался по MRV мышцы, а косвенная нагрузка (pinch→thumb,
 * hammer→wrist, cupping→risers) добавлялась СВЕРХУ — thumb 13.8 при MRV 9 на
 * каждом плане. Теперь эффективный объём (direct+indirect) сверяется с MRV,
 * и лишние ПРЯМЫЕ сеты срезаются (accessory первыми, не ниже 1).
 */
import type { ArmPlan } from './arm-types';
import { canonicalizeArmMuscle } from './arm-tendon-sets.engine';
import { aggregateArmVolume } from './arm-volume.engine';
import { getArmLandmarks } from './arm-volume-landmarks.engine';

export interface ArmIndirectRebalanceOpts {
  /** Не резать сеты диагностических коррекций: инъекция — осознанная доза,
   *  поэтому балансировщик снимает объём с остальных прямых сетов, а если
   *  резать нечего — оставляет честную строку о перегрузе. */
  protectDiagnostic?: boolean;
}

export function rebalanceArmIndirectOverflow(plan: ArmPlan, level: string, opts: ArmIndirectRebalanceOpts = {}): void {
  for (const wk of plan.weeks) {
    if (wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking') continue;
    const noted = new Set<string>();
    const stuck = new Set<string>();
    for (let guard = 0; guard < 40; guard++) {
      const agg = aggregateArmVolume([wk as any]);
      let target: { muscle: string; excess: number } | null = null;
      for (const [m, v] of Object.entries(agg)) {
        if (stuck.has(m)) continue;
        const mrv = Number(plan.mrvByMuscle?.[m] ?? getArmLandmarks(level, m).mrv);
        if (!Number.isFinite(mrv) || mrv <= 0) continue;
        const excess = v.effectiveSets - mrv;
        if (excess > 0.001 && v.directSets > 1 && (!target || excess > target.excess)) {
          target = { muscle: m, excess };
        }
      }
      if (!target) break;
      const exs = wk.sessions
        // LegsCore/Test — не арм-сессии: их объём не трогаем (review 2026-11).
        .filter((s) => s.sessionTag !== 'LegsCore' && s.sessionTag !== 'Test')
        .flatMap((s) => s.exercises)
        .filter(
          (e) =>
            (canonicalizeArmMuscle(e.muscle) || e.muscle) === target!.muscle &&
            e.sets > 1 &&
            e.provenanceSource !== 'arm-test-week' &&
            e.provenanceSource !== 'arm-technique' &&
            !(opts.protectDiagnostic && e.provenance === 'diagnostic'),
        );
      if (!exs.length) {
        // Нечего резать — фиксируем и идём к следующей мышце, а не обрываем неделю.
        stuck.add(target.muscle);
        if (!noted.has(target.muscle)) {
          noted.add(target.muscle);
          plan.rationale.push(
            `Н${wk.week}: ${target.muscle} — косвенная нагрузка выше MRV, ${
              opts.protectDiagnostic
                ? 'резать нечего кроме дозы коррекции (она сохранена)'
                : 'прямые сеты уже минимальны (перебор модели, не плана)'
            }.`,
          );
        }
        continue;
      }
      exs.sort((a, b) => (a.role === 'accessory' ? 0 : 1) - (b.role === 'accessory' ? 0 : 1) || b.sets - a.sets);
      const ex = exs[0];
      ex.sets -= 1;
      ex.workSets = ex.workSets.slice(0, ex.sets);
      if (!noted.has(target.muscle)) {
        noted.add(target.muscle);
        plan.rationale.push(
          `Н${wk.week}: ${target.muscle} — эффективный объём (прямой + косвенный) > MRV, срезан прямой сет (indirect-aware).`,
        );
      }
    }
  }
}
