/**
 * strength-sport-log-export.engine.ts — экспорт «план vs факт» по журналу сессий ТА/стронга (волна 18).
 *
 * Чистые детерминированные билдеры CSV/HTML без часов и случайности: все числа — ровно из
 * buildLogProgress (LogProgressReport), ничего не пересчитывается. Пустой журнал → null
 * (честно: не создавать пустышку). Обёртки выдачи идут через core/apk-share.
 */

import type { StrengthSportPlan } from './strength-sport.types';
import { formatLogProgressText, type LogProgressReport } from './strength-sport-log-progress.engine';
import { sessionTagRu } from './strength-sport-labels';
import { printHtmlApk, saveCsvApk } from '../../core/apk-share';

/** Экранирование HTML-текста (как в strength-sport-export.ts; кавычки/апостроф — на случай атрибутов). */
function escHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Формульная инъекция Excel/Sheets: значение, начинающееся с =, +, - или @, исполняется
// как формула. Префикс `'` гасит исполнение, сохраняя содержимое (как в strength-sport-export.ts).
const CSV_FORMULA = /^[=+\-@]/;

/** Экранирование CSV-ячейки: формульный префикс, удвоение кавычек, обёртка при [",\n;\r]. */
export function escCsv(s: string | number): string {
  let v = String(s);
  if (CSV_FORMULA.test(v)) v = `'${v}`;
  v = v.replace(/"/g, '""');
  return /[",\n;\r]/.test(v) ? `"${v}"` : v;
}

/** Ячейка CSV: null/undefined/нечисло → пустое поле (без подмены нулём); числа — как в отчёте. */
function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? escCsv(String(v)) : '';
  return escCsv(v);
}

const WEEKS_HEADER = [
  'week',
  'plannedSets',
  'doneSets',
  'madeSets',
  'donePct',
  'madePct',
  'tonnagePlannedKg',
  'tonnageDoneKg',
  'bestWeightKg',
  'bestE1rmKg',
];

const LIFTS_HEADER = [
  'exerciseId',
  'exerciseName',
  'plannedSets',
  'attempts',
  'made',
  'makePct',
  'adherencePct',
  'plannedTonnageKg',
  'doneTonnageKg',
  'bestWeightKg',
  'bestE1rmKg',
];

const SESSIONS_HEADER = [
  'week',
  'day',
  'date',
  'sessionTag',
  'plannedSets',
  'loggedSets',
  'madeSets',
  'missedSets',
  'completionPct',
  'madePct',
  'volumeKg',
];

/**
 * CSV «план vs факт» (разделитель `;`, строки `\n`; BOM добавляет saveCsvApk/saveTextFileApk).
 * Секции: Недели, Лифты, Сессии, Заметки (warnings + note). Пустой журнал → null.
 */
export function buildLogProgressCsv(report: LogProgressReport | null | undefined): string | null {
  if (!report || !report.hasLogs) return null;
  const lines: string[] = [];
  const pushTable = (title: string, header: string[], rows: Array<Array<string | number | null | undefined>>) => {
    lines.push(escCsv(title));
    lines.push(header.map((h) => escCsv(h)).join(';'));
    for (const row of rows) lines.push(row.map(csvCell).join(';'));
  };

  pushTable(
    'Недели',
    WEEKS_HEADER,
    (report.weeks ?? []).map((w) => [
      w.week,
      w.plannedSets,
      w.doneSets,
      w.madeSets,
      w.donePct,
      w.madePct,
      w.tonnagePlannedKg,
      w.tonnageDoneKg,
      w.bestWeightKg,
      w.bestE1rmKg,
    ]),
  );
  lines.push('');
  pushTable(
    'Лифты',
    LIFTS_HEADER,
    (report.lifts ?? []).map((l) => [
      l.exerciseId,
      l.exerciseName,
      l.plannedSets,
      l.attempts,
      l.made,
      l.makePct,
      l.adherencePct,
      l.plannedTonnageKg,
      l.doneTonnageKg,
      l.bestWeightKg,
      l.bestE1rmKg,
    ]),
  );
  lines.push('');
  pushTable(
    'Сессии',
    SESSIONS_HEADER,
    (report.sessions ?? []).map((s) => [
      s.week,
      s.day,
      s.date,
      sessionTagRu(s.sessionTag),
      s.plannedSets,
      s.loggedSets,
      s.madeSets,
      s.missedSets,
      s.completionPct,
      s.madePct,
      s.volumeKg,
    ]),
  );
  lines.push('');
  pushTable(
    'Заметки',
    ['kind', 'text'],
    [...(report.warnings ?? []).map((w) => ['warning', w]), ['note', report.note]],
  );
  return lines.join('\n');
}

function finiteText(v: number | null | undefined, dash = '—'): string {
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : dash;
}

function pctText(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${v}%` : '—';
}

function positiveText(v: number | null | undefined, dash = '—'): string {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? String(v) : dash;
}

/**
 * Автономный печатный HTML «план vs факт» (без внешних ресурсов/скриптов):
 * шапка (режим/недели/planId), таблицы недель/лифтов/сессий, warnings и note отчёта.
 * Пустой журнал/нет плана → null.
 */
export function buildLogProgressHtml(
  plan: StrengthSportPlan | null | undefined,
  report: LogProgressReport | null | undefined,
): string | null {
  if (!plan || !report || !report.hasLogs) return null;
  const a = report.analytics;
  const weeksTitle = Number.isFinite(Number(plan.weeks)) ? String(Math.trunc(Number(plan.weeks))) : '—';
  const title = `Прогресс по журналу: план vs факт · ${String(plan.mode ?? '')} · ${weeksTitle} нед · план ${String(report.planId ?? '')}`;
  const setsLine = `Сетов: ${a.madeSets}/${a.totalSets} · make ${a.makePct != null ? `${a.makePct}%` : '—'} · PR: ${report.totalPrs}`;
  const planFactLine = `План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%) · тоннаж ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} кг · сделано ${report.totals.madeSets} (${report.totals.madePct}%)`;
  const volumeLine = `Объём 7д: ${a.recent7dVolumeKg} кг · ранее: ${a.prev7dVolumeKg} кг${a.volumeDeltaPct != null ? ` · Δ ${a.volumeDeltaPct}%` : ' · нет данных за прошлые 7д'}`;

  const thRow = (labels: string[]) => `<tr>${labels.map((label) => `<th>${escHtml(label)}</th>`).join('')}</tr>`;
  const tr = (cells: string[]) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;

  const weeksRows = (report.weeks ?? [])
    .map((w) => {
      const hasDone = w.doneSets > 0;
      return tr([
        escHtml(String(w.week)),
        escHtml(String(w.plannedSets)),
        escHtml(String(w.doneSets)),
        escHtml(String(w.madeSets)),
        escHtml(hasDone ? `${w.donePct}%` : '—'),
        escHtml(hasDone ? `${w.madePct}%` : '—'),
        escHtml(finiteText(w.tonnagePlannedKg)),
        escHtml(hasDone ? finiteText(w.tonnageDoneKg) : '—'),
        escHtml(positiveText(w.bestWeightKg)),
        escHtml(positiveText(w.bestE1rmKg)),
      ]);
    })
    .join('');

  const liftsRows = (report.lifts ?? [])
    .map((l) =>
      tr([
        escHtml(l.exerciseName),
        escHtml(`${l.made}/${l.attempts}`),
        escHtml(pctText(l.makePct)),
        escHtml(String(l.plannedSets)),
        escHtml(pctText(l.adherencePct)),
        escHtml(finiteText(l.plannedTonnageKg)),
        escHtml(finiteText(l.doneTonnageKg)),
        escHtml(positiveText(l.bestWeightKg)),
        escHtml(positiveText(l.bestE1rmKg)),
      ]),
    )
    .join('');

  const sessionsRows = (report.sessions ?? [])
    .map((s) =>
      tr([
        escHtml(String(s.week)),
        escHtml(String(s.day)),
        escHtml(s.date || '—'),
        escHtml(sessionTagRu(s.sessionTag) || '—'),
        escHtml(finiteText(s.plannedSets)),
        escHtml(finiteText(s.loggedSets)),
        escHtml(finiteText(s.madeSets)),
        escHtml(finiteText(s.missedSets)),
        escHtml(pctText(s.completionPct)),
        escHtml(pctText(s.madePct)),
        escHtml(finiteText(s.volumeKg)),
      ]),
    )
    .join('');

  const warningsHtml =
    (report.warnings ?? []).length > 0
      ? `<section data-block="warnings"><h2>Предупреждения</h2><ul>${report.warnings
          .map((w) => `<li>${escHtml(w)}</li>`)
          .join('')}</ul></section>`
      : '';
  const noteHtml = `<section data-block="note"><h2>Оговорка</h2><p>${escHtml(report.note)}</p></section>`;

  const style = `body{font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;padding:20px;max-width:1020px;margin:0 auto;color:#111;line-height:1.45;font-size:12px}h1{font-size:18px;margin:0 0 6px;letter-spacing:-0.01em}h2{font-size:14px;margin:16px 0 6px}p{margin:4px 0}.muted{font-size:10.5px;color:#475569;line-height:1.5}table{border-collapse:collapse;width:100%;margin:4px 0 10px}th,td{border:1px solid #d1d5db;padding:5px 8px;font-size:11px;text-align:left;vertical-align:top}th{background:#0A84FF;color:#fff;text-transform:uppercase;letter-spacing:0.04em;font-weight:700}tr:nth-child(even) td{background:#f8fafc}section[data-block="warnings"]{margin:10px 0;padding:8px 10px;background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;color:#92400e}section[data-block="warnings"] h2{margin:0 0 4px;font-size:12px}section[data-block="note"]{margin:10px 0;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px}@media print{body{padding:0;max-width:none}tr{break-inside:avoid}}`;

  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>${style}</style></head><body><main data-print="log-progress"><header><h1>${escHtml(title)}</h1><div class="muted">${escHtml(setsLine)}</div><div class="muted">${escHtml(planFactLine)}</div><div class="muted">${escHtml(volumeLine)}</div></header><section data-block="weeks"><h2>Недели: план vs факт</h2><table><thead>${thRow(['Нед', 'План сетов', 'Факт сетов', 'Сделано', 'Done %', 'Made %', 'Тоннаж план, кг', 'Тоннаж факт, кг', 'Лучший вес, кг', 'Лучший e1RM (Эпли)'])}</thead><tbody>${weeksRows}</tbody></table></section><section data-block="lifts"><h2>По лифтам</h2><table><thead>${thRow(['Упражнение', 'Сделано', 'Make %', 'План сетов', 'Adherence', 'Тоннаж план, кг', 'Тоннаж факт, кг', 'Лучший вес, кг', 'Лучший e1RM (Эпли)'])}</thead><tbody>${liftsRows}</tbody></table></section><section data-block="sessions"><h2>Сессии</h2><table><thead>${thRow(['Нед', 'День', 'Дата', 'Сессия', 'План сетов', 'Записано', 'Сделано', 'Пропущено', 'Completion %', 'Made %', 'Тоннаж, кг'])}</thead><tbody>${sessionsRows}</tbody></table></section>${warningsHtml}${noteHtml}</main></body></html>`;
}

/** Безопасный токен имени файла: только [a-z0-9_-], иначе пусто. */
function safeFilenameToken(v: unknown): string {
  return String(v ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 32);
}

/** Имя файла экспорта: strength_<mode>_<weeks>w_plan_vs_fact.<ext> (mode/weeks санитизированы). */
function logProgressFilename(plan: StrengthSportPlan | null | undefined, ext: 'csv' | 'html'): string {
  const mode = safeFilenameToken(plan?.mode) || 'plan';
  const rawWeeks = Number(plan?.weeks);
  const weeks = Number.isFinite(rawWeeks) && rawWeeks > 0 ? String(Math.trunc(rawWeeks)) : '0';
  return `strength_${mode}_${weeks}w_plan_vs_fact.${ext}`;
}

/**
 * Скачивание CSV «план vs факт» через core/apk-share (native — Documents+Share, web — выдача файла).
 * Честный результат: true — выдача не завершилась ошибкой; false — пустой журнал/сбой (не бросает).
 */
export async function exportLogProgressCsv(
  plan: StrengthSportPlan | null | undefined,
  report: LogProgressReport | null | undefined,
): Promise<boolean> {
  try {
    if (!plan || !report || !report.hasLogs) return false;
    const csv = buildLogProgressCsv(report);
    if (!csv) return false;
    const out = await saveCsvApk(logProgressFilename(plan, 'csv'), csv);
    return out !== 'failed';
  } catch {
    return false;
  }
}

/**
 * Честный результат печати: printed — окно печати/HTML-файл, copied — fallback-текст в буфер,
 * shared — fallback-текст передан через системный шит «Поделиться», failed — сбой.
 */
export type LogProgressPrintOutcome = 'printed' | 'copied' | 'shared' | 'failed';

export interface LogProgressPrintResult {
  /** true для printed/copied/shared (выдача состоялась, это не ошибка); false — пустой журнал/сбой. */
  ok: boolean;
  outcome: LogProgressPrintOutcome;
}

/**
 * Печать/PDF «план vs факт» через core/apk-share; fallback-текст — formatLogProgressText(report)
 * (если окно печати недоступно, пользователь получает текстовый отчёт).
 * Честный результат: outcome 'printed' — окно печати/HTML-файл (apk-share 'saved'),
 * 'copied' — попап заблокирован, fallback-текст скопирован в буфер; 'shared' — fallback-текст
 * передан через системный шит «Поделиться» (apk-share 'shared': copyOrShareText → shareText;
 * на native printHtmlApk возвращает 'saved'/'failed', поэтому сейчас это защитная ветка для
 * fallback-пути); 'failed' — пустой журнал/сбой (не бросает). ok — выдача не завершилась
 * ошибкой (printed/copied/shared).
 */
export async function printLogProgressHtml(
  plan: StrengthSportPlan | null | undefined,
  report: LogProgressReport | null | undefined,
  fallbackText?: string,
): Promise<LogProgressPrintResult> {
  try {
    if (!plan || !report || !report.hasLogs) return { ok: false, outcome: 'failed' };
    const html = buildLogProgressHtml(plan, report);
    if (!html) return { ok: false, outcome: 'failed' };
    const fallback = typeof fallbackText === 'string' && fallbackText ? fallbackText : formatLogProgressText(report);
    const out = await printHtmlApk(html, logProgressFilename(plan, 'html'), fallback);
    if (out === 'failed') return { ok: false, outcome: 'failed' };
    if (out === 'copied') return { ok: true, outcome: 'copied' };
    if (out === 'shared') return { ok: true, outcome: 'shared' };
    return { ok: true, outcome: 'printed' };
  } catch {
    return { ok: false, outcome: 'failed' };
  }
}
