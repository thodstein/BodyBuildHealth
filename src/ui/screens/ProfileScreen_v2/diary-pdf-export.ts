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

/** Язык PDF-экспорта дневников; по умолчанию 'ru' (RU-вывод не меняется). */
export type DiaryPdfLocale = 'ru' | 'en';

/** Генерация HTML для PDF экспорта всех дневников */
export function buildDiariesExportHtml(data: any, options?: { locale?: DiaryPdfLocale }): string {
  const rawLocale = options?.locale ?? data?.locale;
  const locale: DiaryPdfLocale = rawLocale === 'en' ? 'en' : 'ru';
  const en = locale === 'en';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const localeTag = en ? 'en-US' : 'ru-RU';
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
      ? (earliestDate ? earliestDate.toLocaleDateString(localeTag) : '—') +
        ' — ' +
        new Date().toLocaleDateString(localeTag)
      : t('нет данных', 'no data');

  const sleepTrend = trend(sleepEntries.map((e: any) => ({ date: e.date, value: e.hours })));
  const weightTrend = trend(weights.map((e: any) => ({ date: e.date, value: e.weight })));
  const bpSysTrend = trend(bpEntries.map((e: any) => ({ date: e.date, value: e.systolic })));

  const html =
    '<!doctype html><html><head><meta charset="utf-8"><title>' +
    t('Все дневники — PDF экспорт', 'All diaries — PDF export') +
    '</title>' +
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
    `<h1>${t('📓 Все дневники — Экспорт', '📓 All diaries — Export')}</h1>` +
    `<div class="subtitle">${t('Полный отчёт по встроенным дневникам Профиля', 'Full report of the built-in Profile diaries')}</div>` +
    '<div class="stats">' +
    `<div class="stat"><div class="label">${t('Всего записей', 'Total entries')}</div><div class="value">` +
    totalEntries +
    '</div></div>' +
    `<div class="stat"><div class="label">${t('Период', 'Period')}</div><div class="value">` +
    dateRange +
    '</div></div>' +
    `<div class="stat"><div class="label">${t('Сон', 'Sleep')}</div><div class="value">` +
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
    `<div class="stat"><div class="label">${t('Вес', 'Weight')}</div><div class="value">` +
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
    `<div class="stat"><div class="label">${t('АД (сист.)', 'BP (syst.)')}</div><div class="value">` +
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
    '<div class="meta" style="margin-top:24px">' +
    t('Сгенерировано: ', 'Generated: ') +
    new Date().toLocaleString(localeTag) +
    ' · BodyBuildHealth</div>' +
    '</div>' +
    // DATA TABLES
    `<h1>${t('📓 Все дневники — Детали', '📓 All diaries — Details')}</h1>` +
    `<p class="meta">${t('Экспорт: ', 'Export: ')}` +
    new Date().toLocaleDateString(localeTag) +
    t(' · Записей: ', ' · Entries: ') +
    totalEntries +
    '</p>' +
    table(
      t('💤 Сон', '💤 Sleep'),
      [
        t('Дата', 'Date'),
        t('Часы', 'Hours'),
        t('Качество', 'Quality'),
        t('Пробуждений', 'Awakenings'),
        t('Легли', 'Bedtime'),
        t('Подъём', 'Wake time'),
        t('Заметки', 'Notes'),
        t('Архив', 'Archive'),
      ],
      withArchive(sleepEntries, sleepArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          String(e.hours),
          String(e.quality),
          String(e.awakenings),
          e.bedtime,
          e.wakeTime,
          e.notes || '',
          archived ? t('да', 'yes') : t('нет', 'no'),
        ];
      }),
    ) +
    table(
      t('❤️ Давление (с ЧСС)', '❤️ Blood pressure (with HR)'),
      [
        t('Дата', 'Date'),
        t('Систола', 'Systolic'),
        t('Диастола', 'Diastolic'),
        t('Пульс', 'Pulse'),
        t('Время', 'Time'),
        t('Лекарство', 'Medication'),
        t('Заметки', 'Notes'),
        t('Архив', 'Archive'),
      ],
      withArchive(bpEntries, bpArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          String(e.systolic),
          String(e.diastolic),
          String(e.hr ?? e.pulse ?? ''),
          e.timeOfDay || '',
          e.medicationTaken ? t('да', 'yes') : '',
          e.notes || '',
          archived ? t('да', 'yes') : t('нет', 'no'),
        ];
      }),
    ) +
    table(
      t('⚖️ Вес', '⚖️ Weight'),
      [
        t('Дата', 'Date'),
        units === 'imperial' ? `${t('Вес', 'Weight')} (${weightUnitLabel(units)})` : t('Вес', 'Weight'),
        t('Жир %', 'Fat %'),
        units === 'imperial' ? `${t('Мышцы', 'Muscle')} (${weightUnitLabel(units)})` : t('Мышцы', 'Muscle'),
        units === 'imperial'
          ? `${t('Талия', 'Waist')} (${en ? 'in' : heightInputUnitLabel(units)})`
          : t('Талия', 'Waist'),
        t('Заметки', 'Notes'),
        t('Архив', 'Archive'),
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
          archived ? t('да', 'yes') : t('нет', 'no'),
        ];
      }),
    ) +
    table(
      t('💉 Инъекции', '💉 Injections'),
      [
        t('Дата', 'Date'),
        t('Препарат', 'Substance'),
        t('Доза', 'Dose'),
        t('Зона', 'Site'),
        t('Сторона', 'Side'),
        t('Боль', 'Pain'),
        'PIP',
        t('Заметки', 'Notes'),
        t('Архив', 'Archive'),
      ],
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
          archived ? t('да', 'yes') : t('нет', 'no'),
        ];
      }),
    ) +
    table(
      t('🩺 Здоровье', '🩺 Health'),
      [
        t('Дата', 'Date'),
        t('Боль', 'Pain'),
        t('Симптомы', 'Symptoms'),
        t('Нейро', 'Neuro'),
        t('Акне', 'Acne'),
        t('Гемат', 'Hemato'),
        t('Заметки', 'Notes'),
        t('Архив', 'Archive'),
      ],
      withArchive(healthEntries, healthArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          e.pain && e.pain.totalScore > 0 ? String(e.pain.totalScore) + '/70' : '',
          Array.isArray(e.symptoms) ? String(e.symptoms.length) : '0',
          e.neuro && e.neuro.totalScore > 0 ? String(e.neuro.totalScore) + '/10' : '',
          e.acne && e.acne.totalScore > 0 ? String(e.acne.totalScore) + '/12' : '',
          e.hemato && e.hemato.totalScore > 0 ? String(e.hemato.totalScore) + '/8' : '',
          e.notes || '',
          archived ? t('да', 'yes') : t('нет', 'no'),
        ];
      }),
    ) +
    table(
      t('🏃 Кардио', '🏃 Cardio'),
      [
        t('Дата', 'Date'),
        t('Тип', 'Type'),
        t('Минуты', 'Minutes'),
        t('ЧСС', 'HR'),
        'RPE',
        t('Статус', 'Status'),
        t('Заметки', 'Notes'),
        t('Архив', 'Archive'),
      ],
      withArchive(cardioLog, cardioArchive).map(function ({ entry: e, archived }) {
        return [
          e.date,
          String(e.type).toUpperCase(),
          String(e.durationMin),
          e.avgHr != null ? String(e.avgHr) : '',
          e.rpe != null ? String(e.rpe) : '',
          e.completed ? t('выполнена', 'completed') : t('пропущена', 'skipped'),
          e.notes || '',
          archived ? t('да', 'yes') : t('нет', 'no'),
        ];
      }),
    ) +
    '</body></html>';

  return html;
}
