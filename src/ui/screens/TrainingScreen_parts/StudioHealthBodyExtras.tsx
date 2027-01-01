/**
 * StudioHealthBodyExtras.tsx — UI-блоки B2/B4/B8 раздела «Тело и боль» студии
 * «Здоровье» (Training Ledger v2, волна 23 / HS-2).
 *
 *  • `HealthPain3DWorksheet` (B2) — кнопка «Показать 3D» (`aria-expanded`, ≥44px)
 *    разворачивает ленивую 3D-карту (`StudioHealthPain3D` → существующий
 *    `PainZone3D`/hulk.glb); 7 базовых зон из 95 детальных (`aggregateZonesForPain3D`).
 *  • `HealthPainCorrelationWorksheet` (B4) — «Связь с тренировками»: средняя боль
 *    в дни тренировок / отдыха / на следующий день, таблица зон, топ триггеров и
 *    упражнений, обязательный дисклеймер «наблюдение, не причина».
 *  • `HealthNeuroWorksheet` (B8) — «Нейро и психика»: сводка нейро-дневника,
 *    топ симптомов, тренд 7 vs 7 и осторожный дисклеймер «не диагноз».
 *
 * Данные — только реальные: `entries` приходят из `StudioHealthBodySection`
 * (читает `he_health_diary`), тренировки — `loadSessions()` (`he_workout_log_v2`)
 * с guarded-чтением. Пустые состояния честные (`EmptyState`), без выдуманных нулей.
 */
import React, { useMemo, useState } from 'react';
import type { UnifiedHealthEntry } from '../../../engines/health-diary.engine';
import { loadSessions, type WorkoutSession } from '../../../engines/workout-logger.engine';
import {
  PAIN_CORRELATION_DEFAULT_DAYS,
  PAIN_CORRELATION_DISCLAIMER,
  correlatePainWithTraining,
  type PainExerciseStat,
  type PainTriggerStat,
  type PainZoneCorrelation,
} from '../../../engines/studios/pain-correlation.engine';
import {
  HEALTH_NEURO_DISCLAIMER,
  NEURO_DEFAULT_DAYS,
  NEURO_TREND_LABELS,
  buildNeuroSummary,
  type NeuroSymptomRow,
  type NeuroTrend,
} from '../../../engines/studios/health-neuro.engine';
import { aggregateZonesForPain3D, StudioHealthPain3D } from './StudioHealthPain3D';
import { EmptyState, LedgerTable, MetricFigure, Note, StatusTag, Worksheet, type LedgerColumn } from './StudioKit';
import './StudioHealthBodyExtras.css';

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function fmtPain(v: number | null): string {
  return v == null || !Number.isFinite(v) ? '—' : String(round1(v));
}

function painTone(v: number | null): 'neutral' | 'warn' | 'ok' {
  if (v == null) return 'neutral';
  return v >= 4 ? 'warn' : 'ok';
}

function safeLoadSessions(): WorkoutSession[] {
  try {
    return loadSessions();
  } catch {
    return [];
  }
}

const TREND_ARROWS: Record<NeuroTrend, string> = {
  up: '↑',
  down: '↓',
  stable: '→',
  nodata: '—',
};

const TREND_TONES: Record<NeuroTrend, 'neutral' | 'ok' | 'warn'> = {
  up: 'warn',
  down: 'ok',
  stable: 'neutral',
  nodata: 'neutral',
};

// ─────────────────────────────────────────────────────────────────────────────
// B2. 3D-карта боли (ленивая)
// ─────────────────────────────────────────────────────────────────────────────

export interface HealthPain3DWorksheetProps {
  /** Тепло 2D-карты (детальные id 95 зон → средняя 0–10) или легаси-9. */
  heat: Record<string, number>;
  /** Прокрутить/показать 2D-карту (вызывается кнопкой внутри 3D-блока). */
  onShow2D?: () => void;
  height?: number;
}

export const HealthPain3DWorksheet: React.FC<HealthPain3DWorksheetProps> = ({ heat, onShow2D, height = 420 }) => {
  const [open, setOpen] = useState(false);
  const zones = useMemo(() => aggregateZonesForPain3D(heat), [heat]);

  return (
    <Worksheet
      label="3D-карта боли"
      desc="Ленивая 3D-модель (hulk.glb) по 7 базовым зонам: плечи, локти, запястья, поясница, ТБС, колени, голеностоп."
      className="health-pain3d-gate"
    >
      <div className="health-pain3d-toggle-row">
        <button
          type="button"
          className="tstudio-btn"
          data-kind={open ? 'default' : 'primary'}
          aria-expanded={open}
          aria-controls="health-pain3d-panel"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Скрыть 3D' : 'Показать 3D'}
        </button>
        <span className="health-pain3d-toggle-hint">
          3D показывает 7 базовых зон (13 сторон) — подробные 95 зон на 2D-карте
        </span>
      </div>
      {open ? (
        <div id="health-pain3d-panel" className="health-pain3d-panel">
          <StudioHealthPain3D
            zones={zones}
            height={height}
            onShow2D={
              onShow2D
                ? () => {
                    setOpen(false);
                    onShow2D();
                  }
                : undefined
            }
          />
        </div>
      ) : null}
    </Worksheet>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// B4. Связь с тренировками
// ─────────────────────────────────────────────────────────────────────────────

export interface HealthPainCorrelationWorksheetProps {
  entries: UnifiedHealthEntry[];
  /** Готовые сессии (для тестов/интеграции); без них читается `he_workout_log_v2`. */
  sessions?: WorkoutSession[];
  days?: number;
  now?: Date;
}

export const HealthPainCorrelationWorksheet: React.FC<HealthPainCorrelationWorksheetProps> = ({
  entries,
  sessions,
  days,
  now,
}) => {
  const result = useMemo(() => {
    const list = sessions ?? safeLoadSessions();
    return correlatePainWithTraining(entries, list, { days: days ?? PAIN_CORRELATION_DEFAULT_DAYS, now });
  }, [entries, sessions, days, now]);

  const hasPainData =
    result.byZone.length > 0 ||
    result.trainingDays.n > 0 ||
    result.restDays.n > 0 ||
    result.triggers.length > 0 ||
    result.exercises.length > 0;

  const next = result.nextDayAfterTraining;

  const zoneColumns: LedgerColumn<PainZoneCorrelation>[] = [
    {
      key: 'zone',
      label: 'Зона',
      render: (row) => <span className="health-paincorr-zone">{row.label}</span>,
    },
    {
      key: 'avg',
      label: 'Средняя',
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{round1(row.avgPain)}/10</span>,
    },
    {
      key: 'n',
      label: 'Дней',
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{row.n}</span>,
    },
    {
      key: 'training',
      label: 'Тренировка',
      align: 'right',
      render: (row) => (
        <span className="health-paincorr-num">{row.trainingAvg != null ? `${round1(row.trainingAvg)}/10` : '—'}</span>
      ),
    },
    {
      key: 'rest',
      label: 'Отдых',
      align: 'right',
      render: (row) => (
        <span className="health-paincorr-num">{row.restAvg != null ? `${round1(row.restAvg)}/10` : '—'}</span>
      ),
    },
  ];

  const triggerColumns: LedgerColumn<PainTriggerStat>[] = [
    {
      key: 'trigger',
      label: 'Триггер',
      render: (row) => <span className="health-paincorr-zone">{row.trigger}</span>,
    },
    {
      key: 'count',
      label: 'Дней',
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{row.count}</span>,
    },
    {
      key: 'avg',
      label: 'Средняя боль',
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{round1(row.avgPain)}/10</span>,
    },
  ];

  const exerciseColumns: LedgerColumn<PainExerciseStat>[] = [
    {
      key: 'name',
      label: 'Упражнение',
      render: (row) => <span className="health-paincorr-zone">{row.name}</span>,
    },
    {
      key: 'count',
      label: 'Дней',
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{row.count}</span>,
    },
    {
      key: 'avg',
      label: 'Средняя боль',
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{round1(row.avgPain)}/10</span>,
    },
  ];

  return (
    <Worksheet
      label="Связь с тренировками"
      desc="Средняя боль в дни тренировок, отдыха и на следующий день — по дневнику здоровья и журналу тренировок (окно 30 дней)."
    >
      <div
        className="health-paincorr"
        data-window={result.windowDays}
        data-training-days={result.trainingDays.days}
        data-training-n={result.trainingDays.n}
        data-training-avg={fmtPain(result.trainingDays.avgPain)}
        data-rest-days={result.restDays.days}
        data-rest-n={result.restDays.n}
        data-rest-avg={fmtPain(result.restDays.avgPain)}
        data-next-n={next?.n ?? 0}
        data-next-avg={fmtPain(next?.avgPain ?? null)}
      >
        <div className="health-paincorr-metrics">
          <div
            className="health-paincorr-metric"
            data-metric="training"
            data-value={fmtPain(result.trainingDays.avgPain)}
          >
            <MetricFigure
              value={fmtPain(result.trainingDays.avgPain)}
              unit={result.trainingDays.avgPain != null ? '/10' : undefined}
              label="боль в дни тренировок"
              hint={`n=${result.trainingDays.n} из ${result.trainingDays.days} дн. тренировок`}
              tone={painTone(result.trainingDays.avgPain)}
            />
          </div>
          <div className="health-paincorr-metric" data-metric="rest" data-value={fmtPain(result.restDays.avgPain)}>
            <MetricFigure
              value={fmtPain(result.restDays.avgPain)}
              unit={result.restDays.avgPain != null ? '/10' : undefined}
              label="боль в дни отдыха"
              hint={`n=${result.restDays.n} из ${result.restDays.days} дн. дневника без тренировки`}
              tone={painTone(result.restDays.avgPain)}
            />
          </div>
          <div className="health-paincorr-metric" data-metric="next" data-value={fmtPain(next?.avgPain ?? null)}>
            <MetricFigure
              value={fmtPain(next?.avgPain ?? null)}
              unit={next?.avgPain != null ? '/10' : undefined}
              label="на следующий день после тренировки"
              hint={next ? `n=${next.n} пар «тренировка → следующий день»` : 'дней тренировок в окне нет'}
              tone={painTone(next?.avgPain ?? null)}
            />
          </div>
        </div>

        <Note tone="warn" source="дневник здоровья + журнал тренировок">
          {PAIN_CORRELATION_DISCLAIMER}
        </Note>

        {!hasPainData ? (
          <EmptyState
            title="Нет данных о боли для связи с тренировками"
            hint="Запишите боль в дневник здоровья, а тренировки — в журнал: появится сравнение дней тренировок, отдыха и следующего дня."
          />
        ) : (
          <>
            <div className="health-paincorr-block">
              <p className="health-paincorr-block-title" role="heading" aria-level={3}>
                <strong>Зоны боли: тренировки vs отдых</strong>
              </p>
              <LedgerTable<PainZoneCorrelation>
                columns={zoneColumns}
                rows={result.byZone.slice(0, 8)}
                rowKey={(row) => row.zone}
                ariaLabel="Связь боли с тренировками по зонам"
                empty="Зон с болью за окно нет"
              />
            </div>
            <div className="health-paincorr-lists">
              <div className="health-paincorr-block">
                <p className="health-paincorr-block-title" role="heading" aria-level={3}>
                  <strong>Топ триггеров</strong>
                </p>
                <LedgerTable<PainTriggerStat>
                  columns={triggerColumns}
                  rows={result.triggers.slice(0, 5)}
                  rowKey={(row) => row.trigger}
                  ariaLabel="Топ триггеров боли в дневнике"
                  empty="Триггеры в дневнике не отмечены"
                />
              </div>
              <div className="health-paincorr-block">
                <p className="health-paincorr-block-title" role="heading" aria-level={3}>
                  <strong>Упражнения, после которых отмечена боль</strong>
                </p>
                <LedgerTable<PainExerciseStat>
                  columns={exerciseColumns}
                  rows={result.exercises.slice(0, 5)}
                  rowKey={(row) => row.name}
                  ariaLabel="Упражнения, связанные с болью в дневнике"
                  empty="Связанные упражнения не отмечены"
                />
              </div>
            </div>
          </>
        )}
      </div>
    </Worksheet>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// B8. Нейро и психика
// ─────────────────────────────────────────────────────────────────────────────

export interface HealthNeuroWorksheetProps {
  entries: UnifiedHealthEntry[];
  days?: number;
  now?: Date;
}

export const HealthNeuroWorksheet: React.FC<HealthNeuroWorksheetProps> = ({ entries, days, now }) => {
  const summary = useMemo(
    () => buildNeuroSummary(entries, { days: days ?? NEURO_DEFAULT_DAYS, now }),
    [entries, days, now],
  );

  const symptomColumns: LedgerColumn<NeuroSymptomRow>[] = [
    {
      key: 'symptom',
      label: 'Симптом',
      render: (row) => <span className="health-neuro-symptom">{row.label}</span>,
    },
    {
      key: 'count',
      label: 'Дней',
      align: 'right',
      render: (row) => <span className="health-neuro-num">{row.count}</span>,
    },
    {
      key: 'pct',
      label: 'Доля дней',
      align: 'right',
      render: (row) => <span className="health-neuro-num">{row.daysPct}%</span>,
    },
  ];

  const trend = summary.trend;

  return (
    <Worksheet
      label="Нейро и психика"
      desc="Наблюдение по нейро-разделу дневника здоровья: тревожность, сон, настроение, усталость и другие симптомы; балл за день и тренд 7 vs 7."
    >
      <div
        className="health-neuro"
        data-window={summary.windowDays}
        data-days={summary.daysWithNeuro}
        data-avg={fmtPain(summary.avgScore)}
        data-max={fmtPain(summary.maxScore)}
        data-recent7={summary.recent7}
        data-last-date={summary.lastDate ?? ''}
        data-trend={trend}
      >
        <div className="health-neuro-metrics">
          <div className="health-neuro-metric" data-metric="days" data-value={String(summary.daysWithNeuro)}>
            <MetricFigure value={summary.daysWithNeuro} label="дней с нейро-записями" />
          </div>
          <div className="health-neuro-metric" data-metric="avg" data-value={fmtPain(summary.avgScore)}>
            <MetricFigure
              value={fmtPain(summary.avgScore)}
              unit={summary.avgScore != null ? '/10' : undefined}
              label="средний балл"
              tone={painTone(summary.avgScore)}
            />
          </div>
          <div className="health-neuro-metric" data-metric="max" data-value={fmtPain(summary.maxScore)}>
            <MetricFigure
              value={fmtPain(summary.maxScore)}
              unit={summary.maxScore != null ? '/10' : undefined}
              label="максимальный балл"
            />
          </div>
          <div className="health-neuro-metric" data-metric="recent7" data-value={String(summary.recent7)}>
            <MetricFigure value={summary.recent7} label="дней с записями за 7 дней" />
          </div>
        </div>

        <p className="health-neuro-trend">
          <span>Тренд 7 vs 7:</span>
          <StatusTag tone={TREND_TONES[trend]}>
            {TREND_ARROWS[trend]} {NEURO_TREND_LABELS[trend]}
          </StatusTag>
          <span className="health-neuro-trend-note">
            средний балл последних 7 дней с записями против предыдущих 7 (нужно минимум 2 записи в каждом окне)
          </span>
        </p>

        <Note tone="warn" source="дневник здоровья">
          {HEALTH_NEURO_DISCLAIMER}
        </Note>

        {summary.daysWithNeuro === 0 ? (
          <EmptyState
            title="Нейро-записей нет"
            hint="Отметьте симптомы в дневнике здоровья (раздел «Нейро») — появится сводка, топ симптомов и тренд."
          />
        ) : (
          <>
            <div className="health-neuro-block">
              <p className="health-neuro-block-title" role="heading" aria-level={3}>
                <strong>Топ нейро-симптомов за {summary.windowDays} дн.</strong>
              </p>
              <LedgerTable<NeuroSymptomRow>
                columns={symptomColumns}
                rows={summary.topSymptoms}
                rowKey={(row) => row.key}
                ariaLabel="Топ нейро-симптомов по дневнику"
                empty="Нейро-симптомы не отмечены"
              />
            </div>
            <p className="health-neuro-caption">
              Доля дней — от числа дней с нейро-записями ({summary.daysWithNeuro}); последняя запись:{' '}
              {summary.lastDate || '—'}.
            </p>
          </>
        )}
      </div>
    </Worksheet>
  );
};
