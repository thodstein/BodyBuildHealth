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
  return '\uFEFF' + rows.join('\r\n');
}

/** Сформировать сводный TXT-отчёт качества/безопасности/валидации/рекомендаций. */
export function buildBBQualityReportTxt(
  plan: BBPlan,
  opts: {
    reportText?: string;
    qualityReport?: { score: number; riskLevel: string; issues?: Array<{ source: string; week?: number; message: string }> } | null;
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
