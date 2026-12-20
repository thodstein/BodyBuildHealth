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

function validateForm(p: ParsedForm, units: ProfileUnits): string | null {
  if (p.sleepHours > 0 && p.sleepHours > 24) return 'Сон: укажите не больше 24 часов';
  if (p.weight > 0) {
    const minDisplay = weightToDisplay(20, units);
    const maxDisplay = weightToDisplay(400, units);
    if (p.weight < minDisplay || p.weight > maxDisplay) {
      return `Вес: укажите от ${minDisplay} до ${maxDisplay} ${weightUnitLabel(units)}`;
    }
  }
  if (p.waterMl > 0 && p.waterMl > 10000) return 'Вода: укажите не больше 10 000 мл';
  if (p.steps > 0 && p.steps > 200000) return 'Шаги: укажите не больше 200 000';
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
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,0.14)',
    background: 'rgba(255,255,255,0.07)',
    color: '#fff',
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
        <button type="button" aria-label={`Уменьшить: ${label}`} onClick={() => adjust(-1)} style={btnStyle}>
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
            minHeight: 44,
            height: 44,
            boxSizing: 'border-box',
            textAlign: 'center',
            fontSize: 16,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            color: '#fff',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: 12,
            padding: '8px 6px',
          }}
        />
        <button type="button" aria-label={`Увеличить: ${label}`} onClick={() => adjust(1)} style={btnStyle}>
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
          {value > 0 ? `${value}/5 · ${words[value] || ''}` : 'нет данных'}
        </span>
      </div>
      <div role="group" aria-label={`${label} (1–5)`} style={{ display: 'flex', gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              aria-label={`${ariaPrefix} ${n} из 5`}
              aria-pressed={active}
              onClick={() => onChange(active ? 0 : n)}
              style={{
                flex: 1,
                minWidth: 44,
                minHeight: 44,
                height: 44,
                borderRadius: 12,
                cursor: 'pointer',
                fontSize: 15,
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                color: active ? '#fff' : 'rgba(255,255,255,0.72)',
                background: active ? withAlpha(colors.primary, '30') : 'rgba(255,255,255,0.05)',
                border: active ? `1px solid ${withAlpha(colors.primary, 'aa')}` : '1px solid rgba(255,255,255,0.12)',
                boxShadow: active ? `0 2px 10px ${withAlpha(colors.primary, '26')}` : 'none',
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
  const units = getProfileUnits();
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
    const validationError = validateForm(parsed, units);
    if (validationError) {
      setFormError(validationError);
      toastStore.error(`⚠ ${validationError}`);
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
      const msg = 'Заполните хотя бы одно поле чек-ина';
      setFormError(msg);
      toastStore.error(`⚠ ${msg}`);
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
      const msg = result.error || 'Не удалось сохранить чек-ин';
      setFormError(msg);
      toastStore.error(`⚠ ${msg}`);
      return;
    }
    dirtyRef.current.clear();
    setForm(metricToForm(result.metric, units));
    const synced: string[] = [];
    if (result.pushed.weight) synced.push('вес');
    if (result.pushed.sleep) synced.push('сон');
    if (synced.length > 0) onDataChanged?.();
    setTick((t) => t + 1);
    toastStore.success(
      synced.length > 0 ? `✅ Чек-ин сохранён · в дневники записано: ${synced.join(', ')}` : '✅ Чек-ин сохранён',
    );
  };

  const handleHistorySync = () => {
    const res = syncHistoryFromProfileDiariesChecked();
    if (!res.ok) {
      const msg = 'Не удалось синхронизировать историю из дневников';
      setFormError(msg);
      toastStore.error(`⚠ ${msg}: недостаточно места на устройстве`);
      return;
    }
    setFormError(null);
    reloadFormFromDiaries();
    setTick((t) => t + 1);
    onDataChanged?.();
    if (res.created > 0) toastStore.success(`↔ История из дневников: добавлено ${res.created} дн.`);
    else toastStore.info('↔ Новых дней в дневниках нет');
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
    ? `${trend > 0 ? '+' : ''}${trendRateDisplay.toFixed(2)} ${weightUnitLabel(units)}/нед${Math.abs(trend) <= 0.05 ? ' · стабильно' : ''}`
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
      ? 'Пока нет данных за сегодня'
      : `${todaySaved ? 'Сохранено' : 'Из дневников'} · заполнено ${todayFilled} из 6`;

  const todayItems: { label: string; value: string }[] = [
    { label: 'Сон', value: today.sleepHours > 0 ? `${fmtNum(today.sleepHours)} ч` : '—' },
    { label: 'Вес', value: today.weightKg > 0 ? formatWeight(today.weightKg, units) : '—' },
    { label: 'Вода', value: today.waterLiters > 0 ? `${fmtNum(today.waterLiters, 2)} л` : '—' },
    { label: 'Шаги', value: today.steps > 0 ? fmtNum(today.steps, 0) : '—' },
    { label: 'Энергия', value: today.subjectiveEnergy > 0 ? `${Math.round(today.subjectiveEnergy)}/5` : '—' },
    { label: 'Стресс', value: today.subjectiveStress > 0 ? `${Math.round(today.subjectiveStress)}/5` : '—' },
  ];

  const rollingItems: { label: string; value: string }[] = [
    { label: 'Сон', value: rolling.sleep > 0 ? `${fmtNum(rolling.sleep)} ч` : '—' },
    { label: 'Вес', value: rolling.weight > 0 ? formatWeight(rolling.weight, units) : '—' },
    { label: 'Вода', value: rolling.water > 0 ? `${fmtNum(rolling.water, 2)} л` : '—' },
    { label: 'HRV', value: rolling.hrv > 0 ? `${fmtNum(rolling.hrv, 0)} мс` : '—' },
  ];

  const achievements: { id: string; icon: string; title: string; unlocked: boolean; hint: string }[] = [
    {
      id: 'first',
      icon: '🌱',
      title: 'Первый чек-ин',
      unlocked: stats.totalDays >= 1,
      hint: 'Запишите первый день чек-ина',
    },
    {
      id: 'streak7',
      icon: '🔥',
      title: '7 дней подряд',
      unlocked: bestStreak >= 7,
      hint: 'Серия чек-инов 7 дней',
    },
    {
      id: 'streak30',
      icon: '🏆',
      title: '30 дней подряд',
      unlocked: bestStreak >= 30,
      hint: 'Серия чек-инов 30 дней',
    },
    {
      id: 'goalHalf',
      icon: '🎯',
      title: 'Половина пути',
      unlocked: pct !== null && pct >= 50,
      hint: 'Прогресс к цели по весу ≥ 50%',
    },
  ];

  const statChipStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: 12,
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.08)',
    minWidth: 0,
  };

  return (
    <section
      className="pf-today-checkin today-checkin-card"
      aria-label="Чек-ин дня"
      style={{
        borderRadius: 16,
        background: 'linear-gradient(180deg, rgba(30,30,36,0.92), rgba(18,18,22,0.92))',
        border: `1px solid ${withAlpha(colors.primary, '30')}`,
        boxShadow: '0 8px 24px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)',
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
          color: '#fff',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 34,
            height: 34,
            borderRadius: 11,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 17,
            background: withAlpha(colors.primary, '26'),
            border: `1px solid ${withAlpha(colors.primary, '45')}`,
          }}
        >
          📋
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, letterSpacing: -0.2 }}>Чек-ин дня</span>
          <span style={{ display: 'block', fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
            {statusLabel} · 🔥 серия {streak.current} дн.
          </span>
        </span>
        <span
          aria-hidden="true"
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            color: open ? '#fff' : colors.textMuted,
            background: open ? withAlpha(colors.primary, '24') : 'rgba(255,255,255,0.06)',
            border: `1px solid ${open ? withAlpha(colors.primary, '45') : 'rgba(255,255,255,0.1)'}`,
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
          style={{ padding: '4px 13px 13px', borderTop: '1px solid rgba(255,255,255,0.07)' }}
        >
          {/* Сегодня: сохранённое состояние + прогресс заполнения */}
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <SectionLabel>Сегодня</SectionLabel>
              <span style={{ fontSize: 11, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                Заполнено сегодня: {todayFilled} из 6
              </span>
            </div>
            <div
              style={{
                height: 5,
                borderRadius: 99,
                background: 'rgba(255,255,255,0.08)',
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
                      color: it.value === '—' ? colors.textSubtle : '#fff',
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
            <SectionLabel>Быстрый ввод</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
              }}
            >
              <StepperField
                label="Сон"
                unit="ч"
                value={form.sleepHours}
                onChange={(v) => patchForm({ sleepHours: v })}
                step={0.5}
                min={0}
                max={24}
                inputAria="Сон, часов"
              />
              <StepperField
                label="Вес"
                unit={weightUnitLabel(units)}
                value={form.weight}
                onChange={(v) => patchForm({ weight: v })}
                step={0.5}
                min={0}
                max={weightToDisplay(400, units)}
                inputAria={`Вес, ${weightUnitLabel(units)}`}
              />
              <StepperField
                label="Вода"
                unit="мл"
                value={form.waterMl}
                onChange={(v) => patchForm({ waterMl: v })}
                step={250}
                min={0}
                max={10000}
                integer
                inputAria="Вода, мл"
              />
              <StepperField
                label="Шаги"
                unit="шаг"
                value={form.steps}
                onChange={(v) => patchForm({ steps: v })}
                step={500}
                min={0}
                max={200000}
                integer
                inputAria="Шаги"
              />
              <div style={{ gridColumn: '1 / -1' }}>
                <ScaleRow
                  label="Энергия"
                  value={form.energy}
                  onChange={(v) => patchForm({ energy: v })}
                  words={ENERGY_WORDS}
                  ariaPrefix="Энергия"
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <ScaleRow
                  label="Стресс"
                  value={form.stress}
                  onChange={(v) => patchForm({ stress: v })}
                  words={STRESS_WORDS}
                  ariaPrefix="Стресс"
                />
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
              <BoolChip checked={syncToDiaries} onChange={setSyncToDiaries} label="Синхронизировать с дневниками" />
              <button
                type="button"
                className="pf-checkin-save"
                onClick={handleSave}
                style={{
                  flex: '1 1 170px',
                  minHeight: 48,
                  padding: '11px 14px',
                  borderRadius: 14,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 800,
                  color: 'var(--accent-contrast, #04120c)',
                  background: `linear-gradient(135deg, ${withAlpha(colors.primary, 'ff')}, ${withAlpha(colors.primary, 'bb')})`,
                  boxShadow: `0 4px 16px ${withAlpha(colors.primary, '28')}`,
                }}
              >
                ✓ Записать чек-ин
              </button>
            </div>
            <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 6, lineHeight: 1.4 }}>
              {syncToDiaries
                ? 'Вес и сон синхронизируются с дневниками профиля; вода, шаги, энергия и стресс сохраняются только в метриках дня.'
                : 'Чек-ин сохранится только в метриках дня (без записи в дневники).'}
            </div>
            {formError && (
              <div
                className="pf-checkin-error"
                aria-live="polite"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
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
            <SectionLabel>Серия и статистика</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))',
                gap: 6,
              }}
            >
              <div style={statChipStyle} data-stat="streak">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>Серия</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  🔥 {streak.current} дн.
                </div>
              </div>
              <div style={statChipStyle} data-stat="best-streak">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>Рекорд серии</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  {bestStreak} дн.
                </div>
              </div>
              <div style={statChipStyle} data-stat="total-days">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>Дней чек-ина</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  {stats.totalDays}
                </div>
              </div>
              <div style={statChipStyle} data-stat="best-sleep">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>Лучший сон</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  {stats.bestSleep > 0 ? `${fmtNum(stats.bestSleep)} ч` : '—'}
                </div>
              </div>
              <div style={statChipStyle} data-stat="lowest-weight">
                <div style={{ fontSize: 10, color: colors.textSubtle, textTransform: 'uppercase' }}>Мин. вес</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  {stats.lowestWeight > 0 ? formatWeight(stats.lowestWeight, units) : '—'}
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
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  color: colors.text,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ↔ Подтянуть историю из дневников
              </button>
              <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
                Вес, сон и пульс из дневников подтягиваются в метрики дня
              </span>
            </div>
          </div>

          {/* 7-дневные средние */}
          <div style={{ marginTop: 12 }}>
            <SectionLabel>Средние за 7 записей</SectionLabel>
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
                      color: it.value === '—' ? colors.textSubtle : '#fff',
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
              borderRadius: 12,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: colors.textMuted, textTransform: 'uppercase' }}>
                Тренд веса (7)
              </span>
              <span style={{ fontSize: 12, fontWeight: 800, color: hasTrendData ? '#fff' : colors.textSubtle }}>
                {trendText}
              </span>
            </div>
            <div style={{ marginTop: 8 }}>
              {!hasGoal ? (
                <div style={{ fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.45 }}>
                  Цель по весу не задана — укажите её в разделе «Цели» или в дневнике веса.
                </div>
              ) : currentWeight <= 0 ? (
                <div style={{ fontSize: 11.5, color: colors.textSubtle }}>
                  Цель: {formatWeight(targetWeight, units)} · нет данных о весе
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: colors.text }}>
                      Цель: {formatWeight(targetWeight, units)} · сейчас {formatWeight(currentWeight, units)}
                    </span>
                    {pct !== null && (
                      <span
                        style={{ fontSize: 12, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}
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
                        background: 'rgba(255,255,255,0.08)',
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
                        ? '🎯 Цель достигнута'
                        : `≈ ${etaWeeks} нед до цели по тренду (${trend > 0 ? '+' : ''}${trendRateDisplay.toFixed(2)} ${weightUnitLabel(units)}/нед)`}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Достижения */}
          <div style={{ marginTop: 12 }}>
            <SectionLabel>Достижения</SectionLabel>
            <div role="group" aria-label="Достижения чек-ина" style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className="pf-checkin-achievement"
                  data-achievement={a.id}
                  data-unlocked={a.unlocked}
                  title={a.unlocked ? `${a.title} — получено` : `${a.title}: ${a.hint}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 10px',
                    borderRadius: 999,
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: a.unlocked ? '#fff' : colors.textSubtle,
                    background: a.unlocked ? withAlpha(colors.primary, '24') : 'rgba(255,255,255,0.04)',
                    border: a.unlocked
                      ? `1px solid ${withAlpha(colors.primary, '66')}`
                      : '1px solid rgba(255,255,255,0.09)',
                    opacity: a.unlocked ? 1 : 0.75,
                  }}
                >
                  <span aria-hidden="true">{a.unlocked ? a.icon : '🔒'}</span>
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
