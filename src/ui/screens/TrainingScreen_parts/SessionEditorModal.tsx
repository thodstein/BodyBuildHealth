/** SessionEditorModal.tsx — полное редактирование сохранённой тренировки.
 *  Мета (дата/длительность/сплит/RPE/восстановление/заметки) + упражнения и подходы.
 *  Не полагается на backend — чистый редактор, onSave отдаёт обновлённый WorkoutLog. */
import React, { useState } from 'react';
import type { WorkoutLog, StrengthLogEntry } from '../../../core/types';
import { epley1RM } from '../../../engines/e1rm';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { isBodyweightExercise as isBW } from '../../../engines/workout-logger.engine';
import { EditorPopupSelect } from './EditorPopup';
import { MindsetCheckinInline } from '../SRCBBScreen_parts/MindsetSessionPanels';
import { MobilityCheckinInline } from '../SRCBBScreen_parts/MobilitySessionPanel';
import { WarmupCheckinInline } from '../SRCBBScreen_parts/WarmupSessionPanel';
import { CooldownCheckinInline } from '../SRCBBScreen_parts/CooldownSessionPanel';
import { ruCount, RU_APPROACHES } from '../../../engines/ru-plural';

interface Props {
  workout: WorkoutLog;
  onClose: () => void;
  onSave: (log: WorkoutLog) => void;
}

const FELT_OPTIONS = ['Фулбоди', 'Верх/Низ', 'Жим/Тяга', 'PPL', 'Сплит', 'Ноги/Жим/Тяга', 'Свой'];

const ACCENT = 'var(--accent, #00e68a)';
const ACCENT_CONTRAST = 'var(--accent-contrast, #06281c)';
const ACCENT_SOFT = 'var(--accent-soft, rgba(0, 230, 138, 0.14))';
const ACCENT_LINE = 'var(--accent-line, rgba(0, 230, 138, 0.45))';
const ACCENT_GRADIENT = 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))';
const TEXT = 'var(--text, #f8fafc)';
const TEXT_DIM = 'var(--text-dim, rgba(248, 250, 252, 0.68))';
const TEXT_MUTED = 'var(--text-muted, rgba(248, 250, 252, 0.58))';
const SURFACE_1 = 'var(--surface-1, #12161d)';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const SURFACE_SUBTLE = 'var(--surface-subtle, rgba(255, 255, 255, 0.045))';
const BORDER_SUBTLE = 'var(--border-subtle, rgba(255, 255, 255, 0.08))';
const BORDER_STRONG = 'var(--border-strong, rgba(255, 255, 255, 0.16))';
const RADIUS = 'var(--ath-radius, 14px)';
const RADIUS_SM = 'var(--ath-radius-sm, 10px)';
const SHADOW_CARD = 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))';
const DANGER = 'var(--danger, #ff4757)';
const DANGER_SOFT = 'var(--danger-soft, rgba(255, 71, 87, 0.14))';
const SUCCESS = 'var(--success, #2ed573)';
const OK_SOFT = 'var(--ok-soft, rgba(46, 213, 115, 0.14))';
const INFO = 'var(--info, #1e90ff)';
const INFO_SOFT = 'var(--info-soft, rgba(56, 189, 248, 0.14))';

const IN: React.CSSProperties = {
  width: '100%',
  minHeight: 48,
  padding: '10px 12px',
  borderRadius: RADIUS_SM,
  background: SURFACE_2,
  border: `1px solid ${BORDER_SUBTLE}`,
  color: TEXT,
  fontSize: 14,
  boxSizing: 'border-box',
};

export const SessionEditorModal: React.FC<Props> = ({ workout, onClose, onSave }) => {
  const [log, setLog] = useState<WorkoutLog>(() => ({
    ...workout,
    exercises: (workout.exercises || []).map((ex) => ({ ...ex, sets: (ex.sets || []).map((s) => ({ ...s })) })),
  }));

  const patch = (p: Partial<WorkoutLog>) => setLog((prev) => ({ ...prev, ...p }));

  const patchExercise = (ei: number, p: Partial<StrengthLogEntry>) => {
    setLog((prev) => {
      const exercises = [...prev.exercises];
      exercises[ei] = { ...exercises[ei], ...p } as StrengthLogEntry;
      return { ...prev, exercises };
    });
  };

  const patchSet = (
    ei: number,
    si: number,
    p: Partial<{ weight: number; reps: number; rpe: number; rir: number; techniqueScore: number; pause: boolean }>,
  ) => {
    setLog((prev) => {
      const exercises = [...prev.exercises];
      const ex = { ...exercises[ei] } as StrengthLogEntry;
      const sets = [...ex.sets];
      sets[si] = { ...sets[si], ...p };
      ex.sets = sets;
      ex.totalVolume = sets.reduce((s, x) => s + (x.weight || 0) * (x.reps || 0), 0);
      ex.estimated1RM = Math.max(0, ...sets.map((x) => epley1RM(x.weight || 0, x.reps || 0)));
      exercises[ei] = ex;
      return { ...prev, exercises };
    });
  };

  const addSet = (ei: number) => {
    setLog((prev) => {
      const exercises = [...prev.exercises];
      const ex = { ...exercises[ei] } as StrengthLogEntry;
      const last = ex.sets[ex.sets.length - 1];
      ex.sets = [
        ...ex.sets,
        { weight: last?.weight || 0, reps: last?.reps || 10, rir: last?.rir ?? 2, rpe: last?.rpe ?? 7 },
      ];
      exercises[ei] = ex;
      return { ...prev, exercises };
    });
  };

  const removeSet = (ei: number, si: number) => {
    setLog((prev) => {
      const exercises = [...prev.exercises];
      const ex = { ...exercises[ei] } as StrengthLogEntry;
      ex.sets = ex.sets.filter((_, i) => i !== si);
      ex.totalVolume = ex.sets.reduce((s, x) => s + (x.weight || 0) * (x.reps || 0), 0);
      ex.estimated1RM = Math.max(0, ...ex.sets.map((x) => epley1RM(x.weight || 0, x.reps || 0)));
      exercises[ei] = ex;
      return { ...prev, exercises: exercises.filter((e) => (e.sets || []).length > 0) };
    });
  };

  const removeExercise = (ei: number) => {
    setLog((prev) => ({ ...prev, exercises: prev.exercises.filter((_, i) => i !== ei) }));
  };

  const save = () => {
    const exercises = log.exercises
      .map((ex, i) => {
        const sets = (ex.sets || []).filter((s) => (s.weight || 0) > 0 || (s.reps || 0) > 0);
        return {
          ...ex,
          id: ex.id || `${log.id}_${i}`,
          sets,
          totalVolume: sets.reduce((s, x) => s + (x.weight || 0) * (x.reps || 0), 0),
          estimated1RM: Math.max(0, ...sets.map((x) => epley1RM(x.weight || 0, x.reps || 0))),
        };
      })
      .filter((ex) => (ex.sets || []).length > 0);
    onSave({
      ...log,
      exercises,
      overallRPE: log.overallRPE || 7,
      recoveryBefore: log.recoveryBefore || 5,
    });
  };

  const totalSets = log.exercises.reduce((s, e) => s + (e.sets || []).length, 0);
  const totalVolume = log.exercises.reduce((s, e) => s + e.totalVolume, 0);

  return (
    <div
      className="train-sessionmodal ath-scope"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 300,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(6, 8, 12, 0.86)',
        padding: 16,
      }}
    >
      <div
        className="se-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '86vh',
          overflowY: 'auto',
          borderRadius: RADIUS,
          background: SURFACE_1,
          border: `1px solid ${BORDER_SUBTLE}`,
          boxShadow: SHADOW_CARD,
          padding: '14px 16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: ACCENT }}>✏️ Редактирование тренировки</div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: TEXT,
              fontSize: 18,
              cursor: 'pointer',
              padding: 0,
              lineHeight: 1,
              minWidth: 44,
              minHeight: 44,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>

        {/* Meta */}
        <div
          className="se-meta"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }}
        >
          <div>
            <label style={{ fontSize: 10, color: TEXT_MUTED }}>Дата</label>
            <input type="date" value={log.date} onChange={(e) => patch({ date: e.target.value })} style={IN} />
          </div>
          <div>
            <label style={{ fontSize: 10, color: TEXT_MUTED }}>Длительность (мин)</label>
            <input
              type="number"
              min={0}
              value={log.duration || 0}
              onChange={(e) => patch({ duration: parseInt(e.target.value) || 0 })}
              style={IN}
            />
          </div>
          <div>
            <label style={{ fontSize: 10, color: TEXT_MUTED }}>Сплит</label>
            <EditorPopupSelect
              value={log.split || ''}
              options={FELT_OPTIONS.map((o) => ({ id: o, label: o }))}
              onChange={(v) => patch({ split: v })}
              ariaLabel="Сплит тренировки"
              title="Сплит тренировки"
              placeholder="Не выбран"
              buttonStyle={IN}
            />
          </div>
          <div>
            <label style={{ fontSize: 10, color: TEXT_MUTED }}>RPE</label>
            <input
              type="number"
              min={1}
              max={10}
              value={log.overallRPE || 7}
              onChange={(e) => patch({ overallRPE: parseInt(e.target.value) || 7 })}
              style={IN}
            />
          </div>
          <div>
            <label style={{ fontSize: 10, color: TEXT_MUTED }}>Восстановление</label>
            <input
              type="number"
              min={1}
              max={10}
              value={log.recoveryBefore || 5}
              onChange={(e) => patch({ recoveryBefore: parseInt(e.target.value) || 5 })}
              style={IN}
            />
          </div>
          <div>
            <label style={{ fontSize: 10, color: TEXT_MUTED }}>Неделя</label>
            <input
              type="number"
              min={1}
              value={log.weekNumber || 1}
              onChange={(e) => patch({ weekNumber: parseInt(e.target.value) || 1 })}
              style={IN}
            />
          </div>
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={{ fontSize: 10, color: TEXT_MUTED }}>Заметки</label>
          <input
            type="text"
            value={log.notes || ''}
            onChange={(e) => patch({ notes: e.target.value })}
            placeholder="Самочувствие, особенности..."
            style={IN}
          />
        </div>

        {/* Exercises */}
        {log.exercises.map((ex, ei) => {
          const cat = EXERCISE_CATALOG.find((c) => c.id === ex.exerciseId);
          const isBWEx = isBW(ex.exerciseName) || cat?.type === 'bodyweight';
          return (
            <div
              key={ex.id || ei}
              className="se-ex"
              style={{
                borderRadius: RADIUS_SM,
                border: `1px solid ${BORDER_SUBTLE}`,
                background: SURFACE_SUBTLE,
                marginBottom: 8,
                padding: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: TEXT }}>
                  {ex.exerciseName}
                  {ex.supersetGroup ? (
                    <span style={{ marginLeft: 6, fontSize: 9, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>
                      🔗 суперсет {ex.supersetGroup}
                    </span>
                  ) : null}
                </div>
                <button
                  onClick={() => removeExercise(ei)}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: RADIUS_SM,
                    fontSize: 11,
                    background: DANGER_SOFT,
                    color: DANGER,
                    border: `1px solid ${DANGER_SOFT}`,
                    cursor: 'pointer',
                  }}
                >
                  Удалить
                </button>
              </div>
              {ex.note ? <div style={{ fontSize: 10, color: TEXT_DIM, marginBottom: 4 }}>📝 {ex.note}</div> : null}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 56px 44px 44px',
                  gap: 4,
                  marginBottom: 4,
                  fontSize: 9,
                  color: TEXT_MUTED,
                  textTransform: 'uppercase',
                }}
              >
                <span>кг</span>
                <span>повт</span>
                <span>RPE</span>
                <span>RIR</span>
                <span style={{ textAlign: 'center' }}>техника</span>
                <span style={{ textAlign: 'center' }}>пауза</span>
                <span></span>
              </div>
              {ex.sets.map((s, si) => (
                <div
                  key={si}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 56px 44px 44px',
                    gap: 4,
                    marginBottom: 4,
                  }}
                >
                  <input
                    type="number"
                    value={s.weight || 0}
                    disabled={isBWEx}
                    onChange={(e) => patchSet(ei, si, { weight: parseFloat(e.target.value) || 0 })}
                    style={{ ...IN, textAlign: 'center', padding: '6px 2px', minHeight: 48 }}
                  />
                  <input
                    type="number"
                    value={s.reps || 0}
                    onChange={(e) => patchSet(ei, si, { reps: parseInt(e.target.value) || 0 })}
                    style={{ ...IN, textAlign: 'center', padding: '6px 2px', minHeight: 48 }}
                  />
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={s.rpe ?? 7}
                    onChange={(e) => patchSet(ei, si, { rpe: parseInt(e.target.value) || 7 })}
                    style={{ ...IN, textAlign: 'center', padding: '6px 2px', minHeight: 48 }}
                  />
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={s.rir ?? 2}
                    onChange={(e) => patchSet(ei, si, { rir: parseInt(e.target.value) || 2 })}
                    style={{ ...IN, textAlign: 'center', padding: '6px 2px', minHeight: 48 }}
                  />
                  <button
                    onClick={() => {
                      const next =
                        s.techniqueScore === undefined
                          ? 5
                          : s.techniqueScore === 5
                            ? 4
                            : s.techniqueScore === 4
                              ? 3
                              : undefined;
                      patchSet(ei, si, { techniqueScore: next });
                    }}
                    style={{
                      height: 44,
                      borderRadius: RADIUS_SM,
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 11,
                      background: s.techniqueScore
                        ? s.techniqueScore === 5
                          ? OK_SOFT
                          : s.techniqueScore === 4
                            ? INFO_SOFT
                            : DANGER_SOFT
                        : SURFACE_2,
                      color: s.techniqueScore
                        ? s.techniqueScore === 5
                          ? SUCCESS
                          : s.techniqueScore === 4
                            ? INFO
                            : DANGER
                        : TEXT,
                    }}
                    title={s.techniqueScore ? `Техника: ${s.techniqueScore}/5` : 'Оценить технику'}
                  >
                    {s.techniqueScore ? (s.techniqueScore === 5 ? '✅' : s.techniqueScore === 4 ? '🎯' : '⚠️') : '🎯'}
                  </button>
                  <button
                    onClick={() => patchSet(ei, si, { pause: !s.pause })}
                    title="Пауза: на груди (жим, IPF) / в яме (присед) / ниже колен (тяга)"
                    aria-pressed={!!s.pause}
                    style={{
                      height: 44,
                      borderRadius: RADIUS_SM,
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 11,
                      background: s.pause ? ACCENT_SOFT : SURFACE_2,
                      color: s.pause ? ACCENT : TEXT,
                    }}
                  >
                    ⏸
                  </button>
                  <button
                    onClick={() => removeSet(ei, si)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: RADIUS_SM,
                      border: 'none',
                      background: DANGER_SOFT,
                      color: DANGER,
                      cursor: 'pointer',
                      fontSize: 11,
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                onClick={() => addSet(ei)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '6px',
                  borderRadius: RADIUS_SM,
                  fontSize: 11,
                  border: `1px dashed ${ACCENT_LINE}`,
                  background: 'transparent',
                  color: ACCENT,
                  cursor: 'pointer',
                }}
              >
                + Подход
              </button>
            </div>
          );
        })}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 10,
            color: TEXT_DIM,
            marginBottom: 10,
          }}
        >
          <span>
            {log.exercises.length} упр. · {ruCount(totalSets, RU_APPROACHES)} · {totalVolume.toLocaleString()} кг
          </span>
        </div>

        {/* Психо-чек-ин (опционально): уверенность/активация/фокус сессии */}
        <MindsetCheckinInline date={log.date} sessionId={workout.id} />

        {/* Чек-ин мобильности (опционально): рутина/сессия + ROM */}
        <MobilityCheckinInline date={log.date} sessionId={workout.id} />

        {/* Чек-ин разминки (опционально): выполнена + качество */}
        <WarmupCheckinInline date={log.date} sessionId={workout.id} />

        {/* Чек-ин заминки (опционально): выполнена + качество */}
        <CooldownCheckinInline date={log.date} sessionId={workout.id} />

        <div className="se-foot" style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={onClose}
            style={{
              flex: 1,
              minHeight: 48,
              padding: 10,
              borderRadius: RADIUS_SM,
              border: `1px solid ${BORDER_STRONG}`,
              background: SURFACE_2,
              color: TEXT,
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: 12,
            }}
          >
            Отмена
          </button>
          <button
            onClick={save}
            disabled={log.exercises.length === 0}
            style={{
              flex: 1,
              minHeight: 48,
              padding: 10,
              borderRadius: RADIUS_SM,
              border: 'none',
              cursor: 'pointer',
              background: ACCENT_GRADIENT,
              color: ACCENT_CONTRAST,
              fontWeight: 700,
              fontSize: 12,
              opacity: log.exercises.length === 0 ? 0.4 : 1,
            }}
          >
            💾 Сохранить
          </button>
        </div>
      </div>
    </div>
  );
};
