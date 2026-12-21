/**
 * support-plan/scenario-report.ts — H6: экспорт Δ сценариев «Врачу» и в PDF.
 *
 * Чистые построители текста/HTML без DOM: UI-карточка сценариев копирует
 * текст врачу и открывает печатное окно (как существующий `printProtocol`).
 * Формулировки — только факты сравнения (риск, входы, состав/дозы плана) +
 * явная оговорка «не медицинская рекомендация».
 */
import type { SupportScenarioDiff } from './scenarios';

export interface ScenarioDiffReportInput {
  baseName: string;
  nextName: string;
  diff?: SupportScenarioDiff;
  error?: string;
  generatedAt?: Date | string | number;
}

const PHASE_LABELS: Record<string, string> = {
  course: 'Курс',
  bridge: 'Мост',
  pct: 'ПКТ',
  fertility: 'Фертильность',
  trt: 'ЗГТ',
  base: 'База',
};

export function scenarioPhaseLabel(phase?: string): string {
  if (!phase) return '—';
  return PHASE_LABELS[phase] || phase;
}

export function scenarioSexLabel(sex?: string): string {
  if (sex === 'female') return 'женский';
  if (sex === 'male') return 'мужской';
  return '—';
}

export function scenarioRiskStatusLabel(status?: string): string {
  if (status === 'partial') return 'неполный';
  if (status === 'no_data') return 'не рассчитан';
  if (status === 'ok') return 'ok';
  return '';
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

export const SCENARIO_DIFF_DISCLAIMER =
  'Сравнение пересчитывает снимки анкеты одним движком. Это не медицинская рекомендация — решение по препаратам принимает врач.';

function formatItem(item: { name: string; dose: string }): string {
  return item.dose ? `${item.name} (${item.dose})` : item.name;
}

/** Построчные факты Δ (общие для копирования, «Врачу» и PDF). */
export function buildScenarioDiffLines(diff: SupportScenarioDiff): string[] {
  const lines: string[] = [];
  lines.push(
    `Риск до поддержки: ${diff.baseRiskBefore}% → ${diff.nextRiskBefore}% (${signed(diff.riskBeforeDelta)} п.п.)`,
  );
  lines.push(
    `Риск после поддержки: ${diff.baseRiskAfter}% → ${diff.nextRiskAfter}% (${signed(diff.riskAfterDelta)} п.п.)`,
  );
  if (diff.riskStatusFrom !== diff.riskStatusTo || (diff.riskStatusTo && diff.riskStatusTo !== 'ok')) {
    lines.push(
      `Статус риска: было «${scenarioRiskStatusLabel(diff.riskStatusFrom) || 'нет'}» → стало «${
        scenarioRiskStatusLabel(diff.riskStatusTo) || 'нет'
      }» — неполный/не рассчитанный риск нельзя читать как точный процент.`,
    );
  }
  if (diff.phaseChanged)
    lines.push(`Фаза: ${scenarioPhaseLabel(diff.phaseFrom)} → ${scenarioPhaseLabel(diff.phaseTo)}`);
  if (diff.courseWeekChanged) lines.push(`Неделя курса: ${diff.courseWeekFrom} → ${diff.courseWeekTo}`);
  if (diff.weightChanged) lines.push(`Вес: ${diff.weightFrom ?? '—'} → ${diff.weightTo ?? '—'} кг`);
  if (diff.ageChanged) lines.push(`Возраст: ${diff.ageFrom ?? '—'} → ${diff.ageTo ?? '—'}`);
  if (diff.sexChanged) lines.push(`Пол: ${scenarioSexLabel(diff.sexFrom)} → ${scenarioSexLabel(diff.sexTo)}`);
  if (diff.labDateChanged) lines.push(`Дата анализов: ${diff.labDateFrom || 'нет'} → ${diff.labDateTo || 'нет'}`);
  lines.push(`Позиций в плане: было ${diff.baseCount} → стало ${diff.nextCount}`);
  if (diff.added.length > 0) lines.push(`Добавлено (${diff.added.length}): ${diff.added.map(formatItem).join('; ')}`);
  if (diff.removed.length > 0)
    lines.push(`Убрано (${diff.removed.length}): ${diff.removed.map(formatItem).join('; ')}`);
  if (diff.doseChanges.length > 0) {
    lines.push(`Дозы: ${diff.doseChanges.map((c) => `${c.name} ${c.from || '—'} → ${c.to || '—'}`).join('; ')}`);
  }
  if (diff.added.length === 0 && diff.removed.length === 0 && diff.doseChanges.length === 0) {
    lines.push('Состав и дозы плана не изменились.');
  }
  if (diff.identical) lines.push('Изменений нет — расчёты совпадают.');
  return lines;
}

/** Текст для кнопки «📋 Копировать Δ» (как в H6-ядре). */
export function buildScenarioDiffCopyText(input: ScenarioDiffReportInput): string {
  const lines = [`Δ «${input.baseName}» → «${input.nextName}»`];
  if (input.diff) lines.push(...buildScenarioDiffLines(input.diff));
  if (input.error) lines.push(input.error);
  lines.push(SCENARIO_DIFF_DISCLAIMER);
  return lines.join('\n');
}

function formatWhen(value: ScenarioDiffReportInput['generatedAt']): string {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Текст для кнопки «📄 Врачу»: шапка отчёта + Δ + оговорка. */
export function buildScenarioDiffDoctorText(input: ScenarioDiffReportInput): string {
  const lines: string[] = [];
  lines.push('ОТЧЁТ ДЛЯ ВРАЧА — СРАВНЕНИЕ СЦЕНАРИЕВ РАСЧЁТА ПОДДЕРЖКИ');
  lines.push(`Сформировано: ${formatWhen(input.generatedAt)}`);
  lines.push('');
  lines.push(...buildScenarioDiffCopyText(input).split('\n'));
  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Печатный HTML для PDF (окно печати/«Сохранить как PDF»). */
export function buildScenarioDiffPrintHtml(input: ScenarioDiffReportInput): string {
  const title = `Δ сценариев поддержки: ${input.baseName} → ${input.nextName}`;
  const rows: string[] = [];
  if (input.diff) {
    for (const line of buildScenarioDiffLines(input.diff)) rows.push(`<li>${escapeHtml(line)}</li>`);
  }
  if (input.error) rows.push(`<li><b>Ошибка пересчёта:</b> ${escapeHtml(input.error)}</li>`);
  return `<!DOCTYPE html>
<html lang="ru">
<head><meta charset="UTF-8"><title>${escapeHtml(title)}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Segoe UI',Arial,sans-serif;font-size:11pt;color:#1a1a2e;background:#fff;padding:24px}
  .page{width:190mm;margin:0 auto}
  .header{border-bottom:3px solid #1a1a2e;padding-bottom:10px;margin-bottom:14px}
  .header h1{font-size:15pt;margin-bottom:4px}
  .header .sub{font-size:9pt;color:#555}
  .compare{font-size:11pt;font-weight:700;margin:10px 0 8px}
  ul{padding-left:18px;line-height:1.5;font-size:10.5pt}
  li{margin-bottom:4px}
  .note{margin-top:16px;padding:8px 10px;border:1px solid #e0c38a;background:#fff8e8;font-size:9pt;line-height:1.45}
</style>
</head>
<body><div class="page">
  <div class="header">
    <h1>Сравнение сценариев расчёта поддержки</h1>
    <div class="sub">Сформировано: ${escapeHtml(formatWhen(input.generatedAt))} · BodyBuildHealth</div>
  </div>
  <div class="compare">Δ «${escapeHtml(input.baseName)}» → «${escapeHtml(input.nextName)}»</div>
  <ul>${rows.join('')}</ul>
  <div class="note">${escapeHtml(SCENARIO_DIFF_DISCLAIMER)}</div>
</div></body></html>`;
}
