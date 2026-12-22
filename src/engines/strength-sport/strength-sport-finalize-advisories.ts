/**
 * strength-sport-finalize-advisories.ts — чистые построители предупреждений финализатора
 * (без мутаций плана и без замыканий; тексты, порядок и пороги — как в finalize).
 */

import type { StrengthSportPlan } from './strength-sport.types';

export function contestPointsPreviewWarning(plan: StrengthSportPlan, week: number): string | null {
  const contestAny = (plan.inputSnapshot as any)?.contest as
    { events: { id: string; weight?: number; distanceM?: number }[] } | undefined;
  const isLastRelevant =
    week === plan.weeksData.length ||
    week === Math.max(...plan.weeksData.filter((w) => !w.deload).map((w) => w.week), 0);
  if (!contestAny?.events?.length || !isLastRelevant) return null;
  const wm: any = plan.workMax || {};
  const getPm = (id: string) => {
    if (id === 'yoke_walk') return wm.yokeWalk || wm.deadlift || 180;
    if (['farmers_walk_heavy', 'frame_carry', 'husafell_carry', 'conan_wheel', 'shield_carry'].includes(id))
      return wm.farmersWalk || wm.deadlift || 140;
    if (
      [
        'atlas_stone_load',
        'atlas_stone_over_bar',
        'natural_stone_shoulder',
        'sandbag_load',
        'sandbag_over_bar',
      ].includes(id)
    )
      return wm.atlasStone || 100;
    if (['log_press', 'axle_press', 'viking_press', 'circus_db_press'].includes(id))
      return wm.logPress || wm.overheadPress || 60;
    if (['car_deadlift_18', 'car_deadlift_side', 'deadlift_max', 'axle_deadlift'].includes(id))
      return wm.deadlift || 140;
    // Покрышка/сани — свой снаряд, а не generic 100 кг: прогноз очков
    // иначе считался от выдуманной базы. Фолбэки — как в basePmFor:
    // покрышка 100 (присед), сани 120 (становая).
    if (id === 'tire_flip') return wm.tire || wm.backSquat || 100;
    if (id.startsWith('sled')) return wm.sled || wm.deadlift || 120;
    return 100;
  };
  const rows = contestAny.events.map((e: any) => {
    const pm = getPm(e.id);
    const target = e.weight || pm;
    const ratio = target ? pm / target : 1;
    let place = 5;
    if (ratio >= 1.0) place = 1;
    else if (ratio >= 0.95) place = 2;
    else if (ratio >= 0.9) place = 3;
    else if (ratio >= 0.85) place = 4;
    const pts = Math.max(1, 10 - place + 1);
    return { id: e.id, target, pm, ratio: Math.round(ratio * 100), place, pts };
  });
  const totalPts = rows.reduce((a: any, r: any) => a + r.pts, 0);
  return `Прогноз очков контеста (10 атлетов): ${rows.map((r: any) => `${r.id} ${r.pts}pts place${r.place} ${r.ratio}%`).join(' · ')} → total ${totalPts}pts`;
}

export function vbtLossWarning(params: { week: number; velocityLossPct?: number }): string | null {
  const { week, velocityLossPct } = params;
  if (typeof velocityLossPct === 'number' && velocityLossPct > 20) {
    return `Нед ${week}: VBT потеря ${velocityLossPct}% >20% — снизьте объём 10%, +1 RIR (усталость ЦНС).`;
  }
  return null;
}

export function volumeComboWarning(params: {
  week: number;
  outsideMultiplier: number;
  acwrZone?: string;
  velocityLossPct?: number;
}): string | null {
  const { week, outsideMultiplier, acwrZone, velocityLossPct } = params;
  if (
    outsideMultiplier < 0.75 &&
    acwrZone === 'dangerous' &&
    typeof velocityLossPct === 'number' &&
    velocityLossPct >= 30
  ) {
    return `Нед ${week}: комбо outside×${outsideMultiplier.toFixed(2)} + ACWR dangerous + VBT ${velocityLossPct}% — полный объём ×${(outsideMultiplier * 0.6 * 0.9).toFixed(2)}, RIR+3.`;
  }
  return null;
}

export function cardioRecommendationWarning(params: {
  mode?: string;
  week: number;
  hasOutsideMetrics: boolean;
  cardioSuggested?: unknown;
  liftsSnatch: number;
  liftsClean: number;
}): string | null {
  const { mode, week, hasOutsideMetrics, cardioSuggested, liftsSnatch, liftsClean } = params;
  if (mode === 'weightlifting' && !hasOutsideMetrics && week === 1 && !cardioSuggested) {
    if (liftsSnatch + liftsClean > 60)
      return `Рекомендация: 1×/нед zone2 25-30 мин для активного восстановления (не мешает ТА, улучшает лактат).`;
  }
  return null;
}

export function jointJsiWarnings(params: { wk: any; bodyweight?: number }): string[] {
  const { wk, bodyweight } = params;
  const out: string[] = [];
  if (typeof bodyweight === 'number' && bodyweight > 0) {
    const maxYoke = Math.max(
      0,
      ...wk.sessions.flatMap((s: any) =>
        s.exercises
          .filter((e: any) => ['yoke_walk', 'frame_carry', 'conan_wheel'].includes(e.id))
          .flatMap((e: any) => e.workSets.map((ws: any) => ws.weight)),
      ),
    );
    const maxLog = Math.max(
      0,
      ...wk.sessions.flatMap((s: any) =>
        s.exercises
          .filter((e: any) => ['log_press', 'viking_press', 'circus_db_press', 'circus_db_medley'].includes(e.id))
          .flatMap((e: any) => e.workSets.map((ws: any) => ws.weight)),
      ),
    );
    const maxStone = Math.max(
      0,
      ...wk.sessions.flatMap((s: any) =>
        s.exercises
          .filter((e: any) =>
            ['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'stone_lift'].includes(e.id),
          )
          .flatMap((e: any) => e.workSets.map((ws: any) => ws.weight)),
      ),
    );
    if (maxYoke > bodyweight * 2.5)
      out.push(`Нед ${wk.week}: йок ${maxYoke}кг >2.5×BW — высокий стресс поясницы/колен, добавьте кор и +отдых.`);
    if (maxLog > bodyweight * 0.9)
      out.push(
        `Нед ${wk.week}: лог ${maxLog}кг ~${Math.round((maxLog / bodyweight) * 100)}% BW — контроль плеча, добавьте стабилизацию.`,
      );
    if (maxStone > bodyweight * 1.2)
      out.push(`Нед ${wk.week}: камень ${maxStone}кг >1.2×BW — поясница, используйте пояс и технику.`);
  }
  return out;
}

// Biceps distal tear risk: mixed grip deadlift, stone lap, tire flip (Winwood 11% biceps) auto-inject hammer
export function mixedGripWarnings(params: { wk: any; bodyweight?: number; deadliftGrip?: string }): string[] {
  const { wk, bodyweight, deadliftGrip } = params;
  const out: string[] = [];
  if (!(typeof bodyweight === 'number' && bodyweight > 0)) return out;
  const hasBicepsRisk = wk.sessions.some((s: any) =>
    s.exercises.some((e: any) =>
      ['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'tire_flip'].includes(e.id),
    ),
  );
  // P2: mixed grip deadlift → hook/straps (Heazlewood 2025) — если есть тяга + камень/покрышка
  const hasDeadlift = wk.sessions.some((s: any) =>
    s.exercises.some((e: any) =>
      ['deadlift', 'sumo_dl', 'axle_deadlift', 'car_deadlift_18', 'car_deadlift_side', 'deadlift_max'].includes(e.id),
    ),
  );
  if (hasDeadlift && hasBicepsRisk) {
    // Честность: раньше строка «mixed grip тяга» печаталась всем, включая
    // тех, кто выбрал overhand/лямки или не выбирал хват вообще.
    if (deadliftGrip === 'mixed') {
      out.push(
        `Нед ${wk.week}: mixed grip тяга — используйте hook grip / лямки (Heazlewood 2025 distal biceps, supination → разрыв).`,
      );
    } else if (!deadliftGrip) {
      out.push(
        `Нед ${wk.week}: если тянете разнохватом — hook grip / лямки (Heazlewood 2025: супинация + тяга → риск дистального бицепса).`,
      );
    }
  }
  return out;
}

export function balanceWarnings(params: {
  mode?: string;
  week: number;
  liftsOverhead: number;
  liftsPull: number;
  rowPullSets: number;
  carrySets: number;
  carryMeters: number;
  stoneLifts: number;
}): string[] {
  const { mode, week, liftsOverhead, liftsPull, rowPullSets, carrySets, carryMeters, stoneLifts } = params;
  const out: string[] = [];
  const push = liftsOverhead;
  const pull = liftsPull + rowPullSets;
  // Баланс push/pull — зальный ориентир гибрида (жимы vs тяги). В ТА/стронге
  // классика и ивенты не делятся на push/pull: предупреждение было шумом каждую неделю.
  if (push > 0 && pull > 0 && mode === 'hybrid') {
    const ratio = push / Math.max(1, pull);
    if (ratio > 1.8 || ratio < 0.55)
      out.push(`Нед ${week}: дисбаланс push ${push} / pull ${pull} = ${ratio.toFixed(2)} — выровняйте тяги/жимы.`);
  }
  if (mode === 'strongman' && carryMeters > 0 && stoneLifts > 0) {
    // стронг: carry vs stone баланс soft check
    if (carrySets > stoneLifts * 2)
      out.push(`Нед ${week}: перекос в переноски ${carrySets} сетов vs камни ${stoneLifts} — добавьте камни.`);
  }
  return out;
}
