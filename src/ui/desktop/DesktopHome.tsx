/**
 * DesktopHome.tsx — домашний «Пульт» Windows-десктопа (Electron).
 *
 * Сводка дня: приветствие, шесть ключевых показателей (count-up), напоминания,
 * недельный график калорий со спарклайном, последняя тренировка, контроль
 * рисков и быстрые действия. Данные — read-only снапшот loadDesktopHomeData();
 * при ошибке загрузки показывается DesktopErrorState с повтором (retry).
 * Обновление: фокус окна, смена профиля и раз в 60 секунд. Тексты RU/EN.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { loadDesktopHomeData, type DesktopHomeData } from '../../core/desktop-home-data';
import {
  hiddenWidgets,
  loadHomeLayout,
  moveWidget,
  resetHomeLayout,
  saveHomeLayout,
  toggleWidget,
  visibleWidgets,
  type HomeLayout,
  type HomeWidgetId,
} from '../../core/desktop-home-layout';
import { useProfileRefresh } from '../../core/profile-manager';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';
import { DesktopCard } from './DesktopCard';
import { DesktopErrorState } from './DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';
import { DesktopSparkline } from './DesktopSparkline';
import { DesktopTodayDial } from './DesktopTodayDial';
import { useCountUp } from './useCountUp';
import {
  RU_DAYS,
  RU_ENTRIES,
  RU_MINUTES,
  RU_SYMPTOMS,
  RU_TRAININGS,
  RU_WARNINGS,
  ruCount,
  ruForm,
} from '../../engines/ru-plural';

export interface DesktopHomeProps {
  onNavigate: (screen: string) => void;
}

const GREETINGS: Record<DesktopHomeData['greetingKey'], { ru: string; en: string }> = {
  morning: { ru: 'Доброе утро', en: 'Good morning' },
  day: { ru: 'Добрый день', en: 'Good afternoon' },
  evening: { ru: 'Добрый вечер', en: 'Good evening' },
  night: { ru: 'Доброй ночи', en: 'Good night' },
};

const QUICK_ACTIONS: ReadonlyArray<{
  target: string;
  labelRu: string;
  labelEn: string;
  hintRu: string;
  hintEn: string;
  icon: DesktopIconName;
}> = [
  {
    target: 'add-meal',
    labelRu: 'Приём пищи',
    labelEn: 'Add meal',
    hintRu: 'Добавить еду в дневник',
    hintEn: 'Add food to the diary',
    icon: 'meal',
  },
  {
    target: 'profile-diary-weight',
    labelRu: 'Вес',
    labelEn: 'Weight',
    hintRu: 'Записать взвешивание',
    hintEn: 'Log a weigh-in',
    icon: 'weight',
  },
  {
    target: 'profile-diary-bp',
    labelRu: 'Давление',
    labelEn: 'Blood pressure',
    hintRu: 'Пульс и давление',
    hintEn: 'Pulse and blood pressure',
    icon: 'pressure',
  },
  {
    target: 'profile-diary-sleep',
    labelRu: 'Сон',
    labelEn: 'Sleep',
    hintRu: 'Часы и качество сна',
    hintEn: 'Sleep hours and quality',
    icon: 'sleep',
  },
  {
    target: 'training',
    labelRu: 'Тренировка',
    labelEn: 'Workout',
    hintRu: 'План и журнал подходов',
    hintEn: 'Plan and set log',
    icon: 'training',
  },
  {
    target: 'labs',
    labelRu: 'Анализы',
    labelEn: 'Labs',
    hintRu: 'Биомаркеры и нормы',
    hintEn: 'Biomarkers and reference ranges',
    icon: 'labs',
  },
  {
    target: 'notes',
    labelRu: 'Заметка',
    labelEn: 'Note',
    hintRu: 'Мысль или напоминание',
    hintEn: 'Thought or reminder',
    icon: 'notes',
  },
  {
    target: 'coach',
    labelRu: 'AI-коуч',
    labelEn: 'AI Coach',
    hintRu: 'Вопрос по плану и восстановлению',
    hintEn: 'Question about plan and recovery',
    icon: 'coach',
  },
];

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Конечное неотрицательное число; мусор/NaN/минус → 0. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Максимум по массиву чисел; не-массив и мусор → 0. */
function maxOf(values: unknown): number {
  if (!Array.isArray(values)) return 0;
  return values.reduce<number>((max, value) => Math.max(max, num(value)), 0);
}

/** Честная доля 0..100 от реальных данных; нулевой делитель → 0. */
function sharePct(part: number, total: number): number {
  if (!(total > 0)) return 0;
  return clamp(Math.round((part / total) * 100), 0, 100);
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function localeTag(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'ru-RU';
}

/** Английское согласование числительного: 1 day / 2 days. */
function enNoun(n: number, one: string, many: string): string {
  const abs = Math.abs(Math.trunc(Number.isFinite(n) ? n : 0));
  return abs === 1 ? one : many;
}

function enCount(n: number, one: string, many: string): string {
  return `${n} ${enNoun(n, one, many)}`;
}

const WIDGET_TITLES: Record<HomeWidgetId, { ru: string; en: string }> = {
  reminders: { ru: 'Напоминания', en: 'Reminders' },
  week: { ru: 'Питание за 7 дней', en: 'Nutrition · 7 days' },
  quick: { ru: 'Быстрые действия', en: 'Quick actions' },
  last: { ru: 'Последняя тренировка', en: 'Last workout' },
  control: { ru: 'Контроль', en: 'Control' },
  weeklyReview: { ru: 'Итоги недели', en: 'Weekly review' },
  insights: { ru: 'Инсайты', en: 'Insights' },
};

interface DialGoalsInput {
  kcal?: number;
  protein?: number;
  water?: number;
  workouts?: number;
}

/**
 * Цели дня для Today Dial: только если они реально есть в снимке
 * (положительные конечные числа). Иначе undefined — сегменты честно пустые.
 */
function readDialGoals(data: DesktopHomeData): DialGoalsInput | undefined {
  const raw = (data as DesktopHomeData & { goals?: unknown }).goals;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const goals: DialGoalsInput = {};
  let hasAny = false;
  for (const key of ['kcal', 'protein', 'water', 'workouts'] as const) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      goals[key] = value;
      hasAny = true;
    }
  }
  return hasAny ? goals : undefined;
}

interface InsightInput {
  locale: Locale;
  tag: string;
  kcal: number;
  protein: number;
  waterMl: number;
  sessions: number;
  adherence: number;
  activeSymptoms: number;
  drugWarnings: number;
  streakDays: number;
  trainedToday: boolean;
}

const MAX_INSIGHTS = 4;

/**
 * 2–4 нейтральных факта-наблюдения строго из чисел снимка (без рекомендаций и
 * диагнозов). Совсем нет данных — пустой список (карточка не рисуется).
 */
function buildInsights(input: InsightInput): string[] {
  const { locale, tag } = input;
  const kcal = Math.round(num(input.kcal));
  const protein = Math.round(num(input.protein));
  const water = Math.round(num(input.waterMl));
  const facts: string[] = [];

  if (input.sessions > 0 || input.trainedToday) {
    facts.push(pick(locale, `Тренировок на неделе: ${input.sessions}`, `Workouts this week: ${input.sessions}`));
  }
  if (kcal > 0) {
    const kcalText = kcal.toLocaleString(tag);
    facts.push(pick(locale, `Калории сегодня: ${kcalText} ккал`, `Calories today: ${kcalText} kcal`));
  }
  if (kcal > 0 || protein > 0) {
    const proteinText = protein.toLocaleString(tag);
    facts.push(pick(locale, `Белок сегодня: ${proteinText} г`, `Protein today: ${proteinText} g`));
  }
  if (input.adherence > 0) {
    facts.push(pick(locale, `Приверженность за 7 дней: ${input.adherence}%`, `7-day adherence: ${input.adherence}%`));
  }
  if (water > 0) {
    const waterText = water.toLocaleString(tag);
    facts.push(pick(locale, `Вода сегодня: ${waterText} мл`, `Water today: ${waterText} mL`));
  }
  if (input.activeSymptoms > 0) {
    facts.push(
      pick(locale, `Симптомов сейчас: ${input.activeSymptoms}`, `Active symptoms now: ${input.activeSymptoms}`),
    );
  }
  if (input.drugWarnings > 0) {
    facts.push(
      pick(
        locale,
        `Предупреждений взаимодействий: ${input.drugWarnings}`,
        `Interaction warnings: ${input.drugWarnings}`,
      ),
    );
  }
  if (input.streakDays > 0) {
    facts.push(
      pick(
        locale,
        `Дней с питанием подряд: ${input.streakDays}`,
        `Nutrition streak: ${enCount(input.streakDays, 'day', 'days')}`,
      ),
    );
  }
  return facts.slice(0, MAX_INSIGHTS);
}

/** Локальная дата `YYYY-MM-DD` без сдвига часового пояса; невалидная → null. */
function parseIsoLocal(iso: unknown): Date | null {
  if (typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

function formatHeaderDate(iso: string, locale: Locale): string {
  const date = parseIsoLocal(iso) ?? new Date();
  return capitalize(date.toLocaleDateString(localeTag(locale), { weekday: 'short', day: 'numeric', month: 'long' }));
}

function formatShortDate(iso: string, locale: Locale): string {
  const date = parseIsoLocal(iso);
  if (!date) return '—';
  return date.toLocaleDateString(localeTag(locale), { day: 'numeric', month: 'short' });
}

/** Безопасный пустой снимок: честные нули, пустые списки, без выдуманных целей. */
function emptySnapshot(): DesktopHomeData {
  const now = new Date();
  const date = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const hour = now.getHours();
  const greetingKey: DesktopHomeData['greetingKey'] =
    hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'day' : hour < 22 ? 'evening' : 'night';
  return {
    date,
    greetingKey,
    name: '',
    macros: { date, kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 0, entries: 0 },
    workout: { weekSessions: 0, weekVolumeKg: 0, trainedToday: false, lastSession: null },
    reminders: [],
    alerts: { activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 },
    streakDays: 0,
    weekKcal: [0, 0, 0, 0, 0, 0, 0],
    weekProtein: [0, 0, 0, 0, 0, 0, 0],
  };
}

interface HomeLoadState {
  data: DesktopHomeData;
  error: boolean;
}

/** Загрузка снимка без исключений: сбой → пустой снимок + флаг ошибки для retry. */
function safeLoad(): HomeLoadState {
  try {
    return { data: loadDesktopHomeData(), error: false };
  } catch {
    return { data: emptySnapshot(), error: true };
  }
}

type KpiTone = 'accent' | 'info' | 'ok' | 'warn';

interface KpiProps {
  id: string;
  label: string;
  value: string;
  unit: string;
  sub: string;
  /** Без пробела между числом и единицей (для «%»). */
  tight?: boolean;
  tone: KpiTone;
  icon: DesktopIconName;
  /** Честная доля 0..100 для шкалы; undefined — шкала не рисуется. */
  meterPct?: number;
}

const Kpi: React.FC<KpiProps> = ({ id, label, value, unit, sub, tight = false, tone, icon, meterPct }) => (
  <article className="d-kpi" data-kpi={id} data-tone={tone}>
    <div className="d-kpi-top">
      <span className="d-kpi-label">{label}</span>
      <span className="d-kpi-icon" aria-hidden="true">
        <DesktopIcon name={icon} size={16} />
      </span>
    </div>
    <div className="d-kpi-value">
      <span className="d-num">{value}</span>
      {tight ? null : ' '}
      <span className="d-kpi-unit">{unit}</span>
    </div>
    {meterPct === undefined ? null : (
      <div className="d-kpi-meter" aria-hidden="true">
        <span className="d-kpi-meter-fill" style={{ width: `${meterPct}%` }} />
      </div>
    )}
    <div className="d-kpi-sub">{sub}</div>
  </article>
);

interface WeekBar {
  key: string;
  label: string;
  pct: number;
  title: string;
}

function buildWeekBars(
  todayIso: string,
  weekKcal: unknown,
  locale: Locale,
): { bars: WeekBar[]; maxKcal: number; totalKcal: number } {
  const today = parseIsoLocal(todayIso) ?? new Date();
  const tag = localeTag(locale);
  const kcalUnit = pick(locale, 'ккал', 'kcal');
  const values: number[] = [];
  for (let i = 0; i < 7; i++) {
    values.push(Array.isArray(weekKcal) ? num(weekKcal[i]) : 0);
  }
  const maxKcal = values.reduce((max, value) => (value > max ? value : max), 0);
  const totalKcal = values.reduce((sum, value) => sum + value, 0);
  const bars = values.map((kcal, index) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - index));
    const weekday = capitalize(day.toLocaleDateString(tag, { weekday: 'short' }));
    const shortDate = day.toLocaleDateString(tag, { day: 'numeric', month: 'short' });
    const pct = maxKcal > 0 && kcal > 0 ? Math.max(4, Math.round((kcal / maxKcal) * 100)) : 0;
    return {
      key: `${day.getFullYear()}-${pad2(day.getMonth() + 1)}-${pad2(day.getDate())}`,
      label: weekday,
      pct,
      title: `${weekday}, ${shortDate}: ${Math.round(kcal)} ${kcalUnit}`,
    };
  });
  return { bars, maxKcal, totalKcal };
}

export const DesktopHome: React.FC<DesktopHomeProps> = ({ onNavigate }) => {
  const locale = useLocale();
  const tag = localeTag(locale);
  const [loadState, setLoadState] = useState<HomeLoadState>(() => safeLoad());
  const [layout, setLayout] = useState<HomeLayout>(() => loadHomeLayout());
  const [editing, setEditing] = useState(false);
  const profile = useProfileRefresh();
  const firstProfileRef = useRef(profile);

  const refresh = useCallback(() => {
    setLoadState(safeLoad());
  }, []);

  useEffect(() => {
    if (firstProfileRef.current === profile) return;
    firstProfileRef.current = profile;
    refresh();
  }, [profile, refresh]);

  useEffect(() => {
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const { data, error } = loadState;
  const macros = data.macros;
  const workout = data.workout;
  const alerts = data.alerts;

  const kcalTarget = Math.round(num(macros.kcal));
  const proteinTarget = Math.round(num(macros.protein));
  const fat = Math.round(num(macros.fat));
  const carbs = Math.round(num(macros.carbs));
  const entries = Math.round(num(macros.entries));
  const waterMl = num(macros.waterMl);
  const waterInLiters = waterMl >= 1000;
  const sessions = Math.round(num(workout.weekSessions));
  const adherence = Math.round(num(alerts.adherence7d));
  const activeSymptoms = Math.round(num(alerts.activeSymptoms));

  const kcalAnim = useCountUp(kcalTarget);
  const proteinAnim = useCountUp(proteinTarget);
  const waterAnim = useCountUp(waterMl);
  const sessionsAnim = useCountUp(sessions);
  const adherenceAnim = useCountUp(adherence);
  const symptomsAnim = useCountUp(activeSymptoms);

  const kcalValue = String(Math.round(kcalAnim));
  const proteinValue = String(Math.round(proteinAnim));
  const waterValue = waterInLiters
    ? (waterAnim / 1000).toLocaleString(tag, { maximumFractionDigits: 1 })
    : String(Math.round(waterAnim));
  const waterUnit = waterInLiters ? pick(locale, 'л', 'L') : pick(locale, 'мл', 'mL');
  const sessionsValue = String(Math.round(sessionsAnim));
  const adherenceValue = String(Math.round(adherenceAnim));
  const symptomsValue = String(Math.round(symptomsAnim));
  const sessionsShown = Math.round(sessionsAnim);
  const symptomsShown = Math.round(symptomsAnim);
  const workoutsUnit = pick(locale, ruForm(sessionsShown, RU_TRAININGS), enNoun(sessionsShown, 'workout', 'workouts'));
  const symptomsUnit = pick(locale, ruForm(symptomsShown, RU_SYMPTOMS), enNoun(symptomsShown, 'symptom', 'symptoms'));

  const weekVolume = Math.round(num(workout.weekVolumeKg)).toLocaleString(tag);
  const trainedToday = workout.trainedToday === true;
  const streakDays = Math.round(num(data.streakDays));
  const drugWarnings = Math.round(num(alerts.drugWarnings));
  const drugHigh = Math.round(num(alerts.drugHigh));

  const reminders = Array.isArray(data.reminders) ? data.reminders : [];
  const { bars: weekBars, maxKcal, totalKcal } = buildWeekBars(data.date, data.weekKcal, locale);
  const hasWeekData = maxKcal > 0;
  const avgKcal = Math.round(totalKcal / 7).toLocaleString(tag);
  const peakKcal = Math.round(maxKcal).toLocaleString(tag);

  const kcalPct = sharePct(num(macros.kcal), maxOf(data.weekKcal));
  const proteinPct = sharePct(num(macros.protein), maxOf(data.weekProtein));
  const workoutsPct = sharePct(sessions, 7);
  const adherencePct = clamp(adherence, 0, 100);
  const symptomsTone: KpiTone = activeSymptoms > 0 ? 'warn' : 'ok';

  const lastSession = workout.lastSession && typeof workout.lastSession === 'object' ? workout.lastSession : null;
  const lastDateIso = lastSession && typeof lastSession.date === 'string' ? lastSession.date : '';
  const lastFocus =
    lastSession && typeof lastSession.focus === 'string' && lastSession.focus.trim()
      ? lastSession.focus.trim()
      : pick(locale, 'Тренировка', 'Workout');
  const lastVolume = lastSession ? Math.round(num(lastSession.totalVolume)).toLocaleString(tag) : '0';
  const lastMinutes = lastSession ? Math.round(num(lastSession.durationMin)) : 0;

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const greetingEntry = GREETINGS[data.greetingKey] ?? GREETINGS.morning;
  const greeting = pick(locale, greetingEntry.ru, greetingEntry.en);
  const greetingFallback = pick(locale, 'атлет', 'athlete');
  const kilograms = pick(locale, 'кг', 'kg');
  const grams = pick(locale, 'г', 'g');
  const kcalUnit = pick(locale, 'ккал', 'kcal');

  const dialGoals = readDialGoals(data);
  const insights = buildInsights({
    locale,
    tag,
    kcal: macros.kcal,
    protein: macros.protein,
    waterMl,
    sessions,
    adherence,
    activeSymptoms,
    drugWarnings,
    streakDays,
    trainedToday,
  });

  const weeklyHasData = sessions > 0 || maxKcal > 0 || num(workout.weekVolumeKg) > 0 || adherence > 0;
  const weeklyRows: Array<{ key: string; label: string; value: string }> = weeklyHasData
    ? [
        { key: 'sessions', label: pick(locale, 'Тренировок за неделю', 'Workouts this week'), value: String(sessions) },
        { key: 'volume', label: pick(locale, 'Объём за неделю', 'Weekly volume'), value: `${weekVolume} ${kilograms}` },
        {
          key: 'avgKcal',
          label: pick(locale, 'Среднее ккал в день', 'Average kcal per day'),
          value: `${avgKcal} ${kcalUnit}`,
        },
        {
          key: 'adherence',
          label: pick(locale, 'Приверженность за 7 дней', '7-day adherence'),
          value: `${adherence}%`,
        },
      ]
    : [];

  const applyLayout = (next: HomeLayout) => {
    setLayout(saveHomeLayout(next));
  };
  const handleMoveWidget = (id: HomeWidgetId, dir: -1 | 1) => {
    applyLayout(moveWidget(layout, id, dir));
  };
  const handleToggleWidget = (id: HomeWidgetId) => {
    applyLayout(toggleWidget(layout, id));
  };
  const handleResetLayout = () => {
    applyLayout(resetHomeLayout());
  };

  const visibleIds = visibleWidgets(layout);
  const hiddenIds = hiddenWidgets(layout);
  const shownWidgets = visibleIds.filter((id) => id !== 'insights' || insights.length > 0);
  const isShown = (id: HomeWidgetId): boolean => shownWidgets.includes(id);
  const widgetOrder = (id: HomeWidgetId): number => shownWidgets.indexOf(id);

  const renderTools = (id: HomeWidgetId): React.ReactNode => {
    if (!editing) return null;
    const title = pick(locale, WIDGET_TITLES[id].ru, WIDGET_TITLES[id].en);
    const moveEarlier = pick(locale, 'Переместить вперёд', 'Move earlier');
    const moveLater = pick(locale, 'Переместить назад', 'Move later');
    const hideLabel = pick(locale, 'Скрыть', 'Hide');
    const index = widgetOrder(id);
    return (
      <div
        className="d-widget-tools"
        role="group"
        aria-label={pick(locale, `Настройка виджета: ${title}`, `Widget settings: ${title}`)}
      >
        <button
          type="button"
          className="d-widget-tool"
          aria-label={moveEarlier}
          title={moveEarlier}
          disabled={index <= 0}
          onClick={() => handleMoveWidget(id, -1)}
        >
          <span aria-hidden="true">↑</span>
        </button>
        <button
          type="button"
          className="d-widget-tool"
          aria-label={moveLater}
          title={moveLater}
          disabled={index >= shownWidgets.length - 1}
          onClick={() => handleMoveWidget(id, 1)}
        >
          <span aria-hidden="true">↓</span>
        </button>
        <button
          type="button"
          className="d-widget-tool"
          aria-label={hideLabel}
          title={hideLabel}
          disabled={visibleIds.length <= 1}
          onClick={() => handleToggleWidget(id)}
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
    );
  };

  return (
    <div className="d-home" data-desktop="home">
      <header className="d-home-head">
        <div className="d-home-head-text">
          <div className="d-home-eyebrow">
            {pick(locale, 'ПУЛЬТ', 'DASHBOARD')} · {formatHeaderDate(data.date, locale)}
          </div>
          <h1 className="d-home-title">
            {greeting}, {name || greetingFallback}
          </h1>
          <p className="d-home-sub">
            {pick(
              locale,
              'Короткая сводка дня: питание, тренировки, напоминания и контроль.',
              'A quick daily summary: nutrition, workouts, reminders, and control.',
            )}
          </p>
          {error ? null : (
            <div className="d-home-status" role="group" aria-label={pick(locale, 'Сводка дня', 'Daily summary')}>
              <span className="d-chip">
                {pick(
                  locale,
                  `Серия: ${ruCount(streakDays, RU_DAYS)}`,
                  `Streak: ${enCount(streakDays, 'day', 'days')}`,
                )}
              </span>
              <span className="d-chip">
                {pick(locale, `Приверженность: ${adherence}%`, `Adherence: ${adherence}%`)}
              </span>
              <span className="d-chip">
                {pick(locale, `Тренировок на неделе: ${sessions}`, `Workouts this week: ${sessions}`)}
              </span>
              <span className="d-chip">
                {pick(locale, `Объём недели: ${weekVolume} кг`, `Weekly volume: ${weekVolume} kg`)}
              </span>
            </div>
          )}
        </div>
        <div className="d-home-hero">
          <DesktopTodayDial
            kcal={macros.kcal}
            protein={macros.protein}
            water={waterMl}
            workouts={sessions}
            adherence={adherence}
            goals={dialGoals}
            locale={locale}
          />
        </div>
        <div className="d-home-head-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => onNavigate('add-meal')}>
            {pick(locale, '+ Записать приём пищи', '+ Log a meal')}
          </button>
          <button type="button" className="d-btn" onClick={() => onNavigate('training')}>
            {pick(locale, 'Тренировка', 'Workout')}
          </button>
          <button type="button" className="d-btn" onClick={() => onNavigate('labs')}>
            {pick(locale, 'Анализы', 'Labs')}
          </button>
        </div>
      </header>

      {error ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить «Пульт»', 'Could not load the dashboard')}
          text={pick(
            locale,
            'Сводка дня не прочитана из хранилища. Повторите попытку.',
            'Today’s summary could not be read from storage. Please try again.',
          )}
          onRetry={refresh}
          retryLabel={pick(locale, 'Повторить', 'Retry')}
        />
      ) : (
        <>
          <section className="d-home-kpis" aria-label={pick(locale, 'Ключевые показатели', 'Key metrics')}>
            <Kpi
              id="kcal"
              label={pick(locale, 'Калории', 'Calories')}
              value={kcalValue}
              unit={kcalUnit}
              sub={pick(locale, ruCount(entries, RU_ENTRIES), enCount(entries, 'entry', 'entries'))}
              tone="accent"
              icon="meal"
              meterPct={kcalPct}
            />
            <Kpi
              id="protein"
              label={pick(locale, 'Белок', 'Protein')}
              value={proteinValue}
              unit={grams}
              sub={pick(locale, `Жиры ${fat} г · Углеводы ${carbs} г`, `Fat ${fat} g · Carbs ${carbs} g`)}
              tone="info"
              icon="supplements"
              meterPct={proteinPct}
            />
            <Kpi
              id="water"
              label={pick(locale, 'Вода', 'Water')}
              value={waterValue}
              unit={waterUnit}
              sub={pick(locale, 'за сегодня', 'today')}
              tone="info"
              icon="cardio"
            />
            <Kpi
              id="workouts"
              label={pick(locale, 'Тренировки', 'Workouts')}
              value={sessionsValue}
              unit={workoutsUnit}
              sub={pick(
                locale,
                `Объём: ${weekVolume} кг${trainedToday ? ' · сегодня тренировка' : ''}`,
                `Volume: ${weekVolume} kg${trainedToday ? ' · trained today' : ''}`,
              )}
              tone="accent"
              icon="training"
              meterPct={workoutsPct}
            />
            <Kpi
              id="adherence"
              label={pick(locale, 'Приверженность', 'Adherence')}
              value={adherenceValue}
              unit="%"
              sub={pick(locale, 'за 7 дней', 'over 7 days')}
              tight
              tone="ok"
              icon="check"
              meterPct={adherencePct}
            />
            <Kpi
              id="symptoms"
              label={pick(locale, 'Симптомы', 'Symptoms')}
              value={symptomsValue}
              unit={symptomsUnit}
              sub={pick(locale, 'сейчас', 'now')}
              tone={symptomsTone}
              icon="symptoms"
            />
          </section>

          <div className="d-home-grid-head">
            <button
              type="button"
              className="d-btn d-btn-ghost d-home-edit-toggle"
              aria-pressed={editing}
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? pick(locale, 'Готово', 'Done') : pick(locale, 'Настроить', 'Customize')}
            </button>
          </div>

          <div className="d-home-grid">
            {isShown('reminders') ? (
              <DesktopCard
                className="d-home-reminders"
                style={{ order: widgetOrder('reminders') }}
                data-widget="reminders"
              >
                {renderTools('reminders')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="calendar" size={16} />
                  </span>
                  <h2>{pick(locale, 'Напоминания на сегодня', 'Today’s reminders')}</h2>
                  <button type="button" className="d-btn d-btn-ghost" onClick={() => onNavigate('notifications')}>
                    {pick(locale, 'Настроить', 'Configure')}
                  </button>
                </div>
                {reminders.length > 0 ? (
                  <ul className="d-reminder-list">
                    {reminders.map((reminder, index) => {
                      const time = typeof reminder?.time === 'string' ? reminder.time : '';
                      const title =
                        typeof reminder?.title === 'string' && reminder.title
                          ? reminder.title
                          : pick(locale, 'Напоминание', 'Reminder');
                      const kind = typeof reminder?.kind === 'string' ? reminder.kind : 'other';
                      return (
                        <li className="d-reminder-row" key={`${kind}-${time}-${index}`}>
                          <time className="d-reminder-time d-num" dateTime={time || undefined}>
                            {time || '—'}
                          </time>
                          <span className="d-reminder-title">{title}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="d-empty">
                    <span className="d-empty-icon" aria-hidden="true">
                      <DesktopIcon name="calendar" size={20} />
                    </span>
                    <span className="d-empty-text">
                      {pick(locale, 'Напоминаний на сегодня нет', 'No reminders for today')}
                    </span>
                  </div>
                )}
              </DesktopCard>
            ) : null}

            {isShown('week') ? (
              <DesktopCard className="d-home-week" style={{ order: widgetOrder('week') }} data-widget="week">
                {renderTools('week')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="nutrition" size={16} />
                  </span>
                  <h2>{pick(locale, 'Питание за 7 дней', 'Nutrition · 7 days')}</h2>
                </div>
                {hasWeekData ? (
                  <>
                    <div className="d-week-stats">
                      <div className="d-week-stat">
                        {pick(locale, 'Среднее за 7 дней: ', '7-day average: ')}
                        <span className="d-num">{avgKcal}</span>
                        {pick(locale, ' ккал', ' kcal')}
                      </div>
                      <div className="d-week-stat">
                        {pick(locale, 'Пик: ', 'Peak: ')}
                        <span className="d-num">{peakKcal}</span>
                        {pick(locale, ' ккал', ' kcal')}
                      </div>
                      <div className="d-week-stat">
                        {pick(locale, 'Белок сегодня: ', 'Protein today: ')}
                        <span className="d-num">{proteinTarget}</span> {grams}
                      </div>
                    </div>
                    <div
                      className="d-week-bars"
                      role="img"
                      aria-label={pick(
                        locale,
                        `Калории за 7 дней, максимум ${Math.round(maxKcal)} ккал`,
                        `Calories over 7 days, max ${Math.round(maxKcal)} kcal`,
                      )}
                    >
                      {weekBars.map((bar) => (
                        <div className="d-week-bar-col" key={bar.key}>
                          <div className="d-week-bar" style={{ height: `${bar.pct}%` }} title={bar.title} />
                          <span className="d-week-day">{bar.label}</span>
                        </div>
                      ))}
                    </div>
                    <div className="d-week-spark" style={{ maxWidth: 180 }}>
                      <DesktopSparkline
                        values={weekBars.map((bar) => bar.pct)}
                        ariaLabel={pick(locale, 'Динамика калорий за 7 дней', '7-day calorie trend')}
                      />
                    </div>
                  </>
                ) : (
                  <div className="d-empty">
                    <span className="d-empty-icon" aria-hidden="true">
                      <DesktopIcon name="nutrition" size={20} />
                    </span>
                    <span className="d-empty-text">
                      {pick(locale, 'За 7 дней нет записей питания', 'No nutrition entries in the last 7 days')}
                    </span>
                  </div>
                )}
                <div className="d-week-foot">
                  <span className="d-week-protein">
                    {pick(locale, 'Белок за сегодня: ', 'Protein today: ')}
                    <span className="d-num">{proteinTarget}</span> {grams}
                  </span>
                  {hasWeekData ? null : (
                    <button type="button" className="d-btn d-btn-primary" onClick={() => onNavigate('add-meal')}>
                      {pick(locale, 'Записать приём пищи', 'Log a meal')}
                    </button>
                  )}
                </div>
              </DesktopCard>
            ) : null}

            {isShown('last') ? (
              <DesktopCard className="d-home-last" style={{ order: widgetOrder('last') }} data-widget="last">
                {renderTools('last')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="training" size={16} />
                  </span>
                  <h2>{pick(locale, 'Последняя тренировка', 'Last workout')}</h2>
                </div>
                {lastSession ? (
                  <div className="d-last-session">
                    <div className="d-last-focus">{lastFocus}</div>
                    <div className="d-last-meta">
                      <time className="d-last-date" dateTime={lastDateIso || undefined}>
                        {formatShortDate(lastDateIso, locale)}
                      </time>
                      <span className="d-last-volume">
                        <span className="d-num">{lastVolume}</span> {kilograms} ·{' '}
                        <span className="d-num">{lastMinutes}</span>{' '}
                        {pick(locale, ruForm(lastMinutes, RU_MINUTES), enNoun(lastMinutes, 'minute', 'minutes'))}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="d-empty">
                    <span className="d-empty-icon" aria-hidden="true">
                      <DesktopIcon name="training" size={20} />
                    </span>
                    <span className="d-empty-text">{pick(locale, 'Тренировок пока нет', 'No workouts yet')}</span>
                  </div>
                )}
                <div className="d-card-actions">
                  {lastSession ? null : (
                    <button type="button" className="d-btn d-btn-primary" onClick={() => onNavigate('training')}>
                      {pick(locale, 'Открыть тренировки', 'Open workouts')}
                    </button>
                  )}
                  <button type="button" className="d-btn d-btn-ghost" onClick={() => onNavigate('workout-log')}>
                    {pick(locale, 'Дневник тренировок', 'Workout diary')}
                  </button>
                </div>
              </DesktopCard>
            ) : null}

            {isShown('control') ? (
              <DesktopCard className="d-home-control" style={{ order: widgetOrder('control') }} data-widget="control">
                {renderTools('control')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="health" size={16} />
                  </span>
                  <h2>{pick(locale, 'Контроль', 'Control')}</h2>
                </div>
                <dl className="d-control-list">
                  <div className="d-control-row">
                    <dt>{pick(locale, 'Активные симптомы', 'Active symptoms')}</dt>
                    <dd>
                      <span className="d-num">{activeSymptoms}</span>{' '}
                      {pick(locale, ruForm(activeSymptoms, RU_SYMPTOMS), enNoun(activeSymptoms, 'symptom', 'symptoms'))}
                    </dd>
                  </div>
                  <div className="d-control-row">
                    <dt>{pick(locale, 'Приверженность за 7 дней', '7-day adherence')}</dt>
                    <dd>
                      <span className="d-num">{adherence}</span>%
                    </dd>
                  </div>
                  <div className="d-control-row">
                    <dt>{pick(locale, 'Серия дней с питанием', 'Nutrition streak')}</dt>
                    <dd>
                      <span className="d-num">{streakDays}</span>{' '}
                      {pick(locale, ruForm(streakDays, RU_DAYS), enNoun(streakDays, 'day', 'days'))}
                    </dd>
                  </div>
                  <div className="d-control-row">
                    <dt>{pick(locale, 'Предупреждения взаимодействий', 'Interaction warnings')}</dt>
                    <dd>
                      <span className="d-num">{drugWarnings}</span>{' '}
                      {pick(locale, ruForm(drugWarnings, RU_WARNINGS), enNoun(drugWarnings, 'warning', 'warnings'))}
                    </dd>
                  </div>
                </dl>
                <div className="d-control-meter" aria-hidden="true">
                  <span className="d-control-meter-fill" style={{ width: `${adherencePct}%` }} />
                </div>
                {drugHigh > 0 ? (
                  <div className="d-control-risk">
                    <div className="d-warn" role="alert">
                      {pick(locale, `Высокий риск: ${drugHigh}`, `High risk: ${drugHigh}`)}
                    </div>
                    <button type="button" className="d-btn d-btn-danger" onClick={() => onNavigate('risks')}>
                      {pick(locale, 'Открыть риски', 'Open risks')}
                    </button>
                  </div>
                ) : null}
              </DesktopCard>
            ) : null}

            {isShown('quick') ? (
              <DesktopCard className="d-home-quick" style={{ order: widgetOrder('quick') }} data-widget="quick">
                {renderTools('quick')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="plus" size={16} />
                  </span>
                  <h2>{pick(locale, 'Быстрые действия', 'Quick actions')}</h2>
                </div>
                <div className="d-quick-grid">
                  {QUICK_ACTIONS.map((action) => (
                    <button
                      key={action.target}
                      type="button"
                      className="d-quick-btn"
                      data-quick={action.target}
                      onClick={() => onNavigate(action.target)}
                    >
                      <span className="d-quick-icon" aria-hidden="true">
                        <DesktopIcon name={action.icon} size={16} />
                      </span>
                      <span className="d-quick-text">
                        <span className="d-quick-label">{pick(locale, action.labelRu, action.labelEn)}</span>
                        <span className="d-quick-hint">{pick(locale, action.hintRu, action.hintEn)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </DesktopCard>
            ) : null}

            {isShown('weeklyReview') ? (
              <DesktopCard
                tier="summary"
                className="d-home-weeklyReview"
                style={{ order: widgetOrder('weeklyReview') }}
                data-widget="weeklyReview"
              >
                {renderTools('weeklyReview')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="reports" size={16} />
                  </span>
                  <h2>{pick(locale, 'Итоги недели', 'Weekly review')}</h2>
                </div>
                {weeklyRows.length > 0 ? (
                  <div className="d-weekly-list">
                    {weeklyRows.map((row) => (
                      <div className="d-weekly-row" key={row.key} data-row={row.key}>
                        <span className="d-weekly-label">{row.label}</span>
                        <span className="d-weekly-value d-num">{row.value}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="d-empty">
                    <span className="d-empty-icon" aria-hidden="true">
                      <DesktopIcon name="reports" size={20} />
                    </span>
                    <span className="d-empty-text">
                      {pick(locale, 'Пока нет данных за неделю', 'No weekly data yet')}
                    </span>
                  </div>
                )}
              </DesktopCard>
            ) : null}

            {isShown('insights') && insights.length > 0 ? (
              <DesktopCard
                className="d-home-insights"
                style={{ order: widgetOrder('insights') }}
                data-widget="insights"
              >
                {renderTools('insights')}
                <div className="d-card-head">
                  <span className="d-card-icon" aria-hidden="true">
                    <DesktopIcon name="plan" size={16} />
                  </span>
                  <h2>{pick(locale, 'Инсайты', 'Insights')}</h2>
                </div>
                <ul className="d-insight-list">
                  {insights.map((fact, index) => (
                    <li className="d-insight" key={`${index}-${fact}`}>
                      {fact}
                    </li>
                  ))}
                </ul>
              </DesktopCard>
            ) : null}
          </div>

          {editing || hiddenIds.length > 0 ? (
            <div className="d-home-hidden-row">
              {hiddenIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="d-btn d-btn-ghost d-home-hidden-chip"
                  onClick={() => handleToggleWidget(id)}
                >
                  {pick(locale, `Показать: ${WIDGET_TITLES[id].ru}`, `Show: ${WIDGET_TITLES[id].en}`)}
                </button>
              ))}
              <button type="button" className="d-btn d-btn-ghost" onClick={handleResetLayout}>
                {pick(locale, 'Сбросить раскладку', 'Reset layout')}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};

export default DesktopHome;
