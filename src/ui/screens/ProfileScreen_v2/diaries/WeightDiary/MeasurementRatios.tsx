import React, { useMemo } from 'react';
import { colors, withAlpha } from '../../ui';
import { pick, type Locale } from '../../profile-i18n';

export interface Ratio {
  id: string;
  label: string;
  value: number | null;
  ideal: [number, number];
  unit?: string;
  trend?: 'up' | 'down' | 'stable';
  delta?: number;
}

interface MeasurementRatiosProps {
  ratios: Ratio[];
  locale?: Locale;
}

const band = (v: number | null, ideal: [number, number], locale: Locale = 'ru') => {
  if (v === null) return { color: '#27272a', text: '#ffffff', label: '—' };
  if (v >= ideal[0] && v <= ideal[1])
    return {
      color: withAlpha(colors.primary, '18'),
      text: colors.primary,
      label: pick(locale, 'В норме', 'Normal'),
    };
  if (v < ideal[0]) return { color: '#ef444418', text: '#ef4444', label: pick(locale, 'Ниже нормы', 'Below normal') };
  return { color: '#f59e0b18', text: '#f59e0b', label: pick(locale, 'Выше нормы', 'Above normal') };
};

export const MeasurementRatios: React.FC<MeasurementRatiosProps> = ({ ratios, locale = 'ru' }) => {
  if (!ratios.length) return null;
  return (
    <section style={{ padding: 12, background: '#18181b', borderRadius: 10, marginBottom: 12 }}>
      <b>📐 {pick(locale, 'Пропорции', 'Proportions')}</b>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 8,
          marginTop: 8,
        }}
      >
        {ratios.map((r) => {
          const state = band(r.value, r.ideal, locale);
          const trendIcon = r.trend === 'up' ? '▲' : r.trend === 'down' ? '▼' : '●';
          const trendColor = r.trend === 'up' ? colors.primary : r.trend === 'down' ? '#ef4444' : '#ffffff';
          return (
            <div
              key={r.id}
              style={{
                padding: 12,
                background: state.color,
                borderRadius: 14,
                border: `1px solid ${withAlpha(state.text, '44')}`,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 11.5,
                  color: 'rgba(255,255,255,0.65)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 700,
                }}
              >
                <span>{r.label}</span>
                <span style={{ color: trendColor }}>{trendIcon}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 3 }}>
                <b style={{ fontSize: 17, color: state.text, fontVariantNumeric: 'tabular-nums' }}>
                  {r.value !== null ? r.value.toFixed(2) : '—'}
                </b>
                {r.unit && <small style={{ color: colors.textMuted, fontSize: 11 }}>{r.unit}</small>}
                {r.delta !== undefined && Math.abs(r.delta) > 0.001 && (
                  <small
                    style={{
                      color: r.delta > 0 ? colors.primary : '#ef4444',
                      fontSize: 11,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {r.delta > 0 ? '+' : ''}
                    {r.delta.toFixed(2)}
                  </small>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 }}>
                <div style={{ fontSize: 11, color: state.text, fontWeight: 700 }}>{state.label}</div>
                <div style={{ fontSize: 11, color: '#ffffff' }}>
                  {pick(locale, 'идеал', 'ideal')} {r.ideal[0]}-{r.ideal[1]}
                </div>
              </div>
              {r.value !== null && (
                <div style={{ marginTop: 7, height: 6, borderRadius: 99, background: '#3f3f46', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(0, ((r.value - r.ideal[0]) / (r.ideal[1] - r.ideal[0])) * 100))}%`,
                      height: '100%',
                      background: state.text,
                      borderRadius: 2,
                      transition: 'width 0.4s ease',
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
