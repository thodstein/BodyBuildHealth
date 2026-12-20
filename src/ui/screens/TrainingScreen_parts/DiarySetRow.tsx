/**
 * DiarySetRow.tsx — shared set row component for diary entry forms.
 * Used by both QuickEntry (gym mode) and DiaryRecordingForm (detailed mode).
 */
import React, { useState, useEffect } from 'react';
import { epley1RM } from '../../../engines/e1rm';
import { MMCSetPanel } from './MMCSetPanel';

const ACCENT = '#00e68a';

export interface DiarySetData {
  weight: number;
  reps: number;
  /** Измеренный RIR; null — не вводили (не выдумываем 2/0). */
  rir: number | null;
  /** Введённый RPE; null — не вводили. */
  rpe: number | null;
  completed: boolean;
  /** Пауза на груди (жим) — IPF-стиль. */
  pause?: boolean;
}

interface DiarySetRowProps {
  set: DiarySetData;
  setNumber: number;
  isCurrent: boolean;
  isBodyweight: boolean;
  prevData: { weight: number; reps: number; rir: number | null } | null;
  /** 4-й/5-й аргументы — RIR (null, если не вводили) и pause (жим с паузой на груди, IPF-стиль). */
  onComplete: (weight: number, reps: number, rpe: number | null, rir: number | null, pause?: boolean) => void;
  onSkip: () => void;
  /** When true, show compact inline grid (for DiaryRecordingForm). Default: false (full row for QuickEntry). */
  compact?: boolean;
  /** When provided, show MMC/Pump/Joints/Energy panel for the set (записывает в he_mmc_log напрямую). */
  exerciseId?: string;
  exerciseName?: string;
  /** Date of the workout (YYYY-MM-DD). Default: today. */
  date?: string;
  /** Показывать переключатель «Пауза на груди» (жим). По умолчанию скрыт. */
  showPause?: boolean;
}

export const DiarySetRow: React.FC<DiarySetRowProps> = ({
  set,
  setNumber,
  isCurrent,
  isBodyweight,
  prevData,
  onComplete,
  onSkip,
  compact,
  exerciseId,
  exerciseName,
  date,
  showPause,
}) => {
  const [weight, setWeight] = useState(set.weight || prevData?.weight || 0);
  // 0 — «не введено»: не подставляем выдуманные 10 повторов при пустой истории.
  const [reps, setReps] = useState(set.reps || prevData?.reps || 0);
  // RPE/RIR — строки: пустое поле = null (не 7/2/0). 0 в RIR значит только «до отказа».
  const [rpeInput, setRpeInput] = useState(set.rpe != null ? String(set.rpe) : '');
  const [rirInput, setRirInput] = useState(
    set.rir != null ? String(set.rir) : prevData?.rir != null ? String(prevData.rir) : '',
  );
  const [pause, setPause] = useState(set.pause ?? false);
  const [mmcOpen, setMmcOpen] = useState(false);

  const parseOptInt = (raw: string, min: number, max: number): number | null => {
    const t = String(raw ?? '').trim();
    if (!t) return null;
    const n = Math.round(Number(t));
    if (!Number.isFinite(n)) return null;
    return Math.max(min, Math.min(max, n));
  };
  const rpe = parseOptInt(rpeInput, 1, 10);
  const rir = parseOptInt(rirInput, 0, 10);
  const canComplete = reps > 0 && (weight > 0 || isBodyweight);

  useEffect(() => {
    if (prevData && set.weight === 0) {
      setWeight(prevData.weight);
      setReps(prevData.reps);
    }
  }, [prevData]);

  if (set.completed) {
    return (
      <div
        className="train-diarysetrow"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: compact ? '3px 0' : '6px 0',
          borderBottom: '1px solid rgba(255,255,255,0.03)',
          fontSize: compact ? 10 : 11,
        }}
      >
        <span style={{ fontWeight: 700, color: ACCENT, minWidth: 20 }}>#{setNumber}</span>
        <span style={{ color: '#fff', fontWeight: 600 }}>
          {set.weight}кг × {set.reps}
        </span>
        <span style={{ color: '#fff' }}>RPE {set.rpe != null ? set.rpe : '—'}</span>
        <span style={{ color: '#fff' }}>RIR {set.rir != null ? set.rir : '—'}</span>
        <span style={{ color: ACCENT, marginLeft: 'auto', fontSize: compact ? 9 : 10 }}>
          {Math.round(epley1RM(set.weight, set.reps))}кг 1RM
        </span>
      </div>
    );
  }

  const inputStyle: React.CSSProperties = {
    padding: compact ? '5px 4px' : '8px 6px',
    borderRadius: 6,
    background: isBodyweight ? 'rgba(255,255,255,0.03)' : '#18181b',
    border: '1px solid rgba(255,255,255,0.08)',
    color: isBodyweight ? '#fff' : '#fff',
    fontSize: compact ? 11 : 12,
    textAlign: 'center' as const,
    minHeight: compact ? 30 : 36,
    opacity: isBodyweight ? 0.6 : 1,
    boxSizing: 'border-box' as const,
  };

  return (
    <div
      className="train-diarysetrow"
      style={{
        padding: compact ? '4px 0' : '8px 0',
        borderBottom: '1px solid rgba(255,255,255,0.03)',
        background: isCurrent ? 'rgba(0,230,138,0.03)' : 'transparent',
        borderRadius: isCurrent ? 8 : 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: compact ? 3 : 6 }}>
        <span style={{ fontWeight: 700, color: ACCENT, minWidth: 20, fontSize: compact ? 10 : 11 }}>#{setNumber}</span>
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: compact ? 3 : 4 }}>
          <input
            type="number"
            value={weight}
            disabled={isBodyweight}
            onChange={(e) => setWeight(parseFloat(e.target.value) || 0)}
            placeholder={isBodyweight ? 'вес' : 'кг'}
            style={inputStyle}
          />
          <input
            type="number"
            value={reps}
            onChange={(e) => setReps(parseInt(e.target.value) || 0)}
            placeholder="повт"
            style={{ ...inputStyle, color: '#fff' }}
          />
          <input
            type="number"
            min={1}
            max={10}
            value={rpeInput}
            onChange={(e) => setRpeInput(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
            placeholder="RPE"
            style={{ ...inputStyle, color: '#fff' }}
          />
          <input
            type="number"
            min={0}
            max={10}
            value={rirInput}
            onChange={(e) => setRirInput(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
            placeholder="—"
            aria-label="RIR (пусто — не вводили)"
            style={{ ...inputStyle, color: '#fff' }}
          />
        </div>
      </div>
      {!compact && (
        <div style={{ display: 'flex', gap: 6 }}>
          {showPause && (
            <button
              onClick={() => setPause((p) => !p)}
              title="Пауза: на груди (жим, IPF) / в яме (присед) / ниже колен (тяга)"
              aria-pressed={pause}
              style={{
                padding: '10px',
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 11,
                minHeight: 40,
                border: pause ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.08)',
                background: pause ? 'rgba(0,230,138,0.12)' : 'transparent',
                color: pause ? '#00e68a' : '#fff',
                fontWeight: 700,
              }}
            >
              ⏸ Пауза
            </button>
          )}
          <button
            onClick={() => onComplete(weight, reps, rpe, rir, pause)}
            disabled={!canComplete}
            style={{
              flex: 2,
              padding: '10px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: canComplete ? 'linear-gradient(135deg, #00e68a, #00c853)' : 'rgba(255,255,255,0.05)',
              color: canComplete ? '#000' : '#fff',
              fontWeight: 700,
              fontSize: 12,
              minHeight: 40,
            }}
          >
            ✓ Записать
          </button>
          <button
            onClick={onSkip}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'transparent',
              color: '#fff',
              cursor: 'pointer',
              fontSize: 11,
              minHeight: 40,
            }}
          >
            Пропустить
          </button>
          {exerciseId && exerciseName && (
            <button
              onClick={() => setMmcOpen((o) => !o)}
              style={{
                flex: 1,
                padding: '10px',
                borderRadius: 8,
                border: mmcOpen ? '1px solid rgba(0,230,138,0.4)' : '1px solid rgba(255,255,255,0.08)',
                background: mmcOpen ? 'rgba(0,230,138,0.08)' : 'transparent',
                color: mmcOpen ? ACCENT : '#fff',
                cursor: 'pointer',
                fontSize: 11,
                minHeight: 40,
              }}
            >
              🧠 MMC
            </button>
          )}
        </div>
      )}
      {mmcOpen && exerciseId && exerciseName && (
        <div style={{ marginTop: 6 }}>
          <MMCSetPanel exerciseId={exerciseId} exerciseName={exerciseName} setNumber={setNumber} date={date} />
        </div>
      )}
    </div>
  );
};
