/**
 * trainer-report.ts — «Отчёт для тренера» (Markdown) и AI-ready JSON-сводка (S4).
 * Считает те же цифры, что «Итоги» (workout-summary.engine), офлайн; честно
 * перечисляет пробелы данных (нет длительности/ RIR и т.п.), без диагнозов.
 * Показ весов/тоннажа/e1RM — в единицах профиля (metric/imperial); канон
 * числовых *Kg-полей остаётся килограммовым.
 */
import type { WorkoutLog } from '../../../core/types';
import { buildWorkoutSummary } from '../../../engines/workout-summary.engine';
import {
  formatSetReps,
  formatTonnage,
  formatWeight,
  getProfileUnits,
  weightNumber,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../core/profile-units';

export interface TrainerReportOptions {
  periodLabel?: string;
  athleteLevel?: string;
  goal?: string;
  exportedAt?: string;
}

function fmt(n: number, digits = 0): string {
  return (Number(n) || 0).toLocaleString('ru-RU', { maximumFractionDigits: digits });
}

function unitCode(units: ProfileUnits): 'kg' | 'lb' {
  return units === 'imperial' ? 'lb' : 'kg';
}

function dataGaps(workouts: WorkoutLog[]): string[] {
  const gaps: string[] = [];
  if (!Array.isArray(workouts) || workouts.length === 0) return ['нет тренировок за период'];
  const noDuration = workouts.filter((w) => !(Number(w?.duration) > 0)).length;
  if (noDuration > 0) gaps.push(`длительность не записана у ${noDuration} из ${workouts.length} тренировок`);
  let totalSets = 0;
  let rirSets = 0;
  for (const w of workouts) {
    for (const ex of Array.isArray(w?.exercises) ? w.exercises : []) {
      for (const s of Array.isArray((ex as any)?.sets) ? (ex as any).sets : []) {
        totalSets += 1;
        if (
          !(s as any)?.rirMissing &&
          (s as any)?.rir !== undefined &&
          (s as any)?.rir !== null &&
          Number.isFinite(Number((s as any).rir))
        ) {
          rirSets += 1;
        }
      }
    }
  }
  if (totalSets > 0 && rirSets === 0) gaps.push('RIR/RPE не записаны — интенсивность по усилиям не оценивается');
  else if (totalSets > 0 && rirSets < totalSets) gaps.push(`RIR записан у ${rirSets} из ${totalSets} подходов`);
  return gaps;
}

export function buildAiSummaryJson(workouts: WorkoutLog[], opts: TrainerReportOptions = {}): Record<string, unknown> {
  const list = (Array.isArray(workouts) ? workouts : []).filter(Boolean);
  const s = buildWorkoutSummary(list);
  const gaps = dataGaps(list);
  const units = getProfileUnits();
  const unit = unitCode(units);
  const weeks = s.weeks.map((w) => ({
    label: w.label,
    sessions: w.sessions,
    sets: w.sets,
    reps: w.reps,
    tonnageKg: Math.round(w.tonnageKg),
    tonnageDisplay: formatTonnage(w.tonnageKg, units),
    durationMin: w.durationMin > 0 ? Math.round(w.durationMin) : null,
  }));
  return {
    schema: 'he.training.ai-summary',
    version: 1,
    generatedAt: opts.exportedAt || new Date().toISOString(),
    units: unit,
    weightUnit: unit,
    canonicalWeightUnit: 'kg',
    period: {
      from: s.dateFrom || null,
      to: s.dateTo || null,
      label: opts.periodLabel || null,
    },
    profileContext: {
      level: opts.athleteLevel || null,
      goal: opts.goal || null,
    },
    totals: {
      workouts: s.totals.sessions,
      sets: s.totals.sets,
      reps: s.totals.reps,
      tonnageKg: Math.round(s.totals.tonnageKg),
      tonnageDisplay: formatTonnage(s.totals.tonnageKg, units),
      durationMin: s.totals.durationMin > 0 ? Math.round(s.totals.durationMin) : null,
      avgRIR: s.totals.avgRIR,
      prs: s.prs.length,
    },
    weeks,
    exercises: s.exercises.map((e) => ({
      name: e.name,
      muscle: e.muscle,
      sets: e.sets,
      reps: e.reps,
      tonnageKg: Math.round(e.tonnageKg),
      tonnageDisplay: formatTonnage(e.tonnageKg, units),
      bestWeightKg: e.bestWeight,
      bestWeightDisplay: e.bestWeight > 0 ? formatWeight(e.bestWeight, units) : null,
      bestReps: e.bestReps,
      topSet:
        e.topSetWeight > 0 && e.topSetReps > 0
          ? `${weightNumber(e.topSetWeight, units)}x${e.topSetReps}`
          : e.topSetReps > 0
            ? `bw x${e.topSetReps}`
            : null,
      bestE1RMKg: Math.round(e.bestE1RM * 10) / 10,
      bestE1RMDisplay: e.bestE1RM > 0 ? formatWeight(e.bestE1RM, units) : null,
      avgRIR: e.avgRIR,
    })),
    prs: s.prs.map((p) => ({
      exercise: p.exercise,
      date: p.date,
      weightKg: p.weight,
      weightDisplay: formatWeight(p.weight, units),
      reps: p.reps,
      e1rmKg: Math.round(p.e1rm * 10) / 10,
      e1rmDisplay: p.e1rm > 0 ? formatWeight(p.e1rm, units) : null,
      deltaPct: p.deltaPct,
    })),
    dataGaps: gaps,
    notes: [
      `Единицы показа: ${unit} (${weightUnitLabel(units)}). Числовые поля *Kg — канонические килограммы; поля *Display и topSet — в ${unit}.`,
      'Данные из локального дневника тренировок; это не медицинское заключение.',
      'e1RM — расчётная оценка по подходу (не измеренный 1ПМ).',
      'Тоннаж не включает подходы со своим весом; отсутствие RIR/длительности отражено в dataGaps.',
    ],
  };
}

export function buildTrainerMarkdownReport(workouts: WorkoutLog[], opts: TrainerReportOptions = {}): string {
  const list = (Array.isArray(workouts) ? workouts : []).filter(Boolean);
  const s = buildWorkoutSummary(list);
  const gaps = dataGaps(list);
  const units = getProfileUnits();
  const unitLabel = weightUnitLabel(units);
  const unit = unitCode(units);
  const lines: string[] = [];
  lines.push('# Отчёт по тренировкам для тренера');
  lines.push('');
  lines.push(`Период: ${opts.periodLabel || `${s.dateFrom || '—'} — ${s.dateTo || '—'}`}`);
  if (s.dateFrom || s.dateTo) lines.push(`Даты: ${s.dateFrom || '—'} — ${s.dateTo || '—'}`);
  if (opts.athleteLevel) lines.push(`Уровень: ${opts.athleteLevel}`);
  if (opts.goal) lines.push(`Цель: ${opts.goal}`);
  if (opts.exportedAt) lines.push(`Сформировано: ${opts.exportedAt}`);
  lines.push(`Единицы: веса и e1RM — ${unitLabel}; тоннаж — ${units === 'imperial' ? 'lb' : 'кг / т'}; units: ${unit}`);
  lines.push('');
  lines.push('## Итоги');
  lines.push(`- Тренировок: ${s.totals.sessions}`);
  lines.push(`- Тоннаж: ${formatTonnage(s.totals.tonnageKg, units)}`);
  lines.push(`- Подходов: ${s.totals.sets} (повторов: ${s.totals.reps})`);
  if (s.totals.durationMin > 0)
    lines.push(`- Время: ${fmt(s.totals.durationMin)} мин (в среднем ${fmt(s.totals.avgSessionMin)} мин)`);
  else lines.push('- Время: нет данных (длительность не записана)');
  lines.push(`- Средний RIR: ${s.totals.avgRIR != null ? fmt(s.totals.avgRIR, 1) : 'нет данных'}`);
  lines.push(`- Рекордов за период: ${s.prs.length}`);
  lines.push('');
  if (s.exercises.length > 0) {
    lines.push('## Упражнения');
    lines.push(`| Упражнение | Подходы | Лучший подход, ${unitLabel}×повторы | e1RM, ${unitLabel} | Тоннаж |`);
    lines.push('|---|---:|---|---:|---:|');
    for (const e of s.exercises.slice(0, 20)) {
      const top =
        e.topSetWeight > 0 && e.topSetReps > 0
          ? formatSetReps(e.topSetWeight, e.topSetReps, units)
          : e.topSetWeight > 0
            ? formatWeight(e.topSetWeight, units)
            : e.topSetReps > 0
              ? `свой вес×${e.topSetReps}`
              : '—';
      lines.push(
        `| ${e.name.replace(/\|/g, '/')} | ${e.sets} | ${top} | ${e.bestE1RM > 0 ? weightNumber(e.bestE1RM, units) : '—'} | ${formatTonnage(e.tonnageKg, units)} |`,
      );
    }
    if (s.exercises.length > 20) lines.push(`| … ещё ${s.exercises.length - 20} упражнений | | | | |`);
    lines.push('');
  }
  if (s.prs.length > 0) {
    lines.push('## Рекорды периода');
    for (const p of s.prs.slice(0, 15)) {
      lines.push(
        `- ${p.date}: ${p.exercise} — ${formatWeight(p.weight, units)} × ${p.reps} (e1RM ${formatWeight(p.e1rm, units)}${p.deltaPct != null ? `, ${p.deltaPct > 0 ? '+' : ''}${p.deltaPct}%` : ''})`,
      );
    }
    lines.push('');
  }
  if (s.weeks.length > 1) {
    lines.push('## По неделям');
    lines.push('| Неделя | Тренировок | Подходов | Тоннаж |');
    lines.push('|---|---:|---:|---:|');
    for (const w of s.weeks)
      lines.push(`| ${w.label} | ${w.sessions} | ${w.sets} | ${formatTonnage(w.tonnageKg, units)} |`);
    lines.push('');
  }
  lines.push('## Пробелы данных');
  if (gaps.length === 0) lines.push('- Существенных пробелов не найдено');
  else for (const g of gaps) lines.push(`- ${g}`);
  lines.push('');
  lines.push('_Сформировано локально в Health Engine. Не является медицинским заключением; e1RM — расчётная оценка._');
  return lines.join('\n');
}
