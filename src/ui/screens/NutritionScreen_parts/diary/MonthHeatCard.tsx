import React, { useMemo, useState } from 'react';
import { formatDate, parseDateOnly } from '../../../../core/utils/date-utils';
import { buildMonthCells, calcGoalStreak, type MonthCell } from './diary-month';

interface MonthHeatCardProps {
  diaryData: Record<string, any>;
  targetKcal: number;
  selectedDate: string;
  onSelectDate?: (date: string) => void;
  today?: string;
}

const WEEKDAY_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const LEVEL_BACKGROUNDS: Record<MonthCell['level'], string> = {
  0: 'rgba(255,255,255,0.04)',
  1: 'rgba(0,230,138,0.12)',
  2: 'rgba(0,230,138,0.28)',
  3: 'rgba(0,230,138,0.5)',
  4: 'rgba(245,158,11,0.35)',
};

export const MonthHeatCard: React.FC<MonthHeatCardProps> = ({
  diaryData,
  targetKcal,
  selectedDate,
  onSelectDate,
  today,
}) => {
  // Отображаемый месяц фиксируется на первом рендере (из selectedDate) и не
  // пересинхронизируется при смене выбранного дня — иначе навигация ‹ ›
  // сбрасывалась бы каждый раз, когда родитель меняет selectedDate.
  const [view, setView] = useState(() => {
    const d = parseDateOnly(selectedDate);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const cells = useMemo(
    () => buildMonthCells(view.year, view.month, diaryData, targetKcal),
    [view.year, view.month, diaryData, targetKcal],
  );
  const todayISO = today ?? formatDate(new Date());
  const streak = useMemo(() => calcGoalStreak(diaryData, targetKcal, todayISO), [diaryData, targetKcal, todayISO]);

  const monthLabel = (() => {
    const raw = new Date(view.year, view.month, 1).toLocaleDateString('ru-RU', {
      month: 'long',
      year: 'numeric',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  })();

  const shiftMonth = (dir: number) => {
    setView((prev) => {
      const d = new Date(prev.year, prev.month + dir, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const navButtonStyle: React.CSSProperties = {
    width: 44,
    height: 44,
    minWidth: 44,
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,0.08)',
    background: 'rgba(255,255,255,0.04)',
    color: 'rgba(255,255,255,0.7)',
    cursor: 'pointer',
    fontSize: 18,
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  return (
    <div
      className="nd-monthheat"
      style={{
        padding: 16,
        borderRadius: 18,
        background: 'linear-gradient(135deg, #18181b 0%, #1e1e22 100%)',
        border: '1px solid rgba(255,255,255,0.06)',
        boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2 }}>
              📅 Календарь месяца
            </span>
            {streak > 0 && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: 'rgba(245,158,11,0.14)',
                  color: '#f59e0b',
                  border: '1px solid rgba(245,158,11,0.25)',
                  whiteSpace: 'nowrap',
                }}
              >
                🔥 {streak} дн. в цели
              </span>
            )}
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', marginTop: 2 }}>{monthLabel}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
          <button type="button" onClick={() => shiftMonth(-1)} aria-label="Предыдущий месяц" style={navButtonStyle}>
            ‹
          </button>
          <button type="button" onClick={() => shiftMonth(1)} aria-label="Следующий месяц" style={navButtonStyle}>
            ›
          </button>
        </div>
      </div>

      {targetKcal <= 0 ? (
        <div
          style={{
            marginTop: 12,
            padding: '12px',
            borderRadius: 12,
            border: '1px dashed rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.03)',
            fontSize: 12,
            color: 'rgba(255,255,255,0.55)',
            textAlign: 'center',
            lineHeight: 1.5,
          }}
        >
          Нет цели по ккал — heatmap недоступна
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 6,
              marginTop: 12,
              marginBottom: 6,
            }}
          >
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                style={{
                  textAlign: 'center',
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'rgba(255,255,255,0.4)',
                  letterSpacing: 0.3,
                }}
              >
                {label}
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
            {cells.map((cell) => {
              const isSelected = cell.date === selectedDate;
              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => onSelectDate?.(cell.date)}
                  data-level={cell.level}
                  data-date={cell.date}
                  aria-label={
                    cell.pct === null
                      ? `${cell.date}: нет данных`
                      : `${cell.date}: ${Math.round(cell.kcal)} ккал, ${Math.round(cell.pct)}% цели`
                  }
                  style={{
                    height: 44,
                    minHeight: 44,
                    minWidth: 0,
                    padding: 0,
                    borderRadius: 10,
                    border: isSelected ? '2px solid var(--accent)' : '1px solid rgba(255,255,255,0.06)',
                    background: LEVEL_BACKGROUNDS[cell.level],
                    color: cell.level === 3 ? '#04150c' : cell.level === 0 ? 'rgba(255,255,255,0.45)' : '#fff',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                    opacity: cell.inMonth ? 1 : 0.35,
                    boxSizing: 'border-box',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {Number(cell.date.slice(8, 10))}
                </button>
              );
            })}
          </div>
          <div
            style={{
              marginTop: 10,
              fontSize: 10,
              color: 'rgba(255,255,255,0.45)',
              textAlign: 'center',
              lineHeight: 1.5,
            }}
          >
            Зелёное — 85–115% цели · янтарное — выше
          </div>
        </>
      )}
    </div>
  );
};
