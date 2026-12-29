/**
 * DesktopHome.tsx — домашний «Пульт» Windows-десктопа (Electron).
 *
 * Сводка дня: приветствие, шесть ключевых показателей, напоминания, недельный
 * график калорий, последняя тренировка, контроль рисков и быстрые действия.
 * Данные — read-only снапшот loadDesktopHomeData(); при ошибке загрузки
 * показывается честный пустой снимок. Обновление: фокус окна, смена профиля
 * и раз в 60 секунд.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { loadDesktopHomeData, type DesktopHomeData } from '../../core/desktop-home-data';
import { useProfileRefresh } from '../../core/profile-manager';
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

const GREETINGS: Record<DesktopHomeData['greetingKey'], string> = {
  morning: 'Доброе утро',
  day: 'Добрый день',
  evening: 'Добрый вечер',
  night: 'Доброй ночи',
};

const QUICK_ACTIONS: ReadonlyArray<{ target: string; label: string; hint: string }> = [
  { target: 'add-meal', label: 'Приём пищи', hint: 'Добавить еду в дневник' },
  { target: 'profile-diary-weight', label: 'Вес', hint: 'Записать взвешивание' },
  { target: 'profile-diary-bp', label: 'Давление', hint: 'Пульс и давление' },
  { target: 'profile-diary-sleep', label: 'Сон', hint: 'Часы и качество сна' },
  { target: 'training', label: 'Тренировка', hint: 'План и журнал подходов' },
  { target: 'labs', label: 'Анализы', hint: 'Биомаркеры и нормы' },
  { target: 'notes', label: 'Заметка', hint: 'Мысль или напоминание' },
  { target: 'coach', label: 'AI-коуч', hint: 'Вопрос по плану и восстановлению' },
];

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Конечное неотрицательное число; мусор/NaN/минус → 0. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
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

function formatHeaderDate(iso: string): string {
  const date = parseIsoLocal(iso) ?? new Date();
  return capitalize(date.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' }));
}

function formatShortDate(iso: string): string {
  const date = parseIsoLocal(iso);
  if (!date) return iso || '—';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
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

function safeLoad(): DesktopHomeData {
  try {
    return loadDesktopHomeData();
  } catch {
    return emptySnapshot();
  }
}

interface KpiProps {
  id: string;
  label: string;
  value: string;
  unit: string;
  sub: string;
  /** Без пробела между числом и единицей (для «%»). */
  tight?: boolean;
}

const Kpi: React.FC<KpiProps> = ({ id, label, value, unit, sub, tight = false }) => (
  <article className="d-kpi" data-kpi={id}>
    <div className="d-kpi-label">{label}</div>
    <div className="d-kpi-value">
      <span className="d-num">{value}</span>
      {tight ? null : ' '}
      <span className="d-kpi-unit">{unit}</span>
    </div>
    <div className="d-kpi-sub">{sub}</div>
  </article>
);

interface WeekBar {
  key: string;
  label: string;
  pct: number;
  title: string;
}

function buildWeekBars(todayIso: string, weekKcal: unknown): { bars: WeekBar[]; maxKcal: number } {
  const today = parseIsoLocal(todayIso) ?? new Date();
  const values: number[] = [];
  for (let i = 0; i < 7; i++) {
    values.push(Array.isArray(weekKcal) ? num(weekKcal[i]) : 0);
  }
  const maxKcal = values.reduce((max, value) => (value > max ? value : max), 0);
  const bars = values.map((kcal, index) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - index));
    const weekday = capitalize(day.toLocaleDateString('ru-RU', { weekday: 'short' }));
    const shortDate = day.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    const pct = maxKcal > 0 ? Math.max(4, Math.round((kcal / maxKcal) * 100)) : 0;
    return {
      key: `${day.getFullYear()}-${pad2(day.getMonth() + 1)}-${pad2(day.getDate())}`,
      label: weekday,
      pct,
      title: `${weekday}, ${shortDate}: ${Math.round(kcal)} ккал`,
    };
  });
  return { bars, maxKcal };
}

export const DesktopHome: React.FC<DesktopHomeProps> = ({ onNavigate }) => {
  const [data, setData] = useState<DesktopHomeData>(() => safeLoad());
  const profile = useProfileRefresh();
  const firstProfileRef = useRef(profile);

  const refresh = useCallback(() => {
    setData(safeLoad());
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

  const macros = data.macros;
  const workout = data.workout;
  const alerts = data.alerts;

  const kcalValue = String(Math.round(num(macros.kcal)));
  const protein = Math.round(num(macros.protein));
  const fat = Math.round(num(macros.fat));
  const carbs = Math.round(num(macros.carbs));
  const entries = Math.round(num(macros.entries));
  const waterMl = num(macros.waterMl);
  const waterValue =
    waterMl >= 1000
      ? (waterMl / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
      : String(Math.round(waterMl));
  const waterUnit = waterMl >= 1000 ? 'л' : 'мл';

  const sessions = Math.round(num(workout.weekSessions));
  const weekVolume = Math.round(num(workout.weekVolumeKg)).toLocaleString('ru-RU');
  const trainedToday = workout.trainedToday === true;

  const adherence = Math.round(num(alerts.adherence7d));
  const activeSymptoms = Math.round(num(alerts.activeSymptoms));
  const streakDays = Math.round(num(data.streakDays));
  const drugWarnings = Math.round(num(alerts.drugWarnings));
  const drugHigh = Math.round(num(alerts.drugHigh));

  const reminders = Array.isArray(data.reminders) ? data.reminders : [];
  const { bars: weekBars, maxKcal } = buildWeekBars(data.date, data.weekKcal);
  const hasWeekData = maxKcal > 0;

  const lastSession = workout.lastSession && typeof workout.lastSession === 'object' ? workout.lastSession : null;
  const lastDateIso = lastSession && typeof lastSession.date === 'string' ? lastSession.date : '';
  const lastFocus =
    lastSession && typeof lastSession.focus === 'string' && lastSession.focus.trim()
      ? lastSession.focus.trim()
      : 'Тренировка';
  const lastVolume = lastSession ? Math.round(num(lastSession.totalVolume)).toLocaleString('ru-RU') : '0';
  const lastMinutes = lastSession ? Math.round(num(lastSession.durationMin)) : 0;

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const greeting = GREETINGS[data.greetingKey] ?? GREETINGS.morning;

  return (
    <div className="d-home" data-desktop="home">
      <header className="d-home-head">
        <div className="d-home-head-text">
          <div className="d-home-eyebrow">ПУЛЬТ · {formatHeaderDate(data.date)}</div>
          <h1 className="d-home-title">
            {greeting}, {name || 'атлет'}
          </h1>
          <p className="d-home-sub">Короткая сводка дня: питание, тренировки, напоминания и контроль.</p>
        </div>
        <div className="d-home-head-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => onNavigate('add-meal')}>
            + Записать приём пищи
          </button>
          <button type="button" className="d-btn" onClick={() => onNavigate('training')}>
            Тренировка
          </button>
          <button type="button" className="d-btn" onClick={() => onNavigate('labs')}>
            Анализы
          </button>
        </div>
      </header>

      <section className="d-home-kpis" aria-label="Ключевые показатели">
        <Kpi id="kcal" label="Калории" value={kcalValue} unit="ккал" sub={ruCount(entries, RU_ENTRIES)} />
        <Kpi id="protein" label="Белок" value={String(protein)} unit="г" sub={`Жиры ${fat} г · Углеводы ${carbs} г`} />
        <Kpi id="water" label="Вода" value={waterValue} unit={waterUnit} sub="за сегодня" />
        <Kpi
          id="workouts"
          label="Тренировки"
          value={String(sessions)}
          unit={ruForm(sessions, RU_TRAININGS)}
          sub={`Объём: ${weekVolume} кг${trainedToday ? ' · сегодня тренировка' : ''}`}
        />
        <Kpi id="adherence" label="Приверженность" value={String(adherence)} unit="%" sub="за 7 дней" tight />
        <Kpi
          id="symptoms"
          label="Симптомы"
          value={String(activeSymptoms)}
          unit={ruForm(activeSymptoms, RU_SYMPTOMS)}
          sub="сейчас"
        />
      </section>

      <div className="d-home-grid">
        <section className="d-card d-home-reminders">
          <div className="d-card-head">
            <h2>Напоминания на сегодня</h2>
            <button type="button" className="d-btn d-btn-ghost" onClick={() => onNavigate('notifications')}>
              Настроить
            </button>
          </div>
          {reminders.length > 0 ? (
            <ul className="d-reminder-list">
              {reminders.map((reminder, index) => {
                const time = typeof reminder?.time === 'string' ? reminder.time : '';
                const title = typeof reminder?.title === 'string' && reminder.title ? reminder.title : 'Напоминание';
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
            <div className="d-empty">Напоминаний на сегодня нет</div>
          )}
        </section>

        <section className="d-card d-home-week">
          <div className="d-card-head">
            <h2>Питание за 7 дней</h2>
          </div>
          {hasWeekData ? (
            <div
              className="d-week-bars"
              role="img"
              aria-label={`Калории за 7 дней, максимум ${Math.round(maxKcal)} ккал`}
            >
              {weekBars.map((bar) => (
                <div className="d-week-bar-col" key={bar.key}>
                  <div className="d-week-bar" style={{ height: `${bar.pct}%` }} title={bar.title} />
                  <span className="d-week-day">{bar.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="d-empty">За 7 дней нет записей питания</div>
          )}
          <div className="d-week-foot">
            <span className="d-week-protein">
              Белок за сегодня: <span className="d-num">{protein}</span> г
            </span>
            {hasWeekData ? null : (
              <button type="button" className="d-btn d-btn-primary" onClick={() => onNavigate('add-meal')}>
                Записать приём пищи
              </button>
            )}
          </div>
        </section>

        <section className="d-card d-home-last">
          <div className="d-card-head">
            <h2>Последняя тренировка</h2>
          </div>
          {lastSession ? (
            <div className="d-last-session">
              <div className="d-last-focus">{lastFocus}</div>
              <div className="d-last-meta">
                <time className="d-last-date" dateTime={lastDateIso || undefined}>
                  {formatShortDate(lastDateIso)}
                </time>
                <span className="d-last-volume">
                  <span className="d-num">{lastVolume}</span> кг · <span className="d-num">{lastMinutes}</span>{' '}
                  {ruForm(lastMinutes, RU_MINUTES)}
                </span>
              </div>
            </div>
          ) : (
            <div className="d-empty">Тренировок пока нет</div>
          )}
          <div className="d-card-actions">
            {lastSession ? null : (
              <button type="button" className="d-btn d-btn-primary" onClick={() => onNavigate('training')}>
                Открыть тренировки
              </button>
            )}
            <button type="button" className="d-btn d-btn-ghost" onClick={() => onNavigate('workout-log')}>
              Дневник тренировок
            </button>
          </div>
        </section>

        <section className="d-card d-home-control">
          <div className="d-card-head">
            <h2>Контроль</h2>
          </div>
          <dl className="d-control-list">
            <div className="d-control-row">
              <dt>Активные симптомы</dt>
              <dd>
                <span className="d-num">{activeSymptoms}</span> {ruForm(activeSymptoms, RU_SYMPTOMS)}
              </dd>
            </div>
            <div className="d-control-row">
              <dt>Приверженность за 7 дней</dt>
              <dd>
                <span className="d-num">{adherence}</span>%
              </dd>
            </div>
            <div className="d-control-row">
              <dt>Серия дней с питанием</dt>
              <dd>
                <span className="d-num">{streakDays}</span> {ruForm(streakDays, RU_DAYS)}
              </dd>
            </div>
            <div className="d-control-row">
              <dt>Предупреждения взаимодействий</dt>
              <dd>
                <span className="d-num">{drugWarnings}</span> {ruForm(drugWarnings, RU_WARNINGS)}
              </dd>
            </div>
          </dl>
          {drugHigh > 0 ? (
            <div className="d-control-risk">
              <div className="d-warn" role="alert">
                Высокий риск: {drugHigh}
              </div>
              <button type="button" className="d-btn d-btn-danger" onClick={() => onNavigate('risks')}>
                Открыть риски
              </button>
            </div>
          ) : null}
        </section>

        <section className="d-card d-home-quick">
          <div className="d-card-head">
            <h2>Быстрые действия</h2>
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
                <span className="d-quick-label">{action.label}</span>
                <span className="d-quick-hint">{action.hint}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default DesktopHome;
