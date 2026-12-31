/**
 * TodayCheckinCard — компактная карточка «Чек-ин дня» для Профиль → Дневники.
 * Показывает сегодняшнее состояние из profile-settings.engine + дневников,
 * даёт быстрый ввод (сон/вес/вода/шаги/энергия/стресс), честно сохраняет через
 * commitQuickCheckin (he_daily_metrics + синк в дневники), показывает серию,
 * статистику за всё время, 7-дневные средние, тренд/цель веса и достижения.
 * На чистой установке никаких выдуманных чисел: 0 / «—» / «нет данных».
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  commitQuickCheckin,
  computeWeightTrend,
  getAllTimeStats,
  getRollingAverages,
  getTodayMetric,
  goalProgress,
  loadMetrics,
  pullFromProfileDiaries,
  resolveGoalStartWeight,
  syncHistoryFromProfileDiariesChecked,
  weeksToGoal,
  type DailyMetrics,
} from '../../../engines/profile-settings.engine';
import { getWeightLog, type WeightEntry } from '../../../engines/profile-store';
import { toastStore } from '../../../core/toast';
import { useProfileRefresh } from '../../../core/profile-manager';
import { colors, withAlpha, BoolChip } from './ui';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { pick, useLocale, type Locale } from './profile-i18n';
import { computeStreak } from './diary-helpers';
import {
  formatWeight,
  getProfileUnits,
  weightFromDisplay,
  weightRateToDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from './diary-units';

const DIARY_GOALS_KEY = 'he_diary_goals';
const PROFILE_KEY = 'he_profile_v2';

export interface TodayCheckinCardProps {
  /** Живые данные вкладки: меняют ссылку при сохранении/undo/сбросе/quick-add. */
  weights?: WeightEntry[];
  sleepEntries?: { date: string; hours?: number; quality?: number }[];
  bpEntries?: { date?: string; pulse?: number; hr?: number }[];
  goals?: { weightKg?: number };
  /** Родитель перечитывает дневники после записи чек-ина в них. */
  onDataChanged?: () => void;
}

interface FormState {
  sleepHours: string;
  /** Вес в единицах отображения профиля (кг или lb); канон — только при сохранении. */
  weight: string;
  waterMl: string;
  steps: string;
  energy: number; // 0 = нет данных, 1..5
  stress: number; // 0 = нет данных, 1..5
}

interface ParsedForm {
  sleepHours: number;
  weight: number;
  waterMl: number;
  steps: number;
  energy: number;
  stress: number;
}

const EMPTY_FORM: FormState = {
  sleepHours: '',
  weight: '',
  waterMl: '',
  steps: '',
  energy: 0,
  stress: 0,
};

const ENERGY_WORDS = ['', 'на нуле', 'ниже среднего', 'средне', 'хорошо', 'отлично'];
const STRESS_WORDS = ['', 'спокойно', 'низкий', 'средне', 'высокий', 'очень высокий'];
const ENERGY_WORDS_EN = ['', 'empty', 'below average', 'average', 'good', 'great'];
const STRESS_WORDS_EN = ['', 'calm', 'low', 'moderate', 'high', 'very high'];

/** EN-словарь видимых строк TodayCheckinCard (RU — дефолт, ключ = точная RU-строка). */
const TODAY_EN: Record<string, string> = {
  'Чек-ин дня': 'Daily check-in',
  Сегодня: 'Today',
  'Быстрый ввод': 'Quick entry',
  'Серия и статистика': 'Streak & stats',
  'Средние за 7 записей': '7-entry averages',
  'Тренд веса (7)': 'Weight trend (7)',
  Достижения: 'Achievements',
  Сон: 'Sleep',
  Вес: 'Weight',
  Вода: 'Water',
  Шаги: 'Steps',
  Энергия: 'Energy',
  Стресс: 'Stress',
  ч: 'h',
  л: 'L',
  мс: 'ms',
  шаг: 'steps',
  'Пока нет данных за сегодня': 'No data for today yet',
  Сохранено: 'Saved',
  'Из дневников': 'From diaries',
  Серия: 'Streak',
  'Рекорд серии': 'Best streak',
  'Дней чек-ина': 'Check-in days',
  'Лучший сон': 'Best sleep',
  'Мин. вес': 'Lowest weight',
  'Синхронизировать с дневниками': 'Sync with diaries',
  '✓ Записать чек-ин': '✓ Save check-in',
  '↔ Подтянуть историю из дневников': '↔ Pull history from diaries',
  'Вес, сон и пульс из дневников подтягиваются в метрики дня':
    'Weight, sleep and pulse from diaries are pulled into daily metrics',
  'Вес и сон синхронизируются с дневниками профиля; вода, шаги, энергия и стресс сохраняются только в метриках дня.':
    'Weight and sleep sync with profile diaries; water, steps, energy and stress are stored only in daily metrics.',
  'Чек-ин сохранится только в метриках дня (без записи в дневники).':
    'Check-in will be saved only in daily metrics (not written to diaries).',
  'Цель по весу не задана — укажите её в разделе «Цели» или в дневнике веса.':
    'No weight goal set — add it in the “Goals” section or in the weight diary.',
  'Цель достигнута': 'Goal reached',
  'Достижения чек-ина': 'Check-in achievements',
  'Первый чек-ин': 'First check-in',
  'Запишите первый день чек-ина': 'Log your first check-in day',
  '7 дней подряд': '7-day streak',
  'Серия чек-инов 7 дней': '7 days of check-ins in a row',
  '30 дней подряд': '30-day streak',
  'Серия чек-инов 30 дней': '30 days of check-ins in a row',
  'Половина пути': 'Halfway there',
  'Прогресс к цели по весу ≥ 50%': 'Weight goal progress ≥ 50%',
  'Сон: укажите не больше 24 часов': 'Sleep: enter no more than 24 hours',
  'Вода: укажите не больше 10 000 мл': 'Water: enter no more than 10,000 ml',
  'Шаги: укажите не больше 200 000': 'Steps: enter no more than 200,000',
  'Заполните хотя бы одно поле чек-ина': 'Fill in at least one check-in field',
  'Не удалось сохранить чек-ин': 'Could not save the check-in',
  'Чек-ин сохранён': 'Check-in saved',
  кг: 'kg',
  'Не удалось синхронизировать историю из дневников': 'Could not sync history from diaries',
  'недостаточно места на устройстве': 'not enough storage on device',
  '↔ Новых дней в дневниках нет': '↔ No new days in diaries',
  'Не удалось сохранить чек-ин: недостаточно места на устройстве':
    'Could not save check-in: not enough storage on device',
  'Не удалось сохранить чек-ин: недостаточно места на устройстве; откат не удался':
    'Could not save check-in: not enough storage on device; rollback failed',
  'Не удалось записать чек-ин в дневники: недостаточно места на устройстве':
    'Could not write check-in to diaries: not enough storage on device',
  'Не удалось записать чек-ин в дневники: недостаточно места на устройстве; откат не удался':
    'Could not write check-in to diaries: not enough storage on device; rollback failed',
};

const QUICK_FIELD_KEYS = [
  'sleepHours',
  'weightKg',
  'waterLiters',
  'steps',
  'subjectiveEnergy',
  'subjectiveStress',
] as const;

function metricToForm(m: DailyMetrics, units: ProfileUnits): FormState {
  return {
    sleepHours: m.sleepHours > 0 ? String(m.sleepHours) : '',
    weight: m.weightKg > 0 ? String(weightToDisplay(m.weightKg, units)) : '',
    waterMl: m.waterLiters > 0 ? String(Math.round(m.waterLiters * 1000)) : '',
    steps: m.steps > 0 ? String(Math.round(m.steps)) : '',
    energy: m.subjectiveEnergy > 0 ? Math.min(5, Math.max(1, Math.round(m.subjectiveEnergy))) : 0,
    stress: m.subjectiveStress > 0 ? Math.min(5, Math.max(1, Math.round(m.subjectiveStress))) : 0,
  };
}

function sameForm(a: FormState, b: FormState): boolean {
  return (
    a.sleepHours === b.sleepHours &&
    a.weight === b.weight &&
    a.waterMl === b.waterMl &&
    a.steps === b.steps &&
    a.energy === b.energy &&
    a.stress === b.stress
  );
}

type FormField = keyof FormState;

/** Свежая метрика дня: вес/сон/пульс из дневников профиля имеют приоритет
 *  над ранее сохранённой записью he_daily_metrics (дневник могли обновить отдельно). */
function readFreshTodayMetric(): DailyMetrics {
  return pullFromProfileDiaries(getTodayMetric());
}

/** Мёржим форму с свежими данными: поля, которые пользователь реально правил
 *  (dirty), не затираются, остальные подтягиваются из свежих дневников. */
function mergeFormFields(prev: FormState, fresh: FormState, dirty: Set<FormField>): FormState {
  return {
    sleepHours: dirty.has('sleepHours') ? prev.sleepHours : fresh.sleepHours,
    weight: dirty.has('weight') ? prev.weight : fresh.weight,
    waterMl: dirty.has('waterMl') ? prev.waterMl : fresh.waterMl,
    steps: dirty.has('steps') ? prev.steps : fresh.steps,
    energy: dirty.has('energy') ? prev.energy : fresh.energy,
    stress: dirty.has('stress') ? prev.stress : fresh.stress,
  };
}

function parseInput(raw: string): number {
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sanitizeNumInput(raw: string, allowDecimal: boolean): string {
  let s = String(raw)
    .replace(',', '.')
    .replace(/[^\d.]/g, '');
  if (!allowDecimal) return s.replace(/\./g, '').slice(0, 7);
  const dot = s.indexOf('.');
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  return s.slice(0, 8);
}

function parseForm(f: FormState): ParsedForm {
  return {
    sleepHours: parseInput(f.sleepHours),
    weight: parseInput(f.weight),
    waterMl: parseInput(f.waterMl),
    steps: parseInput(f.steps),
    energy: f.energy >= 1 && f.energy <= 5 ? f.energy : 0,
    stress: f.stress >= 1 && f.stress <= 5 ? f.stress : 0,
  };
}

function validateForm(p: ParsedForm, units: ProfileUnits, locale: Locale = 'ru'): string | null {
  if (p.sleepHours > 0 && p.sleepHours > 24)
    return pick(locale, 'Сон: укажите не больше 24 часов', 'Sleep: enter no more than 24 hours');
  if (p.weight > 0) {
    const minDisplay = weightToDisplay(20, units);
    const maxDisplay = weightToDisplay(400, units);
    if (p.weight < minDisplay || p.weight > maxDisplay) {
      const unit = locale === 'en' && weightUnitLabel(units) === 'кг' ? 'kg' : weightUnitLabel(units);
      return pick(
        locale,
        `Вес: укажите от ${minDisplay} до ${maxDisplay} ${weightUnitLabel(units)}`,
        `Weight: enter ${minDisplay} to ${maxDisplay} ${unit}`,
      );
    }
  }
  if (p.waterMl > 0 && p.waterMl > 10000)
    return pick(locale, 'Вода: укажите не больше 10 000 мл', 'Water: enter no more than 10,000 ml');
  if (p.steps > 0 && p.steps > 200000)
    return pick(locale, 'Шаги: укажите не больше 200 000', 'Steps: enter no more than 200,000');
  return null;
}

function fmtNum(v: number, digits = 1): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  const rounded = Number(v.toFixed(digits));
  return String(rounded);
}

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function positiveNumber(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function readJsonObject(key: string): Record<string, unknown> {
  try {
    return asObject(JSON.parse(localStorage.getItem(key) || '{}'));
  } catch {
    return {};
  }
}

function goalDateValue(v: unknown): string | number | undefined {
  if (typeof v === 'string' && v.trim()) return v;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  return undefined;
}

interface StoredWeightGoal {
  targetWeight: number;
  startWeight?: unknown;
  createdAt?: unknown;
}

/**
 * Целевой вес и метаданные базы прогресса: приоритет — дневник веса
 * (he_diary_goals.weightKg), затем проп/профиль, затем профиль
 * (settings.goals.targetWeight). Явный startWeight/createdAt берём из того же
 * источника, что задал цель (или из зеркала с тем же targetWeight).
 */
function readStoredWeightGoal(propGoal?: number): StoredWeightGoal {
  const diary = readJsonObject(DIARY_GOALS_KEY);
  const profile = readJsonObject(PROFILE_KEY);
  const settingsGoals = asObject(asObject(profile.settings).goals);
  const flatGoals = asObject(profile.goals);

  const diaryTarget = positiveNumber(diary.weightKg);
  const propTarget = positiveNumber(propGoal);
  const profileTarget = positiveNumber(settingsGoals.targetWeight ?? flatGoals.targetWeight ?? profile.targetWeight);

  const diaryMeta = {
    startWeight: positiveNumber(diary.startWeight) || undefined,
    createdAt: goalDateValue(diary.createdAt ?? diary.startedAt),
  };
  const profileMeta = {
    startWeight: positiveNumber(settingsGoals.startWeight ?? flatGoals.startWeight ?? profile.startWeight) || undefined,
    createdAt: goalDateValue(
      settingsGoals.createdAt ?? settingsGoals.startedAt ?? flatGoals.createdAt ?? flatGoals.startedAt,
    ),
  };
  const hasMeta = (m: { startWeight?: unknown; createdAt?: unknown }) =>
    m.startWeight !== undefined || m.createdAt !== undefined;

  if (diaryTarget > 0) {
    if (hasMeta(diaryMeta)) return { targetWeight: diaryTarget, ...diaryMeta };
    if (profileTarget === diaryTarget && hasMeta(profileMeta)) {
      return { targetWeight: diaryTarget, ...profileMeta };
    }
    return { targetWeight: diaryTarget };
  }
  if (propTarget > 0) {
    if (profileTarget === propTarget && hasMeta(profileMeta)) {
      return { targetWeight: propTarget, ...profileMeta };
    }
    return { targetWeight: propTarget };
  }
  if (profileTarget > 0) {
    return { targetWeight: profileTarget, ...(hasMeta(profileMeta) ? profileMeta : {}) };
  }
  return { targetWeight: 0 };
}

function hasAnyQuickValue(m: Pick<DailyMetrics, (typeof QUICK_FIELD_KEYS)[number]>): boolean {
  return QUICK_FIELD_KEYS.some((k) => Number(m[k]) > 0);
}

/* ── Числовое поле со степпером (44px кнопки, input 16px) ── */

const StepperField: React.FC<{
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  min: number;
  max: number;
  integer?: boolean;
  inputAria: string;
  placeholder?: string;
}> = ({ label, unit, value, onChange, step, min, max, integer, inputAria, placeholder = '—' }) => {
  const locale = useLocale();
  const inputId = React.useId();
  const adjust = (dir: 1 | -1) => {
    const cur = parseInput(value);
    let next = cur + dir * step;
    next = integer ? Math.round(next) : Math.round(next * 100) / 100;
    next = Math.max(min, Math.min(max, next));
    onChange(next > 0 ? String(next) : '');
  };
  const btnStyle: React.CSSProperties = {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    flexShrink: 0,
    borderRadius: 'var(--ath-radius-sm, 10px)',
    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
    background: 'var(--surface-2, #181d26)',
    color: 'var(--text, #f8fafc)',
    fontSize: 19,
    fontWeight: 800,
    lineHeight: 1,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 6,
          marginBottom: 4,
        }}
      >
        <label
          htmlFor={inputId}
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: colors.textMuted,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          {label}
        </label>
        <span style={{ fontSize: 10.5, color: colors.textSubtle }}>{unit}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          aria-label={pick(locale, `Уменьшить: ${label}`, `Decrease: ${label}`)}
          onClick={() => adjust(-1)}
          style={btnStyle}
        >
          −
        </button>
        <input
          id={inputId}
          className="pf-input"
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          aria-label={inputAria}
          value={value}
          onChange={(e) => onChange(sanitizeNumInput(e.target.value, !integer))}
          placeholder={placeholder}
          min={min}
          max={max}
          step={step}
          style={{
            flex: 1,
            minWidth: 0,
            width: '100%',
            minHeight: 48,
            height: 48,
            boxSizing: 'border-box',
            textAlign: 'center',
            fontSize: 16,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--text, #f8fafc)',
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: '8px 6px',
          }}
        />
        <button
          type="button"
          aria-label={pick(locale, `Увеличить: ${label}`, `Increase: ${label}`)}
          onClick={() => adjust(1)}
          style={btnStyle}
        >
          +
        </button>
      </div>
    </div>
  );
};

/* ── Шкала 1–5 кнопками (без нативных select/checkbox) ── */

const ScaleRow: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
  words: string[];
  ariaPrefix: string;
}> = ({ label, value, onChange, words, ariaPrefix }) => {
  const locale = useLocale();
  return (
    <div>
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 4 }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: colors.textMuted,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          {label}
        </span>
        <span style={{ fontSize: 11, color: value > 0 ? colors.text : colors.textSubtle }}>
          {value > 0 ? `${value}/5 · ${words[value] || ''}` : pick(locale, 'нет данных', 'no data')}
        </span>
      </div>
      <div role="group" aria-label={`${label} (1–5)`} style={{ display: 'flex', gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              aria-label={pick(locale, `${ariaPrefix} ${n} из 5`, `${ariaPrefix} ${n} of 5`)}
              aria-pressed={active}
              onClick={() => onChange(active ? 0 : n)}
              style={{
                flex: 1,
                minWidth: 44,
                minHeight: 44,
                height: 44,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                fontSize: 15,
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                color: active ? 'var(--text, #f8fafc)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                background: active ? withAlpha(colors.primary, '30') : 'var(--surface-2, #181d26)',
                border: active
                  ? `1px solid ${withAlpha(colors.primary, 'aa')}`
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',

                transition: 'background 0.15s, border-color 0.15s',
              }}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      fontSize: 10.5,
      fontWeight: 800,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.7,
      marginBottom: 6,
    }}
  >
    {children}
  </div>
);

export const TodayCheckinCard: React.FC<TodayCheckinCardProps> = ({
  weights,
  sleepEntries,
  bpEntries,
  goals,
  onDataChanged,
}) => {
  useProfileRefresh();
  const locale = useLocale();
  const units = getProfileUnits();
  const L = (ru: string, en?: string): string => pick(locale, ru, en ?? TODAY_EN[ru] ?? ru);
  const weightUnit = L(weightUnitLabel(units));
  const formatWeightL = (kg: number): string => {
    const raw = formatWeight(kg, units);
    return locale === 'en' ? raw.replace(/кг$/, 'kg') : raw;
  };
  const dayWord = (n: number): string => pick(locale, 'дн.', n === 1 ? 'day' : 'days');
  const prevUnitsRef = useRef<ProfileUnits>(units);
  const [open, setOpen] = useState(true);
  const [form, setForm] = useState<FormState>(() => metricToForm(readFreshTodayMetric(), units));
  const [syncToDiaries, setSyncToDiaries] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const dirtyRef = useRef<Set<FormField>>(new Set());

  const reloadFormFromDiaries = useCallback(() => {
    const fresh = metricToForm(readFreshTodayMetric(), units);
    const dirty = dirtyRef.current;
    setForm((prev) => {
      const next = mergeFormFields(prev, fresh, dirty);
      return sameForm(prev, next) ? prev : next;
    });
  }, [units]);

  // Смена единиц профиля: неподтверждённый ввод веса пересчитываем через канон,
  // чтобы pending-состояние всегда было в актуальных единицах отображения.
  useEffect(() => {
    const prev = prevUnitsRef.current;
    if (prev === units) return;
    prevUnitsRef.current = units;
    setForm((f) => {
      if (!f.weight) return f;
      const shown = parseInput(f.weight);
      if (!(shown > 0)) return f;
      const next = String(weightToDisplay(weightFromDisplay(shown, prev), units));
      return next === f.weight ? f : { ...f, weight: next };
    });
  }, [units]);

  // Реактивность: quick-add/undo/сброс/импорт во вкладке меняют ссылки массивов.
  useEffect(() => {
    reloadFormFromDiaries();
  }, [weights, sleepEntries, bpEntries, reloadFormFromDiaries]);

  // Реактивность: другие вкладки/окна, возврат фокуса, изменение storage.
  useEffect(() => {
    const refresh = () => {
      reloadFormFromDiaries();
      setTick((t) => t + 1);
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [reloadFormFromDiaries]);

  const patchForm = (patch: Partial<FormState>) => {
    for (const key of Object.keys(patch) as FormField[]) dirtyRef.current.add(key);
    setFormError(null);
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = () => {
    setFormError(null);
    const dirty = new Set(dirtyRef.current);
    const todayExisting = readFreshTodayMetric();
    // Неотредактированные поля берём из свежих дневников, а не из устаревшей формы:
    // иначе правка одной воды перезаписала бы более свежий сон/вес.
    const effectiveForm = mergeFormFields(form, metricToForm(todayExisting, units), dirty);
    const parsed = parseForm(effectiveForm);
    const validationError = validateForm(parsed, units, locale);
    if (validationError) {
      setFormError(validationError);
      toastStore.error(`${validationError}`);
      return;
    }
    const weightKg = parsed.weight > 0 ? weightFromDisplay(parsed.weight, units) : 0;
    const wouldHaveData =
      hasAnyQuickValue({
        sleepHours: parsed.sleepHours,
        weightKg,
        waterLiters: parsed.waterMl / 1000,
        steps: parsed.steps,
        subjectiveEnergy: parsed.energy,
        subjectiveStress: parsed.stress,
      }) ||
      todayExisting.sleepQuality > 0 ||
      todayExisting.restingHR > 0 ||
      todayExisting.hrvMs > 0 ||
      !!todayExisting.notes;
    if (!wouldHaveData) {
      const msg = L('Заполните хотя бы одно поле чек-ина');
      setFormError(msg);
      toastStore.error(`${msg}`);
      return;
    }
    const data: Partial<DailyMetrics> = {
      sleepHours: Math.round(parsed.sleepHours * 10) / 10,
      weightKg: weightKg > 0 ? Math.round(weightKg * 10) / 10 : 0,
      waterLiters: Math.round(parsed.waterMl) / 1000,
      steps: Math.round(parsed.steps),
      subjectiveEnergy: parsed.energy,
      subjectiveStress: parsed.stress,
    };
    const result = commitQuickCheckin(data, {
      syncToDiaries,
      // В форме чек-ина нет поля пульса — в дневник АД (he_bp_diary) карточка
      // не пишет, даже если пульс за сегодня подтянут из дневника (bp: false).
      // Синхронизируются только реально изменённые пользователем вес и сон.
      pushDiaryFields: {
        weight: dirty.has('weight'),
        sleep: dirty.has('sleepHours'),
        bp: false,
      },
    });
    if (!result.ok) {
      const msg = result.error ? L(result.error) : L('Не удалось сохранить чек-ин');
      setFormError(msg);
      toastStore.error(`${msg}`);
      return;
    }
    dirtyRef.current.clear();
    setForm(metricToForm(result.metric, units));
    const synced: string[] = [];
    if (result.pushed.weight) synced.push(L('вес', 'weight'));
    if (result.pushed.sleep) synced.push(L('сон', 'sleep'));
    if (synced.length > 0) onDataChanged?.();
    setTick((t) => t + 1);
    toastStore.success(
      synced.length > 0
        ? pick(
            locale,
            `Чек-ин сохранён · в дневники записано: ${synced.join(', ')}`,
            `Check-in saved · written to diaries: ${synced.join(', ')}`,
          )
        : L('Чек-ин сохранён'),
    );
  };

  const handleHistorySync = () => {
    const res = syncHistoryFromProfileDiariesChecked();
    if (!res.ok) {
      const msg = L('Не удалось синхронизировать историю из дневников');
      setFormError(msg);
      toastStore.error(`${msg}: ${L('недостаточно места на устройстве')}`);
      return;
    }
    setFormError(null);
    reloadFormFromDiaries();
    setTick((t) => t + 1);
    onDataChanged?.();
    if (res.created > 0)
      toastStore.success(
        pick(
          locale,
          `↔ История из дневников: добавлено ${res.created} дн.`,
          `↔ History from diaries: added ${res.created} ${res.created === 1 ? 'day' : 'days'}`,
        ),
      );
    else toastStore.info(L('↔ Новых дней в дневниках нет'));
  };

  /* ── Данные для отображения (читаются честно из storage/пропсов) ── */
  const today = readFreshTodayMetric();
  const metrics = loadMetrics().filter((m) => m && typeof m.date === 'string' && !!m.date);
  const stats = getAllTimeStats();
  const rolling = getRollingAverages();
  const streak = computeStreak(metrics.map((m) => ({ date: m.date })));
  const bestStreak = Math.max(streak.best, stats.longestStreak);
  // Свежий вес читаем из хранилища (storage/focus/undo/quick-add): проп weights
  // служит сигналом реактивности, а не источником устаревших данных.
  const weightLog = getWeightLog();

  const weightByDate = new Map<string, { date: string; weightKg: number }>();
  for (const m of metrics) {
    if (Number.isFinite(m.weightKg) && m.weightKg > 0) weightByDate.set(m.date, { date: m.date, weightKg: m.weightKg });
  }
  for (const w of weightLog) {
    if (w && typeof w.date === 'string' && w.date && Number.isFinite(w.weight) && w.weight > 0) {
      weightByDate.set(w.date, { date: w.date, weightKg: w.weight });
    }
  }
  const weightSeries = [...weightByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const currentWeight = weightSeries.length > 0 ? weightSeries[weightSeries.length - 1].weightKg : 0;
  const hasTrendData = weightSeries.slice(-7).length >= 3;
  const trend = computeWeightTrend(weightSeries, 7);
  const trendRateDisplay = weightRateToDisplay(trend, units);
  const trendText = hasTrendData
    ? pick(
        locale,
        `${trend > 0 ? '+' : ''}${trendRateDisplay.toFixed(2)} ${weightUnitLabel(units)}/нед${
          Math.abs(trend) <= 0.05 ? ' · стабильно' : ''
        }`,
        `${trend > 0 ? '+' : ''}${trendRateDisplay.toFixed(2)} ${weightUnit}/wk${
          Math.abs(trend) <= 0.05 ? ' · stable' : ''
        }`,
      )
    : '—';

  const weightGoal = readStoredWeightGoal(goals?.weightKg);
  const targetWeight = weightGoal.targetWeight;
  const hasGoal = targetWeight > 0;
  // База прогресса: явный startWeight/createdAt из сохранённой цели, иначе
  // самый ранний вес истории. Смена targetWeight не должна подменять базу.
  const startWeight = resolveGoalStartWeight(
    { startWeight: weightGoal.startWeight, createdAt: weightGoal.createdAt },
    weightSeries,
  ).startWeight;
  const hasGoalRange = hasGoal && currentWeight > 0 && startWeight > 0 && Math.abs(startWeight - targetWeight) >= 0.1;
  const pct = hasGoalRange ? goalProgress(currentWeight, { startWeight, targetWeight }) : null;
  const goalReached =
    hasGoal && currentWeight > 0 && (Math.abs(currentWeight - targetWeight) < 0.5 || (pct !== null && pct >= 100));
  // ETA честная только когда тренд направлен К цели: если вес и цель по одну
  // сторону (тренд уходит от цели), «≈ N нед» вводило бы в заблуждение.
  const movingTowardGoal = (targetWeight - currentWeight) * trend > 0;
  const etaWeeks =
    hasGoalRange && hasTrendData && Math.abs(trend) > 0.05 && !goalReached && movingTowardGoal
      ? weeksToGoal(currentWeight, { targetWeight }, trend)
      : null;

  const todayFilled = QUICK_FIELD_KEYS.filter((k) => Number(today[k]) > 0).length;
  const todaySaved = metrics.some((m) => m.date === today.date);
  const statusLabel =
    todayFilled === 0 && !todaySaved
      ? L('Пока нет данных за сегодня')
      : pick(
          locale,
          `${todaySaved ? 'Сохранено' : 'Из дневников'} · заполнено ${todayFilled} из 6`,
          `${todaySaved ? 'Saved' : 'From diaries'} · ${todayFilled} of 6 filled`,
        );

  const todayItems: { label: string; value: string }[] = [
    { label: L('Сон'), value: today.sleepHours > 0 ? `${fmtNum(today.sleepHours)} ${L('ч')}` : '—' },
    { label: L('Вес'), value: today.weightKg > 0 ? formatWeightL(today.weightKg) : '—' },
    { label: L('Вода'), value: today.waterLiters > 0 ? `${fmtNum(today.waterLiters, 2)} ${L('л')}` : '—' },
    { label: L('Шаги'), value: today.steps > 0 ? fmtNum(today.steps, 0) : '—' },
    { label: L('Энергия'), value: today.subjectiveEnergy > 0 ? `${Math.round(today.subjectiveEnergy)}/5` : '—' },
    { label: L('Стресс'), value: today.subjectiveStress > 0 ? `${Math.round(today.subjectiveStress)}/5` : '—' },
  ];

  const rollingItems: { label: string; value: string }[] = [
    { label: L('Сон'), value: rolling.sleep > 0 ? `${fmtNum(rolling.sleep)} ${L('ч')}` : '—' },
    { label: L('Вес'), value: rolling.weight > 0 ? formatWeightL(rolling.weight) : '—' },
    { label: L('Вода'), value: rolling.water > 0 ? `${fmtNum(rolling.water, 2)} ${L('л')}` : '—' },
    { label: 'HRV', value: rolling.hrv > 0 ? `${fmtNum(rolling.hrv, 0)} ${L('мс')}` : '—' },
  ];

  const achievements: { id: string; icon: NativeIconName; title: string; unlocked: boolean; hint: string }[] = [
    {
      id: 'first',
      icon: 'leaf',
      title: L('Первый чек-ин'),
      unlocked: stats.totalDays >= 1,
      hint: L('Запишите первый день чек-ина'),
    },
    {
      id: 'streak7',
      icon: 'flame',
      title: L('7 дней подряд'),
      unlocked: bestStreak >= 7,
      hint: L('Серия чек-инов 7 дней'),
    },
    {
      id: 'streak30',
      icon: 'award',
      title: L('30 дней подряд'),
      unlocked: bestStreak >= 30,
      hint: L('Серия чек-инов 30 дней'),
    },
    {
      id: 'goalHalf',
      icon: 'target',
      title: L('Половина пути'),
      unlocked: pct !== null && pct >= 50,
      hint: L('Прогресс к цели по весу ≥ 50%'),
    },
  ];

  const statChipStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: 'var(--ath-radius-sm, 10px)',
    background: 'var(--surface-2, #181d26)',
    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
    minWidth: 0,
  };

  return (
    <section
      className="pf-today-checkin today-checkin-card"
      aria-label={L('Чек-ин дня')}
      style={{
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'var(--surface-1, #12161d)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        boxShadow: 'var(--ath-shadow-card)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        className="pf-checkin-toggle"
        aria-expanded={open}
        aria-controls={open ? 'pf-checkin-body' : undefined}
        onClick={() => setOpen((o) => !o)}
        style={{
          width: '100%',
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '11px 13px',
          background: 'transparent',
          border: 'none',
          color: 'var(--text, #f8fafc)',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 34,
            height: 34,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 17,
            background: withAlpha(colors.primary, '26'),
            border: `1px solid ${withAlpha(colors.primary, '45')}`,
          }}
        >
          <NativeIcon name="list" size={17} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, letterSpacing: -0.2 }}>
            {L('Чек-ин дня')}
          </span>
          <span style={{ display: 'block', fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
            {pick(
              locale,
              `${statusLabel} · серия ${streak.current} дн.`,
              `${statusLabel} · streak ${streak.current} ${dayWord(streak.current)}`,
            )}
          </span>
        </span>
        <span
          aria-hidden="true"
          style={{
            width: 32,
            height: 32,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            color: open ? 'var(--text, #f8fafc)' : colors.textMuted,
            background: open ? withAlpha(colors.primary, '24') : 'var(--surface-2, #181d26)',
            border: `1px solid ${open ? withAlpha(colors.primary, '45') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s',
          }}
        >
          ▾
        </span>
      </button>

      {open && (
        <div
          id="pf-checkin-body"
          className="pf-checkin-body"
          style={{ padding: '4px 13px 13px', borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}
        >
          {/* Сегодня: сохранённое состояние + прогресс заполнения */}
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <SectionLabel>{L('Сегодня')}</SectionLabel>
              <span style={{ fontSize: 11, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                {pick(locale, `Заполнено сегодня: ${todayFilled} из 6`, `Filled today: ${todayFilled} of 6`)}
              </span>
            </div>
            <div
              style={{
                height: 5,
                borderRadius: 99,
                background: 'var(--surface-3, #202733)',
                overflow: 'hidden',
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${(todayFilled / 6) * 100}%`,
                  borderRadius: 99,
                  background: withAlpha(colors.primary, 'cc'),
                  transition: 'width 0.25s',
                }}
              />
            </div>
            <div
              className="pf-checkin-today"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))', gap: 6 }}
            >
              {todayItems.map((it) => (
                <div key={it.label} style={statChipStyle}>
                  <div
                    style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase', letterSpacing: 0.4 }}
                  >
                    {it.label}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: it.value === '—' ? colors.textSubtle : 'var(--text, #f8fafc)',
                      fontVariantNumeric: 'tabular-nums',
                      marginTop: 1,
                    }}
                  >
                    {it.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Быстрый ввод */}
          <div style={{ marginTop: 12 }}>
            <SectionLabel>{L('Быстрый ввод')}</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
              }}
            >
              <StepperField
                label={L('Сон')}
                unit={L('ч')}
                value={form.sleepHours}
                onChange={(v) => patchForm({ sleepHours: v })}
                step={0.5}
                min={0}
                max={24}
                inputAria={pick(locale, 'Сон, часов', 'Sleep, hours')}
              />
              <StepperField
                label={L('Вес')}
                unit={weightUnit}
                value={form.weight}
                onChange={(v) => patchForm({ weight: v })}
                step={0.5}
                min={0}
                max={weightToDisplay(400, units)}
                inputAria={pick(locale, `Вес, ${weightUnitLabel(units)}`, `Weight, ${weightUnit}`)}
              />
              <StepperField
                label={L('Вода')}
                unit={L('мл', 'ml')}
                value={form.waterMl}
                onChange={(v) => patchForm({ waterMl: v })}
                step={250}
                min={0}
                max={10000}
                integer
                inputAria={pick(locale, 'Вода, мл', 'Water, ml')}
              />
              <StepperField
                label={L('Шаги')}
                unit={L('шаг')}
                value={form.steps}
                onChange={(v) => patchForm({ steps: v })}
                step={500}
                min={0}
                max={200000}
                integer
                inputAria={L('Шаги')}
              />
              <div style={{ gridColumn: '1 / -1' }}>
                <ScaleRow
                  label={L('Энергия')}
                  value={form.energy}
                  onChange={(v) => patchForm({ energy: v })}
                  words={locale === 'en' ? ENERGY_WORDS_EN : ENERGY_WORDS}
                  ariaPrefix={L('Энергия')}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <ScaleRow
                  label={L('Стресс')}
                  value={form.stress}
                  onChange={(v) => patchForm({ stress: v })}
                  words={locale === 'en' ? STRESS_WORDS_EN : STRESS_WORDS}
                  ariaPrefix={L('Стресс')}
                />
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
              <BoolChip
                checked={syncToDiaries}
                onChange={setSyncToDiaries}
                label={L('Синхронизировать с дневниками')}
              />
              <button
                type="button"
                className="pf-checkin-save"
                onClick={handleSave}
                style={{
                  flex: '1 1 170px',
                  minHeight: 48,
                  padding: '11px 14px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 800,
                  color: 'var(--accent-contrast, #04120c)',
                  background: 'var(--accent-gradient, linear-gradient(135deg, #34d399, #22c55e))',
                }}
              >
                ✓ {L('Записать чек-ин', 'Save check-in')}
              </button>
            </div>
            <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 6, lineHeight: 1.4 }}>
              {syncToDiaries
                ? L(
                    'Вес и сон синхронизируются с дневниками профиля; вода, шаги, энергия и стресс сохраняются только в метриках дня.',
                  )
                : L('Чек-ин сохранится только в метриках дня (без записи в дневники).')}
            </div>
            {formError && (
              <div
                className="pf-checkin-error"
                aria-live="polite"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'rgba(239,68,68,0.12)',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fecaca',
                  fontSize: 12,
                  lineHeight: 1.4,
                }}
              >
                {formError}
              </div>
            )}
          </div>

          {/* Серия и статистика за всё время */}
          <div style={{ marginTop: 12 }}>
            <SectionLabel>{L('Серия и статистика')}</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))',
                gap: 6,
              }}
            >
              <div style={statChipStyle} data-stat="streak">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>{L('Серия')}</div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {streak.current} {dayWord(streak.current)}
                </div>
              </div>
              <div style={statChipStyle} data-stat="best-streak">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>
                  {L('Рекорд серии')}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {bestStreak} {dayWord(bestStreak)}
                </div>
              </div>
              <div style={statChipStyle} data-stat="total-days">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>
                  {L('Дней чек-ина')}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {stats.totalDays}
                </div>
              </div>
              <div style={statChipStyle} data-stat="best-sleep">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>
                  {L('Лучший сон')}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {stats.bestSleep > 0 ? `${fmtNum(stats.bestSleep)} ${L('ч')}` : '—'}
                </div>
              </div>
              <div style={statChipStyle} data-stat="lowest-weight">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>
                  {L('Мин. вес')}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {stats.lowestWeight > 0 ? formatWeightL(stats.lowestWeight) : '—'}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="pf-checkin-history-sync"
                onClick={handleHistorySync}
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  color: colors.text,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {L('↔ Подтянуть историю из дневников')}
              </button>
              <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
                {L('Вес, сон и пульс из дневников подтягиваются в метрики дня')}
              </span>
            </div>
          </div>

          {/* 7-дневные средние */}
          <div style={{ marginTop: 12 }}>
            <SectionLabel>{L('Средние за 7 записей')}</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))',
                gap: 6,
              }}
            >
              {rollingItems.map((it) => (
                <div key={it.label} style={statChipStyle} data-average={it.label}>
                  <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>{it.label}</div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: it.value === '—' ? colors.textSubtle : 'var(--text, #f8fafc)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {it.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Тренд веса и цель */}
          <div
            className="pf-checkin-goal"
            style={{
              marginTop: 12,
              padding: '10px 11px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: colors.textMuted, textTransform: 'uppercase' }}>
                {L('Тренд веса (7)')}
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: hasTrendData ? 'var(--text, #f8fafc)' : colors.textSubtle,
                }}
              >
                {trendText}
              </span>
            </div>
            <div style={{ marginTop: 8 }}>
              {!hasGoal ? (
                <div style={{ fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.45 }}>
                  {L('Цель по весу не задана — укажите её в разделе «Цели» или в дневнике веса.')}
                </div>
              ) : currentWeight <= 0 ? (
                <div style={{ fontSize: 11.5, color: colors.textSubtle }}>
                  {pick(
                    locale,
                    `Цель: ${formatWeight(targetWeight, units)} · нет данных о весе`,
                    `Goal: ${formatWeightL(targetWeight)} · no weight data`,
                  )}
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: colors.text }}>
                      {pick(
                        locale,
                        `Цель: ${formatWeight(targetWeight, units)} · сейчас ${formatWeight(currentWeight, units)}`,
                        `Goal: ${formatWeightL(targetWeight)} · now ${formatWeightL(currentWeight)}`,
                      )}
                    </span>
                    {pct !== null && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: 'var(--text, #f8fafc)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {pct}%
                      </span>
                    )}
                  </div>
                  {pct !== null && (
                    <div
                      style={{
                        height: 6,
                        borderRadius: 99,
                        background: 'var(--surface-3, #202733)',
                        overflow: 'hidden',
                        marginTop: 6,
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.max(0, Math.min(100, pct))}%`,
                          borderRadius: 99,
                          background: withAlpha(colors.primary, 'cc'),
                          transition: 'width 0.25s',
                        }}
                      />
                    </div>
                  )}
                  {(goalReached || etaWeeks !== null) && (
                    <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 6 }}>
                      {goalReached
                        ? L('Цель достигнута')
                        : pick(
                            locale,
                            `≈ ${etaWeeks} нед до цели по тренду (${trend > 0 ? '+' : ''}${trendRateDisplay.toFixed(2)} ${weightUnitLabel(units)}/нед)`,
                            `≈ ${etaWeeks} wk to goal by trend (${trend > 0 ? '+' : ''}${trendRateDisplay.toFixed(2)} ${weightUnit}/wk)`,
                          )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Достижения */}
          <div style={{ marginTop: 12 }}>
            <SectionLabel>{L('Достижения')}</SectionLabel>
            <div
              role="group"
              aria-label={L('Достижения чек-ина')}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}
            >
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className="pf-checkin-achievement"
                  data-achievement={a.id}
                  data-unlocked={a.unlocked}
                  title={
                    a.unlocked
                      ? pick(locale, `${a.title} — получено`, `${a.title} — unlocked`)
                      : `${a.title}: ${a.hint}`
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: a.unlocked ? 'var(--text, #f8fafc)' : colors.textSubtle,
                    background: a.unlocked ? withAlpha(colors.primary, '24') : 'var(--surface-2, #181d26)',
                    border: a.unlocked
                      ? `1px solid ${withAlpha(colors.primary, '66')}`
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    opacity: a.unlocked ? 1 : 0.75,
                  }}
                >
                  <span aria-hidden="true" style={{ display: 'inline-flex' }}>
                    <NativeIcon name={a.unlocked ? a.icon : 'shield'} size={13} />
                  </span>
                  <span>{a.title}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default TodayCheckinCard;
