import React, { useMemo, useState } from 'react';
import { colors, withAlpha } from '../../ui';
import type { WeightEntry } from '../../../../../engines/profile-store';
import { localIsoDate, parseLocalIsoDate } from '../../../../../core/local-date';
import { detectAnomalies } from '../../diary-helpers';

interface WeeklyHistogramImprovedProps {
  rows: WeightEntry[];
}

interface WeekData {
  week: string;
  mean: number;
  min: number;
  max: number;
  count: number;
  anomaly?: boolean;
}

const WeeklyHistogramImproved: React.FC<WeeklyHistogramImprovedProps> = ({ rows }) => {
  const [hover, setHover] = useState<{
    week: string;
    mean: number;
    min: number;
    max: number;
    count: number;
    anomaly?: boolean;
    x: number;
    y: number;
  } | null>(null);

  const weeks = useMemo<WeekData[]>(() => {
    if (!rows.length) return [];
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const groups: Record<string, { dates: string[]; values: number[] }> = {};
    for (const r of sorted) {
      // Локальный календарный разбор: new Date('YYYY-MM-DD') — UTC и в отрицательном
      // поясе сдвигает понедельник на воскресенье (неделя уезжает на 7 дней назад).
      const d = parseLocalIsoDate(r.date);
      if (!d) continue;
      const dow = (d.getDay() + 6) % 7; // 0 = Пн … 6 = Вс
      const start = new Date(d.getTime());
      start.setDate(d.getDate() - dow);
      const key = localIsoDate(start);
      if (!groups[key]) groups[key] = { dates: [], values: [] };
      groups[key].dates.push(r.date);
      groups[key].values.push(r.weight);
    }
    const anomalies = detectAnomalies(
      'weight',
      rows.map((r) => ({ date: r.date, fields: [{ label: 'Вес', value: String(r.weight), unit: 'кг' }] })),
    );
    const anomalyDates = new Set(anomalies.map((a) => a.date));
    return Object.entries(groups)
      .map(([week, data]) => {
        const mean = data.values.reduce((s, v) => s + v, 0) / data.values.length;
        return {
          week,
          mean,
          min: Math.min(...data.values),
          max: Math.max(...data.values),
          count: data.values.length,
          anomaly: data.dates.some((d) => anomalyDates.has(d)),
        };
      })
      .sort((a, b) => a.week.localeCompare(b.week));
  }, [rows]);

  if (!weeks.length) return null;

  const maxMean = Math.max(...weeks.map((w) => w.mean));
  const minMean = Math.min(...weeks.map((w) => w.mean));
  const chartH = 120;
  const barMaxH = chartH - 20;
  const globalMean = weeks.reduce((s, w) => s + w.mean, 0) / weeks.length;

  return (
    <section
      style={{
        padding: 15,
        background: 'linear-gradient(180deg, rgba(30,30,36,0.9), rgba(18,18,22,0.9))',
        borderRadius: 18,
        border: '1px solid rgba(255,255,255,0.09)',
        marginBottom: 12,
        boxShadow: '0 10px 28px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)',
      }}
    >
      <b style={{ fontSize: 14 }}>📊 Среднее по неделям</b>
      <div style={{ position: 'relative', height: chartH + 30, marginTop: 10 }}>
        {/* Y axis */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            height: barMaxH,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            fontSize: 10,
            color: 'rgba(255,255,255,0.6)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>{maxMean.toFixed(1)}</span>
          <span>{((maxMean + minMean) / 2).toFixed(1)}</span>
          <span>{minMean.toFixed(1)}</span>
        </div>
        {/* Grid lines */}
        <div
          style={{
            position: 'absolute',
            left: 35,
            right: 0,
            top: 0,
            height: barMaxH,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            pointerEvents: 'none',
          }}
        >
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ borderTop: '1px solid #ffffff12', height: 0 }} />
          ))}
        </div>
        {/* Bars */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: barMaxH, marginLeft: 35 }}>
          {weeks.map((w, i) => {
            const h = Math.max(6, ((w.mean - minMean) / Math.max(maxMean - minMean, 0.1)) * (barMaxH - 10));
            const bg = w.anomaly ? '#ef444499' : w.mean > globalMean ? withAlpha(colors.primary, '99') : '#3b82f699';
            return (
              <div
                key={w.week}
                style={{ flex: 1, textAlign: 'center', minWidth: 16, cursor: 'pointer', position: 'relative' }}
                onMouseEnter={() => setHover({ ...w, x: 0, y: 0 })}
                onMouseLeave={() => setHover(null)}
              >
                <div
                  style={{
                    fontSize: 10,
                    color: 'rgba(255,255,255,0.65)',
                    marginBottom: 2,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {w.mean.toFixed(1)}
                </div>
                <div style={{ height: h, background: bg, borderRadius: '4px 4px 0 0', transition: 'opacity 0.15s' }} />
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 3, whiteSpace: 'nowrap' }}>
                  {w.week.slice(5)}
                </div>
              </div>
            );
          })}
        </div>
        {/* Tooltip */}
        {hover && (
          <div
            style={{
              position: 'absolute',
              left: 40,
              top: 10,
              background: 'rgba(0,0,0,0.92)',
              border: '1px solid #555',
              borderRadius: 14,
              padding: '10px 13px',
              fontSize: 12,
              pointerEvents: 'none',
              zIndex: 10,
              whiteSpace: 'nowrap',
              boxShadow: '0 8px 28px rgba(0,0,0,0.55)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <div style={{ color: '#ffffff', marginBottom: 2 }}>{hover.week}</div>
            <div>
              Среднее: <b>{hover.mean.toFixed(1)} кг</b>
            </div>
            <div>
              Мин/макс: {hover.min.toFixed(1)} / {hover.max.toFixed(1)}
            </div>
            <div>Записей: {hover.count}</div>
            {hover.anomaly && <div style={{ color: '#ef4444', marginTop: 2 }}>⚠ Аномалия</div>}
          </div>
        )}
      </div>
    </section>
  );
};

export { WeeklyHistogramImproved };
