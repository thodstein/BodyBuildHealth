/**
 * StudioHealthBodyExtras.tsx — UI-блоки B2/B4/B8 раздела «Тело и боль» студии
 * «Здоровье» (Training Ledger v2, волна 23 / HS-2).
 *
 *  • `HealthPain3DWorksheet` (B2) — кнопка «Показать 3D» (`aria-expanded`, ≥44px)
 *    разворачивает ленивую 3D-карту (`StudioHealthPain3D` → существующий
 *    `PainZone3D`/hulk.glb); все 93 зоны 95-зонной карты (детальные якоря
 *    `DETAILED_ZONE_ANCHORS`, значения `normalizeZonesToDetail`).
 *  • `HealthPainCorrelationWorksheet` (B4) — «Связь с тренировками»: средняя боль
 *    в дни тренировок / отдыха / на следующий день, таблица зон, топ триггеров и
 *    упражнений, обязательный дисклеймер «наблюдение, не причина».
 *  • `HealthNeuroWorksheet` (B8) — «Нейро и психика»: сводка нейро-дневника,
 *    топ симптомов, тренд 7 vs 7 и осторожный дисклеймер «не диагноз».
 *  • `StudioDailyScoresCard` (Daily scores) — три кольца «Восстановление / Нагрузка /
 *    Сон» (wellness-эвристика, не диагноз) смонтированы в живом разделе B4 перед
 *    таблицами связи с тренировками; данные читает `daily-scores.engine`.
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
import { StudioHealthPain3D } from './StudioHealthPain3D';
import { StudioDailyScoresCard } from './StudioDailyScoresCard';
import { useHealthT } from './health-studio-i18n';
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
  const { t } = useHealthT();
  const [open, setOpen] = useState(false);

  return (
    <Worksheet
      label={t('3D-карта боли', '3D pain map')}
      desc={t(
        'Ленивая 3D-модель (hulk.glb): все 93 зоны карты тела — подсвечивает те же зоны, что отмечены на 2D-карте.',
        'Lazy 3D model (hulk.glb): all 93 body-map zones — highlights the same zones marked on the 2D map.',
      )}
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
          {open ? t('Скрыть 3D', 'Hide 3D') : t('Показать 3D', 'Show 3D')}
        </button>
        <span className="health-pain3d-toggle-hint">
          {t(
            '3D строится по всем зонам, отмеченным на 2D-карте (93 зоны; старые 9 зон раскладываются по сторонам)',
            '3D is built from all zones marked on the 2D map (93 zones; the old 9 zones are split across sides)',
          )}
        </span>
      </div>
      {open ? (
        <div id="health-pain3d-panel" className="health-pain3d-panel">
          <StudioHealthPain3D
            zones={heat}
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
  const { t } = useHealthT();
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
      label: t('Зона', 'Zone'),
      render: (row) => <span className="health-paincorr-zone">{row.label}</span>,
    },
    {
      key: 'avg',
      label: t('Средняя', 'Average'),
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{round1(row.avgPain)}/10</span>,
    },
    {
      key: 'n',
      label: t('Дней', 'Days'),
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{row.n}</span>,
    },
    {
      key: 'training',
      label: t('Тренировка', 'Training'),
      align: 'right',
      render: (row) => (
        <span className="health-paincorr-num">{row.trainingAvg != null ? `${round1(row.trainingAvg)}/10` : '—'}</span>
      ),
    },
    {
      key: 'rest',
      label: t('Отдых', 'Rest'),
      align: 'right',
      render: (row) => (
        <span className="health-paincorr-num">{row.restAvg != null ? `${round1(row.restAvg)}/10` : '—'}</span>
      ),
    },
  ];

  const triggerColumns: LedgerColumn<PainTriggerStat>[] = [
    {
      key: 'trigger',
      label: t('Триггер', 'Trigger'),
      render: (row) => <span className="health-paincorr-zone">{row.trigger}</span>,
    },
    {
      key: 'count',
      label: t('Дней', 'Days'),
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{row.count}</span>,
    },
    {
      key: 'avg',
      label: t('Средняя боль', 'Average pain'),
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{round1(row.avgPain)}/10</span>,
    },
  ];

  const exerciseColumns: LedgerColumn<PainExerciseStat>[] = [
    {
      key: 'name',
      label: t('Упражнение', 'Exercise'),
      render: (row) => <span className="health-paincorr-zone">{row.name}</span>,
    },
    {
      key: 'count',
      label: t('Дней', 'Days'),
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{row.count}</span>,
    },
    {
      key: 'avg',
      label: t('Средняя боль', 'Average pain'),
      align: 'right',
      render: (row) => <span className="health-paincorr-num">{round1(row.avgPain)}/10</span>,
    },
  ];

  return (
    <Worksheet
      label={t('Связь с тренировками', 'Training link')}
      desc={t(
        'Средняя боль в дни тренировок, отдыха и на следующий день — по дневнику здоровья и журналу тренировок (окно 30 дней).',
        'Average pain on training days, rest days and the next day — from the health diary and workout log (30-day window).',
      )}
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
        <StudioDailyScoresCard />
        <div className="health-paincorr-metrics">
          <div
            className="health-paincorr-metric"
            data-metric="training"
            data-value={fmtPain(result.trainingDays.avgPain)}
          >
            <MetricFigure
              value={fmtPain(result.trainingDays.avgPain)}
              unit={result.trainingDays.avgPain != null ? '/10' : undefined}
              label={t('боль в дни тренировок', 'pain on training days')}
              hint={t(
                `n=${result.trainingDays.n} из ${result.trainingDays.days} дн. тренировок`,
                `n=${result.trainingDays.n} of ${result.trainingDays.days} training days`,
              )}
              tone={painTone(result.trainingDays.avgPain)}
            />
          </div>
          <div className="health-paincorr-metric" data-metric="rest" data-value={fmtPain(result.restDays.avgPain)}>
            <MetricFigure
              value={fmtPain(result.restDays.avgPain)}
              unit={result.restDays.avgPain != null ? '/10' : undefined}
              label={t('боль в дни отдыха', 'pain on rest days')}
              hint={t(
                `n=${result.restDays.n} из ${result.restDays.days} дн. дневника без тренировки`,
                `n=${result.restDays.n} of ${result.restDays.days} diary days without a workout`,
              )}
              tone={painTone(result.restDays.avgPain)}
            />
          </div>
          <div className="health-paincorr-metric" data-metric="next" data-value={fmtPain(next?.avgPain ?? null)}>
            <MetricFigure
              value={fmtPain(next?.avgPain ?? null)}
              unit={next?.avgPain != null ? '/10' : undefined}
              label={t('на следующий день после тренировки', 'the day after training')}
              hint={
                next
                  ? t(`n=${next.n} пар «тренировка → следующий день»`, `n=${next.n} “workout → next day” pairs`)
                  : t('дней тренировок в окне нет', 'no training days in the window')
              }
              tone={painTone(next?.avgPain ?? null)}
            />
          </div>
        </div>

        <Note tone="warn" source={t('дневник здоровья + журнал тренировок', 'health diary + workout log')}>
          {PAIN_CORRELATION_DISCLAIMER}
        </Note>

        {!hasPainData ? (
          <EmptyState
            title={t('Нет данных о боли для связи с тренировками', 'No pain data to link with training')}
            hint={t(
              'Запишите боль в дневник здоровья, а тренировки — в журнал: появится сравнение дней тренировок, отдыха и следующего дня.',
              'Log pain in the health diary and workouts in the log: you will see training days, rest days and the next day compared.',
            )}
          />
        ) : (
          <>
            <div className="health-paincorr-block">
              <p className="health-paincorr-block-title" role="heading" aria-level={3}>
                <strong>{t('Зоны боли: тренировки vs отдых', 'Pain zones: training vs rest')}</strong>
              </p>
              <LedgerTable<PainZoneCorrelation>
                columns={zoneColumns}
                rows={result.byZone.slice(0, 8)}
                rowKey={(row) => row.zone}
                ariaLabel={t('Связь боли с тренировками по зонам', 'Pain link with training by zone')}
                empty={t('Зон с болью за окно нет', 'No pain zones in the window')}
              />
            </div>
            <div className="health-paincorr-lists">
              <div className="health-paincorr-block">
                <p className="health-paincorr-block-title" role="heading" aria-level={3}>
                  <strong>{t('Топ триггеров', 'Top triggers')}</strong>
                </p>
                <LedgerTable<PainTriggerStat>
                  columns={triggerColumns}
                  rows={result.triggers.slice(0, 5)}
                  rowKey={(row) => row.trigger}
                  ariaLabel={t('Топ триггеров боли в дневнике', 'Top pain triggers in the diary')}
                  empty={t('Триггеры в дневнике не отмечены', 'No triggers marked in the diary')}
                />
              </div>
              <div className="health-paincorr-block">
                <p className="health-paincorr-block-title" role="heading" aria-level={3}>
                  <strong>{t('Упражнения, после которых отмечена боль', 'Exercises followed by pain')}</strong>
                </p>
                <LedgerTable<PainExerciseStat>
                  columns={exerciseColumns}
                  rows={result.exercises.slice(0, 5)}
                  rowKey={(row) => row.name}
                  ariaLabel={t('Упражнения, связанные с болью в дневнике', 'Exercises linked to pain in the diary')}
                  empty={t('Связанные упражнения не отмечены', 'No linked exercises marked')}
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
  const { t } = useHealthT();
  const summary = useMemo(
    () => buildNeuroSummary(entries, { days: days ?? NEURO_DEFAULT_DAYS, now }),
    [entries, days, now],
  );

  const symptomColumns: LedgerColumn<NeuroSymptomRow>[] = [
    {
      key: 'symptom',
      label: t('Симптом', 'Symptom'),
      render: (row) => <span className="health-neuro-symptom">{row.label}</span>,
    },
    {
      key: 'count',
      label: t('Дней', 'Days'),
      align: 'right',
      render: (row) => <span className="health-neuro-num">{row.count}</span>,
    },
    {
      key: 'pct',
      label: t('Доля дней', 'Share of days'),
      align: 'right',
      render: (row) => <span className="health-neuro-num">{row.daysPct}%</span>,
    },
  ];

  const trend = summary.trend;

  return (
    <Worksheet
      label={t('Нейро и психика', 'Neuro & mood')}
      desc={t(
        'Наблюдение по нейро-разделу дневника здоровья: тревожность, сон, настроение, усталость и другие симптомы; балл за день и тренд 7 vs 7.',
        'Observation from the neuro section of the health diary: anxiety, sleep, mood, fatigue and other symptoms; daily score and 7 vs 7 trend.',
      )}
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
            <MetricFigure value={summary.daysWithNeuro} label={t('дней с нейро-записями', 'days with neuro entries')} />
          </div>
          <div className="health-neuro-metric" data-metric="avg" data-value={fmtPain(summary.avgScore)}>
            <MetricFigure
              value={fmtPain(summary.avgScore)}
              unit={summary.avgScore != null ? '/10' : undefined}
              label={t('средний балл', 'average score')}
              tone={painTone(summary.avgScore)}
            />
          </div>
          <div className="health-neuro-metric" data-metric="max" data-value={fmtPain(summary.maxScore)}>
            <MetricFigure
              value={fmtPain(summary.maxScore)}
              unit={summary.maxScore != null ? '/10' : undefined}
              label={t('максимальный балл', 'maximum score')}
            />
          </div>
          <div className="health-neuro-metric" data-metric="recent7" data-value={String(summary.recent7)}>
            <MetricFigure
              value={summary.recent7}
              label={t('дней с записями за 7 дней', 'days with entries over 7 days')}
            />
          </div>
        </div>

        <p className="health-neuro-trend">
          <span>{t('Тренд 7 vs 7:', 'Trend 7 vs 7:')}</span>
          <StatusTag tone={TREND_TONES[trend]}>
            {TREND_ARROWS[trend]} {NEURO_TREND_LABELS[trend]}
          </StatusTag>
          <span className="health-neuro-trend-note">
            {t(
              'средний балл последних 7 дней с записями против предыдущих 7 (нужно минимум 2 записи в каждом окне)',
              'average score of the last 7 days with entries vs the previous 7 (at least 2 entries required in each window)',
            )}
          </span>
        </p>

        <Note tone="warn" source={t('дневник здоровья', 'health diary')}>
          {HEALTH_NEURO_DISCLAIMER}
        </Note>

        {summary.daysWithNeuro === 0 ? (
          <EmptyState
            title={t('Нейро-записей нет', 'No neuro entries')}
            hint={t(
              'Отметьте симптомы в дневнике здоровья (раздел «Нейро») — появится сводка, топ симптомов и тренд.',
              'Mark symptoms in the health diary (Neuro section) — a summary, top symptoms and a trend will appear.',
            )}
          />
        ) : (
          <>
            <div className="health-neuro-block">
              <p className="health-neuro-block-title" role="heading" aria-level={3}>
                <strong>
                  {t(
                    `Топ нейро-симптомов за ${summary.windowDays} дн.`,
                    `Top neuro symptoms over ${summary.windowDays} days`,
                  )}
                </strong>
              </p>
              <LedgerTable<NeuroSymptomRow>
                columns={symptomColumns}
                rows={summary.topSymptoms}
                rowKey={(row) => row.key}
                ariaLabel={t('Топ нейро-симптомов по дневнику', 'Top neuro symptoms from the diary')}
                empty={t('Нейро-симптомы не отмечены', 'No neuro symptoms marked')}
              />
            </div>
            <p className="health-neuro-caption">
              {t(
                `Доля дней — от числа дней с нейро-записями (${summary.daysWithNeuro}); последняя запись: ${summary.lastDate || '—'}.`,
                `Share of days — of the number of days with neuro entries (${summary.daysWithNeuro}); last entry: ${summary.lastDate || '—'}.`,
              )}
            </p>
          </>
        )}
      </div>
    </Worksheet>
  );
};
