/**
 * CoachReportSheet — отчёт по атлету за период внутри профиля.
 *
 * Открывается по кнопке и НЕ читает базу заранее: тренер может годами не
 * открывать отчёты, а карточки должны рисоваться быстро. Здесь — ленивый
 * `loadDb()` и чтение только при открытии.
 *
 * Наружу (в файл/печать/буфер) уходит то же, что видно на экране: текст и HTML
 * из `coach-report.engine`. Никаких «красивых» оценок формы и прогнозов.
 * Ошибка чтения базы — честная ошибка с кнопкой «Повторить», а не пустой отчёт.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { NativeIcon } from '../../native/NativeIcons';
import { colors, withAlpha } from './ui';
import { loadDb } from '../../../core/lazy-db';
import { toPhysicalKey } from '../../../core/data-space';
import {
  buildCoachReport,
  buildCoachReportCsv,
  buildCoachReportHtml,
  buildCoachReportText,
  readReportSessions,
  type CoachReport,
  type ReportPeriod,
  type ReportSession,
} from '../../../engines/coach/coach-report.engine';
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../../core/local-date';
import { formatIsoDateRu, reportDaySpan } from '../../../engines/comprehensive-report-html';
import { isNativeApp } from '../../../core/app-platform';
import { coachLocalDayOf, type CoachAthlete } from '../../../engines/coach/coach-mode.engine';
import type { CoachNote } from '../../../engines/coach/coach-notes.engine';
import type { CoachLogEntry } from '../../../engines/coach/coach-athlete-log.engine';
import { formatProfileDate, pick, tr, useLocale, type Locale } from './profile-i18n';

const ACCENT = colors.primary;

export type CoachReportPeriodKind = '7d' | '30d' | '90d' | 'custom';

const PERIOD_PRESETS: { kind: CoachReportPeriodKind; label: string }[] = [
  { kind: '7d', label: '7 дней' },
  { kind: '30d', label: '30 дней' },
  { kind: '90d', label: '90 дней' },
  { kind: 'custom', label: 'Свой период' },
];

interface CoachReportSheetProps {
  athlete: CoachAthlete;
  spaceId: string;
  notes: readonly CoachNote[];
  coachLog: readonly CoachLogEntry[];
  adherenceLine?: string | null;
  onClose: () => void;
}

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
  borderRadius: 16,
  padding: 14,
};

const btn = (kind: 'primary' | 'ghost'): React.CSSProperties => ({
  appearance: 'none',
  border: kind === 'primary' ? 'none' : '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background: kind === 'primary' ? ACCENT : 'var(--surface-2, rgba(255,255,255,0.05))',
  color: kind === 'primary' ? 'var(--accent-contrast, #04222a)' : '#fff',
  borderRadius: 10,
  padding: '8px 12px',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
  minHeight: 44,
});

const dateInputStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
  borderRadius: 10,
  padding: '9px 11px',
  color: 'var(--ink, #fff)',
  // 16px — порог iOS: меньший шрифт в поле включает авто-зум страницы.
  fontSize: 16,
  minHeight: 44,
  boxSizing: 'border-box',
};

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readWeights(spaceId: string): { date: string; kg: number }[] {
  const storage = ls();
  if (!storage) return [];
  const out: { date: string; kg: number }[] = [];
  const seen = new Set<string>();
  // Живой лог и архив: период старше 365 дней не должен показывать пустой вес.
  for (const key of ['he_weight_log', 'he_weight_log_archive']) {
    let raw: string | null = null;
    try {
      raw = storage.getItem(toPhysicalKey(spaceId, key));
    } catch {
      continue;
    }
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) continue;
      for (const row of parsed) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Record<string, unknown>;
        const date = typeof r.date === 'string' ? r.date.slice(0, 10) : '';
        const kg = typeof r.weight === 'number' ? r.weight : Number(r.weight);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(kg) || kg <= 0) continue;
        // Живой лог идёт первым и имеет приоритет при совпадении даты.
        if (seen.has(date)) continue;
        seen.add(date);
        out.push({ date, kg });
      }
    } catch {
      /* битый ключ — пропускаем */
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const COACH_REPORT_XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type XlsxCellValue = string | number;
const XLSX_FORMULA_TRIGGER = /^[=+\-@\t\r\n]/;
const XLSX_NUMERIC_LIKE = /^[+-]?\d+(?:[.,]\d+)?(?:\s*%|\s+[a-zA-Zа-яА-ЯёЁ/]+)?$/u;

/**
 * Ячейка настоящего XLSX: SheetJS пишет строки как shared strings (t='s'), а не
 * как формулы, поэтому апостроф не добавляем — в Excel он стал бы видимым
 * символом. Числа остаются числами, остальные значения — плоскими строками.
 */
function plainXlsxCell(value: unknown): XlsxCellValue {
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (value === null || value === undefined) return '';
  return String(value);
}

function escapeHtmlCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Ячейка резервной HTML-XLS-таблицы: экранируем разметку и гасим формульный
 * префикс апострофом только у текста, который не выглядит числом
 * ('-5'/'+5' остаются текстом без лишнего апострофа).
 */
function safeHtmlXlsCell(value: unknown): string {
  const plain = plainXlsxCell(value);
  if (typeof plain === 'string' && XLSX_FORMULA_TRIGGER.test(plain) && !XLSX_NUMERIC_LIKE.test(plain)) {
    return `'${escapeHtmlCell(plain)}`;
  }
  return escapeHtmlCell(plain);
}

const numRu = (n: number): string => String(n).replace('.', ',');

/** Разбор строки выполнения недели (`выполнение: 2 из 3 за неделю, 67%`) в план/факт/процент. */
function parseAdherenceSummary(
  line: string | null | undefined,
): { planned: number; done: number; percent: number | null } | null {
  const raw = String(line ?? '');
  const m = /выполнение:\s*(\d+)\s+из\s+(\d+)/.exec(raw);
  if (!m) return null;
  const done = Number(m[1]);
  const planned = Number(m[2]);
  if (!Number.isFinite(done) || !Number.isFinite(planned)) return null;
  const pct = /(\d+)\s*%/.exec(raw);
  const percent = pct ? Number(pct[1]) : null;
  return { planned, done, percent: percent != null && Number.isFinite(percent) ? percent : null };
}

function buildCoachSummaryRows(report: CoachReport, locale: 'ru' | 'en' = 'ru'): unknown[][] {
  const en = locale === 'en';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const rows: unknown[][] = [
    [t('Показатель', 'Metric'), t('Значение', 'Value')],
    [t('Атлет', 'Athlete'), report.athlete.name || '—'],
    [t('Период', 'Period'), report.period.label],
    [t('Начало периода', 'Period start'), report.period.from],
    [t('Конец периода', 'Period end'), report.period.to],
  ];
  if (report.athlete.direction) rows.push([t('Направление', 'Direction'), report.athlete.direction]);
  if (report.athlete.goal) rows.push([t('Цель', 'Goal'), report.athlete.goal]);
  if (report.athlete.group) rows.push([t('Группа', 'Group'), report.athlete.group]);
  rows.push([t('Выполнение', 'Adherence'), report.adherenceLine || '—']);
  const adherence = parseAdherenceSummary(report.adherenceLine);
  if (adherence) {
    rows.push([t('План, тренировок', 'Planned workouts'), adherence.planned]);
    rows.push([t('Сделано, тренировок', 'Done workouts'), adherence.done]);
    if (adherence.percent != null) rows.push([t('Процент выполнения, %', 'Completion percent, %'), adherence.percent]);
  }
  rows.push([t('Сформирован', 'Generated'), report.generatedAt || '—']);
  return rows;
}

function buildCoachMetricsRows(
  report: CoachReport,
  weights: readonly { date: string; kg: number }[],
  locale: 'ru' | 'en' = 'ru',
): unknown[][] {
  const en = locale === 'en';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const fmt = (n: number): string => (en ? String(n) : numRu(n));
  const rows: unknown[][] = [
    [
      t('Раздел', 'Section'),
      t('Показатель', 'Metric'),
      t('Значение', 'Value'),
      t('Дата', 'Date'),
      t('Примечание', 'Note'),
    ],
  ];
  rows.push([t('Итоги', 'Summary'), t('Тренировок', 'Workouts'), report.sessions, '', '']);
  rows.push([t('Итоги', 'Summary'), t('Дней с тренировками', 'Training days'), report.trainingDays, '', '']);
  rows.push([t('Итоги', 'Summary'), t('Тоннаж, кг', 'Tonnage, kg'), report.tonnage, '', '']);
  if (report.weight.count) {
    const f = report.weight.first!;
    const l = report.weight.last!;
    rows.push([t('Вес', 'Weight'), t('Начало периода', 'Period start'), f.kg, f.date, '']);
    rows.push([t('Вес', 'Weight'), t('Конец периода', 'Period end'), l.kg, l.date, '']);
    if (report.weight.changeKg != null)
      rows.push([t('Вес', 'Weight'), t('Изменение, кг', 'Change, kg'), report.weight.changeKg, '', '']);
  }
  // Все взвешивания из readWeights (включая архив), дата + кг — сырьё для графика в Excel.
  for (const w of weights) rows.push([t('Вес', 'Weight'), t('Взвешивание', 'Weigh-in'), w.kg, w.date, '']);
  for (const e of report.exercises) {
    const best = e.best
      ? `, ${t('лучший подход', 'best set')} ${fmt(e.best.weight)} ${t('кг', 'kg')} × ${e.best.reps}`
      : '';
    rows.push([t('Упражнение', 'Exercise'), e.exercise, e.tonnage, '', `${t('подходов', 'sets')} ${e.sets}${best}`]);
  }
  for (const b of report.personalBests) {
    rows.push([
      t('Максимум по записям', 'Diary record'),
      b.exercise,
      `${fmt(b.weight)} ${t('кг', 'kg')} × ${b.reps}`,
      b.date,
      t('максимум по записям в дневнике, а не «настоящий ПМ»', 'maximum from diary records, not a true 1RM'),
    ]);
  }
  if (report.coachLogCount > 0) {
    rows.push([
      t('Журнал тренера', 'Coach log'),
      t('Записей за период', 'Entries for the period'),
      report.coachLogCount,
      '',
      '',
    ]);
  }
  for (const n of report.notes) {
    rows.push([t('Заметка тренера', 'Coach note'), n.title, n.body, (n.createdAt ?? '').slice(0, 10), '']);
  }
  return rows;
}

function buildCoachTextRows(text: string, locale: 'ru' | 'en' = 'ru'): unknown[][] {
  return [[locale === 'en' ? 'Report text' : 'Текст отчёта'], ...text.split(/\r?\n/).map((line) => [line])];
}

export interface CoachReportSheetTable {
  name: string;
  rows: unknown[][];
  widths: number[];
}

export function buildCoachReportXlsxSheets(
  report: CoachReport,
  weights: readonly { date: string; kg: number }[],
  text: string,
  locale: 'ru' | 'en' = 'ru',
): CoachReportSheetTable[] {
  const en = locale === 'en';
  return [
    { name: en ? 'Summary' : 'Сводка', rows: buildCoachSummaryRows(report, locale), widths: [28, 90] },
    {
      name: en ? 'Metrics' : 'Метрики',
      rows: buildCoachMetricsRows(report, weights, locale),
      widths: [24, 28, 18, 14, 44],
    },
    { name: en ? 'Text' : 'Текст', rows: buildCoachTextRows(text, locale), widths: [110] },
  ];
}

/**
 * Настоящий бинарный XLSX (SheetJS): листы «Сводка», «Метрики», «Текст».
 * Строковые ячейки — плоские строки (тип `s`, без `f`), без апострофа; числа остаются числами.
 */
export async function buildCoachReportXlsxBuffer(
  report: CoachReport,
  weights: readonly { date: string; kg: number }[],
  text: string,
  locale: 'ru' | 'en' = 'ru',
): Promise<Uint8Array> {
  const XLSXNS = await import('xlsx');
  const XLSX: any = (XLSXNS as any).default || XLSXNS;
  const wb = XLSX.utils.book_new();
  for (const table of buildCoachReportXlsxSheets(report, weights, text, locale)) {
    const safeRows: XlsxCellValue[][] = table.rows.map((row) => row.map(plainXlsxCell));
    const ws = XLSX.utils.aoa_to_sheet(safeRows);
    // Строковые ячейки — только данные: никаких формул (t='s', f отсутствует).
    for (const key of Object.keys(ws)) {
      if (key.startsWith('!')) continue;
      const cell = ws[key];
      if (!cell || typeof cell !== 'object') continue;
      if (typeof cell.v === 'string') {
        cell.t = 's';
        delete cell.f;
      } else if (cell.f) {
        // Формула без строкового значения (на всякий случай): оставляем только значение.
        delete cell.f;
        cell.t = typeof cell.v === 'number' ? 'n' : 's';
      }
    }
    if (table.widths.length) ws['!cols'] = table.widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, table.name);
  }
  const out: any = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (out instanceof Uint8Array) return out;
  if (Array.isArray(out)) return new Uint8Array(out as number[]);
  if (out && typeof out.byteLength === 'number') return new Uint8Array(out as ArrayBuffer);
  if (out && typeof out.length === 'number') return new Uint8Array(out);
  throw new Error('xlsx write returned unexpected');
}

/**
 * Резервный .xls (минимальная HTML-таблица для Excel), если SheetJS или бинарная
 * запись не сработали: те же строки, все ячейки экранированы и защищены от формул.
 */
export function buildCoachReportXlsHtml(
  report: CoachReport,
  weights: readonly { date: string; kg: number }[],
  text: string,
  locale: 'ru' | 'en' = 'ru',
): string {
  const tables = buildCoachReportXlsxSheets(report, weights, text, locale)
    .map(
      ({ name, rows }) =>
        `<h3>${escapeHtmlCell(name)}</h3><table border="1" cellspacing="0" cellpadding="4">${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${safeHtmlXlsCell(cell)}</td>`).join('')}</tr>`)
          .join('')}</table>`,
    )
    .join('\n');
  const titlePrefix = locale === 'en' ? 'Report' : 'Отчёт';
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${titlePrefix}: ${escapeHtmlCell(report.athlete.name)}</title></head><body>${tables}</body></html>`;
}

interface CoachShareModule {
  saveBlobApk(filename: string, blob: Blob): Promise<import('../../../core/apk-share').ApkShareOutcome>;
  saveTextFileApk(
    filename: string,
    text: string,
    mime?: string,
  ): Promise<import('../../../core/apk-share').ApkShareOutcome>;
  shareOutcomeLabel(outcome: import('../../../core/apk-share').ApkShareOutcome): string;
}

/**
 * XLSX-экспорт отчёта: сначала бинарный .xlsx через saveBlobApk, при сбое
 * SheetJS/записи — резервный HTML-XLS (.xls) через saveTextFileApk.
 * Возвращает честную подпись для role=status (никакого «сохранено» при отказе).
 */
const SHARE_OUTCOME_EN: Record<string, string> = {
  saved: 'Saved',
  shared: 'Shared',
  copied: 'Copied',
  failed: 'Failed',
};

/** RU-подписи apk-share приходят с эмодзи-префиксами — в UI тренера показываем без них. */
const stripShareEmoji = (label: string): string =>
  label
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

export async function saveCoachReportXlsx(
  report: CoachReport,
  weights: readonly { date: string; kg: number }[],
  text: string,
  fileBase: string,
  shareMod: CoachShareModule,
  locale: 'ru' | 'en' = 'ru',
): Promise<string> {
  const en = locale === 'en';
  const label = (o: Parameters<CoachShareModule['shareOutcomeLabel']>[0]) =>
    en ? (SHARE_OUTCOME_EN[String(o)] ?? String(o)) : stripShareEmoji(shareMod.shareOutcomeLabel(o));
  try {
    if (typeof Blob !== 'undefined') {
      const buffer = await buildCoachReportXlsxBuffer(report, weights, text, locale);
      const res = await shareMod.saveBlobApk(
        `${fileBase}.xlsx`,
        new Blob([buffer as any], { type: COACH_REPORT_XLSX_MIME }),
      );
      if (res !== 'failed') return label(res);
    }
  } catch {
    /* ниже — честный резервный HTML-XLS */
  }
  const fallbackName = `${fileBase}.xls`;
  try {
    const htmlXls = buildCoachReportXlsHtml(report, weights, text, locale);
    const fallback = await shareMod.saveTextFileApk(fallbackName, htmlXls, 'application/vnd.ms-excel;charset=utf-8');
    if (fallback !== 'failed') {
      return en
        ? `${label(fallback)} · XLSX not built — saved fallback HTML table ${fallbackName} for Excel`
        : `${label(fallback)} · XLSX не собран — сохранена резервная HTML-таблица ${fallbackName} для Excel`;
    }
  } catch {
    /* оба пути не сохранились */
  }
  return en
    ? `${label('failed')} · Could not save XLSX or fallback XLS (${fallbackName})`
    : `${label('failed')} · Не удалось сохранить XLSX и резервный XLS (${fallbackName})`;
}

const shortRu = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

/** DD.MM–DD.MM в пределах года; на стыке лет добавляем годы, чтобы не путать. */
function rangeRu(from: string, to: string): string {
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${shortRu(from)}–${shortRu(to)}`
    : `${formatIsoDateRu(from)}–${formatIsoDateRu(to)}`;
}

function rangeEn(from: string, to: string): string {
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${formatProfileDate(from, 'en', opts)}–${formatProfileDate(to, 'en', opts)}`
    : `${formatProfileDate(from, 'en', { ...opts, year: 'numeric' })}–${formatProfileDate(to, 'en', { ...opts, year: 'numeric' })}`;
}

/** Пресет периода: 7д — календарная неделя Пн–Вс от anchor, 30/90д — окно по anchor (по умолчанию сегодня). */
export function presetCoachReportPeriod(
  kind: Exclude<CoachReportPeriodKind, 'custom'>,
  today: string,
  weekAnchor?: string,
  locale: Locale = 'ru',
): ReportPeriod {
  const base = isIsoDate(today) ? today : localIsoDate();
  const anchor = weekAnchor && isIsoDate(weekAnchor) ? weekAnchor : base;
  if (kind === '7d') {
    const d = parseLocalIsoDate(anchor);
    const offset = d ? (d.getDay() + 6) % 7 : 0;
    const from = shiftIsoDate(anchor, -offset);
    const to = shiftIsoDate(from, 6);
    return {
      from,
      to,
      label: locale === 'en' ? `week ${rangeEn(from, to)}` : `неделя ${rangeRu(from, to)}`,
    };
  }
  const days = kind === '30d' ? 30 : 90;
  const from = shiftIsoDate(anchor, -(days - 1));
  return {
    from,
    to: anchor,
    label: locale === 'en' ? `${days} days ${rangeEn(from, anchor)}` : `${days} дней ${rangeRu(from, anchor)}`,
  };
}

/** Произвольный период: обе даты — настоящие календарные, начало не позже конца. */
export function customCoachReportPeriod(
  fromRaw: string,
  toRaw: string,
  locale: Locale = 'ru',
): { period: ReportPeriod | null; error: string | null } {
  const from = String(fromRaw ?? '').trim();
  const to = String(toRaw ?? '').trim();
  if (!from || !to) {
    return {
      period: null,
      error: pick(locale, 'Укажите начало и конец периода.', 'Enter the period start and end.'),
    };
  }
  if (!isIsoDate(from) || !isIsoDate(to)) {
    return {
      period: null,
      error: pick(
        locale,
        'Дата должна быть настоящей календарной датой (ГГГГ-ММ-ДД).',
        'The date must be a real calendar date (YYYY-MM-DD).',
      ),
    };
  }
  const span = reportDaySpan(from, to);
  if (span === null || span < 0) {
    return {
      period: null,
      error: pick(locale, 'Дата начала позже даты окончания.', 'Start date is later than end date.'),
    };
  }
  if (to > localIsoDate()) {
    return {
      period: null,
      error: pick(
        locale,
        'Дата окончания в будущем — отчёт строится по прошедшим дням.',
        'End date is in the future — the report is built from past days.',
      ),
    };
  }
  if (span > 365) {
    return {
      period: null,
      error: pick(
        locale,
        'Период длиннее 366 дней — выберите диапазон короче.',
        'Period is longer than 366 days — pick a shorter range.',
      ),
    };
  }
  return {
    period: {
      from,
      to,
      label:
        locale === 'en'
          ? `custom period ${formatProfileDate(from, 'en')}–${formatProfileDate(to, 'en')}`
          : `свой период ${formatIsoDateRu(from)}–${formatIsoDateRu(to)}`,
    },
    error: null,
  };
}

export function CoachReportSheet({ athlete, spaceId, notes, coachLog, adherenceLine, onClose }: CoachReportSheetProps) {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const today = localIsoDate();
  const [kind, setKind] = useState<CoachReportPeriodKind>('7d');
  // Якорь листания — смещение от «сегодня» (всегда <= 0). Так смена суток не
  // оставляет якорь вчерашним, а листание вперёд не уходит в будущее.
  const [anchorOffsetDays, setAnchorOffsetDays] = useState(0);
  const [customFrom, setCustomFrom] = useState<string>(() => shiftIsoDate(localIsoDate(), -29));
  const [customTo, setCustomTo] = useState<string>(() => localIsoDate());
  const [sessions, setSessions] = useState<ReportSession[] | null>(null);
  const [weights, setWeights] = useState<{ date: string; kg: number }[]>([]);
  const [busy, setBusy] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [outcome, setOutcome] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setLoadError(null);
    void (async () => {
      try {
        const mod = await loadDb();
        const stores = await mod.readSpaceStores(spaceId);
        const next = readReportSessions(stores as Record<string, unknown[]>);
        if (cancelled) return;
        setSessions(next);
        setWeights(readWeights(spaceId));
        setLoadError(null);
      } catch {
        if (cancelled) return;
        setSessions(null);
        setLoadError('Не удалось прочитать дневник атлета — отчёт не собран. Попробуйте ещё раз.');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [spaceId, reloadTick]);

  const anchor = shiftIsoDate(today, Math.min(0, anchorOffsetDays));
  const anchorAtToday = anchor >= today;

  const periodResult = useMemo(() => {
    if (kind === 'custom') return customCoachReportPeriod(customFrom, customTo, locale);
    return { period: presetCoachReportPeriod(kind, today, anchor, locale), error: null as string | null };
  }, [kind, today, anchor, customFrom, customTo, locale]);
  const period = periodResult.period;
  const periodError = periodResult.error;

  const report = useMemo(() => {
    if (!period) return null;
    return buildCoachReport({
      athlete: {
        name: athlete.name,
        direction: athlete.direction,
        goal: athlete.goal,
        group: athlete.group,
        startedAt: athlete.startedAt,
      },
      period,
      sessions: sessions ?? [],
      weights,
      coachLog: coachLog as CoachLogEntry[],
      // Неделя/период — календарные локальные дни: у ISO-момента createdAt
      // берём местный день, иначе заметка у границы суток уезжает на сутки.
      notes: notes
        .filter((n) => (n as { locked?: boolean }).locked !== true)
        .map((n) => ({
          createdAt: coachLocalDayOf(n.createdAt) ?? n.createdAt,
          title: n.title,
          body: n.body,
        })),
      adherenceLine,
      generatedAt: today,
    });
  }, [athlete, period, sessions, weights, coachLog, notes, adherenceLine, today]);

  const text = useMemo(() => (report ? buildCoachReportText(report, { locale }) : ''), [report, locale]);
  const html = useMemo(() => (report ? buildCoachReportHtml(report, { locale }) : ''), [report, locale]);
  const fileBase = `${athlete.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}_${period?.from ?? today}_${period?.to ?? today}`;
  const printLabel = L(isNativeApp() ? 'Печать / HTML' : 'Печать / PDF');
  /** Шаг листания периода: неделя/30/90 дней — тот же якорь, что и у пресета. */
  const navDays = kind === '7d' ? 7 : kind === '30d' ? 30 : 90;
  const navLabel = L(kind === '7d' ? 'Неделя' : kind === '30d' ? '30 дней' : '90 дней');
  /** Сдвиг якоря в пределах прошлого: newAnchor = shiftIsoDate(anchor, step), не позже сегодня. */
  const stepAnchor = (deltaDays: number) => {
    setAnchorOffsetDays((offset) => {
      const nextOffset = Math.min(0, offset) + deltaDays;
      return Math.min(0, nextOffset);
    });
  };

  const share = async (action: 'print' | 'save' | 'copy' | 'csv' | 'xlsx') => {
    if (!report) return;
    setOutcome(null);
    try {
      const mod = await import('../../../core/apk-share');
      const outLabel = (o: Parameters<typeof mod.shareOutcomeLabel>[0]) =>
        locale === 'en' ? (SHARE_OUTCOME_EN[String(o)] ?? String(o)) : stripShareEmoji(mod.shareOutcomeLabel(o));
      if (action === 'print') {
        const res = await mod.printHtmlApk(html, `${fileBase}.html`, text);
        setOutcome(outLabel(res));
      } else if (action === 'save') {
        const res = await mod.saveTextFileApk(`${fileBase}.html`, html, 'text/html;charset=utf-8');
        setOutcome(outLabel(res));
      } else if (action === 'csv') {
        const res = await mod.saveTextFileApk(
          `${fileBase}.csv`,
          buildCoachReportCsv(report, { locale }),
          'text/csv;charset=utf-8;',
        );
        setOutcome(outLabel(res));
      } else if (action === 'xlsx') {
        setOutcome(await saveCoachReportXlsx(report, weights, text, fileBase, mod, locale));
      } else {
        const res = await mod.copyOrShareText(text, pick(locale, `Отчёт: ${athlete.name}`, `Report: ${athlete.name}`));
        setOutcome(outLabel(res));
      }
    } catch {
      setOutcome(
        pick(
          locale,
          'Не удалось поделиться — текст отчёта остаётся на экране.',
          'Could not share — the report text stays on screen.',
        ),
      );
    }
  };

  return (
    <div data-coach="report" style={{ ...cardStyle, marginTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: 'var(--ink, #fff)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex', color: ACCENT }}>
              <NativeIcon name="activity" size={14} />
            </span>
            {pick(locale, `Отчёт: ${athlete.name}`, `Report: ${athlete.name}`)}
          </div>
          <div data-coach="report-period-label" style={{ fontSize: 11, color: colors.textMuted }}>
            {period?.label ?? L('период не выбран')}
          </div>
        </div>
        <button type="button" data-coach="report-close" onClick={onClose} style={{ ...btn('ghost'), fontSize: 11.5 }}>
          {L('Закрыть')}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        {PERIOD_PRESETS.map((p) => (
          <button
            key={p.kind}
            type="button"
            data-coach={`report-period-${p.kind}`}
            aria-pressed={kind === p.kind}
            onClick={() => setKind(p.kind)}
            style={{
              ...btn(kind === p.kind ? 'primary' : 'ghost'),
              fontSize: 11.5,
              padding: '6px 10px',
            }}
          >
            {L(p.label)}
          </button>
        ))}
      </div>

      {kind !== 'custom' && (
        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-coach="report-prev-week"
            aria-label={
              kind === '7d'
                ? L('Предыдущая неделя')
                : pick(locale, `Предыдущие ${navDays} дней`, `Previous ${navDays} days`)
            }
            onClick={() => stepAnchor(-navDays)}
            style={{ ...btn('ghost'), fontSize: 11.5, padding: '6px 10px' }}
          >
            ← {navLabel}
          </button>
          <button
            type="button"
            data-coach="report-next-week"
            aria-label={
              kind === '7d' ? L('Следующая неделя') : pick(locale, `Следующие ${navDays} дней`, `Next ${navDays} days`)
            }
            disabled={anchorAtToday}
            aria-disabled={anchorAtToday}
            onClick={() => stepAnchor(navDays)}
            style={{
              ...btn('ghost'),
              fontSize: 11.5,
              padding: '6px 10px',
              ...(anchorAtToday ? { opacity: 0.45, cursor: 'default' } : {}),
            }}
          >
            {navLabel} →
          </button>
        </div>
      )}

      {kind === 'custom' && (
        <div data-coach="report-custom" style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 130px', fontSize: 11, color: colors.textSubtle }}>
              {L('С даты')}
              <input
                type="date"
                data-coach="report-custom-from"
                aria-label={L('Начало периода')}
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                style={{ ...dateInputStyle, marginTop: 4 }}
              />
            </label>
            <label style={{ flex: '1 1 130px', fontSize: 11, color: colors.textSubtle }}>
              {L('По дату')}
              <input
                type="date"
                data-coach="report-custom-to"
                aria-label={L('Конец периода')}
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                style={{ ...dateInputStyle, marginTop: 4 }}
              />
            </label>
          </div>
          {periodError && (
            <div
              data-coach="report-period-error"
              role="alert"
              style={{ marginTop: 6, fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
            >
              {periodError}
            </div>
          )}
        </div>
      )}

      {busy ? (
        <div
          data-coach="report-loading"
          role="status"
          style={{ marginTop: 10, fontSize: 11.5, color: colors.textMuted }}
        >
          {L('считаем по дневнику атлета…')}
        </div>
      ) : loadError ? (
        <div
          data-coach="report-error"
          role="alert"
          style={{ marginTop: 10, fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
        >
          {L(loadError)}
          <div style={{ marginTop: 6 }}>
            <button
              type="button"
              data-coach="report-retry"
              onClick={() => setReloadTick((v) => v + 1)}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Повторить')}
            </button>
          </div>
        </div>
      ) : !report ? null : (
        <>
          <pre
            data-coach="report-text"
            tabIndex={0}
            aria-label={L('Текст отчёта')}
            style={{
              marginTop: 10,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontSize: 11,
              lineHeight: 1.5,
              color: 'rgba(255,255,255,0.86)',
              background: 'rgba(0,0,0,0.22)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 10,
              padding: 10,
              maxHeight: 260,
              overflow: 'auto',
              fontFamily: 'inherit',
            }}
          >
            {text}
          </pre>
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-coach="report-print"
              onClick={() => void share('print')}
              style={{ ...btn('primary'), fontSize: 11.5 }}
            >
              {printLabel}
            </button>
            <button
              type="button"
              data-coach="report-save"
              onClick={() => void share('save')}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Сохранить HTML')}
            </button>
            <button
              type="button"
              data-coach="report-csv"
              onClick={() => void share('csv')}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              CSV
            </button>
            <button
              type="button"
              data-coach="report-xlsx"
              onClick={() => void share('xlsx')}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              XLSX
            </button>
            <button
              type="button"
              data-coach="report-copy"
              onClick={() => void share('copy')}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Копировать текст')}
            </button>
          </div>
          {outcome && (
            <div
              data-coach="report-outcome"
              role="status"
              style={{ marginTop: 6, fontSize: 11, color: colors.textMuted }}
            >
              {outcome}
            </div>
          )}
          <div style={{ marginTop: 6, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
            {L('Максимумы — по записям в дневнике на этом устройстве, а не «настоящий ПМ».')}
          </div>
        </>
      )}
      <div aria-hidden="true" style={{ height: 1, background: withAlpha(ACCENT, '22'), marginTop: 10 }} />
    </div>
  );
}
