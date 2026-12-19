/**
 * arm-report.engine.ts — отчёт по арм-плану (как bb-report).
 */
import {
  ARM_DISCIPLINE_LABEL,
  ARM_GOAL_LABEL,
  ARM_IMPLEMENT_LABEL,
  ARM_MUSCLE_RU,
  ARM_TECHNIQUE_LABEL,
  type ArmPlan,
  type ArmReport,
} from './arm-types';
import { calcArmMetrics, armMetricsSummary } from './arm-metrics.engine';
import { armTendonBudgetFor } from './arm-tendon-budget.engine';
import { aggregateArmVolume } from './arm-volume.engine';
import { getArmLandmarks, tendonWeeklyLimit } from './arm-volume-landmarks.engine';

/** Русские подписи фаз недели для отчёта качества (в UI не должно быть
 *  сырых токенов accumulation/deload/intensification/peaking). */
const REPORT_PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  deload: 'делод',
  peaking: 'пик',
};

export function buildArmReport(plan: ArmPlan): ArmReport {
  const metrics = calcArmMetrics(plan);
  const disciplineRu =
    (plan.discipline ? ARM_DISCIPLINE_LABEL[plan.discipline] : '') || plan.discipline || 'Армрестлинг';
  const techniqueRu = (plan.technique ? ARM_TECHNIQUE_LABEL[plan.technique] : '') || plan.technique || 'Сбалансировано';
  const goalRu = (plan.goal ? ARM_GOAL_LABEL[plan.goal] : '') || plan.goal || 'Сила';
  const summary = `Арм-план: ${disciplineRu} · ${techniqueRu} · ${goalRu} — ${plan.weeks.length} нед, сплит ${plan.pattern.name}`;
  const phaseRationale: string[] = [];
  const byPhase: Record<string, number> = {};
  for (const wk of plan.weeks) byPhase[wk.phase] = (byPhase[wk.phase] || 0) + 1;
  for (const [ph, cnt] of Object.entries(byPhase)) phaseRationale.push(`${REPORT_PHASE_RU[ph] || ph}: ${cnt} нед`);

  const volumeSummary = armMetricsSummary(metrics);

  const techniqueRationale: string[] = [];
  if (plan.technique === 'hook')
    techniqueRationale.push('Хук: акцент супинация + брахиалис + cup + back pressure. Супинация ставьте первой.');
  else if (plan.technique === 'toproll')
    techniqueRationale.push('Топролл: пронация + rising + brachioradialis + back pressure. Rising — каждый стол-день.');
  else if (plan.technique === 'press')
    techniqueRationale.push('Пресс: боковое + грудь/трицепс + плечо. Контроль кисти обязателен, не на блоке.');
  else techniqueRationale.push('Сбалансировано: пронация/супинация, cup/rising, side/back — равномерно.');

  const gripRationale: string[] = [];
  if (plan.discipline === 'armlifting' || plan.discipline === 'hybrid') {
    gripRationale.push(
      'Армлифтинг: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + дробление (CoC) — не смешивать.',
    );
    if (plan.inputSnapshot?.gripImplement) {
      const gi = String(plan.inputSnapshot.gripImplement);
      gripRationale.push(`Имплемент: ${ARM_IMPLEMENT_LABEL[gi] || gi}`);
    }
  }
  gripRationale.push(
    `Стол: сессии ${(metrics.tableSessionShare * 100).toFixed(0)}% · минуты: ${metrics.tableMinutesShare == null ? 'нет данных' : `${(metrics.tableMinutesShare * 100).toFixed(0)}%`} · объём: ${(metrics.tableVolumeShare * 100).toFixed(0)}%.`,
  );
  gripRationale.push(`Политика стола: цель задаёт долю сессий; минуты показываются только при наличии длительностей.`);

  const warnings: string[] = [];
  // 26.10.2026 было→стало: пороги сравнивали СУММУ всех недель плана с недельными
  // гардами (humerus 6/9, tendon 22/18/12). 8–12-недельный план с нормой 8 tendon-
  // сетов/нед получал «Tendon load 96 — много» — ложная тревога. Теперь считаем
  // МАКСИМУМ по неделям (как недельные гарды) и добавляем среднее как контекст.
  let maxCond = 0,
    maxSport = 0,
    maxSide = 0,
    condLimit = tendonWeeklyLimit(plan.level || 'intermediate');
  for (const wk of plan.weeks) {
    const perWeek: Record<string, number> = {};
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) perWeek[ex.muscle] = (perWeek[ex.muscle] || 0) + ex.sets;
    const budget = armTendonBudgetFor(wk.sessions.flatMap((s) => s.exercises) as any, plan.level || 'intermediate');
    const wkSide = perWeek['side_pressure'] || 0;
    // sport и conditioning пикуются независимо: иначе план с пиком conditioning
    // в одной неделе и пиком sport в другой показывал sport не той недели.
    if (budget.sportSets > maxSport) maxSport = budget.sportSets;
    if (budget.conditioningSets > maxCond) {
      maxCond = budget.conditioningSets;
      condLimit = budget.limit;
    }
    if (wkSide > maxSide) maxSide = wkSide;
  }
  if (maxCond > condLimit)
    warnings.push(
      `Кондиционирование сухожилий ${maxCond} > лимита ${condLimit} (внутренняя эвристика) — спортивная работа до ${maxSport}/нед без капа`,
    );
  if (maxSide > 9) warnings.push(`Боковое давление ${maxSide} сетов/нед (пиковая неделя) — проверить humerus guard`);
  // 28.11.2026: порог table-time выровнен с валидатором (ratio < 0.3, не < 0.4).
  if (metrics.tableSessionShare < 0.3 && plan.discipline === 'armwrestling')
    warnings.push('Сессии стола <30% — для армрестлинга мало стола');

  // 26.10.2026 (§7 плана): пиковый перебор MRV с РАЗБИВКОЙ прямой/косвенной.
  // Было: валидатор говорил только «N сетов > MRV» — непонятно, прямая работа или
  // косвенная (compound-нагрузка). Теперь в каждой строке — direct/effective.
  // 28.11.2026 было→стало: раньше `aggregateArmVolume(plan.weeks)` суммировал все
  // недели и делил на их число, хотя строка подписана «Пик». Среднее скрывало
  // перегруз одной рабочей недели. Теперь — реальная пиковая РАБОЧАЯ неделя
  // (без deload/taper/peaking), как в недельных гардах и финализаторе.
  const level = plan.level || 'intermediate';
  const workingWeeks = plan.weeks.filter(
    (wk: any) => !wk.deload && !wk.taper && wk.phase !== 'deload' && wk.phase !== 'peaking',
  );
  const weeksForMrv = workingWeeks.length ? workingWeeks : plan.weeks;
  const peakByMuscle: Record<string, { week: number; directSets: number; effectiveSets: number }> = {};
  for (const wk of weeksForMrv) {
    const agg = aggregateArmVolume([wk as any]);
    for (const [muscle, v] of Object.entries(agg)) {
      if (!(v.effectiveSets > 0)) continue;
      const cur = peakByMuscle[muscle];
      if (!cur || v.effectiveSets > cur.effectiveSets) {
        peakByMuscle[muscle] = {
          week: Number((wk as any).week) || 0,
          directSets: v.directSets,
          effectiveSets: v.effectiveSets,
        };
      }
    }
  }
  for (const [muscle, peak] of Object.entries(peakByMuscle)) {
    const directPerWeek = peak.directSets;
    const effectivePerWeek = peak.effectiveSets;
    const mrv = plan.mrvByMuscle?.[muscle] ?? getArmLandmarks(level, muscle).mrv;
    if (!Number.isFinite(mrv) || mrv <= 0 || effectivePerWeek <= mrv * 1.15 + 1e-9) continue;
    const r1 = (x: number) => Math.round(x * 10) / 10;
    const directShare = effectivePerWeek > 0 ? Math.round((directPerWeek / effectivePerWeek) * 100) : 0;
    warnings.push(
      `⚠ Пик «${ARM_MUSCLE_RU[muscle] || muscle}»${peak.week ? ` (Н${peak.week})` : ''}: эффективно ${r1(effectivePerWeek)}/нед (прямые ${r1(directPerWeek)} · косвенные ${r1(effectivePerWeek - directPerWeek)} = ${directShare}% прямых) > MRV ${mrv}×1.15 — перебор в основном ${directShare >= 70 ? 'прямой работой' : 'косвенной нагрузкой'}.`,
    );
  }

  return { summary, phaseRationale, volumeSummary, techniqueRationale, gripRationale, warnings };
}
