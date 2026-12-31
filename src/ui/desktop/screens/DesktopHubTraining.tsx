/**
 * DesktopHubTraining.tsx — landing-хаб раздела «Тренинг» Windows-оболочки
 * (Precision Glass Workspace).
 *
 * Сводка недели из локального журнала тренировок: сессии текущей недели,
 * серия дней, всего тренировок и накопленный объём, плюс последняя тренировка
 * в широкой карточке старта и в summary-панели «Последняя тренировка».
 * Заголовок — через `DesktopPageHeader`, пустое summary — через
 * `DesktopEmptyState`; строки переключаются `useLocale()`/`pick()` (RU/EN).
 * Сбой движка не маскируется нулями: сетка заменяется `DesktopErrorState`
 * с retry, который перезапускает чтение (тик состояния).
 */
import React from 'react';
import type { Locale } from '../../../data/interactions-labels';
import { pick, useLocale } from '../../../data/interactions-labels';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { localIsoDate } from '../../../core/local-date';
import {
  getLastSession,
  getSessionsInWeek,
  getWorkoutStats,
  type WorkoutSession,
} from '../../../engines/workout-logger.engine';
import { RU_DAYS, RU_MINUTES, RU_TRAININGS, ruCount } from '../../../engines/ru-plural';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopErrorState } from '../DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopPageHeader } from '../DesktopPageHeader';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

interface TrainingCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  titleEn: string;
  text: string;
  textEn: string;
  meta: string;
  metaEn: string;
  subTab: string;
  routeTitle: string;
  routeTitleEn: string;
}

const TRAINING_CARDS: readonly TrainingCardDef[] = [
  {
    id: 'planner',
    icon: 'calendar',
    title: 'Планировщик',
    titleEn: 'Planner',
    text: 'ПЛ/ББ-авто, ручной, кардио, единоборства, арм — построение плана',
    textEn: 'Powerlifting/bodybuilding auto, manual, cardio, combat, arm — plan builder',
    meta: 'Циклы · сплиты · расписание',
    metaEn: 'Cycles · splits · schedule',
    subTab: 'planner',
    routeTitle: 'Планировщик',
    routeTitleEn: 'Planner',
  },
  {
    id: 'runtime',
    icon: 'training',
    title: 'Тренировка',
    titleEn: 'Workout',
    text: 'Проведение тренировки, таймеры, учёт подходов',
    textEn: 'Live session, timers, set logging',
    meta: 'Живая сессия · RPE · отдых',
    metaEn: 'Live session · RPE · rest',
    subTab: 'runtime',
    routeTitle: 'Тренировка',
    routeTitleEn: 'Workout',
  },
  {
    id: 'diary',
    icon: 'journal',
    title: 'Дневник',
    titleEn: 'Diary',
    text: 'Дневник тренировок: сегодня, история, прогресс',
    textEn: 'Workout diary: today, history, progress',
    meta: 'Журнал подходов · история',
    metaEn: 'Set log · history',
    subTab: 'diary',
    routeTitle: 'Дневник тренировок',
    routeTitleEn: 'Workout diary',
  },
  {
    id: 'analytics',
    icon: 'reports',
    title: 'Аналитика',
    titleEn: 'Analytics',
    text: 'Объём, интенсивность, PR и тренды',
    textEn: 'Volume, intensity, PRs and trends',
    meta: 'Графики · рекорды · динамика',
    metaEn: 'Charts · records · trends',
    subTab: 'analytics',
    routeTitle: 'Аналитика',
    routeTitleEn: 'Analytics',
  },
  {
    id: 'intelligence',
    icon: 'coach',
    title: 'Интеллект тренировки',
    titleEn: 'Training intelligence',
    text: 'Студии: диагностика, биомеханика, нагрузка, суставы, восстановление',
    textEn: 'Studios: diagnostics, biomechanics, load, joints, recovery',
    meta: 'Разбор техники и готовности',
    metaEn: 'Technique and readiness review',
    subTab: 'intelligence',
    routeTitle: 'Интеллект тренировки',
    routeTitleEn: 'Training intelligence',
  },
  {
    id: 'library',
    icon: 'articles',
    title: 'Библиотека',
    titleEn: 'Library',
    text: 'Каталог циклов, программы, методики, упражнения',
    textEn: 'Cycle catalog, programs, methods, exercises',
    meta: 'Циклы · программы · упражнения',
    metaEn: 'Cycles · programs · exercises',
    subTab: 'library',
    routeTitle: 'Библиотека',
    routeTitleEn: 'Library',
  },
];

interface TrainingSnapshot {
  weekSessions: number;
  streakDays: number;
  totalSessions: number;
  totalVolumeKg: number;
  lastSession: WorkoutSession | null;
}

const EMPTY_TRAINING_SNAPSHOT: TrainingSnapshot = {
  weekSessions: 0,
  streakDays: 0,
  totalSessions: 0,
  totalVolumeKg: 0,
  lastSession: null,
};

/** Конечное неотрицательное число; мусор/NaN/минус → 0. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Английский счёт: «1 training» / «3 trainings» (для RU — `ruCount`). */
function enCount(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Локаль для чисел и дат: ru-RU по умолчанию, en-US для английского. */
function localeTag(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'ru-RU';
}

/** Локальная дата `YYYY-MM-DD` → «23 нояб.» / «Nov 23»; невалидная → пустая строка. */
function formatShortDate(value: unknown, locale: Locale): string {
  if (typeof value !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return date.toLocaleDateString(localeTag(locale), { day: 'numeric', month: 'short' });
}

interface LastSessionSummary {
  hasSession: boolean;
  focus: string;
  dateLabel: string;
  minutes: number;
  volumeLabel: string;
  durationLabel: string;
}

/** Поля последней тренировки для summary-панели; без записи — пустой снимок. */
function readLastSessionSummary(session: WorkoutSession | null, locale: Locale): LastSessionSummary {
  if (!session) {
    return { hasSession: false, focus: '', dateLabel: '', minutes: 0, volumeLabel: '', durationLabel: '' };
  }
  const focus =
    typeof session.focus === 'string' && session.focus.trim()
      ? session.focus.trim()
      : pick(locale, 'Тренировка', 'Workout');
  const volume = Math.round(num(session.totalVolume)).toLocaleString(localeTag(locale));
  const minutes = Math.round(num(session.durationMin));
  return {
    hasSession: true,
    focus,
    dateLabel: formatShortDate(session.date, locale),
    minutes,
    volumeLabel: `${volume} ${pick(locale, 'кг', 'kg')}`,
    durationLabel: `${minutes} ${pick(locale, 'мин', 'min')}`,
  };
}

/** Строка последней тренировки для широкой карточки; без записи — «нет данных». */
function describeLastSession(session: WorkoutSession | null, locale: Locale): string {
  const summary = readLastSessionSummary(session, locale);
  if (!summary.hasSession) {
    return pick(locale, 'Последняя тренировка: нет данных', 'Last workout: no data');
  }
  const parts = [pick(locale, `Последняя: ${summary.focus}`, `Last: ${summary.focus}`)];
  if (summary.dateLabel) parts.push(summary.dateLabel);
  parts.push(summary.volumeLabel);
  parts.push(locale === 'en' ? enCount(summary.minutes, 'minute', 'minutes') : ruCount(summary.minutes, RU_MINUTES));
  return parts.join(' · ');
}

/** Снимок хаба «Тренинг» из локальных движков; ошибки чтения пробрасывает наверх. */
function readTrainingSnapshot(): TrainingSnapshot {
  const today = localIsoDate();
  const sessions = getSessionsInWeek(today);
  const weekSessions = Array.isArray(sessions) ? sessions.length : 0;

  let streakDays = 0;
  let totalSessions = 0;
  let totalVolumeKg = 0;
  const stats = getWorkoutStats();
  if (stats && typeof stats === 'object') {
    streakDays = Math.round(num(stats.streak));
    totalSessions = Math.round(num(stats.totalSessions));
    totalVolumeKg = Math.round(num(stats.totalVolume));
  }

  const last = getLastSession();
  const lastSession = last && typeof last === 'object' ? last : null;

  return { weekSessions, streakDays, totalSessions, totalVolumeKg, lastSession };
}

export const DesktopHubTraining: React.FC<DesktopHubProps> = ({ onOpen }) => {
  const locale = useLocale();
  const [, setReloadTick] = React.useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  let snapshot: TrainingSnapshot = EMPTY_TRAINING_SNAPSHOT;
  let loadError = false;
  try {
    snapshot = readTrainingSnapshot();
  } catch {
    snapshot = EMPTY_TRAINING_SNAPSHOT;
    loadError = true;
  }

  const open = (subTab: string, title: string) => {
    onOpen({ tab: 'training', subTab, title });
  };

  const last = readLastSessionSummary(snapshot.lastSession, locale);
  const lastBadge = last.dateLabel || '—';
  const volumeText = snapshot.totalVolumeKg.toLocaleString(localeTag(locale));

  const weekChip =
    locale === 'en'
      ? `${enCount(snapshot.weekSessions, 'training', 'trainings')} this week`
      : `${ruCount(snapshot.weekSessions, RU_TRAININGS)} на неделе`;
  const streakChip =
    locale === 'en'
      ? `Streak: ${enCount(snapshot.streakDays, 'day', 'days')}`
      : `Серия: ${ruCount(snapshot.streakDays, RU_DAYS)}`;
  const totalChip =
    locale === 'en'
      ? `Total: ${enCount(snapshot.totalSessions, 'training', 'trainings')}`
      : `Всего: ${ruCount(snapshot.totalSessions, RU_TRAININGS)}`;
  const volumeChip = pick(locale, `Объём: ${volumeText} кг`, `Volume: ${volumeText} kg`);

  return (
    <section className="d-hub" data-desktop-hub="training" aria-label={pick(locale, 'Тренировки', 'Training')}>
      <DesktopPageHeader
        eyebrow={pick(locale, 'ТРЕНИНГ', 'TRAINING')}
        title={pick(locale, 'Тренировки', 'Training')}
        subtitle={pick(
          locale,
          'План, живая тренировка, дневник и аналитика — от построения цикла до разбора объёма и техники.',
          'Plan, live workout, diary and analytics — from building a cycle to reviewing volume and technique.',
        )}
        meta={
          <>
            <span className="d-chip" data-chip="week">
              {weekChip}
            </span>
            <span className="d-chip" data-chip="streak">
              {streakChip}
            </span>
            <span className="d-chip" data-chip="total">
              {totalChip}
            </span>
            <span className="d-chip" data-chip="volume">
              {volumeChip}
            </span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="d-btn d-btn-primary"
              onClick={() => open('runtime', pick(locale, 'Тренировка', 'Workout'))}
            >
              <DesktopIcon name="training" size={16} />
              {pick(locale, 'Начать тренировку', 'Start workout')}
            </button>
            <button
              type="button"
              className="d-btn"
              onClick={() => open('diary', pick(locale, 'Дневник тренировок', 'Workout diary'))}
            >
              <DesktopIcon name="journal" size={16} />
              {pick(locale, 'Дневник', 'Diary')}
            </button>
          </>
        }
      />

      {loadError ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить тренировки', "Couldn't load training")}
          text={pick(
            locale,
            'Не получилось прочитать локальный журнал тренировок. Попробуйте ещё раз.',
            "Couldn't read the local workout log. Please try again.",
          )}
          onRetry={reload}
          retryLabel={pick(locale, 'Повторить', 'Retry')}
        />
      ) : (
        <div className="d-hub-grid">
          <button
            type="button"
            className="d-hub-card d-hub-card--wide"
            data-hub-card="start"
            onClick={() => open('runtime', pick(locale, 'Тренировка', 'Workout'))}
          >
            <span className="d-hub-card-icon">
              <DesktopIcon name="training" size={22} />
            </span>
            <span className="d-hub-card-body">
              <span className="d-hub-card-title">{pick(locale, 'Начать тренировку', 'Start workout')}</span>
              <span className="d-hub-card-text">
                {pick(
                  locale,
                  'Живая сессия: подходы, таймеры и текущий прогресс',
                  'Live session: sets, timers and current progress',
                )}
              </span>
              <span className="d-hub-card-meta">{describeLastSession(snapshot.lastSession, locale)}</span>
            </span>
            <DesktopIcon name="chevronRight" size={16} className="d-hub-card-arrow" />
          </button>

          <aside
            className="d-hub-card d-hub-card--summary"
            data-hub-summary="training-last"
            aria-label={pick(locale, 'Последняя тренировка', 'Last workout')}
          >
            <div className="d-hub-summary-head">
              <span className="d-hub-summary-title">{pick(locale, 'Последняя тренировка', 'Last workout')}</span>
              <span className="d-hub-summary-badge">{lastBadge}</span>
            </div>
            <div className="d-hub-summary-body">
              {last.hasSession ? (
                <>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">{pick(locale, 'Фокус', 'Focus')}</span>
                    <span className="d-hub-metric-value">{last.focus}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">{pick(locale, 'Дата', 'Date')}</span>
                    <span className="d-hub-metric-value">{last.dateLabel || '—'}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">{pick(locale, 'Объём', 'Volume')}</span>
                    <span className="d-hub-metric-value">{last.volumeLabel}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">{pick(locale, 'Длительность', 'Duration')}</span>
                    <span className="d-hub-metric-value">{last.durationLabel}</span>
                  </div>
                </>
              ) : (
                <DesktopEmptyState
                  className="d-hub-summary-empty"
                  icon={<DesktopIcon name="training" size={20} />}
                  title={pick(
                    locale,
                    'Тренировок пока нет — начните первую сессию',
                    'No workouts yet — start your first session',
                  )}
                />
              )}
            </div>
            <div className="d-hub-summary-foot">
              <button
                type="button"
                className="d-btn d-btn-ghost"
                onClick={() => open('diary', pick(locale, 'Дневник тренировок', 'Workout diary'))}
              >
                {pick(locale, 'Дневник тренировок', 'Workout diary')}
              </button>
            </div>
          </aside>

          {TRAINING_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              className="d-hub-card"
              data-hub-card={card.id}
              onClick={() => open(card.subTab, pick(locale, card.routeTitle, card.routeTitleEn))}
            >
              <span className="d-hub-card-icon">
                <DesktopIcon name={card.icon} size={22} />
              </span>
              <span className="d-hub-card-body">
                <span className="d-hub-card-title">{pick(locale, card.title, card.titleEn)}</span>
                <span className="d-hub-card-text">{pick(locale, card.text, card.textEn)}</span>
                <span className="d-hub-card-meta">{pick(locale, card.meta, card.metaEn)}</span>
              </span>
              <DesktopIcon name="chevronRight" size={16} className="d-hub-card-arrow" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

export default DesktopHubTraining;
