/**
 * labs-report.engine.ts — L9 «Отчёт по анализам» раздела «Анализы» студии
 * «Здоровье» (Training Ledger v2, волна 23 / HS-2).
 *
 * Собирает отчёт по последним значениям маркеров (`labs_log`): группировка — по
 * существующим панелям `labs-panels.engine` (+ «Прочие маркеры»), флаги — те же,
 * что в L4/L8 (`resolveLabFlag`: interpretLabs / бланк / getLabNorm), диапазоны —
 * из бланка лаборатории или справочника норм приложения (`getLabNorm`, UCUM_MAP
 * + женский слой) через `formatRange`; своих порогов модуль не вводит.
 *
 * Форматы: автономный HTML для печати/PDF (`renderLabsReportHtml`: без внешних
 * ресурсов, светлая/тёмная тема по `prefers-color-scheme`, печать — белый фон,
 * экранирование всех строк), CSV (`labsReportToCsv`: запятая, CRLF, RFC-4180
 * экранирование — как в `health-timeline.engine`/`diagnostic-studio-report`) и
 * обычный текст (`labsReportToText`) для копирования/фолбэка печати.
 * Чистый модуль без React/localStorage.
 */
import type { LabPoint } from '../../core/types';
import { ucumInfo } from '../../core/constants';
import { ruForm } from '../ru-plural';
import { formatRange } from './lab-reference-conflict';
import { getLabNorm } from '../lab-norms.engine';
import { LAB_PANEL_DEFS, panelForCode } from './labs-panels.engine';
import { latestLabPointMap, resolveLabFlag, type ResolvedLabFlag } from './labs-compare.engine';

export type LabsReportFlag = ResolvedLabFlag;

export interface LabsReportMarker {
  code: string;
  name: string;
  value: number;
  unit: string;
  date: string;
  flag: LabsReportFlag;
  range?: string;
}

export interface LabsReportPanel {
  id: string;
  label: string;
  markers: LabsReportMarker[];
}

export interface LabsReportPatient {
  sex?: 'male' | 'female';
  age?: number;
}

export interface LabsReport {
  generatedAt: string;
  patient: LabsReportPatient;
  totalMarkers: number;
  panels: LabsReportPanel[];
  outOfRange: number;
  sourcesNote: string;
}

export interface LabsReportProfile {
  age?: number | null;
  sex?: 'male' | 'female' | null;
}

export const LABS_REPORT_SCHEMA = 'he.labs.report.v1' as const;

export const LABS_REPORT_SOURCES_NOTE =
  'Нормы и диапазоны: справочник приложения UCUM_MAP и женские границы (getLabNorm), при наличии — референс бланка лаборатории; пресеты лабораторий — LAB_REFERENCE_PRESETS. Справочные материалы — BloodStackMacro; клинические шкалы — ClinicalRiskScores (PMID/DOI в CLINICAL_RISK_SOURCES). Порогов сверх справочников отчёт не вводит.';

export const LABS_REPORT_DISCLAIMER =
  'Отчёт сформирован по вашим данным в приложении и не является диагнозом, назначением или заменой врача. Интерпретацию результатов даёт врач с учётом анамнеза, осмотра и других исследований.';

export const LABS_REPORT_FLAG_LABELS: Record<LabsReportFlag, string> = {
  low: 'ниже нормы',
  normal: 'в норме',
  high: 'выше нормы',
  critical_high: 'критически высоко',
  unknown: 'норма не определена',
};

const OTHER_PANEL_ID = 'other';
const OTHER_PANEL_LABEL = 'Прочие маркеры';

const FLAG_RANK: Record<LabsReportFlag, number> = {
  critical_high: 0,
  high: 1,
  low: 1,
  normal: 2,
  unknown: 3,
};

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function isoDateOf(raw: unknown): string {
  const s = String(raw ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

/** Диапазон маркера: бланк лаборатории (как E7) или справочник норм приложения. */
function rangeTextFor(point: LabPoint, code: string, sex?: 'male' | 'female'): string | undefined {
  const rlRaw = point.refLow;
  const rhRaw = point.refHigh;
  const rl = rlRaw != null && Number.isFinite(Number(rlRaw)) ? Number(rlRaw) : undefined;
  const rh = rhRaw != null && Number.isFinite(Number(rhRaw)) ? Number(rhRaw) : undefined;
  const hasLow = rl !== undefined && !(rl === 0 && rh === undefined);
  const hasHigh = rh !== undefined && !(rh === 0 && rl === undefined);
  if (hasLow || hasHigh) {
    if (!(hasLow && hasHigh && rl! >= rh!)) {
      return formatRange(hasLow ? rl : undefined, hasHigh ? rh : undefined);
    }
  }
  const norm = getLabNorm(code, sex);
  if (!norm) return undefined;
  return formatRange(norm.lln, norm.uln);
}

function normalizeSex(raw: unknown): 'male' | 'female' | undefined {
  if (raw === 'female') return 'female';
  if (raw === 'male') return 'male';
  return undefined;
}

function normalizeAge(raw: unknown): number | undefined {
  const n = Number(raw);
  if (raw == null || !Number.isFinite(n) || n <= 0 || n >= 130) return undefined;
  return Math.round(n);
}

/**
 * Структура отчёта по последним значениям маркеров (по одному значению на код).
 * Архивные записи и нечисловые значения игнорируются; группы — 12 панелей
 * `LAB_PANEL_DEFS` + «Прочие маркеры». Порядок панелей — как в `LAB_PANEL_DEFS`.
 */
export function buildLabsReport(
  labs: LabPoint[] | null | undefined,
  profile?: LabsReportProfile | null,
  now: Date = new Date(),
): LabsReport {
  const sex = normalizeSex(profile?.sex);
  const age = normalizeAge(profile?.age);
  const latest = latestLabPointMap(Array.isArray(labs) ? labs : []);

  const byPanel = new Map<string, LabsReportMarker[]>();
  let outOfRange = 0;

  for (const [code, point] of latest) {
    const flag = resolveLabFlag(point, sex);
    const info = ucumInfo(code);
    const name = info?.name || String(point.name ?? '').trim() || code;
    const unit = String(point.unit ?? '').trim() || info?.prefUnit || '';
    const range = rangeTextFor(point, code, sex);
    const marker: LabsReportMarker = {
      code,
      name,
      value: Number(point.value),
      unit,
      date: isoDateOf(point.date),
      flag,
      ...(range ? { range } : {}),
    };
    if (flag === 'low' || flag === 'high' || flag === 'critical_high') outOfRange += 1;
    const panelId = panelForCode(code) ?? OTHER_PANEL_ID;
    const list = byPanel.get(panelId);
    if (list) list.push(marker);
    else byPanel.set(panelId, [marker]);
  }

  const sortMarkers = (list: LabsReportMarker[]): LabsReportMarker[] =>
    list.sort(
      (a, b) =>
        FLAG_RANK[a.flag] - FLAG_RANK[b.flag] || a.name.localeCompare(b.name, 'ru') || a.code.localeCompare(b.code),
    );

  const panels: LabsReportPanel[] = [];
  for (const def of LAB_PANEL_DEFS) {
    const list = byPanel.get(def.id);
    if (!list || list.length === 0) continue;
    panels.push({ id: def.id, label: def.label, markers: sortMarkers(list) });
  }
  const other = byPanel.get(OTHER_PANEL_ID);
  if (other && other.length > 0) {
    panels.push({ id: OTHER_PANEL_ID, label: OTHER_PANEL_LABEL, markers: sortMarkers(other) });
  }

  const patient: LabsReportPatient = {};
  if (sex) patient.sex = sex;
  if (age !== undefined) patient.age = age;

  return {
    generatedAt: now.toISOString(),
    patient,
    totalMarkers: latest.size,
    panels,
    outOfRange,
    sourcesNote: LABS_REPORT_SOURCES_NOTE,
  };
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const AGE_FORMS = ['год', 'года', 'лет'] as const;

function sexText(sex: 'male' | 'female' | undefined): string {
  if (sex === 'male') return 'мужской';
  if (sex === 'female') return 'женский';
  return 'не указан';
}

function patientText(patient: LabsReportPatient): string {
  const ageTxt = patient.age != null ? `${patient.age} ${ruForm(patient.age, AGE_FORMS)}` : 'не указан';
  return `пол: ${sexText(patient.sex)} · возраст: ${ageTxt}`;
}

const LABS_REPORT_CSS = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
html,body{background:#f6f7f9;color:#101828}
body{margin:0;padding:24px;font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main.lr{max-width:900px;margin:0 auto;background:#fff;border:1px solid #d0d5dd;border-radius:14px;padding:24px}
.lr h1{font-size:22px;line-height:1.2;margin:0 0 6px;color:#101828}
.lr h2{font-size:15px;line-height:1.3;margin:18px 0 6px;padding-bottom:3px;border-bottom:1px solid #d1d5db;color:#101828;break-after:avoid}
.lr p{margin:4px 0}
.lr-meta{font-size:12px;color:#374151}
.lr-count{display:inline-block;border:1px solid #d0d5dd;border-radius:999px;padding:0 8px;font-size:11px;font-weight:500;color:#4b5563}
.lr-muted{font-size:11.5px;color:#4b5563}
.lr-empty{font-size:12px;color:#4b5563}
.lr-note{font-size:11.5px;color:#4b5563;border:1px solid #d0d5dd;border-radius:8px;padding:8px 10px;margin:8px 0;break-inside:avoid}
.lr-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:4px}
.lr-table th,.lr-table td{border:1px solid #d1d5db;padding:4px 6px;text-align:left;vertical-align:top}
.lr-table th{background:#f3f4f6;font-weight:600}
.lr-code{font-size:10.5px;color:#4b5563}
.lr-flag-critical_high{color:#991b1b;font-weight:700}
.lr-flag-high,.lr-flag-low{color:#92400e;font-weight:600}
.lr-flag-unknown{color:#4b5563}
.lr-footer{margin-top:16px;border-top:1px solid #e5e7eb;padding-top:8px}
@media print{html,body{background:#fff;color:#000}body{padding:0}main.lr{max-width:none;border:0;border-radius:0;padding:0}.lr h1,.lr h2{color:#000}.lr-note,.lr-meta,.lr-muted,.lr-empty{color:#000}tr,li,.lr-note{break-inside:avoid}@page{margin:12mm}}
@media (prefers-color-scheme:dark){html,body{background:#0b0f14;color:#e6edf3}main.lr{background:#111820;border-color:#2a3542}.lr h1,.lr h2{color:#e6edf3}.lr h2{border-color:#2a3542}.lr-meta,.lr-muted,.lr-empty,.lr-code{color:#9aa7b4}.lr-note{background:#0f1620;border-color:#2a3542;color:#c7d2dd}.lr-table th,.lr-table td{border-color:#2a3542}.lr-table th{background:#0f1620}.lr-footer{border-color:#2a3542}.lr-flag-critical_high{color:#fca5a5}.lr-flag-high,.lr-flag-low{color:#fcd34d}.lr-flag-unknown{color:#9aa7b4}}
`;

/**
 * Автономный HTML для печати/PDF: без внешних ресурсов, все строки экранированы;
 * на экране поддерживает светлую/тёмную тему браузера, на печати — белый фон.
 */
export function renderLabsReportHtml(report: LabsReport): string {
  const panelsHtml =
    report.panels.length === 0
      ? '<p class="lr-empty">Анализов нет — отчёт пуст.</p>'
      : report.panels
          .map(
            (panel) => `<section data-report-panel="${esc(panel.id)}">
<h2>${esc(panel.label)} <span class="lr-count">${esc(panel.markers.length)}</span></h2>
<table class="lr-table">
<thead><tr><th>Маркер</th><th>Значение</th><th>Ед.</th><th>Дата</th><th>Норма</th><th>Статус</th></tr></thead>
<tbody>${panel.markers
              .map(
                (m) =>
                  `<tr data-flag="${esc(m.flag)}"><td>${esc(m.name)} <span class="lr-code">${esc(m.code)}</span></td><td>${esc(
                    fmtNum(m.value),
                  )}</td><td>${esc(m.unit || '—')}</td><td>${esc(m.date || '—')}</td><td>${esc(m.range || '—')}</td><td class="lr-flag-${esc(
                    m.flag,
                  )}">${esc(LABS_REPORT_FLAG_LABELS[m.flag])}</td></tr>`,
              )
              .join('')}</tbody>
</table>
</section>`,
          )
          .join('\n');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Отчёт по анализам — ${esc(report.generatedAt.slice(0, 10))}</title>
<style>${LABS_REPORT_CSS}</style>
</head>
<body>
<main class="lr" data-labs-report="${esc(LABS_REPORT_SCHEMA)}">
<header>
<h1>Отчёт по анализам</h1>
<p class="lr-meta">Сформировано: ${esc(report.generatedAt)} · ${esc(patientText(report.patient))} · маркеров: ${esc(
    report.totalMarkers,
  )} · вне нормы: ${esc(report.outOfRange)}</p>
</header>
<p class="lr-note">${esc(LABS_REPORT_DISCLAIMER)}</p>
${panelsHtml}
<footer class="lr-footer">
<p class="lr-note">${esc(report.sourcesNote)}</p>
<p class="lr-muted">BodyBuildHealth · сформировано ${esc(report.generatedAt)} · офлайн, без внешних ресурсов</p>
</footer>
</main>
</body>
</html>`;
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV отчёта: запятая, CRLF, RFC-4180-экранирование кавычек/переносов
 * (как в `health-timeline.engine` / `diagnostic-studio-report`). BOM добавляет
 * `saveTextFileApk` при сохранении файла.
 */
export function labsReportToCsv(report: LabsReport): string {
  const rows: Array<Array<string | number>> = [
    ['Панель', 'Код', 'Маркер', 'Значение', 'Единица', 'Дата', 'Норма', 'Статус'],
  ];
  for (const panel of report.panels) {
    for (const m of panel.markers) {
      rows.push([panel.label, m.code, m.name, m.value, m.unit, m.date, m.range ?? '', LABS_REPORT_FLAG_LABELS[m.flag]]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/** Текстовая версия отчёта для копирования и фолбэка печати (без HTML-разметки). */
export function labsReportToText(report: LabsReport): string {
  const lines: string[] = [];
  lines.push(`ОТЧЁТ ПО АНАЛИЗАМ — ${report.generatedAt.slice(0, 10)}`);
  lines.push(patientText(report.patient));
  lines.push(`Маркеров: ${report.totalMarkers} · вне нормы: ${report.outOfRange} · панелей: ${report.panels.length}`);
  lines.push('');
  if (report.panels.length === 0) {
    lines.push('— анализов нет');
  } else {
    for (const panel of report.panels) {
      lines.push(`## ${panel.label}`);
      for (const m of panel.markers) {
        const val = `${fmtNum(m.value)}${m.unit ? ` ${m.unit}` : ''}`;
        lines.push(
          `- ${m.name} (${m.code}): ${val} · ${m.date || 'дата —'} · норма ${m.range || '—'} · ${
            LABS_REPORT_FLAG_LABELS[m.flag]
          }`,
        );
      }
      lines.push('');
    }
  }
  lines.push(report.sourcesNote);
  lines.push(LABS_REPORT_DISCLAIMER);
  return lines.join('\n');
}
