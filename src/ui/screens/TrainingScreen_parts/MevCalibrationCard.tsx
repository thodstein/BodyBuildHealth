/**
 * MevCalibrationCard.tsx — карточка личного MEV (калибровка по дневнику) в ручном редакторе.
 *
 * Калибровка общая с ББ-авто (`he_bb_mev_calibration`): завершённая калибровка
 * (`resolvedAt` + `userMevByMuscle`) применяется ручным ББ/hybrid-контуром через
 * `manualLandmarksFor` (оценка объёма/качества, печать). PL/ARM/COMBAT остаются
 * на популяционных ориентирах.
 *
 * «Калибровать по дневнику» вызывает `calibrateFromCompletedMesocycles` и честно
 * НЕ сохраняет результат при недостатке свежих данных (`confidence === 'low'` или
 * `recentSessionsAnalyzed < 6`; для высокой достоверности — ≥12 и ≥2 мезоцикла) —
 * существующая калибровка не меняется. Запись/сброс проверяются обратным чтением
 * localStorage: ошибка записи (quota/security) не маскируется под успех, а недоступное
 * чтение при проверке даёт «не удалось подтвердить» вместо ложного утверждения
 * «не применена» / «используется сохранённая калибровка».
 */
import React, { useState } from 'react';
import { CARD, BTN, BTN_GHOST, DIM } from './training-ui';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import {
  calibrateFromCompletedMesocycles,
  clearMEVCalibration,
  isMEVCalibrationComplete,
  mevCalibrationProgress,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../engines/bb/bb-mev-calibration.engine';
import {
  loadManualMevCalibration,
  readManualMevCalibrationStrict,
} from '../../../engines/manual-constructor/manual-landmarks';
import { loadSessions } from '../../../engines/workout-logger.engine';

const MEV_CONFIDENCE_RU: Record<string, string> = {
  high: 'высокая',
  medium: 'средняя',
  low: 'низкая',
};

type MevStatusTone = 'ok' | 'info' | 'warning' | 'error';

interface MevStatus {
  tone: MevStatusTone;
  text: string;
}

const STATUS_STYLE: Record<MevStatusTone, React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'rgba(0,230,138,0.08)', border: '1px solid rgba(0,230,138,0.25)' },
  info: { color: '#93c5fd', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.28)' },
  warning: { color: '#fbbf24', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

export interface MevCalibrationCardProps {
  /** Уровень программы (beginner/intermediate/advanced/enhanced) — вход калибровки. */
  level: string;
  /** Вызывается после сохранения/сброса калибровки (родитель пересчитывает quality/объём). */
  onChanged?: () => void;
}

export const MevCalibrationCard: React.FC<MevCalibrationCardProps> = ({ level, onChanged }) => {
  const [cal, setCal] = useState<MEVCalibration | null>(() => loadManualMevCalibration());
  const [status, setStatus] = useState<MevStatus | null>(null);

  const complete = isMEVCalibrationComplete(cal);
  const progress = mevCalibrationProgress(cal);
  const stateBadge = complete ? '✅ калиброван' : cal ? `📈 нед ${progress.weeksDone}` : 'популяционные';

  const handleCalibrate = () => {
    try {
      const sessions = loadSessions();
      // persist: false — движок считает confidence/persisted по всем сессиям, а инференс —
      // по свежим внутри окна; сохраняем сами только после честной проверки свежих данных.
      const res = calibrateFromCompletedMesocycles(sessions, level || 'intermediate', { persist: false });
      const fresh = res.recentSessionsAnalyzed ?? 0;
      if (res.confidence === 'low' || fresh < 6) {
        // Мало свежих данных (или дневник устарел) — существующую калибровку не трогаем.
        setStatus({
          tone: 'warning',
          text: `⚠ Недостаточно данных дневника для калибровки (свежих тренировок: ${fresh}; нужно ≥6, для высокой достоверности — ≥12 и ≥2 мезоцикла). Существующая калибровка не изменена.`,
        });
        return;
      }
      saveMEVCalibration(res.suggestedCalibration);
      const check = readManualMevCalibrationStrict();
      if (!check.ok) {
        // Чтение недоступно (getItem бросил): запись могла пройти, но подтвердить её нельзя —
        // не утверждаем «калибровка не применена» и не вызываем setCal: существующая
        // калибровка могла остаться в хранилище, и скрывать её в UI нельзя.
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось подтвердить сохранение калибровки (хранилище недоступно) — проверьте позже.',
        });
        return;
      }
      if (!check.value || check.value.id !== res.suggestedCalibration.id) {
        // Чтение работает, но новой калибровки нет (quota/security при записи или вернулось
        // старое значение) — запись не легла, не рапортуем успех.
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось сохранить калибровку (локальное хранилище недоступно или переполнено) — калибровка не применена.',
        });
        return;
      }
      setCal(check.value);
      const confRu = MEV_CONFIDENCE_RU[res.confidence] ?? res.confidence;
      const note = res.notes && res.notes.length > 0 && res.notes[0] ? `: ${res.notes[0]}` : '';
      setStatus({
        tone: 'ok',
        text: `✅ Личный MEV откалиброван (мезо: ${res.mesocyclesAnalyzed}, достоверность: ${confRu})${note}`,
      });
      onChanged?.();
    } catch {
      setStatus({ tone: 'error', text: '⚠ Не удалось прочитать дневник тренировок' });
    }
  };

  const handleReset = () => {
    try {
      clearMEVCalibration();
      const check = readManualMevCalibrationStrict();
      if (!check.ok) {
        // Чтение недоступно (getItem бросил): removeItem мог пройти, поэтому не утверждаем,
        // что «используется сохранённая калибровка», и не скрываем cal в UI без подтверждения.
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось подтвердить сброс калибровки (хранилище недоступно) — проверьте позже.',
        });
        return;
      }
      if (check.value) {
        // Чтение работает, а ключ остался: сброс не прошёл — показываем сохранённую калибровку.
        setCal(check.value);
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось сбросить калибровку (локальное хранилище недоступно) — используется сохранённая калибровка.',
        });
        return;
      }
      setCal(null);
      setStatus({ tone: 'info', text: 'Калибровка сброшена — используются популяционные MEV/MAV/MRV.' });
      onChanged?.();
    } catch {
      setStatus({
        tone: 'error',
        text: '⚠ Не удалось сбросить калибровку (локальное хранилище недоступно) — используется сохранённая калибровка.',
      });
    }
  };

  return (
    <section
      data-manual-mev-calibration=""
      aria-label="Личный MEV — калибровка по дневнику тренировок"
      style={{ ...CARD, padding: 10, borderLeft: '3px solid #60a5fa' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa' }}>🎯 Личный MEV (калибровка)</span>
        <span
          data-manual-mev-state={complete ? 'calibrated' : cal ? 'in-progress' : 'population'}
          style={{
            marginLeft: 'auto',
            fontSize: 10,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 999,
            color: complete ? '#4ade80' : cal ? '#fbbf24' : '#93c5fd',
            background: complete ? 'rgba(0,230,138,0.10)' : cal ? 'rgba(245,158,11,0.10)' : 'rgba(59,130,246,0.10)',
            border: `1px solid ${complete ? 'rgba(0,230,138,0.28)' : cal ? 'rgba(245,158,11,0.28)' : 'rgba(59,130,246,0.28)'}`,
          }}
        >
          {stateBadge}
        </span>
      </div>

      {complete && cal?.userMevByMuscle && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
            {Object.entries(cal.userMevByMuscle).map(([m, v]) => (
              <span
                key={m}
                data-manual-mev-badge={m}
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: 'rgba(96,165,250,0.12)',
                  color: '#bfdbfe',
                  border: '1px solid rgba(96,165,250,0.25)',
                }}
              >
                {MUSCLE_LABEL_RU[m] || m}: {v}
              </span>
            ))}
          </div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.45 }}>
            Персональные MEV применяются к оценке объёма/качества ББ.
          </div>
        </>
      )}

      {cal && !complete && (
        <div style={{ fontSize: 11, color: '#fbbf24', marginBottom: 6, lineHeight: 1.45 }}>
          Калибровка в процессе (нед {progress.weeksDone}) — пока популяционные ориентиры.
        </div>
      )}

      {!cal && (
        <>
          <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginBottom: 4, lineHeight: 1.45 }}>
            Популяционные MEV/MAV/MRV (калибровка не пройдена)
          </div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.45 }}>
            По дневнику тренировок (≥6 сессий) — рассчитает персональные MEV.
          </div>
        </>
      )}

      {status && (
        <div
          role={status.tone === 'ok' || status.tone === 'info' ? 'status' : 'alert'}
          data-manual-mev-status={status.tone}
          style={{
            ...STATUS_STYLE[status.tone],
            fontSize: 10,
            lineHeight: 1.45,
            borderRadius: 8,
            padding: '6px 8px',
            marginBottom: 6,
            overflowWrap: 'anywhere',
          }}
        >
          {status.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
        <button
          type="button"
          data-manual-mev-calibrate=""
          aria-label="Калибровать личный MEV по дневнику тренировок"
          onClick={handleCalibrate}
          style={{
            ...BTN,
            flex: '1 1 180px',
            minHeight: 44,
            padding: '10px 12px',
            fontSize: 12,
            borderRadius: 10,
          }}
        >
          🎯 Калибровать по дневнику
        </button>
        <button
          type="button"
          data-manual-mev-reset=""
          aria-label="Сбросить калибровку личного MEV"
          onClick={handleReset}
          disabled={!cal}
          style={{
            ...BTN_GHOST,
            flex: '0 1 auto',
            minHeight: 44,
            padding: '10px 12px',
            fontSize: 12,
            borderRadius: 10,
            ...(!cal ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
          }}
        >
          🗑 Сбросить
        </button>
      </div>
    </section>
  );
};

export default MevCalibrationCard;
