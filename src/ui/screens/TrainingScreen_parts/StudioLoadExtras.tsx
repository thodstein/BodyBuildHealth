/** StudioLoadExtras.tsx — карточки студии нагрузки: недельный разбор,
 * карта нагрузки (heatmap) и возврат после перерыва.
 *
 * Только представление: все числа/флаги/подсказки приходят пропсами из
 * движков; недостающие данные честно показываются прочерком.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActionRow, EmptyState, MetricRow, Note, StageTitle, StatusTag, type MetricItem } from './StudioKit';
import { ruCount, RU_SESSIONS } from '../../../engines/ru-plural';
import { localIsoDate, mondayOfIso } from '../../../core/local-date';
import { copyOrShareText, saveTextFileApk, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import { ACWR_ZONE_META, type ACWRZone } from '../../../engines/pro/training-load.engine';
import { buildLoadTrends, type LoadTrendsResult } from '../../../engines/studios/load-heatmap.engine';
import {
  mapTelemetryToCheckIn,
  type WearableCheckInPrefill,
  type WearableReadinessTelemetry,
} from '../../../engines/studios/wearable-readiness.engine';
import {
  applyConstraintToWeeklyReview,
  removeTemporaryConstraint,
  subscribeTemporaryConstraints,
  temporaryConstraintForToday,
  type AdjustedRecommendation,
  type TemporaryConstraint,
  type TemporaryConstraintSummary,
} from '../../../engines/studios/temporary-constraints.engine';
import './TrainingStudio.css';
import './StudioLoadExtras.css';

export interface WeeklyReviewCardProps {
  review: {
    hasData: boolean;
    flags: { id: string; text: string; tone: 'ok' | 'warn' | 'danger' | 'info' }[];
    suggestions: { id: string; text: string }[];
    summary: {
      acwr: string;
      readiness: string;
      weightDeltaKg: number | null;
      avgKcal: number | null;
      avgProtein: number | null;
      strengthTop: { exercise: string; deltaPct: number }[];
    };
    /** D-27: добавляется обёрткой applyConstraintToWeeklyReview при активном ограничении. */
    temporaryConstraint?: TemporaryConstraintSummary | null;
    adjustment?: AdjustedRecommendation | null;
  };
  onGoRecovery?: () => void;
}

const DASH = '—';

type FlagTone = 'ok' | 'warn' | 'danger' | 'info';

const FLAG_TAG_TONE: Record<FlagTone, 'ok' | 'warn' | 'danger' | 'signal'> = {
  ok: 'ok',
  warn: 'warn',
  danger: 'danger',
  info: 'signal',
};

const FLAG_TAG_LABEL: Record<FlagTone, string> = {
  ok: 'ОК',
  warn: 'Внимание',
  danger: 'Риск',
  info: 'Инфо',
};

function fmtInt(v: number | null | undefined): string | null {
  if (v == null || !Number.isFinite(Number(v))) return null;
  return String(Math.round(Number(v)));
}

function fmtSigned(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return DASH;
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return `${r > 0 ? '+' : ''}${r}`;
}

function fmtPct(v: number): string {
  if (!Number.isFinite(v)) return DASH;
  const r = Math.round(v * 10) / 10;
  return `${r > 0 ? '+' : ''}${r}%`;
}

function fmtDateFull(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso || DASH;
}

function fmtDayMonth(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}` : iso || DASH;
}

/** Markdown недельного разбора из реальной модели (без выдуманных пунктов и норм). */
export function buildWeeklyReviewMarkdown(
  review: WeeklyReviewCardProps['review'],
  dateISO: string = localIsoDate(),
): string {
  const s = review.summary;
  const hasData = review.hasData;
  const acwr = hasData && s.acwr && s.acwr.trim() ? s.acwr.trim() : DASH;
  const readiness = hasData && s.readiness && s.readiness.trim() ? s.readiness.trim() : DASH;
  const weight =
    hasData && s.weightDeltaKg != null && Number.isFinite(s.weightDeltaKg)
      ? `${fmtSigned(s.weightDeltaKg, 1)} кг`
      : DASH;
  const kcal = hasData ? fmtInt(s.avgKcal) : null;
  const protein = hasData ? fmtInt(s.avgProtein) : null;
  const lines: string[] = [];
  lines.push('# Недельный разбор');
  lines.push('');
  lines.push(`Окно: 7 дней · сформировано: ${fmtDateFull(dateISO)}`);
  lines.push('');
  lines.push('## Показатели');
  lines.push(`- ACWR: ${acwr}`);
  lines.push(`- Готовность: ${readiness}`);
  lines.push(`- Δ веса: ${weight}`);
  lines.push(`- Ккал (среднее за окно): ${kcal != null ? `${kcal} ккал` : DASH}`);
  lines.push(`- Белок (среднее за окно): ${protein != null ? `${protein} г` : DASH}`);
  if (!hasData) {
    lines.push('');
    lines.push('Недельных данных пока недостаточно — заполняйте дневник тренировок, вес и чек-ины.');
  }
  if (review.flags.length > 0) {
    lines.push('');
    lines.push('## Флаги недели');
    for (const f of review.flags) {
      lines.push(`- [${FLAG_TAG_LABEL[f.tone] || 'Инфо'}] ${f.text}`);
    }
  }
  if (hasData) {
    lines.push('');
    lines.push('## Сила: топ прироста');
    if (s.strengthTop.length > 0) {
      for (const item of s.strengthTop) lines.push(`- ${item.exercise}: ${fmtPct(item.deltaPct)}`);
    } else {
      lines.push('- Прирост силы за окно не зафиксирован.');
    }
  }
  if (review.suggestions.length > 0) {
    lines.push('');
    lines.push('## Подсказки');
    for (const sg of review.suggestions) lines.push(`- ${sg.text}`);
  }
  if (review.temporaryConstraint) {
    const tc = review.temporaryConstraint;
    lines.push('');
    lines.push('## Временное ограничение');
    lines.push(`- ${tc.label}: до ${fmtDateFull(tc.untilDate)} (осталось ${tc.daysRemaining} дн.)`);
    if (review.adjustment) {
      const adj = review.adjustment;
      lines.push(
        `- Скорректированные рекомендации: объём ${adj.volumePct}%, интенсивность ${adj.intensityPct}%${
          adj.sessionsPerWeek !== undefined ? `, сессий/нед ${adj.sessionsPerWeek}` : ''
        }`,
      );
      if (adj.note) lines.push(`- ${adj.note}`);
    }
  }
  lines.push('');
  lines.push(
    '_Сформировано локально в Health Engine по 7-дневному окну; ориентир приложения, не медицинская норма и не диагноз._',
  );
  return lines.join('\n');
}

/** JSON недельного разбора: те же поля модели, стабильный порядок ключей. */
export function buildWeeklyReviewJson(
  review: WeeklyReviewCardProps['review'],
  opts?: { weekStart?: string; exportedAt?: string },
): string {
  const today = localIsoDate();
  const weekStart = opts?.weekStart || mondayOfIso(today) || today;
  const exportedAt = opts?.exportedAt || new Date().toISOString();
  return JSON.stringify(
    {
      schema: 'he.training.weekly-review',
      version: 1,
      exportedAt,
      weekStart,
      review,
    },
    null,
    2,
  );
}

function weeklyReviewFileBase(): string {
  const today = localIsoDate();
  return `weekly_review_${mondayOfIso(today) || today}`;
}

export const WeeklyReviewCard: React.FC<WeeklyReviewCardProps> = ({ review, onGoRecovery }) => {
  const s = review.summary;
  const hasData = review.hasData;
  const [exportStatus, setExportStatus] = useState<{ kind: 'share' | 'json' | 'md'; outcome: ApkShareOutcome } | null>(
    null,
  );
  const [activeConstraint, setActiveConstraint] = useState<TemporaryConstraint | null>(() =>
    temporaryConstraintForToday(),
  );
  useEffect(() => {
    setExportStatus(null);
  }, [review]);
  useEffect(() => {
    const sync = () => setActiveConstraint(temporaryConstraintForToday());
    sync();
    return subscribeTemporaryConstraints(sync);
  }, []);
  const todayIso = localIsoDate();
  const decorated = useMemo(
    () => applyConstraintToWeeklyReview(review, activeConstraint, todayIso),
    [review, activeConstraint, todayIso],
  );
  const exportReview = activeConstraint ? decorated : review;
  const constraintSummary = exportReview.temporaryConstraint ?? null;
  const constraintAdjustment = exportReview.adjustment ?? null;
  const bannerText =
    constraintSummary && constraintAdjustment
      ? `Временное ограничение: ${constraintSummary.label} до ${fmtDayMonth(constraintSummary.untilDate)} (осталось ${constraintSummary.daysRemaining} дн.) — рекомендации скорректированы (объём −${100 - constraintAdjustment.volumePct}%, интенсивность ${constraintAdjustment.intensityPct}%)`
      : null;
  const handleRemoveConstraint = () => {
    if (!activeConstraint) return;
    removeTemporaryConstraint(activeConstraint.id);
    setActiveConstraint(temporaryConstraintForToday());
  };

  const shareReview = async () => {
    if (!hasData) return;
    let outcome: ApkShareOutcome = 'failed';
    try {
      const text = buildWeeklyReviewMarkdown(exportReview, localIsoDate());
      outcome = await copyOrShareText(text, 'Недельный разбор');
    } catch {
      outcome = 'failed';
    }
    setExportStatus({ kind: 'share', outcome });
  };

  const downloadReviewJson = async () => {
    if (!hasData) return;
    let outcome: ApkShareOutcome = 'failed';
    try {
      const weekStart = mondayOfIso(localIsoDate()) || localIsoDate();
      const json = buildWeeklyReviewJson(exportReview, { weekStart, exportedAt: new Date().toISOString() });
      outcome = await saveTextFileApk(`${weeklyReviewFileBase()}.json`, json, 'application/json;charset=utf-8');
    } catch {
      outcome = 'failed';
    }
    setExportStatus({ kind: 'json', outcome });
  };

  const downloadReviewMd = async () => {
    if (!hasData) return;
    let outcome: ApkShareOutcome = 'failed';
    try {
      const md = buildWeeklyReviewMarkdown(exportReview, localIsoDate());
      outcome = await saveTextFileApk(`${weeklyReviewFileBase()}.md`, md, 'text/markdown;charset=utf-8');
    } catch {
      outcome = 'failed';
    }
    setExportStatus({ kind: 'md', outcome });
  };

  const acwr = hasData && s.acwr && s.acwr.trim() ? s.acwr : DASH;
  const readiness = hasData && s.readiness && s.readiness.trim() ? s.readiness : DASH;
  const weight =
    hasData && s.weightDeltaKg != null && Number.isFinite(s.weightDeltaKg) ? fmtSigned(s.weightDeltaKg, 1) : DASH;
  const kcal = hasData ? fmtInt(s.avgKcal) : null;
  const protein = hasData ? fmtInt(s.avgProtein) : null;

  const metrics: MetricItem[] = [
    { label: 'ACWR', value: acwr },
    { label: 'Готовность', value: readiness },
    { label: 'Δ веса', value: weight, unit: weight !== DASH ? 'кг' : undefined },
    { label: 'Ккал', value: kcal ?? DASH, unit: kcal ? 'ккал' : undefined, hint: 'среднее за окно' },
    { label: 'Белок', value: protein ?? DASH, unit: protein ? 'г' : undefined, hint: 'среднее за окно' },
  ];

  return (
    <section className="tstudio-review-card" aria-label="Недельный разбор">
      <StageTitle title="Недельный разбор" hint="7-дневное окно: нагрузка, готовность, вес, питание и прирост силы." />
      {bannerText ? (
        <div
          className="tstudio-note"
          data-tone="warn"
          data-temp-constraint-banner="1"
          data-kind={constraintSummary?.kind}
        >
          <p className="tstudio-small" data-temp-constraint-banner-text="1">
            {bannerText}
          </p>
          {constraintAdjustment?.note ? (
            <p className="tstudio-small tstudio-muted" data-temp-constraint-banner-note="1">
              {constraintAdjustment.note}
            </p>
          ) : null}
          {activeConstraint ? (
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                data-temp-constraint-remove="1"
                onClick={handleRemoveConstraint}
              >
                Снять
              </button>
            </ActionRow>
          ) : null}
        </div>
      ) : null}
      <MetricRow items={metrics} ariaLabel="Показатели недели" />

      {!hasData ? (
        <EmptyState
          title="Недельных данных пока недостаточно"
          hint="Заполняйте дневник, вес и чек-ины — разбор появится, когда наберётся 7-дневное окно; пустые показатели честно показываются прочерком."
        />
      ) : (
        <>
          {review.flags.length > 0 ? (
            <div className="tstudio-review-section">
              <h3 className="tstudio-review-subtitle">Флаги недели</h3>
              <ul className="tstudio-review-flags">
                {review.flags.map((f) => (
                  <li key={f.id} className="tstudio-review-flag" data-tone={f.tone}>
                    <StatusTag tone={FLAG_TAG_TONE[f.tone] || 'signal'}>{FLAG_TAG_LABEL[f.tone] || 'Инфо'}</StatusTag>
                    <span className="tstudio-review-flag-text">{f.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {s.strengthTop.length > 0 ? (
            <div className="tstudio-review-section">
              <h3 className="tstudio-review-subtitle">Сила: топ прироста</h3>
              <ul className="tstudio-review-strength">
                {s.strengthTop.map((item, i) => (
                  <li key={`${item.exercise}-${i}`} className="tstudio-review-strength-row">
                    <span className="tstudio-review-strength-ex">{item.exercise}</span>
                    <span
                      className="tstudio-review-strength-val"
                      data-negative={item.deltaPct < 0 ? 'true' : undefined}
                    >
                      {fmtPct(item.deltaPct)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="tstudio-small tstudio-muted">Прирост силы за окно не зафиксирован.</p>
          )}

          {review.suggestions.length > 0 ? (
            <div className="tstudio-review-section">
              <h3 className="tstudio-review-subtitle">Подсказки</h3>
              <ul className="tstudio-review-suggestions">
                {review.suggestions.map((sg) => (
                  <li key={sg.id}>{sg.text}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      {hasData ? (
        <>
          <ActionRow>
            <button type="button" className="tstudio-btn" data-review-action="share" onClick={() => void shareReview()}>
              Поделиться
            </button>
            <button
              type="button"
              className="tstudio-btn"
              data-review-action="json"
              onClick={() => void downloadReviewJson()}
            >
              Скачать JSON
            </button>
            <button
              type="button"
              className="tstudio-btn"
              data-review-action="md"
              onClick={() => void downloadReviewMd()}
            >
              Скачать MD
            </button>
          </ActionRow>
          {exportStatus ? (
            <p className="tstudio-small tstudio-muted" role="status" data-review-status={exportStatus.kind}>
              Недельный разбор: {shareOutcomeLabel(exportStatus.outcome)}
            </p>
          ) : null}
        </>
      ) : null}

      {onGoRecovery ? (
        <ActionRow>
          <button type="button" className="tstudio-link" onClick={onGoRecovery}>
            Чек-ин восстановления →
          </button>
        </ActionRow>
      ) : null}
    </section>
  );
};

export interface LoadHeatmapAcwrInfo {
  ratio: number;
  zone: ACWRZone;
}

export interface LoadHeatmapCardProps {
  heatmap: {
    days: { date: string; load: number; sessions: number; level: 0 | 1 | 2 | 3 | 4 }[];
    weeks: { date: string; load: number; sessions: number; level: 0 | 1 | 2 | 3 | 4 }[][];
    maxLoad: number;
    activeDays: number;
    totalLoad: number;
    streakDays: number;
  };
  /** L-P5: тренды 7/28/84 дня; без пропа считаются из `heatmap.days` (последний день = today). */
  trends?: LoadTrendsResult;
  /** L-P5: ACWR из хаба (ratio + zone); подписи/подсказка зоны — из ACWR_ZONE_META движка. */
  acwr?: LoadHeatmapAcwrInfo | null;
}

function fmtLoad(v: number): string {
  if (!Number.isFinite(v)) return DASH;
  const r = Math.round(v * 10) / 10;
  return String(r);
}

function clampLevel(level: number): 0 | 1 | 2 | 3 | 4 {
  const n = Number.isFinite(level) ? Math.round(level) : 0;
  return Math.max(0, Math.min(4, n)) as 0 | 1 | 2 | 3 | 4;
}

export const LoadHeatmapCard: React.FC<LoadHeatmapCardProps> = ({ heatmap, trends, acwr }) => {
  const weeks = heatmap.weeks.filter((w) => Array.isArray(w) && w.length > 0);
  const summary = `Активных дней: ${heatmap.activeDays} · Суммарная нагрузка: ${fmtLoad(heatmap.totalLoad)} AU · Серия: ${heatmap.streakDays} дн · Максимум: ${fmtLoad(heatmap.maxLoad)} AU`;

  const resolvedTrends = useMemo(() => {
    if (trends) return trends;
    const lastDay = heatmap.days[heatmap.days.length - 1];
    return buildLoadTrends(heatmap.days, lastDay?.date ?? '');
  }, [trends, heatmap.days]);

  const trendWindows = Array.isArray(resolvedTrends?.windows) ? resolvedTrends.windows : [];
  const hasTrendData = trendWindows.some((w) => w.load > 0 || w.sessions > 0 || w.activeDays > 0);
  const maxTrendLoad = trendWindows.reduce((m, w) => (Number.isFinite(w.load) && w.load > m ? w.load : m), 0);
  const acwrMeta =
    acwr && Number.isFinite(acwr.ratio) && acwr.zone && ACWR_ZONE_META[acwr.zone] ? ACWR_ZONE_META[acwr.zone] : null;

  return (
    <section className="tstudio-heatmap-card" aria-label="Карта нагрузки">
      <StageTitle
        title="Карта нагрузки"
        hint="Каждая клетка — день; насыщенность — уровень нагрузки (0–4). Прокрутите по горизонтали, чтобы увидеть все недели."
      />
      <p className="tstudio-small tstudio-muted tstudio-heatmap-text" role="img" aria-label={summary}>
        {summary}
      </p>
      {weeks.length === 0 ? (
        <EmptyState
          title="Нет данных о нагрузке"
          hint="Заполните дневник тренировок — карта появится по дням недели."
        />
      ) : (
        <>
          <div className="tstudio-heatmap-scroll">
            <div className="tstudio-heatmap-grid" role="group" aria-label="Календарь нагрузки по неделям">
              {weeks.map((week, wi) => (
                <div className="tstudio-heatmap-week" key={`${week[0]?.date || 'week'}-${wi}`}>
                  {week.map((day) => {
                    const label = `${day.date}: ${fmtLoad(day.load)} AU, сессий ${day.sessions}`;
                    return (
                      <span
                        key={day.date}
                        className="tstudio-heatmap-cell"
                        data-level={clampLevel(day.level)}
                        role="img"
                        aria-label={label}
                        title={label}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="tstudio-heatmap-legend" aria-hidden="true">
            <span className="tstudio-small tstudio-muted">меньше</span>
            {([0, 1, 2, 3, 4] as const).map((level) => (
              <span key={level} className="tstudio-heatmap-cell tstudio-heatmap-cell-legend" data-level={level} />
            ))}
            <span className="tstudio-small tstudio-muted">больше</span>
          </div>
        </>
      )}

      <div className="tstudio-load-trends" role="group" aria-label="Тренды нагрузки 7, 28 и 84 дня">
        <h3 className="tstudio-review-subtitle">Тренды 7 / 28 / 84 дня</h3>
        {!hasTrendData ? (
          <EmptyState title="Нет данных о нагрузке за 7/28/84 дня" hint="Тренды появятся после тренировок с RPE." />
        ) : (
          <ul className="tstudio-load-trends-list">
            {trendWindows.map((w) => {
              const pct = maxTrendLoad > 0 && w.load > 0 ? Math.max(1, Math.round((w.load / maxTrendLoad) * 100)) : 0;
              const label = `За ${w.days} дн: нагрузка ${fmtLoad(w.load)} AU, ${ruCount(w.sessions, RU_SESSIONS)}, активных дней: ${w.activeDays}, в среднем ${fmtLoad(w.avgPerWeek)} AU/нед`;
              return (
                <li className="tstudio-load-trend-row" key={w.days} data-window={w.days}>
                  <div className="tstudio-load-trend-head">
                    <span className="tstudio-load-trend-label">{w.days} дн</span>
                    <span className="tstudio-load-trend-val">{fmtLoad(w.load)} AU</span>
                  </div>
                  <div className="tstudio-load-trend-bar" role="img" aria-label={label} title={label}>
                    <span className="tstudio-load-trend-fill" style={{ width: `${pct}%` }} data-pct={pct} />
                  </div>
                  <div className="tstudio-load-trend-meta tstudio-small tstudio-muted">
                    {ruCount(w.sessions, RU_SESSIONS)} · активных дней: {w.activeDays} · {fmtLoad(w.avgPerWeek)} AU/нед
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {acwrMeta && acwr ? (
        <p className="tstudio-load-acwr tstudio-small">
          <span className="tstudio-load-acwr-line">
            ACWR {acwr.ratio.toFixed(2)} — {acwrMeta.label}
          </span>
          <span className="tstudio-load-acwr-hint tstudio-muted"> · {acwrMeta.hint}</span>
        </p>
      ) : null}
    </section>
  );
};

export interface WearableReadinessNoteProps {
  telemetry?: WearableReadinessTelemetry | null;
  /** Подставить сон в чек-ин — вызывается только по явному нажатию кнопки. */
  onApply?: (prefill: WearableCheckInPrefill) => void;
}

export const WearableReadinessNote: React.FC<WearableReadinessNoteProps> = ({ telemetry, onApply }) => {
  const mapping = useMemo(() => mapTelemetryToCheckIn(telemetry), [telemetry]);
  const [applied, setApplied] = useState(false);
  useEffect(() => {
    setApplied(false);
  }, [mapping]);

  const handleApply = () => {
    if (!mapping.prefill) return;
    setApplied(true);
    onApply?.(mapping.prefill);
  };

  return (
    <section
      className="tstudio-wearable-note"
      aria-label="Данные носимых для чек-ина"
      data-has-telemetry={mapping.hasData ? 'true' : 'false'}
    >
      <h3 className="tstudio-review-subtitle">Носимые → готовность</h3>
      {!mapping.hasData ? (
        <p className="tstudio-small tstudio-muted tstudio-wearable-empty">
          Нет данных с носимых — заполните чек-ин вручную.
        </p>
      ) : (
        <>
          <p className="tstudio-small tstudio-wearable-line">{mapping.line}</p>
          <p className="tstudio-small tstudio-muted tstudio-wearable-source">{mapping.sourceNote}</p>
          {mapping.prefill ? (
            <>
              <p className="tstudio-small tstudio-wearable-map">
                В чек-ин: сон {fmtLoad(mapping.prefill.sleepHours)} ч
              </p>
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleApply}>
                  Подставить в чек-ин
                </button>
              </ActionRow>
              {applied ? (
                <p className="tstudio-small tstudio-wearable-applied" role="status">
                  Сон {fmtLoad(mapping.prefill.sleepHours)} ч подставлен в чек-ин — проверьте поля и нажмите
                  «Применить».
                </p>
              ) : null}
            </>
          ) : (
            <p className="tstudio-small tstudio-muted tstudio-wearable-no-sleep">
              Сон в данных носимых не указан — заполните поле «Сон» в чек-ине вручную.
            </p>
          )}
          <p className="tstudio-small tstudio-muted tstudio-wearable-hint">
            Носимые не меняют готовность сами — только предзаполняют сон по кнопке.
          </p>
        </>
      )}
    </section>
  );
};

export interface ReturnToTrainingCardProps {
  result: {
    active: boolean;
    layoffDays: number;
    volumeMultiplier: number;
    weightMultiplier: number;
    rirTarget: number;
    reason: string;
  };
}

function fmtMult(v: number): string {
  if (!Number.isFinite(v)) return DASH;
  return String(Math.round(v * 100) / 100);
}

export const ReturnToTrainingCard: React.FC<ReturnToTrainingCardProps> = ({ result }) => {
  if (!result.active) return null;
  return (
    <section className="tstudio-return-card" aria-label="Возврат после перерыва">
      <StageTitle
        title="Возврат после перерыва"
        hint={`Перерыв ${result.layoffDays} дн — постепенный вход в нагрузку.`}
      />
      <MetricRow
        ariaLabel="Параметры возврата"
        items={[
          { label: 'Перерыв', value: result.layoffDays, unit: 'дн' },
          { label: 'Объём', value: `×${fmtMult(result.volumeMultiplier)}` },
          { label: 'Вес', value: `×${fmtMult(result.weightMultiplier)}` },
          { label: 'Целевой RIR', value: result.rirTarget },
        ]}
      />
      <p className="tstudio-small tstudio-return-reason">{result.reason}</p>
      <Note tone="warn">
        Это тренерская эвристика приложения, а не медицинская норма; при боли или травме обратитесь к врачу.
      </Note>
    </section>
  );
};

export default WeeklyReviewCard;
