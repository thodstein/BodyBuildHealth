/**
 * StudioHealthPulseExtras.tsx — блоки раздела «Пульт» студии «Здоровье»
 * (HS-волна 23):
 *  • P6 «Дайджест недели» — 7 дней: индекс, изменения, боль/симптомы, анализы,
 *    профилактика; «главное за неделю» и «что дальше» из реальных событий;
 *  • X3 «Стрики и бейджи» — регулярность дневника и замеров без очков и
 *    соревнований.
 *
 * Только представление: расчёты — в `health-digest.engine` и `health-streaks`.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit, классы
 * `.health-digest*` / `.health-streaks*`, токены темы, без сырых hex и инлайна
 * (кроме CSS-переменной прогресса).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { EmptyState, MetricFigure, MetricRow, Worksheet, StatusTag, type MetricItem } from './StudioKit';
import './StudioHealthPulseExtras.css';
import {
  readWeeklyDigest,
  recordHealthDigestSnapshot,
  type WeeklyDigest,
} from '../../../engines/studios/health-digest.engine';
import { readHealthStreaks, type HealthStreaks, type HealthStreakBadge } from '../../../engines/studios/health-streaks';
import type { LabPoint } from '../../../core/types';
import type { LabCompositeResult } from '../../../engines/lab-analysis.engine';

function fmtDate(iso: string | undefined | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function fmtNum1(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return String(Math.round(v * 10) / 10).replace('.', ',');
}

function useStorageTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onStorage = () => setTick((t) => t + 1);
    try {
      window.addEventListener('storage', onStorage);
    } catch {
      /* нет window (SSR/тесты без DOM) — обновление по storage недоступно */
    }
    return () => {
      try {
        window.removeEventListener('storage', onStorage);
      } catch {
        /* ignore */
      }
    };
  }, []);
  return tick;
}

/* ── P6: Дайджест недели ────────────────────────────────────────────────── */

export interface HealthDigestWorksheetProps {
  /** Готовый дайджест (для тестов/встраивания); нет — читается из localStorage. */
  digest?: WeeklyDigest;
  labs?: LabPoint[] | null;
  labAnalysis?: LabCompositeResult | null;
  now?: Date;
}

export const HealthDigestWorksheet: React.FC<HealthDigestWorksheetProps> = ({ digest, labs, labAnalysis, now }) => {
  const tick = useStorageTick();
  const data = useMemo<WeeklyDigest>(() => {
    if (digest) return digest;
    return readWeeklyDigest(now, { labs: labs ?? undefined, labAnalysis: labAnalysis ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digest, labs, labAnalysis, now, tick]);

  useEffect(() => {
    if (digest) return;
    if (data.empty || data.scoreNow == null) return;
    recordHealthDigestSnapshot(now ?? new Date(), data.scoreNow);
  }, [digest, data, now]);

  const scoreTone: MetricItem['tone'] =
    data.scoreNow == null
      ? 'neutral'
      : data.scoreDelta != null && data.scoreDelta < 0
        ? 'warn'
        : data.scoreNow >= 65
          ? 'ok'
          : data.scoreNow >= 45
            ? 'warn'
            : 'danger';

  const scoreHint =
    data.scoreNow == null
      ? 'нет данных индекса'
      : data.scoreDelta == null
        ? 'прошлого снимка нет'
        : data.scoreDelta === 0
          ? 'без изменений к прошлой неделе'
          : `${data.scoreDelta > 0 ? '+' : ''}${data.scoreDelta} к прошлой неделе`;

  const metrics: MetricItem[] = [
    {
      label: 'Индекс',
      value: data.scoreNow != null ? data.scoreNow : '—',
      unit: data.scoreNow != null ? '/100' : undefined,
      hint: scoreHint,
      tone: scoreTone,
    },
    {
      label: 'Изменения',
      value: data.watchCount,
      hint: data.watchHigh > 0 ? `высоких: ${data.watchHigh}` : 'без высоких',
      tone: data.watchHigh > 0 ? 'danger' : 'neutral',
    },
    {
      label: 'Боль, 7 дн',
      value: data.painAvg7 != null ? fmtNum1(data.painAvg7) : '—',
      hint: data.painAvgPrev != null ? `до: ${fmtNum1(data.painAvgPrev)}` : 'прошлой недели нет',
      tone: data.painAvg7 != null && data.painAvgPrev != null && data.painAvg7 > data.painAvgPrev ? 'warn' : 'neutral',
    },
    {
      label: 'Симптомы',
      value: data.symptoms7,
      hint: 'за 7 дней',
      tone: data.symptoms7 > 0 ? 'warn' : 'neutral',
    },
    {
      label: 'Новые анализы',
      value: data.labsNew,
      hint: 'за 7 дней',
      tone: data.labsNew > 0 ? 'ok' : 'neutral',
    },
    {
      label: 'Просрочено',
      value: data.preventionOverdue,
      hint: 'профилактика',
      tone: data.preventionOverdue > 0 ? 'danger' : 'ok',
    },
  ];

  return (
    <Worksheet
      label="Дайджест недели"
      desc="7 дней: индекс, изменения, боль и симптомы, новые анализы и просрочки профилактики — только по вашим данным"
    >
      {data.empty ? (
        <EmptyState
          title="Данных за неделю пока нет"
          hint="Заполните дневник здоровья или внесите анализы — дайджест покажет индекс, изменения и следующие шаги."
        />
      ) : (
        <div className="health-digest">
          <p className="health-digest-period">
            Период: {fmtDate(data.weekFrom)} – {fmtDate(data.weekTo)}
          </p>
          <MetricRow items={metrics} ariaLabel="Метрики недели" />
          <div className="health-digest-lists">
            <div className="health-digest-list-block">
              <strong className="health-digest-list-title">Главное за неделю</strong>
              {data.doneHighlights.length > 0 ? (
                <ul className="health-digest-list" aria-label="Главное за неделю">
                  {data.doneHighlights.map((line, i) => (
                    <li key={`done-${i}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="health-digest-none">Завершённых событий за неделю нет</p>
              )}
            </div>
            <div className="health-digest-list-block">
              <strong className="health-digest-list-title">Что дальше</strong>
              {data.nextSteps.length > 0 ? (
                <ul className="health-digest-list health-digest-list--next" aria-label="Что дальше">
                  {data.nextSteps.map((line, i) => (
                    <li key={`next-${i}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="health-digest-none">Срочных шагов нет</p>
              )}
            </div>
          </div>
        </div>
      )}
    </Worksheet>
  );
};

/* ── X3: Стрики и бейджи ────────────────────────────────────────────────── */

export interface HealthStreaksWorksheetProps {
  /** Готовые серии (для тестов/встраивания); нет — читается из localStorage. */
  streaks?: HealthStreaks;
  now?: Date;
}

function badgeValueText(b: HealthStreakBadge): string {
  return b.earned ? 'Получен' : `${Math.min(b.value, b.target)} / ${b.target}`;
}

export const HealthStreaksWorksheet: React.FC<HealthStreaksWorksheetProps> = ({ streaks, now }) => {
  const tick = useStorageTick();
  const data = useMemo<HealthStreaks>(() => {
    if (streaks) return streaks;
    return readHealthStreaks(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaks, now, tick]);

  return (
    <Worksheet
      label="Стрики и бейджи"
      desc="Регулярность дневника и замеров — без очков и соревнований; серия не обрывается, пока сегодняшний день ещё не заполнен"
    >
      <div className="health-streaks">
        <div className="health-streaks-metrics" role="group" aria-label="Серии регулярности">
          <MetricFigure
            value={data.currentDiaryStreak}
            unit="дн."
            label="текущая серия дневника"
            tone={data.currentDiaryStreak > 0 ? 'ok' : 'neutral'}
          />
          <MetricFigure value={data.longestDiaryStreak} unit="дн." label="лучшая серия дневника" tone="neutral" />
          <MetricFigure
            value={data.currentMeasureStreak}
            unit="дн."
            label="серия замеров (вес/АД/анализы)"
            tone={data.currentMeasureStreak > 0 ? 'ok' : 'neutral'}
          />
        </div>
        <ul className="health-streaks-grid" aria-label="Бейджи регулярности">
          {data.badges.map((b) => {
            const pct = Math.round(Math.max(0, Math.min(1, b.progress)) * 100);
            const shown = Math.min(b.value, b.target);
            return (
              <li
                key={b.id}
                className="health-streaks-badge"
                data-earned={b.earned ? 'true' : 'false'}
                data-badge-id={b.id}
              >
                <div className="health-streaks-badge-head">
                  <span className="health-streaks-badge-title">{b.title}</span>
                  <StatusTag tone={b.earned ? 'ok' : 'neutral'}>{badgeValueText(b)}</StatusTag>
                </div>
                <p className="health-streaks-badge-hint">{b.hint}</p>
                <div
                  className="health-streaks-bar"
                  role="progressbar"
                  aria-label={`${b.title}: прогресс`}
                  aria-valuemin={0}
                  aria-valuemax={b.target}
                  aria-valuenow={shown}
                  aria-valuetext={`${shown} из ${b.target}`}
                >
                  <span
                    className="health-streaks-bar-fill"
                    data-earned={b.earned ? 'true' : 'false'}
                    style={{ '--hs-pct': `${pct}%` } as React.CSSProperties}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Worksheet>
  );
};

export default HealthDigestWorksheet;
