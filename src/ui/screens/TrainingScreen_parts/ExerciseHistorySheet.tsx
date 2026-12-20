/**
 * ExerciseHistorySheet.tsx — лист упражнения (D3): история по сессиям,
 * график e1RM, рекорды и заметки. Открывается тапом по имени упражнения из
 * «Итогов», истории и логгера. Данные — только из реального журнала.
 */
import React, { useEffect, useMemo } from 'react';
import type { WorkoutLog } from '../../../core/types';
import { epley1RM } from '../../../engines/e1rm';
import { exerciseMatchScore } from '../../../engines/exercise-aliases';
import { Sparkline } from './Sparkline';
import { ACCENT, diaryCard, diaryStyles } from './diary-tokens';
import { formatTonnage, formatWeight, getProfileUnits } from '../../../core/profile-units';

export interface ExerciseHistorySheetProps {
  /** Название упражнения; null/пусто — лист закрыт. */
  exerciseName: string | null;
  historyWorkouts: WorkoutLog[];
  onClose: () => void;
  /** Необязательное действие «Добавить в тренировку» (если есть обработчик). */
  onAddToWorkout?: () => void;
  /** Текущее имя для CTA (например, открыть полную аналитику). */
  onOpenAnalytics?: () => void;
}

interface ExSessionRow {
  date: string;
  workoutId: string;
  split: string;
  sets: number;
  topWeight: number;
  topReps: number;
  topE1rm: number;
  volumeKg: number;
  bestReps: number;
  note: string;
}

const fmtInt = (n: number): string => Math.round(n || 0).toLocaleString('ru-RU');
const fmtDay = (iso: string): string => {
  const d = new Date(`${String(iso || '').slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? String(iso || '—')
    : d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
};

function sameExercise(a: unknown, b: string): boolean {
  const name = String(a ?? '').trim();
  if (!name || !b.trim()) return false;
  if (name.toLowerCase() === b.trim().toLowerCase()) return true;
  try {
    return exerciseMatchScore(name, b) >= 0.5;
  } catch {
    return false;
  }
}

/** Чистая сборка истории упражнения — вынесена для тестов. */
export function buildExerciseHistory(historyWorkouts: WorkoutLog[], exerciseName: string): ExSessionRow[] {
  const name = String(exerciseName || '').trim();
  if (!name) return [];
  const list = Array.isArray(historyWorkouts) ? historyWorkouts : [];
  const rows: ExSessionRow[] = [];
  for (const w of list) {
    if (!w || typeof w !== 'object') continue;
    const exercises = Array.isArray((w as any).exercises) ? (w as any).exercises : [];
    for (const ex of exercises) {
      if (!ex || typeof ex !== 'object') continue;
      if (!sameExercise(ex.exerciseName || ex.name, name)) continue;
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      let setsCount = 0;
      let topWeight = 0;
      let topReps = 0;
      let topE1rm = 0;
      let volumeKg = 0;
      let bestReps = 0;
      for (const s of sets) {
        if (!s || typeof s !== 'object') continue;
        const weight = Math.max(0, Number(s.weight) || 0);
        const reps = Math.max(0, Number(s.reps) || 0);
        if (reps <= 0 && weight <= 0) continue;
        setsCount += 1;
        volumeKg += weight * reps;
        if (reps > bestReps) bestReps = reps;
        const e1 = reps > 0 ? epley1RM(weight, reps) : 0;
        if (e1 > topE1rm || (e1 === topE1rm && weight > topWeight)) {
          topE1rm = e1;
          topWeight = weight;
          topReps = reps;
        }
      }
      if (setsCount === 0) continue;
      rows.push({
        date: String(w.date || '').slice(0, 10),
        workoutId: String(w.id || ''),
        split: String(w.split || 'Тренировка'),
        sets: setsCount,
        topWeight,
        topReps,
        topE1rm: Math.round(topE1rm * 10) / 10,
        volumeKg: Math.round(volumeKg),
        bestReps,
        note: String((ex as any).note || ex.notes || '').trim(),
      });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.workoutId.localeCompare(a.workoutId));
}

export const ExerciseHistorySheet: React.FC<ExerciseHistorySheetProps> = ({
  exerciseName,
  historyWorkouts,
  onClose,
  onAddToWorkout,
  onOpenAnalytics,
}) => {
  const name = String(exerciseName || '').trim();
  const open = !!name;
  // Канон данных — кг; показываем в единицах профиля (getProfileUnits безопасен без window/localStorage).
  const units = getProfileUnits();
  const rows = useMemo(() => (open ? buildExerciseHistory(historyWorkouts, name) : []), [open, name, historyWorkouts]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const bestEverE1rm = rows.reduce((m, r) => Math.max(m, r.topE1rm), 0);
  const bestEverWeight = rows.reduce((m, r) => Math.max(m, r.topWeight), 0);
  const bestEverReps = rows.reduce((m, r) => Math.max(m, r.bestReps), 0);
  const series = [...rows]
    .slice(0, 8)
    .reverse()
    .map((r) => r.topE1rm);
  const totalSessions = rows.length;
  const totalSets = rows.reduce((s, r) => s + r.sets, 0);
  const notes = rows.filter((r) => r.note).slice(0, 3);

  return (
    <div
      data-pl="exercise-history-sheet"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9500,
        background: 'rgba(0,0,0,0.68)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`История упражнения: ${name}`}
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '88vh',
          overflowY: 'auto',
          background: '#10151c',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          border: '1px solid rgba(255,255,255,0.10)',
          padding: '14px 14px 20px',
          boxSizing: 'border-box',
          color: '#fff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.25 }}>{name}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>
              {totalSessions > 0
                ? `${totalSessions} ${totalSessions === 1 ? 'тренировка' : totalSessions < 5 ? 'тренировки' : 'тренировок'} · ${fmtInt(totalSets)} подх.`
                : 'В истории пока нет записей'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть историю упражнения"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
              fontSize: 16,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {rows.length === 0 ? (
          <div style={{ ...diaryCard, marginBottom: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>Пока нет истории по этому упражнению</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.78)', marginTop: 4 }}>
              Запишите подход — здесь появится график e1RM, лучший подход и все сессии.
            </div>
          </div>
        ) : (
          <>
            <div
              style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 10 }}
            >
              <div style={diaryCard}>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)' }}>Лучший e1RM</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: ACCENT, fontVariantNumeric: 'tabular-nums' }}>
                  {bestEverE1rm > 0 ? formatWeight(bestEverE1rm, units) : '—'}
                </div>
              </div>
              <div style={diaryCard}>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)' }}>Макс. вес</div>
                <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                  {bestEverWeight > 0 ? formatWeight(bestEverWeight, units) : 'свой вес'}
                </div>
              </div>
              <div style={diaryCard}>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)' }}>Макс. повторы</div>
                <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                  {bestEverReps > 0 ? fmtInt(bestEverReps) : '—'}
                </div>
              </div>
            </div>

            {series.length >= 2 && (
              <div style={{ ...diaryCard }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}
                >
                  <span style={{ ...diaryStyles.label, marginBottom: 0 }}>e1RM по сессиям</span>
                  <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', fontVariantNumeric: 'tabular-nums' }}>
                    {formatWeight(series[0], units)} → {formatWeight(series[series.length - 1], units)}
                  </span>
                </div>
                <Sparkline data={series} width={300} height={44} color={ACCENT} />
              </div>
            )}

            <div style={{ ...diaryCard, padding: '10px 10px' }}>
              <div style={{ ...diaryStyles.label, marginBottom: 6 }}>История сессий</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {rows.slice(0, 20).map((r) => (
                  <div
                    key={`${r.workoutId}-${r.date}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '68px minmax(0, 1fr) auto',
                      gap: 8,
                      alignItems: 'center',
                      padding: '7px 8px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.035)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                      {fmtDay(r.date)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {formatWeight(r.topWeight, units)} × {r.topReps}
                        {r.topE1rm > 0 ? (
                          <span style={{ opacity: 0.7, fontWeight: 500 }}>
                            {' '}
                            · e1RM {formatWeight(r.topE1rm, units)}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>
                        {r.sets} подх. · {formatTonnage(r.volumeKg, units)} · {r.split}
                      </div>
                    </div>
                    <div
                      style={{
                        fontSize: 9,
                        color: 'rgba(255,255,255,0.75)',
                        textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {r.bestReps > 0 ? `макс ${r.bestReps} повт.` : ''}
                    </div>
                  </div>
                ))}
              </div>
              {rows.length > 20 && (
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.65)', marginTop: 6 }}>
                  Показаны последние 20 из {rows.length} сессий.
                </div>
              )}
            </div>

            {notes.length > 0 && (
              <div style={{ ...diaryCard }}>
                <div style={{ ...diaryStyles.label, marginBottom: 4 }}>Заметки</div>
                {notes.map((r, i) => (
                  <div key={i} style={{ fontSize: 10, marginBottom: 3 }}>
                    <span style={{ opacity: 0.7 }}>{fmtDay(r.date)}:</span> {r.note}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          {onAddToWorkout && (
            <button
              type="button"
              onClick={onAddToWorkout}
              style={{
                flex: '1 1 150px',
                minHeight: 44,
                padding: '10px 14px',
                borderRadius: 12,
                border: 'none',
                background: 'linear-gradient(135deg, var(--accent), #00c853)',
                color: '#000',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ＋ В тренировку
            </button>
          )}
          {onOpenAnalytics && (
            <button
              type="button"
              onClick={onOpenAnalytics}
              style={{
                flex: '1 1 150px',
                minHeight: 44,
                padding: '10px 14px',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.14)',
                background: 'rgba(255,255,255,0.04)',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Аналитика упражнения →
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: '1 1 100px',
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.04)',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExerciseHistorySheet;
