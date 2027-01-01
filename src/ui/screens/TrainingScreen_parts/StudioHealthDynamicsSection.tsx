/**
 * StudioHealthDynamicsSection.tsx — раздел «Динамика» студии «Здоровье»
 * (HS-2, волна 23). Training Ledger v2.
 *
 * D1 Единый таймлайн: анализы (маркеры вне нормы по датам), дневник (боль/симптомы),
 *    вес, аннотации (курс/инъекции/ПКТ/БАД) и профилактика; фильтры 7/30/90/всё и вид.
 * D2 Сравнение периодов: пресеты 30/90 или произвольные даты; дельты и направление
 *    только там, где оно однозначно (вес — без оценки; нет данных — «—»).
 * D3 Отчёт за 30/90 дней: сводка, динамика, топ-3 изменения, анализы вне нормы,
 *    топ зон боли, профилактика, выводы; печать/PDF (автономный HTML) и CSV.
 * D4 Эпизоды: дни с болью/симптомами в эпизодах (разрыв > 7 дней — новый эпизод),
 *    статус, зоны (лейблы карты тела), симптомы и связанные аннотации.
 *
 * Только реальные данные из localStorage/IndexedDB через `useDataLink`; ничего
 * не выдумывается. Все строки — StudioKit/`<strong>`, без сырых h2–h4.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { printHtmlApk, saveCsvApk, type ApkShareOutcome } from '../../../core/apk-share';
import {
  HEALTH_TIMELINE_KINDS,
  HEALTH_TIMELINE_KIND_LABELS,
  buildHealthPeriodReport,
  buildHealthPeriodReportCsv,
  buildHealthTimeline,
  collectHealthTimelineInput,
  compareHealthPeriods,
  healthMetricDirectionLabel,
  healthReportFileBase,
  renderHealthPeriodReportHtml,
  renderHealthPeriodReportText,
  type HealthCompareOptions,
  type HealthPeriodMetric,
  type HealthPeriodReport,
  type HealthReportLabOut,
  type HealthReportPreventionItem,
  type HealthReportZone,
  type HealthTimelineKind,
  type HealthTimelineTone,
} from '../../../engines/studios/health-timeline.engine';
import {
  HEALTH_EPISODE_STATUS_LABELS,
  buildHealthEpisodes,
  summarizeHealthEpisodes,
  type HealthEpisode,
} from '../../../engines/studios/health-episodes';
import {
  ActionRow,
  EmptyState,
  Field,
  LedgerTable,
  MetricFigure,
  Note,
  SegTextTabs,
  StageTitle,
  StatusTag,
  Worksheet,
  type LedgerColumn,
  type SegTabItem,
} from './StudioKit';
import './StudioHealthDynamics.css';

type Tone = HealthTimelineTone;
type DynTab = 'timeline' | 'compare' | 'report' | 'episodes';
type RangeKey = '7' | '30' | '90' | 'all';
type KindKey = 'all' | HealthTimelineKind;
type ComparePreset = '30' | '90' | 'custom';
type ReportDaysKey = '30' | '90';

export interface StudioHealthDynamicsSectionProps {
  onOpenSection?: (section: string) => void;
}

const TIMELINE_LIMIT = 60;

const DYN_TABS: Array<SegTabItem<DynTab>> = [
  { id: 'timeline', label: 'D1 · Таймлайн' },
  { id: 'compare', label: 'D2 · Сравнение' },
  { id: 'report', label: 'D3 · Отчёт' },
  { id: 'episodes', label: 'D4 · Эпизоды' },
];

const RANGE_TABS: Array<SegTabItem<RangeKey>> = [
  { id: '7', label: '7 дней' },
  { id: '30', label: '30 дней' },
  { id: '90', label: '90 дней' },
  { id: 'all', label: 'Всё' },
];

const KIND_TABS: Array<SegTabItem<KindKey>> = [
  { id: 'all', label: 'Все' },
  ...HEALTH_TIMELINE_KINDS.map((k) => ({ id: k, label: HEALTH_TIMELINE_KIND_LABELS[k] })),
];

const COMPARE_TABS: Array<SegTabItem<ComparePreset>> = [
  { id: '30', label: '30 к 30' },
  { id: '90', label: '90 к 90' },
  { id: 'custom', label: 'Свои даты' },
];

const REPORT_TABS: Array<SegTabItem<ReportDaysKey>> = [
  { id: '30', label: '30 дней' },
  { id: '90', label: '90 дней' },
];

function fmtFixed(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const f = 10 ** digits;
  return String(Math.round(v * f) / f);
}

function formatMetricCell(v: number | null, precision: number, unit: string): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${fmtFixed(v, precision)}${unit ? ` ${unit}` : ''}`;
}

function formatMetricDelta(m: HealthPeriodMetric): string {
  if (m.delta == null || !Number.isFinite(m.delta)) return '—';
  const sign = m.delta > 0 ? '+' : '';
  const pct = m.deltaPct != null ? ` (${m.deltaPct > 0 ? '+' : ''}${fmtFixed(m.deltaPct, 1)}%)` : '';
  return `${sign}${fmtFixed(m.delta, m.precision)}${m.unit ? ` ${m.unit}` : ''}${pct}`;
}

function directionTone(m: Pick<HealthPeriodMetric, 'direction'>): Tone {
  if (m.direction === 'better') return 'ok';
  if (m.direction === 'worse') return 'danger';
  return 'neutral';
}

function episodeStatusTone(status: HealthEpisode['status']): Tone {
  if (status === 'active') return 'danger';
  if (status === 'recent') return 'warn';
  return 'ok';
}

function preventionTone(state: HealthReportPreventionItem['state']): Tone {
  if (state === 'overdue') return 'danger';
  if (state === 'now') return 'warn';
  if (state === 'soon') return 'signal';
  return 'neutral';
}

function defaultCustomPeriod(today: string): HealthCompareOptions {
  const bFrom = shiftIsoDate(today, -29);
  const aTo = shiftIsoDate(bFrom, -1);
  const aFrom = shiftIsoDate(aTo, -29);
  return { aFrom, aTo, bFrom, bTo: today };
}

function rangeCaption(range: RangeKey): string {
  if (range === 'all') return 'за всё время';
  return `за ${range} дн.`;
}

export const StudioHealthDynamicsSection: React.FC<StudioHealthDynamicsSectionProps> = ({ onOpenSection }) => {
  const linked = useDataLink();
  const [tab, setTab] = useState<DynTab>('timeline');
  const [range, setRange] = useState<RangeKey>('30');
  const [kind, setKind] = useState<KindKey>('all');
  const [preset, setPreset] = useState<ComparePreset>('30');
  const [custom, setCustom] = useState<HealthCompareOptions>(() => defaultCustomPeriod(localIsoDate()));
  const [reportDays, setReportDays] = useState<ReportDaysKey>('30');
  const [actionStatus, setActionStatus] = useState('');
  const [tick, setTick] = useState(0);

  // Обновление после изменений localStorage/носимых в других экранах.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener('storage', refresh);
    window.addEventListener('he-wearable-updated', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('he-wearable-updated', refresh);
    };
  }, []);

  const input = useMemo(
    () => collectHealthTimelineInput({ labs: linked.labs, course: linked.course, profile: linked.profile }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linked.labs, linked.course, linked.profile, tick],
  );

  const timeline = useMemo(
    () =>
      buildHealthTimeline(input, {
        rangeDays: range === 'all' ? 'all' : Number(range),
        kinds: kind === 'all' ? undefined : [kind],
      }),
    [input, range, kind],
  );

  const compareOptions = useMemo<HealthCompareOptions>(() => {
    if (preset === 'custom') return custom;
    const days = preset === '90' ? 90 : 30;
    const today = localIsoDate(input.now || new Date());
    const bFrom = shiftIsoDate(today, -(days - 1));
    const aTo = shiftIsoDate(bFrom, -1);
    const aFrom = shiftIsoDate(aTo, -(days - 1));
    return { aFrom, aTo, bFrom, bTo: today };
  }, [preset, custom, input]);
  const comparison = useMemo(() => compareHealthPeriods(input, compareOptions), [input, compareOptions]);

  const report = useMemo<HealthPeriodReport>(
    () => buildHealthPeriodReport(input, reportDays === '90' ? 90 : 30),
    [input, reportDays],
  );

  const episodes = useMemo(
    () => buildHealthEpisodes(input.entries || [], input.annotations || [], { now: input.now }),
    [input],
  );
  const episodeSummary = useMemo(() => summarizeHealthEpisodes(episodes), [episodes]);

  const applyOutcomeStatus = (outcome: ApkShareOutcome, target: 'print' | 'csv', days: number) => {
    if (target === 'csv') {
      setActionStatus(
        outcome === 'failed'
          ? 'Не удалось сохранить CSV — проверьте разрешение на запись файлов.'
          : `CSV отчёта за ${days} дн. сохранён.`,
      );
      return;
    }
    if (outcome === 'saved') {
      setActionStatus(`Отчёт за ${days} дн. открыт для печати или сохранён файлом.`);
    } else if (outcome === 'copied') {
      setActionStatus('Окно печати недоступно — текст отчёта скопирован в буфер.');
    } else if (outcome === 'shared') {
      setActionStatus('Окно печати недоступно — текст отчёта отправлен через «Поделиться».');
    } else {
      setActionStatus('Не удалось открыть печать — проверьте блокировку всплывающих окон.');
    }
  };

  const onPrintReport = async () => {
    try {
      const outcome = await printHtmlApk(
        renderHealthPeriodReportHtml(report),
        `${healthReportFileBase(report)}.html`,
        renderHealthPeriodReportText(report),
      );
      applyOutcomeStatus(outcome, 'print', report.days);
    } catch {
      setActionStatus('Не удалось открыть печать отчёта.');
    }
  };

  const onCsvReport = async () => {
    try {
      const outcome = await saveCsvApk(`${healthReportFileBase(report)}.csv`, buildHealthPeriodReportCsv(report));
      applyOutcomeStatus(outcome, 'csv', report.days);
    } catch {
      setActionStatus('Не удалось сохранить CSV отчёта.');
    }
  };

  const metricColumns = (aLabel: string, bLabel: string): Array<LedgerColumn<HealthPeriodMetric>> => [
    {
      key: 'label',
      label: 'Метрика',
      render: (m) => <span className="hdt-metric-label">{m.label}</span>,
    },
    {
      key: 'a',
      label: aLabel,
      align: 'right',
      render: (m) => <span className="hdt-metric-value">{formatMetricCell(m.a, m.precision, m.unit)}</span>,
    },
    {
      key: 'b',
      label: bLabel,
      align: 'right',
      render: (m) => <span className="hdt-metric-value">{formatMetricCell(m.b, m.precision, m.unit)}</span>,
    },
    {
      key: 'delta',
      label: 'Δ',
      align: 'right',
      render: (m) => <span className="hdt-delta">{formatMetricDelta(m)}</span>,
    },
    {
      key: 'direction',
      label: 'Направление',
      render: (m) => <StatusTag tone={directionTone(m)}>{healthMetricDirectionLabel(m)}</StatusTag>,
    },
  ];

  const labColumns: Array<LedgerColumn<HealthReportLabOut>> = [
    {
      key: 'date',
      label: 'Дата',
      render: (l) => <span className="hdt-date-cell">{l.date}</span>,
    },
    {
      key: 'marker',
      label: 'Маркер',
      render: (l) => (
        <span className="hdt-marker-cell">
          <b>{l.code}</b> {l.name}
        </span>
      ),
    },
    {
      key: 'value',
      label: 'Значение',
      align: 'right',
      render: (l) => (
        <span className="hdt-metric-value">
          {fmtFixed(l.value, Math.abs(l.value) >= 10 ? 1 : 2)}
          {l.unit ? ` ${l.unit}` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Статус',
      render: (l) => <StatusTag tone={l.status === 'critical_high' ? 'danger' : 'warn'}>{l.statusLabel}</StatusTag>,
    },
  ];

  const zoneColumns: Array<LedgerColumn<HealthReportZone>> = [
    { key: 'label', label: 'Зона', render: (z) => <span className="hdt-zone-cell">{z.label}</span> },
    { key: 'peak', label: 'Пик', align: 'right', render: (z) => `${fmtFixed(z.peak, 1)}/10` },
    { key: 'days', label: 'Дней', align: 'right', render: (z) => z.days },
    { key: 'avg', label: 'Средняя', align: 'right', render: (z) => `${fmtFixed(z.avg, 1)}/10` },
  ];

  const preventionColumns: Array<LedgerColumn<HealthReportPreventionItem>> = [
    {
      key: 'title',
      label: 'Пункт',
      render: (p) => (
        <span className="hdt-prev-cell">
          <span className="hdt-prev-title">{p.title}</span>
          <span className="hdt-prev-detail">{p.detail}</span>
        </span>
      ),
    },
    {
      key: 'state',
      label: 'Статус',
      render: (p) => <StatusTag tone={preventionTone(p.state)}>{p.stateLabel}</StatusTag>,
    },
    {
      key: 'due',
      label: 'Срок',
      render: (p) => <span className="hdt-date-cell">{p.dueDate || '—'}</span>,
    },
  ];

  return (
    <div className="health-dynamics">
      <StageTitle
        title="Динамика"
        hint="Единый таймлайн событий, сравнение периодов, отчёт за 30/90 дней и эпизоды боли — только по вашим данным."
      />

      <SegTextTabs<DynTab> items={DYN_TABS} value={tab} onChange={setTab} ariaLabel="Разделы динамики" idPrefix="hdt" />

      {tab === 'timeline' ? (
        <div id="hdt-panel-timeline" role="tabpanel" aria-labelledby="hdt-tab-timeline">
          <Worksheet
            label="D1 · Единый таймлайн"
            desc="Анализы, дневник, вес, аннотации и профилактика — по датам, новые сверху"
          >
            <div className="hdt-filters">
              <SegTextTabs<RangeKey>
                items={RANGE_TABS}
                value={range}
                onChange={setRange}
                ariaLabel="Диапазон таймлайна"
                idPrefix="hdt-range"
              />
              <SegTextTabs<KindKey>
                items={KIND_TABS}
                value={kind}
                onChange={setKind}
                ariaLabel="Вид событий таймлайна"
                idPrefix="hdt-kind"
              />
            </div>
            <p className="hdt-timeline-count" role="status">
              Событий: <b>{timeline.length}</b> {rangeCaption(range)}.
            </p>
            {timeline.length === 0 ? (
              <EmptyState
                title="Событий нет"
                hint="За выбранный период и вид событий данных нет: добавьте записи в дневник здоровья, вес, анализы или отметьте события курса и БАД."
              />
            ) : (
              <ol className="hdt-timeline" aria-label="Единый таймлайн здоровья">
                {timeline.slice(0, TIMELINE_LIMIT).map((ev) => (
                  <li key={ev.id} className="hdt-event" data-kind={ev.kind} data-tone={ev.tone}>
                    <div className="hdt-event-head">
                      <span className="hdt-event-date">{ev.date}</span>
                      <StatusTag tone={ev.tone}>{HEALTH_TIMELINE_KIND_LABELS[ev.kind]}</StatusTag>
                      <strong className="hdt-event-title">{ev.title}</strong>
                    </div>
                    {ev.detail ? <p className="hdt-event-detail">{ev.detail}</p> : null}
                    <span className="hdt-event-source">Источник: {ev.source}</span>
                  </li>
                ))}
              </ol>
            )}
            {timeline.length > TIMELINE_LIMIT ? (
              <p className="hdt-muted">
                Показаны первые {TIMELINE_LIMIT} из {timeline.length} — сузьте диапазон или вид событий.
              </p>
            ) : null}
            {onOpenSection ? (
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('labs')}>
                  Открыть анализы
                </button>
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('body')}>
                  Открыть карту боли
                </button>
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="ghost"
                  onClick={() => onOpenSection('prevention')}
                >
                  Открыть профилактику
                </button>
              </ActionRow>
            ) : null}
          </Worksheet>
        </div>
      ) : null}

      {tab === 'compare' ? (
        <div id="hdt-panel-compare" role="tabpanel" aria-labelledby="hdt-tab-compare">
          <Worksheet
            label="D2 · Сравнение периодов"
            desc="A — прошлый период, B — текущий; Δ = B − A. Оценка «лучше/хуже» — только там, где правило однозначно; вес — без оценки"
          >
            <SegTextTabs<ComparePreset>
              items={COMPARE_TABS}
              value={preset}
              onChange={setPreset}
              ariaLabel="Режим сравнения периодов"
              idPrefix="hdt-compare"
            />
            {preset === 'custom' ? (
              <div className="hdt-date-grid" role="group" aria-label="Произвольные периоды сравнения">
                <Field label="Период A: с" htmlFor="hdt-a-from">
                  <input
                    id="hdt-a-from"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.aFrom}
                    onChange={(e) => setCustom((c) => ({ ...c, aFrom: e.target.value }))}
                  />
                </Field>
                <Field label="Период A: по" htmlFor="hdt-a-to">
                  <input
                    id="hdt-a-to"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.aTo}
                    onChange={(e) => setCustom((c) => ({ ...c, aTo: e.target.value }))}
                  />
                </Field>
                <Field label="Период B: с" htmlFor="hdt-b-from">
                  <input
                    id="hdt-b-from"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.bFrom}
                    onChange={(e) => setCustom((c) => ({ ...c, bFrom: e.target.value }))}
                  />
                </Field>
                <Field label="Период B: по" htmlFor="hdt-b-to">
                  <input
                    id="hdt-b-to"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.bTo}
                    onChange={(e) => setCustom((c) => ({ ...c, bTo: e.target.value }))}
                  />
                </Field>
              </div>
            ) : null}
            <p className="hdt-period-line">
              Период A: <b>{comparison.a.from || '—'}</b> — <b>{comparison.a.to || '—'}</b> ({comparison.a.days} дн.) ·
              Период B: <b>{comparison.b.from || '—'}</b> — <b>{comparison.b.to || '—'}</b> ({comparison.b.days} дн.)
            </p>
            <LedgerTable<HealthPeriodMetric>
              columns={metricColumns(`A · ${comparison.a.days} дн.`, `B · ${comparison.b.days} дн.`)}
              rows={comparison.metrics}
              rowKey={(m) => m.id}
              ariaLabel="Сравнение метрик здоровья по двум периодам"
            />
            {comparison.metrics.every((m) => m.direction === 'nodata') ? (
              <Note tone="warn">
                Недостаточно данных для сравнения — заполните дневник здоровья, вес или загрузите анализы.
              </Note>
            ) : (
              <p className="hdt-muted">
                «Нет данных» — метрика не измерялась в одном из периодов; нули не подставляются.
              </p>
            )}
          </Worksheet>
        </div>
      ) : null}

      {tab === 'report' ? (
        <div id="hdt-panel-report" role="tabpanel" aria-labelledby="hdt-tab-report">
          <Worksheet
            label="D3 · Отчёт за период"
            desc="Сводка, динамика к прошлому периоду, топ-3 изменения, анализы вне нормы, зоны боли, профилактика и выводы"
          >
            <SegTextTabs<ReportDaysKey>
              items={REPORT_TABS}
              value={reportDays}
              onChange={(next) => {
                setReportDays(next);
                setActionStatus('');
              }}
              ariaLabel="Период отчёта"
              idPrefix="hdt-report"
            />
            <p className="hdt-period-line">
              Период: <b>{report.from}</b> — <b>{report.to}</b> · {report.days} дн. · сравнение с{' '}
              <b>{report.previousFrom}</b> — <b>{report.previousTo}</b>
            </p>
            <div className="hdt-figures">
              <MetricFigure value={report.counts.events} label="событий" />
              <MetricFigure
                value={report.counts.painDays}
                label="дней с болью"
                tone={report.counts.painDays > 0 ? 'warn' : 'neutral'}
              />
              <MetricFigure
                value={report.counts.symptomDays}
                label="дней с симптомами"
                tone={report.counts.symptomDays > 0 ? 'warn' : 'neutral'}
              />
              <MetricFigure
                value={report.counts.labsOut}
                label="маркеров вне нормы"
                tone={report.counts.labsOut > 0 ? 'danger' : 'ok'}
              />
              <MetricFigure value={report.counts.weightPoints} label="точек веса" />
              <MetricFigure value={report.counts.episodes} label="эпизодов" />
              <MetricFigure
                value={report.counts.preventionOverdue}
                label="просрочено профилактики"
                tone={report.counts.preventionOverdue > 0 ? 'danger' : 'ok'}
              />
            </div>
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                data-kind="primary"
                onClick={() => {
                  void onPrintReport();
                }}
              >
                Печать / PDF
              </button>
              <button
                type="button"
                className="tstudio-btn"
                onClick={() => {
                  void onCsvReport();
                }}
              >
                CSV
              </button>
            </ActionRow>
            {actionStatus ? (
              <p className="hdt-status" role="status">
                {actionStatus}
              </p>
            ) : null}

            <strong className="hdt-subhead">Динамика к прошлому периоду</strong>
            <LedgerTable<HealthPeriodMetric>
              columns={metricColumns(`A · прошлые ${report.days} дн.`, `B · текущие ${report.days} дн.`)}
              rows={report.metrics}
              rowKey={(m) => m.id}
              ariaLabel="Динамика метрик в отчёте за период"
            />

            <strong className="hdt-subhead">Топ-3 изменения</strong>
            {report.topChanges.length === 0 ? (
              <p className="hdt-muted">Существенных изменений между периодами нет или данных недостаточно.</p>
            ) : (
              <ul className="hdt-changes" aria-label="Топ-3 изменения за период">
                {report.topChanges.map((m) => (
                  <li key={m.id}>
                    <b>{m.label}</b>: {formatMetricCell(m.a, m.precision, m.unit)} →{' '}
                    {formatMetricCell(m.b, m.precision, m.unit)} · {formatMetricDelta(m)} ·{' '}
                    <StatusTag tone={directionTone(m)}>{healthMetricDirectionLabel(m)}</StatusTag>
                  </li>
                ))}
              </ul>
            )}

            <strong className="hdt-subhead">Анализы вне нормы</strong>
            {report.labsOut.length === 0 ? (
              <p className="hdt-muted">
                {report.counts.labVisits === 0 ? 'Анализов за период нет.' : 'Маркеров вне нормы не выявлено.'}
              </p>
            ) : (
              <LedgerTable<HealthReportLabOut>
                columns={labColumns}
                rows={report.labsOut}
                rowKey={(l) => `${l.date}:${l.code}`}
                ariaLabel="Анализы вне нормы за период"
              />
            )}

            <strong className="hdt-subhead">Топ зон боли</strong>
            {report.topPainZones.length === 0 ? (
              <p className="hdt-muted">Зон боли за период нет.</p>
            ) : (
              <LedgerTable<HealthReportZone>
                columns={zoneColumns}
                rows={report.topPainZones}
                rowKey={(z) => z.zone}
                ariaLabel="Топ зон боли за период"
              />
            )}

            <strong className="hdt-subhead">Профилактика</strong>
            {report.prevention.length === 0 ? (
              <p className="hdt-muted">Активных пунктов профилактики нет.</p>
            ) : (
              <LedgerTable<HealthReportPreventionItem>
                columns={preventionColumns}
                rows={report.prevention}
                rowKey={(p) => p.id}
                ariaLabel="Профилактика в отчёте за период"
              />
            )}

            <strong className="hdt-subhead">Выводы и рекомендации</strong>
            <ol className="hdt-conclusions" aria-label="Выводы по отчёту за период">
              {report.conclusions.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ol>
            <Note tone="neutral" source="дневник здоровья, анализы, вес, профилактика">
              Отчёт информационный и не является диагнозом; интерпретацию анализов и боли обсуждайте с врачом.
            </Note>
          </Worksheet>
        </div>
      ) : null}

      {tab === 'episodes' ? (
        <div id="hdt-panel-episodes" role="tabpanel" aria-labelledby="hdt-tab-episodes">
          <Worksheet
            label="D4 · Эпизоды боли и симптомов"
            desc="Дни с болью/симптомами в эпизодах: разрыв больше 7 дней начинает новый эпизод; статус — активный / недавний / завершён"
          >
            <p className="hdt-ep-summary">
              Всего эпизодов: <b>{episodeSummary.total}</b> · активных: {episodeSummary.active} · недавних:{' '}
              {episodeSummary.recent} · завершённых: {episodeSummary.resolved}
            </p>
            {episodes.length === 0 ? (
              <EmptyState
                title="Эпизодов нет"
                hint="В дневнике здоровья пока нет дней с болью или симптомами — эпизоды появятся автоматически по записям."
              />
            ) : (
              <ul className="hdt-episodes" aria-label="Эпизоды боли и симптомов">
                {episodes.map((ep) => (
                  <li key={ep.id} className="hdt-episode" data-status={ep.status} data-episode-id={ep.id}>
                    <details>
                      <summary className="hdt-episode-summary">
                        <StatusTag tone={episodeStatusTone(ep.status)}>
                          {HEALTH_EPISODE_STATUS_LABELS[ep.status]}
                        </StatusTag>
                        <strong className="hdt-episode-range">
                          {ep.start} — {ep.end}
                        </strong>
                        <span className="hdt-episode-days">{ep.days} дн.</span>
                        <span className="hdt-episode-peak">пик {fmtFixed(ep.peakPain, 1)}/10</span>
                        {ep.zones[0] ? <span className="hdt-episode-zone-top">{ep.zones[0].label}</span> : null}
                      </summary>
                      <div className="hdt-episode-body">
                        {ep.zones.length > 0 ? (
                          <p className="hdt-episode-line">
                            <span className="hdt-episode-k">Зоны:</span>{' '}
                            {ep.zones.map((z) => `${z.label} — ${fmtFixed(z.peak, 1)}/10`).join(' · ')}
                          </p>
                        ) : null}
                        {ep.symptoms.length > 0 ? (
                          <p className="hdt-episode-line">
                            <span className="hdt-episode-k">Симптомы:</span> {ep.symptoms.join(', ')}
                          </p>
                        ) : null}
                        <p className="hdt-episode-line">
                          <span className="hdt-episode-k">Связанные события:</span>{' '}
                          {ep.linkedAnnotations.length > 0
                            ? ep.linkedAnnotations.map((a) => `${a.date} ${a.label}`).join(' · ')
                            : 'нет аннотаций в датах эпизода'}
                        </p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Worksheet>
        </div>
      ) : null}
    </div>
  );
};

export default StudioHealthDynamicsSection;
