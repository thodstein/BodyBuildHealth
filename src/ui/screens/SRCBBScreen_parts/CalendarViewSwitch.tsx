// LEGACY PL-AUTO — не расширять, новые фичи только в v2
/**
 * CalendarViewSwitch.tsx — единый переключатель календаря ПЛ: оригинал / с тапером.
 *
 * Фаза 2 дедупа: раньше разметка была скопирована дважды в PLPlanView
 * (карточка календаря мезоцикла и карточка плана). Метки передаются готовыми
 * (в них разные счётчики недель), цвета/поведение — канон здесь.
 */
import React from 'react';

export type PLCalendarView = 'original' | 'tapered';

export const CalendarViewSwitch: React.FC<{
  value: PLCalendarView;
  onChange: (v: PLCalendarView) => void;
  originalLabel: string;
  taperedLabel: string;
  dataHook?: string;
}> = ({ value, onChange, originalLabel, taperedLabel, dataHook }) => {
  const btn = (v: PLCalendarView, tone: 'info' | 'warning'): React.CSSProperties => {
    const active = value === v;
    const color = tone === 'info' ? 'var(--info, #1e90ff)' : 'var(--warning, #ffa502)';
    return {
      minHeight: 44,
      padding: '8px 12px',
      borderRadius: 'var(--ath-radius-sm, 10px)',
      fontSize: 11,
      fontWeight: 700,
      cursor: 'pointer',
      border: active ? '1px solid ' + color : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      background: active
        ? tone === 'info'
          ? 'var(--info-soft, rgba(56,189,248,0.14))'
          : 'var(--warn-soft, rgba(255,165,2,0.14))'
        : 'var(--surface-2, #181d26)',
      color: active ? color : 'var(--text-dim, rgba(248,250,252,0.68))',
    };
  };
  return (
    <div data-pl={dataHook ?? 'calendar-view'} style={{ display: 'flex', gap: 6 }}>
      <button
        type="button"
        aria-pressed={value === 'original'}
        onClick={() => onChange('original')}
        style={{ ...(btn('original', 'info')), minHeight: 44 }}
      >
        {originalLabel}
      </button>
      <button
        type="button"
        aria-pressed={value === 'tapered'}
        onClick={() => onChange('tapered')}
        style={{ ...(btn('tapered', 'warning')), minHeight: 44 }}
      >
        {taperedLabel}
      </button>
    </div>
  );
};
