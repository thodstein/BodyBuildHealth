/**
 * BodyMapPrintSheet.tsx — B6 «Карта врачу (печать)» студии «Здоровье»
 * (Training Ledger v2, волна 23 / HS-2).
 *
 * Сборка данных и автономного печатного HTML «карта боли к врачу» из дневника
 * здоровья (`he_health_diary`): топ зон боли за окно 30 дней (средняя/пик/дни/
 * последний раз), эпизоды, нейро-сводка и дисклеймер «составлено по дневнику,
 * не диагноз». Всё экранируется; без внешних ресурсов; печать — светлая/тёмная
 * через `@media print` и `prefers-color-scheme`.
 *
 * Экспорт:
 *  • `buildBodyMapPrintData(entries, opts)` — чистая сборка данных;
 *  • `renderBodyMapPrintHtml(data)` — автономный HTML для печати/PDF;
 *  • `renderBodyMapPrintText(data)` — текстовый фолбэк для буфера/шаринга;
 *  • `BodyMapPrintSheet` — кнопка «Карта врачу (печать)» → `printHtmlApk(html,
 *    'body-map-doctor.html', text)` + `role="status"` с честным исходом.
 *
 * Окно и подписи: `windowDays` по умолчанию 30 (кламп 1..365), подписи зон — из
 * `BODY_ZONE_BY_ID`, легаси-9 раскладываются через `normalizeZonesToDetail`.
 * В таблицу попадают только зоны с пиком > 0, сортировка: средняя → пик → дни →
 * подпись; не более `BODY_MAP_PRINT_MAX_ZONES` строк.
 */
import React, { useMemo, useState } from 'react';
import { printHtmlApk } from '../../../core/apk-share';
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../../core/local-date';
import type { UnifiedHealthEntry } from '../../../engines/health-diary.engine';
import {
  BODY_ZONE_BY_ID,
  normalizeZonesToDetail,
  type BodyZoneSide,
} from '../../../engines/studios/health-body-map.engine';
import {
  HEALTH_EPISODE_STATUS_LABELS,
  buildHealthEpisodes,
  type HealthEpisodeStatus,
} from '../../../engines/studios/health-episodes';
import {
  HEALTH_NEURO_DISCLAIMER,
  NEURO_TREND_LABELS,
  buildNeuroSummary,
  type NeuroSummary,
  type NeuroTrend,
} from '../../../engines/studios/health-neuro.engine';
import { Note } from './StudioKit';
import './StudioHealthBodyExtras.css';

export const BODY_MAP_PRINT_DISCLAIMER = 'Составлено по дневнику здоровья — не диагноз и не заменяет врача.';
export const BODY_MAP_PRINT_DEFAULT_DAYS = 30;
export const BODY_MAP_PRINT_MAX_DAYS = 365;
export const BODY_MAP_PRINT_MAX_ZONES = 12;
export const BODY_MAP_PRINT_MAX_EPISODES = 5;

export interface BodyMapPrintOptions {
  /** Окно наблюдения в днях; невалидное/≤0 → 30, кламп 1..365. */
  days?: number;
  /** Точка отсчёта «сегодня» (для детерминированных тестов). */
  now?: Date;
}

export interface BodyMapPrintZone {
  zone: string;
  label: string;
  side?: BodyZoneSide;
  avgPain: number;
  peakPain: number;
  days: number;
  lastDate: string;
}

export interface BodyMapPrintEpisode {
  id: string;
  start: string;
  end: string;
  days: number;
  peakPain: number;
  status: HealthEpisodeStatus;
  statusLabel: string;
  zones: Array<{ label: string; peak: number }>;
}

export interface BodyMapPrintData {
  generatedAt: string;
  windowDays: number;
  zones: BodyMapPrintZone[];
  episodes?: BodyMapPrintEpisode[];
  neuro?: NeuroSummary;
  notes: string[];
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function resolveWindowDays(days?: number): number {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return BODY_MAP_PRINT_DEFAULT_DAYS;
  return Math.min(BODY_MAP_PRINT_MAX_DAYS, Math.max(1, Math.floor(n)));
}

/**
 * Собирает данные «карты врачу» из записей дневника здоровья за окно.
 * Чистая функция: не читает localStorage, не бросает исключений.
 */
export function buildBodyMapPrintData(
  entries: UnifiedHealthEntry[] | null | undefined,
  opts: BodyMapPrintOptions = {},
): BodyMapPrintData {
  const safeOpts = opts && typeof opts === 'object' ? opts : {};
  const windowDays = resolveWindowDays(safeOpts.days);
  const now = safeOpts.now instanceof Date && Number.isFinite(safeOpts.now.getTime()) ? safeOpts.now : new Date();
  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -(windowDays - 1));

  // 1) Зоны: дата → зона → максимум (дубли одной даты сливаются без удвоения дней).
  const byDate = new Map<string, Map<string, number>>();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e) continue;
    const rawDate = typeof e.date === 'string' ? e.date.slice(0, 10) : '';
    if (!rawDate || !isIsoDate(rawDate) || rawDate < from || rawDate > today) continue;
    if (!e.pain?.zones) continue;
    const normalized = normalizeZonesToDetail(e.pain.zones);
    const dayZones = byDate.get(rawDate) || new Map<string, number>();
    for (const [zone, rawValue] of Object.entries(normalized)) {
      const value = Number(rawValue);
      if (!Number.isFinite(value)) continue;
      const clamped = round1(Math.max(0, Math.min(10, value)));
      const prev = dayZones.get(zone);
      dayZones.set(zone, prev == null ? clamped : Math.max(prev, clamped));
    }
    byDate.set(rawDate, dayZones);
  }

  interface ZoneAcc {
    sum: number;
    n: number;
    peak: number;
    lastDate: string;
  }
  const zoneAcc = new Map<string, ZoneAcc>();
  for (const [date, dayZones] of byDate) {
    for (const [zone, value] of dayZones) {
      let acc = zoneAcc.get(zone);
      if (!acc) {
        acc = { sum: 0, n: 0, peak: 0, lastDate: '' };
        zoneAcc.set(zone, acc);
      }
      acc.sum += value;
      acc.n += 1;
      if (value > acc.peak) acc.peak = value;
      if (value > 0 && date > acc.lastDate) acc.lastDate = date;
    }
  }

  const zones: BodyMapPrintZone[] = [...zoneAcc.entries()]
    .map(([zone, acc]) => {
      const def = BODY_ZONE_BY_ID[zone];
      const row: BodyMapPrintZone = {
        zone,
        label: def?.label || zone,
        avgPain: round1(acc.sum / acc.n),
        peakPain: round1(acc.peak),
        days: acc.n,
        lastDate: acc.lastDate,
      };
      if (def?.side) row.side = def.side;
      return row;
    })
    .filter((row) => row.peakPain > 0)
    .sort(
      (a, b) =>
        b.avgPain - a.avgPain ||
        b.peakPain - a.peakPain ||
        b.days - a.days ||
        a.label.localeCompare(b.label, 'ru') ||
        a.zone.localeCompare(b.zone),
    )
    .slice(0, BODY_MAP_PRINT_MAX_ZONES);

  // 2) Эпизоды боли/симптомов, пересекающие окно (новые первыми, не больше 5).
  const episodesAll = buildHealthEpisodes(entries, [], { now });
  const episodes: BodyMapPrintEpisode[] = episodesAll
    .filter((ep) => ep.end >= from && ep.start <= today)
    .slice(0, BODY_MAP_PRINT_MAX_EPISODES)
    .map((ep) => ({
      id: ep.id,
      start: ep.start,
      end: ep.end,
      days: ep.days,
      peakPain: ep.peakPain,
      status: ep.status,
      statusLabel: HEALTH_EPISODE_STATUS_LABELS[ep.status] || ep.status,
      zones: ep.zones.slice(0, 5).map((z) => ({ label: z.label, peak: z.peak })),
    }));

  // 3) Нейро-сводка за то же окно (только если есть записи).
  const neuroFull = buildNeuroSummary(entries, { days: windowDays, now });
  const neuro = neuroFull.daysWithNeuro > 0 ? neuroFull : undefined;

  const notes: string[] = [
    BODY_MAP_PRINT_DISCLAIMER,
    `Оценки боли 0–10 и симптомы — самоотчёт пользователя; окно наблюдения — последние ${windowDays} дн.`,
  ];
  if (neuro) notes.push(HEALTH_NEURO_DISCLAIMER);

  const data: BodyMapPrintData = {
    generatedAt: now.toISOString(),
    windowDays,
    zones,
    notes,
  };
  if (episodes.length > 0) data.episodes = episodes;
  if (neuro) data.neuro = neuro;
  return data;
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtNum(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return String(round1(value));
}

const SIDE_LABELS: Record<BodyZoneSide, string> = {
  l: 'слева',
  r: 'справа',
  c: 'центр',
};

const TREND_ARROWS: Record<NeuroTrend, string> = {
  up: '↑',
  down: '↓',
  stable: '→',
  nodata: '—',
};

const BODY_MAP_PRINT_CSS = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;padding:24px;font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f6f7f9;color:#101828}
main.bmprint{max-width:860px;margin:0 auto;background:#ffffff;border:1px solid #d0d5dd;border-radius:12px;padding:24px}
.bmprint h1{font-size:21px;line-height:1.2;margin:0 0 4px;color:#101828}
.bmprint h2{font-size:15px;line-height:1.3;margin:18px 0 6px;padding-bottom:3px;border-bottom:1px solid #e4e7ec;color:#101828;break-after:avoid}
.bmprint-meta{font-size:12px;color:#475467;margin:2px 0}
.bmprint-summary{font-size:12.5px;margin:6px 0}
.bmprint-muted{font-size:12px;color:#667085}
.bmprint-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:4px}
.bmprint-table th,.bmprint-table td{border:1px solid #d0d5dd;padding:4px 6px;text-align:left;vertical-align:top}
.bmprint-table th{background:#f2f4f7;font-weight:600}
.bmprint-table td[data-align="right"],.bmprint-table th[data-align="right"]{text-align:right;white-space:nowrap}
.bmprint-list{margin:4px 0 0;padding-left:18px}
.bmprint-list li{margin:2px 0}
.bmprint-note{margin-top:14px;padding:8px 10px;border:1px solid #d0d5dd;border-radius:8px;background:#f9fafb;font-size:11.5px;color:#374151;break-inside:avoid}
.bmprint-notes{margin:4px 0 0;padding-left:18px;font-size:11.5px;color:#374151}
.bmprint-footer{margin-top:12px;font-size:11px;color:#667085}
@media print{
  :root{color-scheme:light}
  body{padding:0;background:#ffffff;color:#000000}
  main.bmprint{max-width:none;border:0;border-radius:0;padding:0;background:#ffffff}
  .bmprint h1,.bmprint h2{color:#000000}
  .bmprint-meta,.bmprint-muted,.bmprint-footer{color:#000000}
  .bmprint-table th{background:#ffffff}
  tr,li,.bmprint-note{break-inside:avoid}
  @page{margin:12mm}
}
@media (prefers-color-scheme:dark){
  body{background:#0b0f14;color:#e6edf3}
  main.bmprint{background:#111820;border-color:#2a3542}
  .bmprint h1,.bmprint h2{color:#e6edf3}
  .bmprint h2{border-color:#2a3542}
  .bmprint-meta,.bmprint-muted,.bmprint-footer{color:#9aa7b4}
  .bmprint-table th{background:#0f1620}
  .bmprint-table th,.bmprint-table td{border-color:#2a3542}
  .bmprint-note,.bmprint-notes{background:#0f1620;border-color:#2a3542;color:#c7d2de}
}
@media print and (prefers-color-scheme:dark){
  :root{color-scheme:dark}
  body{background:#0b0f14;color:#e6edf3}
  main.bmprint{background:#111820;border-color:#2a3542}
  .bmprint h1,.bmprint h2{color:#e6edf3}
  .bmprint h2{border-color:#2a3542}
  .bmprint-meta,.bmprint-muted,.bmprint-footer{color:#9aa7b4}
  .bmprint-table th{background:#0f1620}
  .bmprint-table th,.bmprint-table td{border-color:#2a3542}
  .bmprint-note,.bmprint-notes{background:#0f1620;border-color:#2a3542;color:#c7d2de}
}
`;

/**
 * Автономный HTML для печати/PDF: без внешних ресурсов, все строки экранированы,
 * `@media print` (светлая и тёмная печать), дисклеймер «не диагноз».
 */
export function renderBodyMapPrintHtml(data: BodyMapPrintData): string {
  const zonesRows = data.zones
    .map(
      (z) =>
        `<tr data-zone="${esc(z.zone)}"><td>${esc(z.label)}</td><td>${esc(
          z.side ? SIDE_LABELS[z.side] : '—',
        )}</td><td data-align="right">${esc(fmtNum(z.avgPain))}/10</td><td data-align="right">${esc(
          fmtNum(z.peakPain),
        )}/10</td><td data-align="right">${esc(z.days)}</td><td>${esc(z.lastDate || '—')}</td></tr>`,
    )
    .join('');

  const zonesBlock =
    data.zones.length > 0
      ? `<table class="bmprint-table" data-body-map-section="zones"><thead><tr><th>Зона</th><th>Сторона</th><th data-align="right">Средняя</th><th data-align="right">Пик</th><th data-align="right">Дней</th><th>Последний раз</th></tr></thead><tbody>${zonesRows}</tbody></table>`
      : `<p class="bmprint-muted">Записей о боли за ${esc(data.windowDays)} дн. нет.</p>`;

  const episodesBlock =
    data.episodes && data.episodes.length > 0
      ? `<section data-body-map-section="episodes"><h2>Эпизоды за ${esc(data.windowDays)} дней</h2><ul class="bmprint-list">${data.episodes
          .map((ep) => {
            const span = ep.start === ep.end ? ep.start : `${ep.start} — ${ep.end}`;
            const zonesText =
              ep.zones.length > 0
                ? ` · зоны: ${ep.zones.map((z) => `${z.label} (пик ${fmtNum(z.peak)}/10)`).join(', ')}`
                : '';
            return `<li>${esc(span)} · ${esc(ep.days)} дн. · пик ${esc(fmtNum(ep.peakPain))}/10 · ${esc(
              ep.statusLabel,
            )}${esc(zonesText)}</li>`;
          })
          .join('')}</ul></section>`
      : '';

  const neuro = data.neuro;
  const neuroBlock =
    neuro && neuro.daysWithNeuro > 0
      ? `<section data-body-map-section="neuro"><h2>Нейро и психика</h2><p class="bmprint-summary">Дней с записями: <b>${esc(
          neuro.daysWithNeuro,
        )}</b> · средний балл: <b>${esc(fmtNum(neuro.avgScore))}/10</b> · максимум: <b>${esc(
          fmtNum(neuro.maxScore),
        )}/10</b> · тренд 7 vs 7: <b>${esc(TREND_ARROWS[neuro.trend])} ${esc(
          NEURO_TREND_LABELS[neuro.trend],
        )}</b>${neuro.lastDate ? ` · последняя запись: ${esc(neuro.lastDate)}` : ''}</p>${
          neuro.topSymptoms.length > 0
            ? `<ul class="bmprint-list">${neuro.topSymptoms
                .map((s) => `<li>${esc(s.label)} — ${esc(s.count)} дн. (${esc(s.daysPct)}% дней с записями)</li>`)
                .join('')}</ul>`
            : '<p class="bmprint-muted">Нейро-симптомы не отмечены.</p>'
        }</section>`
      : '';

  const notesList = data.notes.map((n) => `<li>${esc(n)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Карта боли к врачу — ${esc(data.generatedAt.slice(0, 10))}</title>
<style>${BODY_MAP_PRINT_CSS}</style>
</head>
<body>
<main class="bmprint" data-body-map-print="1">
<h1>Карта боли к врачу</h1>
<p class="bmprint-meta">Сформировано: ${esc(data.generatedAt)} · окно наблюдения: ${esc(
    data.windowDays,
  )} дн. · источник: дневник здоровья</p>
<p class="bmprint-summary">Зон с болью: <b>${esc(data.zones.length)}</b> · эпизодов: <b>${esc(
    data.episodes?.length ?? 0,
  )}</b> · нейро-дней: <b>${esc(neuro?.daysWithNeuro ?? 0)}</b></p>
<section data-body-map-section="zones"><h2>Зоны боли за ${esc(data.windowDays)} дней</h2>${zonesBlock}</section>
${episodesBlock}
${neuroBlock}
<div class="bmprint-note"><b>${esc(BODY_MAP_PRINT_DISCLAIMER)}</b><ul class="bmprint-notes">${notesList}</ul></div>
<p class="bmprint-footer">BodyBuildHealth · Студия здоровья · офлайн, без внешних ресурсов</p>
</main>
</body>
</html>`;
}

/** Текстовая версия «карты врачу» для буфера обмена/фолбэка печати. */
export function renderBodyMapPrintText(data: BodyMapPrintData): string {
  const lines: string[] = [];
  lines.push('КАРТА БОЛИ К ВРАЧУ');
  lines.push(`Сформировано: ${data.generatedAt} · окно: ${data.windowDays} дн.`);
  lines.push('');
  lines.push(`ЗОНЫ БОЛИ ЗА ${data.windowDays} ДНЕЙ (средняя/пик 0–10)`);
  if (data.zones.length > 0) {
    for (const z of data.zones) {
      const side = z.side ? ` (${SIDE_LABELS[z.side]})` : '';
      lines.push(
        `- ${z.label}${side}: средняя ${fmtNum(z.avgPain)}/10, пик ${fmtNum(z.peakPain)}/10, дней ${z.days}, последний раз ${z.lastDate || '—'}`,
      );
    }
  } else {
    lines.push('— записей о боли нет');
  }
  lines.push('');
  if (data.episodes && data.episodes.length > 0) {
    lines.push('ЭПИЗОДЫ');
    for (const ep of data.episodes) {
      const span = ep.start === ep.end ? ep.start : `${ep.start} — ${ep.end}`;
      const zonesText =
        ep.zones.length > 0 ? ` · зоны: ${ep.zones.map((z) => `${z.label} (${fmtNum(z.peak)}/10)`).join(', ')}` : '';
      lines.push(`- ${span} · ${ep.days} дн. · пик ${fmtNum(ep.peakPain)}/10 · ${ep.statusLabel}${zonesText}`);
    }
    lines.push('');
  }
  if (data.neuro && data.neuro.daysWithNeuro > 0) {
    const n = data.neuro;
    lines.push('НЕЙРО И ПСИХИКА');
    lines.push(
      `Дней с записями: ${n.daysWithNeuro}; средний ${fmtNum(n.avgScore)}/10; максимум ${fmtNum(n.maxScore)}/10; тренд 7 vs 7: ${TREND_ARROWS[n.trend]} ${NEURO_TREND_LABELS[n.trend]}; последняя запись: ${n.lastDate || '—'}`,
    );
    for (const s of n.topSymptoms) {
      lines.push(`- ${s.label}: ${s.count} дн. (${s.daysPct}% дней с записями)`);
    }
    lines.push('');
  }
  lines.push('ПРИМЕЧАНИЯ');
  for (const note of data.notes) lines.push(`- ${note}`);
  lines.push('');
  lines.push('BodyBuildHealth · Студия здоровья · офлайн');
  return lines.join('\n');
}

export interface BodyMapPrintSheetProps {
  entries: UnifiedHealthEntry[];
  now?: Date;
  className?: string;
}

/**
 * Кнопка «Карта врачу (печать)» + сводка и статус. Данные собираются из
 * переданных записей дневника; исход печати честный (faile → сообщение).
 */
export const BodyMapPrintSheet: React.FC<BodyMapPrintSheetProps> = ({ entries, now, className }) => {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const data = useMemo(
    () => buildBodyMapPrintData(entries, { days: BODY_MAP_PRINT_DEFAULT_DAYS, now: now ?? new Date() }),
    [entries, now],
  );

  const onPrint = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const html = renderBodyMapPrintHtml(data);
      const text = renderBodyMapPrintText(data);
      const outcome = await printHtmlApk(html, 'body-map-doctor.html', text);
      if (outcome === 'failed') {
        setStatus({
          ok: false,
          message:
            'Не удалось открыть печать: разрешите всплывающие окна и буфер обмена или используйте текстовую версию.',
        });
        return;
      }
      setStatus({
        ok: true,
        message:
          outcome === 'saved'
            ? 'Карта врачу: окно печати открыто (или HTML-файл сохранён в «Документы»).'
            : outcome === 'shared'
              ? 'Карта врачу отправлена через «Поделиться».'
              : 'HTML-карта скопирована в буфер — вставьте её в документ или отправьте врачу.',
      });
    } catch {
      setStatus({ ok: false, message: 'Не удалось подготовить печать карты врачу.' });
    } finally {
      setBusy(false);
    }
  };

  const rootClass = ['health-body-extras-print', className].filter(Boolean).join(' ');

  return (
    <div
      className={rootClass}
      data-zones={data.zones.length}
      data-episodes={data.episodes?.length ?? 0}
      data-neuro-days={data.neuro?.daysWithNeuro ?? 0}
      data-window={data.windowDays}
    >
      <p className="health-body-extras-print-summary">
        Окно {data.windowDays} дн. · зон с болью: {data.zones.length} · эпизодов: {data.episodes?.length ?? 0} ·
        нейро-дней: {data.neuro?.daysWithNeuro ?? 0}
      </p>
      <Note tone="neutral" source="дневник здоровья">
        {BODY_MAP_PRINT_DISCLAIMER}
      </Note>
      <div className="health-body-extras-print-actions">
        <button
          type="button"
          className="tstudio-btn"
          data-kind="primary"
          disabled={busy}
          aria-label="Карта врачу: печать или сохранение HTML-файла"
          onClick={() => void onPrint()}
        >
          Карта врачу (печать)
        </button>
      </div>
      {status ? (
        <p className="health-body-extras-print-status" role="status" data-ok={status.ok ? '1' : '0'}>
          {status.message}
        </p>
      ) : null}
    </div>
  );
};

export default BodyMapPrintSheet;
