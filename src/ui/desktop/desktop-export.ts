/**
 * desktop-export.ts — экспорт и печать из Command Center Windows-версии (W5-56).
 *
 * Все действия идут через существующие пути приложения:
 *  - бэкап — `core/data-backup` (`backupFile`) → системный диалог `desktopSaveTextFile`;
 *  - тренировки CSV — канонический `exportToCSV()` движка журнала тренировок
 *    (тот же формат, что понимает `importSessionsFromCSV`) + `buildCsv` с BOM;
 *  - сводка недели — `loadDesktopHomeData()` → HTML-документ → `desktopPrintHtml`.
 *
 * Модуль ничего не бросает наружу: результат — `{ ok, cancelled?, error? }`.
 */
import { desktopPrintHtml, desktopSaveTextFile } from '../../core/desktop-bridge';
import { localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import type { DesktopHomeData } from '../../core/desktop-home-data';
import { buildCsv } from '../screens/ProfileScreen_v2/diary-csv';

export interface DesktopExportResult {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

const WEEKDAY_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

function errorText(error: unknown): string {
  if (typeof error === 'string') return error.trim().slice(0, 400);
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 400);
  }
  return '';
}

function finiteInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mapSaveResult(
  res: { saved?: boolean; canceled?: boolean; error?: string } | null | undefined,
): DesktopExportResult {
  if (res && res.saved === true) return { ok: true };
  if (res && res.canceled === true) return { ok: false, cancelled: true };
  const error = typeof res?.error === 'string' && res.error.trim() ? res.error.trim().slice(0, 400) : 'save-failed';
  return { ok: false, error };
}

/**
 * Полная резервная копия данных приложения в JSON (существующий билдер
 * `core/data-backup`, ленивый импорт — не тянет движок БД в стартовый чанк).
 */
export async function exportBackupJson(): Promise<DesktopExportResult> {
  try {
    const { backupFile } = await import('../../core/data-backup');
    const file = await backupFile();
    const text = typeof file?.text === 'string' ? file.text : '';
    if (!text) return { ok: false, error: 'no-data' };
    const name =
      typeof file?.name === 'string' && file.name.trim()
        ? file.name.trim()
        : `health-engine-backup-${localIsoDate()}.json`;
    return mapSaveResult(await desktopSaveTextFile(name, text));
  } catch (error) {
    return { ok: false, error: errorText(error) || 'backup-failed' };
  }
}

/**
 * Журнал тренировок в CSV (RFC 4180 + BOM для Excel). Формат — канонический
 * `exportToCSV()` движка (`Date, Exercise, Set, Weight, Reps, RPE, RIR, 1RM,
 * PR, Session Focus`), поэтому файл снова импортируется приложением.
 * Нет ни одного подхода — `{ ok: false, error: 'no-data' }`.
 */
export async function exportTrainingCsv(): Promise<DesktopExportResult> {
  try {
    const { exportToCSV } = await import('../../engines/workout-logger.engine');
    const table = exportToCSV();
    const headers = Array.isArray(table?.headers) ? table.headers : [];
    const rows = Array.isArray(table?.rows) ? table.rows : [];
    if (headers.length === 0 || rows.length === 0) return { ok: false, error: 'no-data' };
    const csv = buildCsv([headers, ...rows], { bom: true });
    const name = `trainings-${localIsoDate().replace(/-/g, '')}.csv`;
    return mapSaveResult(await desktopSaveTextFile(name, csv));
  } catch (error) {
    return { ok: false, error: errorText(error) || 'export-failed' };
  }
}

function buildWeeklyReportHtml(data: DesktopHomeData | null | undefined): string {
  const date = typeof data?.date === 'string' && data.date ? data.date : localIsoDate();
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  const macros = data?.macros;
  const workout = data?.workout;
  const alerts = data?.alerts;
  const kcalToday = finiteInt(macros?.kcal);
  const proteinToday = finiteInt(macros?.protein);
  const waterMl = finiteInt(macros?.waterMl);
  const waterText = waterMl >= 1000 ? `${(waterMl / 1000).toFixed(1).replace('.', ',')} л` : `${waterMl} мл`;
  const weekSessions = finiteInt(workout?.weekSessions);
  const weekVolumeKg = finiteInt(workout?.weekVolumeKg);
  const adherence = Math.min(100, finiteInt(alerts?.adherence7d));
  const weekKcal = Array.isArray(data?.weekKcal) ? data.weekKcal : [];
  const weekProtein = Array.isArray(data?.weekProtein) ? data.weekProtein : [];

  const rows: string[] = [];
  for (let i = 0; i < 7; i++) {
    const iso = shiftIsoDate(date, i - 6);
    const parsed = parseLocalIsoDate(iso);
    const weekday = parsed ? WEEKDAY_RU[parsed.getDay()] : '';
    rows.push(
      `<tr><td>${escapeHtml(iso)}</td><td>${escapeHtml(weekday)}</td><td>${finiteInt(weekKcal[i])}</td><td>${finiteInt(weekProtein[i])}</td></tr>`,
    );
  }

  return [
    '<!DOCTYPE html>',
    '<html lang="ru">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>Сводка недели</title>',
    '<style>',
    'body{font-family:"Segoe UI",Arial,sans-serif;color:#0b1220;background:#ffffff;margin:24px;font-size:13px}',
    'h1{font-size:22px;margin:0 0 4px}',
    '.meta{color:#475569;margin:0 0 16px}',
    '.kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 18px}',
    '.kpi{border:1px solid #cbd5e1;border-radius:6px;padding:10px 12px;background:#f8fafc}',
    '.kpi span{display:block;color:#475569;font-size:11px;text-transform:uppercase;letter-spacing:.04em}',
    '.kpi strong{display:block;margin-top:4px;font-size:18px}',
    'table{width:100%;border-collapse:collapse}',
    'th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;font-size:12px}',
    'th{background:#f1f5f9}',
    'h2{font-size:15px;margin:0 0 8px}',
    '@media print{body{margin:12mm}}',
    '</style>',
    '</head>',
    '<body>',
    '<h1>Сводка недели</h1>',
    `<p class="meta">Дата: ${escapeHtml(date)}${name ? ` · Атлет: ${escapeHtml(name)}` : ''}</p>`,
    '<section class="kpis">',
    `<div class="kpi"><span>Калории сегодня</span><strong>${kcalToday} ккал</strong></div>`,
    `<div class="kpi"><span>Белок сегодня</span><strong>${proteinToday} г</strong></div>`,
    `<div class="kpi"><span>Вода сегодня</span><strong>${escapeHtml(waterText)}</strong></div>`,
    `<div class="kpi"><span>Тренировки за неделю</span><strong>${weekSessions}</strong></div>`,
    `<div class="kpi"><span>Объём недели</span><strong>${weekVolumeKg} кг</strong></div>`,
    `<div class="kpi"><span>Приверженность, 7 дней</span><strong>${adherence}%</strong></div>`,
    '</section>',
    '<h2>Дни недели</h2>',
    '<table>',
    '<thead><tr><th>Дата</th><th>День</th><th>Калории, ккал</th><th>Белок, г</th></tr></thead>',
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

/**
 * Печать «Сводки недели»: снимок домашнего пульта → HTML-документ (RU,
 * инлайн-стили) → системный диалог печати Windows (`desktopPrintHtml`).
 */
export async function printWeeklyReport(): Promise<DesktopExportResult> {
  try {
    const { loadDesktopHomeData } = await import('../../core/desktop-home-data');
    const html = buildWeeklyReportHtml(loadDesktopHomeData());
    const res = await desktopPrintHtml(html);
    if (res && res.printed === true) return { ok: true };
    if (res && res.canceled === true) return { ok: false, cancelled: true };
    const error = typeof res?.error === 'string' && res.error.trim() ? res.error.trim().slice(0, 400) : 'print-failed';
    return { ok: false, error };
  } catch (error) {
    return { ok: false, error: errorText(error) || 'print-failed' };
  }
}
