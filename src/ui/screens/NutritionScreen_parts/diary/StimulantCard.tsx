import React, { useCallback, useEffect, useState } from 'react';
import { addStimulant, CAFFEINE_LIMIT_MG, readStimulantDay, type StimulantDay } from './stimulant-log';

/**
 * StimulantCard — быстрые чипы кофеина и алкоголя в табе «День» (рядом с водой).
 * Кофе +100 мг, предтрен/энергетик +200 мг, бокал +14 г этанола. Бюджет кофеина
 * 400 мг подсвечивается, алкоголь — предупреждением про сон/MPS, а не запретом.
 */
export const StimulantCard: React.FC<{ selectedDate: string }> = ({ selectedDate }) => {
  const [day, setDay] = useState<StimulantDay>(() => readStimulantDay(selectedDate));

  const sync = useCallback(() => setDay(readStimulantDay(selectedDate)), [selectedDate]);
  useEffect(() => {
    sync();
    window.addEventListener('he-stimulant-updated', sync);
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('he-stimulant-updated', sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, [sync]);

  const apply = useCallback(
    (delta: { caffeineMg?: number; alcoholG?: number }) => {
      setDay(addStimulant(selectedDate, delta));
    },
    [selectedDate],
  );

  const overCaffeine = day.caffeineMg >= CAFFEINE_LIMIT_MG;
  const barColor = overCaffeine ? '#f59e0b' : '#fb923c';

  const chipStyle: React.CSSProperties = {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    border: '1px solid rgba(251,146,60,0.28)',
    background: 'rgba(251,146,60,0.10)',
    color: '#fdba74',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  };
  const minusStyle: React.CSSProperties = {
    minWidth: 44,
    minHeight: 44,
    padding: '0 10px',
    borderRadius: 10,
    border: '1px solid rgba(255,255,255,0.1)',
    background: 'rgba(255,255,255,0.04)',
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  };

  return (
    <div
      className="nd-stimulant-card"
      data-caffeine-mg={day.caffeineMg}
      data-alcohol-g={day.alcoholG}
      style={{
        padding: '10px 12px',
        borderRadius: 14,
        background: 'rgba(251,146,60,0.05)',
        border: '1px solid rgba(251,146,60,0.16)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#fdba74' }}>☕ Кофеин / 🍺 алкоголь</span>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: overCaffeine ? '#f59e0b' : '#fff',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {day.caffeineMg} / {CAFFEINE_LIMIT_MG} мг
          {day.alcoholG > 0 ? ` · ${day.alcoholG} г` : ''}
        </span>
      </div>
      <div
        style={{
          height: 4,
          borderRadius: 2,
          background: 'rgba(255,255,255,0.08)',
          overflow: 'hidden',
          marginBottom: 8,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${Math.min(100, Math.round((day.caffeineMg / CAFFEINE_LIMIT_MG) * 100))}%`,
            background: barColor,
            borderRadius: 2,
            transition: 'width 0.25s',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => apply({ caffeineMg: 100 })}
          aria-label="Кофеин: добавить 100 мг"
          className="nd-stim-coffee"
          style={chipStyle}
        >
          ☕ Кофе +100 мг
        </button>
        <button
          type="button"
          onClick={() => apply({ caffeineMg: 200 })}
          aria-label="Кофеин: добавить 200 мг (предтрен или энергетик)"
          className="nd-stim-pre"
          style={chipStyle}
        >
          ⚡ Предтрен +200 мг
        </button>
        {day.caffeineMg > 0 && (
          <button
            type="button"
            onClick={() => apply({ caffeineMg: -100 })}
            aria-label="Кофеин: убавить 100 мг"
            className="nd-stim-coffee-minus"
            style={minusStyle}
          >
            −100
          </button>
        )}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
        <button
          type="button"
          onClick={() => apply({ alcoholG: 14 })}
          aria-label="Алкоголь: добавить 14 граммов этанола (бокал)"
          className="nd-stim-alcohol"
          style={{
            ...chipStyle,
            borderColor: 'rgba(167,139,250,0.28)',
            background: 'rgba(167,139,250,0.10)',
            color: '#c4b5fd',
          }}
        >
          🍺 Бокал +14 г
        </button>
        {day.alcoholG > 0 && (
          <button
            type="button"
            onClick={() => apply({ alcoholG: -14 })}
            aria-label="Алкоголь: убавить 14 граммов"
            className="nd-stim-alcohol-minus"
            style={minusStyle}
          >
            −14
          </button>
        )}
      </div>
      {overCaffeine && (
        <div role="status" style={{ fontSize: 10, color: '#f59e0b', marginTop: 6, lineHeight: 1.4 }}>
          ⚠ Кофеин ≥ {CAFFEINE_LIMIT_MG} мг за день — сон и давление могут пострадать.
        </div>
      )}
      {day.alcoholG > 0 && (
        <div role="status" style={{ fontSize: 10, color: '#c4b5fd', marginTop: 6, lineHeight: 1.4 }}>
          🍺 Алкоголь сегодня: сон и восстановление (MPS) страдают — в день тренировки особенно.
        </div>
      )}
    </div>
  );
};
