/**
 * QuickEntry.tsx — быстрый ввод тренировки для мобильного устройства.
 *
 * Оптимизирован для использования прямо в зале:
 *  - Large touch targets (≥44px)
 *  - Auto-suggest прошлые веса/повторы из дневника
 *  - Swipe-set: свайп вправо = записать подход, влево = пропустить
 *  - Авто-таймер отдыха между подходами
 *  - Минимальное количество полей
 */
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { StrengthDiary } from '../../../engines/strength-diary.engine';
import { epley1RM } from '../../../engines/e1rm';
import type { WorkoutLog, StrengthLogEntry } from '../../../core/types';
import { MMCSetPanel } from './MMCSetPanel';
import { measuredSetRir } from '../../../core/rir-honesty';
import { useIsMobile } from './useIsMobile';
import { isBodyweightExercise as isBWExercise } from '../../../engines/movement-pattern';
import { MindsetCheckinInline } from '../SRCBBScreen_parts/MindsetSessionPanels';
import { MobilityCheckinInline } from '../SRCBBScreen_parts/MobilitySessionPanel';
import { WarmupCheckinInline } from '../SRCBBScreen_parts/WarmupSessionPanel';
import { CooldownCheckinInline } from '../SRCBBScreen_parts/CooldownSessionPanel';

const ACCENT = '#00e68a';

interface QuickEntryProps {
  diary: StrengthDiary;
  historyWorkouts: WorkoutLog[];
  selectedWeek: number;
  onSave: () => void;
}

interface SetRecord {
  weight: number;
  reps: number;
  rpe: number;
  /** RIR подхода; null — не введён (не выдумываем 2/0). */
  rir: number | null;
  completed: boolean;
  /** Пауза на груди (жим) — IPF-стиль. */
  pause?: boolean;
}

interface ExerciseRecord {
  exerciseId: string;
  exerciseName: string;
  sets: SetRecord[];
  isSuperset?: boolean;
  supersetWith?: string;
}

/**
 * Общие хелперы (прошлые данные/PR) вынесены в diary-shared.ts —
 * единый источник для QuickEntry и DiaryRecordingForm.
 */
import {
  getPreviousWorkoutData,
  getPreviousSessionSets,
  getLatestHistoryWorkout,
  getPersonalRecord,
  searchExerciseCatalog,
  seedForNewExercise,
  toStrengthLogSet,
  type PrevSessionSet,
} from './diary-shared';
import { ruCount, ruAdjCount, RU_APPROACHES, RU_ADJ_SAME, RU_SETS } from '../../../engines/ru-plural';
import {
  formatSetReps,
  formatTonnage,
  formatWeight,
  getProfileUnits,
  type ProfileUnits,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
} from '../../../core/profile-units';

interface QuickSetRowProps {
  set: SetRecord;
  setNumber: number;
  isCurrent: boolean;
  isBodyweight: boolean;
  prevSet: PrevSessionSet | null;
  showPause: boolean;
  exerciseId?: string;
  exerciseName: string;
  date?: string;
  units: ProfileUnits;
  onComplete: (weight: number, reps: number, rpe: number, rir: number | null, pause?: boolean) => void;
  onSkip: () => void;
}

/**
 * Строка подхода быстрого ввода: «прошлый раз» по номеру подхода из последней
 * сессии, RIR опционален и честен (пусто = «—» / null, не 2 и не 0).
 */
const QuickSetRow: React.FC<QuickSetRowProps> = ({
  set,
  setNumber,
  isCurrent,
  isBodyweight,
  prevSet,
  showPause,
  exerciseId,
  exerciseName,
  date,
  units,
  onComplete,
  onSkip,
}) => {
  // Инпут веса живёт в единицах профиля; канон в SetRecord.weight — кг.
  const [weight, setWeight] = useState<number>(() => (set.weight ? weightToDisplay(set.weight, units) : 0));
  const [reps, setReps] = useState(set.reps || 10);
  // RPE/RIR — опциональны и честны: пусто = 0/null (не 7/5/2), 0 в RIR = только отказ.
  const [rpeText, setRpeText] = useState(set.rpe > 0 ? String(set.rpe) : '');
  const [rirText, setRirText] = useState(set.rir == null ? '' : String(set.rir));
  const [pause, setPause] = useState(set.pause ?? false);
  const [mmcOpen, setMmcOpen] = useState(false);

  // История могла догрузиться после добавления упражнения — подтягиваем прошлый вес/повторы.
  useEffect(() => {
    if (prevSet && set.weight === 0) {
      setWeight(weightToDisplay(prevSet.weight, units));
      setReps(prevSet.reps);
    }
  }, [prevSet?.weight, prevSet?.reps, units]);

  if (set.completed) {
    return (
      <div
        className="train-diarysetrow"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 0',
          borderBottom: '1px solid rgba(255,255,255,0.03)',
          fontSize: 11,
        }}
      >
        <span style={{ fontWeight: 700, color: ACCENT, minWidth: 20 }}>#{setNumber}</span>
        <span style={{ color: '#fff', fontWeight: 600 }}>
          {formatWeight(set.weight, units)} × {set.reps}
        </span>
        <span style={{ color: '#fff' }}>RPE {set.rpe > 0 ? set.rpe : '—'}</span>
        <span style={{ color: '#fff' }}>RIR {set.rir == null ? '—' : set.rir}</span>
        <span style={{ color: ACCENT, marginLeft: 'auto', fontSize: 10 }}>
          {formatWeight(epley1RM(set.weight, set.reps), units)} 1RM
        </span>
      </div>
    );
  }

  const inputStyle: React.CSSProperties = {
    padding: '8px 6px',
    borderRadius: 6,
    background: isBodyweight ? 'rgba(255,255,255,0.03)' : '#18181b',
    border: '1px solid rgba(255,255,255,0.08)',
    color: '#fff',
    fontSize: 12,
    textAlign: 'center' as const,
    minHeight: 36,
    opacity: isBodyweight ? 0.6 : 1,
    boxSizing: 'border-box' as const,
  };

  const submit = () => {
    const raw = rirText.trim();
    const parsed = raw === '' ? NaN : Number(raw);
    const rir = Number.isFinite(parsed) ? Math.min(10, Math.max(0, parsed)) : null;
    const rpeParsed = rpeText.trim() === '' ? NaN : Number(rpeText);
    // 0 — «RPE не вводили»; RIR 0 (отказ) канонически соответствует RPE 10.
    const rpeOut = rir === 0 ? 10 : Number.isFinite(rpeParsed) ? Math.min(10, Math.max(1, Math.round(rpeParsed))) : 0;
    onComplete(weightFromDisplay(weight, units), reps, rpeOut, rir, pause);
  };
  const canComplete = reps > 0 && (weight > 0 || isBodyweight);

  return (
    <div
      className="train-diarysetrow"
      style={{
        padding: '8px 0',
        borderBottom: '1px solid rgba(255,255,255,0.03)',
        background: isCurrent ? 'rgba(0,230,138,0.03)' : 'transparent',
        borderRadius: isCurrent ? 8 : 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
        <span style={{ fontWeight: 700, color: ACCENT, minWidth: 20, fontSize: 11 }}>#{setNumber}</span>
        <span
          data-prev-set={setNumber - 1}
          title={
            prevSet ? 'Прошлый раз: ' + formatSetReps(prevSet.weight, prevSet.reps, units) : 'Прошлый раз: нет данных'
          }
          style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}
        >
          прошлый: {prevSet ? formatSetReps(prevSet.weight, prevSet.reps, units) : '—'}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4, marginBottom: 6 }}>
        <input
          type="number"
          value={weight}
          disabled={isBodyweight}
          onChange={(e) => setWeight(parseFloat(e.target.value) || 0)}
          placeholder={isBodyweight ? 'вес' : weightUnitLabel(units)}
          style={inputStyle}
        />
        <input
          type="number"
          value={reps}
          onChange={(e) => setReps(parseInt(e.target.value) || 0)}
          placeholder="повт"
          style={{ ...inputStyle, color: '#fff' }}
        />
        <input
          type="number"
          min={1}
          max={10}
          value={rpeText}
          onChange={(e) => setRpeText(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
          placeholder="RPE"
          style={{ ...inputStyle, color: '#fff' }}
        />
        <input
          type="number"
          min={0}
          max={10}
          value={rirText}
          data-set-rir="1"
          aria-label="RIR"
          onChange={(e) => {
            const raw = e.target.value;
            setRirText(raw);
            if (raw !== '' && Number(raw) === 0) setRpeText('10');
          }}
          placeholder="—"
          style={{ ...inputStyle, color: '#fff' }}
        />
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {showPause && (
          <button
            onClick={() => setPause((p) => !p)}
            title="Пауза: на груди (жим, IPF) / в яме (присед) / ниже колен (тяга)"
            aria-pressed={pause}
            style={{
              padding: '10px',
              borderRadius: 8,
              cursor: 'pointer',
              fontSize: 11,
              minHeight: 40,
              border: pause ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.08)',
              background: pause ? 'rgba(0,230,138,0.12)' : 'transparent',
              color: pause ? '#00e68a' : '#fff',
              fontWeight: 700,
            }}
          >
            ⏸ Пауза
          </button>
        )}
        <button
          onClick={submit}
          disabled={!canComplete}
          style={{
            flex: 2,
            padding: '10px',
            borderRadius: 8,
            border: 'none',
            cursor: 'pointer',
            background: canComplete ? 'linear-gradient(135deg, #00e68a, #00c853)' : 'rgba(255,255,255,0.05)',
            color: canComplete ? '#000' : '#fff',
            fontWeight: 700,
            fontSize: 12,
            minHeight: 40,
          }}
        >
          ✓ Записать
        </button>
        <button
          onClick={onSkip}
          style={{
            flex: 1,
            padding: '10px',
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.08)',
            background: 'transparent',
            color: '#fff',
            cursor: 'pointer',
            fontSize: 11,
            minHeight: 40,
          }}
        >
          Пропустить
        </button>
        {exerciseId && exerciseName && (
          <button
            onClick={() => setMmcOpen((o) => !o)}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 8,
              border: mmcOpen ? '1px solid rgba(0,230,138,0.4)' : '1px solid rgba(255,255,255,0.08)',
              background: mmcOpen ? 'rgba(0,230,138,0.08)' : 'transparent',
              color: mmcOpen ? ACCENT : '#fff',
              cursor: 'pointer',
              fontSize: 11,
              minHeight: 40,
            }}
          >
            🧠 MMC
          </button>
        )}
      </div>
      {mmcOpen && exerciseId && (
        <div style={{ marginTop: 6 }}>
          <MMCSetPanel exerciseId={exerciseId} exerciseName={exerciseName} setNumber={setNumber} date={date} />
        </div>
      )}
    </div>
  );
};

export const QuickEntry: React.FC<QuickEntryProps> = ({ diary, historyWorkouts, selectedWeek, onSave }) => {
  const isMobile = useIsMobile();
  const units = getProfileUnits();
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);
  const [currentExIdx, setCurrentExIdx] = useState(0);
  const [currentSetIdx, setCurrentSetIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<typeof EXERCISE_CATALOG>([]);
  const [restTimer, setRestTimer] = useState(0);
  const [restTarget, setRestTarget] = useState(90);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<{ exercises: number; sets: number; volume: number } | null>(null);
  const [savedWid, setSavedWid] = useState<string | null>(null);
  const [showPR, setShowPR] = useState<{ exercise: string; weight: number; reps: number; e1rm: number } | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const prTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mountedRef = useRef(true);

  // Undo/Redo
  const undoRef = useRef<ExerciseRecord[][]>([]);
  const redoRef = useRef<ExerciseRecord[][]>([]);
  const pushUndo = useCallback((snapshot: ExerciseRecord[]) => {
    undoRef.current = [...undoRef.current.slice(-19), JSON.parse(JSON.stringify(snapshot))];
    redoRef.current = [];
  }, []);
  const undo = useCallback(() => {
    if (undoRef.current.length === 0) return;
    redoRef.current.push(JSON.parse(JSON.stringify(exercises)));
    const prev = undoRef.current.pop()!;
    setExercises(prev);
    setCurrentExIdx(Math.min(currentExIdx, prev.length - 1));
  }, [exercises, currentExIdx]);
  const redo = useCallback(() => {
    if (redoRef.current.length === 0) return;
    undoRef.current.push(JSON.parse(JSON.stringify(exercises)));
    const next = redoRef.current.pop()!;
    setExercises(next);
    setCurrentExIdx(Math.min(currentExIdx, next.length - 1));
  }, [exercises, currentExIdx]);

  // Keyboard undo/redo
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (prTimerRef.current) clearTimeout(prTimerRef.current);
    };
  }, []);

  // Поиск упражнений — единый хелпер (имя/id/алиасы + метки групп)
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    setSearchResults(searchExerciseCatalog(searchQuery, 8));
  }, [searchQuery]);

  // Таймер отдыха
  useEffect(() => {
    if (restTimer > 0) {
      timerRef.current = setTimeout(() => setRestTimer((prev) => prev - 1), 1000);
      return () => {
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    }
  }, [restTimer]);

  const currentEx = exercises[currentExIdx];

  const currentPR = useMemo(() => {
    if (!currentEx) return null;
    return getPersonalRecord(historyWorkouts, currentEx.exerciseName);
  }, [currentEx, historyWorkouts]);

  // «Повторить» — самая свежая тренировка истории с упражнениями (не просто historyWorkouts[0]).
  const repeatWorkout = useMemo(() => {
    const latest = getLatestHistoryWorkout(historyWorkouts);
    if (!latest || !Array.isArray(latest.exercises) || latest.exercises.length === 0) return null;
    return latest;
  }, [historyWorkouts]);

  const addExercise = useCallback(
    (ex: (typeof EXERCISE_CATALOG)[0]) => {
      pushUndo(exercises);
      const isBW = isBWExercise(ex);
      // Сид строго из истории ДОБАВЛЯЕМОГО упражнения (не текущего выбранного).
      const seed = seedForNewExercise(historyWorkouts, ex.name, isBW);
      const newEx: ExerciseRecord = {
        exerciseId: ex.id,
        exerciseName: ex.name,
        sets: [{ weight: seed.weight, reps: seed.reps, rpe: 0, rir: seed.rir, completed: false }],
      };
      setExercises((prev) => [...prev, newEx]);
      setCurrentExIdx(exercises.length);
      setCurrentSetIdx(0);
      setSearchQuery('');
      setSearchResults([]);
    },
    [historyWorkouts, exercises.length, exercises, pushUndo],
  );

  const addSet = useCallback(() => {
    if (!currentEx) return;
    pushUndo(exercises);
    const lastSet = currentEx.sets[currentEx.sets.length - 1];
    const newSet: SetRecord = {
      weight: lastSet?.weight || 0,
      reps: lastSet?.reps || 10,
      rpe: 0,
      rir: lastSet?.rir ?? null,
      completed: false,
    };
    setExercises((prev) => {
      const updated = [...prev];
      updated[currentExIdx] = { ...updated[currentExIdx], sets: [...updated[currentExIdx].sets, newSet] };
      return updated;
    });
    setCurrentSetIdx(currentEx.sets.length);
  }, [currentEx, currentExIdx, exercises, pushUndo]);

  const addSets = useCallback(
    (count: number) => {
      if (!currentEx || count < 2) return;
      pushUndo(exercises);
      const lastSet = currentEx.sets[currentEx.sets.length - 1];
      const newSets: SetRecord[] = Array.from({ length: count }, () => ({
        weight: lastSet?.weight || 0,
        reps: lastSet?.reps || 10,
        rpe: 0,
        rir: lastSet?.rir ?? null,
        completed: false,
      }));
      setExercises((prev) => {
        const updated = [...prev];
        updated[currentExIdx] = { ...updated[currentExIdx], sets: [...updated[currentExIdx].sets, ...newSets] };
        return updated;
      });
      setCurrentSetIdx(currentEx.sets.length);
    },
    [currentEx, currentExIdx, exercises, pushUndo],
  );

  const completeSet = useCallback(
    (weight: number, reps: number, rpe: number, rir: number | null, pause?: boolean) => {
      if (!currentEx) return;
      setExercises((prev) => {
        const updated = [...prev];
        const ex = { ...updated[currentExIdx] };
        const sets = [...ex.sets];
        sets[currentSetIdx] = { weight, reps, rpe, rir, completed: true, pause: pause === true ? true : undefined };
        ex.sets = sets;
        updated[currentExIdx] = ex;
        return updated;
      });

      // Check for PR
      if (currentPR && epley1RM(weight, reps) > currentPR.e1rm && weight > 0) {
        setShowPR({ exercise: currentEx.exerciseName, weight, reps, e1rm: epley1RM(weight, reps) });
        if (prTimerRef.current) clearTimeout(prTimerRef.current);
        prTimerRef.current = setTimeout(() => setShowPR(null), 3000);
      }

      // Start rest timer
      setRestTimer(restTarget);

      // Move to next set
      if (currentSetIdx < currentEx.sets.length - 1) {
        setCurrentSetIdx(currentSetIdx + 1);
      } else if (currentExIdx < exercises.length - 1) {
        // Auto-advance to next exercise
        setCurrentExIdx(currentExIdx + 1);
        setCurrentSetIdx(0);
      }
    },
    [currentEx, currentExIdx, currentSetIdx, exercises.length, currentPR, restTarget],
  );

  const removeExercise = useCallback(
    (idx: number) => {
      pushUndo(exercises);
      setExercises((prev) => prev.filter((_, i) => i !== idx));
      if (currentExIdx >= exercises.length - 1) {
        setCurrentExIdx(Math.max(0, exercises.length - 2));
      }
    },
    [currentExIdx, exercises.length, exercises, pushUndo],
  );

  const handleSave = useCallback(async () => {
    const wid = `workout_${Date.now()}`;
    const dateStr = localIsoDate();
    const strengthEntries: StrengthLogEntry[] = [];

    for (const ex of exercises) {
      const completedSets = ex.sets.filter((s) => s.completed);
      if (completedSets.length === 0) continue;

      strengthEntries.push({
        id: `${wid}_${ex.exerciseId}`,
        date: dateStr,
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        sets: completedSets.map((s) =>
          toStrengthLogSet(
            {
              weight: s.weight,
              reps: s.reps,
              rpe: s.rpe,
              pause: s.pause === true ? true : undefined,
            },
            s.rir,
          ),
        ),
        totalVolume: completedSets.reduce((s, st) => s + st.weight * st.reps, 0),
        estimated1RM: Math.max(...completedSets.map((s) => epley1RM(s.weight, s.reps)), 0),
        isCompound: EXERCISE_CATALOG.find((e) => e.id === ex.exerciseId)?.type === 'compound',
        weekNumber: selectedWeek,
      });
    }

    if (strengthEntries.length > 0) {
      try {
        await diary.saveWorkoutLog({
          id: wid,
          date: dateStr,
          duration: exercises.reduce((s, e) => s + e.sets.length, 0) * 3,
          exercises: strengthEntries,
          overallRPE: 7,
          recoveryBefore: 5,
          split: 'quick',
          weekNumber: selectedWeek,
        });
        for (const se of strengthEntries) {
          await diary.saveStrengthLog(se);
        }
        if (mountedRef.current) {
          setSavedSummary({ exercises: strengthEntries.length, sets: totalSets, volume: totalVolume });
          setSavedWid(wid);
          setSaved(true);
          setTimeout(() => {
            if (mountedRef.current) {
              setSaved(false);
              setSavedSummary(null);
              onSave();
            }
          }, 3000);
        }
      } catch {
        if (mountedRef.current) {
          setSaveError('Ошибка сохранения');
          setTimeout(() => {
            if (mountedRef.current) setSaveError(null);
          }, 3000);
        }
      }
    } else if (mountedRef.current) {
      setSaved(true);
      setTimeout(() => {
        if (mountedRef.current) setSaved(false);
      }, 1500);
    }
  }, [exercises, diary, selectedWeek, onSave]);

  const totalSets = exercises.reduce((s, e) => s + e.sets.filter((st) => st.completed).length, 0);
  const totalVolume = exercises.reduce(
    (s, e) => s + e.sets.filter((st) => st.completed).reduce((ss, st) => ss + st.weight * st.reps, 0),
    0,
  );

  return (
    <div
      className="train-quickentry"
      style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: isMobile ? 8 : 12 }}
    >
      {/* PR celebration overlay */}
      {showPR && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.85)',
            zIndex: 9999,
            animation: 'fadeIn 0.3s ease-out',
          }}
        >
          <div style={{ textAlign: 'center', padding: 32 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🏆</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT, marginBottom: 8 }}>НОВЫЙ ПМ!</div>
            <div style={{ fontSize: 14, color: '#fff', marginBottom: 4 }}>{showPR.exercise}</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: '#fff' }}>
              {formatWeight(showPR.weight, units)} × {showPR.reps}
            </div>
            <div style={{ fontSize: 12, color: '#fff', marginTop: 4 }}>e1RM: {formatWeight(showPR.e1rm, units)}</div>
          </div>
        </div>
      )}

      {/* Rest timer */}
      {restTimer > 0 && (
        <div
          className="qe-rest"
          style={{
            padding: '12px 16px',
            borderRadius: 12,
            background: restTimer <= 10 ? 'rgba(239,68,68,0.15)' : 'rgba(0,230,138,0.08)',
            border: `1px solid ${restTimer <= 10 ? 'rgba(239,68,68,0.3)' : 'rgba(0,230,138,0.2)'}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: 10, color: '#fff' }}>Отдых</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: restTimer <= 10 ? '#ef4444' : ACCENT }}>
              {Math.floor(restTimer / 60)}:{(restTimer % 60).toString().padStart(2, '0')}
            </div>
          </div>
          <button
            onClick={() => setRestTimer(0)}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'transparent',
              color: '#fff',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Пропустить
          </button>
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>⚡ Быстрый ввод</div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {undoRef.current.length > 0 && (
            <button
              onClick={undo}
              style={{
                padding: '3px 8px',
                borderRadius: 5,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'transparent',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 10,
              }}
            >
              ↩
            </button>
          )}
          {redoRef.current.length > 0 && (
            <button
              onClick={redo}
              style={{
                padding: '3px 8px',
                borderRadius: 5,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'transparent',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 10,
              }}
            >
              ↷
            </button>
          )}
          <div style={{ fontSize: 10, color: '#fff' }}>
            {ruCount(totalSets, RU_SETS)} · {formatTonnage(totalVolume, units)}
          </div>
        </div>
      </div>

      {/* Repeat last workout + Search */}
      {exercises.length === 0 && repeatWorkout && (
        <button
          onClick={() => {
            const repeated: ExerciseRecord[] = repeatWorkout.exercises.map((ex: any) => ({
              exerciseId: ex.exerciseId,
              exerciseName: String(ex.exerciseName || '').replace(/\s*\[superset:\d+\]/, ''),
              sets: (Array.isArray(ex.sets) ? ex.sets : []).map((s: any) => ({
                weight: s?.weight || 0,
                reps: s?.reps || 10,
                rpe: 0,
                rir: measuredSetRir(s),
                completed: false,
              })),
            }));
            setExercises(repeated);
            setCurrentExIdx(0);
            setCurrentSetIdx(0);
          }}
          className="qe-repeat"
          style={{
            width: '100%',
            padding: '12px 14px',
            borderRadius: 12,
            border: '1px dashed rgba(0,230,138,0.3)',
            background: 'rgba(0,230,138,0.04)',
            color: ACCENT,
            cursor: 'pointer',
            fontSize: 13,
            minHeight: 44,
          }}
        >
          🔄 Повторить от {new Date(repeatWorkout.date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
        </button>
      )}

      {/* Search */}
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onBlur={() => setTimeout(() => setSearchResults([]), 200)}
          placeholder="🔍 Поиск упражнения..."
          style={{
            width: '100%',
            padding: '12px 14px',
            borderRadius: 12,
            background: '#18181b',
            border: '1px solid rgba(255,255,255,0.08)',
            color: '#fff',
            fontSize: 14,
            boxSizing: 'border-box',
            minHeight: 44,
          }}
        />
        {searchResults.length > 0 && (
          <div
            className="qe-results"
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              background: '#18181b',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 12,
              zIndex: 100,
              maxHeight: 250,
              overflowY: 'auto',
              marginTop: 4,
            }}
          >
            {searchResults.map((ex) => (
              <div
                key={ex.id}
                onClick={() => addExercise(ex)}
                style={{
                  padding: '12px 14px',
                  cursor: 'pointer',
                  borderBottom: '1px solid rgba(255,255,255,0.04)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  minHeight: 44,
                }}
              >
                <span style={{ fontSize: 13, color: '#fff' }}>{ex.name}</span>
                <span style={{ fontSize: 10, color: '#fff' }}>{ex.group}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent exercises quick list */}
      {!searchQuery &&
        exercises.length === 0 &&
        (() => {
          const recentMap = new Map<string, { name: string; lastDate: string }>();
          historyWorkouts.slice(-10).forEach((w: any) =>
            (Array.isArray(w.exercises) ? w.exercises : []).forEach((e: any) => {
              const name = e.exerciseName || '';
              if (!name) return;
              const prev = recentMap.get(name);
              if (!prev || w.date > prev.lastDate) recentMap.set(name, { name, lastDate: w.date });
            }),
          );
          const recent = Array.from(recentMap.values())
            .sort((a, b) => b.lastDate.localeCompare(a.lastDate))
            .slice(0, 6);
          if (recent.length === 0) return null;
          return (
            <div className="qe-recent" style={{ marginTop: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 9, color: '#fff', marginBottom: 4 }}>Недавние:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {recent.map((r) => (
                  <button
                    key={r.name}
                    onClick={() => {
                      const ex = EXERCISE_CATALOG.find((c: any) => c.name === r.name);
                      if (ex) addExercise(ex);
                    }}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(255,255,255,0.08)',
                      background: 'rgba(255,255,255,0.03)',
                      color: '#fff',
                      cursor: 'pointer',
                      fontSize: 10,
                    }}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

      {/* Exercise list */}
      {exercises.length === 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: 32,
            borderRadius: 16,
            background: 'rgba(255,255,255,0.02)',
            border: '1px dashed rgba(255,255,255,0.08)',
          }}
        >
          <div style={{ fontSize: 28, marginBottom: 8 }}>🏋️</div>
          <div style={{ fontSize: 12, color: '#fff' }}>Начните с поиска упражнения выше</div>
        </div>
      )}

      {exercises.map((ex, exIdx) => {
        const isCurrentExercise = exIdx === currentExIdx;
        const exPrev = getPreviousWorkoutData(historyWorkouts, ex.exerciseName);
        const exPrevSets = getPreviousSessionSets(historyWorkouts, ex.exerciseName);
        return (
          <div
            key={exIdx}
            style={{
              borderRadius: 12,
              overflow: 'hidden',
              background: isCurrentExercise ? 'rgba(0,230,138,0.04)' : 'rgba(255,255,255,0.02)',
              border: `1px solid ${isCurrentExercise ? 'rgba(0,230,138,0.2)' : 'rgba(255,255,255,0.04)'}`,
            }}
          >
            {/* Exercise header */}
            <div
              onClick={() => {
                setCurrentExIdx(exIdx);
                setCurrentSetIdx(0);
              }}
              style={{
                padding: '10px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
                minHeight: 44,
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>{ex.exerciseName}</div>
                <div style={{ fontSize: 10, color: '#fff' }}>
                  {ex.sets.filter((s) => s.completed).length}/{ex.sets.length} подходов
                  {exPrev && (
                    <span style={{ marginLeft: 6, color: ACCENT }}>
                      прошлый: {formatSetReps(exPrev.weight, exPrev.reps, units)}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    addSet();
                  }}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'transparent',
                    color: ACCENT,
                    cursor: 'pointer',
                    fontSize: 16,
                  }}
                >
                  +
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    removeExercise(exIdx);
                  }}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid rgba(239,68,68,0.2)',
                    background: 'rgba(239,68,68,0.08)',
                    color: '#ef4444',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Sets */}
            {isCurrentExercise && (
              <div style={{ padding: '0 14px 10px' }}>
                {ex.sets.map((set, setIdx) => {
                  const isCurrentSet = setIdx === currentSetIdx && !set.completed;
                  const prevSet = exPrevSets.length > 0 ? exPrevSets[Math.min(setIdx, exPrevSets.length - 1)] : null;
                  return (
                    <QuickSetRow
                      key={setIdx}
                      set={set}
                      setNumber={setIdx + 1}
                      isCurrent={isCurrentSet}
                      isBodyweight={isBWExercise({ name: ex.exerciseName })}
                      prevSet={prevSet}
                      exerciseId={ex.exerciseId}
                      exerciseName={ex.exerciseName}
                      date={localIsoDate()}
                      units={units}
                      showPause={/жим.*(леж|груд)|bench|присед|squat|станов|deadlift/i.test(ex.exerciseName)}
                      onComplete={(w, r, rpe, rir, pause) => {
                        setCurrentSetIdx(setIdx);
                        completeSet(w, r, rpe, rir, pause);
                      }}
                      onSkip={() => {
                        setExercises((prev) => {
                          const updated = [...prev];
                          const exercise = { ...updated[exIdx] };
                          const sets = [...exercise.sets];
                          sets[setIdx] = { ...sets[setIdx], completed: true };
                          exercise.sets = sets;
                          updated[exIdx] = exercise;
                          return updated;
                        });
                      }}
                    />
                  );
                })}
                {/* Add set + repeat last set buttons */}
                <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                  <button
                    onClick={addSet}
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: 8,
                      border: '1px dashed rgba(0,230,138,0.3)',
                      background: 'transparent',
                      color: ACCENT,
                      cursor: 'pointer',
                      fontSize: 11,
                      minHeight: 36,
                    }}
                  >
                    + Добавить
                  </button>
                  {[2, 3].map((n) => (
                    <button
                      key={n}
                      onClick={() => addSets(n)}
                      title={`Добавить ${ruAdjCount(n, RU_ADJ_SAME, RU_APPROACHES)}`}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px dashed rgba(0,230,138,0.2)',
                        background: 'transparent',
                        color: 'rgba(0,230,138,0.8)',
                        cursor: 'pointer',
                        fontSize: 11,
                        minHeight: 36,
                      }}
                    >
                      +{n}×
                    </button>
                  ))}
                  {ex.sets.length >= 2 && (
                    <button
                      onClick={() => {
                        pushUndo(exercises);
                        const last = ex.sets[ex.sets.length - 1];
                        setExercises((prev) => {
                          const updated = [...prev];
                          const exercise = { ...updated[exIdx] };
                          exercise.sets = [...exercise.sets, { ...last, completed: false }];
                          updated[exIdx] = exercise;
                          return updated;
                        });
                        setCurrentSetIdx(ex.sets.length);
                      }}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px dashed rgba(245,158,11,0.3)',
                        background: 'transparent',
                        color: '#f59e0b',
                        cursor: 'pointer',
                        fontSize: 11,
                        minHeight: 36,
                      }}
                    >
                      ⧉ Копировать
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Rest timer settings */}
      {exercises.length > 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 10, color: '#fff' }}>
          <span>Отдых:</span>
          {[60, 90, 120, 180].map((sec) => (
            <button
              key={sec}
              onClick={() => setRestTarget(sec)}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: `1px solid ${restTarget === sec ? ACCENT : 'rgba(255,255,255,0.1)'}`,
                background: restTarget === sec ? 'rgba(0,230,138,0.1)' : 'transparent',
                color: restTarget === sec ? ACCENT : '#fff',
                cursor: 'pointer',
                fontSize: 10,
              }}
            >
              {sec}с
            </button>
          ))}
        </div>
      )}

      {/* Save button */}
      {savedSummary ? (
        <div
          style={{
            padding: 12,
            borderRadius: 12,
            background: 'rgba(0,230,138,0.06)',
            border: '1px solid rgba(0,230,138,0.2)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, marginBottom: 6 }}>✅ Тренировка сохранена!</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, fontSize: 11 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: '#fff' }}>Упр.</div>
              <div style={{ fontWeight: 700, color: '#fff' }}>{savedSummary.exercises}</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: '#fff' }}>Сетов</div>
              <div style={{ fontWeight: 700, color: '#fff' }}>{savedSummary.sets}</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: '#fff' }}>Тоннаж</div>
              <div style={{ fontWeight: 700, color: '#fff' }}>{formatTonnage(savedSummary.volume, units)}</div>
            </div>
          </div>
        </div>
      ) : (
        exercises.length > 0 && (
          <>
            {exercises.some((ex) => ex.sets.some((s) => !s.completed)) && (
              <button
                onClick={() => {
                  setExercises((prev) =>
                    prev.map((ex) => ({
                      ...ex,
                      sets: ex.sets.map((s) => {
                        if (s.completed) return s;
                        const lastCompleted = [...ex.sets].reverse().find((sc) => sc.completed);
                        return {
                          ...s,
                          weight: lastCompleted?.weight || s.weight,
                          reps: lastCompleted?.reps || s.reps,
                          rpe: lastCompleted?.rpe || s.rpe,
                          rir: lastCompleted?.rir ?? s.rir ?? null,
                          completed: true,
                        };
                      }),
                    })),
                  );
                }}
                style={{
                  width: '100%',
                  padding: 10,
                  borderRadius: 10,
                  border: '1px solid rgba(245,158,11,0.3)',
                  background: 'rgba(245,158,11,0.08)',
                  color: '#f59e0b',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: 12,
                  marginBottom: 6,
                  minHeight: 40,
                }}
              >
                ⚡ Добросить всё (авто-заполнить остатки)
              </button>
            )}
            <button
              onClick={handleSave}
              disabled={totalSets === 0}
              className="qe-save"
              style={{
                width: '100%',
                padding: 14,
                borderRadius: 12,
                border: 'none',
                cursor: 'pointer',
                background: totalSets > 0 ? 'linear-gradient(135deg, #00e68a, #00c853)' : 'rgba(255,255,255,0.05)',
                color: totalSets > 0 ? '#000' : '#fff',
                fontWeight: 700,
                fontSize: 14,
                minHeight: 48,
              }}
            >
              {saved ? '✅ Сохранено!' : `💾 Сохранить (${ruCount(totalSets, RU_APPROACHES)})`}
            </button>
            {saveError && (
              <div style={{ fontSize: 11, color: '#ef4444', textAlign: 'center', marginTop: 4 }}>{saveError}</div>
            )}
            {/* Психо-чек-ин (опционально): уверенность/активация/фокус сессии */}
            <MindsetCheckinInline date={localIsoDate()} sessionId={savedWid || undefined} />
            {/* Чек-ин мобильности (опционально): рутина/сессия + ROM */}
            <MobilityCheckinInline date={localIsoDate()} sessionId={savedWid || undefined} />
            {/* Чек-ин разминки (опционально): выполнена + качество */}
            <WarmupCheckinInline date={localIsoDate()} sessionId={savedWid || undefined} />
            {/* Чек-ин заминки (опционально): выполнена + качество */}
            <CooldownCheckinInline date={localIsoDate()} sessionId={savedWid || undefined} />
          </>
        )
      )}
    </div>
  );
};

export default QuickEntry;
