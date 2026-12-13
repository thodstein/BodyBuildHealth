/**
 * ExecScaleSwitch.tsx — сегментированный выбор масштаба карты: Месяц · Неделя · День.
 *
 * Отдельный memo-компонент: переключатель не должен перерисовываться от
 * таймеров и раскрытых блоков внутри зоны проведения — только от смены масштаба.
 */
import React from 'react';
import { EXEC_SCALE_OPTIONS, type ExecScale } from './exec-data';
import { EXEC_SWITCH, EXEC_SWITCH_ACTIVE } from './exec-styles';

export const ExecScaleSwitch = React.memo(function ExecScaleSwitch({
  value,
  onChange,
}: {
  value: ExecScale;
  onChange: (scale: ExecScale) => void;
}) {
  return (
    <div role="group" aria-label="Масштаб карты тренировок" style={{ display: 'flex', gap: 6 }}>
      {EXEC_SCALE_OPTIONS.map(([key, label]) => {
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            data-scale={key}
            aria-pressed={active}
            aria-label={`Масштаб: ${label}`}
            onClick={() => onChange(key)}
            style={active ? EXEC_SWITCH_ACTIVE : EXEC_SWITCH}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
});
