/**
 * SessionWidgetsDock.tsx — телефонный док для зала (АПК).
 * Зал (пульт + карточка дня) + таймеры + график.
 * Монтаж 1 строкой: <SessionWidgetsDock /> в ExecutionZone / Дневник.
 * Свёрнут по умолчанию, safe-area, кнопки ≥44px.
 * Pulse Console / Athletic Precision: плоские сегментные переключатели на токенах.
 */
import React, { useState } from 'react';
import { WorkoutDayCard, WorkoutMiniPult } from './WorkoutSessionWidgets';
import { RestTimerPill, IntervalTimer, SessionClock } from './WorkoutTimersPanel';
import { ScheduleDayStrip, ScheduleWeekMatrix, ScheduleMonthHeat } from './MedScheduleCalendar';

const ACCENT = 'var(--accent, #00e68a)';
const ACCENT_SOFT = 'var(--accent-soft, rgba(0, 230, 138, 0.14))';
const ACCENT_LINE = 'var(--accent-line, rgba(0, 230, 138, 0.45))';
const TEXT = 'var(--text, #f8fafc)';
const TEXT_MUTED = 'var(--text-muted, rgba(248, 250, 252, 0.58))';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const BORDER_SUBTLE = 'var(--border-subtle, rgba(255, 255, 255, 0.08))';
const BORDER_STRONG = 'var(--border-strong, rgba(255, 255, 255, 0.16))';

const SEGMENT: React.CSSProperties = {
  display: 'flex',
  gap: 4,
  padding: 4,
  borderRadius: 'var(--ath-radius, 14px)',
  background: SURFACE_2,
  border: `1px solid ${BORDER_SUBTLE}`,
};
const segmentButton = (active: boolean, height: number): React.CSSProperties => ({
  flex: 1,
  minHeight: height,
  borderRadius: height >= 48 ? 'var(--ath-radius, 14px)' : 'var(--ath-radius-sm, 10px)',
  fontWeight: active ? 800 : 700,
  fontSize: 13,
  color: active ? ACCENT : TEXT_MUTED,
  background: active ? ACCENT_SOFT : 'transparent',
  border: active ? `1px solid ${ACCENT_LINE}` : '1px solid transparent',
  cursor: 'pointer',
  transition: 'background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease',
});

export const SessionWidgetsDock: React.FC<{
  /** Открыть проведение тренировки (плеер). Без него кнопки не рисуем — мёртвых кнопок нет. */
  onOpen?: () => void;
}> = ({ onOpen }) => {
  const [tab, setTab] = useState<'train' | 'timers' | 'sched'>('train');
  /** В разделе «Зал»: пульт или карточка дня с выбором дня плана. */
  const [trainTab, setTrainTab] = useState<'pult' | 'day'>('pult');
  // Свёрнут по умолчанию: док — вспомогательный, а не второй экран тренировки.
  // Раньше он занимал 3 ряда кнопок + карточку и оттеснял «Начать» вниз.
  const [open, setOpen] = useState(false);
  return (
    <section data-widget="session-dock" className="ath-scope" aria-label="Док зала" style={{ margin: '8px 0' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div role="tablist" aria-label="Раздел дока" style={{ ...SEGMENT, flex: 1 }}>
          {(
            [
              ['train', '🏋️ Зал'],
              ['timers', '⏳ Таймеры'],
              ['sched', '📅 График'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              data-dock={k}
              onClick={() => {
                setTab(k);
                setOpen(true);
              }}
              style={segmentButton(tab === k, 48)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-act="dock-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Свернуть док' : 'Развернуть док'}
          style={{
            minWidth: 48,
            minHeight: 48,
            borderRadius: 'var(--ath-radius, 14px)',
            background: SURFACE_2,
            color: TEXT,
            border: `1px solid ${BORDER_STRONG}`,
            fontSize: 16,
            cursor: 'pointer',
          }}
        >
          {open ? '▾' : '▴'}
        </button>
      </div>
      {open && (
        <div data-dock-body={tab} style={{ marginTop: 8 }}>
          {/* Пульт — быстрый прогресс; карточка дня — выбор дня плана и старт.
              Обе кнопки ведут в одно проведение через onOpen / he-workout-open. */}
          {tab === 'train' && (
            <>
              <div role="tablist" aria-label="Виджет зала" style={{ ...SEGMENT, marginBottom: 8 }}>
                {(['pult', 'day'] as const).map((k) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={trainTab === k}
                    data-sub={k}
                    onClick={() => setTrainTab(k)}
                    style={segmentButton(trainTab === k, 44)}
                  >
                    {k === 'pult' ? 'Пульт' : 'День'}
                  </button>
                ))}
              </div>
              {trainTab === 'pult' && <WorkoutMiniPult onOpen={onOpen} />}
              {trainTab === 'day' && <WorkoutDayCard onOpen={onOpen} />}
            </>
          )}
          {tab === 'timers' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <RestTimerPill />
              <IntervalTimer />
              <SessionClock />
            </div>
          )}
          {tab === 'sched' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <ScheduleDayStrip />
              <ScheduleWeekMatrix />
              <ScheduleMonthHeat />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
