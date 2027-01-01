/**
 * StudioHealthLabsSection.tsx — раздел «Анализы» студии «Здоровье» (HS-волна 1).
 *
 * L1: панели анализов со статусом (12 групп: «N из M в норме», отклонения, критические).
 * L2: диапазоны без вранья — лаборатория / приложение / на курсе, конфликт явно.
 * L3: тренд маркера с разметкой событий (курс, инъекции, ПКТ, БАД, симптомы).
 * L5: план добора анализов (фаза + триггеры активных препаратов).
 * L6: очередь импорта «распознано → проверь → подтверждено» (запись в labs_log).
 * L7: скоры и индексы карточками (HOMA-IR, FIB-4, eGFR, HCT, ИМТ).
 * Встраивает существующий `LabsScreen` (5 подвкладок) в оболочку студии без дублирования:
 * старт с рабочих вкладок (`initialSubTab="current"`, `embedded`), hero-обложка скрыта.
 */
import React, { useMemo, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { db } from '../../../core/db';
import { notifyDataChange, useDataLink } from '../../../core/data-link';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import { applyLabsSummaryToProfile } from '../../../core/labs-profile-sync';
import { getInjectionDiary } from '../../../engines/injection-diary.engine';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../../../engines/health-diary.engine';
import { buildLabPanels, type LabPanelRow } from '../../../engines/studios/labs-panels.engine';
import { buildHealthScoreCards } from '../../../engines/studios/health-score-cards.engine';
import { buildReferenceTriples } from '../../../engines/studios/lab-reference-conflict';
import { buildHealthAnnotations } from '../../../engines/studios/health-annotations';
import { buildLabsGapPlan } from '../../../engines/studios/labs-gap-plan';
import {
  addLabQueueEntry,
  clearResolvedLabQueue,
  getLabImportQueue,
  queueEntryToLabPoint,
  setLabQueueStatus,
  type LabQueueEntry,
} from '../../../engines/studios/lab-import-queue';
import { HealthTrendAnnotated } from './HealthTrendAnnotated';
import { EmptyState, MetricFigure, SkeletonLines, StatusTag, Worksheet } from './StudioKit';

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

export const StudioHealthLabsSection: React.FC = () => {
  const linked = useDataLink();
  const [queueTick, setQueueTick] = useState(0);
  const [qCode, setQCode] = useState('');
  const [qValue, setQValue] = useState('');
  const [qUnit, setQUnit] = useState('');
  const [qDate, setQDate] = useState('');
  const [qSource, setQSource] = useState('');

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
