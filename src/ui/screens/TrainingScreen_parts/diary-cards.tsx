/** diary-cards.tsx — самодостаточные карточки дневника (вынесены из TrainingDiaryHub). */
import React, { useMemo, useState } from 'react';
import type { WorkoutLog } from '../../../core/types';
import { epley1RM } from '../../../engines/e1rm';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { getISOWeekNumber, getISOWeekYear } from '../../../engines/workout-logger.engine';
import { loadWarmupLog } from '../../../engines/warmup.engine';
import { loadCooldownLog } from '../../../engines/cooldown.engine';
import { loadStretchLog } from '../../../engines/stretch-session.engine';
import { loadCheckins } from '../../../engines/mindset-protocol.engine';
import { loadMobilityCheckins } from '../../../engines/mobility-protocol.engine';
import { activeRampRows } from '../../../engines/warmup-ramp.engine';
import { MiniLineChart, MiniBarChart } from './DiaryChart';
import { EditorPopupSelect } from './EditorPopup';
import { diaryStyles as style, ACCENT, DIM } from './diary-tokens';
import { ruCount, RU_APPROACHES } from '../../../engines/ru-plural';
import {
  formatSetReps,
  formatTonnage,
  formatWeight,
  getProfileUnits,
  kgToLb,
  weightFromDisplay,
  weightNumber,
  weightUnitLabel,
} from '../../../core/profile-units';
import { WorkoutSummaryReport } from './WorkoutSummaryReport';

/** Десятичный разбор ввода веса/цели: запятая — десятичный разделитель; пусто/мусор → null. */
function parseWeightDraft(raw: string): number | null {
  const trimmed = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/* ─── WorkoutWeekCard — неделя с тренировками, дельты e1RM, edit/delete/copy ─── */

export const WorkoutWeekCard: React.FC<{
  weekLabel: string;
  workouts: WorkoutLog[];
  prevWorkouts?: WorkoutLog[];
  expanded: boolean;
  onToggle: () => void;
  onEdit?: (w: WorkoutLog) => void;
  onDelete?: (w: WorkoutLog) => void;
  confirmDeleteId?: string | null;
  onConfirmDelete?: (id: string) => void;
  onCancelDelete?: () => void;
  /** Тренд лучшего e1RM по последним сессиям (для спарклайна в шапке недели). */
  e1rmSeries?: number[];
  /** Уровень спортсмена — для ориентиров объёма в отчёте по тренировке. */
  level?: string;
  /** Тап по имени упражнения → лист истории упражнения (D3). */
  onOpenExercise?: (exerciseName: string) => void;
}> = ({
  weekLabel,
  workouts,
  prevWorkouts,
  expanded,
  onToggle,
  onEdit,
  onDelete,
  confirmDeleteId,
  onConfirmDelete,
  onCancelDelete,
  e1rmSeries,
  level,
  onOpenExercise,
}) => {
  const units = getProfileUnits();
  // Отчёт по конкретной тренировке прямо в истории (чекбоксы блоков — внутри).
  const [reportFor, setReportFor] = useState<string | null>(null);
  const previousByExercise = new Map<string, number>();
  (prevWorkouts || []).forEach((workout) =>
    workout.exercises.forEach((exercise) => {
      previousByExercise.set(
        exercise.exerciseId,
        Math.max(previousByExercise.get(exercise.exerciseId) || 0, exercise.estimated1RM || 0),
      );
    }),
  );
  const totalVol = workouts.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
  const totalSets = workouts.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.sets.length, 0), 0);
  const prevVol = (prevWorkouts || []).reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
  const isDeload = prevVol > 0 && totalVol > 0 && totalVol / prevVol < 0.55;
  // Бейджи психо-чек-инов и мобильности (ключ: sessionId (id записи) или дата)
  // Мемоизировано: localStorage-чтения на каждый рендер вешали UI при большой истории.
  const badges = useMemo(() => {
    const mind = new Map<string, number>();
    loadCheckins().forEach((c) => {
      if (c.confidence > 0) mind.set(c.sessionId || c.date, c.confidence);
    });
    const mob = new Set<string>();
    loadMobilityCheckins().forEach((c) => {
      if (c.done) mob.add(c.sessionId || c.date);
    });
    const warm = new Map<string, { done: boolean; quality: number | null }>();
    loadWarmupLog().forEach((e) => {
      warm.set(e.sessionId || e.date, { done: e.done, quality: e.quality });
    });
    const cool = new Map<string, { done: boolean; quality: number | null }>();
    loadCooldownLog().forEach((e) => {
      cool.set(e.sessionId || e.date, { done: e.done, quality: e.quality });
    });
    return { mindBadge: mind, mobBadge: mob, warmBadge: warm, coolBadge: cool };
  }, [workouts]);
  const { mindBadge, mobBadge, warmBadge, coolBadge } = badges;
  return (
    <div
      className="ww-card"
      data-expanded={expanded ? 'true' : 'false'}
      data-deload={isDeload ? 'true' : 'false'}
      style={{ ...style.card, borderLeft: isDeload ? '3px solid #f59e0b' : undefined }}
    >
      <div
        className="ww-head"
        onClick={onToggle}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: expanded ? 6 : 0,
          cursor: 'pointer',
          padding: '2px 0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              fontSize: 10,
              color: '#fff',
              transition: 'transform 0.2s',
              transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
            }}
          >
            ▶
          </span>
          <strong style={{ color: ACCENT, fontSize: 12 }}>{weekLabel}</strong>
          {isDeload && (
            <span
              style={{
                fontSize: 8,
                padding: '1px 5px',
                borderRadius: 8,
                background: 'rgba(245,158,11,0.15)',
                color: '#f59e0b',
                fontWeight: 700,
              }}
            >
              ДЕЛОУД
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, fontSize: 10, color: '#fff', alignItems: 'center' }}>
          <span>{workouts.length} трен.</span>
          <span>{ruCount(totalSets, RU_APPROACHES)}</span>
          <span>{formatTonnage(totalVol, units)}</span>
          {e1rmSeries && e1rmSeries.length >= 2 && (
            <span
              title="Тренд лучшего e1RM по последним сессиям"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <MiniLineChart
                data={units === 'imperial' ? e1rmSeries.map((v) => kgToLb(v)) : e1rmSeries}
                width={72}
                height={20}
                showDots={false}
                color="#f59e0b"
                ySuffix={` ${weightUnitLabel(units)}`}
              />
            </span>
          )}
        </div>
      </div>
      {expanded &&
        workouts.map((workout, wi) => (
          <div
            key={workout.id}
            className="ww-session"
            style={{ padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 600 }}>
                {new Date(workout.date).toLocaleDateString('ru-RU', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })}{' '}
                · <span style={{ color: '#fff' }}>{workout.split || 'Тренировка'}</span>
                {(() => {
                  const key = workout.id || workout.date;
                  const m = mindBadge.get(key);
                  const mb = mobBadge.has(key);
                  const wu = warmBadge.get(key);
                  const cd = coolBadge.get(key);
                  if (!m && !mb && !wu && !cd) return null;
                  return (
                    <span style={{ display: 'inline-flex', gap: 4, marginLeft: 6, verticalAlign: 'middle' }}>
                      {m && (
                        <span
                          title={`Психо-чек-ин: уверенность ${m}/5`}
                          style={{
                            fontSize: 8,
                            padding: '1px 5px',
                            borderRadius: 8,
                            background: 'rgba(167,139,250,0.15)',
                            color: '#a78bfa',
                            fontWeight: 700,
                          }}
                        >
                          🧠 {m}/5
                        </span>
                      )}
                      {mb && (
                        <span
                          title="Мобильность: рутина/сессия выполнена"
                          style={{
                            fontSize: 8,
                            padding: '1px 5px',
                            borderRadius: 8,
                            background: 'rgba(96,165,250,0.15)',
                            color: '#60a5fa',
                            fontWeight: 700,
                          }}
                        >
                          🧘 ✓
                        </span>
                      )}
                      {wu && (
                        <span
                          title={
                            wu.done
                              ? `Разминка выполнена${wu.quality !== null ? `, качество ${wu.quality}/5` : ''}`
                              : 'Разминка пропущена'
                          }
                          style={{
                            fontSize: 8,
                            padding: '1px 5px',
                            borderRadius: 8,
                            background: wu.done ? 'rgba(249,115,22,0.15)' : 'rgba(239,68,68,0.15)',
                            color: wu.done ? '#f97316' : '#ef4444',
                            fontWeight: 700,
                          }}
                        >
                          🔥 {wu.done ? `✓${wu.quality !== null ? ` ${wu.quality}/5` : ''}` : '✕'}
                        </span>
                      )}
                      {cd && (
                        <span
                          title={
                            cd.done
                              ? `Заминка выполнена${cd.quality !== null ? `, качество ${cd.quality}/5` : ''}`
                              : 'Заминка пропущена'
                          }
                          style={{
                            fontSize: 8,
                            padding: '1px 5px',
                            borderRadius: 8,
                            background: cd.done ? 'rgba(56,189,248,0.15)' : 'rgba(239,68,68,0.15)',
                            color: cd.done ? '#38bdf8' : '#ef4444',
                            fontWeight: 700,
                          }}
                        >
                          ❄️ {cd.done ? `✓${cd.quality !== null ? ` ${cd.quality}/5` : ''}` : '✕'}
                        </span>
                      )}
                    </span>
                  );
                })()}
              </span>
              <div className="ww-act" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 10, color: '#fff' }}>
                  {formatTonnage(
                    workout.exercises.reduce((sum, e) => sum + e.totalVolume, 0),
                    units,
                  )}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit?.(workout);
                  }}
                  style={{
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: 'rgba(96,165,250,0.1)',
                    border: '1px solid rgba(96,165,250,0.25)',
                    color: '#60a5fa',
                    cursor: 'pointer',
                    fontSize: 10,
                    minWidth: 20,
                  }}
                  title="Редактировать"
                >
                  ✏️
                </button>
                {confirmDeleteId === workout.id ? (
                  <span style={{ display: 'flex', gap: 4 }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onConfirmDelete?.(workout.id);
                      }}
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        background: 'rgba(239,68,68,0.2)',
                        border: '1px solid rgba(239,68,68,0.5)',
                        color: '#ef4444',
                        cursor: 'pointer',
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >
                      Удалить?
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onCancelDelete?.();
                      }}
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.15)',
                        color: '#fff',
                        cursor: 'pointer',
                        fontSize: 10,
                      }}
                    >
                      ✕
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete?.(workout);
                    }}
                    style={{
                      padding: '2px 6px',
                      borderRadius: 4,
                      background: 'rgba(239,68,68,0.08)',
                      border: '1px solid rgba(239,68,68,0.2)',
                      color: '#ef4444',
                      cursor: 'pointer',
                      fontSize: 10,
                      minWidth: 20,
                    }}
                    title="Удалить"
                  >
                    🗑
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const lines: string[] = [
                      `${new Date(workout.date).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })} — ${workout.split || 'Тренировка'}`,
                      '',
                    ];
                    workout.exercises.forEach((ex) => {
                      lines.push(ex.exerciseName);
                      ex.sets.forEach((s, i) => {
                        lines.push(
                          `  ${i + 1}. ${formatSetReps(s.weight, s.reps, units)}${s.rir !== undefined ? ` RIR${s.rir}` : ''}`,
                        );
                      });
                      lines.push('');
                    });
                    if (workout.overallRPE) lines.push(`RPE: ${workout.overallRPE}`);
                    if (workout.duration) lines.push(`Длительность: ${workout.duration} мин`);
                    if (workout.notes) lines.push(`Заметки: ${workout.notes}`);
                    navigator.clipboard?.writeText(lines.join('\n'));
                  }}
                  style={{
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 10,
                    minWidth: 20,
                  }}
                  title="Копировать тренировку"
                >
                  📋
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setReportFor((prev) => (prev === workout.id ? null : workout.id));
                }}
                title="Сводный отчёт по этой тренировке"
                style={{
                  padding: '3px 9px',
                  borderRadius: 999,
                  fontSize: 9,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: reportFor === workout.id ? 'rgba(34,211,238,0.18)' : 'rgba(255,255,255,0.05)',
                  border:
                    reportFor === workout.id ? '1px solid rgba(34,211,238,0.5)' : '1px solid rgba(255,255,255,0.1)',
                  color: reportFor === workout.id ? '#22d3ee' : '#fff',
                }}
              >
                📊 {reportFor === workout.id ? 'Скрыть отчёт' : 'Отчёт по тренировке'}
              </button>
            </div>
            <div className="ww-exlist" style={{ display: 'grid', gap: 4, marginTop: 4 }}>
              {workout.exercises.map((exercise) => {
                const previous = previousByExercise.get(exercise.exerciseId);
                const current = exercise.estimated1RM || 0;
                const delta = previous && current ? current - previous : null;
                const deltaPct =
                  previous && current && previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
                const isPR = delta !== null && delta > 0;
                return (
                  <div key={exercise.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                    {onOpenExercise ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenExercise(String(exercise.exerciseName || ''));
                        }}
                        aria-label={`История упражнения: ${exercise.exerciseName}`}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          minHeight: 32,
                          padding: '4px 0',
                          textAlign: 'left',
                          background: 'transparent',
                          border: 'none',
                          color: '#fff',
                          font: 'inherit',
                          cursor: 'pointer',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {exercise.exerciseName}
                      </button>
                    ) : (
                      <span
                        style={{
                          flex: 1,
                          color: '#fff',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {exercise.exerciseName}
                      </span>
                    )}
                    <span style={{ color: '#fff', minWidth: 40, textAlign: 'right' }}>{exercise.sets.length}сет</span>
                    <span style={{ color: '#fff', minWidth: 55, textAlign: 'right' }}>
                      {current ? weightNumber(current, units) : '—'}
                    </span>
                    {deltaPct !== null && (
                      <span
                        style={{
                          minWidth: 40,
                          textAlign: 'right',
                          fontWeight: 700,
                          color: isPR ? '#22c55e' : delta === 0 ? '#fff' : '#ef4444',
                          fontSize: 10,
                        }}
                      >
                        {isPR ? '+' : ''}
                        {deltaPct}%
                      </span>
                    )}
                    {isPR && <span style={{ fontSize: 8 }}>🏆</span>}
                  </div>
                );
              })}
            </div>
            {(workout.overallRPE || workout.duration || workout.notes) && (
              <div
                className="ww-meta"
                style={{
                  marginTop: 6,
                  padding: '4px 6px',
                  background: 'rgba(255,255,255,0.02)',
                  borderRadius: 6,
                  fontSize: 9,
                  color: '#fff',
                }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {workout.overallRPE && (
                    <span>
                      RPE: <strong style={{ color: '#fff' }}>{workout.overallRPE}</strong>
                    </span>
                  )}
                  {workout.duration && <span>{workout.duration} мин</span>}
                  {workout.recoveryBefore && <span>Восст: {workout.recoveryBefore}/5</span>}
                </div>
                {workout.notes && (
                  <div style={{ marginTop: 3, color: '#fff', fontStyle: 'italic', lineHeight: 1.3 }}>
                    {workout.notes}
                  </div>
                )}
              </div>
            )}
            {reportFor === workout.id && (
              <div style={{ marginTop: 6 }}>
                <WorkoutSummaryReport
                  workouts={[workout]}
                  title="Отчёт по тренировке"
                  storageKey="he_workout_report_blocks"
                  defaultBlocks={['totals', 'compare', 'insights', 'muscles', 'exercises']}
                  level={level}
                  previousWorkouts={(() => {
                    const prev = workouts[wi + 1] || (prevWorkouts && prevWorkouts[0]);
                    return prev ? [prev] : [];
                  })()}
                  previousLabel="прошлой тренировкой"
                  baselineWorkouts={[...workouts.slice(wi + 1), ...(prevWorkouts || [])]}
                  compact
                />
              </div>
            )}
          </div>
        ))}
    </div>
  );
};

/* ─── WeeklyTargetsCard — цели недели ─── */

export const WeeklyTargetsCard: React.FC<{ historyWorkouts: WorkoutLog[] }> = ({ historyWorkouts }) => {
  const units = getProfileUnits();
  const [targets, setTargets] = useState<{ sessions: number; sets: number; tonnage: number }>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem('he_weekly_targets') || 'null') || { sessions: 4, sets: 80, tonnage: 5000 }
      );
    } catch {
      return { sessions: 4, sets: 80, tonnage: 5000 };
    }
  });
  // Черновик сырого текста цели по тоннажу (в единицах профиля); в storage — кг.
  const [tonnageDraft, setTonnageDraft] = useState<string | null>(null);
  const today = new Date();
  const weekStart = new Date(today);
  // getDay(): 0 = воскресенье. Неделя начинается в пн: в вс отступаем 6 дней, иначе до ближайшего пн.
  weekStart.setDate(weekStart.getDate() + (today.getDay() === 0 ? -6 : 1 - today.getDay()));
  weekStart.setHours(0, 0, 0, 0);
  // Сравниваем строки YYYY-MM-DD: new Date('2026-11-23') — это UTC-полночь, и при отрицательном
  // смещении понедельничная тренировка выпадала из недели. Верхняя граница — сегодня, чтобы
  // будущие записи не засчитывались как выполненные.
  const localIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const thisWeek = historyWorkouts.filter((w) => {
    const d = String(w.date || '').slice(0, 10);
    return d >= localIso(weekStart) && d <= localIso(today);
  });
  const actualSessions = thisWeek.length;
  const actualSets = thisWeek.reduce(
    (s: number, w: any) => s + w.exercises.reduce((sum: number, e: any) => sum + (e.sets?.length || 0), 0),
    0,
  );
  const actualTonnage = thisWeek.reduce(
    (s: number, w: any) => s + w.exercises.reduce((sum: number, e: any) => sum + e.totalVolume, 0),
    0,
  );
  const pct = (cur: number, goal: number) => Math.min(100, Math.round((cur / Math.max(1, goal)) * 100));
  const saveTarget = (patch: Partial<typeof targets>) => {
    const next = { ...targets, ...patch };
    setTargets(next);
    try {
      localStorage.setItem('he_weekly_targets', JSON.stringify(next));
    } catch {}
  };
  const items = [
    {
      label: 'Тренировки',
      actual: actualSessions,
      target: targets.sessions,
      unit: 'раз',
      color: '#00e68a',
      key: 'sessions' as const,
    },
    { label: 'Сеты', actual: actualSets, target: targets.sets, unit: '', color: '#60a5fa', key: 'sets' as const },
    {
      label: 'Тоннаж',
      actual: actualTonnage,
      target: targets.tonnage,
      unit: weightUnitLabel(units),
      color: '#a855f7',
      key: 'tonnage' as const,
    },
  ];
  return (
    <div className="wt-card" style={style.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={style.label}>🎯 Цели недели</div>
        <span style={{ fontSize: 9, color: '#fff' }}>Эта неделя</span>
      </div>
      {items.map((item) => {
        const p = pct(item.actual, item.target);
        return (
          <div key={item.key} style={{ marginBottom: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
              <span style={{ fontSize: 10, color: '#fff' }}>{item.label}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: p >= 100 ? '#22c55e' : '#fff' }}>
                  {item.key === 'tonnage' ? formatTonnage(item.actual, units) : item.actual}
                  <span style={{ color: '#fff', fontWeight: 400 }}>
                    {' '}
                    / {item.key === 'tonnage' ? formatTonnage(item.target, units) : item.target}
                  </span>
                </span>
                <input
                  type={item.key === 'tonnage' ? 'text' : 'number'}
                  inputMode={item.key === 'tonnage' ? 'decimal' : undefined}
                  data-target={item.key}
                  value={
                    item.key === 'tonnage'
                      ? tonnageDraft !== null
                        ? tonnageDraft
                        : weightNumber(item.target, units)
                      : item.target
                  }
                  onChange={(e) => {
                    if (item.key === 'tonnage') {
                      const raw = e.target.value;
                      setTonnageDraft(raw);
                      // Цель хранится в кг; ввод — в единицах профиля.
                      // Пусто/мусор ('.', ',', '-') не затирают текущую цель.
                      if (!raw.trim()) return;
                      const n = parseWeightDraft(raw);
                      if (n == null || n <= 0) return;
                      saveTarget({ tonnage: Math.max(1, weightFromDisplay(n, units)) });
                      return;
                    }
                    saveTarget({ [item.key]: Math.max(1, +e.target.value || 1) });
                  }}
                  onBlur={item.key === 'tonnage' ? () => setTonnageDraft(null) : undefined}
                  style={{
                    width: 40,
                    padding: '1px 3px',
                    borderRadius: 3,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    color: '#fff',
                    fontSize: 9,
                    textAlign: 'right',
                  }}
                />
              </div>
            </div>
            <div style={{ height: 6, background: 'rgba(255,255,255,0.04)', borderRadius: 3, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${p}%`,
                  background: p >= 100 ? '#22c55e' : item.color,
                  borderRadius: 3,
                  transition: 'width 0.3s',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ─── ProgressChartsCard — e1RM + тоннаж по ISO-неделям ─── */

export const ProgressChartsCard: React.FC<{ historyWorkouts: WorkoutLog[] }> = ({ historyWorkouts }) => {
  const units = getProfileUnits();
  const byEx: Record<string, { date: string; e1rm: number }[]> = {};
  historyWorkouts.forEach((w: any) =>
    (w.exercises || []).forEach((e: any) => {
      const best = (e.sets || []).reduce((m: number, s: any) => Math.max(m, epley1RM(s.weight || 0, s.reps || 0)), 0);
      if (best <= 0) return;
      const name = e.exerciseName || e.exerciseId || '—';
      (byEx[name] = byEx[name] || []).push({ date: w.date, e1rm: Math.round(best) });
    }),
  );
  const top = Object.entries(byEx)
    .map(([n, arr]) => ({ n, arr: arr.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => b.arr.length - a.arr.length)
    .slice(0, 3)
    .filter((x) => x.arr.length >= 2);
  const wkMap = new Map<string, { label: string; vol: number }>();
  historyWorkouts.forEach((w: any) => {
    const wn = `${getISOWeekYear(w.date)}-W${getISOWeekNumber(w.date)}`;
    const vol = (w.exercises || []).reduce(
      (s: number, e: any) =>
        s +
        (e.totalVolume || (e.sets || []).reduce((ss: number, st: any) => ss + (st.weight || 0) * (st.reps || 0), 0)),
      0,
    );
    const prev = wkMap.get(wn) || { label: `W${getISOWeekNumber(w.date)}`, vol: 0 };
    prev.vol += vol;
    wkMap.set(wn, prev);
  });
  const wkArr = Array.from(wkMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8);
  const colors = ['#00e68a', '#60a5fa', '#a855f7'];
  return (
    <div className="card" style={{ padding: 10, marginTop: 8 }}>
      <h4 style={{ margin: '0 0 4px', fontSize: 12 }}>📈 Прогресс из дневника</h4>
      {top.length === 0 ? (
        <div style={{ fontSize: 10, color: '#fff' }}>
          Недостаточно данных (нужно ≥2 тренировок на упражнение с весами).
        </div>
      ) : (
        <>
          <div style={{ fontSize: 10, color: '#fff', marginBottom: 4 }}>ПМ (e1RM) по топ-упражнениям:</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {top.map((t, i) => (
              <div key={t.n}>
                <div style={{ fontSize: 10, color: colors[i % colors.length], marginBottom: 2 }}>● {t.n}</div>
                <MiniLineChart
                  data={t.arr.map((p) => (units === 'imperial' ? kgToLb(p.e1rm) : p.e1rm))}
                  labels={t.arr.map((p) => p.date)}
                  color={colors[i % colors.length]}
                  width={300}
                  height={50}
                  ySuffix={` ${weightUnitLabel(units)}`}
                />
              </div>
            ))}
          </div>
        </>
      )}
      {wkArr.length >= 2 && (
        <>
          <div style={{ fontSize: 10, color: '#fff', marginTop: 8, marginBottom: 4 }}>Тоннаж по неделям:</div>
          <MiniBarChart
            data={wkArr.map(([wk, v]) => ({
              value: units === 'imperial' ? kgToLb(v.vol) : v.vol,
              label: v.label,
              color: '#00e68a',
            }))}
            width={300}
            height={60}
            valueSuffix={` ${weightUnitLabel(units)}`}
          />
        </>
      )}
    </div>
  );
};

/* ─── WorkoutComparisonCard — сравнение двух тренировок ─── */

export const WorkoutComparisonCard: React.FC<{ historyWorkouts: WorkoutLog[] }> = ({ historyWorkouts }) => {
  const units = getProfileUnits();
  const [cmpA, setCmpA] = useState(0);
  const [cmpB, setCmpB] = useState(1);
  const wA = historyWorkouts[cmpA];
  const wB = historyWorkouts[cmpB];
  if (!wA || !wB) return null;
  const volA = wA.exercises.reduce((s: number, e: any) => s + e.totalVolume, 0);
  const volB = wB.exercises.reduce((s: number, e: any) => s + e.totalVolume, 0);
  const setsA = wA.exercises.reduce((s: number, e: any) => s + (e.sets?.length || 0), 0);
  const setsB = wB.exercises.reduce((s: number, e: any) => s + (e.sets?.length || 0), 0);
  const exA = new Set(wA.exercises.map((e: any) => e.exerciseName));
  const exB = new Set(wB.exercises.map((e: any) => e.exerciseName));
  const shared = [...exA].filter((n) => exB.has(n));
  const onlyA = [...exA].filter((n) => !exB.has(n));
  const onlyB = [...exB].filter((n) => !exA.has(n));
  return (
    <div style={style.card}>
      <div style={style.label}>⚖️ Сравнение тренировок</div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <EditorPopupSelect
          value={String(cmpA)}
          onChange={(v) => setCmpA(+v)}
          options={historyWorkouts.slice(0, 20).map((w: any, i: number) => ({
            id: String(i),
            label: `${(w.date || '').slice(0, 10)} (${w.split || '—'})`,
          }))}
          title="Тренировка A"
          ariaLabel="Тренировка A для сравнения"
          buttonStyle={{ ...style.input, flex: 1, fontSize: 10, padding: '4px' }}
        />
        <span style={{ fontSize: 10, color: '#fff' }}>vs</span>
        <EditorPopupSelect
          value={String(cmpB)}
          onChange={(v) => setCmpB(+v)}
          options={historyWorkouts.slice(0, 20).map((w: any, i: number) => ({
            id: String(i),
            label: `${(w.date || '').slice(0, 10)} (${w.split || '—'})`,
          }))}
          title="Тренировка B"
          ariaLabel="Тренировка B для сравнения"
          buttonStyle={{ ...style.input, flex: 1, fontSize: 10, padding: '4px' }}
        />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 4, fontSize: 10, marginBottom: 4 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700, color: '#00e68a' }}>{formatTonnage(volA, units)}</div>
          <div style={{ fontSize: 8, color: '#fff' }}>объём</div>
        </div>
        <div style={{ color: volA > volB ? '#22c55e' : volA < volB ? '#ef4444' : '#fff', fontSize: 10 }}>
          {volA > volB ? '◀' : volA < volB ? '▶' : '='}
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700, color: '#60a5fa' }}>{formatTonnage(volB, units)}</div>
          <div style={{ fontSize: 8, color: '#fff' }}>объём</div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700, color: '#00e68a' }}>{setsA}</div>
          <div style={{ fontSize: 8, color: '#fff' }}>сетов</div>
        </div>
        <div style={{ color: setsA > setsB ? '#22c55e' : setsA < setsB ? '#ef4444' : '#fff' }}>
          {setsA > setsB ? '◀' : setsA < setsB ? '▶' : '='}
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700, color: '#60a5fa' }}>{setsB}</div>
          <div style={{ fontSize: 8, color: '#fff' }}>сетов</div>
        </div>
      </div>
      {shared.length > 0 && <div style={{ fontSize: 9, color: '#fff' }}>🔄 Совпадение: {shared.join(', ')}</div>}
      {onlyA.length > 0 && <div style={{ fontSize: 9, color: '#00e68a' }}>🟢 Только A: {onlyA.join(', ')}</div>}
      {onlyB.length > 0 && <div style={{ fontSize: 9, color: '#60a5fa' }}>🔵 Только B: {onlyB.join(', ')}</div>}
    </div>
  );
};

/* ─── ExerciseSubstitutionCard — подбор замены по группе ─── */

export const ExerciseSubstitutionCard: React.FC = () => {
  const muscleGroups: Record<string, string[]> = {
    Грудь: [
      'Жим штанги лёжа',
      'Жим гантелей',
      'Разводка кабель',
      'Жим в тренажёре',
      'Сведение в бабочке',
      'Жим на наклонной',
      'Отжимания на брусьях',
    ],
    Спина: [
      'Тяга штанги в наклоне',
      'Тяга верхнего блока',
      'Тяга гантели',
      'Подтягивания',
      'Тяга нижнего блока',
      'Гиперэкстензия',
      'Тяга в ХМ-тренажёре',
    ],
    Ноги: [
      'Приседания со штангой',
      'Жим ногами',
      'Болгарские сплит-присед',
      'Румынская тяга',
      'Разгибание ног',
      'Сгибание ног',
      'Гакк-присед',
    ],
    Плечи: [
      'Жим стоя',
      'Жим сидя гантелей',
      'Разводка в стороны',
      'Тяга к подбородку',
      'Разведение кабеля',
      'Армейский жим',
      'Тяга штанги к груди',
    ],
    Руки: [
      'Подъём на бицепс',
      'Молотки',
      'Разгибание на трицепс',
      'Французский жим',
      'Концентрированный подъём',
      'Отжимания на трицепс',
      'Экстензия кабель',
    ],
    Ягодицы: [
      'Ягодичный мост',
      'Гиперэкстензия',
      'Отведение ноги',
      'Болгарские сплит',
      'Румынская тяга',
      'Глубокий присед',
      'Бедренная экстензия',
    ],
    Пресс: ['Скручивания', 'Планка', 'Велосипед', 'Подъём ног', 'Кранчи в тренажёре', 'Махи ногами', 'Дровосек'],
  };
  const [selGroup, setSelGroup] = useState('Грудь');
  const [selEx, setSelEx] = useState('');
  const alts = muscleGroups[selGroup] || [];
  return (
    <div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
        {Object.keys(muscleGroups).map((g) => (
          <button
            key={g}
            onClick={() => {
              setSelGroup(g);
              setSelEx('');
            }}
            style={{
              padding: '2px 8px',
              borderRadius: 10,
              background: selGroup === g ? 'rgba(0,230,138,0.15)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${selGroup === g ? 'rgba(0,230,138,0.3)' : 'rgba(255,255,255,0.08)'}`,
              color: selGroup === g ? ACCENT : DIM,
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 600,
            }}
          >
            {g}
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
        {alts.map((ex) => (
          <div
            key={ex}
            onClick={() => setSelEx(selEx === ex ? '' : ex)}
            style={{
              padding: '5px 8px',
              borderRadius: 6,
              background: selEx === ex ? 'rgba(0,230,138,0.1)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${selEx === ex ? 'rgba(0,230,138,0.25)' : 'rgba(255,255,255,0.06)'}`,
              cursor: 'pointer',
              fontSize: 10,
              color: selEx === ex ? ACCENT : '#fff',
            }}
          >
            {ex}
          </div>
        ))}
      </div>
    </div>
  );
};

/* ─── SectionHeader — разделитель секций ─── */

export const SectionHeader: React.FC<{ icon: string; title: string; hint?: string }> = ({ icon, title, hint }) => (
  <div className="sec-head" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 2px 6px' }}>
    <span style={{ fontSize: 13 }}>{icon}</span>
    <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', letterSpacing: '0.2px' }}>{title}</span>
    <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
    {hint && <span style={{ fontSize: 9, color: '#fff' }}>{hint}</span>}
  </div>
);

/* ─── DiaryEmptyState — единое пустое состояние ─── */

export const DiarySkeletonCard: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div style={{ ...style.card, padding: 12, animation: 'pulse 1.2s ease-in-out infinite' }}>
    {Array.from({ length: lines }).map((_, i) => (
      <div
        key={i}
        style={{
          height: 10,
          borderRadius: 6,
          background: 'rgba(255,255,255,0.08)',
          marginBottom: i === lines - 1 ? 0 : 8,
          width: i === lines - 1 ? '60%' : '100%',
        }}
      />
    ))}
  </div>
);

export const DiaryEmptyState: React.FC<{
  icon: string;
  title: string;
  description: string;
  onRecord?: () => void;
  onRefresh?: () => void;
}> = ({ icon, title, description, onRecord, onRefresh }) => (
  <div className="de-empty" style={{ ...style.card, textAlign: 'center', padding: 24 }}>
    <div style={{ fontSize: 36, marginBottom: 8 }}>{icon}</div>
    <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', marginBottom: 4 }}>{title}</div>
    <div style={{ fontSize: 11, color: '#fff', marginBottom: 12, lineHeight: 1.5 }}>{description}</div>
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
      {onRecord && (
        <button
          onClick={onRecord}
          style={{
            padding: '8px 20px',
            borderRadius: 8,
            border: '1px solid var(--accent)',
            background: 'rgba(0,230,138,0.1)',
            color: 'var(--accent)',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          📝 Записать тренировку
        </button>
      )}
      {onRefresh && (
        <button
          onClick={onRefresh}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid var(--accent)',
            background: 'transparent',
            color: 'var(--accent)',
            fontSize: 10,
            cursor: 'pointer',
          }}
        >
          🔄 Обновить
        </button>
      )}
    </div>
  </div>
);

export const WarmupRampCard: React.FC = () => {
  const units = getProfileUnits();
  // Канон и расчёт рампы — в кг; инпут/подписи — в единицах профиля.
  const [wuWeight, setWuWeight] = useState(100);
  const [wuDraft, setWuDraft] = useState<string | null>(null);
  const ramp = activeRampRows(wuWeight);
  return (
    <div className="wr-card" style={style.card}>
      <div style={style.label}>🔥 Разминочная рампа</div>
      <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
        Автоподбор разминки по рабочему весу (единый канон: гриф×15 → 50%×10 → 70%×5 → 80%×3 → 90%×1)
      </div>
      <div style={{ marginBottom: 6 }}>
        <label style={{ fontSize: 9, color: '#fff' }}>Рабочий вес ({weightUnitLabel(units)})</label>
        <input
          type="text"
          inputMode="decimal"
          value={wuDraft !== null ? wuDraft : weightNumber(wuWeight, units)}
          onChange={(e) => {
            const raw = e.target.value;
            setWuDraft(raw);
            // Пусто/нечисло ('.', ',', '-') не обнуляют текущий рабочий вес.
            if (!raw.trim()) return;
            const n = parseWeightDraft(raw);
            if (n == null || n < 0) return;
            setWuWeight(Math.max(0, weightFromDisplay(n, units)));
          }}
          onBlur={() => setWuDraft(null)}
          style={{
            width: '100%',
            padding: '4px 6px',
            borderRadius: 4,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            color: '#fff',
            fontSize: 11,
            boxSizing: 'border-box',
          }}
        />
      </div>
      {ramp.length === 0 ? (
        <div style={{ fontSize: 10, color: '#fff' }}>Введите рабочий вес — появится разминочная рампа.</div>
      ) : (
        <div style={{ display: 'grid', gap: 2 }}>
          {ramp.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, padding: '2px 0' }}>
              <span
                style={{
                  minWidth: 30,
                  color: i === ramp.length - 1 ? ACCENT : '#fff',
                  fontWeight: i === ramp.length - 1 ? 700 : 400,
                }}
              >
                {r.bar ? '—' : `${Math.round(r.pct * 100)}%`}
              </span>
              <span style={{ flex: 1, color: '#fff' }}>
                {r.bar
                  ? `Пустой гриф (${formatWeight(r.load, units)})`
                  : units === 'metric'
                    ? `${r.load}кг`
                    : formatWeight(r.load, units)}
              </span>
              <span style={{ color: '#fff' }}>{r.reps} повт</span>
            </div>
          ))}
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, padding: '3px 0', fontWeight: 700 }}
          >
            <span style={{ minWidth: 30, color: ACCENT }}>100%</span>
            <span style={{ flex: 1, color: ACCENT }}>
              {units === 'metric' ? `${wuWeight}кг × работа` : `${formatWeight(wuWeight, units)} × работа`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

/* ─── HabitWeekCard — недельный пульс привычек (матрица 6 привычек × 7 дней) ─── */

export const HABIT_ROWS: { id: string; label: string; icon: string }[] = [
  { id: 'workout', label: 'Тренировка', icon: '🏋️' },
  { id: 'warmup', label: 'Разминка', icon: '🔥' },
  { id: 'cooldown', label: 'Заминка', icon: '❄️' },
  { id: 'stretch', label: 'Растяжка', icon: '🧘' },
  { id: 'mobility', label: 'Мобильность', icon: '🤸' },
  { id: 'mindset', label: 'Психо-чек-ин', icon: '🧠' },
];

function localIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Матрица выполнения привычек за текущую неделю (Пн-начало). */
export function buildHabitWeek(historyWorkouts: WorkoutLog[]): { days: string[]; marks: Record<string, boolean[]> } {
  const today = new Date();
  const dow = (today.getDay() + 6) % 7; // 0 = Пн
  const monday = new Date(today);
  monday.setDate(today.getDate() - dow);
  const days: string[] = [];
  const marks: Record<string, boolean[]> = {
    workout: [],
    warmup: [],
    cooldown: [],
    stretch: [],
    mobility: [],
    mindset: [],
  };
  const warmupDone = new Set(
    loadWarmupLog()
      .filter((e) => e.done)
      .map((e) => e.date),
  );
  const cooldownDone = new Set(
    loadCooldownLog()
      .filter((e) => e.done)
      .map((e) => e.date),
  );
  const stretchDone = new Set(
    loadStretchLog()
      .filter((e) => e.done)
      .map((e) => e.date),
  );
  const mobilityDone = new Set(
    loadMobilityCheckins()
      .filter((c) => c.done)
      .map((c) => c.date),
  );
  const mindDates = new Set(loadCheckins().map((c) => c.date));
  const workoutDates = new Set((historyWorkouts || []).map((w) => (w.date || '').slice(0, 10)));
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = localIso(d);
    days.push(iso);
    marks.workout.push(workoutDates.has(iso));
    marks.warmup.push(warmupDone.has(iso));
    marks.cooldown.push(cooldownDone.has(iso));
    marks.stretch.push(stretchDone.has(iso));
    marks.mobility.push(mobilityDone.has(iso));
    marks.mindset.push(mindDates.has(iso));
  }
  return { days, marks };
}

export const HabitWeekCard: React.FC<{ historyWorkouts: WorkoutLog[] }> = ({ historyWorkouts }) => {
  const { days, marks } = useMemo(() => buildHabitWeek(historyWorkouts || []), [historyWorkouts]);
  const today = new Date();
  const todayIdx = (today.getDay() + 6) % 7;
  const todayDone = HABIT_ROWS.filter((r) => marks[r.id][todayIdx]).length;
  const weekTotals = HABIT_ROWS.map((r) => ({ ...r, count: marks[r.id].filter(Boolean).length }));
  return (
    <div className="hab-week" style={style.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={style.label}>📋 Недельный пульс привычек</div>
        <span style={{ fontSize: 9, color: '#fff' }}>
          сегодня: {todayDone}/{HABIT_ROWS.length}
        </span>
      </div>
      <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
        Тренировки и восстановление за эту неделю — из дневников.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {weekTotals.map((row) => (
          <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
            <span style={{ minWidth: 118, color: '#fff', fontWeight: 600 }}>
              {row.icon} {row.label}
            </span>
            <div style={{ display: 'flex', gap: 3, flex: 1 }}>
              {days.map((d, di) => {
                const done = marks[row.id][di];
                const isToday = di === todayIdx;
                return (
                  <span
                    key={d}
                    title={`${d}: ${done ? 'выполнено' : '—'}`}
                    style={{
                      flex: 1,
                      textAlign: 'center',
                      fontSize: 9,
                      padding: '2px 0',
                      borderRadius: 5,
                      border: isToday ? '1px solid rgba(0,230,138,0.5)' : '1px solid transparent',
                      background: done ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.03)',
                      color: done ? '#22c55e' : 'rgba(255,255,255,0.25)',
                      fontWeight: done ? 700 : 400,
                    }}
                  >
                    {done ? '✓' : '·'}
                  </span>
                );
              })}
            </div>
            <span
              style={{
                minWidth: 24,
                textAlign: 'right',
                color: row.count >= 3 ? '#22c55e' : row.count > 0 ? '#f59e0b' : '#fff',
                fontWeight: 700,
              }}
            >
              {row.count}/7
            </span>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 9, color: 'var(--text-faint)', marginTop: 6 }}>
        Пн Вт Ср Чт Пт Сб Вс · сегодня подсвечено. Полные карточки — в разделах
        «Разминка/Заминка/Мобильность/Психология».
      </div>
    </div>
  );
};
