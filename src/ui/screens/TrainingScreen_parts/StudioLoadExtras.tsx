/** StudioLoadExtras.tsx — карточки студии нагрузки: недельный разбор,
 * карта нагрузки (heatmap) и возврат после перерыва.
 *
 * Только представление: все числа/флаги/подсказки приходят пропсами из
 * движков; недостающие данные честно показываются прочерком.
 */
import React from 'react';
import { ActionRow, EmptyState, MetricRow, Note, StageTitle, StatusTag, type MetricItem } from './StudioKit';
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

export const WeeklyReviewCard: React.FC<WeeklyReviewCardProps> = ({ review, onGoRecovery }) => {
  const s = review.summary;
  const hasData = review.hasData;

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

export interface LoadHeatmapCardProps {
  heatmap: {
    days: { date: string; load: number; sessions: number; level: 0 | 1 | 2 | 3 | 4 }[];
    weeks: { date: string; load: number; sessions: number; level: 0 | 1 | 2 | 3 | 4 }[][];
    maxLoad: number;
    activeDays: number;
    totalLoad: number;
    streakDays: number;
  };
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

export const LoadHeatmapCard: React.FC<LoadHeatmapCardProps> = ({ heatmap }) => {
  const weeks = heatmap.weeks.filter((w) => Array.isArray(w) && w.length > 0);
  const summary = `Активных дней: ${heatmap.activeDays} · Суммарная нагрузка: ${fmtLoad(heatmap.totalLoad)} AU · Серия: ${heatmap.streakDays} дн · Максимум: ${fmtLoad(heatmap.maxLoad)} AU`;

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
