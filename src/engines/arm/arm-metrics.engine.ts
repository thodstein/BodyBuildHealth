/**
 * arm-metrics.engine.ts — метрики арм-плана (как bb-metrics).
 */
import type { ArmPlan, ArmMetrics } from './arm-types';
import { ruCount, RU_SETS } from '../ru-plural';
import { tableTimeSummary } from './arm-table.engine';
import { isArmTendonMuscle } from './arm-tendon-sets.engine';

export function calcArmMetrics(plan: ArmPlan): ArmMetrics {
  const totalSetsPerWeek: Record<number, number> = {};
  let totalSets = 0,
    totalRir = 0,
    cnt = 0,
    tableSets = 0;
  // 26.10.2026 было→стало: tendonLoad/sidePressureLoad суммировали ВЕСЬ план, хотя
  // это НЕДЕЛЬНЫЕ гарды (22/9) — 8-недельный план давал 64 вместо 8. Теперь пик по неделям.
  let maxTendonSets = 0,
    maxSideSets = 0;
  for (const wk of plan.weeks) {
    let wkSets = 0,
      wkTendon = 0,
      wkSide = 0;
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        wkSets += ex.sets;
        totalSets += ex.sets;
        totalRir += ex.rir * ex.sets;
        cnt += ex.sets;
        if (ex.isTable) tableSets += ex.sets;
        if (isArmTendonMuscle(ex.muscle)) wkTendon += ex.sets;
        if (ex.muscle === 'side_pressure') wkSide += ex.sets;
      }
    }
    totalSetsPerWeek[wk.week] = wkSets;
    if (wkTendon > maxTendonSets) maxTendonSets = wkTendon;
    if (wkSide > maxSideSets) maxSideSets = wkSide;
  }
  const avgIntensity = cnt > 0 ? 10 - totalRir / cnt : 7;
  const tableTimePct = totalSets > 0 ? tableSets / totalSets : 0;
  const tableSummary = tableTimeSummary(plan.weeks);
  return {
    totalSetsPerWeek,
    avgIntensity,
    tableTimePct,
    tableSessionShare: tableSummary.tableSessionShare,
    tableMinutesShare: tableSummary.tableMinutesShare,
    tableVolumeShare: tableTimePct,
    tendonLoad: maxTendonSets,
    sidePressureLoad: maxSideSets,
  };
}

export function armMetricsSummary(m: ArmMetrics): string[] {
  return [
    `Всего сетов/нед: ${Object.entries(m.totalSetsPerWeek)
      .map(([w, s]) => `Н${w}:${s}`)
      .join(' ')}`,
    `Ср. интенсивность: RPE ${m.avgIntensity.toFixed(1)}`,
    `Table sessions: ${(m.tableSessionShare * 100).toFixed(0)}%`,
    `Table minutes: ${m.tableMinutesShare == null ? 'нет данных' : `${(m.tableMinutesShare * 100).toFixed(0)}%`}`,
    `Table volume: ${(m.tableVolumeShare * 100).toFixed(0)}%`,
    `Tendon (всего, sport+кондиц.): ${ruCount(m.tendonLoad, RU_SETS)} (пиковая неделя)`,
    `Side pressure: ${ruCount(m.sidePressureLoad, RU_SETS)} (пиковая неделя)`,
  ];
}
