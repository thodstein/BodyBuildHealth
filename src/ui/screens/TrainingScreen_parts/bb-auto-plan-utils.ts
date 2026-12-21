/**
 * bb-auto-plan-utils.ts — чистые функции форматирования CSV и TXT-отчёта для
 * `BbAutoConstructor.tsx` (вынесены из конструктора без изменения UI/APK-маркеров).
 */
import type { BBPlan } from '../../../engines/bb/bb-builder.engine';
import { buildBBPlanReportText } from '../../../engines/bb/bb-report.engine';
import { bbExerciseExplanation } from '../../../engines/bb/bb-summary.engine';
import { exerciseFeatureBadges, techniqueChainParts } from './bb-technique-display';
import { muscleLabel } from './bb-labels';
import { ruCount, RU_ERRORS, RU_WARNINGS } from '../../../engines/ru-plural';
import { buildBBPlanEvidenceAppendix, buildBBPlanProvenanceLines } from '../../../engines/bb/bb-provenance';
import { buildBBPlanExplanation } from '../../../engines/bb/bb-explanations.engine';

/** M-02/D-06: текстовый блок провенанса и «Почему и источники» для экспорта/печати. */
export function buildBBPlanExportAppendixText(plan: BBPlan): string {
  const lines: string[] = [];
  lines.push('ПРОВЕНАНС', ...buildBBPlanProvenanceLines(plan as any), '', ...buildBBPlanEvidenceAppendix(plan as any));
  return lines.join('\n');
}

export interface BBXlsxSheet {
  name: string;
  rows: (string | number | null)[][];
}

/** D-06: данные листов XLSX для ББ-плана (План / Объём / Почему и источники / Провенанс). */
export function buildBBPlanXlsxSheets(plan: BBPlan): BBXlsxSheet[] {
  const planRows: (string | number | null)[][] = [
    [
      'Неделя',
      'Фаза',
      'День',
      'Тег',
      'Упражнение',
      'Мышца',
      'Роль',
      'Сет',
      'Повторы',
      'Вес(кг)',
      'RIR',
      'Темп',
      'Отдых(с)',
      'Комментарий',
    ],
  ];
  for (const wk of plan.weeks || []) {
    for (let si = 0; si < (wk.sessions || []).length; si++) {
      const s: any = wk.sessions[si];
      for (const ex of s.exercises || []) {
        if ((ex as any).warmupActivator) continue;
        const ws = ex.workSets || [];
        const expl = bbExerciseExplanation(ex);
        const n = Math.max(ws.length, ex.sets || 0) || 1;
        for (let i = 0; i < n; i++) {
          const set: any = ws[i] || { reps: ex.repsRange?.[0] ?? 10, weight: 0, rir: ex.rir };
          planRows.push([
            wk.week ?? null,
            String((wk as any).phase || ((wk as any).deload ? 'deload' : '')),
            si + 1,
            s.sessionTag || '',
            ex.exerciseName || ex.name || '',
            ex.muscle ? muscleLabel(ex.muscle) : '',
            ex.role || '',
            i + 1,
            Number.isFinite(Number(set.reps)) ? Number(set.reps) : null,
            Number.isFinite(Number(set.weight)) ? Number(set.weight) : null,
            Number.isFinite(Number(set.rir)) ? Number(set.rir) : null,
            set.tempo || ex.tempoSpec || '',
            Number.isFinite(Number(set.restSeconds))
              ? Number(set.restSeconds)
              : Number.isFinite(Number(ex.restSeconds))
                ? Number(ex.restSeconds)
                : null,
            [ex.comment || '', expl.why || '', expl.how || ''].filter(Boolean).join(' · '),
          ]);
        }
      }
    }
  }
  const volRows: (string | number | null)[][] = [
    ['Неделя', 'Мышца', 'Прямые сеты', 'Эффективные сеты', 'Усталостно-взвешенные'],
  ];
  const weekly = (plan as any).weeklyVolume || {};
  const weekKeys = Object.keys(weekly).sort((a, b) => Number(a) - Number(b));
  if (weekKeys.length === 0) {
    volRows.push(['нет данных', '', null, null, null]);
  } else {
    for (const w of weekKeys) {
      const byMuscle = weekly[w] || {};
      for (const m of Object.keys(byMuscle).sort()) {
        const v: any = byMuscle[m] || {};
        volRows.push([
          Number(w),
          muscleLabel(m),
          Number(v.directSets) || 0,
          Number(v.effectiveSets) || 0,
          Number(v.fatigueWeightedSets) || 0,
        ]);
      }
    }
  }
  const whyRows: (string | number | null)[][] = [['Уровень', 'Блок', 'Строка']];
  for (const b of buildBBPlanExplanation(plan)) {
    for (const line of b.linesRu) whyRows.push([b.level, b.titleRu, line]);
    if (b.evidenceIds.length) whyRows.push([b.level, b.titleRu, `Доказательная база: ${b.evidenceIds.join(', ')}`]);
  }
  const provRows: (string | number | null)[][] = [['Параметр', 'Значение']];
  for (const line of buildBBPlanProvenanceLines(plan as any)) provRows.push(['Провенанс', line]);
  for (const line of plan.rationale || []) provRows.push(['Rationale', line]);
  return [
    { name: 'План', rows: planRows },
    { name: 'Объём', rows: volRows },
    { name: 'Почему и источники', rows: whyRows },
    { name: 'Провенанс', rows: provRows },
  ];
}

/** Сформировать UTF-8 BOM CSV строку с подробным расписанием сетов/темпа/ключей техники. */
export function buildBBPlanCsvContent(plan: BBPlan): string {
  const SEP = ';';
  const csvCell = (v: any) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows: string[] = [
    [
      'Неделя',
      'День',
      'Упражнение',
      'Мышца',
      'Подгруппа',
      'Роль',
      'Сет',
      'Повторы',
      'Вес(кг)',
      'RIR',
      'Темп',
      'Отдых(с)',
      'Паттерн',
      'Ключи техники',
      'Растяжение',
      'Пиковое сокращение',
      'Ошибки',
      'Комментарий',
      'Техника/Схема',
      'Пояснение',
    ]
      .map(csvCell)
      .join(SEP),
  ];
  for (const wk of plan.weeks) {
    for (let si = 0; si < wk.sessions.length; si++) {
      const s = wk.sessions[si];
      for (const ex of s.exercises) {
        if ((ex as any).warmupActivator) continue;
        const ws = ex.workSets || [];
        const chain = techniqueChainParts(ex);
        const feat = [
          ...exerciseFeatureBadges(ex).map((b) => b.label),
          ...(chain ? [chain.label + ': ' + chain.parts.join(' -> ')] : []),
        ].join('; ');
        const expl = bbExerciseExplanation(ex);
        for (let i = 0; i < (ws.length || ex.sets); i++) {
          const set: any = ws[i] || { reps: ex.repsRange?.[0] || 10, weight: 0, rir: ex.rir };
          const esc = csvCell;
          rows.push(
            [
              wk.week,
              si + 1,
              esc(ex.exerciseName || ex.name),
              esc(muscleLabel(ex.muscle)),
              esc(expl.subgroup),
              esc(ex.role),
              i + 1,
              set.reps,
              set.weight,
              set.rir,
              esc(set.tempo || ex.tempoSpec || ''),
              set.restSeconds ?? ex.restSeconds ?? '',
              esc(ex.executionProfile?.pattern || expl.pattern),
              esc(ex.executionProfile?.cues.join('; ') || ''),
              esc(ex.executionProfile?.stretch || ''),
              esc(ex.executionProfile?.peak || ''),
              esc(ex.executionProfile?.mistakes.join('; ') || ''),
              esc(ex.comment || ''),
              esc(feat),
              esc([expl.why, expl.how].filter(Boolean).join(' · ')),
            ].join(SEP),
          );
        }
      }
    }
  }
  // D-06: провенанс и «Почему и источники» — в конце CSV (одна ячейка на строку).
  rows.push(csvCell('ПРОВЕНАНС'));
  for (const line of buildBBPlanProvenanceLines(plan as any)) rows.push(csvCell(line));
  rows.push(csvCell('ПОЧЕМУ И ИСТОЧНИКИ'));
  for (const line of buildBBPlanEvidenceAppendix(plan as any)) rows.push(csvCell(line));
  return '\uFEFF' + rows.join('\r\n');
}

/** Сформировать сводный TXT-отчёт качества/безопасности/валидации/рекомендаций. */
export function buildBBQualityReportTxt(
  plan: BBPlan,
  opts: {
    reportText?: string;
    qualityReport?: {
      score: number;
      riskLevel: string;
      issues?: Array<{ source: string; week?: number; message: string }>;
    } | null;
    safety: { score: number; riskLevel: string; recommendations?: string[] };
    recommendations: Array<{ priority: string; action: string }>;
  },
): string {
  const issues = ((plan as any).validation?.issues ?? []) as Array<{
    level?: string;
    code?: string;
    message: string;
  }>;
  const lines: string[] = [`ББ-ПЛАН: ${plan.pattern?.name || 'план'} · ${plan.weeks.length} нед`, ''];
  if (opts.reportText) {
    lines.push(opts.reportText);
  } else {
    try {
      lines.push(buildBBPlanReportText(plan));
    } catch {
      /* базовая сводка недоступна */
    }
  }
  if (opts.qualityReport) {
    lines.push('', `КАЧЕСТВО: ${opts.qualityReport.score}/100 (${opts.qualityReport.riskLevel})`);
    for (const i of (opts.qualityReport.issues || []).slice(0, 15)) {
      lines.push(`  • [${i.source}]${i.week ? ` нед ${i.week}` : ''} ${i.message}`);
    }
  }
  lines.push('', `БЕЗОПАСНОСТЬ: ${opts.safety.score}/100 (${opts.safety.riskLevel})`);
  for (const r of (opts.safety.recommendations || []).slice(0, 5)) lines.push(`  • ${r}`);
  const errs = issues.filter((i) => i.level === 'error');
  const warns = issues.filter((i) => i.level === 'warning');
  lines.push('', `ВАЛИДАТОР: ${ruCount(errs.length, RU_ERRORS)}, ${ruCount(warns.length, RU_WARNINGS)}`);
  for (const i of issues.slice(0, 20)) lines.push(`  [${i.level}] ${i.message}`);
  if (opts.recommendations.length) {
    lines.push('', 'РЕКОМЕНДАЦИИ:');
    for (const r of opts.recommendations.slice(0, 10)) lines.push(`  (${r.priority}) ${r.action}`);
  }
  return lines.join('\n');
}
