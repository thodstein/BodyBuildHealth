/**
 * ExecDayPlan.tsx — список упражнений выбранного дня: подходы, вес, RIR, отдых
 * и честная подсказка «прошлый раз» из кэша прогресса.
 *
 * Почему отдельный memo-компонент:
 *  - список теперь виден сразу, без дополнительного тапа — значит он рендерится
 *    чаще, чем раньше (и это нормально), но не должен перерисовываться от
 *    состояния таймеров и раскрытых панелей;
 *  - `getCachedProgressForExercise` читает localStorage на каждую строку,
 *    поэтому вызов живёт в useMemo по дню + версии журнала, а не в рендере.
 */
import React from 'react';
import type { PlanExerciseRow } from '../../../../engines/training-heat.engine';
import { getCachedProgressForExercise, type CachedProgress } from '../../../../engines/workout-logger.engine';
import { EXEC_FAINT, EXEC_MUTED, EXEC_TEXT } from './exec-styles';
import { shortDate } from './exec-data';

const rowStyle: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  alignItems: 'flex-start',
  padding: '7px 0',
  borderBottom: '1px solid rgba(255,255,255,0.05)',
};

const indexStyle: React.CSSProperties = {
  minWidth: 18,
  color: EXEC_FAINT,
  fontSize: 10,
  fontWeight: 700,
  paddingTop: 1,
};

const nameStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  fontSize: 11,
  fontWeight: 700,
  color: EXEC_TEXT,
  lineHeight: 1.3,
  wordBreak: 'break-word',
};

const metaStyle: React.CSSProperties = {
  fontSize: 10,
  color: EXEC_MUTED,
  lineHeight: 1.35,
  marginTop: 2,
  fontVariantNumeric: 'tabular-nums',
};

const prevStyle: React.CSSProperties = {
  fontSize: 9,
  color: 'var(--accent)',
  lineHeight: 1.3,
  marginTop: 2,
};

function safeCachedProgress(name: string): CachedProgress | null {
  if (!name) return null;
  try {
    return getCachedProgressForExercise(name);
  } catch {
    return null;
  }
}

/** «4×8 · 80 кг · RIR 2 · 90 с» — только реальные числа плана. */
function metaText(row: PlanExerciseRow): string {
  const parts: string[] = [];
  // Пирамида (10/8/6) не превращается в «3×10»: показываем все подходы.
  if (row.sets > 0 && row.repsUniform && row.reps > 0) parts.push(`${row.sets}×${row.reps}`);
  else if (row.sets > 0 && row.reps > 0) parts.push(`${row.sets} подх. · ${row.repsLabel}`);
  else if (row.sets > 0) parts.push(`${row.sets} подх.`);
  // «в/т» — утверждение про собственный вес, а его знает только движение с
  // BW-паттерном. Здесь вес плана просто неизвестен: пишем «вес —».
  parts.push(row.weightLabel || 'вес —');
  parts.push(`RIR ${row.rir ?? '—'}`);
  parts.push(row.restSec > 0 ? `${row.restSec} с` : 'отдых —');
  return parts.join(' · ');
}

export const ExecDayPlan = React.memo(function ExecDayPlan({
  rows,
  progressRev,
  emptyText,
  lastInfo,
}: {
  rows: PlanExerciseRow[];
  /** Счётчик изменений журнала: обновляет подсказки «прошлый раз» после сессии. */
  progressRev: number;
  emptyText?: string;
  /** Прогресс из журнала (есть до первой завершённой сессии, в отличие от кэша). */
  lastInfo?: Map<string, { bestE1RM: number; lastDate: string }>;
}) {
  const items = React.useMemo(
    () =>
      Array.isArray(rows)
        ? rows.map((row) => {
            const fromJournal = lastInfo?.get(row.name.trim().toLowerCase());
            const prev = fromJournal
              ? { bestE1RM: fromJournal.bestE1RM, lastDate: fromJournal.lastDate }
              : safeCachedProgress(row.name);
            return { row, prev };
          })
        : [],
    [rows, progressRev, lastInfo],
  );

  if (items.length === 0) {
    return (
      <div style={{ fontSize: 10, color: EXEC_MUTED, padding: '6px 0' }}>
        {emptyText ?? 'В плане этого дня упражнений нет'}
      </div>
    );
  }

  return (
    <ol style={{ listStyle: 'none', padding: 0, margin: 0 }} data-pl="exec-day-plan">
      {items.map(({ row, prev }, index) => (
        <li
          key={`${index}-${row.name}`}
          style={{ ...rowStyle, ...(index === items.length - 1 ? { borderBottom: 'none' } : null) }}
        >
          <span style={indexStyle}>{index + 1}.</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={nameStyle}>{row.name}</span>
            <span style={{ ...metaStyle, display: 'block' }}>{metaText(row)}</span>
            {prev && prev.bestE1RM > 0 ? (
              <span style={{ ...prevStyle, display: 'block' }}>
                прошлый раз: {prev.bestE1RM} кг
                {prev.lastDate ? ` · ${shortDate(prev.lastDate)}` : ''}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
});
