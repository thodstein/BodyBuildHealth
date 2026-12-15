/**
 * ExecHeatCards.tsx — настоящая тепловая карта: месяц и неделя по ФАКТУ
 * тренировок (подходы/тоннаж из журнала), плюс агрегат «как проходит день
 * недели».
 *
 * Почему отдельные memo-компоненты: карта месяца — это ~40 ячеек, каждая со
 * своим стилем; пересчитывать и перерисовывать её на каждый тик таймера нельзя.
 * Родитель считает `MonthHeat`/`WeekHeat` только когда масштаб выбран, а здесь
 * остаётся чистая разметка.
 *
 * Честность: интенсивность 0 — «тренировки не было» (отдельный цвет), пустой
 * период подписан «нет тренировок», а не нулевым графиком без пояснения.
 */
import React from 'react';
import type { HeatCell, HeatMetric, MonthHeat, WeekHeat } from '../../../../engines/training-heat.engine';
import { WEEKDAY_LABELS_RU } from '../../../../engines/training-heat.engine';
import { parseLocalIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { ruCount, RU_SESSIONS } from '../../../../engines/ru-plural';
import { heatStatusLabel, humanDate, monthTitle } from './exec-data';
import {
  EXEC_ACCENT,
  EXEC_CARD,
  EXEC_FAINT,
  EXEC_HEAT_BG,
  EXEC_HEAT_BORDER,
  EXEC_MUTED,
  EXEC_NAV_BTN,
  EXEC_TEXT,
} from './exec-styles';

const headerRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  marginBottom: 8,
};

const title: React.CSSProperties = { fontSize: 12, fontWeight: 800, color: EXEC_TEXT };

/** «Сегодня» — компактная кнопка в шапке карты (44 px по норме). */
const EXEC_TODAY_BTN: React.CSSProperties = {
  minHeight: 44,
  padding: '0 10px',
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.05)',
  color: EXEC_TEXT,
  fontSize: 10,
  fontWeight: 800,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

/** Переключатель метрики интенсивности (подходы ↔ тоннаж). */
const metricBtn = (active: boolean): React.CSSProperties => ({
  minHeight: 44,
  padding: '0 10px',
  borderRadius: 10,
  border: active ? '1px solid rgba(var(--train-accent-rgb, 0,230,138),0.4)' : '1px solid rgba(255,255,255,0.1)',
  background: active ? 'rgba(var(--train-accent-rgb, 0,230,138),0.14)' : 'rgba(255,255,255,0.04)',
  color: active ? 'var(--accent)' : EXEC_MUTED,
  fontSize: 10,
  fontWeight: 800,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
});

/** Легенда палитры: одна и та же для недели и месяца. */
function HeatLegend() {
  return (
    <div
      data-heat-legend
      role="group"
      aria-label="Интенсивность: 0 — тренировки не было, 4 — максимум за период"
      style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 6, fontSize: 9, color: EXEC_FAINT }}
    >
      <span>меньше</span>
      {EXEC_HEAT_BG.map((background, index) => (
        <span
          key={index}
          aria-hidden="true"
          style={{ width: 14, height: 10, borderRadius: 3, background, border: '1px solid rgba(255,255,255,0.10)' }}
        />
      ))}
      <span>больше</span>
      <span style={{ marginLeft: 'auto' }}>0 — без тренировки</span>
    </div>
  );
}

const summaryLine: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  marginTop: 8,
  fontSize: 10,
  color: EXEC_MUTED,
  fontVariantNumeric: 'tabular-nums',
};

const weekdayHeaderRow: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(7, 1fr)',
  gap: 4,
  marginBottom: 4,
};

const weekdayCaption: React.CSSProperties = {
  fontSize: 8,
  fontWeight: 800,
  color: EXEC_FAINT,
  textAlign: 'center',
};

const gridRow: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(7, 1fr)',
  gap: 4,
  marginBottom: 4,
};

const weekdayRow: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '34px 1fr 64px',
  alignItems: 'center',
  gap: 6,
  minHeight: 26,
  fontSize: 10,
  color: EXEC_MUTED,
};

function cellStyle(cell: HeatCell): React.CSSProperties {
  // «Сегодня» выделяем рамкой, а не только цветом цифры: на плотной сетке
  // цвет терялся.
  const isToday = cell.isToday;
  return {
    minHeight: 44,
    minWidth: 0,
    borderRadius: 8,
    background: EXEC_HEAT_BG[cell.intensity] ?? EXEC_HEAT_BG[0],
    border: EXEC_HEAT_BORDER[cell.intensity] ?? EXEC_HEAT_BORDER[0],
    boxShadow: isToday ? `inset 0 0 0 2px ${EXEC_ACCENT}` : undefined,
    color: cell.isToday ? EXEC_ACCENT : EXEC_TEXT,
    fontWeight: cell.isToday ? 900 : 700,
    fontSize: 10,
    padding: 2,
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    contain: 'layout paint',
  };
}

function cellAria(cell: HeatCell): string {
  const day = humanDate(cell.date) || cell.date;
  const parts = [day, heatStatusLabel(cell.status)];
  if (cell.manualDone) parts.push('отмечено вручную');
  parts.push(`${cell.actualSets} подх.`);
  if (cell.actualVolume > 0) parts.push(`${cell.actualVolume} кг`);
  if (cell.hasPlan && cell.planLabel) parts.push(cell.planLabel);
  return parts.join(' · ');
}

const HeatCellButton = React.memo(function HeatCellButton({
  cell,
  kind,
  onPick,
  tabIndex,
  onFocus,
  onKeyDown,
}: {
  cell: HeatCell;
  kind: 'month' | 'week';
  onPick: (cell: HeatCell) => void;
  /** Ровинг-фокус: в сетке только одна ячейка является tab-стопом. */
  tabIndex?: number;
  onFocus?: () => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const day = parseLocalIsoDate(cell.date);
  // Ячейка без плана не открывает день: раньше она выглядела кликабельной и
  // тап молча не делал ничего (ложный affordance).
  const pickable = cell.hasPlan && cell.planDayIndex != null;
  const base = cellStyle(cell);
  const style: React.CSSProperties = pickable
    ? base
    : { ...base, cursor: 'default', opacity: cell.actualSets > 0 ? 1 : 0.72 };
  return (
    <button
      type="button"
      data-heat={kind}
      data-date={cell.date}
      data-intensity={cell.intensity}
      data-status={cell.status}
      data-pickable={pickable ? 'true' : 'false'}
      aria-label={cellAria(cell)}
      aria-disabled={pickable ? undefined : true}
      disabled={!pickable}
      tabIndex={pickable ? tabIndex : -1}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onClick={() => pickable && onPick(cell)}
      style={style}
    >
      <span>{day ? day.getDate() : ''}</span>
      <span style={{ fontSize: 7, color: cell.isToday ? EXEC_ACCENT : EXEC_FAINT, lineHeight: 1 }}>
        {cell.actualSets > 0 ? cell.actualSets : cell.hasPlan ? '·' : ''}
      </span>
    </button>
  );
});

function HeatSummary({ heat, period }: { heat: WeekHeat | MonthHeat; period: string }) {
  return (
    <div style={summaryLine}>
      <span>
        {heat.actualSessions > 0 ? `${ruCount(heat.actualSessions, RU_SESSIONS)}` : 'нет тренировок'} · {heat.totalSets}{' '}
        подх. · {heat.totalVolume.toLocaleString()} кг
      </span>
      <span>
        {heat.plannedSessions > 0
          ? `выполнение ${heat.compliance}% · план ${heat.doneSessions}/${heat.plannedSessions}`
          : `план на ${period} не задан`}
      </span>
      {heat.missedSessions > 0 ? <span>пропущено {heat.missedSessions}</span> : null}
    </div>
  );
}

export const ExecWeekHeat = React.memo(function ExecWeekHeat({
  heat,
  onPrev,
  onNext,
  onPickDate,
  onToday,
}: {
  heat: WeekHeat;
  onPrev: () => void;
  onNext: () => void;
  onPickDate: (cell: HeatCell) => void;
  onToday: () => void;
}) {
  return (
    <section data-scale-panel="week" data-heat-panel="week" aria-label="Карта недели" style={EXEC_CARD}>
      <div style={headerRow}>
        <button type="button" data-act="heat-prev" aria-label="Предыдущая неделя" onClick={onPrev} style={EXEC_NAV_BTN}>
          ‹
        </button>
        <span style={title}>
          {humanDate(heat.weekStart)} — {humanDate(shiftIsoDate(heat.weekStart, 6))}
        </span>
        <button type="button" data-act="heat-today" onClick={onToday} style={EXEC_TODAY_BTN}>
          Сегодня
        </button>
        <button type="button" data-act="heat-next" aria-label="Следующая неделя" onClick={onNext} style={EXEC_NAV_BTN}>
          ›
        </button>
      </div>
      <div style={weekdayHeaderRow}>
        {WEEKDAY_LABELS_RU.map((label) => (
          <span key={label} style={weekdayCaption}>
            {label}
          </span>
        ))}
      </div>
      <div style={gridRow}>
        {heat.cells.map((cell) => (
          <HeatCellButton key={cell.date} cell={cell} kind="week" onPick={onPickDate} />
        ))}
      </div>
      <HeatSummary heat={heat} period="неделю" />
      <HeatLegend />
    </section>
  );
});

export const ExecMonthHeat = React.memo(function ExecMonthHeat({
  heat,
  onPrev,
  onNext,
  onPickDate,
  onToday,
  metric,
  onMetricChange,
  onExport,
}: {
  heat: MonthHeat;
  onPrev: () => void;
  onNext: () => void;
  onPickDate: (cell: HeatCell) => void;
  onToday: () => void;
  metric: HeatMetric;
  onMetricChange: (metric: HeatMetric) => void;
  onExport: () => void;
}) {
  /**
   * Доступность сетки: ОДИН tab-стоп на карту (иначе 31 остановка подряд),
   * дальше — стрелки/Home/End, как в MesoHeatmap. Фокус держит `focusDate`,
   * чтобы после перерисовки (смена метрики) он оставался на месте.
   */
  const pickables = React.useMemo(
    () => heat.cells.filter((cell) => cell.hasPlan && cell.planDayIndex != null),
    [heat.cells],
  );
  const [focusDate, setFocusDate] = React.useState<string | null>(null);
  const gridRef = React.useRef<HTMLElement | null>(null);
  /**
   * Активная ячейка обязана существовать в ТЕКУЩЕЙ сетке: после листания
   * месяца `focusDate` указывал на дату прошлого месяца, и ни одна ячейка не
   * получала `tabIndex=0` — сетка выпадала из табуляции. Поэтому дата
   * проверяется по текущим pickable-ячейкам, иначе берётся «сегодня»/первая.
   */
  const activeDate = React.useMemo(() => {
    if (focusDate && pickables.some((cell) => cell.date === focusDate)) return focusDate;
    return pickables.find((cell) => cell.isToday)?.date ?? pickables[0]?.date ?? null;
  }, [focusDate, pickables]);

  const focusByDate = (date: string | null) => {
    if (!date) return;
    setFocusDate(date);
    const el = gridRef.current?.querySelector<HTMLButtonElement>(`[data-heat="month"][data-date="${date}"]`);
    el?.focus();
  };

  /** Шаг по дням в нужную сторону, пропуская дни без плана. */
  const stepDate = (from: string | null, delta: number): string | null => {
    if (!from) return pickables[0]?.date ?? null;
    const index = heat.cells.findIndex((cell) => cell.date === from);
    if (index < 0) return pickables[0]?.date ?? null;
    for (let i = index + delta; i >= 0 && i < heat.cells.length; i += delta) {
      const cell = heat.cells[i];
      if (cell.hasPlan && cell.planDayIndex != null) return cell.date;
    }
    return null;
  };

  const onCellKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const from = event.currentTarget.getAttribute('data-date');
    const resolve: Record<string, () => string | null> = {
      ArrowRight: () => stepDate(from, 1),
      ArrowLeft: () => stepDate(from, -1),
      ArrowDown: () => stepDate(from, 7),
      ArrowUp: () => stepDate(from, -7),
      Home: () => pickables[0]?.date ?? null,
      End: () => pickables[pickables.length - 1]?.date ?? null,
    };
    const next = resolve[event.key];
    if (!next) return;
    event.preventDefault();
    focusByDate(next());
  };

  return (
    <section ref={gridRef} data-scale-panel="month" data-heat-panel="month" aria-label="Карта месяца" style={EXEC_CARD}>
      <div style={headerRow}>
        <button type="button" data-act="heat-prev" aria-label="Предыдущий месяц" onClick={onPrev} style={EXEC_NAV_BTN}>
          ‹
        </button>
        <span style={title}>{monthTitle(heat.year, heat.month)}</span>
        <button type="button" data-act="heat-today" onClick={onToday} style={EXEC_TODAY_BTN}>
          Сегодня
        </button>
        <button type="button" data-act="heat-next" aria-label="Следующий месяц" onClick={onNext} style={EXEC_NAV_BTN}>
          ›
        </button>
      </div>
      {/* Метрика интенсивности и экспорт периода: одни и те же данные, разный
          взгляд — по подходам или по тоннажу. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
        <div role="group" aria-label="Метрика интенсивности" style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            data-heat-metric="sets"
            aria-pressed={metric === 'sets'}
            onClick={() => onMetricChange('sets')}
            style={metricBtn(metric === 'sets')}
          >
            подходы
          </button>
          <button
            type="button"
            data-heat-metric="volume"
            aria-pressed={metric === 'volume'}
            onClick={() => onMetricChange('volume')}
            style={metricBtn(metric === 'volume')}
          >
            тоннаж
          </button>
        </div>
        <button
          type="button"
          data-act="heat-export"
          onClick={onExport}
          aria-label="Экспорт месяца в CSV"
          style={{ ...EXEC_TODAY_BTN, marginLeft: 'auto' }}
        >
          CSV
        </button>
      </div>
      <div style={weekdayHeaderRow}>
        {WEEKDAY_LABELS_RU.map((label) => (
          <span key={label} style={weekdayCaption}>
            {label}
          </span>
        ))}
      </div>
      {heat.weeks.map((week, weekIndex) => (
        <div key={weekIndex} style={gridRow}>
          {week.map((cell, cellIndex) =>
            cell ? (
              <HeatCellButton
                key={cell.date}
                cell={cell}
                kind="month"
                onPick={onPickDate}
                tabIndex={cell.date === activeDate ? 0 : -1}
                onFocus={() => setFocusDate(cell.date)}
                onKeyDown={onCellKeyDown}
              />
            ) : (
              // День соседнего месяца не рисуем: тренировка чужого месяца в сетке
              // читалась бы как своя.
              <span key={`empty-${cellIndex}`} aria-hidden="true" style={{ minHeight: 44 }} />
            ),
          )}
        </div>
      ))}
      <HeatSummary heat={heat} period="месяц" />
      {/* Легенда палитры общая для недели и месяца (см. HeatLegend). */}
      <HeatLegend />
      {/* «Как проходит понедельник»: агрегат только по факту, план сюда не подмешиваем. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 8 }} data-heat-weekdays>
        {heat.weekday.map((row) => (
          <div
            key={row.dayOfWeek}
            data-heat="weekday"
            data-sessions={row.sessions}
            data-sets={row.sets}
            data-intensity={row.intensity}
            style={weekdayRow}
          >
            <span style={{ fontWeight: 800, color: row.sessions > 0 ? EXEC_TEXT : EXEC_FAINT }}>{row.label}</span>
            <span style={{ minWidth: 0 }}>
              {row.sessions > 0 ? `${ruCount(row.sessions, RU_SESSIONS)} · ${row.sets} подх.` : 'нет тренировок'}
            </span>
            <span style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
              <span
                style={{
                  display: 'block',
                  height: '100%',
                  width: `${Math.max(0, Math.min(4, row.intensity)) * 25}%`,
                  background: EXEC_HEAT_BG[row.intensity] ?? EXEC_HEAT_BG[0],
                }}
              />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
});
