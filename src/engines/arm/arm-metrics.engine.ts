/**
 * arm-metrics.engine.ts — метрики арм-плана (как bb-metrics).
 */
import type { ArmPlan, ArmMetrics } from './arm-types';
import { ruCount, RU_SETS } from '../ru-plural';
import { tableTimeSummary } from './arm-table.engine';
import { armTendonBudgetFor } from './arm-tendon-budget.engine';

/**
 * 28.11.2026: tendonLoad — пиковая недельная СУММА спортивной и кондиционной
 * работы (исторический контракт метрик), а гарды/хаб сравнивают только
 * кондиционирование (`armTendonBudgetFor`). Чтобы отчёт не смешивал модели,
 * отдаём разбивку явно: conditioning-сеты под лимит уровня и sport-сеты без капа.
 */
export interface ArmMetricsWithTendonBreakdown extends ArmMetrics {
  /** Пиковая недельная кондиционная работа сухожилий (изометрия/холды) — то, что капает гард. */
  tendonConditioningLoad: number;
  /** Пиковая недельная спортивная работа сухожильных групп (без валидированного капа). */
  tendonSportLoad: number;
}

export function calcArmMetrics(plan: ArmPlan): ArmMetricsWithTendonBreakdown {
  const totalSetsPerWeek: Record<number, number> = {};
  let totalSets = 0,
    totalRir = 0,
    cnt = 0,
    tableSets = 0;
  // 26.10.2026 было→стало: tendonLoad/sidePressureLoad суммировали ВЕСЬ план, хотя
  // это НЕДЕЛЬНЫЕ гарды (22/9) — 8-недельный план давал 64 вместо 8. Теперь пик по неделям.
  let maxTendonSets = 0,
    maxConditioningSets = 0,
    maxSportSets = 0,
    maxSideSets = 0;
  const level = plan.level || 'intermediate';
  for (const wk of plan.weeks) {
    let wkSets = 0,
      wkSide = 0;
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        wkSets += ex.sets;
        totalSets += ex.sets;
        totalRir += ex.rir * ex.sets;
        cnt += ex.sets;
        if (ex.isTable) tableSets += ex.sets;
        if (ex.muscle === 'side_pressure') wkSide += ex.sets;
      }
    }
    // Единая классификация сухожилий с гардами/хабом (arm-tendon-budget):
    // conditioning (изометрия/холды) отдельно от спортивных рабочих сетов.
    const tendonBudget = armTendonBudgetFor(wk.sessions.flatMap((s) => s.exercises) as any, level);
    totalSetsPerWeek[wk.week] = wkSets;
    if (tendonBudget.totalSets > maxTendonSets) maxTendonSets = tendonBudget.totalSets;
    if (tendonBudget.conditioningSets > maxConditioningSets) maxConditioningSets = tendonBudget.conditioningSets;
    if (tendonBudget.sportSets > maxSportSets) maxSportSets = tendonBudget.sportSets;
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
    tendonConditioningLoad: maxConditioningSets,
    tendonSportLoad: maxSportSets,
    sidePressureLoad: maxSideSets,
  };
}

export function armMetricsSummary(
  m: ArmMetrics & Partial<Pick<ArmMetricsWithTendonBreakdown, 'tendonConditioningLoad' | 'tendonSportLoad'>>,
): string[] {
  return [
    `Всего сетов/нед: ${Object.entries(m.totalSetsPerWeek)
      .map(([w, s]) => `Н${w}:${s}`)
      .join(' ')}`,
    `Ср. интенсивность: RPE ${m.avgIntensity.toFixed(1)}`,
    `Стол — сессии: ${(m.tableSessionShare * 100).toFixed(0)}%`,
    `Стол — минуты: ${m.tableMinutesShare == null ? 'нет данных' : `${(m.tableMinutesShare * 100).toFixed(0)}%`}`,
    `Стол — объём: ${(m.tableVolumeShare * 100).toFixed(0)}%`,
    `Сухожилия (всего, спорт+кондиц.): ${ruCount(m.tendonLoad, RU_SETS)} (пиковая неделя)`,
    `Сухожилия — кондиционирование (гард): ${ruCount(m.tendonConditioningLoad ?? 0, RU_SETS)} (пиковая неделя)`,
    `Сухожилия — спорт (без капа): ${ruCount(m.tendonSportLoad ?? 0, RU_SETS)} (пиковая неделя)`,
    `Боковое давление: ${ruCount(m.sidePressureLoad, RU_SETS)} (пиковая неделя)`,
  ];
}
