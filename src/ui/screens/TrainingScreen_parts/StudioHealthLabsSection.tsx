/**
 * StudioHealthLabsSection.tsx — раздел «Анализы» студии «Здоровье» (HS-волна 1).
 *
 * L1: панели анализов со статусом (12 групп: «N из M в норме», отклонения, критические).
 * L2: диапазоны без вранья — лаборатория / приложение / на курсе, конфликт явно.
 * L3: тренд маркера с разметкой событий (курс, инъекции, ПКТ, БАД, симптомы).
 * L4: сравнение «до/после» — последние значения маркеров в периоде B против A
 *     (`labs-compare.engine`, флаги по нормам приложения/бланка).
 * L5: план добора анализов (фаза + триггеры активных препаратов).
 * L6: очередь импорта «распознано → проверь → подтверждено» (запись в labs_log).
 * L7: скоры и индексы карточками (HOMA-IR, FIB-4, eGFR, HCT, ИМТ).
 * L8: «Спроси почему» — правила-объяснения без LLM + лист `HealthExplainSheet`.
 * L9: отчёт по анализам — печать/PDF (HTML), CSV и текст (`labs-report.engine`).
 * Встраивает существующий `LabsScreen` (5 подвкладок) в оболочку студии без дублирования:
 * старт с рабочих вкладок (`initialSubTab="current"`, `embedded`), hero-обложка скрыта.
 */
import React, { useMemo, useState } from 'react';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { db } from '../../../core/db';
import { notifyDataChange, useDataLink } from '../../../core/data-link';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import { applyLabsSummaryToProfile } from '../../../core/labs-profile-sync';
import { printHtmlApk, saveCsvApk, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import { getInjectionDiary } from '../../../engines/injection-diary.engine';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../../../engines/health-diary.engine';
import { evaluateClinicalRiskScores } from '../../../engines/clinical-risk-scores';
import { buildLabPanels, type LabPanelRow } from '../../../engines/studios/labs-panels.engine';
import { buildHealthScoreCards } from '../../../engines/studios/health-score-cards.engine';
import { buildReferenceTriples } from '../../../engines/studios/lab-reference-conflict';
import { buildHealthAnnotations } from '../../../engines/studios/health-annotations';
import { buildLabsGapPlan } from '../../../engines/studios/labs-gap-plan';
import {
  compareLabsBeforeAfter,
  type LabCompareDirection,
  type LabCompareFlag,
  type LabCompareMarker,
  type LabComparePoint,
} from '../../../engines/studios/labs-compare.engine';
import {
  listExplainableFindings,
  type ExplainCtx,
  type ExplainableFinding,
} from '../../../engines/studios/health-explain.engine';
import {
  buildLabsReport,
  labsReportToCsv,
  labsReportToText,
  renderLabsReportHtml,
} from '../../../engines/studios/labs-report.engine';
import {
  addLabQueueEntry,
  clearResolvedLabQueue,
  getLabImportQueue,
  queueEntryToLabPoint,
  setLabQueueStatus,
  type LabQueueEntry,
} from '../../../engines/studios/lab-import-queue';
import { shareOrCopyText } from '../NutritionScreen_parts/IndividualPlan/planner-day-print';
import { HealthExplainSheet } from './HealthExplainSheet';
import { HealthTrendAnnotated } from './HealthTrendAnnotated';
import {
  ActionRow,
  EmptyState,
  Field,
  LedgerTable,
  MetricFigure,
  SkeletonLines,
  StatusTag,
  Worksheet,
  type LedgerColumn,
} from './StudioKit';
import './StudioHealthLabsExtras.css';

const LabsScreenLazy = React.lazy(() => import('../LabsScreen').then((m) => ({ default: m.LabsScreen })));

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

function panelTone(status: LabPanelRow['status']): Tone {
  if (status === 'alert') return 'danger';
  if (status === 'watch') return 'warn';
  return 'ok';
}

function fmtValue(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

const RANGE_LIMIT = 8;
const GAP_LIMIT = 18;
/** Окно периода B по умолчанию — 30 дней до последнего бланка (A — всё раньше). */
const COMPARE_WINDOW_DAYS = 30;

const COMPARE_FLAG_LABELS: Record<LabCompareFlag, string> = {
  low: 'ниже нормы',
  normal: 'норма',
  high: 'выше нормы',
  unknown: 'нет нормы',
};

const COMPARE_DIRECTION_LABELS: Record<LabCompareDirection, string> = {
  better: 'лучше',
  worse: 'хуже',
  flat: 'без изменений',
  nodata: 'нет данных',
};

function directionTone(d: LabCompareDirection): Tone {
  if (d === 'better') return 'ok';
  if (d === 'worse') return 'danger';
  return 'neutral';
}

function fmtSigned(v: number): string {
  const r = Math.round(v * 10000) / 10000;
  return `${r > 0 ? '+' : ''}${r}`;
}

function fmtPct(p: number | null): string {
  if (p == null || !Number.isFinite(p)) return '—';
  return `${p > 0 ? '+' : ''}${p}%`;
}

function renderComparePoint(p: LabComparePoint | null, unit: string): React.ReactNode {
  if (!p) return <span className="health-labs-compare-none">—</span>;
  return (
    <span className="health-labs-compare-cell">
      <b>{fmtValue(p.value)}</b>
      {unit ? <span>{unit}</span> : null}
      <span className="health-labs-compare-flag" data-flag={p.flag}>
        {COMPARE_FLAG_LABELS[p.flag]}
      </span>
      <small className="health-labs-compare-date">{p.date}</small>
    </span>
  );
}

const COMPARE_COLUMNS: LedgerColumn<LabCompareMarker>[] = [
  {
    key: 'marker',
    label: 'Маркер',
    render: (row) => (
      <span className="health-labs-compare-name">
        <b>{row.name}</b>
        <small>{row.code}</small>
      </span>
    ),
  },
  { key: 'a', label: 'Было (A)', render: (row) => renderComparePoint(row.a, row.unit) },
  { key: 'b', label: 'Стало (B)', render: (row) => renderComparePoint(row.b, row.unit) },
  {
    key: 'delta',
    label: 'Δ',
    align: 'right',
    render: (row) => (
      <span className="health-labs-compare-delta">
        {row.delta != null ? `${fmtSigned(row.delta)}${row.unit ? ` ${row.unit}` : ''}` : '—'}
        {row.delta != null ? <small>{fmtPct(row.deltaPct)}</small> : null}
      </span>
    ),
  },
  {
    key: 'direction',
    label: 'Направление',
    render: (row) => (
      <StatusTag tone={directionTone(row.direction)}>{COMPARE_DIRECTION_LABELS[row.direction]}</StatusTag>
    ),
  },
];

function reportOutcomeText(kind: 'print' | 'csv', out: ApkShareOutcome): string {
  const label = shareOutcomeLabel(out);
  return kind === 'csv' ? `CSV: ${label}` : `Печать / PDF: ${label}`;
}

export const StudioHealthLabsSection: React.FC = () => {
  const linked = useDataLink();
  const [queueTick, setQueueTick] = useState(0);
  const [qCode, setQCode] = useState('');
  const [qValue, setQValue] = useState('');
  const [qUnit, setQUnit] = useState('');
  const [qDate, setQDate] = useState('');
  const [qSource, setQSource] = useState('');
  const [cmpFromInput, setCmpFromInput] = useState('');
  const [cmpToInput, setCmpToInput] = useState('');
  const [explainTarget, setExplainTarget] = useState<ExplainableFinding | null>(null);
  const [reportStatus, setReportStatus] = useState<{ text: string; ok: boolean } | null>(null);

  const summary = useMemo(() => buildLabPanels(linked.labAnalysis?.interpretations || []), [linked.labAnalysis]);
  const personal = (linked.profile?.settings as { personal?: Record<string, unknown> } | undefined)?.personal || {};
  const pAge = Number(personal.age) || null;
  const pSex: 'male' | 'female' = personal.sex === 'female' ? 'female' : 'male';
  const pWeight = Number(personal.weight) || null;
  const pHeight = Number(personal.height) || null;
  const pharma = (linked.profile?.settings as { pharma?: Record<string, unknown> } | undefined)?.pharma || {};

  const scoreCards = useMemo(
    () =>
      buildHealthScoreCards({
        labs: linked.labs,
        labAnalysis: linked.labAnalysis,
        age: pAge,
        sex: pSex,
        weightKg: pWeight,
        heightCm: pHeight,
      }),
    [linked.labs, linked.labAnalysis, pAge, pSex, pWeight, pHeight],
  );
  const ranges = useMemo(() => buildReferenceTriples(linked.labs, pSex), [linked.labs, pSex]);

  const annotations = useMemo(() => {
    let injections: Array<{ date?: string; substance?: string; dose?: string }> = [];
    try {
      injections = getInjectionDiary();
    } catch {
      injections = [];
    }
    let supportDiary: Array<{ date?: string; substances?: Record<string, { taken?: boolean; dose?: number }> }> = [];
    try {
      const parsed = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
      if (Array.isArray(parsed)) supportDiary = parsed;
    } catch {
      supportDiary = [];
    }
    let entries: UnifiedHealthEntry[] = [];
    try {
      entries = getUnifiedHealthEntries();
    } catch {
      entries = [];
    }
    const pctStartDate = typeof pharma.pctStartDate === 'string' ? pharma.pctStartDate : null;
    return buildHealthAnnotations({
      course: linked.course,
      injections,
      supportDiary,
      entries,
      pctStartDate,
    });
  }, [linked.course, pharma.pctStartDate]);

  const gapPlan = useMemo(
    () =>
      buildLabsGapPlan({
        labs: linked.labs,
        phase: typeof pharma.phase === 'string' ? pharma.phase : '',
        course: linked.course,
      }),
    [linked.labs, pharma.phase, linked.course],
  );

  // L4: период B по умолчанию — 30 дней до последнего бланка; период A — всё раньше B.from.
  const latestLabDate = useMemo(() => {
    let best = '';
    for (const p of linked.labs || []) {
      const d = String(p?.date || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > best) best = d;
    }
    return best;
  }, [linked.labs]);
  const cmpTo = cmpToInput || latestLabDate || localIsoDate();
  const cmpFrom = cmpFromInput || shiftIsoDate(cmpTo, -(COMPARE_WINDOW_DAYS - 1));
  const compare = useMemo(
    () => compareLabsBeforeAfter(linked.labs, { from: cmpFrom, to: cmpTo }, undefined, pSex),
    [linked.labs, cmpFrom, cmpTo, pSex],
  );

  // L8: находки для «Спроси почему» — из норм, панелей, скоров L7 и клинических риск-скоров.
  const riskForExplain = useMemo(
    () =>
      evaluateClinicalRiskScores({
        labs: linked.labs,
        age: pAge ?? undefined,
        sex: pSex,
        course: (linked.course || []).map((c) => ({ substanceId: c?.substanceId })),
      }),
    [linked.labs, pAge, pSex, linked.course],
  );
  const findings = useMemo(
    () =>
      listExplainableFindings(linked.labs, {
        sex: pSex,
        age: pAge,
        weightKg: pWeight,
        heightCm: pHeight,
        labAnalysis: linked.labAnalysis,
        scoreCards,
        risk: riskForExplain,
      }),
    [linked.labs, pSex, pAge, pWeight, pHeight, linked.labAnalysis, scoreCards, riskForExplain],
  );
  const explainCtx = useMemo<ExplainCtx>(() => ({ labs: linked.labs, sex: pSex }), [linked.labs, pSex]);

  // L9: отчёт по анализам (HTML/CSV/текст).
  const report = useMemo(() => buildLabsReport(linked.labs, { age: pAge, sex: pSex }), [linked.labs, pAge, pSex]);

  const onPrintReport = async () => {
    try {
      const html = renderLabsReportHtml(report);
      const text = labsReportToText(report);
      const out = await printHtmlApk(html, 'labs-report.html', text);
      setReportStatus({ text: reportOutcomeText('print', out), ok: out !== 'failed' });
    } catch {
      setReportStatus({ text: 'Печать / PDF: не удалось сформировать отчёт.', ok: false });
    }
  };

  const onCsvReport = async () => {
    try {
      const csv = labsReportToCsv(report);
      const out = await saveCsvApk('labs-report.csv', csv);
      setReportStatus({ text: reportOutcomeText('csv', out), ok: out !== 'failed' });
    } catch {
      setReportStatus({ text: 'CSV: не удалось сохранить файл.', ok: false });
    }
  };

  const onCopyReport = async () => {
    try {
      const ok = await shareOrCopyText('Отчёт по анализам', labsReportToText(report));
      setReportStatus({
        text: ok ? 'Текст отчёта скопирован.' : 'Не удалось скопировать — проверьте разрешение буфера обмена.',
        ok,
      });
    } catch {
      setReportStatus({ text: 'Не удалось скопировать — проверьте разрешение буфера обмена.', ok: false });
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const queue = useMemo<LabQueueEntry[]>(() => getLabImportQueue(), [queueTick]);
  const pendingQueue = queue.filter((e) => e.status === 'pending');
  const resolvedCount = queue.length - pendingQueue.length;

  const confirmQueueEntry = async (entry: LabQueueEntry) => {
    try {
      const lab = queueEntryToLabPoint(entry, `lq-${entry.id}-${Date.now().toString(36)}`);
      await db.init();
      await db.put('labs_log', lab);
      try {
        applyLabsSummaryToProfile(
          [{ code: lab.code, value: lab.value, date: lab.date, unit: lab.unit }],
          lab.date,
          localIsoDate(),
          () => getProfile(),
          (patch) => updateProfile(patch as never),
        );
      } catch {
        /* профиль недоступен — запись в labs_log уже сделана */
      }
      setLabQueueStatus(entry.id, 'confirmed');
      notifyDataChange();
    } catch (e) {
      console.error(e);
    }
    setQueueTick((t) => t + 1);
  };

  const submitQueueDraft = () => {
    const value = Number(qValue.replace(',', '.'));
    if (!qCode.trim() || !Number.isFinite(value)) return;
    addLabQueueEntry({
      code: qCode,
      value,
      unit: qUnit.trim(),
      date: qDate || localIsoDate(),
      source: qSource.trim() || 'ручной ввод',
    });
    setQCode('');
    setQValue('');
    setQUnit('');
    setQDate('');
    setQSource('');
    setQueueTick((t) => t + 1);
  };

  const normalPanels = summary.panels.filter((p) => p.status === 'normal').length;
  const measured = summary.measuredPanels;
  const panelsTone: Tone =
    summary.critical > 0 ? 'danger' : summary.outOfRange > 0 ? 'warn' : measured > 0 ? 'ok' : 'neutral';
  const shownRanges = ranges.slice(0, RANGE_LIMIT);
  const conflictCount = ranges.filter((r) => r.hasConflict).length;
  const shownGaps = gapPlan.items.slice(0, GAP_LIMIT);

  return (
    <div className="health-labs">
      <Worksheet
        label="Панели анализов"
        desc="12 клинических групп: сколько маркеров в норме, где отклонения и критические значения"
      >
        {measured === 0 ? (
          <EmptyState
            title="Анализов пока нет"
            hint="Загрузите бланк в разделе ниже — панели, статусы и критические маркеры появятся автоматически."
          />
        ) : (
          <>
            <div className="health-panels-metrics">
              <MetricFigure
                value={`${normalPanels} из ${measured}`}
                label="панелей в норме"
                tone={panelsTone === 'neutral' ? 'neutral' : panelsTone}
              />
              <MetricFigure
                value={`${summary.inRange} из ${summary.totalMarkers}`}
                label="маркеров в норме"
                tone={summary.outOfRange > 0 ? 'warn' : 'ok'}
              />
              <MetricFigure
                value={summary.critical}
                label="критических"
                tone={summary.critical > 0 ? 'danger' : 'ok'}
              />
            </div>
            <ul className="health-panels" aria-label="Панели анализов со статусом">
              {summary.panels.map((p) => (
                <li key={p.id} className="health-panel" data-status={p.status}>
                  <div className="health-panel-head">
                    <span className="health-panel-label">{p.label}</span>
                    <StatusTag tone={panelTone(p.status)}>
                      {p.inRange} из {p.total} в норме
                    </StatusTag>
                  </div>
                  <div className="health-panel-markers">
                    {p.markers.map((m) => (
                      <span
                        key={`${m.code}-${m.status}`}
                        className="health-panel-marker"
                        data-status={m.status}
                        title={`${m.code}: ${fmtValue(m.value)} (${m.status})`}
                      >
                        {m.code} {fmtValue(m.value)}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <p className="health-panels-note">
              Панелей не сдано: {summary.totalPanels - measured} из {summary.totalPanels} — план добора в разделе
              «Профилактика».
            </p>
          </>
        )}
      </Worksheet>

      <Worksheet
        label="Скоры и индексы"
        desc="HOMA-IR, FIB-4, eGFR (CKD-EPI), ступени HCT и ИМТ — формулы приложения, без собственных порогов"
      >
        <ul className="health-score-cards" aria-label="Скоры и индексы">
          {scoreCards.map((c) => (
            <li key={c.id} className="health-score-card" data-status={c.status}>
              <div className="health-score-card-label">{c.label}</div>
              <div className="health-score-card-value">
                {c.value}
                {c.unit ? <small> {c.unit}</small> : null}
              </div>
              <div className="health-score-card-hint">{c.hint}</div>
            </li>
          ))}
        </ul>
      </Worksheet>

      <Worksheet
        label="Диапазоны без вранья"
        desc="Лаборатория / приложение / на курсе — рядом, без усреднения; конфликт границ показан явно"
      >
        {ranges.length === 0 ? (
          <EmptyState
            title="Диапазонов пока нет"
            hint="Загрузите бланк с референсами — покажем референс лаборатории, норму приложения и диапазон на курсе."
          />
        ) : (
          <>
            <p className="health-range-summary">
              Маркеров с диапазонами: <b>{ranges.length}</b>
              {conflictCount > 0 ? (
                <>
                  {' '}
                  · расходятся у <b>{conflictCount}</b>
                </>
              ) : null}
            </p>
            <ul className="health-ranges" aria-label="Диапазоны маркеров">
              {shownRanges.map((t) => (
                <li key={t.code} className="health-range-row" data-conflict={t.hasConflict ? '1' : '0'}>
                  <div className="health-range-head">
                    <span className="health-range-label">{t.label}</span>
                    {t.value != null ? (
                      <span className="health-range-value">
                        {fmtValue(t.value)} {t.unit || ''}
                      </span>
                    ) : null}
                    {t.hasConflict ? <StatusTag tone="warn">Диапазоны расходятся</StatusTag> : null}
                  </div>
                  <div className="health-range-cols">
                    <div className="health-range-col" data-origin="lab">
                      <span className="health-range-origin">Лаборатория</span>
                      <b>{t.lab ? t.lab.text : '—'}</b>
                    </div>
                    <div className="health-range-col" data-origin="app">
                      <span className="health-range-origin">Приложение</span>
                      <b>{t.app ? t.app.text : '—'}</b>
                    </div>
                    <div className="health-range-col" data-origin="on-cycle">
                      <span className="health-range-origin">На курсе</span>
                      <b>{t.onCycle ? t.onCycle.text : '—'}</b>
                    </div>
                  </div>
                  {t.conflicts.length > 0 ? (
                    <ul className="health-range-conflicts">
                      {t.conflicts.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
            {ranges.length > shownRanges.length ? (
              <p className="health-range-more">
                Показаны первые {shownRanges.length} из {ranges.length} — остальные появятся в полном экране анализов.
              </p>
            ) : null}
          </>
        )}
      </Worksheet>

      <Worksheet
        label="Тренд с разметкой событий"
        desc="График маркера: полоса нормы, точки и вертикальные метки — курс, инъекции, ПКТ, БАД, симптомы"
      >
        <HealthTrendAnnotated labs={linked.labs} annotations={annotations} sex={pSex} />
      </Worksheet>

      <Worksheet
        label="План добора анализов"
        desc="Чего не хватает для панели фазы и контроля активных препаратов — по существующим REQUIRED_LABS и триггерам"
      >
        <div className="health-gap-metrics">
          <MetricFigure
            value={`${gapPlan.done} из ${gapPlan.required}`}
            label={`фаза · ${gapPlan.phaseLabel}`}
            tone={gapPlan.coveragePct >= 80 ? 'ok' : gapPlan.coveragePct >= 40 ? 'warn' : 'neutral'}
          />
          <MetricFigure
            value={gapPlan.items.length}
            label="маркеров не хватает"
            tone={gapPlan.items.length > 0 ? 'warn' : 'ok'}
          />
          <MetricFigure
            value={gapPlan.coveragePct}
            unit="%"
            label="покрытие фазы"
            tone={gapPlan.coveragePct >= 80 ? 'ok' : 'neutral'}
          />
        </div>
        {gapPlan.items.length === 0 ? (
          <EmptyState
            title="Панель фазы собрана"
            hint="Недостающих маркеров для выбранной фазы и активных препаратов нет."
          />
        ) : (
          <>
            <ul className="health-gap-list" aria-label="План добора анализов">
              {shownGaps.map((it) => (
                <li key={it.code} className="health-gap-item" data-priority={it.priorities[0]}>
                  <div className="health-gap-head">
                    <span className="health-gap-label">
                      {it.label} <small>{it.code}</small>
                    </span>
                    {it.priorities.includes('drug') ? (
                      <StatusTag tone="danger">препарат</StatusTag>
                    ) : (
                      <StatusTag tone="neutral">фаза</StatusTag>
                    )}
                  </div>
                  <div className="health-gap-reason">
                    {it.reasons[0]}
                    {it.reasons.length > 1 ? ` (+ ещё ${it.reasons.length - 1})` : ''}
                    {it.frequencyWeeks != null ? ` · каждые ${it.frequencyWeeks} нед.` : ''}
                  </div>
                </li>
              ))}
            </ul>
            {gapPlan.items.length > shownGaps.length ? (
              <p className="health-gap-more">
                Показаны первые {shownGaps.length} из {gapPlan.items.length} — остальные в полном экране анализов.
              </p>
            ) : null}
            {gapPlan.drugReasons.length > 0 ? (
              <ul className="health-gap-drug-reasons" aria-label="Почему нужен контроль по препаратам">
                {gapPlan.drugReasons.slice(0, 4).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </Worksheet>

      <Worksheet
        label="Очередь импорта"
        desc="Распознано ИИ/OCR → проверь → подтверждено: подтверждённая строка уходит в журнал анализов"
      >
        {pendingQueue.length === 0 ? (
          <EmptyState
            title="Очередь пуста"
            hint="Распознанные строки (или черновик из бланка) попадут сюда для проверки перед записью в анализы."
          />
        ) : (
          <ul className="health-queue-list" aria-label="Очередь импорта анализов">
            {pendingQueue.map((e) => (
              <li key={e.id} className="health-queue-item" data-queue-id={e.id}>
                <div className="health-queue-main">
                  <div className="health-queue-title">
                    {e.name} <small>{e.code}</small> — <b>{fmtValue(e.value)}</b> {e.unit}
                    {e.refLow != null || e.refHigh != null ? (
                      <span className="health-queue-ref">
                        {' '}
                        · реф. {e.refLow != null ? fmtValue(e.refLow) : ''}–
                        {e.refHigh != null ? fmtValue(e.refHigh) : ''}
                      </span>
                    ) : null}
                  </div>
                  <div className="health-queue-meta">
                    {e.date || 'дата не указана'} · {e.source || 'источник не указан'}
                  </div>
                </div>
                <div className="health-queue-btns">
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="primary"
                    onClick={() => void confirmQueueEntry(e)}
                  >
                    Верно
                  </button>
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="ghost"
                    onClick={() => {
                      setLabQueueStatus(e.id, 'rejected');
                      setQueueTick((t) => t + 1);
                    }}
                  >
                    Отклонить
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="health-queue-add" role="group" aria-label="Добавить строку в очередь">
          <input
            className="tstudio-input health-queue-input"
            placeholder="Код (ALT)"
            aria-label="Код маркера"
            value={qCode}
            onChange={(e) => setQCode(e.target.value)}
          />
          <input
            className="tstudio-input health-queue-input"
            placeholder="Значение"
            aria-label="Значение"
            inputMode="decimal"
            value={qValue}
            onChange={(e) => setQValue(e.target.value)}
          />
          <input
            className="tstudio-input health-queue-input"
            placeholder="Ед."
            aria-label="Единица"
            value={qUnit}
            onChange={(e) => setQUnit(e.target.value)}
          />
          <input
            className="tstudio-input health-queue-input"
            placeholder="Дата"
            aria-label="Дата анализа"
            value={qDate}
            onChange={(e) => setQDate(e.target.value)}
          />
          <input
            className="tstudio-input health-queue-input health-queue-input--wide"
            placeholder="Источник (файл/стр.)"
            aria-label="Источник строки"
            value={qSource}
            onChange={(e) => setQSource(e.target.value)}
          />
          <button
            type="button"
            className="tstudio-btn"
            data-kind="ghost"
            onClick={submitQueueDraft}
            disabled={!qCode.trim() || !Number.isFinite(Number(qValue.replace(',', '.')))}
          >
            В очередь
          </button>
        </div>
        {resolvedCount > 0 ? (
          <div className="health-queue-resolved">
            <span>Обработано: {resolvedCount}</span>
            <button
              type="button"
              className="tstudio-btn"
              data-kind="ghost"
              onClick={() => {
                clearResolvedLabQueue();
                setQueueTick((t) => t + 1);
              }}
            >
              Очистить обработанные
            </button>
          </div>
        ) : null}
      </Worksheet>

      <Worksheet
        label="Сравнение до/после"
        desc="Последнее значение каждого маркера в периоде Б против периода А (всё до начала Б); флаги — по нормам приложения и бланка"
      >
        <div className="health-labs-compare">
          <div className="health-labs-compare-controls">
            <Field label="Период Б: с" htmlFor="health-labs-cmp-from">
              <input
                id="health-labs-cmp-from"
                type="date"
                className="tstudio-input health-labs-compare-date"
                aria-label="Начало периода Б (сравнение до/после)"
                value={cmpFrom}
                onChange={(e) => setCmpFromInput(e.target.value)}
              />
            </Field>
            <Field label="по" htmlFor="health-labs-cmp-to">
              <input
                id="health-labs-cmp-to"
                type="date"
                className="tstudio-input health-labs-compare-date"
                aria-label="Конец периода Б (сравнение до/после)"
                value={cmpTo}
                onChange={(e) => setCmpToInput(e.target.value)}
              />
            </Field>
          </div>
          {compare.markers.length === 0 ? (
            <EmptyState
              title="Сравнивать пока нечего"
              hint="Нужны анализы с датой: период Б — выбранные даты, период А — всё раньше начала периода Б."
            />
          ) : (
            <>
              <div className="health-labs-compare-metrics" role="group" aria-label="Сводка сравнения до/после">
                <MetricFigure
                  value={compare.summary.improved}
                  label="улучшилось"
                  tone={compare.summary.improved > 0 ? 'ok' : 'neutral'}
                />
                <MetricFigure
                  value={compare.summary.worsened}
                  label="ухудшилось"
                  tone={compare.summary.worsened > 0 ? 'danger' : 'neutral'}
                />
                <MetricFigure value={compare.summary.same} label="без изменений" />
                <MetricFigure
                  value={compare.summary.newMarkers}
                  label="новые в периоде Б"
                  tone={compare.summary.newMarkers > 0 ? 'signal' : 'neutral'}
                />
                <MetricFigure value={compare.summary.missing} label="нет в периоде Б" />
              </div>
              <p className="health-labs-compare-hint">
                В каждом периоде берётся последнее значение маркера с датой; A — всё строго до {cmpFrom}.
              </p>
              <LedgerTable<LabCompareMarker>
                columns={COMPARE_COLUMNS}
                rows={compare.markers}
                rowKey={(row) => row.code}
                ariaLabel="Сравнение анализов до и после по маркерам"
              />
            </>
          )}
        </div>
      </Worksheet>

      <Worksheet
        label="Спроси почему"
        desc="Правила-объяснения без ИИ: возможные причины, связанные маркеры и безопасные шаги — по существующим панелям и шкалам"
      >
        <div className="health-explain">
          {findings.length === 0 ? (
            <EmptyState
              title="Находок для объяснения нет"
              hint="Когда появится маркер вне нормы, пограничный скор или блок риска, здесь можно будет спросить «почему»."
            />
          ) : (
            <ul className="health-explain-findings" aria-label="Находки: спроси почему">
              {findings.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    className="health-explain-finding"
                    data-finding-id={f.id}
                    aria-label={`${f.question} — открыть объяснение`}
                    onClick={() => setExplainTarget(f)}
                  >
                    <span className="health-explain-finding-main">
                      <span className="health-explain-finding-label">{f.label}</span>
                      <span className="health-explain-finding-value">
                        {typeof f.value === 'number' ? fmtValue(f.value) : f.value}
                        {f.unit ? ` ${f.unit}` : ''}
                      </span>
                    </span>
                    <span className="health-explain-finding-question">{f.question}</span>
                    {f.date ? <span className="health-explain-finding-date">{f.date}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {explainTarget ? (
            <HealthExplainSheet finding={explainTarget} ctx={explainCtx} onClose={() => setExplainTarget(null)} open />
          ) : null}
        </div>
      </Worksheet>

      <Worksheet
        label="Отчёт по анализам"
        desc="Печатный отчёт по последним значениям: панели, диапазоны, статусы; HTML для печати/PDF, CSV и текст"
      >
        <div className="health-labs-report">
          {report.totalMarkers === 0 ? (
            <EmptyState
              title="Анализов для отчёта нет"
              hint="Добавьте анализы — отчёт по панелям, диапазонам и статусам появится автоматически."
            />
          ) : (
            <>
              <div className="health-labs-report-metrics" role="group" aria-label="Сводка отчёта по анализам">
                <MetricFigure value={report.totalMarkers} label="маркеров" />
                <MetricFigure
                  value={report.outOfRange}
                  label="вне нормы"
                  tone={report.outOfRange > 0 ? 'warn' : 'ok'}
                />
                <MetricFigure value={report.panels.length} label="панелей" />
              </div>
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => void onPrintReport()}>
                  Печать / PDF
                </button>
                <button type="button" className="tstudio-btn" data-kind="default" onClick={() => void onCsvReport()}>
                  CSV
                </button>
                <button type="button" className="tstudio-btn" data-kind="default" onClick={() => void onCopyReport()}>
                  Скопировать текст
                </button>
              </ActionRow>
              {reportStatus ? (
                <p className="health-labs-report-status" role="status" data-ok={reportStatus.ok ? '1' : '0'}>
                  {reportStatus.text}
                </p>
              ) : null}
              <ul className="health-labs-report-panels" aria-label="Панели отчёта по анализам">
                {report.panels.map((p) => {
                  const out = p.markers.filter(
                    (m) => m.flag === 'low' || m.flag === 'high' || m.flag === 'critical_high',
                  ).length;
                  return (
                    <li key={p.id} className="health-labs-report-panel">
                      <span className="health-labs-report-panel-label">{p.label}</span>
                      <span className="health-labs-report-panel-meta">
                        {p.markers.length} марк. · вне нормы {out}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="health-labs-report-sources">{report.sourcesNote}</p>
            </>
          )}
        </div>
      </Worksheet>

      <div
        className="health-labs-embed"
        onClickCapture={(e) => {
          const target = e.target as HTMLElement | null;
          if (
            target &&
            typeof target.closest === 'function' &&
            target.closest('button[aria-label="Назад в Лабораторию"]')
          ) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <React.Suspense fallback={<SkeletonLines lines={4} label="Загрузка анализов" />}>
          <LabsScreenLazy initialSubTab="current" embedded />
        </React.Suspense>
      </div>
    </div>
  );
};

export default StudioHealthLabsSection;
