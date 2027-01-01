/** StudioWeeklyExtras.tsx — карточки студии восстановления: недельный чек-ин
 * с адаптивной целью, микронутриенты, замеры и лента фото прогресса.
 *
 * Только представление: движки и расчёты приходят готовыми пропсами
 * (структурные типы ниже), импортов студийных движков здесь нет; FFMI и
 * прогноз цели — из общего body-composition.engine без собственных формул.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit,
 * классы `.tstudio-weekly-*`, токены темы, 44px-цели, без нативных select/checkbox,
 * недостающие данные честно показываются прочерком.
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ActionRow,
  EmptyState,
  Field,
  InlineSheet,
  MetricRow,
  Note,
  SegTextTabs,
  StageTitle,
  StatusTag,
  type MetricItem,
} from './StudioKit';
import {
  calcFFMI,
  computeStats,
  ffmiLabel,
  projectWeight,
  type BodyCompEntry,
} from '../../../engines/body-composition.engine';
import { parseLocalIsoDate } from '../../../core/local-date';
import type { StudioPhotoSlot } from '../../../engines/studios/photo-store';
import {
  STUDIO_PHOTO_SLOTS,
  STUDIO_PHOTO_SLOT_LABEL_RU,
  buildPhotoCalendarMonth,
  buildTimeLapseFrames,
  compareStudioPhotos,
  listPhotoDays,
  listPhotoMonths,
  type PhotoComparison,
} from '../../../engines/studios/photo-progress';
import {
  hiddenBodyMetrics,
  latestBodyMetricReadings,
  loadBodyMetricsConfig,
  moveBodyMetric,
  saveBodyMetricsConfig,
  showAllBodyMetrics,
  toggleBodyMetric,
  visibleBodyMetrics,
  type BodyMetricsConfig,
} from '../../../engines/studios/body-metrics-config';
import {
  BODY_PROFILES_MAX,
  BODY_PROFILE_NAME_MAX,
  createBodyProfile,
  deleteBodyProfile,
  getActiveBodyProfile,
  listBodyProfiles,
  measurementsForProfile,
  renameBodyProfile,
  setActiveBodyProfile,
  type BodyProfile,
} from '../../../engines/studios/body-profiles';
import './TrainingStudio.css';
import './StudioWeeklyExtras.css';

const DASH = '—';

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function fmtInt(v: number | null | undefined): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  return String(Math.round(v));
}

function fmtSigned(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  if (rounded === 0) return '0';
  const abs = fmtNum(Math.abs(rounded), digits);
  return rounded > 0 ? `+${abs}` : `−${abs}`;
}

function fmtWithUnit(v: number | null | undefined, unit: string, digits = 2): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const num = fmtNum(v, digits);
  return unit ? `${num} ${unit}` : num;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isValidIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function fmtDateFull(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function kcalOf(v: number | null | undefined): number | null {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.round(v);
}

/* ── Недельный чек-ин и смена цели ─────────────────────────────────────── */

export type WeeklyCheckInAction = 'decrease' | 'increase' | 'hold' | 'insufficient_data';
export type WeeklyCheckInConfidence = 'low' | 'medium' | 'high';
export type WeeklyCheckInFlagTone = 'ok' | 'warn' | 'danger' | 'info';

export interface WeeklyCheckInFlag {
  id: string;
  text: string;
  tone: WeeklyCheckInFlagTone;
}

export interface WeeklyCheckInSuggestion {
  id: string;
  text: string;
}

export interface WeeklyCheckInResult {
  hasData: boolean;
  weightTrendKgPerWeek: number | null;
  avgKcal: number | null;
  avgProteinG: number | null;
  energyBalanceKcalPerDay: number | null;
  suggestedTargetKcal: number | null;
  action: WeeklyCheckInAction;
  etaWeeks: number | null;
  confidence: WeeklyCheckInConfidence;
  trainingDayKcal: number | null;
  restDayKcal: number | null;
  flags: WeeklyCheckInFlag[];
  suggestions: WeeklyCheckInSuggestion[];
  reason: string;
}

export interface WeeklyCheckInSheetProps {
  open: boolean;
  onClose: () => void;
  result: WeeklyCheckInResult;
  onApplyTarget?: (kcal: number) => void;
  onDismiss?: () => void;
}

const ACTION_LABEL: Record<string, string> = {
  decrease: 'снизить цель',
  increase: 'повысить цель',
  hold: 'оставить',
  insufficient_data: 'мало данных',
};

function actionLabel(action: string | null | undefined): string {
  if (!action) return DASH;
  return ACTION_LABEL[action] || action;
}

type TagTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

function actionTone(action: string | null | undefined): TagTone {
  if (action === 'decrease' || action === 'increase' || action === 'снизить цель' || action === 'повысить цель') {
    return 'signal';
  }
  if (action === 'hold' || action === 'оставить' || action === 'insufficient_data' || action === 'мало данных') {
    return 'neutral';
  }
  return 'signal';
}

const CONFIDENCE_META: Record<string, { label: string; tone: TagTone }> = {
  low: { label: 'низкая', tone: 'warn' },
  medium: { label: 'средняя', tone: 'signal' },
  high: { label: 'высокая', tone: 'ok' },
};

function confidenceMeta(confidence: string | null | undefined): { label: string; tone: TagTone } {
  if (!confidence) return { label: DASH, tone: 'neutral' };
  return CONFIDENCE_META[confidence] || { label: confidence, tone: 'neutral' };
}

const FLAG_META: Record<string, { label: string; tone: TagTone }> = {
  ok: { label: 'ОК', tone: 'ok' },
  warn: { label: 'Внимание', tone: 'warn' },
  danger: { label: 'Риск', tone: 'danger' },
  info: { label: 'Инфо', tone: 'signal' },
};

function flagMeta(tone: string | null | undefined): { label: string; tone: TagTone } {
  if (!tone) return { label: 'Инфо', tone: 'signal' };
  return FLAG_META[tone] || { label: 'Инфо', tone: 'signal' };
}

export interface TargetChangeCardProps {
  currentKcal: number | null;
  suggestedKcal: number | null;
  action: string;
  reason: string;
  onApply: () => void;
  onKeep: () => void;
  canApply?: boolean;
}

export const TargetChangeCard: React.FC<TargetChangeCardProps> = ({
  currentKcal,
  suggestedKcal,
  action,
  reason,
  onApply,
  onKeep,
  canApply,
}) => {
  const current = kcalOf(currentKcal);
  const suggested = kcalOf(suggestedKcal);
  const actionText = actionLabel(action);
  const reasonText = reason && reason.trim() ? reason : DASH;

  return (
    <section className="tstudio-weekly-target-card" aria-label="Изменение цели по калориям">
      <div className="tstudio-weekly-target-head">
        {/* Слева — факт (средние ккал из дневника), справа — предлагаемая цель:
            не выдаём средний факт за текущую цель. */}
        <span className="tstudio-weekly-target-title">Факт за неделю → новая цель</span>
        {actionText !== DASH ? <StatusTag tone={actionTone(action)}>{actionText}</StatusTag> : null}
      </div>

      <div className="tstudio-weekly-target-flow">
        <span className="tstudio-weekly-target-current">
          {current != null ? current : DASH}
          {current != null ? <small className="tstudio-weekly-target-unit">ккал</small> : null}
        </span>
        <span className="tstudio-weekly-target-arrow" aria-hidden="true">
          →
        </span>
        <strong className="tstudio-weekly-target-suggested">
          {suggested != null ? suggested : DASH}
          {suggested != null ? <small className="tstudio-weekly-target-unit">ккал</small> : null}
        </strong>
      </div>

      <p className="tstudio-weekly-target-reason">{reasonText}</p>

      <ActionRow align="right">
        <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onKeep}>
          Оставить
        </button>
        <button type="button" className="tstudio-btn" data-kind="primary" disabled={!canApply} onClick={onApply}>
          Применить
        </button>
      </ActionRow>
    </section>
  );
};

export const WeeklyCheckInSheet: React.FC<WeeklyCheckInSheetProps> = ({
  open,
  onClose,
  result,
  onApplyTarget,
  onDismiss,
}) => {
  const hasData = !!result.hasData;
  const confidence = confidenceMeta(result.confidence);
  const suggested = kcalOf(result.suggestedTargetKcal);
  const current = hasData ? kcalOf(result.avgKcal) : null;

  const trendText = hasData ? fmtSigned(result.weightTrendKgPerWeek, 2) : DASH;
  const avgKcalText = hasData ? fmtInt(result.avgKcal) : DASH;
  const avgProteinText = hasData ? fmtInt(result.avgProteinG) : DASH;
  const balanceText = hasData ? fmtSigned(result.energyBalanceKcalPerDay, 0) : DASH;
  const etaText = hasData ? fmtNum(result.etaWeeks, 1) : DASH;

  const trainingText = hasData ? fmtWithUnit(kcalOf(result.trainingDayKcal), 'ккал', 0) : DASH;
  const restText = hasData ? fmtWithUnit(kcalOf(result.restDayKcal), 'ккал', 0) : DASH;

  const metrics: MetricItem[] = [
    { label: 'Тренд веса', value: trendText, unit: trendText !== DASH ? 'кг/нед' : undefined, hint: 'за неделю' },
    {
      label: 'Средние ккал',
      value: avgKcalText,
      unit: avgKcalText !== DASH ? 'ккал' : undefined,
      hint: 'в день',
    },
    {
      label: 'Белок',
      value: avgProteinText,
      unit: avgProteinText !== DASH ? 'г' : undefined,
      hint: 'в день',
    },
    {
      label: 'Энергобаланс',
      value: balanceText,
      unit: balanceText !== DASH ? 'ккал/день' : undefined,
    },
    { label: 'ETA', value: etaText, unit: etaText !== DASH ? 'нед' : undefined, hint: 'недель до цели' },
  ];

  const flags = Array.isArray(result.flags) ? result.flags : [];
  const suggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
  const reasonText = result.reason && result.reason.trim() ? result.reason : DASH;

  return (
    <InlineSheet open={open} onClose={onClose} title="Недельный чек-ин" closeLabel="Закрыть">
      <div className="tstudio-weekly-sheet">
        <div className="tstudio-weekly-meta">
          <span className="tstudio-weekly-meta-item">
            <span className="tstudio-weekly-meta-k">Уверенность</span>
            <StatusTag tone={confidence.tone}>{confidence.label}</StatusTag>
          </span>
          {!hasData ? (
            <span className="tstudio-weekly-meta-item">
              <span className="tstudio-weekly-meta-k">Рекомендация</span>
              <StatusTag tone={actionTone(result.action)}>{actionLabel(result.action)}</StatusTag>
            </span>
          ) : null}
        </div>

        <MetricRow items={metrics} ariaLabel="Показатели недельного чек-ина" />

        {!hasData ? (
          <>
            <EmptyState
              title="Недостаточно данных для чек-ина"
              hint="Заполняйте дневник питания и вес несколько дней — энергобаланс и новая цель появятся, когда данных станет достаточно."
            />
            <p className="tstudio-weekly-reason">{reasonText}</p>
          </>
        ) : (
          <>
            <TargetChangeCard
              currentKcal={current}
              suggestedKcal={suggested}
              action={result.action}
              reason={reasonText}
              onApply={() => {
                if (suggested != null) onApplyTarget?.(suggested);
              }}
              onKeep={() => onDismiss?.()}
              canApply={suggested != null && !!onApplyTarget}
            />
            <div className="tstudio-weekly-split" role="group" aria-label="Цели по дням">
              <div className="tstudio-weekly-split-item">
                <span className="tstudio-weekly-split-k">Тренировочный день</span>
                <span className="tstudio-weekly-split-v">{trainingText}</span>
              </div>
              <div className="tstudio-weekly-split-item">
                <span className="tstudio-weekly-split-k">День отдыха</span>
                <span className="tstudio-weekly-split-v">{restText}</span>
              </div>
            </div>
          </>
        )}

        {flags.length > 0 ? (
          <div className="tstudio-weekly-section">
            <h4 className="tstudio-weekly-subtitle">Флаги</h4>
            <ul className="tstudio-weekly-flags">
              {flags.map((flag) => {
                const meta = flagMeta(flag.tone);
                return (
                  <li key={flag.id} className="tstudio-weekly-flag" data-tone={flag.tone}>
                    <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
                    <span className="tstudio-weekly-flag-text">{flag.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {suggestions.length > 0 ? (
          <div className="tstudio-weekly-section">
            <h4 className="tstudio-weekly-subtitle">Подсказки</h4>
            <ul className="tstudio-weekly-suggestions">
              {suggestions.map((suggestion) => (
                <li key={suggestion.id}>{suggestion.text}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <ActionRow align="right">
          {suggested != null && onApplyTarget ? (
            <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => onApplyTarget(suggested)}>
              Применить цель
            </button>
          ) : null}
          {onDismiss ? (
            <button type="button" className="tstudio-btn" onClick={onDismiss}>
              Оставить как есть
            </button>
          ) : null}
        </ActionRow>
      </div>
    </InlineSheet>
  );
};

/* ── Микронутриенты ────────────────────────────────────────────────────── */

export type MicronutrientStatus = 'low' | 'ok' | 'high' | 'no_data';

export interface MicronutrientItem {
  id: string;
  label: string;
  unit: string;
  avg: number;
  norm: number;
  pct: number;
  status: MicronutrientStatus;
  gap: number;
  source: string;
  foods: string[];
}

export interface MicronutrientReportData {
  hasData: boolean;
  days: number;
  items: MicronutrientItem[];
  missingData: string[];
  notes: string[];
}

export interface MicronutrientReportProps {
  report: MicronutrientReportData | null;
  onExplain?: () => void;
}

const MICRO_STATUS: Record<string, { label: string; tone: TagTone }> = {
  low: { label: 'ниже нормы', tone: 'warn' },
  ok: { label: 'норма', tone: 'ok' },
  high: { label: 'выше верхней границы', tone: 'warn' },
  no_data: { label: 'нет данных', tone: 'neutral' },
};

function microStatusMeta(status: string | null | undefined): { label: string; tone: TagTone } {
  if (!status) return { label: 'нет данных', tone: 'neutral' };
  return MICRO_STATUS[status] || { label: 'нет данных', tone: 'neutral' };
}

export const MicronutrientReport: React.FC<MicronutrientReportProps> = ({ report, onExplain }) => {
  const data = report && report.hasData ? report : null;
  const missing = report && Array.isArray(report.missingData) ? report.missingData.filter(Boolean) : [];
  const notes = data && Array.isArray(data.notes) ? data.notes.filter(Boolean) : [];
  const items = data && Array.isArray(data.items) ? data.items : [];
  const emptyHint =
    missing.length > 0
      ? `Нет данных: ${missing.join(', ')}`
      : 'Заполните дневник питания — отчёт по витаминам и минералам появится, когда наберутся дни с известным составом.';

  return (
    <section className="tstudio-weekly-micro" aria-label="Микронутриенты">
      <StageTitle
        title="Микронутриенты"
        hint={data ? `Дней в отчёте: ${data.days}` : 'Витамины и минералы из еды и добавок против норм.'}
      />

      {!data ? (
        <EmptyState title="Недостаточно данных по микронутриентам" hint={emptyHint} />
      ) : (
        <>
          {items.length === 0 ? (
            <EmptyState
              title="Показателей пока нет"
              hint="Заполните дневник питания за несколько дней — показатели появятся в отчёте."
            />
          ) : (
            <ul className="tstudio-weekly-micro-list" aria-label="Микронутриенты по показателям">
              {items.map((item) => {
                const meta = microStatusMeta(item.status);
                const noData = item.status === 'no_data';
                const avgText = noData ? DASH : fmtWithUnit(item.avg, item.unit, 2);
                const normText = fmtWithUnit(item.norm, item.unit, 2);
                const pctText = noData ? DASH : `${fmtNum(item.pct, 1)}%`;
                const gapText = noData ? DASH : fmtWithUnit(item.gap, item.unit, 2);
                const foods = Array.isArray(item.foods) ? item.foods.filter(Boolean) : [];
                const sourceText = item.source && item.source.trim() ? item.source : DASH;
                return (
                  <li key={item.id} className="tstudio-weekly-micro-item" data-status={item.status}>
                    <div className="tstudio-weekly-micro-head">
                      <span className="tstudio-weekly-micro-label">{item.label}</span>
                      <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
                    </div>

                    <div className="tstudio-weekly-micro-values">
                      <div className="tstudio-weekly-micro-cell">
                        <span className="tstudio-weekly-micro-k">среднее</span>
                        <span className="tstudio-weekly-micro-v">{avgText}</span>
                      </div>
                      <div className="tstudio-weekly-micro-cell">
                        <span className="tstudio-weekly-micro-k">целевая норма</span>
                        <span className="tstudio-weekly-micro-v">{normText}</span>
                      </div>
                      <div className="tstudio-weekly-micro-cell">
                        <span className="tstudio-weekly-micro-k">% нормы</span>
                        <span className="tstudio-weekly-micro-v">{pctText}</span>
                      </div>
                    </div>

                    <div className="tstudio-weekly-micro-line">
                      <span className="tstudio-weekly-micro-k">Разница с нормой</span>
                      <span className="tstudio-weekly-micro-gap">{gapText}</span>
                    </div>
                    <div className="tstudio-weekly-micro-source">Источник: {sourceText}</div>
                    <div className="tstudio-weekly-micro-foods">
                      Чем закрыть: {foods.length > 0 ? foods.join(', ') : 'нет подсказок'}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {missing.length > 0 ? <p className="tstudio-weekly-missing">Нет данных: {missing.join(', ')}</p> : null}

          {notes.length > 0 ? (
            <ul className="tstudio-weekly-notes" aria-label="Примечания к отчёту">
              {notes.map((note, i) => (
                <li key={`note-${i}`}>{note}</li>
              ))}
            </ul>
          ) : null}
        </>
      )}

      {onExplain ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" onClick={onExplain}>
            Как считаются нормы
          </button>
        </ActionRow>
      ) : null}
    </section>
  );
};

/* ── Замеры и прогресс ─────────────────────────────────────────────────── */

export interface MeasurementEntry {
  date: string;
  weightKg?: number;
  waistCm?: number;
  hipsCm?: number;
  chestCm?: number;
  neckCm?: number;
  armCm?: number;
  thighCm?: number;
  calfCm?: number;
  bfPercent?: number;
  photoCount?: number;
  /** Профиль BodyTrack; записи без поля относятся к первому (дефолтному) профилю. */
  profileId?: string;
}

export interface MeasurementDraft {
  date: string;
  weightKg?: number;
  waistCm?: number;
  hipsCm?: number;
  chestCm?: number;
  neckCm?: number;
  armCm?: number;
  thighCm?: number;
}

export interface MeasurementsDiaryProps {
  entries: MeasurementEntry[];
  heightCm?: number;
  /** Цель по весу (кг); без неё прогноз честно не строится. */
  goalWeight?: number;
  onAdd?: (entry: MeasurementDraft) => void;
  onDelete?: (date: string) => void;
  onExplain?: () => void;
}

type MeasureField = 'weightKg' | 'waistCm' | 'hipsCm' | 'chestCm' | 'neckCm' | 'armCm' | 'thighCm';

const MEASURE_FIELDS: Array<{ key: MeasureField; label: string; unit: string }> = [
  { key: 'weightKg', label: 'Вес', unit: 'кг' },
  { key: 'waistCm', label: 'Талия', unit: 'см' },
  { key: 'hipsCm', label: 'Бёдра', unit: 'см' },
  { key: 'chestCm', label: 'Грудь', unit: 'см' },
  { key: 'neckCm', label: 'Шея', unit: 'см' },
  { key: 'armCm', label: 'Рука', unit: 'см' },
  { key: 'thighCm', label: 'Бедро', unit: 'см' },
];

const EMPTY_MEASURE_VALUES: Record<MeasureField, string> = {
  weightKg: '',
  waistCm: '',
  hipsCm: '',
  chestCm: '',
  neckCm: '',
  armCm: '',
  thighCm: '',
};

function finiteMeasure(v: number | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

/** Разница календарных дней между ISO-датами (округление до суток, без DST-сдвига). */
function daysBetweenIso(fromIso: string, toIso: string): number | null {
  const from = parseLocalIsoDate(fromIso);
  const to = parseLocalIsoDate(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

function waistHeightRatioText(entry: MeasurementEntry, heightCm?: number): string {
  if (!finiteMeasure(entry.waistCm) || !finiteMeasure(heightCm)) return DASH;
  const ratio = entry.waistCm / heightCm;
  return (Math.round(ratio * 100) / 100).toFixed(2).replace('.', ',');
}

function navyPercentText(entry: MeasurementEntry): string {
  if (entry.bfPercent == null || typeof entry.bfPercent !== 'number' || !Number.isFinite(entry.bfPercent)) {
    return DASH;
  }
  return `${fmtNum(entry.bfPercent, 1)}%`;
}

function weightTrendText(entries: MeasurementEntry[]): string | null {
  const withWeight = entries
    .filter((entry) => finiteMeasure(entry.weightKg))
    .slice()
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  if (withWeight.length < 2) return null;
  const first = withWeight[0].weightKg as number;
  const last = withWeight[withWeight.length - 1].weightKg as number;
  return `${fmtSigned(last - first, 2)} кг`;
}

/* ── FFMI и прогноз цели — значения из body-composition.engine ──────────── */

interface FfmiSummary {
  value: number;
  label: string;
}

/** FFMI по последней записи, где есть и вес, и % жира (обе величины с одной даты). */
function ffmiSummary(entries: MeasurementEntry[], heightCm?: number): FfmiSummary | null {
  if (!finiteMeasure(heightCm)) return null;
  const usable = entries
    .filter(
      (entry) =>
        finiteMeasure(entry.weightKg) &&
        typeof entry.bfPercent === 'number' &&
        Number.isFinite(entry.bfPercent) &&
        entry.bfPercent > 0 &&
        entry.bfPercent < 100,
    )
    .slice()
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  if (usable.length === 0) return null;
  const last = usable[usable.length - 1];
  const value = calcFFMI(last.weightKg as number, heightCm as number, last.bfPercent as number);
  if (!Number.isFinite(value)) return null;
  return { value, label: ffmiLabel(value) };
}

interface GoalEtaSummary {
  text: string;
  hint: string;
}

/**
 * Прогноз до цели: currentWeight — computeStats(), траектория — projectWeight().
 * Темп считаем по календарю замеров: (last − first) / days × 7 кг/нед
 * (computeStats().trend30Day делит на число записей, а не на дни, поэтому на
 * разреженных замерах даёт неверный масштаб). projectWeight прибавляет
 * weeklyRate за неделю и ограничен горизонтом 12 недель. Без цели, интервала
 * ≥ 7 дней или тренда, а также при движении не в сторону цели — прочерк.
 */
function goalEtaSummary(entries: MeasurementEntry[], goalWeight?: number): GoalEtaSummary {
  if (!finiteMeasure(goalWeight)) {
    return { text: DASH, hint: 'нет данных для прогноза — цель по весу не задана' };
  }
  const compEntries: BodyCompEntry[] = entries
    .filter((entry) => typeof entry.date === 'string' && entry.date.trim().length > 0 && finiteMeasure(entry.weightKg))
    .map((entry) => {
      const mapped: BodyCompEntry = { date: entry.date, weightKg: entry.weightKg as number };
      if (typeof entry.bfPercent === 'number' && Number.isFinite(entry.bfPercent)) {
        mapped.bodyFatPercent = entry.bfPercent;
      }
      return mapped;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const stats = computeStats(compEntries, goalWeight);
  if (!stats || compEntries.length < 2) {
    return { text: DASH, hint: 'нет данных для прогноза — нужно минимум два замера веса' };
  }
  const firstEntry = compEntries[0];
  const lastEntry = compEntries[compEntries.length - 1];
  const days = daysBetweenIso(firstEntry.date, lastEntry.date);
  if (days == null || days < 7) {
    return { text: DASH, hint: 'мало данных для прогноза — нужен интервал не меньше недели' };
  }
  const current = stats.currentWeight;
  const atGoal = Math.abs(current - goalWeight) < 1e-9;
  const crossedGoal =
    (goalWeight < firstEntry.weightKg && current <= goalWeight) ||
    (goalWeight > firstEntry.weightKg && current >= goalWeight);
  if (atGoal || crossedGoal) {
    return {
      text: `цель ${fmtNum(goalWeight, 1)} кг — уже достигнута (текущий вес ${fmtNum(current, 1)} кг)`,
      hint: 'текущий вес совпадает с целью или цель уже пройдена',
    };
  }
  const weeklyRate = ((lastEntry.weightKg - firstEntry.weightKg) / days) * 7;
  if (!Number.isFinite(weeklyRate) || weeklyRate === 0) {
    return { text: DASH, hint: 'нет данных для прогноза — тренд веса нулевой' };
  }
  const towardGoal = (weeklyRate < 0 && goalWeight < current) || (weeklyRate > 0 && goalWeight > current);
  if (!towardGoal) {
    return { text: DASH, hint: 'нет данных для прогноза — тренд веса не в сторону цели' };
  }
  const projections = projectWeight(current, weeklyRate, goalWeight);
  const last = projections[projections.length - 1];
  const reached = !!last && last.isProjected === false && Math.abs(last.weight - goalWeight) < 1e-9;
  if (!reached) {
    const horizon = projections.length - 1;
    return {
      text: DASH,
      hint: `прогноз не построен: за ${horizon} нед при текущем темпе цель не достигается`,
    };
  }
  const weeks = projections.length - 1;
  return {
    text: `цель ${fmtNum(goalWeight, 1)} кг — ориентировочно через ${weeks} нед (при текущем темпе)`,
    hint: 'прогноз — линейная экстраполяция текущего тренда веса из замеров, не гарантия',
  };
}

export const MeasurementsDiary: React.FC<MeasurementsDiaryProps> = ({
  entries,
  heightCm,
  goalWeight,
  onAdd,
  onDelete,
  onExplain,
}) => {
  const uid = useId();
  const dateId = `${uid}-date`;
  const newProfileId = `${uid}-new-profile`;
  const renameProfileId = `${uid}-rename-profile`;
  const [date, setDate] = useState<string>(() => todayIso());
  const [values, setValues] = useState<Record<MeasureField, string>>(() => ({ ...EMPTY_MEASURE_VALUES }));
  const [error, setError] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<BodyProfile[]>(() => listBodyProfiles());
  const [activeProfile, setActiveProfile] = useState<BodyProfile>(() => getActiveBodyProfile());
  const [metricsConfig, setMetricsConfig] = useState<BodyMetricsConfig>(() => loadBodyMetricsConfig());
  const [newProfileName, setNewProfileName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  const scopedEntries = useMemo(() => measurementsForProfile(activeProfile.id, entries), [activeProfile.id, entries]);
  const readings = useMemo(() => latestBodyMetricReadings(scopedEntries, heightCm), [scopedEntries, heightCm]);
  const visibleMetrics = useMemo(() => visibleBodyMetrics(metricsConfig), [metricsConfig]);
  const hiddenMetrics = useMemo(() => hiddenBodyMetrics(metricsConfig), [metricsConfig]);

  const trend = weightTrendText(scopedEntries);
  const ffmi = ffmiSummary(scopedEntries, heightCm);
  const eta = goalEtaSummary(scopedEntries, goalWeight);

  const profileErrorText = (err: unknown, fallback: string): string =>
    err instanceof Error && err.message ? err.message : fallback;

  const applyMetricsConfig = (next: BodyMetricsConfig) => {
    setMetricsConfig(saveBodyMetricsConfig(next));
    setMetricsError(null);
  };

  const handleHideMetric = (id: string) => {
    if (visibleMetrics.length <= 1) {
      setMetricsError('Должна остаться хотя бы одна видимая метрика');
      return;
    }
    applyMetricsConfig(toggleBodyMetric(metricsConfig, id));
  };

  const handleCreateProfile = () => {
    try {
      createBodyProfile(newProfileName);
      setProfiles(listBodyProfiles());
      setNewProfileName('');
      setProfileError(null);
    } catch (err) {
      setProfileError(profileErrorText(err, 'Не удалось создать профиль'));
    }
  };

  const handleSelectProfile = (id: string) => {
    if (id === activeProfile.id) return;
    if (!setActiveBodyProfile(id)) {
      setProfileError('Не удалось переключить профиль');
      return;
    }
    setActiveProfile(getActiveBodyProfile());
    setRenameOpen(false);
    setRenameDraft('');
    setProfileError(null);
  };

  const handleStartRename = () => {
    setRenameDraft(activeProfile.name);
    setRenameOpen(true);
    setProfileError(null);
  };

  const handleCancelRename = () => {
    setRenameOpen(false);
    setRenameDraft('');
    setProfileError(null);
  };

  const handleSaveRename = () => {
    try {
      renameBodyProfile(activeProfile.id, renameDraft);
      setProfiles(listBodyProfiles());
      setActiveProfile(getActiveBodyProfile());
      setRenameOpen(false);
      setRenameDraft('');
      setProfileError(null);
    } catch (err) {
      setProfileError(profileErrorText(err, 'Не удалось переименовать профиль'));
    }
  };

  const handleDeleteProfile = () => {
    try {
      const next = deleteBodyProfile(activeProfile.id);
      setProfiles(next);
      setActiveProfile(getActiveBodyProfile());
      setRenameOpen(false);
      setRenameDraft('');
      setProfileError(null);
    } catch (err) {
      setProfileError(profileErrorText(err, 'Не удалось удалить профиль'));
    }
  };

  const updateValue = (key: MeasureField, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (error) setError(null);
  };

  const handleAdd = () => {
    const dateTrim = date.trim();
    if (!isValidIsoDate(dateTrim)) {
      setError('Укажите корректную дату');
      return;
    }
    const numeric: Partial<Record<MeasureField, number>> = {};
    let filled = 0;
    for (const field of MEASURE_FIELDS) {
      const raw = values[field.key].trim();
      if (!raw) continue;
      const parsed = Number(raw.replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError('Введите корректное число');
        return;
      }
      numeric[field.key] = parsed;
      filled += 1;
    }
    if (filled === 0) {
      setError('Добавьте хотя бы один замер');
      return;
    }
    setError(null);
    const draft: MeasurementDraft = { date: dateTrim, ...numeric };
    onAdd?.(draft);
    setValues({ ...EMPTY_MEASURE_VALUES });
  };

  return (
    <section className="tstudio-weekly-measures" aria-label="Замеры и прогресс">
      <StageTitle
        title="Замеры и прогресс"
        hint="Вес, обхваты, отношение талии к росту и оценка % жира по Navy — динамика по датам."
      />

      <section className="tstudio-weekly-bodytrack" data-bodytrack aria-label="BodyTrack — профили тела">
        <h4 className="tstudio-weekly-subtitle">BodyTrack · профили</h4>
        <div className="tstudio-weekly-profile-chips" role="group" aria-label="Профили тела">
          {profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              className="tstudio-weekly-chip tstudio-weekly-profile-chip"
              data-color={profile.color}
              data-profile-id={profile.id}
              aria-pressed={profile.id === activeProfile.id}
              onClick={() => handleSelectProfile(profile.id)}
            >
              <span className="tstudio-weekly-profile-dot" aria-hidden="true" />
              <span>{profile.name}</span>
            </button>
          ))}
        </div>

        <div className="tstudio-weekly-profile-create">
          <Field label="Новый профиль" htmlFor={newProfileId}>
            <input
              id={newProfileId}
              type="text"
              className="tstudio-input"
              value={newProfileName}
              maxLength={BODY_PROFILE_NAME_MAX}
              placeholder="Имя профиля"
              onChange={(e) => {
                setNewProfileName(e.target.value);
                if (profileError) setProfileError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreateProfile();
                }
              }}
            />
          </Field>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleCreateProfile}>
            + Профиль
          </button>
        </div>

        <div className="tstudio-weekly-profile-manage">
          <span className="tstudio-weekly-profile-manage-k">Активный профиль</span>
          {renameOpen ? (
            <div className="tstudio-weekly-profile-rename">
              <Field label="Новое имя" htmlFor={renameProfileId}>
                <input
                  id={renameProfileId}
                  type="text"
                  className="tstudio-input"
                  value={renameDraft}
                  maxLength={BODY_PROFILE_NAME_MAX}
                  onChange={(e) => {
                    setRenameDraft(e.target.value);
                    if (profileError) setProfileError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveRename();
                    }
                  }}
                />
              </Field>
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleSaveRename}>
                  Сохранить
                </button>
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={handleCancelRename}>
                  Отмена
                </button>
              </ActionRow>
            </div>
          ) : (
            <div className="tstudio-weekly-profile-actions">
              <span className="tstudio-weekly-profile-active-name">{activeProfile.name}</span>
              <button type="button" className="tstudio-btn" data-kind="ghost" onClick={handleStartRename}>
                Переименовать
              </button>
              <button
                type="button"
                className="tstudio-btn"
                data-kind="ghost"
                disabled={profiles.length <= 1}
                onClick={handleDeleteProfile}
              >
                Удалить профиль
              </button>
            </div>
          )}
          {profiles.length <= 1 ? (
            <p className="tstudio-small tstudio-muted">Последний профиль удалить нельзя — создайте ещё один.</p>
          ) : null}
          {profiles.length >= BODY_PROFILES_MAX ? (
            <p className="tstudio-small tstudio-muted">Лимит: не больше {BODY_PROFILES_MAX} профилей.</p>
          ) : null}
          {profileError ? (
            <p className="tstudio-weekly-error" role="alert">
              {profileError}
            </p>
          ) : null}
        </div>
      </section>

      <section className="tstudio-weekly-body-metrics" data-body-metrics aria-label="Метрики тела">
        <div className="tstudio-weekly-body-metrics-head">
          <h4 className="tstudio-weekly-subtitle">Метрики тела</h4>
          <span className="tstudio-small tstudio-muted">
            Профиль «{activeProfile.name}» · видимых метрик: {visibleMetrics.length}
          </span>
        </div>

        {scopedEntries.length === 0 ? (
          <EmptyState
            title="Замеров для профиля пока нет"
            hint="Добавьте замер или переключитесь на профиль с данными — последние значения появятся здесь."
          />
        ) : null}

        <ul className="tstudio-weekly-body-metrics-list" aria-label="Видимые метрики тела">
          {visibleMetrics.map((metric, index) => {
            const reading = readings[metric.id];
            const valueText = reading ? fmtNum(reading.value, 2) : DASH;
            return (
              <li key={metric.id} className="tstudio-weekly-body-metric" data-metric-id={metric.id}>
                <div className="tstudio-weekly-body-metric-main">
                  <span className="tstudio-weekly-body-metric-label">{metric.label}</span>
                  <span className="tstudio-weekly-body-metric-value">
                    {valueText}
                    {reading ? <span className="tstudio-weekly-body-metric-unit">{metric.unit}</span> : null}
                  </span>
                </div>
                <div className="tstudio-weekly-body-metric-actions">
                  <button
                    type="button"
                    className="tstudio-weekly-chip tstudio-weekly-body-metric-btn"
                    aria-label={`Поднять метрику «${metric.label}» выше`}
                    disabled={index === 0}
                    onClick={() => applyMetricsConfig(moveBodyMetric(metricsConfig, metric.id, -1))}
                  >
                    Выше
                  </button>
                  <button
                    type="button"
                    className="tstudio-weekly-chip tstudio-weekly-body-metric-btn"
                    aria-label={`Опустить метрику «${metric.label}» ниже`}
                    disabled={index === visibleMetrics.length - 1}
                    onClick={() => applyMetricsConfig(moveBodyMetric(metricsConfig, metric.id, 1))}
                  >
                    Ниже
                  </button>
                  <button
                    type="button"
                    className="tstudio-weekly-chip tstudio-weekly-body-metric-btn"
                    aria-pressed={true}
                    aria-label={`Скрыть метрику «${metric.label}»`}
                    onClick={() => handleHideMetric(metric.id)}
                  >
                    Скрыть
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {hiddenMetrics.length > 0 ? (
          <div className="tstudio-weekly-body-metrics-hidden">
            <h5 className="tstudio-weekly-body-metrics-subtitle">Скрытые метрики</h5>
            <ul className="tstudio-weekly-body-metrics-hidden-list" aria-label="Скрытые метрики тела">
              {hiddenMetrics.map((metric) => (
                <li
                  key={metric.id}
                  className="tstudio-weekly-body-metric"
                  data-metric-id={metric.id}
                  data-hidden="true"
                >
                  <span className="tstudio-weekly-body-metric-label">{metric.label}</span>
                  <div className="tstudio-weekly-body-metric-actions">
                    <button
                      type="button"
                      className="tstudio-weekly-chip tstudio-weekly-body-metric-btn"
                      aria-pressed={false}
                      aria-label={`Показать метрику «${metric.label}»`}
                      onClick={() => applyMetricsConfig(toggleBodyMetric(metricsConfig, metric.id))}
                    >
                      Показать
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                onClick={() => applyMetricsConfig(showAllBodyMetrics(metricsConfig))}
              >
                Показать все
              </button>
            </ActionRow>
          </div>
        ) : null}

        {metricsError ? (
          <p className="tstudio-weekly-error" role="alert">
            {metricsError}
          </p>
        ) : null}
        <p className="tstudio-small tstudio-muted">
          Расчётные показатели (жировая и тощая масса, ИМТ) — арифметика по весу, % жира и росту; не медицинская оценка.
        </p>
      </section>

      {entries.length === 0 ? (
        <EmptyState
          title="Замеров пока нет"
          hint="Добавьте первый замер — динамика веса, талия/рост и Navy % появятся здесь."
        />
      ) : scopedEntries.length === 0 ? (
        <EmptyState
          title="Замеров для профиля пока нет"
          hint="Для выбранного профиля записей нет — переключитесь на профиль с данными или добавьте замер."
        />
      ) : (
        <>
          {trend ? (
            <p className="tstudio-weekly-measure-trend">
              <span className="tstudio-weekly-measure-trend-k">Динамика веса</span>
              <span className="tstudio-weekly-measure-trend-v">{trend}</span>
            </p>
          ) : null}

          <div className="tstudio-weekly-split" role="group" aria-label="FFMI и прогноз до цели">
            <div className="tstudio-weekly-split-item" data-metric="ffmi">
              <span className="tstudio-weekly-split-k">FFMI</span>
              <span className="tstudio-weekly-split-v">{ffmi ? fmtNum(ffmi.value, 1) : DASH}</span>
              {ffmi ? <span className="tstudio-weekly-split-k">{ffmi.label}</span> : null}
            </div>
            <div className="tstudio-weekly-split-item" data-metric="goal-eta">
              <span className="tstudio-weekly-split-k">Цель по весу</span>
              <span className="tstudio-weekly-split-v">{eta.text}</span>
            </div>
          </div>
          <p className="tstudio-small tstudio-muted">
            {ffmi ? 'FFMI — ориентир состава тела, не диагноз' : 'FFMI — нет данных о росте/жире'}
          </p>
          <p className="tstudio-small tstudio-muted" data-metric="goal-eta-hint">
            {eta.hint}
          </p>

          <ul className="tstudio-weekly-measure-list" aria-label="Записи замеров">
            {scopedEntries.map((entry, index) => {
              const ratioText = waistHeightRatioText(entry, heightCm);
              const bfText = navyPercentText(entry);
              return (
                <li key={`${entry.date}-${index}`} className="tstudio-weekly-measure-row">
                  <div className="tstudio-weekly-measure-head">
                    <time className="tstudio-weekly-measure-date" dateTime={entry.date}>
                      {fmtDateFull(entry.date)}
                    </time>
                    {typeof entry.photoCount === 'number' && entry.photoCount > 0 ? (
                      <span className="tstudio-weekly-measure-photos">Фото: {entry.photoCount}</span>
                    ) : null}
                    {onDelete ? (
                      <button
                        type="button"
                        className="tstudio-btn tstudio-weekly-measure-del"
                        data-kind="ghost"
                        onClick={() => onDelete(entry.date)}
                      >
                        Удалить
                      </button>
                    ) : null}
                  </div>

                  <div className="tstudio-weekly-measure-grid">
                    {MEASURE_FIELDS.map((field) => {
                      const value = entry[field.key];
                      const has = finiteMeasure(value);
                      return (
                        <div key={field.key} className="tstudio-weekly-measure-cell">
                          <span className="tstudio-weekly-measure-k">{field.label}</span>
                          <span className="tstudio-weekly-measure-v">{has ? fmtNum(value, 2) : DASH}</span>
                          {has ? <span className="tstudio-weekly-measure-u">{field.unit}</span> : null}
                        </div>
                      );
                    })}
                  </div>

                  <div className="tstudio-weekly-measure-derived">
                    <div className="tstudio-weekly-measure-derived-item">
                      <span className="tstudio-weekly-measure-k">Талия/рост</span>
                      <span className="tstudio-weekly-measure-v">{ratioText}</span>
                    </div>
                    <div className="tstudio-weekly-measure-derived-item">
                      <span className="tstudio-weekly-measure-k">Navy %</span>
                      <span className="tstudio-weekly-measure-v">{bfText}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {onExplain ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" onClick={onExplain}>
            Как считается?
          </button>
        </ActionRow>
      ) : null}

      {onAdd ? (
        <div className="tstudio-weekly-measure-form-section">
          <h4 className="tstudio-weekly-subtitle">Новый замер</h4>
          <div className="tstudio-weekly-measure-form">
            <Field label="Дата" htmlFor={dateId}>
              <input
                id={dateId}
                type="date"
                className="tstudio-input tstudio-weekly-measure-date-input"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  if (error) setError(null);
                }}
              />
            </Field>

            <div className="tstudio-weekly-measure-form-grid">
              {MEASURE_FIELDS.map((field) => {
                const inputId = `${uid}-${field.key}`;
                return (
                  <Field key={field.key} label={field.label} htmlFor={inputId}>
                    <div className="tstudio-weekly-measure-input-wrap">
                      <input
                        id={inputId}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.1"
                        className="tstudio-input tstudio-weekly-measure-input"
                        value={values[field.key]}
                        placeholder="—"
                        onChange={(e) => updateValue(field.key, e.target.value)}
                      />
                      <span className="tstudio-weekly-measure-input-unit" aria-hidden="true">
                        {field.unit}
                      </span>
                    </div>
                  </Field>
                );
              })}
            </div>

            {error ? (
              <p className="tstudio-weekly-error" role="alert">
                {error}
              </p>
            ) : null}

            <ActionRow>
              <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleAdd}>
                Добавить замер
              </button>
            </ActionRow>
          </div>
        </div>
      ) : null}
    </section>
  );
};

/* ── Восстановление против твоего обычного (D-06) ──────────────────────── */

export interface RecoveryBaselineRowView {
  id: string;
  label: string;
  todayText: string;
  usualText: string;
  deltaText: string;
  badge: string;
  tone: 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';
}

export interface RecoveryBaselineCardProps {
  phaseLabel: string;
  nights: number;
  phaseHint: string;
  rows: RecoveryBaselineRowView[];
  readinessScore: number | null;
  readinessStatusLabel: string;
  readinessTone: 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';
  readinessNote: string;
  energyScore: number | null;
  energyNote: string;
  sriText: string;
  sriNote: string;
  disclaimer: string;
  whyLines: string[];
}

export const RecoveryBaselineCard: React.FC<RecoveryBaselineCardProps> = ({
  phaseLabel,
  nights,
  phaseHint,
  rows,
  readinessScore,
  readinessStatusLabel,
  readinessTone,
  readinessNote,
  energyScore,
  energyNote,
  sriText,
  sriNote,
  disclaimer,
  whyLines,
}) => {
  const uid = useId();
  const whyId = `${uid}-why`;
  const [whyOpen, setWhyOpen] = useState(false);

  return (
    <section className="tstudio-weekly-recovery" aria-label="Восстановление против твоего обычного">
      <StageTitle
        title="Восстановление против твоего обычного"
        hint={`Фаза обучения: ${phaseLabel} · ночей в базе: ${nights}`}
      />

      {rows.length === 0 ? (
        <EmptyState title="Личной базы пока мало" hint={phaseHint} />
      ) : (
        <>
          <ul className="tstudio-weekly-recovery-list" aria-label="Сигналы против личной базы">
            {rows.map((row) => (
              <li key={row.id} className="tstudio-weekly-recovery-row" data-metric={row.id}>
                <div className="tstudio-weekly-recovery-head">
                  <span className="tstudio-weekly-recovery-label">{row.label}</span>
                  <StatusTag tone={row.tone}>{row.badge}</StatusTag>
                </div>
                <div className="tstudio-weekly-recovery-values">
                  <span className="tstudio-weekly-recovery-today">{row.todayText}</span>
                  <span className="tstudio-weekly-recovery-usual">{row.usualText}</span>
                  <span className="tstudio-weekly-recovery-delta">{row.deltaText}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="tstudio-small tstudio-muted">{phaseHint}</p>
        </>
      )}

      <div className="tstudio-weekly-split" role="group" aria-label="Готовность v2 и Energy">
        <div className="tstudio-weekly-split-item" data-metric="recovery-readiness">
          <span className="tstudio-weekly-split-k">Readiness v2</span>
          <span className="tstudio-weekly-split-v">{readinessScore != null ? readinessScore : DASH}</span>
          <StatusTag tone={readinessTone}>{readinessStatusLabel}</StatusTag>
        </div>
        <div className="tstudio-weekly-split-item" data-metric="recovery-energy">
          <span className="tstudio-weekly-split-k">Energy</span>
          <span className="tstudio-weekly-split-v">{energyScore != null ? energyScore : DASH}</span>
          <span className="tstudio-weekly-split-k">{energyNote}</span>
        </div>
      </div>
      <p className="tstudio-small tstudio-muted" data-metric="recovery-readiness-note">
        {readinessNote}
      </p>

      <div className="tstudio-weekly-recovery-sri">
        <p className="tstudio-weekly-recovery-sri-line">{sriText}</p>
        <p className="tstudio-small tstudio-muted">{sriNote}</p>
      </div>

      <div className="tstudio-weekly-recovery-why">
        <button
          type="button"
          className="tstudio-btn"
          data-kind="ghost"
          aria-expanded={whyOpen}
          aria-controls={whyId}
          onClick={() => setWhyOpen((v) => !v)}
        >
          {whyOpen ? 'Скрыть «почему»' : 'Почему так?'}
        </button>
        {whyOpen ? (
          <ul className="tstudio-weekly-notes" id={whyId} aria-label="Почему так считаем">
            {whyLines.map((line, index) => (
              <li key={`why-${index}`}>{line}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <Note>{disclaimer}</Note>
    </section>
  );
};

/* ── Фото прогресса ────────────────────────────────────────────────────── */

export interface ProgressPhoto {
  date: string;
  label?: string;
  src?: string;
  /** Уникальный id записи: позволяет удалить одно фото, а не все за ту же дату. */
  id?: string;
  /** Ракурс (D-07); у старых фото может отсутствовать. */
  slot?: StudioPhotoSlot;
}

export interface PhotoTimelineProps {
  photos: ProgressPhoto[];
  onAdd?: () => void;
  onDelete?: (photo: ProgressPhoto, index: number) => void;
  /** Выбранный ракурс: календарь, сравнение и time-lapse идут по нему. */
  slot?: StudioPhotoSlot;
  onSlotChange?: (slot: StudioPhotoSlot) => void;
}

const PHOTO_SLOT_TABS: Array<{ id: StudioPhotoSlot; label: string }> = STUDIO_PHOTO_SLOTS.map((id) => ({
  id,
  label: STUDIO_PHOTO_SLOT_LABEL_RU[id],
}));

const CAL_WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const PhotoTimeline: React.FC<PhotoTimelineProps> = ({
  photos,
  onAdd,
  onDelete,
  slot = 'front',
  onSlotChange,
}) => {
  const days = useMemo(() => listPhotoDays(photos, { slot }), [photos, slot]);
  const months = useMemo(() => listPhotoMonths(photos, slot), [photos, slot]);
  const frames = useMemo(() => buildTimeLapseFrames(photos, slot), [photos, slot]);

  const [compareFromDate, setCompareFromDate] = useState<string | null>(null);
  const [compareToDate, setCompareToDate] = useState<string | null>(null);
  const effectiveFromDate =
    compareFromDate && days.some((d) => d.date === compareFromDate)
      ? compareFromDate
      : days.length > 0
        ? days[days.length - 1].date
        : null;
  const effectiveToDate =
    compareToDate && days.some((d) => d.date === compareToDate) ? compareToDate : days.length > 0 ? days[0].date : null;
  const comparison: PhotoComparison | null =
    effectiveFromDate && effectiveToDate
      ? compareStudioPhotos(photos, { date: effectiveFromDate, slot }, { date: effectiveToDate, slot })
      : null;

  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReducedMotion(Boolean(mq.matches));
      const onChange = () => setReducedMotion(Boolean(mq.matches));
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }, []);

  useEffect(() => {
    setFrameIndex(0);
    setPlaying(false);
  }, [slot, photos]);

  useEffect(() => {
    if (frames.length < 2 || reducedMotion) setPlaying(false);
  }, [frames.length, reducedMotion]);

  useEffect(() => {
    if (!playing || reducedMotion || frames.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setFrameIndex((idx) => (idx + 1) % frames.length);
    }, 900);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion, frames.length]);

  const safeFrameIndex = frames.length > 0 ? Math.min(frameIndex, frames.length - 1) : 0;
  const currentFrame = frames.length > 0 ? frames[safeFrameIndex] : null;
  const sameCompareDate =
    effectiveFromDate !== null && effectiveToDate !== null && effectiveFromDate === effectiveToDate;

  return (
    <section className="tstudio-weekly-photos" aria-label="Фото прогресса">
      <StageTitle
        title="Фото прогресса"
        hint="Таймлайн «до/после», ракурсы, календарь, сравнение и time-lapse; фото остаются на устройстве."
      />

      <div className="tstudio-weekly-photo-slots" role="group" aria-label="Ракурс фото">
        {onSlotChange ? (
          <SegTextTabs
            items={PHOTO_SLOT_TABS}
            value={slot}
            onChange={onSlotChange}
            ariaLabel="Ракурс фото прогресса"
            idPrefix="photo-slot"
          />
        ) : null}
        <span className="tstudio-small tstudio-muted">
          Ракурс: {STUDIO_PHOTO_SLOT_LABEL_RU[slot]} — для новых фото, календаря, сравнения и time-lapse
        </span>
      </div>

      {onAdd ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={onAdd}>
            Добавить фото ({STUDIO_PHOTO_SLOT_LABEL_RU[slot].toLowerCase()})
          </button>
        </ActionRow>
      ) : null}

      {photos.length === 0 ? (
        <EmptyState
          title="Фото прогресса пока нет"
          hint="Добавьте первое фото — лента прогресса появится здесь и останется на устройстве."
        />
      ) : (
        <ul className="tstudio-weekly-photo-grid" aria-label="Лента фото прогресса">
          {photos.map((photo, index) => (
            <li key={`${photo.date}-${index}`} className="tstudio-weekly-photo-card" data-slot={photo.slot ?? ''}>
              {photo.src ? (
                <img
                  className="tstudio-weekly-photo-img"
                  src={photo.src}
                  alt={photo.label ? `Фото прогресса: ${photo.label}` : `Фото прогресса за ${fmtDateFull(photo.date)}`}
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <div className="tstudio-weekly-photo-placeholder">Фото на устройстве</div>
              )}

              <div className="tstudio-weekly-photo-meta">
                <time className="tstudio-weekly-photo-date" dateTime={photo.date}>
                  {fmtDateFull(photo.date)}
                </time>
                <span className="tstudio-weekly-photo-slot">
                  {photo.slot ? STUDIO_PHOTO_SLOT_LABEL_RU[photo.slot] : 'без ракурса'}
                </span>
                {photo.label ? <span className="tstudio-weekly-photo-label">{photo.label}</span> : null}
                {onDelete ? (
                  <button
                    type="button"
                    className="tstudio-btn tstudio-weekly-photo-del"
                    data-kind="ghost"
                    onClick={() => onDelete(photo, index)}
                  >
                    Удалить
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="tstudio-weekly-photo-section" aria-label="Календарь дней с фото">
        <h4 className="tstudio-weekly-subtitle">Календарь дней с фото · {STUDIO_PHOTO_SLOT_LABEL_RU[slot]}</h4>
        {months.length === 0 ? (
          <EmptyState
            title="В этом ракурсе дней с фото пока нет"
            hint="Выберите другой ракурс или добавьте фото в выбранном ракурсе — календарь отметит дни."
          />
        ) : (
          months.map((monthRef) => {
            const month = buildPhotoCalendarMonth(monthRef.year, monthRef.monthIndex, photos, slot);
            const monthLabel = `${pad2(monthRef.monthIndex + 1)}.${monthRef.year}`;
            return (
              <div key={monthRef.key} className="tstudio-weekly-cal-month" data-month={monthRef.key}>
                <div className="tstudio-weekly-cal-head">
                  <span className="tstudio-weekly-cal-title">{monthLabel}</span>
                  <span className="tstudio-weekly-cal-count">дней с фото: {month.daysWithPhotos}</span>
                </div>
                <div
                  className="tstudio-weekly-cal-grid"
                  role="group"
                  aria-label={`Календарь дней с фото за ${monthLabel}`}
                >
                  {CAL_WEEKDAYS.map((w) => (
                    <span key={w} className="tstudio-weekly-cal-dow" aria-hidden="true">
                      {w}
                    </span>
                  ))}
                  {month.cells.map((cell, cellIndex) =>
                    cell ? (
                      <span
                        key={cell.date}
                        className="tstudio-weekly-cal-day"
                        data-date={cell.date}
                        data-has-photos={cell.count > 0 ? 'true' : undefined}
                        aria-label={
                          cell.count > 0 ? `${fmtDateFull(cell.date)}: фото ${cell.count}` : fmtDateFull(cell.date)
                        }
                      >
                        {cell.day}
                      </span>
                    ) : (
                      <span key={`pad-${cellIndex}`} className="tstudio-weekly-cal-pad" aria-hidden="true" />
                    ),
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="tstudio-weekly-photo-section" aria-label="Сравнение двух дат">
        <h4 className="tstudio-weekly-subtitle">Сравнение двух дат</h4>
        {days.length < 2 ? (
          <EmptyState
            title="Для сравнения нужно два дня с фото"
            hint="В выбранном ракурсе пока меньше двух дат с фото."
          />
        ) : (
          <>
            <div className="tstudio-weekly-photo-picks">
              <div className="tstudio-weekly-photo-pick" role="group" aria-label="Дата «Было»">
                <span className="tstudio-weekly-photo-pick-k">Было</span>
                <div className="tstudio-weekly-photo-chips">
                  {days.map((dayItem) => (
                    <button
                      key={`from-${dayItem.date}`}
                      type="button"
                      className="tstudio-weekly-chip"
                      aria-pressed={effectiveFromDate === dayItem.date}
                      onClick={() => setCompareFromDate(dayItem.date)}
                    >
                      {fmtDateFull(dayItem.date)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="tstudio-weekly-photo-pick" role="group" aria-label="Дата «Стало»">
                <span className="tstudio-weekly-photo-pick-k">Стало</span>
                <div className="tstudio-weekly-photo-chips">
                  {days.map((dayItem) => (
                    <button
                      key={`to-${dayItem.date}`}
                      type="button"
                      className="tstudio-weekly-chip"
                      aria-pressed={effectiveToDate === dayItem.date}
                      onClick={() => setCompareToDate(dayItem.date)}
                    >
                      {fmtDateFull(dayItem.date)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {comparison ? (
              <>
                <div className="tstudio-weekly-compare-grid">
                  {(
                    [
                      { photo: comparison.from, caption: 'Было' },
                      { photo: comparison.to, caption: 'Стало' },
                    ] as const
                  ).map((entry, idx) => (
                    <figure key={`${entry.photo.id}-${idx}`} className="tstudio-weekly-compare-item">
                      {entry.photo.src ? (
                        <img
                          className="tstudio-weekly-photo-img"
                          src={entry.photo.src}
                          alt={`${entry.caption}: фото за ${fmtDateFull(entry.photo.date)}`}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div className="tstudio-weekly-photo-placeholder">Фото на устройстве</div>
                      )}
                      <figcaption className="tstudio-weekly-compare-cap">
                        <span className="tstudio-weekly-photo-slot">{entry.caption}</span>
                        <time className="tstudio-weekly-photo-date" dateTime={entry.photo.date}>
                          {fmtDateFull(entry.photo.date)}
                        </time>
                      </figcaption>
                    </figure>
                  ))}
                </div>
                <p className="tstudio-small tstudio-muted">
                  {sameCompareDate
                    ? 'Обе даты совпадают — выберите другую дату для разницы.'
                    : `Разница между датами: ${comparison.daysBetween} дн.`}
                </p>
              </>
            ) : (
              <EmptyState
                title="Не удалось подобрать фото для сравнения"
                hint="В выбранных датах нет фото выбранного ракурса."
              />
            )}
          </>
        )}
      </div>

      <div className="tstudio-weekly-photo-section" aria-label="Time-lapse">
        <h4 className="tstudio-weekly-subtitle">Time-lapse · {STUDIO_PHOTO_SLOT_LABEL_RU[slot]}</h4>
        {frames.length < 2 ? (
          <EmptyState
            title="Для time-lapse нужно минимум два дня с фото"
            hint="Добавьте фото в выбранном ракурсе за разные даты — кадры появятся здесь."
          />
        ) : (
          <>
            <figure className="tstudio-weekly-timelapse-frame">
              {currentFrame?.src ? (
                <img
                  className="tstudio-weekly-photo-img"
                  src={currentFrame.src}
                  alt={`Кадр ${safeFrameIndex + 1} из ${frames.length}: ${fmtDateFull(currentFrame.date)}`}
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
              <figcaption className="tstudio-weekly-photo-meta">
                <time className="tstudio-weekly-photo-date" dateTime={currentFrame?.date}>
                  {fmtDateFull(currentFrame?.date)}
                </time>
                <span className="tstudio-weekly-photo-label" data-testid="timelapse-counter">
                  {safeFrameIndex + 1} / {frames.length}
                </span>
              </figcaption>
            </figure>
            <ActionRow>
              {reducedMotion ? (
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="primary"
                  onClick={() => setFrameIndex((idx) => (idx + 1) % frames.length)}
                >
                  Следующий кадр
                </button>
              ) : (
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="primary"
                  aria-pressed={playing}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? 'Пауза' : 'Проиграть'}
                </button>
              )}
              {!reducedMotion && (
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="ghost"
                  onClick={() => {
                    setPlaying(false);
                    setFrameIndex(0);
                  }}
                >
                  В начало
                </button>
              )}
            </ActionRow>
            {reducedMotion ? (
              <p className="tstudio-small tstudio-muted">
                Автопрокрутка отключена (prefers-reduced-motion) — переключайте кадры вручную.
              </p>
            ) : null}
          </>
        )}
      </div>

      <Note>Фото остаются на устройстве и не отправляются в сеть</Note>
    </section>
  );
};

export default WeeklyCheckInSheet;
