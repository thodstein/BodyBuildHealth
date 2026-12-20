/**
 * diary-pdf-export.ts — генерация HTML для PDF экспорта всех дневников
 * Вынесено в отдельный файл для избежания проблем с парсингом больших template literals в TS
 */

import { parseLocalIsoDate } from '../../../core/local-date';
import {
  getProfileUnits,
  heightInputUnitLabel,
  lengthToDisplay,
  normalizeProfileUnits,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from './diary-units';

/** Дата записи дневника — календарная (локальная), без UTC-разбора `new Date('YYYY-MM-DD')`. */
function parseDiaryEntryDate(raw: unknown): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw ?? ''));
  return m ? parseLocalIsoDate(m[1]) : null;
}

export interface DiaryPdfData {
  sleepEntries: any[];
  bpEntries: any[];
  weights: any[];
  injectionEntries: any[];
  healthEntries: any[];
  cardioLog: any[];
  sleepArchive?: any[];
  weightArchive?: any[];
  injectionArchive?: any[];
  healthArchive?: any[];
  bpArchive?: any[];
  cardioArchive?: any[];
  /** Единицы отображения; по умолчанию — текущие единицы профиля. */
  units?: ProfileUnits;
}

function esc(v: unknown): string {
  return String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c,
  );
}

function table(title: string, headers: string[], rowsArr: string[][]): string {
  if (!rowsArr.length) return '';
  return (
    '<h2>' +
    esc(title) +
    '</h2><table><tr>' +
    headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
    '</tr>' +
    rowsArr.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
    '</table>'
  );
}

function sortedDesc(arr: any[]): any[] {
  return [...arr].sort((a, b) => b.date.localeCompare(a.date));
}

function trend(arr: any[]): string {
  if (arr.length < 2) return '—';
  const sorted = [...arr].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0].value;
  const last = sorted[sorted.length - 1].value;
  const diff = last - first;
  const pct = first !== 0 ? Math.round((diff / Math.abs(first)) * 100) : 0;
  return diff > 0 ? '▲ +' + pct + '%' : diff < 0 ? '▼ ' + pct + '%' : '—';
}

/** Генерация HTML для PDF экспорта всех дневников */
export function buildDiariesExportHtml(data: any): string {
  const rawUnits = data?.units;
  const units: ProfileUnits =
    rawUnits === 'metric' || rawUnits === 'imperial' ? normalizeProfileUnits(rawUnits) : getProfileUnits();
  const sleepEntries = Array.isArray(data.sleepEntries) ? data.sleepEntries : [];
  const bpEntries = Array.isArray(data.bpEntries) ? data.bpEntries : [];
  const weights = Array.isArray(data.weights) ? data.weights : [];
  const injectionEntries = Array.isArray(data.injectionEntries) ? data.injectionEntries : [];
  const healthEntries = Array.isArray(data.healthEntries) ? data.healthEntries : [];
  const cardioLog = Array.isArray(data.cardioLog) ? data.cardioLog : [];
  const sleepArchive = Array.isArray(data.sleepArchive) ? data.sleepArchive : [];
  const weightArchive = Array.isArray(data.weightArchive) ? data.weightArchive : [];
  const injectionArchive = Array.isArray(data.injectionArchive) ? data.injectionArchive : [];
  const healthArchive = Array.isArray(data.healthArchive) ? data.healthArchive : [];
  const bpArchive = Array.isArray(data.bpArchive) ? data.bpArchive : [];
  const cardioArchive = Array.isArray(data.cardioArchive) ? data.cardioArchive : [];

  const withArchive = (live: any[], archive: any[]): { entry: any; archived: boolean }[] =>
    [...live.map((entry) => ({ entry, archived: false })), ...archive.map((entry) => ({ entry, archived: true }))].sort(
      (a, b) => String(b.entry?.date ?? '').localeCompare(String(a.entry?.date ?? '')),
    );

  const liveCount =
    sleepEntries.length +
    bpEntries.length +
    weights.length +
    injectionEntries.length +
    healthEntries.length +
    cardioLog.length;
  const totalEntries =
    liveCount +
    sleepArchive.length +
    weightArchive.length +
    injectionArchive.length +
    healthArchive.length +
    bpArchive.length +
    cardioArchive.length;
  const allEntries = [
    ...sleepEntries,
    ...bpEntries,
    ...weights,
    ...injectionEntries,
    ...healthEntries,
    ...cardioLog,
    ...sleepArchive,
    ...weightArchive,
    ...injectionArchive,
    ...healthArchive,
    ...bpArchive,
    ...cardioArchive,
  ];

  let earliestDate: Date | null = null;
  for (const entry of allEntries) {
    const parsed = parseDiaryEntryDate(entry?.date);
    if (parsed && (!earliestDate || parsed.getTime() < earliestDate.getTime())) earliestDate = parsed;
  }
  const dateRange =
    totalEntries > 0
      ? (earliestDate ? earliestDate.toLocaleDateString('ru-RU') : '—') + ' — ' + new Date().toLocaleDateString('ru-RU')
      : 'нет данных';

  const sleepTrend = trend(sleepEntries.map((e: any) => ({ date: e.date, value: e.hours })));
  const weightTrend = trend(weights.map((e: any) => ({ date: e.date, value: e.weight })));
  const bpSysTrend = trend(bpEntries.map((e: any) => ({ date: e.date, value: e.systolic })));

  const html =
    '<!doctype html><html><head><meta charset="utf-8"><title>Все дневники — PDF экспорт</title>' +
    '<style>' +
    "body{font:12px 'Segoe UI',Arial,sans-serif;padding:20px;color:#111}" +
    'h1{color:#0f766e;border-bottom:2px solid #0f766e;padding-bottom:6px}' +
    'h2{color:#0f766e;margin-top:18px}' +
    'table{border-collapse:collapse;width:100%;margin:8px 0}' +
    'td,th{border:1px solid #ccc;padding:4px;text-align:left;font-size:11px}' +
    'th{background:#e6f4f1}' +
    '.meta{color:#666;font-size:11px}' +
    '.cover{page-break-after:always;text-align:center;padding:40px 20px}' +
    '.cover h1{font-size:28px;margin-bottom:8px}' +
    '.cover .subtitle{color:#666;font-size:14px;margin-bottom:24px}' +
    '.cover .stats{display:flex;justify-content:center;gap:24px;margin:24px 0;flex-wrap:wrap}' +
    '.cover .stat{background:#f0fdfa;border:1px solid #14b8a6;border-radius:8px;padding:12px 20px;min-width:120px}' +
    '.cover .stat .label{font-size:11px;color:#666;text-transform:uppercase;letter-spacing:0.5}' +
    '.cover .stat .value{font-size:20px;font-weight:700;color:#0f766e}' +
    '.trend-up{color:#22c55e}.trend-down{color:#ef4444}.trend-neutral{color:#666}' +
    '@media print{body{padding:8px}.no-print{display:none}.cover{page-break-after:always}}' +
    '</style></head><body>' +
    '<!-- COVER PAGE -->' +
    '<div class="cover">' +
    '<h1>📓 Все дневники — Экспорт</h1>' +
    '<div class="subtitle">Полный отчёт по встроенным дневникам Профиля</div>' +
    '<div class="stats">' +
    '<div class="stat"><div class="label">Всего записей</div><div class="value">' +
    totalEntries +
    '</div></div>' +
    '<div class="stat"><div class="label">Период</div><div class="value">' +
    dateRange +
    '</div></div>' +
    '<div class="stat"><div class="label">Сон</div><div class="value">' +
    trend(
      sleepEntries.map(function (e: any) {
        return { date: e.date, value: e.hours };
      }),
    ) +
    ' <span class="trend-up">' +
    trend(
      sleepEntries.map(function (e: any) {
        return { date: e.date, value: e.hours };
      }),
    ) +
    '</span></div></div>' +
    '<div class="stat"><div class="label">Вес</div><div class="value">' +
    trend(
      weights.map(function (e: any) {
        return { date: e.date, value: e.weight };
      }),
    ) +
    ' <span class="' +
    (trend(
      weights.map(function (e: any) {
        return { date: e.date, value: e.weight };
      }),
    ).startsWith('▲')
      ? 'trend-up'
      : trend(
            weights.map(function (e: any) {
              return { date: e.date, value: e.weight };
            }),
          ).startsWith('▼')
        ? 'trend-down'
        : 'trend-neutral') +
    '">' +
    trend(
      weights.map(function (e: any) {
        return { date: e.date, value: e.weight };
      }),
    ) +
    '</span></div></div>' +
    '<div class="stat"><div class="label">АД (сист.)</div><div class="value">' +
    trend(
      bpEntries.map(function (e: any) {
        return { date: e.date, value: e.systolic };
      }),
    ) +
    ' <span class="' +
    (trend(
      bpEntries.map(function (e: any) {
        return { date: e.date, value: e.systolic };
      }),
    ).startsWith('▲')
      ? 'trend-up'
      : trend(
            bpEntries.map(function (e: any) {
              return { date: e.date, value: e.systolic };
            }),
          ).startsWith('▼')
        ? 'trend-down'
        : 'trend-neutral') +
    '">' +
    trend(
      bpEntries.map(function (e: any) {
        return { date: e.date, value: e.systolic };
      }),
    ) +
    '</span></div></div>' +
    '</div>' +
    '<div class="meta" style="margin-top:24px">Сгенерировано: ' +
    new Date().toLocaleString('ru-RU') +
    ' · BodyBuildHealth</div>' +
    '</div>' +
    // DATA TABLES
    '<h1>📓 Все дневники — Детали</h1>' +
    '<p class="meta">Экспорт: ' +
    new Date().toLocaleDateString('ru-RU') +
    ' · Записей: ' +
    totalEntries +
    '</p>' +
    table(
      '💤 Сон',
      ['Дата', 'Часы', 'Качество', 'Пробуждений', 'Легли', 'Подъём', 'Заметки', 'Архив'],
      withArchive(sleepEntries, sleepArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          String(e.hours),
          String(e.quality),
          String(e.awakenings),
          e.bedtime,
          e.wakeTime,
          e.notes || '',
          archived ? 'да' : 'нет',
        ];
      }),
    ) +
    table(
      '❤️ Давление (с ЧСС)',
      ['Дата', 'Систола', 'Диастола', 'Пульс', 'Время', 'Лекарство', 'Заметки', 'Архив'],
      withArchive(bpEntries, bpArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          String(e.systolic),
          String(e.diastolic),
          String(e.hr ?? e.pulse ?? ''),
          e.timeOfDay || '',
          e.medicationTaken ? 'да' : '',
          e.notes || '',
          archived ? 'да' : 'нет',
        ];
      }),
    ) +
    table(
      '⚖️ Вес',
      [
        'Дата',
        units === 'imperial' ? `Вес (${weightUnitLabel(units)})` : 'Вес',
        'Жир %',
        units === 'imperial' ? `Мышцы (${weightUnitLabel(units)})` : 'Мышцы',
        units === 'imperial' ? `Талия (${heightInputUnitLabel(units)})` : 'Талия',
        'Заметки',
        'Архив',
      ],
      withArchive(weights, weightArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          e.weight !== undefined && e.weight !== null && Number.isFinite(Number(e.weight))
            ? String(weightToDisplay(Number(e.weight), units))
            : String(e.weight ?? ''),
          e.bodyFat !== undefined ? String(e.bodyFat) : '',
          e.muscleMass !== undefined
            ? units === 'imperial'
              ? String(weightToDisplay(Number(e.muscleMass), units))
              : String(e.muscleMass)
            : '',
          e.waistCm !== undefined
            ? units === 'imperial'
              ? String(lengthToDisplay(Number(e.waistCm), units))
              : String(e.waistCm)
            : '',
          e.notes || '',
          archived ? 'да' : 'нет',
        ];
      }),
    ) +
    table(
      '💉 Инъекции',
      ['Дата', 'Препарат', 'Доза', 'Зона', 'Сторона', 'Боль', 'PIP', 'Заметки', 'Архив'],
      withArchive(injectionEntries, injectionArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          e.substance,
          e.dose,
          e.zone || '',
          e.side || '',
          String(e.painLevel ?? ''),
          String(e.pipLevel ?? ''),
          e.notes || '',
          archived ? 'да' : 'нет',
        ];
      }),
    ) +
    table(
      '🩺 Здоровье',
      ['Дата', 'Боль', 'Симптомы', 'Нейро', 'Акне', 'Гемат', 'Заметки', 'Архив'],
      withArchive(healthEntries, healthArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          e.pain && e.pain.totalScore > 0 ? String(e.pain.totalScore) + '/70' : '',
          Array.isArray(e.symptoms) ? String(e.symptoms.length) : '0',
          e.neuro && e.neuro.totalScore > 0 ? String(e.neuro.totalScore) + '/10' : '',
          e.acne && e.acne.totalScore > 0 ? String(e.acne.totalScore) + '/12' : '',
          e.hemato && e.hemato.totalScore > 0 ? String(e.hemato.totalScore) + '/8' : '',
          e.notes || '',
          archived ? 'да' : 'нет',
        ];
      }),
    ) +
    table(
      '🏃 Кардио',
      ['Дата', 'Тип', 'Минуты', 'ЧСС', 'RPE', 'Статус', 'Заметки', 'Архив'],
      withArchive(cardioLog, cardioArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          String(e.type).toUpperCase(),
          String(e.durationMin),
          e.avgHr != null ? String(e.avgHr) : '',
          e.rpe != null ? String(e.rpe) : '',
          e.completed ? 'выполнена' : 'пропущена',
          e.notes || '',
          archived ? 'да' : 'нет',
        ];
      }),
    ) +
    '</body></html>';

  return html;
}
