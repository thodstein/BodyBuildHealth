/**
 * CalcViewModeSwitch.tsx — H10: переключатель «Быстро / Обычно / Про».
 * Меняет только представление (см. `calc-view-mode.ts`), расчёт тот же.
 */
import React from 'react';
import { CALC_VIEW_MODES, type CalcViewMode } from './calc-view-mode';
import { useCalcT } from '../support-calc-i18n';

export interface CalcViewModeSwitchProps {
  mode: CalcViewMode;
  onChange: (mode: CalcViewMode) => void;
}

export const CalcViewModeSwitch: React.FC<CalcViewModeSwitchProps> = ({ mode, onChange }) => {
  const { t } = useCalcT();
  const active = CALC_VIEW_MODES.find((m) => m.id === mode) || CALC_VIEW_MODES[1];
  return (
    <div
      data-calc="view-mode"
      data-view-mode-current={mode}
      style={{
        marginBottom: 10,
        borderRadius: 14,
        background: 'linear-gradient(135deg, rgba(96,165,250,0.06), rgba(0,230,138,0.03))',
        border: '1.5px solid rgba(96,165,250,0.16)',
        padding: '10px 12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', letterSpacing: '-0.2px' }}>
          {t('Режим отображения')}
        </span>
        <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.68)' }}>
          {t('Режим меняет только отображение — расчёт и дозы те же.')}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6 }} role="group" aria-label={t('Режим отображения')}>
        {CALC_VIEW_MODES.map((m) => {
          const isActive = m.id === mode;
          const label = t(m.label);
          return (
            <button
              key={m.id}
              type="button"
              data-view-mode={m.id}
              aria-pressed={isActive}
              onClick={() => onChange(m.id)}
              style={{
                flex: '1 1 0',
                minWidth: 0,
                minHeight: 44,
                padding: '8px 4px',
                borderRadius: 10,
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
                background: isActive ? 'rgba(96,165,250,0.18)' : 'rgba(255,255,255,0.04)',
                border: isActive ? '1px solid rgba(96,165,250,0.5)' : '1px solid rgba(255,255,255,0.14)',
                color: isActive ? '#93c5fd' : '#fff',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div
        data-view-mode-desc
        style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)', lineHeight: 1.45, marginTop: 6 }}
      >
        {t(active.desc)}
      </div>
    </div>
  );
};

export default CalcViewModeSwitch;
