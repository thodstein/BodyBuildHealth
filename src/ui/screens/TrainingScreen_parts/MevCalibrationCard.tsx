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
 *
 * Синхронизация: карточка строго перечитывает калибровку и дневник при `storage`/`focus`/
 * `visibilitychange` (внешнее изменение из ББ-авто/другой вкладки) — только там вызывается
 * `onChanged`, и только при реальном изменении калибровки. Ошибка чтения storage при этом
 * ничего не скрывает и не дёргает родителя. Событие `manual-mev-calibration-changed` и
 * `refreshKey` обновляют только локальное состояние (родитель уже обновлён источником).
 * Сброс подтверждается через `useConfirmDialog`; бейджи показывают MEV/MAV/MRV, полный
 * список `notes` — в `<details>`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { CARD, BTN, BTN_GHOST, DIM } from './ManualUI';
import { useConfirmDialog } from './ConfirmDialog';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import {
  calibrateFromCompletedMesocycles,
  clearMEVCalibration,
  inferPersonalVolumeFromDiary,
  isMEVCalibrationComplete,
  mevCalibrationProgress,
  personalLandmarksFor,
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
  ok: { color: '#4ade80', background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-line, rgba(0,230,138,0.45))' },
  info: { color: '#93c5fd', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.28)' },
  warning: { color: '#fbbf24', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

const DIARY_WINDOW_WEEKS = 8;
const DIARY_FRESH_NEEDED = 6;

/** Свежие тренировки в 8-недельном окне; -1 — дневник недоступен (ошибка чтения). */
function freshDiaryCountFrom(sessions: unknown, level: string): number {
  try {
    const res = inferPersonalVolumeFromDiary(sessions as any, DIARY_WINDOW_WEEKS, level || 'intermediate');
    const n = Number(res?.recentSessionsAnalyzed ?? 0);
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  } catch {
    return -1;
  }
}

function readFreshDiaryCount(level: string): number {
  try {
    return freshDiaryCountFrom(loadSessions(), level);
  } catch {
    return -1;
  }
}

function sameCalibration(a: MEVCalibration | null, b: MEVCalibration | null): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  } catch {
    return false;
  }
}

/** Текст бейджа мышцы: MEV/MAV/MRV из персональных ориентиров (fallback — сохранённые поля). */
function badgeTextFor(level: string, muscle: string, mevFallback: number, cal: MEVCalibration): string {
  const label = MUSCLE_LABEL_RU[muscle] || muscle;
  let lm: { mev: number; mav: number; mrv: number } | null = null;
  try {
    lm = personalLandmarksFor(level, muscle, 7, cal);
  } catch {
    lm = null;
  }
  if (lm) return `${label}: MEV ${lm.mev} · MAV ${lm.mav} · MRV ${lm.mrv}`;
  const mav = cal.userMavByMuscle?.[muscle];
  const mrv = cal.userMrvByMuscle?.[muscle];
  const parts = [`MEV ${mevFallback}`];
  if (typeof mav === 'number' && Number.isFinite(mav)) parts.push(`MAV ${mav}`);
  if (typeof mrv === 'number' && Number.isFinite(mrv)) parts.push(`MRV ${mrv}`);
  return `${label}: ${parts.join(' · ')}`;
}

export interface MevCalibrationCardProps {
  /** Уровень программы (beginner/intermediate/advanced/enhanced) — вход калибровки. */
  level: string;
  /** Вызывается после сохранения/сброса калибровки (родитель пересчитывает quality/объём). */
  onChanged?: () => void;
  /** Внешняя версия калибровки (например, после недельного протокола) — перечитать без onChanged. */
  refreshKey?: number;
}

export const MevCalibrationCard: React.FC<MevCalibrationCardProps> = ({ level, onChanged, refreshKey }) => {
  const { confirm } = useConfirmDialog();
  const [cal, setCal] = useState<MEVCalibration | null>(() => loadManualMevCalibration());
  const [status, setStatus] = useState<MevStatus | null>(null);
  const [freshDiary, setFreshDiary] = useState<number>(() => readFreshDiaryCount(level));
  const [lastNotes, setLastNotes] = useState<string[]>([]);
  const calRef = useRef<MEVCalibration | null>(cal);
  calRef.current = cal;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  // Внешнее изменение (ББ-авто/другая вкладка/экран): storage, возврат фокуса, видимость.
  // Строгое чтение: ошибка storage не должна скрывать текущую калибровку и дёргать родителя.
  // onChanged зовём только если калибровка реально изменилась — иначе не пересчитываем родителя.
  useEffect(() => {
    const syncExternal = () => {
      const check = readManualMevCalibrationStrict();
      if (!check.ok) return;
      const next = check.value;
      const prev = calRef.current;
      if (!sameCalibration(prev, next)) {
        calRef.current = next;
        setCal(next);
        setStatus(null);
        setLastNotes([]);
        onChangedRef.current?.();
      }
      const nextFresh = readFreshDiaryCount(level);
      setFreshDiary((prevFresh) => (prevFresh === nextFresh ? prevFresh : nextFresh));
    };
    // Соседняя карточка уже позвала onChanged родителя — обновляем только своё состояние,
    // чтобы не поднимать версию родителя вторым вызовом.
    const syncStateOnly = () => {
      const check = readManualMevCalibrationStrict();
      if (!check.ok) return;
      const next = check.value;
      if (!sameCalibration(calRef.current, next)) {
        calRef.current = next;
        setCal(next);
        setStatus(null);
        setLastNotes([]);
      }
      const nextFresh = readFreshDiaryCount(level);
      setFreshDiary((prevFresh) => (prevFresh === nextFresh ? prevFresh : nextFresh));
    };
    window.addEventListener('storage', syncExternal);
    window.addEventListener('focus', syncExternal);
    window.addEventListener('manual-mev-calibration-changed', syncStateOnly);
    document.addEventListener('visibilitychange', syncExternal);
    return () => {
      window.removeEventListener('storage', syncExternal);
      window.removeEventListener('focus', syncExternal);
      window.removeEventListener('manual-mev-calibration-changed', syncStateOnly);
      document.removeEventListener('visibilitychange', syncExternal);
    };
  }, [level]);

  // Соседняя карточка недельного протокола уже позвала onChanged родителя (refreshKey вырос):
  // перечитываем калибровку/дневник без повторного вызова onChanged, чтобы не зацикливать версию.
  useEffect(() => {
    if (refreshKey === undefined) return;
    const check = readManualMevCalibrationStrict();
    if (!check.ok) return;
    const next = check.value;
    if (!sameCalibration(calRef.current, next)) {
      calRef.current = next;
      setCal(next);
      setStatus(null);
      setLastNotes([]);
    }
    const nextFresh = readFreshDiaryCount(level);
    setFreshDiary((prevFresh) => (prevFresh === nextFresh ? prevFresh : nextFresh));
  }, [refreshKey, level]);

  const complete = isMEVCalibrationComplete(cal);
  const progress = mevCalibrationProgress(cal);
  const stateBadge = complete ? '✅ калиброван' : cal ? `📈 нед ${progress.weeksDone}` : 'популяционные';

  const handleCalibrate = () => {
    try {
      const sessions = loadSessions();
      const freshInWindow = freshDiaryCountFrom(sessions, level);
      // persist: false — движок считает confidence/persisted по всем сессиям, а инференс —
      // по свежим внутри окна; сохраняем сами только после честной проверки свежих данных.
      const res = calibrateFromCompletedMesocycles(sessions, level || 'intermediate', { persist: false });
      const fresh = res.recentSessionsAnalyzed ?? 0;
      if (res.confidence === 'low' || fresh < 6) {
        // Мало свежих данных (или дневник устарел) — существующую калибровку не трогаем.
        setFreshDiary(freshInWindow);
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
      calRef.current = check.value;
      setCal(check.value);
      setLastNotes(
        Array.isArray(res.notes) ? res.notes.filter((n) => typeof n === 'string' && n.trim().length > 0) : [],
      );
      setFreshDiary(freshInWindow);
      const confRu = MEV_CONFIDENCE_RU[res.confidence] ?? res.confidence;
      const note = res.notes && res.notes.length > 0 && res.notes[0] ? `: ${res.notes[0]}` : '';
      setStatus({
        tone: 'ok',
        text: `✅ Личный MEV откалиброван (мезо: ${res.mesocyclesAnalyzed}, достоверность: ${confRu})${note}`,
      });
      onChangedRef.current?.();
      try {
        window.dispatchEvent(new Event('manual-mev-calibration-changed'));
      } catch {
        /* ignore */
      }
    } catch {
      setFreshDiary(-1);
      setStatus({ tone: 'error', text: '⚠ Не удалось прочитать дневник тренировок' });
    }
  };

  const handleReset = async () => {
    const ok = await confirm({
      title: 'Сбросить личный MEV?',
      message: 'Персональные MEV/MAV/MRV будут удалены — вернутся популяционные ориентиры.',
      confirmLabel: 'Сбросить',
      danger: true,
    });
    if (!ok) return;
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
        calRef.current = check.value;
        setCal(check.value);
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось сбросить калибровку (локальное хранилище недоступно) — используется сохранённая калибровка.',
        });
        return;
      }
      calRef.current = null;
      setCal(null);
      setLastNotes([]);
      setStatus({ tone: 'info', text: 'Калибровка сброшена — используются популяционные MEV/MAV/MRV.' });
      onChangedRef.current?.();
      try {
        window.dispatchEvent(new Event('manual-mev-calibration-changed'));
      } catch {
        /* ignore */
      }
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
      style={{
        ...CARD,
        padding: 10,
        borderLeft: '3px solid #60a5fa',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 6,
          flexWrap: 'wrap',
          minWidth: 0,
          maxWidth: '100%',
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa', minWidth: 0, overflowWrap: 'anywhere' }}>
          🎯 Личный MEV (калибровка)
        </span>
        <span
          data-manual-mev-state={complete ? 'calibrated' : cal ? 'in-progress' : 'population'}
          style={{
            marginLeft: 'auto',
            fontSize: 10,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 999,
            maxWidth: '100%',
            overflowWrap: 'anywhere',
            color: complete ? '#4ade80' : cal ? '#fbbf24' : '#93c5fd',
            background: complete ? 'rgba(0,230,138,0.10)' : cal ? 'rgba(245,158,11,0.10)' : 'rgba(59,130,246,0.10)',
            border: `1px solid ${complete ? 'rgba(0,230,138,0.28)' : cal ? 'rgba(245,158,11,0.28)' : 'rgba(59,130,246,0.28)'}`,
          }}
        >
          {stateBadge}
        </span>
      </div>

      <div
        data-manual-mev-diary={freshDiary < 0 ? 'unavailable' : `fresh:${freshDiary}`}
        style={{
          fontSize: 10,
          color: DIM,
          marginBottom: 6,
          lineHeight: 1.45,
          minWidth: 0,
          maxWidth: '100%',
          overflowWrap: 'anywhere',
        }}
      >
        {freshDiary < 0
          ? 'Дневник недоступен — не удалось прочитать тренировки.'
          : `Свежих тренировок в окне (${DIARY_WINDOW_WEEKS} нед): ${freshDiary} (нужно ≥${DIARY_FRESH_NEEDED} для калибровки)`}
      </div>

      {complete && cal?.userMevByMuscle && (
        <>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 4,
              marginBottom: 6,
              minWidth: 0,
              maxWidth: '100%',
              alignItems: 'flex-start',
            }}
          >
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
                  minWidth: 0,
                  maxWidth: '100%',
                  whiteSpace: 'normal',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  lineHeight: 1.4,
                }}
              >
                {badgeTextFor(level, m, v, cal)}
              </span>
            ))}
          </div>
          <div
            style={{
              fontSize: 10,
              color: DIM,
              marginBottom: 6,
              lineHeight: 1.45,
              minWidth: 0,
              maxWidth: '100%',
              overflowWrap: 'anywhere',
            }}
          >
            Персональные MEV/MAV/MRV применяются к оценке объёма/качества ББ.
          </div>
        </>
      )}

      {cal && !complete && (
        <div
          style={{
            fontSize: 11,
            color: '#fbbf24',
            marginBottom: 6,
            lineHeight: 1.45,
            minWidth: 0,
            maxWidth: '100%',
            overflowWrap: 'anywhere',
          }}
        >
          Калибровка в процессе (нед {progress.weeksDone}) — пока популяционные ориентиры.
        </div>
      )}

      {!cal && (
        <>
          <div
            style={{
              fontSize: 11,
              color: 'var(--text, #fff)',
              marginBottom: 4,
              lineHeight: 1.45,
              minWidth: 0,
              maxWidth: '100%',
              overflowWrap: 'anywhere',
            }}
          >
            Популяционные MEV/MAV/MRV (калибровка не пройдена)
          </div>
          <div
            style={{
              fontSize: 10,
              color: DIM,
              marginBottom: 6,
              lineHeight: 1.45,
              minWidth: 0,
              maxWidth: '100%',
              overflowWrap: 'anywhere',
            }}
          >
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
            minWidth: 0,
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}
        >
          {status.text}
        </div>
      )}

      {lastNotes.length > 0 && (
        <details
          data-manual-mev-notes=""
          style={{
            marginBottom: 6,
            minWidth: 0,
            maxWidth: '100%',
            fontSize: 10,
            color: DIM,
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          <summary style={{ cursor: 'pointer', fontWeight: 700, color: '#93c5fd', overflowWrap: 'anywhere' }}>
            Пояснения калибровки ({lastNotes.length})
          </summary>
          <ul
            style={{
              margin: '4px 0 0',
              paddingLeft: 16,
              minWidth: 0,
              maxWidth: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {lastNotes.map((n, i) => (
              <li key={i} style={{ fontSize: 10, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                {n}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, minWidth: 0, maxWidth: '100%' }}>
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
            borderRadius: 'var(--ath-radius-sm, 10px)',
          }}
        >
          🎯 Калибровать по дневнику
        </button>
        <button
          type="button"
          data-manual-mev-reset=""
          aria-label="Сбросить калибровку личного MEV"
          onClick={() => void handleReset()}
          disabled={!cal}
          style={{
            ...BTN_GHOST,
            flex: '0 1 auto',
            minHeight: 44,
            padding: '10px 12px',
            fontSize: 12,
            borderRadius: 'var(--ath-radius-sm, 10px)',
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
