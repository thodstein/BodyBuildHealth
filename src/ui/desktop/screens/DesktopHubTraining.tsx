/**
 * DesktopHubTraining.tsx — landing-хаб раздела «Тренинг» Windows-оболочки
 * (Precision Glass Workspace).
 *
 * Сводка недели из локального журнала тренировок: сессии текущей недели,
 * серия дней, всего тренировок и накопленный объём, плюс последняя тренировка
 * в широкой карточке старта и в summary-панели «Последняя тренировка».
 * Каждое чтение обёрнуто в try/catch: сбой движка
 * даёт честные нули и «нет данных», а не падение экрана.
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { localIsoDate } from '../../../core/local-date';
import {
  getLastSession,
  getSessionsInWeek,
  getWorkoutStats,
  type WorkoutSession,
} from '../../../engines/workout-logger.engine';
import { RU_DAYS, RU_MINUTES, RU_TRAININGS, ruCount } from '../../../engines/ru-plural';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

interface TrainingCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  subTab: string;
  routeTitle: string;
}

const TRAINING_CARDS: readonly TrainingCardDef[] = [
  {
    id: 'planner',
    icon: 'calendar',
    title: 'Планировщик',
    text: 'ПЛ/ББ-авто, ручной, кардио, единоборства, арм — построение плана',
    meta: 'Циклы · сплиты · расписание',
    subTab: 'planner',
    routeTitle: 'Планировщик',
  },
  {
    id: 'runtime',
    icon: 'training',
    title: 'Тренировка',
    text: 'Проведение тренировки, таймеры, учёт подходов',
    meta: 'Живая сессия · RPE · отдых',
    subTab: 'runtime',
    routeTitle: 'Тренировка',
  },
  {
    id: 'diary',
    icon: 'journal',
    title: 'Дневник',
    text: 'Дневник тренировок: сегодня, история, прогресс',
    meta: 'Журнал подходов · история',
    subTab: 'diary',
    routeTitle: 'Дневник тренировок',
  },
  {
    id: 'analytics',
    icon: 'reports',
    title: 'Аналитика',
    text: 'Объём, интенсивность, PR и тренды',
    meta: 'Графики · рекорды · динамика',
    subTab: 'analytics',
    routeTitle: 'Аналитика',
  },
  {
    id: 'intelligence',
    icon: 'coach',
    title: 'Интеллект тренировки',
    text: 'Студии: диагностика, биомеханика, нагрузка, суставы, восстановление',
    meta: 'Разбор техники и готовности',
    subTab: 'intelligence',
    routeTitle: 'Интеллект тренировки',
  },
  {
    id: 'library',
    icon: 'articles',
    title: 'Библиотека',
    text: 'Каталог циклов, программы, методики, упражнения',
    meta: 'Циклы · программы · упражнения',
    subTab: 'library',
    routeTitle: 'Библиотека',
  },
];

interface TrainingSnapshot {
  weekSessions: number;
  streakDays: number;
  totalSessions: number;
  totalVolumeKg: number;
  lastSession: WorkoutSession | null;
}

/** Конечное неотрицательное число; мусор/NaN/минус → 0. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Локальная дата `YYYY-MM-DD` → «23 нояб.»; невалидная → пустая строка. */
function formatShortDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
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
function readLastSessionSummary(session: WorkoutSession | null): LastSessionSummary {
  if (!session) {
    return { hasSession: false, focus: '', dateLabel: '', minutes: 0, volumeLabel: '', durationLabel: '' };
  }
  const focus = typeof session.focus === 'string' && session.focus.trim() ? session.focus.trim() : 'Тренировка';
  const volume = Math.round(num(session.totalVolume)).toLocaleString('ru-RU');
  const minutes = Math.round(num(session.durationMin));
  return {
    hasSession: true,
    focus,
    dateLabel: formatShortDate(session.date),
    minutes,
    volumeLabel: `${volume} кг`,
    durationLabel: `${minutes} мин`,
  };
}

/** Строка последней тренировки для широкой карточки; без записи — «нет данных». */
function describeLastSession(session: WorkoutSession | null): string {
  const summary = readLastSessionSummary(session);
  if (!summary.hasSession) return 'Последняя тренировка: нет данных';
  const parts = [`Последняя: ${summary.focus}`];
  if (summary.dateLabel) parts.push(summary.dateLabel);
  parts.push(summary.volumeLabel);
  parts.push(ruCount(summary.minutes, RU_MINUTES));
  return parts.join(' · ');
}

/** Снимок хаба «Тренинг» из локальных движков; не бросает. */
function readTrainingSnapshot(): TrainingSnapshot {
  let today = '';
  try {
    today = localIsoDate();
  } catch {
    today = '';
  }

  let weekSessions = 0;
  if (today) {
    try {
      const sessions = getSessionsInWeek(today);
      weekSessions = Array.isArray(sessions) ? sessions.length : 0;
    } catch {
      weekSessions = 0;
    }
  }

  let streakDays = 0;
  let totalSessions = 0;
  let totalVolumeKg = 0;
  try {
    const stats = getWorkoutStats();
    if (stats && typeof stats === 'object') {
      streakDays = Math.round(num(stats.streak));
      totalSessions = Math.round(num(stats.totalSessions));
      totalVolumeKg = Math.round(num(stats.totalVolume));
    }
  } catch {
    streakDays = 0;
    totalSessions = 0;
    totalVolumeKg = 0;
  }

  let lastSession: WorkoutSession | null = null;
  try {
    const last = getLastSession();
    if (last && typeof last === 'object') lastSession = last;
  } catch {
    lastSession = null;
  }

  return { weekSessions, streakDays, totalSessions, totalVolumeKg, lastSession };
}

export const DesktopHubTraining: React.FC<DesktopHubProps> = ({ onOpen }) => {
  let snapshot: TrainingSnapshot;
  try {
    snapshot = readTrainingSnapshot();
  } catch {
    snapshot = { weekSessions: 0, streakDays: 0, totalSessions: 0, totalVolumeKg: 0, lastSession: null };
  }

  const open = (subTab: string, title: string) => {
    onOpen({ tab: 'training', subTab, title });
  };

  const last = readLastSessionSummary(snapshot.lastSession);
  const lastBadge = last.dateLabel || '—';

  return (
    <section className="d-hub" data-desktop-hub="training" aria-labelledby="d-hub-training-title">
      <header className="d-page-header">
        <div className="d-page-header-text">
          <div className="d-page-eyebrow">ТРЕНИНГ</div>
          <h1 className="d-page-title" id="d-hub-training-title">
            Тренировки
          </h1>
          <p className="d-page-sub">
            План, живая тренировка, дневник и аналитика — от построения цикла до разбора объёма и техники.
          </p>
          <div className="d-page-meta">
            <span className="d-chip" data-chip="week">
              {ruCount(snapshot.weekSessions, RU_TRAININGS)} на неделе
            </span>
            <span className="d-chip" data-chip="streak">
              Серия: {ruCount(snapshot.streakDays, RU_DAYS)}
            </span>
            <span className="d-chip" data-chip="total">
              Всего: {ruCount(snapshot.totalSessions, RU_TRAININGS)}
            </span>
            <span className="d-chip" data-chip="volume">
              Объём: {snapshot.totalVolumeKg.toLocaleString('ru-RU')} кг
            </span>
          </div>
        </div>
        <div className="d-page-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => open('runtime', 'Тренировка')}>
            <DesktopIcon name="training" size={16} />
            Начать тренировку
          </button>
          <button type="button" className="d-btn" onClick={() => open('diary', 'Дневник тренировок')}>
            <DesktopIcon name="journal" size={16} />
            Дневник
          </button>
        </div>
      </header>

      <div className="d-hub-grid">
        <button
          type="button"
          className="d-hub-card d-hub-card--wide"
          data-hub-card="start"
          onClick={() => open('runtime', 'Тренировка')}
        >
          <span className="d-hub-card-icon">
            <DesktopIcon name="training" size={22} />
          </span>
          <span className="d-hub-card-body">
            <span className="d-hub-card-title">Начать тренировку</span>
            <span className="d-hub-card-text">Живая сессия: подходы, таймеры и текущий прогресс</span>
            <span className="d-hub-card-meta">{describeLastSession(snapshot.lastSession)}</span>
          </span>
          <DesktopIcon name="chevronRight" size={16} className="d-hub-card-arrow" />
        </button>

        <aside
          className="d-hub-card d-hub-card--summary"
          data-hub-summary="training-last"
          aria-label="Последняя тренировка"
        >
          <div className="d-hub-summary-head">
            <span className="d-hub-summary-title">Последняя тренировка</span>
            <span className="d-hub-summary-badge">{lastBadge}</span>
          </div>
          <div className="d-hub-summary-body">
            {last.hasSession ? (
              <>
                <div className="d-hub-metric">
                  <span className="d-hub-metric-label">Фокус</span>
                  <span className="d-hub-metric-value">{last.focus}</span>
                </div>
                <div className="d-hub-metric">
                  <span className="d-hub-metric-label">Дата</span>
                  <span className="d-hub-metric-value">{last.dateLabel || '—'}</span>
                </div>
                <div className="d-hub-metric">
                  <span className="d-hub-metric-label">Объём</span>
                  <span className="d-hub-metric-value">{last.volumeLabel}</span>
                </div>
                <div className="d-hub-metric">
                  <span className="d-hub-metric-label">Длительность</span>
                  <span className="d-hub-metric-value">{last.durationLabel}</span>
                </div>
              </>
            ) : (
              <p className="d-hub-summary-empty">Тренировок пока нет — начните первую сессию</p>
            )}
          </div>
          <div className="d-hub-summary-foot">
            <button type="button" className="d-btn d-btn-ghost" onClick={() => open('diary', 'Дневник тренировок')}>
              Дневник тренировок
            </button>
          </div>
        </aside>

        {TRAINING_CARDS.map((card) => (
          <button
            key={card.id}
            type="button"
            className="d-hub-card"
            data-hub-card={card.id}
            onClick={() => open(card.subTab, card.routeTitle)}
          >
            <span className="d-hub-card-icon">
              <DesktopIcon name={card.icon} size={22} />
            </span>
            <span className="d-hub-card-body">
              <span className="d-hub-card-title">{card.title}</span>
              <span className="d-hub-card-text">{card.text}</span>
              <span className="d-hub-card-meta">{card.meta}</span>
            </span>
            <DesktopIcon name="chevronRight" size={16} className="d-hub-card-arrow" />
          </button>
        ))}
      </div>
    </section>
  );
};

export default DesktopHubTraining;
