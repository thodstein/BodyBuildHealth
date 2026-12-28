import React from 'react';
import { evaluateNutrientLimits, formatLimitWarnings, type NutrientLimitRow } from './nutrient-limits';

interface NutrientLimitsCardProps {
  items: any[];
  kcalTarget?: number;
}

const STATUS_COLOR: Record<NutrientLimitRow['status'], string> = {
  ok: '#22c55e',
  over: '#ef4444',
  unknown: 'rgba(255,255,255,0.45)',
};

/**
 * NutrientLimitsCard — три ориентира «не больше» за день: натрий, сахар,
 * насыщенные жиры. Превышение подсвечивается красным и предупреждением;
 * если по продуктам нет данных (например, сахар не указан на этикетке),
 * показывается «нет данных», а не ноль.
 */
export const NutrientLimitsCard: React.FC<NutrientLimitsCardProps> = ({ items, kcalTarget }) => {
  const rows = evaluateNutrientLimits(items, { kcalTarget });
  const warnings = formatLimitWarnings(rows);
  const hasOver = warnings.length > 0;

  return (
    <div
      className="nd-limits"
      data-over={hasOver ? 'true' : undefined}
      style={{
        padding: '10px 12px',
        borderRadius: 12,
        background: hasOver ? 'rgba(239,68,68,0.06)' : 'rgba(59,130,246,0.05)',
        border: `1px solid ${hasOver ? 'rgba(239,68,68,0.22)' : 'rgba(59,130,246,0.14)'}`,
        marginBottom: 8,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginBottom: 6,
        }}
      >
        <div style={{ fontSize: 10, fontWeight: 700, color: '#93c5fd' }}>🚦 Лимиты за день — не больше</div>
        <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>WHO</span>
      </div>
      {hasOver && (
        <div
          role="alert"
          className="nd-limits-warning"
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: '#fca5a5',
            marginBottom: 6,
            lineHeight: 1.35,
          }}
        >
          ⚠ Превышен ориентир: {warnings.join('; ')}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 5 }}>
        {rows.map((row) => {
          const color = STATUS_COLOR[row.status];
          const valueLabel =
            row.value === null
              ? 'нет данных'
              : `${row.value} / ${row.limit} ${row.unit}${row.pct !== null ? ` (${row.pct}%)` : ''}`;
          return (
            <div
              key={row.id}
              className="nd-limit-row"
              data-limit={row.id}
              data-status={row.status}
              title={row.hint}
              style={{ padding: '5px 7px', borderRadius: 8, background: 'rgba(255,255,255,0.04)' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10 }}>
                <span style={{ color: 'rgba(255,255,255,0.78)', fontWeight: 600 }}>{row.label}</span>
                <span style={{ color, fontWeight: 700, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                  {valueLabel}
                </span>
              </div>
              {row.value !== null && (
                <div
                  style={{
                    marginTop: 3,
                    height: 3,
                    borderRadius: 2,
                    background: 'rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, row.pct ?? 0)}%`,
                      borderRadius: 2,
                      background: color,
                    }}
                  />
                </div>
              )}
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.48)', marginTop: 2, lineHeight: 1.3 }}>
                {row.partial && row.value !== null
                  ? `${row.hint} · учтено ${row.knownItems} из ${row.totalItems} поз. (остальные без данных)`
                  : row.hint}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
