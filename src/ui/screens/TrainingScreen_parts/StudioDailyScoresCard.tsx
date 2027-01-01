/**
 * StudioDailyScoresCard.tsx — карточка «Daily scores»: три SVG-кольца
 * «Восстановление / Нагрузка / Сон» из `daily-scores.engine`, кнопка «Поделиться»
 * (`copyOrShareText` из core/apk-share) и праздничный эффект (`HolidayEffect`).
 *
 * Нет данных → пустое кольцо с «—» и подписью «нет данных» (без выдуманных нулей).
 * Все числа — wellness-эвристика, не диагноз; дисклеймер печатается под кольцами.
 * Направление «Тренировочный журнал мастера»: классы `.tstudio-daily-*`, токены
 * темы, SVG без сторонних библиотек (role="img" + aria-label), 44px-кнопка,
 * focus-visible, prefers-reduced-motion.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { copyOrShareText, type ApkShareOutcome } from '../../../core/apk-share';
import {
  DAILY_SCORES_DISCLAIMER,
  buildDailyScoresShareText,
  formatDailyScoresDate,
  loadDailyScores,
  type DailyScores,
  type RingScore,
} from '../../../engines/studios/daily-scores.engine';
import { HolidayEffect } from '../../components/HolidayEffect';
import './StudioDailyScoresCard.css';

const RING_RADIUS = 40;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface RingDef {
  key: 'recovery' | 'strain' | 'sleep';
  label: string;
}

const RINGS: readonly RingDef[] = [
  { key: 'recovery', label: 'Восстановление' },
  { key: 'strain', label: 'Нагрузка' },
  { key: 'sleep', label: 'Сон' },
];

function shareOutcomeText(outcome: ApkShareOutcome): string {
  if (outcome === 'shared') return 'Отправлено';
  if (outcome === 'copied') return 'Скопировано в буфер';
  if (outcome === 'saved') return 'Сохранено';
  return 'Не удалось поделиться: буфер обмена недоступен';
}

const DailyRing: React.FC<{ id: RingDef['key']; label: string; ring: RingScore | null }> = ({ id, label, ring }) => {
  const frac = ring ? Math.max(0, Math.min(1, ring.frac)) : 0;
  const dash = `${(frac * RING_CIRCUMFERENCE).toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`;
  const aria = ring ? `${label}: ${ring.score} из 100, ${ring.label}` : `${label}: нет данных`;
  return (
    <li className="tstudio-daily-ring" data-ring={id} data-missing={ring ? 'false' : 'true'}>
      <svg className="tstudio-daily-ring-svg" viewBox="0 0 96 96" role="img" aria-label={aria}>
        <circle className="tstudio-daily-ring-track" cx="48" cy="48" r={RING_RADIUS} />
        {ring ? (
          <circle
            className="tstudio-daily-ring-fill"
            cx="48"
            cy="48"
            r={RING_RADIUS}
            transform="rotate(-90 48 48)"
            style={{ '--ring-dash': dash } as React.CSSProperties}
          />
        ) : null}
        <text className="tstudio-daily-ring-value" x="48" y="48" textAnchor="middle" dominantBaseline="central">
          {ring ? ring.score : '—'}
        </text>
      </svg>
      <span className="tstudio-daily-ring-name">{label}</span>
      <span className="tstudio-daily-ring-state">{ring ? ring.label : 'нет данных'}</span>
    </li>
  );
};

export interface StudioDailyScoresCardProps {
  /** Готовый результат (для тестов/встраивания); иначе читается из localStorage. */
  scores?: DailyScores;
  /** Дата ISO (по умолчанию — сегодня/`today`). */
  date?: string;
  /** Фиксированное «сегодня» для тестов и праздничного эффекта. */
  today?: string;
  /** Показывать праздничный эффект в карточке (по умолчанию да). */
  holiday?: boolean;
}

export const StudioDailyScoresCard: React.FC<StudioDailyScoresCardProps> = ({
  scores,
  date,
  today,
  holiday = true,
}) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = ['storage', 'he-intel-updated'];
    try {
      for (const ev of events) window.addEventListener(ev, bump);
    } catch {
      /* нет window (SSR) — обновление по событиям недоступно */
    }
    return () => {
      try {
        for (const ev of events) window.removeEventListener(ev, bump);
      } catch {
        /* ignore */
      }
    };
  }, []);

  const data = useMemo<DailyScores>(() => {
    if (scores) return scores;
    return loadDailyScores(date, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores, date, today, tick]);

  const [shareOutcome, setShareOutcome] = useState<ApkShareOutcome | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  const handleShare = useCallback(async () => {
    if (shareBusy) return;
    setShareBusy(true);
    setShareOutcome(null);
    try {
      const outcome = await copyOrShareText(buildDailyScoresShareText(data), 'BodyBuildHealth · Daily scores');
      setShareOutcome(outcome);
    } catch {
      setShareOutcome('failed');
    } finally {
      setShareBusy(false);
    }
  }, [data, shareBusy]);

  const ringOf = (key: RingDef['key']): RingScore | null => data[key];
  const note = data.note && data.note.trim() ? data.note.trim() : DAILY_SCORES_DISCLAIMER;

  return (
    <section className="tstudio-daily" aria-label="Daily scores" data-date={data.date}>
      <header className="tstudio-daily-head">
        <p className="tstudio-daily-title" role="heading" aria-level={3}>
          Daily scores
        </p>
        <span className="tstudio-daily-date">{formatDailyScoresDate(data.date)}</span>
      </header>
      <ul className="tstudio-daily-rings">
        {RINGS.map((r) => (
          <DailyRing key={r.key} id={r.key} label={r.label} ring={ringOf(r.key)} />
        ))}
      </ul>
      <div className="tstudio-daily-actions">
        <button
          type="button"
          className="tstudio-btn"
          data-kind="primary"
          disabled={shareBusy}
          onClick={() => {
            void handleShare();
          }}
        >
          Поделиться
        </button>
        {shareOutcome ? (
          <span
            className="tstudio-daily-share-status"
            role="status"
            aria-live="polite"
            data-share-outcome={shareOutcome}
          >
            {shareOutcomeText(shareOutcome)}
          </span>
        ) : null}
      </div>
      <p className="tstudio-daily-note">{note}</p>
      {holiday ? <HolidayEffect today={today} /> : null}
    </section>
  );
};

export default StudioDailyScoresCard;
