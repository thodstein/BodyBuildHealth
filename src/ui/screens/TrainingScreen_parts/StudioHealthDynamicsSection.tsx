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
import { useHealthT } from './health-studio-i18n';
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

function rangeCaption(range: RangeKey, t: (ru: string, en: string) => string): string {
  if (range === 'all') return t('за всё время', 'all time');
  return t(`за ${range} дн.`, `over ${range} days`);
}

export const StudioHealthDynamicsSection: React.FC<StudioHealthDynamicsSectionProps> = ({ onOpenSection }) => {
  const { t } = useHealthT();
  const linked = useDataLink();
  const dynTabs: Array<SegTabItem<DynTab>> = [
    { id: 'timeline', label: t('D1 · Таймлайн', 'D1 · Timeline') },
    { id: 'compare', label: t('D2 · Сравнение', 'D2 · Compare') },
    { id: 'report', label: t('D3 · Отчёт', 'D3 · Report') },
    { id: 'episodes', label: t('D4 · Эпизоды', 'D4 · Episodes') },
  ];
  const rangeTabs: Array<SegTabItem<RangeKey>> = [
    { id: '7', label: t('7 дней', '7 days') },
    { id: '30', label: t('30 дней', '30 days') },
    { id: '90', label: t('90 дней', '90 days') },
    { id: 'all', label: t('Всё', 'All') },
  ];
  const kindTabs: Array<SegTabItem<KindKey>> = [
    { id: 'all', label: t('Все', 'All') },
    ...HEALTH_TIMELINE_KINDS.map((k) => ({ id: k, label: HEALTH_TIMELINE_KIND_LABELS[k] })),
  ];
  const compareTabs: Array<SegTabItem<ComparePreset>> = [
    { id: '30', label: t('30 к 30', '30 vs 30') },
    { id: '90', label: t('90 к 90', '90 vs 90') },
    { id: 'custom', label: t('Свои даты', 'Custom dates') },
  ];
  const reportTabs: Array<SegTabItem<ReportDaysKey>> = [
    { id: '30', label: t('30 дней', '30 days') },
    { id: '90', label: t('90 дней', '90 days') },
  ];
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
          ? t(
              'Не удалось сохранить CSV — проверьте разрешение на запись файлов.',
              'Could not save CSV — check file write permission.',
            )
          : t(`CSV отчёта за ${days} дн. сохранён.`, `Report CSV for ${days} days saved.`),
      );
      return;
    }
    if (outcome === 'saved') {
      setActionStatus(
        t(
          `Отчёт за ${days} дн. открыт для печати или сохранён файлом.`,
          `Report for ${days} days opened for printing or saved as a file.`,
        ),
      );
    } else if (outcome === 'copied') {
      setActionStatus(
        t(
          'Окно печати недоступно — текст отчёта скопирован в буфер.',
          'Print window unavailable — report text copied to clipboard.',
        ),
      );
    } else if (outcome === 'shared') {
      setActionStatus(
        t(
          'Окно печати недоступно — текст отчёта отправлен через «Поделиться».',
          'Print window unavailable — report text sent via “Share”.',
        ),
      );
    } else {
      setActionStatus(
        t(
          'Не удалось открыть печать — проверьте блокировку всплывающих окон.',
          'Could not open print — check the pop-up blocker.',
        ),
      );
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
      setActionStatus(t('Не удалось открыть печать отчёта.', 'Could not open report print.'));
    }
  };

  const onCsvReport = async () => {
    try {
      const outcome = await saveCsvApk(`${healthReportFileBase(report)}.csv`, buildHealthPeriodReportCsv(report));
      applyOutcomeStatus(outcome, 'csv', report.days);
    } catch {
      setActionStatus(t('Не удалось сохранить CSV отчёта.', 'Could not save report CSV.'));
    }
  };

  const metricColumns = (aLabel: string, bLabel: string): Array<LedgerColumn<HealthPeriodMetric>> => [
    {
      key: 'label',
      label: t('Метрика', 'Metric'),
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
      label: t('Направление', 'Direction'),
      render: (m) => <StatusTag tone={directionTone(m)}>{healthMetricDirectionLabel(m)}</StatusTag>,
    },
  ];

  const labColumns: Array<LedgerColumn<HealthReportLabOut>> = [
    {
      key: 'date',
      label: t('Дата', 'Date'),
      render: (l) => <span className="hdt-date-cell">{l.date}</span>,
    },
    {
      key: 'marker',
      label: t('Маркер', 'Marker'),
      render: (l) => (
        <span className="hdt-marker-cell">
          <b>{l.code}</b> {l.name}
        </span>
      ),
    },
    {
      key: 'value',
      label: t('Значение', 'Value'),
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
      label: t('Статус', 'Status'),
      render: (l) => <StatusTag tone={l.status === 'critical_high' ? 'danger' : 'warn'}>{l.statusLabel}</StatusTag>,
    },
  ];

  const zoneColumns: Array<LedgerColumn<HealthReportZone>> = [
    { key: 'label', label: t('Зона', 'Zone'), render: (z) => <span className="hdt-zone-cell">{z.label}</span> },
    { key: 'peak', label: t('Пик', 'Peak'), align: 'right', render: (z) => `${fmtFixed(z.peak, 1)}/10` },
    { key: 'days', label: t('Дней', 'Days'), align: 'right', render: (z) => z.days },
    { key: 'avg', label: t('Средняя', 'Average'), align: 'right', render: (z) => `${fmtFixed(z.avg, 1)}/10` },
  ];

  const preventionColumns: Array<LedgerColumn<HealthReportPreventionItem>> = [
    {
      key: 'title',
      label: t('Пункт', 'Item'),
      render: (p) => (
        <span className="hdt-prev-cell">
          <span className="hdt-prev-title">{p.title}</span>
          <span className="hdt-prev-detail">{p.detail}</span>
        </span>
      ),
    },
    {
      key: 'state',
      label: t('Статус', 'Status'),
      render: (p) => <StatusTag tone={preventionTone(p.state)}>{p.stateLabel}</StatusTag>,
    },
    {
      key: 'due',
      label: t('Срок', 'Due'),
      render: (p) => <span className="hdt-date-cell">{p.dueDate || '—'}</span>,
    },
  ];

  return (
    <div className="health-dynamics">
      <StageTitle
        title={t('Динамика', 'Dynamics')}
        hint={t(
          'Единый таймлайн событий, сравнение периодов, отчёт за 30/90 дней и эпизоды боли — только по вашим данным.',
          'Unified event timeline, period comparison, 30/90-day report and pain episodes — from your data only.',
        )}
      />

      <SegTextTabs<DynTab>
        items={dynTabs}
        value={tab}
        onChange={setTab}
        ariaLabel={t('Разделы динамики', 'Dynamics sections')}
        idPrefix="hdt"
      />

      {tab === 'timeline' ? (
        <div id="hdt-panel-timeline" role="tabpanel" aria-labelledby="hdt-tab-timeline">
          <Worksheet
            label={t('D1 · Единый таймлайн', 'D1 · Unified timeline')}
            desc={t(
              'Анализы, дневник, вес, аннотации и профилактика — по датам, новые сверху',
              'Labs, diary, weight, annotations and prevention — by date, newest first',
            )}
          >
            <div className="hdt-filters">
              <SegTextTabs<RangeKey>
                items={rangeTabs}
                value={range}
                onChange={setRange}
                ariaLabel={t('Диапазон таймлайна', 'Timeline range')}
                idPrefix="hdt-range"
              />
              <SegTextTabs<KindKey>
                items={kindTabs}
                value={kind}
                onChange={setKind}
                ariaLabel={t('Вид событий таймлайна', 'Timeline event type')}
                idPrefix="hdt-kind"
              />
            </div>
            <p className="hdt-timeline-count" role="status">
              {t('Событий:', 'Events:')} <b>{timeline.length}</b> {rangeCaption(range, t)}.
            </p>
            {timeline.length === 0 ? (
              <EmptyState
                title={t('Событий нет', 'No events')}
                hint={t(
                  'За выбранный период и вид событий данных нет: добавьте записи в дневник здоровья, вес, анализы или отметьте события курса и БАД.',
                  'No data for the selected period and event type: add health diary entries, weight, labs or mark course and supplement events.',
                )}
              />
            ) : (
              <ol className="hdt-timeline" aria-label={t('Единый таймлайн здоровья', 'Unified health timeline')}>
                {timeline.slice(0, TIMELINE_LIMIT).map((ev) => (
                  <li key={ev.id} className="hdt-event" data-kind={ev.kind} data-tone={ev.tone}>
                    <div className="hdt-event-head">
                      <span className="hdt-event-date">{ev.date}</span>
                      <StatusTag tone={ev.tone}>{HEALTH_TIMELINE_KIND_LABELS[ev.kind]}</StatusTag>
                      <strong className="hdt-event-title">{ev.title}</strong>
                    </div>
                    {ev.detail ? <p className="hdt-event-detail">{ev.detail}</p> : null}
                    <span className="hdt-event-source">
                      {t('Источник:', 'Source:')} {ev.source}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {timeline.length > TIMELINE_LIMIT ? (
              <p className="hdt-muted">
                {t(
                  `Показаны первые ${TIMELINE_LIMIT} из ${timeline.length} — сузьте диапазон или вид событий.`,
                  `Showing the first ${TIMELINE_LIMIT} of ${timeline.length} — narrow the range or event type.`,
                )}
              </p>
            ) : null}
            {onOpenSection ? (
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('labs')}>
                  {t('Открыть анализы', 'Open labs')}
                </button>
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('body')}>
                  {t('Открыть карту боли', 'Open pain map')}
                </button>
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="ghost"
                  onClick={() => onOpenSection('prevention')}
                >
                  {t('Открыть профилактику', 'Open prevention')}
                </button>
              </ActionRow>
            ) : null}
          </Worksheet>
        </div>
      ) : null}

      {tab === 'compare' ? (
        <div id="hdt-panel-compare" role="tabpanel" aria-labelledby="hdt-tab-compare">
          <Worksheet
            label={t('D2 · Сравнение периодов', 'D2 · Period comparison')}
            desc={t(
              'A — прошлый период, B — текущий; Δ = B − A. Оценка «лучше/хуже» — только там, где правило однозначно; вес — без оценки',
              'A — previous period, B — current; Δ = B − A. “better/worse” only where the rule is unambiguous; weight is unjudged',
            )}
          >
            <SegTextTabs<ComparePreset>
              items={compareTabs}
              value={preset}
              onChange={setPreset}
              ariaLabel={t('Режим сравнения периодов', 'Period comparison mode')}
              idPrefix="hdt-compare"
            />
            {preset === 'custom' ? (
              <div
                className="hdt-date-grid"
                role="group"
                aria-label={t('Произвольные периоды сравнения', 'Custom comparison periods')}
              >
                <Field label={t('Период A: с', 'Period A: from')} htmlFor="hdt-a-from">
                  <input
                    id="hdt-a-from"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.aFrom}
                    onChange={(e) => setCustom((c) => ({ ...c, aFrom: e.target.value }))}
                  />
                </Field>
                <Field label={t('Период A: по', 'Period A: to')} htmlFor="hdt-a-to">
                  <input
                    id="hdt-a-to"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.aTo}
                    onChange={(e) => setCustom((c) => ({ ...c, aTo: e.target.value }))}
                  />
                </Field>
                <Field label={t('Период B: с', 'Period B: from')} htmlFor="hdt-b-from">
                  <input
                    id="hdt-b-from"
                    className="tstudio-input hdt-date-input"
                    type="date"
                    value={custom.bFrom}
                    onChange={(e) => setCustom((c) => ({ ...c, bFrom: e.target.value }))}
                  />
                </Field>
                <Field label={t('Период B: по', 'Period B: to')} htmlFor="hdt-b-to">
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
              {t('Период A:', 'Period A:')} <b>{comparison.a.from || '—'}</b> — <b>{comparison.a.to || '—'}</b> (
              {comparison.a.days} {t('дн.', 'days')}) · {t('Период B:', 'Period B:')} <b>{comparison.b.from || '—'}</b>{' '}
              — <b>{comparison.b.to || '—'}</b> ({comparison.b.days} {t('дн.', 'days')})
            </p>
            <LedgerTable<HealthPeriodMetric>
              columns={metricColumns(
                t(`A · ${comparison.a.days} дн.`, `A · ${comparison.a.days} days`),
                t(`B · ${comparison.b.days} дн.`, `B · ${comparison.b.days} days`),
              )}
              rows={comparison.metrics}
              rowKey={(m) => m.id}
              ariaLabel={t('Сравнение метрик здоровья по двум периодам', 'Health metric comparison across two periods')}
            />
            {comparison.metrics.every((m) => m.direction === 'nodata') ? (
              <Note tone="warn">
                {t(
                  'Недостаточно данных для сравнения — заполните дневник здоровья, вес или загрузите анализы.',
                  'Not enough data to compare — fill in the health diary, weight or upload labs.',
                )}
              </Note>
            ) : (
              <p className="hdt-muted">
                {t(
                  '«Нет данных» — метрика не измерялась в одном из периодов; нули не подставляются.',
                  '“No data” — the metric was not measured in one of the periods; zeros are not substituted.',
                )}
              </p>
            )}
          </Worksheet>
        </div>
      ) : null}

      {tab === 'report' ? (
        <div id="hdt-panel-report" role="tabpanel" aria-labelledby="hdt-tab-report">
          <Worksheet
            label={t('D3 · Отчёт за период', 'D3 · Period report')}
            desc={t(
              'Сводка, динамика к прошлому периоду, топ-3 изменения, анализы вне нормы, зоны боли, профилактика и выводы',
              'Summary, change vs the previous period, top-3 changes, out-of-range labs, pain zones, prevention and conclusions',
            )}
          >
            <SegTextTabs<ReportDaysKey>
              items={reportTabs}
              value={reportDays}
              onChange={(next) => {
                setReportDays(next);
                setActionStatus('');
              }}
              ariaLabel={t('Период отчёта', 'Report period')}
              idPrefix="hdt-report"
            />
            <p className="hdt-period-line">
              {t('Период:', 'Period:')} <b>{report.from}</b> — <b>{report.to}</b> · {report.days} {t('дн.', 'days')} ·{' '}
              {t('сравнение с', 'compared with')} <b>{report.previousFrom}</b> — <b>{report.previousTo}</b>
            </p>
            <div className="hdt-figures">
              <MetricFigure value={report.counts.events} label={t('событий', 'events')} />
              <MetricFigure
                value={report.counts.painDays}
                label={t('дней с болью', 'pain days')}
                tone={report.counts.painDays > 0 ? 'warn' : 'neutral'}
              />
              <MetricFigure
                value={report.counts.symptomDays}
                label={t('дней с симптомами', 'symptom days')}
                tone={report.counts.symptomDays > 0 ? 'warn' : 'neutral'}
              />
              <MetricFigure
                value={report.counts.labsOut}
                label={t('маркеров вне нормы', 'out-of-range markers')}
                tone={report.counts.labsOut > 0 ? 'danger' : 'ok'}
              />
              <MetricFigure value={report.counts.weightPoints} label={t('точек веса', 'weight points')} />
              <MetricFigure value={report.counts.episodes} label={t('эпизодов', 'episodes')} />
              <MetricFigure
                value={report.counts.preventionOverdue}
                label={t('просрочено профилактики', 'prevention overdue')}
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
                {t('Печать / PDF', 'Print / PDF')}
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

            <strong className="hdt-subhead">{t('Динамика к прошлому периоду', 'Change vs previous period')}</strong>
            <LedgerTable<HealthPeriodMetric>
              columns={metricColumns(
                t(`A · прошлые ${report.days} дн.`, `A · previous ${report.days} days`),
                t(`B · текущие ${report.days} дн.`, `B · current ${report.days} days`),
              )}
              rows={report.metrics}
              rowKey={(m) => m.id}
              ariaLabel={t('Динамика метрик в отчёте за период', 'Metric dynamics in the period report')}
            />

            <strong className="hdt-subhead">{t('Топ-3 изменения', 'Top-3 changes')}</strong>
            {report.topChanges.length === 0 ? (
              <p className="hdt-muted">
                {t(
                  'Существенных изменений между периодами нет или данных недостаточно.',
                  'No significant change between periods or not enough data.',
                )}
              </p>
            ) : (
              <ul className="hdt-changes" aria-label={t('Топ-3 изменения за период', 'Top-3 changes over the period')}>
                {report.topChanges.map((m) => (
                  <li key={m.id}>
                    <b>{m.label}</b>: {formatMetricCell(m.a, m.precision, m.unit)} →{' '}
                    {formatMetricCell(m.b, m.precision, m.unit)} · {formatMetricDelta(m)} ·{' '}
                    <StatusTag tone={directionTone(m)}>{healthMetricDirectionLabel(m)}</StatusTag>
                  </li>
                ))}
              </ul>
            )}

            <strong className="hdt-subhead">{t('Анализы вне нормы', 'Out-of-range labs')}</strong>
            {report.labsOut.length === 0 ? (
              <p className="hdt-muted">
                {report.counts.labVisits === 0
                  ? t('Анализов за период нет.', 'No labs for the period.')
                  : t('Маркеров вне нормы не выявлено.', 'No out-of-range markers found.')}
              </p>
            ) : (
              <LedgerTable<HealthReportLabOut>
                columns={labColumns}
                rows={report.labsOut}
                rowKey={(l) => `${l.date}:${l.code}`}
                ariaLabel={t('Анализы вне нормы за период', 'Out-of-range labs for the period')}
              />
            )}

            <strong className="hdt-subhead">{t('Топ зон боли', 'Top pain zones')}</strong>
            {report.topPainZones.length === 0 ? (
              <p className="hdt-muted">{t('Зон боли за период нет.', 'No pain zones for the period.')}</p>
            ) : (
              <LedgerTable<HealthReportZone>
                columns={zoneColumns}
                rows={report.topPainZones}
                rowKey={(z) => z.zone}
                ariaLabel={t('Топ зон боли за период', 'Top pain zones for the period')}
              />
            )}

            <strong className="hdt-subhead">{t('Профилактика', 'Prevention')}</strong>
            {report.prevention.length === 0 ? (
              <p className="hdt-muted">{t('Активных пунктов профилактики нет.', 'No active prevention items.')}</p>
            ) : (
              <LedgerTable<HealthReportPreventionItem>
                columns={preventionColumns}
                rows={report.prevention}
                rowKey={(p) => p.id}
                ariaLabel={t('Профилактика в отчёте за период', 'Prevention in the period report')}
              />
            )}

            <strong className="hdt-subhead">{t('Выводы и рекомендации', 'Conclusions and recommendations')}</strong>
            <ol
              className="hdt-conclusions"
              aria-label={t('Выводы по отчёту за период', 'Conclusions for the period report')}
            >
              {report.conclusions.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ol>
            <Note
              tone="neutral"
              source={t('дневник здоровья, анализы, вес, профилактика', 'health diary, labs, weight, prevention')}
            >
              {t(
                'Отчёт информационный и не является диагнозом; интерпретацию анализов и боли обсуждайте с врачом.',
                'This report is informational and not a diagnosis; discuss lab and pain interpretation with your doctor.',
              )}
            </Note>
          </Worksheet>
        </div>
      ) : null}

      {tab === 'episodes' ? (
        <div id="hdt-panel-episodes" role="tabpanel" aria-labelledby="hdt-tab-episodes">
          <Worksheet
            label={t('D4 · Эпизоды боли и симптомов', 'D4 · Pain and symptom episodes')}
            desc={t(
              'Дни с болью/симптомами в эпизодах: разрыв больше 7 дней начинает новый эпизод; статус — активный / недавний / завершён',
              'Days with pain/symptoms grouped into episodes: a gap over 7 days starts a new episode; status — active / recent / resolved',
            )}
          >
            <p className="hdt-ep-summary">
              {t('Всего эпизодов:', 'Total episodes:')} <b>{episodeSummary.total}</b> · {t('активных:', 'active:')}{' '}
              {episodeSummary.active} · {t('недавних:', 'recent:')} {episodeSummary.recent} ·{' '}
              {t('завершённых:', 'resolved:')} {episodeSummary.resolved}
            </p>
            {episodes.length === 0 ? (
              <EmptyState
                title={t('Эпизодов нет', 'No episodes')}
                hint={t(
                  'В дневнике здоровья пока нет дней с болью или симптомами — эпизоды появятся автоматически по записям.',
                  'The health diary has no days with pain or symptoms yet — episodes appear automatically from entries.',
                )}
              />
            ) : (
              <ul className="hdt-episodes" aria-label={t('Эпизоды боли и симптомов', 'Pain and symptom episodes')}>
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
                        <span className="hdt-episode-days">
                          {ep.days} {t('дн.', 'days')}
                        </span>
                        <span className="hdt-episode-peak">
                          {t('пик', 'peak')} {fmtFixed(ep.peakPain, 1)}/10
                        </span>
                        {ep.zones[0] ? <span className="hdt-episode-zone-top">{ep.zones[0].label}</span> : null}
                      </summary>
                      <div className="hdt-episode-body">
                        {ep.zones.length > 0 ? (
                          <p className="hdt-episode-line">
                            <span className="hdt-episode-k">{t('Зоны:', 'Zones:')}</span>{' '}
                            {ep.zones.map((z) => `${z.label} — ${fmtFixed(z.peak, 1)}/10`).join(' · ')}
                          </p>
                        ) : null}
                        {ep.symptoms.length > 0 ? (
                          <p className="hdt-episode-line">
                            <span className="hdt-episode-k">{t('Симптомы:', 'Symptoms:')}</span>{' '}
                            {ep.symptoms.join(', ')}
                          </p>
                        ) : null}
                        <p className="hdt-episode-line">
                          <span className="hdt-episode-k">{t('Связанные события:', 'Linked events:')}</span>{' '}
                          {ep.linkedAnnotations.length > 0
                            ? ep.linkedAnnotations.map((a) => `${a.date} ${a.label}`).join(' · ')
                            : t('нет аннотаций в датах эпизода', 'no annotations on episode dates')}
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
