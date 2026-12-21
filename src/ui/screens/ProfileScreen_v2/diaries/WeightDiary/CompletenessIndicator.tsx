import React from 'react';
import { colors, withAlpha } from '../../ui';
import type { WeightEntry } from '../../../../../engines/profile-store';
import type { Locale } from '../../profile-i18n';
import { FIELD_COLORS, chartFieldLabel } from './WeightChart';

interface CompletenessIndicatorProps {
  entry: WeightEntry;
  locale?: Locale;
}

const FIELDS = [
  'weight',
  'bodyFat',
  'waistCm',
  'chestCm',
  'hipCm',
  'bicepCm',
  'bicepLeftCm',
  'bicepRightCm',
  'thighCm',
  'thighLeftCm',
  'thighRightCm',
  'calfCm',
  'calfLeftCm',
  'calfRightCm',
  'neckCm',
  'forearmCm',
  'muscleMass',
  'waterMass',
] as const;

export const CompletenessIndicator: React.FC<CompletenessIndicatorProps> = ({ entry, locale = 'ru' }) => {
  const filled = FIELDS.filter((f) => typeof entry[f as keyof WeightEntry] === 'number').length;
  const pct = Math.round((filled / FIELDS.length) * 100);
  const color = pct >= 80 ? colors.primary : pct >= 50 ? '#f59e0b' : '#ef4444';

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, height: 6, background: '#27272a', borderRadius: 3, overflow: 'hidden' }}>
          <div
            style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.3s' }}
          />
        </div>
        <small style={{ color, fontSize: 11, minWidth: 32, textAlign: 'right' }}>{pct}%</small>
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
        {FIELDS.map((f) => {
          const has = typeof entry[f as keyof WeightEntry] === 'number';
          return (
            <span
              key={f}
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: 999,
                background: has ? withAlpha(FIELD_COLORS[f] || '#ffffff', '2e') : '#27272a',
                color: has ? '#fff' : '#a1a1aa',
                border: `1px solid ${has ? withAlpha(FIELD_COLORS[f] || '#ffffff', '55') : '#3f3f46'}`,
              }}
            >
              {chartFieldLabel(f, locale)}
            </span>
          );
        })}
      </div>
    </div>
  );
};
