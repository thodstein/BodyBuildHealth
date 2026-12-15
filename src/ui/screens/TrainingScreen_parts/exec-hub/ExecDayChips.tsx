/**
 * ExecDayChips.tsx — лента дней: план ПЛ/ББ и микроцикл.
 *
 * Почему два memo-компонента: лента перерисовывалась на каждый записанный
 * подход и каждый тик таймера, потому что жила внутри огромного JSX зоны
 * проведения. Здесь пропсы — массив дней, активный индекс и один useCallback,
 * поэтому постороннее состояние экрана ленту не трогает.
 *
 * Контракты подписей сохранены как были: `aria-label="Выбрать день плана: …"`
 * у плана и `aria-label="Выбрать …"` у микроцикла — по ним ищут тесты и
 * скринридер, и на них завязан выбор дня в общем ключе.
 */
import React from 'react';
import { EXEC_CHIP, EXEC_CHIP_ACTIVE, EXEC_FAINT, EXEC_TEXT } from './exec-styles';
import { shortDate } from './exec-data';

const strip: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  overflowX: 'auto',
  paddingBottom: 2,
  WebkitOverflowScrolling: 'touch',
  scrollbarWidth: 'none',
};

const dayCaption = (active: boolean): React.CSSProperties => ({
  fontSize: 9,
  fontWeight: 800,
  letterSpacing: 0.3,
  textTransform: 'uppercase',
  color: active ? 'var(--accent)' : EXEC_FAINT,
});

const dayTitle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 800,
  lineHeight: 1.15,
  color: EXEC_TEXT,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: 150,
};

const dayMeta: React.CSSProperties = { fontSize: 9, color: EXEC_FAINT, whiteSpace: 'nowrap' };

export interface PlanDayChipLike {
  label?: string;
}

/** Чипы дней плана ПЛ/ББ (даты — если движок смог их вывести). */
export const ExecPlanDayChips = React.memo(function ExecPlanDayChips({
  days,
  active,
  onPick,
  dates,
  fixed,
}: {
  days: PlanDayChipLike[];
  active: number;
  onPick: (index: number) => void;
  dates?: (string | null)[];
  /** День закреплён на конкретную дату (не повторяется по графику). */
  fixed?: boolean[];
}) {
  return (
    <div aria-label="Выбор дня плана" role="group" style={strip}>
      {days.map((day, index) => {
        const isActive = index === active;
        const label = day?.label || `День ${index + 1}`;
        const date = shortDate(dates?.[index] ?? null);
        const isFixed = fixed?.[index] === true;
        return (
          <button
            key={index}
            type="button"
            aria-pressed={isActive}
            aria-label={`Выбрать день плана: ${label}`}
            title={isFixed ? 'День закреплён на конкретную дату и не повторяется' : undefined}
            onClick={() => onPick(index)}
            style={isActive ? EXEC_CHIP_ACTIVE : EXEC_CHIP}
          >
            <span style={dayCaption(isActive)}>День {index + 1}</span>
            <span style={dayTitle}>
              {isFixed ? '📌 ' : ''}
              {label}
            </span>
            {date ? <span style={dayMeta}>{date}</span> : null}
          </button>
        );
      })}
    </div>
  );
});

export interface MicroDayChipLike {
  day?: string;
  exercises?: Array<{ sets?: number }>;
}

/** Чипы тренировочных дней микроцикла (кнопка «Сегодня» живёт рядом, в зоне). */
export const ExecMicroDayChips = React.memo(function ExecMicroDayChips({
  days,
  active,
  onPick,
}: {
  days: MicroDayChipLike[];
  active: number;
  onPick: (index: number) => void;
}) {
  return (
    <>
      {days.map((day, index) => {
        const isActive = index === active;
        const exercises = Array.isArray(day?.exercises) ? day.exercises : [];
        const sets = exercises.reduce((sum, exercise) => sum + (Number(exercise?.sets) || 0), 0);
        return (
          <button
            key={index}
            type="button"
            aria-pressed={isActive}
            aria-label={`Выбрать ${day?.day || `День ${index + 1}`}`}
            onClick={() => onPick(index)}
            style={isActive ? EXEC_CHIP_ACTIVE : EXEC_CHIP}
          >
            <span style={dayCaption(isActive)}>День {index + 1}</span>
            <span style={dayTitle}>{day?.day || `День ${index + 1}`}</span>
            <span style={dayMeta}>
              {exercises.length} упр. · {sets} сет.
            </span>
          </button>
        );
      })}
    </>
  );
});
