import React from 'react';
import { loadSessions } from '../../../../engines/workout-logger.engine';
import { computeTrainingTimeline, parseTimeMin } from './diary-training-timeline';

/**
 * TrainingTimelineCard — карточка «тренировка ↔ приёмы» для экрана «День»:
 * старт тренировки сегодня, белок до/после и кнопки приёмов «до/после».
 * Нет тренировки на дату или битое время старта — карточка не рендерится.
 */
interface TrainingTimelineCardProps {
  selectedDate: string;
  dayMeals: Record<string, any[]>;
  onAddToMeal: (meal: string) => void;
}

export const TrainingTimelineCard: React.FC<TrainingTimelineCardProps> = ({ selectedDate, dayMeals, onAddToMeal }) => {
  let earliestStartTime: string | null = null;
  let earliestMin: number | null = null;
  try {
    const loaded = loadSessions();
    const sessions = Array.isArray(loaded) ? loaded : [];
    for (const s of sessions) {
      if (!s || s.date !== selectedDate) continue;
      const min = parseTimeMin(s.startTime);
      if (min === null) continue;
      if (earliestMin === null || min < earliestMin) {
        earliestMin = min;
        earliestStartTime = s.startTime;
      }
    }
  } catch {
    return null;
  }
  if (earliestStartTime === null) return null;

  const timeline = computeTrainingTimeline(dayMeals, earliestStartTime);
  if (!timeline) return null;

  const beforeSuffix = timeline.lastMealBefore
    ? ` · последний приём в ${timeline.lastMealBefore}`
    : timeline.hasTimes
      ? ''
      : ' · по типам приёмов (время не указано)';
  const afterSuffix = timeline.proteinAfterG === 0 ? ' ⚠ белка после тренировки пока нет' : '';

  return (
    <div
      className="nd-training-timeline"
      data-start-time={timeline.startTime}
      style={{
        padding: '12px 14px',
        borderRadius: 16,
        background: 'linear-gradient(135deg, rgba(236,72,153,0.06), rgba(24,24,27,0.9))',
        border: '1px solid rgba(236,72,153,0.18)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>🏋 Тренировка в {timeline.startTime}</div>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)' }}>
        {`Белка до тренировки: ${timeline.proteinBeforeG} г${beforeSuffix}`}
      </div>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)' }}>
        {`Белка после: ${timeline.proteinAfterG} г${afterSuffix}`}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
        <button
          type="button"
          aria-label="Добавить приём до тренировки"
          onClick={() => onAddToMeal('До тренировки')}
          style={{
            flex: 1,
            padding: '10px',
            borderRadius: 12,
            border: '1px solid rgba(59,130,246,0.28)',
            background: 'rgba(59,130,246,0.12)',
            color: '#93c5fd',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          ＋ До тренировки
        </button>
        <button
          type="button"
          aria-label="Добавить приём после тренировки"
          onClick={() => onAddToMeal('После тренировки')}
          style={{
            flex: 1,
            padding: '10px',
            borderRadius: 12,
            border: '1px solid rgba(0,230,138,0.28)',
            background: 'rgba(0,230,138,0.12)',
            color: '#00e68a',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          ＋ После тренировки
        </button>
      </div>
    </div>
  );
};
