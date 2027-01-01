/**
 * StudioHealthCorrelationsCard.tsx — W2 «Корреляции» студии «Здоровье» (волна 23 / HS-3).
 *
 * Карточка-компонент: дисклеймер «корреляция ≠ причина», окно 14/30/90 дней,
 * таблица пар (r, n, лучший лаг, сила/направление) и scatter-мини-график выбранной
 * пары на чистом SVG (без библиотек). Пусто → EmptyState; мало данных → честное
 * «недостаточно данных (n=X из 6)» без выдуманных нулей. Обновляется по
 * `he-wearable-updated` и `storage`. Это не диагноз и не прогноз.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import {
  WEARABLE_DAILY_KEY,
  WEARABLE_HISTORY_KEY,
  WEARABLE_UPDATED_EVENT,
} from '../../../core/health-telemetry-bridge';
import {
  CORRELATION_DEFAULT_WINDOW,
  CORRELATION_DIRECTION_LABELS,
  CORRELATION_DISCLAIMER,
  CORRELATION_MIN_N,
  CORRELATION_STRENGTH_LABELS,
  computeHealthCorrelations,
  type CorrelationDirection,
  type CorrelationStrength,
  type HealthCorrelationRow,
} from '../../../engines/studios/health-correlations.engine';
import { EmptyState, LedgerTable, Note, SegTextTabs, StatusTag, type LedgerColumn } from './StudioKit';
import { useHealthT } from './health-studio-i18n';
import './StudioHealthCorrelations.css';

type WindowId = '14' | '30' | '90';
type TagTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

const DASH = '—';

/** Ключи localStorage, изменения которых влияют на корреляции. */
const RELOAD_KEYS: ReadonlySet<string> = new Set([
  WEARABLE_DAILY_KEY,
  WEARABLE_HISTORY_KEY,
  'he_sleep_diary',
  'he_health_diary',
  'he_weight_log',
  'he_food_log',
  'he_workout_log_v2',
]);

function windowIdToDays(id: WindowId): number {
  return Number(id);
}

function fmtR(value: number | null): string {
  return value === null || !Number.isFinite(value) ? DASH : value.toFixed(2);
}

function fmtTick(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return text.replace('.', ',');
}

function relationLabel(row: HealthCorrelationRow, t: (ru: string, en: string) => string): string {
  if (!row.sufficient) return t('мало данных', 'not enough data');
  if (row.r === null) return t('нет разброса', 'no variance');
  const strength: CorrelationStrength = row.strength;
  const direction: CorrelationDirection = row.direction;
  if (strength === 'none') return CORRELATION_STRENGTH_LABELS.none;
  return `${CORRELATION_STRENGTH_LABELS[strength]}, ${CORRELATION_DIRECTION_LABELS[direction]}`;
}

function relationTone(row: HealthCorrelationRow): TagTone {
  if (row.r === null) return 'neutral';
  if (row.strength === 'strong') return 'signal';
  if (row.strength === 'moderate') return 'ok';
  return 'neutral';
}

function axisDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 1];
  let min = values[0];
  let max = values[0];
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (min === max) {
    const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1;
    return [min - pad, max + pad];
  }
  const pad = (max - min) * 0.08;
  return [min - pad, max + pad];
}

const SCATTER_W = 320;
const SCATTER_H = 210;
const PAD = { left: 46, right: 14, top: 22, bottom: 32 };

const ScatterPlot: React.FC<{ row: HealthCorrelationRow }> = ({ row }) => {
  const { t } = useHealthT();
  const points = row.points;
  const xs = points.map((pair) => pair[0]);
  const ys = points.map((pair) => pair[1]);
  const [xMin, xMax] = axisDomain(xs);
  const [yMin, yMax] = axisDomain(ys);
  const plotW = SCATTER_W - PAD.left - PAD.right;
  const plotH = SCATTER_H - PAD.top - PAD.bottom;
  const xSpan = xMax - xMin || 1;
  const ySpan = yMax - yMin || 1;
  const sx = (value: number) => PAD.left + ((value - xMin) / xSpan) * plotW;
  const sy = (value: number) => PAD.top + (1 - (value - yMin) / ySpan) * plotH;
  const baseY = SCATTER_H - PAD.bottom;
  const rightX = SCATTER_W - PAD.right;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / Math.max(1, xs.length);
  const meanY = ys.reduce((sum, value) => sum + value, 0) / Math.max(1, ys.length);
  const xLabel = row.unitA ? `${row.labelA}, ${row.unitA}` : row.labelA;
  const yLabel = row.unitB ? `${row.labelB}, ${row.unitB}` : row.labelB;
  const summary = t(
    `${row.labelA} ↔ ${row.labelB}, r=${fmtR(row.r)}, n=${row.n}, лаг ${row.lag} дн`,
    `${row.labelA} ↔ ${row.labelB}, r=${fmtR(row.r)}, n=${row.n}, lag ${row.lag} days`,
  );
  return (
    <svg
      className="health-corr-svg"
      viewBox={`0 0 ${SCATTER_W} ${SCATTER_H}`}
      role="img"
      aria-label={t(`Диаграмма рассеяния: ${summary}`, `Scatter plot: ${summary}`)}
      data-pair={row.id}
      data-points={points.length}
      data-lag={row.lag}
    >
      <line className="health-corr-axis" x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={baseY} />
      <line className="health-corr-axis" x1={PAD.left} y1={baseY} x2={rightX} y2={baseY} />
      <line className="health-corr-mean" x1={sx(meanX)} y1={PAD.top} x2={sx(meanX)} y2={baseY} />
      <line className="health-corr-mean" x1={PAD.left} y1={sy(meanY)} x2={rightX} y2={sy(meanY)} />
      {points.map((pair, index) => (
        <circle
          key={`${index}-${pair[0]}-${pair[1]}`}
          className="health-corr-dot"
          cx={sx(pair[0])}
          cy={sy(pair[1])}
          r={3.2}
        />
      ))}
      <text className="health-corr-tick" x={PAD.left - 6} y={sy(yMax)} textAnchor="end" dominantBaseline="middle">
        {fmtTick(yMax)}
      </text>
      <text className="health-corr-tick" x={PAD.left - 6} y={sy(yMin)} textAnchor="end" dominantBaseline="middle">
        {fmtTick(yMin)}
      </text>
      <text className="health-corr-tick" x={PAD.left} y={baseY + 14} textAnchor="start">
        {fmtTick(xMin)}
      </text>
      <text className="health-corr-tick" x={rightX} y={baseY + 14} textAnchor="end">
        {fmtTick(xMax)}
      </text>
      <text className="health-corr-axis-label" x={PAD.left} y={12} textAnchor="start">
        {yLabel}
      </text>
      <text className="health-corr-axis-label" x={PAD.left + plotW / 2} y={SCATTER_H - 6} textAnchor="middle">
        {xLabel}
      </text>
    </svg>
  );
};

export const StudioHealthCorrelationsCard: React.FC<{ className?: string }> = ({ className }) => {
  const { t } = useHealthT();
  const [windowId, setWindowId] = useState<WindowId>(String(CORRELATION_DEFAULT_WINDOW) as WindowId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    const onStorage = (event: StorageEvent) => {
      if (!event || !event.key || RELOAD_KEYS.has(event.key)) bump();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(WEARABLE_UPDATED_EVENT, bump);
      window.addEventListener('storage', onStorage);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(WEARABLE_UPDATED_EVENT, bump);
        window.removeEventListener('storage', onStorage);
      }
    };
  }, []);

  const rows = useMemo(
    () => computeHealthCorrelations({ windowDays: windowIdToDays(windowId), today: localIsoDate() }),
    [windowId, tick],
  );

  const hasAnyData = rows.some((row) => row.n > 0);
  const selected =
    rows.find((row) => row.id === selectedId) ??
    rows.find((row) => row.sufficient && row.r !== null) ??
    rows[0] ??
    null;

  const columns: LedgerColumn<HealthCorrelationRow>[] = [
    {
      key: 'pair',
      label: t('Пара', 'Pair'),
      render: (row) => (
        <span className="health-corr-pair">
          <span className="health-corr-pair-name">
            {row.labelA} ↔ {row.labelB}
          </span>
          {!row.sufficient || row.r === null ? <span className="health-corr-pair-note">{row.note}</span> : null}
        </span>
      ),
    },
    {
      key: 'r',
      label: 'r',
      align: 'right',
      render: (row) => <span className="health-corr-num">{fmtR(row.r)}</span>,
    },
    {
      key: 'n',
      label: 'n',
      align: 'right',
      render: (row) => <span className="health-corr-num">{row.n}</span>,
    },
    {
      key: 'lag',
      label: t('Лаг', 'Lag'),
      align: 'right',
      render: (row) => (row.r !== null ? t(`${row.lag} дн`, `${row.lag} days`) : DASH),
    },
    {
      key: 'relation',
      label: t('Связь', 'Relation'),
      render: (row) => <StatusTag tone={relationTone(row)}>{relationLabel(row, t)}</StatusTag>,
    },
  ];

  const rootClass = ['health-corr', className].filter(Boolean).join(' ');

  return (
    <div className={rootClass}>
      <div className="health-corr-head">
        <p className="health-corr-title" role="heading" aria-level={3}>
          {t('Корреляции', 'Correlations')}
        </p>
        <p className="health-corr-sub">
          {t(
            'Это не диагноз и не прогноз. Связи по дням между сном, HRV, пульсом покоя, шагами, болью, нагрузкой, весом и калориями.',
            'Not a diagnosis and not a forecast. Day-by-day associations between sleep, HRV, resting heart rate, steps, pain, load, weight and calories.',
          )}
        </p>
      </div>

      <Note tone="warn">{CORRELATION_DISCLAIMER}</Note>

      <SegTextTabs<WindowId>
        items={[
          { id: '14', label: t('14 дней', '14 days') },
          { id: '30', label: t('30 дней', '30 days') },
          { id: '90', label: t('90 дней', '90 days') },
        ]}
        value={windowId}
        onChange={setWindowId}
        ariaLabel={t('Окно корреляций, дней', 'Correlation window, days')}
        idPrefix="health-corr-win"
      />

      {!hasAnyData ? (
        <EmptyState
          title={t('Нет данных для корреляций', 'No data for correlations')}
          hint={t(
            'Заполните сон, носимые метрики (HRV, пульс покоя, шаги), боль в дневнике здоровья, вес, калории или тренировки — связи посчитаются по дням за выбранное окно.',
            'Fill in sleep, wearable metrics (HRV, resting HR, steps), pain in the health diary, weight, calories or workouts — associations are computed by day over the selected window.',
          )}
        />
      ) : (
        <div className="health-corr-blocks">
          <div className="health-corr-block">
            <p className="health-corr-block-title">
              <strong>
                {t(
                  `Пары метрик · окно ${windowIdToDays(windowId)} дн`,
                  `Metric pairs · ${windowIdToDays(windowId)}-day window`,
                )}
              </strong>
            </p>
            <LedgerTable<HealthCorrelationRow>
              ariaLabel={t(
                'Корреляции пар метрик по дням: r, n, лаг, связь',
                'Day-by-day metric pair correlations: r, n, lag, relation',
              )}
              columns={columns}
              rows={rows}
              rowKey={(row) => row.id}
              activeKey={selected?.id}
              onRowClick={(row) => setSelectedId(row.id)}
            />
            <p className="health-corr-caption">
              {t(
                'r — коэффициент Пирсона; n — число пар дней; лаг — сдвиг второй метрики (0–3 дн): вторая метрика берётся в день d+лаг к первой в день d. Выберите строку — появится диаграмма рассеяния.',
                'r — Pearson coefficient; n — number of day pairs; lag — shift of the second metric (0–3 days): the second metric is taken on day d+lag relative to the first on day d. Select a row to show the scatter plot.',
              )}
            </p>
          </div>

          {selected ? (
            <div className="health-corr-block health-corr-chart">
              <p className="health-corr-block-title">
                <strong>
                  {selected.labelA} ↔ {selected.labelB}
                </strong>
              </p>
              <p className="health-corr-chart-caption">
                {t(
                  `r=${fmtR(selected.r)}, n=${selected.n}, лаг ${selected.lag} дн`,
                  `r=${fmtR(selected.r)}, n=${selected.n}, lag ${selected.lag} days`,
                )}
              </p>
              {selected.sufficient && selected.r !== null && selected.points.length >= 3 ? (
                <ScatterPlot row={selected} />
              ) : (
                <p className="health-corr-chart-empty" role="status">
                  {selected.r === null
                    ? selected.note
                    : t(
                        `Недостаточно данных для диаграммы (n=${selected.n} из ${CORRELATION_MIN_N}).`,
                        `Not enough data for the chart (n=${selected.n} of ${CORRELATION_MIN_N}).`,
                      )}
                </p>
              )}
              <p className="health-corr-caption">{selected.note}</p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

export default StudioHealthCorrelationsCard;
