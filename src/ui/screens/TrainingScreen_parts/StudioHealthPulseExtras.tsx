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
import { useHealthT } from './health-studio-i18n';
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
  const { t } = useHealthT();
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
      ? t('нет данных индекса', 'no score data')
      : data.scoreDelta == null
        ? t('прошлого снимка нет', 'no previous snapshot')
        : data.scoreDelta === 0
          ? t('без изменений к прошлой неделе', 'unchanged vs last week')
          : t(
              `${data.scoreDelta > 0 ? '+' : ''}${data.scoreDelta} к прошлой неделе`,
              `${data.scoreDelta > 0 ? '+' : ''}${data.scoreDelta} vs last week`,
            );

  const metrics: MetricItem[] = [
    {
      label: t('Индекс', 'Score'),
      value: data.scoreNow != null ? data.scoreNow : '—',
      unit: data.scoreNow != null ? '/100' : undefined,
      hint: scoreHint,
      tone: scoreTone,
    },
    {
      label: t('Изменения', 'Changes'),
      value: data.watchCount,
      hint:
        data.watchHigh > 0 ? t(`высоких: ${data.watchHigh}`, `high: ${data.watchHigh}`) : t('без высоких', 'no high'),
      tone: data.watchHigh > 0 ? 'danger' : 'neutral',
    },
    {
      label: t('Боль, 7 дн', 'Pain, 7 d'),
      value: data.painAvg7 != null ? fmtNum1(data.painAvg7) : '—',
      hint:
        data.painAvgPrev != null
          ? t(`до: ${fmtNum1(data.painAvgPrev)}`, `prev: ${fmtNum1(data.painAvgPrev)}`)
          : t('прошлой недели нет', 'no previous week'),
      tone: data.painAvg7 != null && data.painAvgPrev != null && data.painAvg7 > data.painAvgPrev ? 'warn' : 'neutral',
    },
    {
      label: t('Симптомы', 'Symptoms'),
      value: data.symptoms7,
      hint: t('за 7 дней', 'over 7 days'),
      tone: data.symptoms7 > 0 ? 'warn' : 'neutral',
    },
    {
      label: t('Новые анализы', 'New labs'),
      value: data.labsNew,
      hint: t('за 7 дней', 'over 7 days'),
      tone: data.labsNew > 0 ? 'ok' : 'neutral',
    },
    {
      label: t('Просрочено', 'Overdue'),
      value: data.preventionOverdue,
      hint: t('профилактика', 'prevention'),
      tone: data.preventionOverdue > 0 ? 'danger' : 'ok',
    },
  ];

  return (
    <Worksheet
      label={t('Дайджест недели', 'Week digest')}
      desc={t(
        '7 дней: индекс, изменения, боль и симптомы, новые анализы и просрочки профилактики — только по вашим данным',
        '7 days: score, changes, pain and symptoms, new labs and overdue prevention — from your data only',
      )}
    >
      {data.empty ? (
        <EmptyState
          title={t('Данных за неделю пока нет', 'No data for the week yet')}
          hint={t(
            'Заполните дневник здоровья или внесите анализы — дайджест покажет индекс, изменения и следующие шаги.',
            'Fill in the health diary or add labs — the digest will show score, changes and next steps.',
          )}
        />
      ) : (
        <div className="health-digest">
          <p className="health-digest-period">
            {t('Период:', 'Period:')} {fmtDate(data.weekFrom)} – {fmtDate(data.weekTo)}
          </p>
          <MetricRow items={metrics} ariaLabel={t('Метрики недели', 'Week metrics')} />
          <div className="health-digest-lists">
            <div className="health-digest-list-block">
              <strong className="health-digest-list-title">{t('Главное за неделю', 'Week highlights')}</strong>
              {data.doneHighlights.length > 0 ? (
                <ul className="health-digest-list" aria-label={t('Главное за неделю', 'Week highlights')}>
                  {data.doneHighlights.map((line, i) => (
                    <li key={`done-${i}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="health-digest-none">
                  {t('Завершённых событий за неделю нет', 'No completed events this week')}
                </p>
              )}
            </div>
            <div className="health-digest-list-block">
              <strong className="health-digest-list-title">{t('Что дальше', 'Next steps')}</strong>
              {data.nextSteps.length > 0 ? (
                <ul className="health-digest-list health-digest-list--next" aria-label={t('Что дальше', 'Next steps')}>
                  {data.nextSteps.map((line, i) => (
                    <li key={`next-${i}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="health-digest-none">{t('Срочных шагов нет', 'No urgent steps')}</p>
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

function badgeValueText(b: HealthStreakBadge, t: (ru: string, en: string) => string): string {
  return b.earned ? t('Получен', 'Earned') : `${Math.min(b.value, b.target)} / ${b.target}`;
}

export const HealthStreaksWorksheet: React.FC<HealthStreaksWorksheetProps> = ({ streaks, now }) => {
  const { t } = useHealthT();
  const tick = useStorageTick();
  const data = useMemo<HealthStreaks>(() => {
    if (streaks) return streaks;
    return readHealthStreaks(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaks, now, tick]);

  return (
    <Worksheet
      label={t('Стрики и бейджи', 'Streaks & badges')}
      desc={t(
        'Регулярность дневника и замеров — без очков и соревнований; серия не обрывается, пока сегодняшний день ещё не заполнен',
        'Diary and measurement regularity — no points or competition; a streak does not break while today is not filled in yet',
      )}
    >
      <div className="health-streaks">
        <div
          className="health-streaks-metrics"
          role="group"
          aria-label={t('Серии регулярности', 'Consistency streaks')}
        >
          <MetricFigure
            value={data.currentDiaryStreak}
            unit={t('дн.', 'days')}
            label={t('текущая серия дневника', 'current diary streak')}
            tone={data.currentDiaryStreak > 0 ? 'ok' : 'neutral'}
          />
          <MetricFigure
            value={data.longestDiaryStreak}
            unit={t('дн.', 'days')}
            label={t('лучшая серия дневника', 'best diary streak')}
            tone="neutral"
          />
          <MetricFigure
            value={data.currentMeasureStreak}
            unit={t('дн.', 'days')}
            label={t('серия замеров (вес/АД/анализы)', 'measurement streak (weight/BP/labs)')}
            tone={data.currentMeasureStreak > 0 ? 'ok' : 'neutral'}
          />
        </div>
        <ul className="health-streaks-grid" aria-label={t('Бейджи регулярности', 'Consistency badges')}>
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
                  <StatusTag tone={b.earned ? 'ok' : 'neutral'}>{badgeValueText(b, t)}</StatusTag>
                </div>
                <p className="health-streaks-badge-hint">{b.hint}</p>
                <div
                  className="health-streaks-bar"
                  role="progressbar"
                  aria-label={t(`${b.title}: прогресс`, `${b.title}: progress`)}
                  aria-valuemin={0}
                  aria-valuemax={b.target}
                  aria-valuenow={shown}
                  aria-valuetext={t(`${shown} из ${b.target}`, `${shown} of ${b.target}`)}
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
