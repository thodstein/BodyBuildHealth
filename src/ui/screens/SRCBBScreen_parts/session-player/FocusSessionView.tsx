/**
 * FocusSessionView.tsx — «Зал-фокус»: один подход — один экран.
 *
 * Листовой презентационный слой поверх существующего SessionPlayer: вся запись
 * подходов, автосейв, отдых, undo и движки остаются в родителе. Здесь только
 * крупные тап-цели, прошлый результат, рекомендация «следующий подход», быстрые
 * чипы, гибкий зал (+подход/+упражнение/порядок/типы), отдых 2.0 и голос.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerDay, PlayerSet, SessionSetValue } from '../SessionPlayer';
import type { WorkoutSetType, WorkoutSetSide } from '../../../../engines/workout-logger.engine';
import { SetNumberField } from './SetNumberField';
import { SetOptionalNumberField } from './SetOptionalNumberField';
import { SetNoteField } from './SetNoteField';
import { formatClock, useRestRemaining, useSessionElapsed, type RestClock, type SessionClock } from './clock';
import { ExerciseSwapSheet, type ExerciseSwapPick } from './ExerciseSwapSheet';
import { GymProfileSheet } from './GymProfileSheet';
import { FocusAddExerciseSheet, type FocusAddExerciseInput } from './FocusAddExerciseSheet';
import { SessionSfrFeedbackRow } from '../SessionSfrFeedbackRow';
import { formatPlateBreakdown, plateBreakdown, type GymProfile } from '../../../../engines/gym-profile.engine';
import { getProfileUnits, weightNumber, weightUnitLabel } from '../../../../core/profile-units';
import { inputWeightCanonical, inputWeightDisplay, localizeKgText } from './player-units';
import { liveHrLabel, type LiveHrState } from '../../../../engines/live-hr.engine';
import {
  adaptNextSetFromAnswer,
  buildAdaptationQuestion,
  clearNextSetAdaptation,
  loadNextSetAdaptation,
  nextSetAdaptationKey,
  saveNextSetAdaptation,
  suggestNextSet,
  type NextSetAnswer,
} from '../../../../engines/next-set-coach.engine';
import { buildDiceWorkout, rollDice, type DiceWorkout } from '../../../../engines/studios/dice-picker.engine';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';
import { CalisthenicsProgressionsBlock } from './CalisthenicsProgressionsBlock';
import type { VBTIntent } from '../../../../engines/pro/vbt.engine';
import {
  parseVoiceWorkoutCommand,
  voiceCommandLabel,
  type VoiceWorkoutCommand,
} from '../../../../engines/voice-workout-command.engine';
import { nativeSpeak, nativeStartDictation, nativeStopDictation } from '../../../../core/speech-native';
import { isCapacitorNative } from '../../../../core/app-platform';

export interface FocusLoggedSet {
  weight: number;
  reps: number;
  rir: number;
  rpe: number;
  rirMissing?: boolean;
  setType?: WorkoutSetType;
  side?: WorkoutSetSide;
  techniqueScore?: number;
  notes?: string;
  holdSec?: number | null;
  velocityMs?: number;
}

export interface FocusLivePr {
  exerciseName: string;
  weight: number;
  reps: number;
  e1rm: number;
  prevE1rm: number;
}

export interface FocusSessionViewProps {
  day: PlayerDay;
  loggedSets: Record<string, FocusLoggedSet>;
  currentExIdx: number;
  setValues: Record<string, SessionSetValue>;
  prefill: Record<string, SessionSetValue>;
  vel: Record<string, number>;
  mmcVals: Record<string, number>;
  exerciseBests: Record<string, { bestE1RM: number; weight: number; reps: number; date?: string }>;
  clock: SessionClock;
  sessionPaused: boolean;
  restClock: RestClock;
  restSourceLabel: string;
  restCountMode: 'timer' | 'stopwatch';
  onSetRestCountMode: (mode: 'timer' | 'stopwatch') => void;
  gymProfile: GymProfile;
  weightStepFor: (name: string) => number;
  supersetExercises: number[];
  vbtIntent: VBTIntent;
  readinessLevel?: 'green' | 'yellow' | 'red';
  swapInfoFor: (ei: number) => { swappedTo?: string; revertLocked?: boolean; takenNames: string[] };
  livePr?: FocusLivePr | null;
  onDismissLivePr?: () => void;
  liveHr?: LiveHrState;
  /** Явный запрос доступа к пульсу (кнопка «Включить пульс» в «Ещё»). */
  onHrRequestAccess?: () => void;
  onPatchSet: (ei: number, si: number, patch: Partial<SessionSetValue>) => void;
  onUpdateLoggedSetMeta: (ei: number, si: number, patch: { setType?: WorkoutSetType; side?: WorkoutSetSide }) => void;
  onLogSet: (
    ei: number,
    si: number,
    ov?: {
      weight: number;
      reps: number;
      rpe?: number;
      rir?: number;
      tempo?: string;
      techniqueScore?: number;
      notes?: string;
    },
  ) => boolean;
  onDeleteSet: (ei: number, si: number) => void;
  onSkipExercise: (ei: number) => void;
  onAddSet: (ei: number) => void;
  onDuplicateLastSet: (ei: number) => void;
  onReorder: (ei: number, dir: -1 | 1) => void;
  onAddExercise: (input: FocusAddExerciseInput) => boolean;
  onSwapPick: (ei: number, pick: ExerciseSwapPick) => void;
  onSwapPickInPlan: (ei: number, pick: ExerciseSwapPick) => void;
  onSwapRevert: (ei: number) => void;
  onRestDelta: (deltaSec: number) => void;
  getExerciseRestOverride: (ei: number) => number | undefined;
  onSetExerciseRest: (ei: number, seconds: number | null) => void;
  onSkipRest: () => void;
  onTogglePause: () => void;
  onOpenFullMode: () => void;
  onFinish: () => void;
  onGymProfileChanged: (profile: GymProfile) => void;
  onPatchVelocity: (key: string, value: number) => void;
  onPatchMmc: (key: string, value: number) => void;
  onChangeVbtIntent: (v: VBTIntent) => void;
}

const ACCENT = 'var(--accent, #00e68a)';
const SURFACE = 'var(--surface-1, #12161d)';
const WHITE = 'var(--text, #f8fafc)';
const MUTED = 'var(--text-dim, rgba(248,250,252,0.68))';
const BORDER = 'var(--border-subtle, rgba(255,255,255,0.08))';

const norm = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
const keyOf = (ei: number, si: number) => `${ei}_${si}`;

function fmtNum(n: number): string {
  if (!Number.isFinite(Number(n))) return '0';
  const r = Math.round(Number(n) * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}

const SET_TYPE_LABEL: Record<WorkoutSetType, string> = {
  warmup: 'Разминка',
  work: 'Рабочий',
  drop: 'Дроп',
  failure: 'Отказ',
};

/** «Брось кости»: 2 кубика d6 — 2 упражнения, грань задаёт число подходов. */
const DICE_COUNT = 2;
const DICE_SIDES = 6;
const DICE_GROUP_LABELS: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  legs: 'Ноги',
  arms: 'Руки',
  core: 'Кор',
  triceps: 'Трицепс',
  calves: 'Голени',
};

interface DicePoolExercise {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
}

function ruSetsWord(n: number): string {
  const abs = Math.abs(Math.round(n)) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 14) return 'подходов';
  if (last === 1) return 'подход';
  if (last >= 2 && last <= 4) return 'подхода';
  return 'подходов';
}

const PILL: React.CSSProperties = {
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 'var(--ath-radius, 14px)',
  border: `1px solid ${BORDER}`,
  background: 'var(--surface-2, #181d26)',
  color: WHITE,
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const PRIMARY: React.CSSProperties = {
  width: '100%',
  minHeight: 58,
  borderRadius: 'var(--ath-radius, 14px)',
  border: 'none',
  background: ACCENT,
  color: 'var(--accent-contrast, #06281c)',
  fontSize: 16,
  fontWeight: 900,
  cursor: 'pointer',
  boxShadow: 'none',
};

function FocusClock({ clock }: { clock: SessionClock }) {
  const elapsed = useSessionElapsed(clock);
  return (
    <span
      data-session="focus-clock"
      style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800, fontSize: 14, color: WHITE }}
    >
      {formatClock(elapsed)}
    </span>
  );
}

function FocusRestCard({
  clock,
  sourceLabel,
  countUp,
  onDelta,
  onSkip,
}: {
  clock: RestClock;
  sourceLabel: string;
  countUp?: boolean;
  onDelta: (delta: number) => void;
  onSkip: () => void;
}) {
  const remaining = useRestRemaining(clock);
  const warn = !countUp && remaining <= 10;
  // Пауза секундомера в первую секунду — валидный остаток 00:00.
  const paused = !clock.running && (remaining > 0 || (!!countUp && clock.exIdx >= 0));
  if (!clock.running && !paused) return null;
  const pct = clock.total > 0 ? Math.max(0, Math.min(100, ((clock.total - remaining) / clock.total) * 100)) : 0;
  return (
    <div
      data-session="focus-rest"
      style={{
        marginBottom: 10,
        padding: '10px 12px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: warn ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--accent-soft, rgba(0,230,138,0.14))',
        border: `1px solid ${warn ? 'var(--danger, #ff4757)' : 'var(--accent-line, rgba(0,230,138,0.45))'}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: warn ? 'var(--danger, #ff4757)' : ACCENT }}>
          ⏱{' '}
          {countUp
            ? paused
              ? 'Секундомер на паузе'
              : 'Секундомер'
            : paused
              ? 'Отдых на паузе'
              : warn
                ? 'Готовьтесь!'
                : 'Отдых'}
        </span>
        <span
          data-session="focus-rest-time"
          style={{
            fontSize: 32,
            lineHeight: 1,
            fontWeight: 900,
            color: warn ? 'var(--danger, #ff4757)' : WHITE,
            fontVariantNumeric: 'tabular-nums',
            flex: 1,
            textAlign: 'right',
          }}
        >
          {formatClock(remaining)}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
        <span style={{ fontSize: 10, color: MUTED, flex: 1, minWidth: 0 }}>{sourceLabel || 'План'}</span>
        <div
          style={{
            height: 4,
            flex: 1,
            maxWidth: 140,
            borderRadius: 2,
            background: 'var(--surface-3, #202733)',
            overflow: 'hidden',
          }}
        >
          <div style={{ width: `${pct}%`, height: '100%', background: warn ? 'var(--danger, #ff4757)' : ACCENT }} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: countUp ? '1fr' : '1fr 1fr 1.2fr', gap: 6, marginTop: 8 }}>
        {!countUp && (
          <>
            <button
              type="button"
              data-act="focus-rest-minus"
              onClick={() => onDelta(-15)}
              style={{ ...PILL, minHeight: 44 }}
              aria-label="Минус 15 секунд отдыха"
            >
              −15 с
            </button>
            <button
              type="button"
              data-act="focus-rest-plus"
              onClick={() => onDelta(15)}
              style={{ ...PILL, minHeight: 44 }}
              aria-label="Плюс 15 секунд отдыха"
            >
              +15 с
            </button>
          </>
        )}
        <button
          type="button"
          data-act="focus-rest-skip"
          onClick={onSkip}
          style={{
            minHeight: 44,
            ...PILL,
            borderColor: warn ? 'var(--danger, #ff4757)' : 'var(--accent-line, rgba(0,230,138,0.45))',
            color: warn ? 'var(--danger, #ff4757)' : ACCENT,
          }}
        >
          {countUp ? 'Стоп' : 'Пропустить'}
        </button>
      </div>
    </div>
  );
}

export const FocusSessionView: React.FC<FocusSessionViewProps> = (p) => {
  const units = getProfileUnits();
  const wText = (kg: number) => (units === 'imperial' ? weightNumber(kg, units) : fmtNum(kg));
  const focusList = useMemo(
    () => (p.day?.exercises || []).map((ex, ei) => ({ ex, ei })).filter(({ ex }) => !ex.warmupActivator),
    [p.day],
  );
  const posForExIdx = (idx: number): number => {
    if (idx < 0) return -1;
    return focusList.findIndex((x) => x.ei === idx);
  };
  const [viewPos, setViewPos] = useState(() => {
    const fromCurrent = posForExIdx(p.currentExIdx);
    return fromCurrent >= 0 ? fromCurrent : 0;
  });
  const [selectedSetIdx, setSelectedSetIdx] = useState<number | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapPicked, setSwapPicked] = useState<ExerciseSwapPick | null>(null);
  const [gymOpen, setGymOpen] = useState(false);
  const [addExOpen, setAddExOpen] = useState(false);
  const [pendingSelectName, setPendingSelectName] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const [voiceConfirm, setVoiceConfirm] = useState<{ weight: number; reps: number; rir?: number } | null>(null);
  const [adapt, setAdapt] = useState<{ key: string; answer: NextSetAnswer } | null>(null);
  const [diceOpen, setDiceOpen] = useState(false);
  const [diceGroup, setDiceGroup] = useState('');
  const [diceResult, setDiceResult] = useState<DiceWorkout<DicePoolExercise> | null>(null);
  const [diceRolls, setDiceRolls] = useState<number[]>([]);
  const [diceStatus, setDiceStatus] = useState('');
  const voiceHeardRef = useRef('');
  const voiceProcessedRef = useRef(false);
  const voiceActiveRef = useRef(false);

  useEffect(() => {
    const pos = posForExIdx(p.currentExIdx);
    if (pos >= 0) {
      setViewPos(pos);
      setSelectedSetIdx(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.currentExIdx]);

  useEffect(() => {
    setSelectedSetIdx(null);
    setMoreOpen(false);
    setSwapOpen(false);
    setSwapPicked(null);
  }, [viewPos]);

  useEffect(() => {
    if (!pendingSelectName) return;
    const found = focusList.findIndex(({ ex }) => norm(ex.name) === norm(pendingSelectName));
    if (found >= 0) {
      setViewPos(found);
      setSelectedSetIdx(null);
      setPendingSelectName('');
    }
  }, [focusList, pendingSelectName]);

  const safePos = focusList.length > 0 ? Math.max(0, Math.min(viewPos, focusList.length - 1)) : -1;
  const current = safePos >= 0 ? focusList[safePos] : null;
  const ex = current?.ex;
  const ei = current?.ei ?? -1;
  const targets = ex?.targetSets || [];
  const loggedInExCount = targets.reduce((n, _, si) => n + (p.loggedSets[keyOf(ei, si)] ? 1 : 0), 0);
  const firstUnlogged = targets.findIndex((_, si) => !p.loggedSets[keyOf(ei, si)]);
  const exerciseDone = targets.length > 0 && firstUnlogged < 0;
  const activeSetIdx =
    selectedSetIdx != null && selectedSetIdx >= 0 && selectedSetIdx < targets.length
      ? selectedSetIdx
      : firstUnlogged >= 0
        ? firstUnlogged
        : Math.max(0, targets.length - 1);
  const showEditor = !!ex && targets.length > 0 && (selectedSetIdx != null || !exerciseDone);
  const k = keyOf(ei, activeSetIdx);
  const target: PlayerSet | undefined = targets[activeSetIdx];
  const logged = p.loggedSets[k];
  const isLogged = !!logged;

  let totalSets = 0;
  let doneSets = 0;
  for (const { ex: e2, ei: eIdx } of focusList) {
    (e2.targetSets || []).forEach((_, si) => {
      totalSets += 1;
      if (p.loggedSets[keyOf(eIdx, si)]) doneSets += 1;
    });
  }
  const allDone = totalSets > 0 && doneSets >= totalSets;

  const display = useMemo(() => {
    const t: Partial<SessionSetValue> = target
      ? { weight: target.weight, reps: target.reps, rpe: 0, rir: target.rir }
      : { weight: 0, reps: 1, rpe: 0, rir: undefined };
    const prev = p.prefill[k] || {};
    const cur = p.setValues[k] || {};
    return {
      weight: Number(cur.weight ?? prev.weight ?? t.weight ?? 0),
      reps: Number(cur.reps ?? prev.reps ?? t.reps ?? 1),
      rpe: Number(cur.rpe ?? prev.rpe ?? t.rpe ?? 0) || 0,
      rir: cur.rir !== undefined ? cur.rir : prev.rir !== undefined && prev.rir !== null ? prev.rir : undefined,
      tempo: cur.tempo ?? prev.tempo ?? '',
      techniqueScore: cur.techniqueScore,
      notes: cur.notes ?? prev.notes ?? '',
      holdSec: cur.holdSec ?? prev.holdSec ?? undefined,
    };
  }, [k, p.prefill, p.setValues, target]);

  const activeSetValue = p.setValues[k] || {};
  const stepKg = ex ? p.weightStepFor(ex.name) : 2.5;

  // Последний фактический подход этого упражнения в текущей сессии + прошлый из истории.
  const lastActual = useMemo(() => {
    if (!ex) return null;
    const loggedEntries: { si: number; st: FocusLoggedSet }[] = [];
    (ex.targetSets || []).forEach((_, si) => {
      const st = p.loggedSets[keyOf(ei, si)];
      if (st) loggedEntries.push({ si, st });
    });
    const before = loggedEntries.filter((x) => x.si < activeSetIdx);
    const pick =
      before.length > 0
        ? before[before.length - 1]
        : loggedEntries.length > 0
          ? loggedEntries[loggedEntries.length - 1]
          : null;
    return pick ? pick.st : null;
  }, [activeSetIdx, ei, ex, p.loggedSets]);

  const prevSessionHint = p.prefill[k] || null;
  const best = ex ? p.exerciseBests[norm(ex.name)] || p.exerciseBests[ex.name] : undefined;

  const suggestion = useMemo(() => {
    if (!target) return null;
    if (!lastActual) return null;
    return suggestNextSet({
      target: { weight: target.weight, reps: target.reps, rir: target.rir ?? null },
      lastSet: {
        weight: lastActual.weight,
        reps: lastActual.reps,
        rpe: lastActual.rpe || 0,
        rir: lastActual.rir,
        rirMissing: lastActual.rirMissing === true,
        setType: lastActual.setType,
      },
      stepKg,
      readinessLevel: p.readinessLevel,
    });
  }, [lastActual, p.readinessLevel, stepKg, target]);

  // One-question адаптация (D-19): ответ привязан к упражнению и номеру подхода,
  // поэтому при переходе к следующему подходу/упражнению старый выбор не тянется.
  const adaptKey = ex ? nextSetAdaptationKey(ex.name, activeSetIdx) : '';
  useEffect(() => {
    if (!adaptKey) {
      setAdapt(null);
      return;
    }
    const stored = loadNextSetAdaptation(adaptKey);
    setAdapt(stored ? { key: adaptKey, answer: stored.answer } : null);
  }, [adaptKey]);
  const adaptAnswer: NextSetAnswer | null = adapt && adapt.key === adaptKey ? adapt.answer : null;
  const adaptQuestion = useMemo(() => buildAdaptationQuestion(), []);
  const adapted = useMemo(() => {
    if (!suggestion || !adaptAnswer) return null;
    return adaptNextSetFromAnswer(
      { weight: suggestion.weight, reps: suggestion.reps, rir: suggestion.rir },
      adaptAnswer,
    );
  }, [adaptAnswer, suggestion]);

  // «Брось кости»: пул и группы мышц из реального каталога упражнений.
  const dicePool = useMemo<DicePoolExercise[]>(
    () =>
      EXERCISE_CATALOG.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        muscleGroup: String(exercise.group || ''),
        equipment: String(exercise.equipment || ''),
      })),
    [],
  );
  const diceGroups = useMemo(() => {
    const seen = new Set<string>();
    const out: { key: string; label: string }[] = [];
    for (const exercise of dicePool) {
      const key = exercise.muscleGroup;
      if (!key || seen.has(key) || !DICE_GROUP_LABELS[key]) continue;
      seen.add(key);
      out.push({ key, label: DICE_GROUP_LABELS[key] });
    }
    return out;
  }, [dicePool]);

  const patch = (fields: Partial<SessionSetValue>) => {
    if (ei < 0 || !target) return;
    p.onPatchSet(ei, activeSetIdx, fields);
  };

  const pickAdaptAnswer = (answer: NextSetAnswer) => {
    if (!suggestion || !adaptKey) return;
    const next = adaptNextSetFromAnswer(
      { weight: suggestion.weight, reps: suggestion.reps, rir: suggestion.rir },
      answer,
    );
    setAdapt({ key: adaptKey, answer });
    saveNextSetAdaptation(adaptKey, { answer, weight: next.weight, reps: next.reps });
  };
  const resetAdaptAnswer = () => {
    setAdapt(null);
    if (adaptKey) clearNextSetAdaptation(adaptKey);
  };
  const rollDiceForSession = () => {
    const rolls = rollDice(DICE_COUNT, DICE_SIDES);
    const workout = buildDiceWorkout(dicePool, { rolls, muscleGroup: diceGroup || undefined });
    setDiceRolls(rolls);
    setDiceResult(workout);
    setDiceStatus('');
  };
  const addDiceToSession = () => {
    if (!diceResult || diceResult.exercises.length === 0) return;
    let added = 0;
    let existed = 0;
    let firstAdded = '';
    for (const item of diceResult.exercises) {
      const groupKey = item.exercise.muscleGroup;
      const ok = p.onAddExercise({
        name: item.exercise.name,
        muscleGroup: DICE_GROUP_LABELS[groupKey] || groupKey || 'Другое',
        pattern: groupKey,
        sets: item.sets,
        weight: 0,
        reps: 10,
        rir: 2,
      });
      if (ok) {
        added += 1;
        if (!firstAdded) firstAdded = item.exercise.name;
      } else {
        existed += 1;
      }
    }
    if (firstAdded) setPendingSelectName(firstAdded);
    setDiceStatus(
      added > 0
        ? `Добавлено упражнений: ${added}${existed > 0 ? ` · уже были в сессии: ${existed}` : ''}`
        : 'Все выбранные упражнения уже есть в сессии',
    );
  };

  const currentType: WorkoutSetType =
    (logged?.setType as WorkoutSetType | undefined) ||
    (activeSetValue.setType as WorkoutSetType | undefined) ||
    (target?.setType as WorkoutSetType | undefined) ||
    'work';
  const currentSide: WorkoutSetSide =
    (logged?.side as WorkoutSetSide | undefined) ||
    (activeSetValue.side as WorkoutSetSide | undefined) ||
    (target?.side as WorkoutSetSide | undefined) ||
    'B';
  const showSide = !!(ex && ((ex as any).unilateral || (ex as any).side || currentSide !== 'B'));

  const applySetType = (type: WorkoutSetType) => {
    if (ei < 0) return;
    if (isLogged) p.onUpdateLoggedSetMeta(ei, activeSetIdx, { setType: type });
    else patch({ setType: type });
  };
  const applySide = (side: WorkoutSetSide) => {
    if (ei < 0) return;
    if (isLogged) p.onUpdateLoggedSetMeta(ei, activeSetIdx, { side });
    else patch({ side });
  };

  const handleLog = () => {
    if (ei < 0 || !target) return;
    const ok = p.onLogSet(ei, activeSetIdx);
    if (!ok) return;
    if (selectedSetIdx != null && selectedSetIdx === activeSetIdx) setSelectedSetIdx(null);
    // Умный суперсет/круг: после подхода A1 переводим фокус к партнёру A2
    // (отдых между ними уже короткий — startRestTimer в родителе это учитывает).
    if (ex && ex.supersetGroup != null) {
      const group = ex.supersetGroup;
      const after = focusList
        .map((item, pos) => ({ item, pos }))
        .filter(({ item }) => item.ex.supersetGroup === group && item.ei !== ei);
      if (after.length > 0) {
        const nextInOrder = after.find(({ pos }) => pos > safePos) || after[0];
        if (nextInOrder) {
          setViewPos(nextInOrder.pos);
          setSelectedSetIdx(null);
        }
      }
    }
  };

  const goNextExercise = () => {
    if (focusList.length === 0) return;
    const start = safePos + 1;
    for (let offset = 0; offset < focusList.length; offset += 1) {
      const pos = (start + offset) % focusList.length;
      const item = focusList[pos];
      const hasUnlogged = (item.ex.targetSets || []).some((_, si) => !p.loggedSets[keyOf(item.ei, si)]);
      if (hasUnlogged && pos !== safePos) {
        setViewPos(pos);
        return;
      }
    }
    if (safePos < focusList.length - 1) setViewPos(safePos + 1);
  };

  const lastActualSource = (() => {
    if (prevSessionHint && prevSessionHint.weight != null && prevSessionHint.reps != null) {
      return { weight: prevSessionHint.weight, reps: prevSessionHint.reps, label: 'В прошлый раз' };
    }
    if (lastActual) {
      return { weight: lastActual.weight, reps: lastActual.reps, label: 'Прошлый подход' };
    }
    return null;
  })();

  const signedPlates =
    display.weight > 0 ? formatPlateBreakdown(plateBreakdown(display.weight, p.gymProfile), units) : '';

  // ── голосовые команды (APK) ──
  const processVoice = (rawText: string) => {
    const cmd = parseVoiceWorkoutCommand(rawText, units);
    if (cmd.type === 'rest_delta') {
      p.onRestDelta(cmd.deltaSec);
      setVoiceMessage(`Отдых: ${cmd.deltaSec > 0 ? '+' : '−'}${Math.abs(cmd.deltaSec)} с`);
      return;
    }
    if (cmd.type === 'rest_skip') {
      p.onSkipRest();
      setVoiceMessage('Отдых пропущен');
      return;
    }
    if (cmd.type === 'pause') {
      if (cmd.paused && !p.sessionPaused) p.onTogglePause();
      else if (!cmd.paused && p.sessionPaused) p.onTogglePause();
      setVoiceMessage(cmd.paused ? 'Тренировка на паузе' : 'Тренировка продолжается');
      return;
    }
    if (cmd.type === 'repeat_set') {
      if (lastActualSource) {
        patch({ weight: lastActualSource.weight, reps: lastActualSource.reps });
        setVoiceMessage(
          `Повтор: ${wText(lastActualSource.weight)} ${weightUnitLabel(units)} × ${lastActualSource.reps}`,
        );
      } else {
        setVoiceMessage('Нет прошлого подхода для повтора');
      }
      return;
    }
    if (cmd.type === 'log_set') {
      setVoiceConfirm({ weight: cmd.weight, reps: cmd.reps, ...(cmd.rir !== undefined ? { rir: cmd.rir } : {}) });
      setVoiceMessage(voiceCommandLabel(cmd, units));
      return;
    }
    const voiceExample =
      units === 'imperial' ? `запиши ${wText(82.5)} ${weightUnitLabel(units)} на 8` : 'запиши 82.5 на 8';
    setVoiceMessage(
      `Не понял команду. Скажите: «плюс 30 секунд», «пропустить отдых», «повтори подход» или «${voiceExample}»`,
    );
  };

  const startVoice = async () => {
    if (voiceListening) {
      await nativeStopDictation();
      setVoiceListening(false);
      return;
    }
    setVoiceMessage('Слушаю…');
    setVoiceConfirm(null);
    voiceHeardRef.current = '';
    voiceProcessedRef.current = false;
    voiceActiveRef.current = true;
    const finishOnce = () => {
      if (voiceProcessedRef.current) return;
      voiceProcessedRef.current = true;
      const heard = voiceHeardRef.current.trim();
      setVoiceListening(false);
      if (heard) processVoice(heard);
      else setVoiceMessage('Ничего не расслышал — попробуйте ещё раз');
    };
    try {
      const started = await nativeStartDictation('ru-RU', {
        onText: (text: string) => {
          if (text) voiceHeardRef.current = text;
        },
        onError: (code: string) => {
          if (voiceProcessedRef.current) return;
          voiceProcessedRef.current = true;
          setVoiceListening(false);
          setVoiceMessage(
            code === 'no-permission'
              ? 'Микрофон запрещён — разрешите доступ в настройках'
              : 'Не удалось распознать — попробуйте ещё раз',
          );
        },
        onEnd: () => {
          if (voiceActiveRef.current) finishOnce();
        },
      });
      if (!started) {
        voiceProcessedRef.current = true;
        setVoiceListening(false);
        setVoiceMessage('Голос недоступен на этом устройстве');
      } else {
        setVoiceListening(true);
      }
    } catch {
      voiceProcessedRef.current = true;
      setVoiceListening(false);
      setVoiceMessage('Голос недоступен на этом устройстве');
    }
  };

  const confirmVoiceLog = () => {
    if (!voiceConfirm || ei < 0 || !target) return;
    const cmd = voiceConfirm;
    setVoiceConfirm(null);
    const ok = p.onLogSet(ei, activeSetIdx, {
      weight: cmd.weight,
      reps: cmd.reps,
      ...(cmd.rir !== undefined ? { rir: cmd.rir } : {}),
    });
    setVoiceMessage(
      ok ? `Записано: ${wText(cmd.weight)} ${weightUnitLabel(units)} × ${cmd.reps}` : 'Не удалось записать подход',
    );
    const spoken =
      units === 'imperial'
        ? `Записано ${wText(cmd.weight)} ${weightUnitLabel(units)} на ${cmd.reps}`
        : `Записано ${wText(cmd.weight)} на ${cmd.reps}`;
    void nativeSpeak(ok ? spoken : 'Не удалось записать');
  };

  if (!ex) {
    return (
      <div
        data-session="focus-empty"
        style={{
          padding: 14,
          borderRadius: 'var(--ath-radius, 14px)',
          background: SURFACE,
          border: `1px solid ${BORDER}`,
        }}
      >
        <div style={{ color: WHITE, fontSize: 14, fontWeight: 800 }}>В плане дня нет упражнений</div>
        <button
          type="button"
          data-act="focus-add-exercise"
          onClick={() => setAddExOpen(true)}
          style={{ minHeight: 44, ...PILL, marginTop: 10 }}
        >
          ＋ Добавить упражнение
        </button>
        <FocusAddExerciseSheet
          open={addExOpen}
          takenNames={focusList.map((x) => x.ex.name)}
          onClose={() => setAddExOpen(false)}
          onAdd={(input) => {
            const ok = p.onAddExercise(input);
            if (ok) setPendingSelectName(input.name);
            return ok;
          }}
        />
      </div>
    );
  }

  const exerciseProgressText = `${doneSets}/${totalSets} подходов`;
  const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
  const liveHrExtra =
    p.liveHr && (p.liveHr.status === 'live' || p.liveHr.status === 'stale')
      ? [p.liveHr.source, p.liveHr.status === 'live' && p.liveHr.ageSec != null ? `${p.liveHr.ageSec} с назад` : null]
          .filter(Boolean)
          .join(' · ')
      : '';
  const supersetBadge =
    ex.supersetGroup != null
      ? `${String.fromCharCode(64 + (ex.supersetGroup % 26 || 1))}${(ex.supersetSlot ?? 0) + 2 - 1}`
      : '';

  return (
    <div data-session="focus-player" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Верхняя панель фокуса */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '4px 0',
        }}
      >
        <span
          style={{
            fontSize: 10,
            fontWeight: 900,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
            color: ACCENT,
            padding: '4px 8px',
            borderRadius: 999,
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
          }}
        >
          Зал-фокус
        </span>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: WHITE,
            flex: 1,
            minWidth: 80,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {exerciseProgressText} · {pct}%
        </span>
        {p.liveHr && (p.liveHr.status === 'live' || p.liveHr.status === 'stale') && p.liveHr.bpm != null && (
          <span
            data-session="focus-hr"
            data-hr-status={p.liveHr.status}
            aria-label={`Пульс ${p.liveHr.bpm}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '4px 8px',
              borderRadius: 999,
              border: `1px solid ${p.liveHr.status === 'live' ? 'var(--danger, #ff4757)' : BORDER}`,
              background:
                p.liveHr.status === 'live' ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-2, #181d26)',
              color: p.liveHr.status === 'live' ? 'var(--danger, #ff4757)' : MUTED,
              fontSize: 11,
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.2,
            }}
          >
            {`♥ ${p.liveHr.bpm}${p.liveHr.status === 'stale' ? ` · ${p.liveHr.ageSec ?? 0} с` : ''}`}
          </span>
        )}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span aria-hidden style={{ fontSize: 12 }}>
            ⏱
          </span>
          <FocusClock clock={p.clock} />
        </span>
        <button
          type="button"
          data-act="focus-pause"
          aria-pressed={p.sessionPaused}
          onClick={p.onTogglePause}
          style={{
            ...PILL,
            minHeight: 44,
            padding: '8px 10px',
            color: p.sessionPaused ? 'var(--warning, #ffa502)' : WHITE,
          }}
        >
          {p.sessionPaused ? '▶' : '⏸'}
        </button>
        {isCapacitorNative() && (
          <button
            type="button"
            data-act="focus-voice"
            aria-pressed={voiceListening}
            aria-label="Голосовая команда"
            onClick={() => void startVoice()}
            style={{
              ...PILL,
              minHeight: 44,
              padding: '8px 10px',
              borderColor: voiceListening ? 'var(--danger, #ff4757)' : BORDER,
              color: voiceListening ? 'var(--danger, #ff4757)' : WHITE,
            }}
          >
            {voiceListening ? '● Голос' : '🎙'}
          </button>
        )}
        <button
          type="button"
          data-act="focus-full-mode"
          onClick={p.onOpenFullMode}
          style={{ ...PILL, minHeight: 44, padding: '8px 10px', fontSize: 11 }}
        >
          Полный
        </button>
        <button
          type="button"
          data-act="focus-gym-profile"
          aria-label="Профиль зала"
          onClick={() => setGymOpen(true)}
          style={{ ...PILL, minHeight: 44, padding: '8px 10px', fontSize: 11 }}
        >
          🏋️ {p.gymProfile.name}
        </button>
        <button
          type="button"
          data-act="focus-finish"
          onClick={p.onFinish}
          style={{
            ...PILL,
            minHeight: 44,
            padding: '8px 10px',
            fontSize: 11,
            color: ACCENT,
            borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
          }}
        >
          ✓ Завершить
        </button>
      </div>

      <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-3, #202733)', overflow: 'hidden' }}>
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: allDone ? 'var(--accent, #00e68a)' : ACCENT,
            transition: 'width 0.25s ease',
          }}
        />
      </div>

      {p.sessionPaused && (
        <div
          data-session="focus-paused"
          role="status"
          style={{
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--warn-soft, rgba(255,165,2,0.14))',
            border: '1px solid var(--warning, #ffa502)',
            color: 'var(--warning, #ffa502)',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          ⏸ Тренировка на паузе — часы и отдых остановлены. Нажмите ▶, чтобы продолжить.
        </div>
      )}

      {voiceMessage && (
        <div
          data-session="focus-voice-message"
          role="status"
          style={{
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            border: '1px solid var(--info, #1e90ff)',
            color: 'var(--info, #1e90ff)',
            fontSize: 11,
            fontWeight: 600,
            lineHeight: 1.4,
          }}
        >
          🎙 {voiceMessage}
          {voiceConfirm && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                data-act="voice-confirm"
                onClick={confirmVoiceLog}
                style={{ ...PRIMARY, minHeight: 46, fontSize: 13, flex: 1 }}
              >
                {`✓ Записать ${wText(voiceConfirm.weight)}${units === 'imperial' ? ` ${weightUnitLabel(units)}` : ''}×${voiceConfirm.reps}`}
              </button>
              <button type="button" onClick={() => setVoiceConfirm(null)} style={{ ...PILL, minHeight: 46, flex: 1 }}>
                Отмена
              </button>
            </div>
          )}
        </div>
      )}

      {p.livePr && (
        <div
          data-session="focus-live-pr"
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--warn-soft, rgba(255,165,2,0.14))',
            border: '1px solid var(--warning, #ffa502)',
            color: 'var(--warning, #ffa502)',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <span style={{ fontSize: 18 }}>🏆</span>
          <span style={{ flex: 1, minWidth: 0, lineHeight: 1.35 }}>
            Новый рекорд: {p.livePr.exerciseName} · {wText(p.livePr.weight)}×{p.livePr.reps} · e1RM{' '}
            {wText(p.livePr.e1rm)} {weightUnitLabel(units)}
            {p.livePr.prevE1rm > 0 ? ` (было ${wText(p.livePr.prevE1rm)})` : ''}
          </span>
          {p.onDismissLivePr && (
            <button
              type="button"
              aria-label="Скрыть уведомление о рекорде"
              onClick={p.onDismissLivePr}
              style={{ ...PILL, minHeight: 44, minWidth: 44, padding: '6px 8px' }}
            >
              ✕
            </button>
          )}
        </div>
      )}

      <FocusRestCard
        clock={p.restClock}
        sourceLabel={p.restSourceLabel}
        countUp={p.restCountMode === 'stopwatch'}
        onDelta={p.onRestDelta}
        onSkip={p.onSkipRest}
      />

      {/* Навигация по упражнениям дня */}
      {focusList.length > 1 && (
        <div
          data-session="focus-ex-nav"
          style={{
            display: 'flex',
            flexWrap: 'nowrap',
            gap: 6,
            overflowX: 'auto',
            paddingBottom: 2,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {focusList.map(({ ex: item, ei: itemEi }, pos) => {
            const done = (item.targetSets || []).filter((_, si) => p.loggedSets[keyOf(itemEi, si)]).length;
            const total = (item.targetSets || []).length;
            const active = pos === safePos;
            return (
              <button
                key={`${itemEi}_${item.name}`}
                type="button"
                data-act="focus-ex-pick"
                aria-pressed={active}
                onClick={() => setViewPos(pos)}
                style={{
                  flex: '0 0 auto',
                  maxWidth: 170,
                  minHeight: 44,
                  padding: '7px 10px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                  background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  color: active ? ACCENT : WHITE,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {item.isExtra ? '＋ ' : ''}
                  {item.name}
                </span>
                <span
                  style={{
                    display: 'block',
                    fontSize: 9,
                    color: MUTED,
                    marginTop: 1,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {done}/{total} подх.
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Карточка текущего упражнения и подхода */}
      <div
        data-session="focus-card"
        style={{
          padding: 12,
          borderRadius: 'var(--ath-radius, 14px)',
          background: SURFACE,
          border: `1px solid var(--border-subtle, rgba(255,255,255,0.08))`,
          boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontSize: 10, fontWeight: 800, color: MUTED, letterSpacing: 0.3, textTransform: 'uppercase' }}
            >
              Упражнение {safePos + 1} из {focusList.length}
              {supersetBadge ? ` · суперсет ${supersetBadge}` : ''}
              {ex.isExtra ? ' · вне плана' : ''}
            </div>
            <h3
              data-session="focus-ex-name"
              style={{
                margin: '4px 0 0',
                fontSize: 21,
                lineHeight: 1.15,
                fontWeight: 900,
                color: WHITE,
                overflowWrap: 'anywhere',
              }}
            >
              {ex.name}
            </h3>
            <div style={{ marginTop: 3, fontSize: 11, color: MUTED }}>
              {ex.muscleGroup || 'Упражнение'}
              {ex.notes ? ` · ${localizeKgText(ex.notes, units)}` : ''}
            </div>
          </div>
          {target && (
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: MUTED, textTransform: 'uppercase' }}>Подход</div>
              <div
                data-session="focus-set-number"
                style={{
                  fontSize: 24,
                  fontWeight: 900,
                  color: ACCENT,
                  lineHeight: 1.05,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {activeSetIdx + 1}
                <span style={{ fontSize: 13, color: MUTED, fontWeight: 700 }}>/{targets.length}</span>
              </div>
            </div>
          )}
        </div>

        {targets.length === 0 && (
          <div
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-2, #181d26)',
              border: `1px solid ${BORDER}`,
            }}
          >
            <div style={{ fontSize: 12, color: WHITE, fontWeight: 700 }}>В плане нет подходов — «по самочувствию»</div>
            <button
              type="button"
              data-act="focus-add-set"
              onClick={() => p.onAddSet(ei)}
              style={{ ...PRIMARY, marginTop: 8, minHeight: 48, fontSize: 14 }}
            >
              ＋ Добавить подход
            </button>
          </div>
        )}

        {showEditor && target && (
          <>
            {/* Цель и прошлый результат */}
            <div
              data-session="focus-target-row"
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                marginTop: 10,
                padding: '8px 10px',
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                border: '1px solid var(--info, #1e90ff)',
                fontSize: 11,
                color: 'var(--info, #1e90ff)',
              }}
            >
              <span style={{ fontWeight: 800 }}>
                Цель: {wText(target.weight)} {weightUnitLabel(units)} × {target.reps} · RIR{' '}
                {target.rir != null ? target.rir : '—'}
              </span>
              {lastActualSource && (
                <span style={{ color: 'var(--info, #1e90ff)' }}>
                  · {lastActualSource.label}: {wText(lastActualSource.weight)}×{lastActualSource.reps}
                  {lastActual?.rpe
                    ? ` @ RPE ${lastActual.rpe}`
                    : lastActual && !lastActual.rirMissing
                      ? ` @ RIR ${lastActual.rir}`
                      : ''}
                </span>
              )}
              {!lastActual && prevSessionHint?.rir != null && !lastActualSource && (
                <span style={{ color: 'var(--info, #1e90ff)' }}>· прошлый RIR {prevSessionHint.rir}</span>
              )}
              {best && best.bestE1RM > 0 && (
                <span style={{ color: 'var(--info, #1e90ff)', fontWeight: 700 }}>
                  · лучший e1RM {wText(best.bestE1RM)} {weightUnitLabel(units)}
                </span>
              )}
            </div>

            {/* Быстрые чипы */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button
                type="button"
                data-act="focus-quick-plan"
                onClick={() => patch({ weight: target.weight, reps: target.reps })}
                style={{ minHeight: 44, ...PILL, fontSize: 11 }}
              >
                По плану {wText(target.weight)}×{target.reps}
              </button>
              {lastActualSource && (
                <button
                  type="button"
                  data-act="focus-quick-repeat"
                  onClick={() => patch({ weight: lastActualSource.weight, reps: lastActualSource.reps })}
                  style={{ minHeight: 44, ...PILL, fontSize: 11 }}
                >
                  Как в прошлый раз {wText(lastActualSource.weight)}×{lastActualSource.reps}
                </button>
              )}
              <button
                type="button"
                data-act="focus-quick-plus"
                onClick={() => patch({ weight: Math.max(0, Math.round((display.weight + stepKg) * 10) / 10) })}
                style={{
                  minHeight: 44,
                  ...PILL,
                  fontSize: 11,
                  color: ACCENT,
                  borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
                }}
              >
                +{wText(stepKg)} {weightUnitLabel(units)}
              </button>
            </div>

            {/* Рекомендация следующего подхода */}
            {suggestion && lastActual && (
              <div
                data-session="focus-next-suggestion"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>
                  Следующий подход: {wText(suggestion.weight)} {weightUnitLabel(units)} × {suggestion.reps}
                  {suggestion.rir != null ? ` · RIR ${suggestion.rir}` : ' · RIR —'}
                </div>
                <div style={{ fontSize: 10, color: MUTED, marginTop: 2, lineHeight: 1.35 }}>
                  {localizeKgText(suggestion.reason, units)}
                </div>
                {suggestion.actionable &&
                  (Math.abs(suggestion.weight - display.weight) >= 0.01 || suggestion.reps !== display.reps) && (
                    <button
                      type="button"
                      data-act="focus-apply-suggestion"
                      onClick={() => patch({ weight: suggestion.weight, reps: suggestion.reps })}
                      style={{
                        ...PILL,
                        marginTop: 6,
                        minHeight: 44,
                        fontSize: 11,
                        color: ACCENT,
                        borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
                      }}
                    >
                      Применить: {wText(suggestion.weight)} {weightUnitLabel(units)} × {suggestion.reps}
                    </button>
                  )}
              </div>
            )}

            {/* One-question адаптация следующего подхода (D-19) */}
            {!isLogged && suggestion && lastActual && (
              <div
                data-next-set-question="1"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-2, #181d26)',
                  border: `1px solid ${BORDER}`,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: WHITE }}>{adaptQuestion.text}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  {adaptQuestion.options.map((opt) => {
                    const active = adaptAnswer === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-next-set-answer={opt.id}
                        aria-pressed={active}
                        onClick={() => pickAdaptAnswer(opt.id)}
                        style={{
                          minHeight: 44,
                          flex: '1 1 80px',
                          padding: '8px 10px',
                          borderRadius: 999,
                          border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                          background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-1, #12161d)',
                          color: active ? ACCENT : WHITE,
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {adapted && adaptAnswer && (
                  <div
                    data-next-set-result="1"
                    style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${BORDER}` }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 900, color: ACCENT }}>
                      Следующий подход: {wText(adapted.weight)} {weightUnitLabel(units)} × {adapted.reps}
                    </div>
                    <div style={{ fontSize: 10, color: MUTED, marginTop: 2, lineHeight: 1.35 }}>
                      {localizeKgText(adapted.reason, units)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                      {adapted.changed && (
                        <button
                          type="button"
                          data-act="focus-adapt-apply"
                          onClick={() => patch({ weight: adapted.weight, reps: adapted.reps })}
                          style={{
                            minHeight: 44,
                            ...PILL,
                            fontSize: 11,
                            color: ACCENT,
                            borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
                          }}
                        >
                          Применить: {wText(adapted.weight)} {weightUnitLabel(units)} × {adapted.reps}
                        </button>
                      )}
                      <button
                        type="button"
                        data-act="focus-adapt-reset"
                        onClick={resetAdaptAnswer}
                        style={{ minHeight: 44, ...PILL, fontSize: 11 }}
                      >
                        Сбросить
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Крупные степперы вес/повторы */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
              <div
                style={{
                  padding: 8,
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-2, #181d26)',
                  border: `1px solid ${BORDER}`,
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: MUTED,
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    marginBottom: 4,
                  }}
                >
                  Вес, {weightUnitLabel(units)}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    data-act="focus-weight-minus"
                    aria-label={`Минус ${wText(stepKg)} ${weightUnitLabel(units)}`}
                    onClick={() => patch({ weight: Math.max(0, Math.round((display.weight - stepKg) * 10) / 10) })}
                    style={{
                      minHeight: 44,
                      width: 48,
                      height: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: `1px solid ${BORDER}`,
                      background: 'var(--surface-2, #181d26)',
                      color: WHITE,
                      fontSize: 22,
                      fontWeight: 900,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    −
                  </button>
                  <SetNumberField
                    value={inputWeightDisplay(display.weight, units)}
                    type="text"
                    inputMode="decimal"
                    min={0}
                    ariaLabel="вес"
                    onCommit={(n) => patch({ weight: inputWeightCanonical(Math.max(0, n), units) })}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      width: '100%',
                      boxSizing: 'border-box',
                      height: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: `1px solid ${BORDER}`,
                      background: 'var(--surface-2, #181d26)',
                      color: WHITE,
                      textAlign: 'center',
                      fontSize: 24,
                      fontWeight: 900,
                      fontVariantNumeric: 'tabular-nums',
                      padding: '4px 2px',
                    }}
                  />
                  <button
                    type="button"
                    data-act="focus-weight-plus"
                    aria-label={`Плюс ${wText(stepKg)} ${weightUnitLabel(units)}`}
                    onClick={() => patch({ weight: Math.round((display.weight + stepKg) * 10) / 10 })}
                    style={{
                      minHeight: 44,
                      width: 48,
                      height: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      color: ACCENT,
                      fontSize: 22,
                      fontWeight: 900,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
              <div
                style={{
                  padding: 8,
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-2, #181d26)',
                  border: `1px solid ${BORDER}`,
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: MUTED,
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    marginBottom: 4,
                  }}
                >
                  Повторы
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    data-act="focus-reps-minus"
                    aria-label="Минус одно повторение"
                    onClick={() => patch({ reps: Math.max(1, Math.round(display.reps) - 1) })}
                    style={{
                      minHeight: 44,
                      width: 48,
                      height: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: `1px solid ${BORDER}`,
                      background: 'var(--surface-2, #181d26)',
                      color: WHITE,
                      fontSize: 22,
                      fontWeight: 900,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    −
                  </button>
                  <SetNumberField
                    value={display.reps}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    ariaLabel="повт"
                    onCommit={(n) => patch({ reps: Math.max(1, Math.round(n)) })}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      width: '100%',
                      boxSizing: 'border-box',
                      height: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: `1px solid ${BORDER}`,
                      background: 'var(--surface-2, #181d26)',
                      color: WHITE,
                      textAlign: 'center',
                      fontSize: 24,
                      fontWeight: 900,
                      fontVariantNumeric: 'tabular-nums',
                      padding: '4px 2px',
                    }}
                  />
                  <button
                    type="button"
                    data-act="focus-reps-plus"
                    aria-label="Плюс одно повторение"
                    onClick={() => patch({ reps: Math.min(100, Math.round(display.reps) + 1) })}
                    style={{
                      minHeight: 44,
                      width: 48,
                      height: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      color: ACCENT,
                      fontSize: 22,
                      fontWeight: 900,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            {signedPlates && (
              <div style={{ fontSize: 10, color: MUTED, marginTop: 5, paddingLeft: 2 }}>🏋️ {signedPlates}</div>
            )}

            {/* Тип подхода и сторона */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 9 }}>
              <span style={{ fontSize: 9, fontWeight: 800, color: MUTED, textTransform: 'uppercase' }}>Тип</span>
              {(Object.keys(SET_TYPE_LABEL) as WorkoutSetType[]).map((type) => {
                const active = currentType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    data-act={`focus-set-type-${type}`}
                    aria-pressed={active}
                    onClick={() => applySetType(type)}
                    style={{
                      minHeight: 44,
                      padding: '7px 10px',
                      borderRadius: 999,
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {SET_TYPE_LABEL[type]}
                  </button>
                );
              })}
              {showSide && (
                <>
                  <span
                    style={{ fontSize: 9, fontWeight: 800, color: MUTED, textTransform: 'uppercase', marginLeft: 2 }}
                  >
                    Сторона
                  </span>
                  {(['L', 'R', 'B'] as WorkoutSetSide[]).map((side) => {
                    const active = currentSide === side;
                    return (
                      <button
                        key={side}
                        type="button"
                        data-act={`focus-side-${side}`}
                        aria-pressed={active}
                        onClick={() => applySide(side)}
                        style={{
                          minHeight: 44,
                          minWidth: 44,
                          padding: '7px 9px',
                          borderRadius: 999,
                          border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                          background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                          color: active ? ACCENT : WHITE,
                          fontSize: 11,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {side === 'L' ? 'Л' : side === 'R' ? 'П' : 'Оба'}
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {/* Большая кнопка записи */}
            <button
              type="button"
              data-act={isLogged ? 'focus-update-set' : 'focus-log-set'}
              onClick={handleLog}
              style={{ minHeight: 44, ...PRIMARY, marginTop: 10 }}
            >
              {isLogged ? '✓ Обновить подход' : '✓ Записать подход'}
            </button>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button
                type="button"
                data-act="focus-more"
                onClick={() => setMoreOpen(true)}
                style={{ minHeight: 44, ...PILL, flex: '1 1 96px', fontSize: 11 }}
              >
                Ещё: RPE · RIR · техника
              </button>
              {isLogged && (
                <button
                  type="button"
                  data-act="focus-delete-set"
                  onClick={() => {
                    p.onDeleteSet(ei, activeSetIdx);
                    setSelectedSetIdx(null);
                  }}
                  style={{
                    minHeight: 44,
                    ...PILL,
                    flex: '1 1 96px',
                    fontSize: 11,
                    color: 'var(--danger, #ff4757)',
                    borderColor: 'var(--danger, #ff4757)',
                  }}
                >
                  Удалить подход
                </button>
              )}
            </div>
          </>
        )}

        {/* Чипы подходов упражнения */}
        {targets.length > 0 && (
          <div
            data-session="focus-set-chips"
            style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingTop: 10, paddingBottom: 2 }}
          >
            {targets.map((t, si) => {
              const l = p.loggedSets[keyOf(ei, si)];
              const active = showEditor && si === activeSetIdx;
              const type = l?.setType as WorkoutSetType | undefined;
              return (
                <button
                  key={si}
                  type="button"
                  data-act="focus-set-chip"
                  data-set-index={si}
                  aria-pressed={active}
                  aria-label={
                    l
                      ? `Подход ${si + 1} записан: ${wText(l.weight)} на ${l.reps}`
                      : `Подход ${si + 1}: цель ${wText(t.weight)} на ${t.reps}`
                  }
                  onClick={() => setSelectedSetIdx(si)}
                  style={{
                    flex: '0 0 auto',
                    minHeight: 44,
                    minWidth: 58,
                    padding: '6px 10px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    border: active
                      ? `1px solid ${ACCENT}`
                      : l
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : `1px solid ${BORDER}`,
                    background: active
                      ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                      : l
                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                        : 'var(--surface-2, #181d26)',
                    color: active ? ACCENT : l ? 'var(--accent, #00e68a)' : WHITE,
                    fontSize: 11,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'block' }}>
                    {l ? '✓' : '№'}
                    {si + 1}
                    {t.setType === 'warmup' || type === 'warmup' ? ' · разм.' : ''}
                    {type === 'drop' || t.setType === 'drop' ? ' · дроп' : ''}
                    {type === 'failure' || t.setType === 'failure' ? ' · отказ' : ''}
                    {t.extra ? ' · +' : ''}
                  </span>
                  <span style={{ display: 'block', fontSize: 9, fontWeight: 600, color: MUTED, marginTop: 1 }}>
                    {l ? `${wText(l.weight)}×${l.reps}` : `${wText(t.weight)}×${t.reps}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Упражнение завершено / все подходы дня */}
        {exerciseDone && selectedSetIdx == null && (
          <div
            data-session="focus-ex-done"
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--accent, #00e68a)' }}>
              {allDone ? '✓ Все подходы дня записаны' : '✓ Упражнение выполнено'}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {!allDone && (
                <button
                  type="button"
                  data-act="focus-next-exercise"
                  onClick={goNextExercise}
                  style={{ ...PRIMARY, flex: '1 1 160px', minHeight: 48, fontSize: 13 }}
                >
                  Следующее упражнение →
                </button>
              )}
              {allDone && (
                <button
                  type="button"
                  data-act="focus-all-done"
                  onClick={p.onFinish}
                  style={{ ...PRIMARY, flex: '1 1 180px', minHeight: 50, fontSize: 14 }}
                >
                  ✓ Все подходы записаны — завершить
                </button>
              )}
              <button
                type="button"
                data-act="focus-add-set"
                onClick={() => p.onAddSet(ei)}
                style={{ minHeight: 44, ...PILL, flex: '1 1 110px', fontSize: 11 }}
              >
                ＋ Ещё подход
              </button>
            </div>
          </div>
        )}

        {/* Инструменты «гибкого зала» */}
        <div
          data-session="focus-tools"
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            marginTop: 10,
            paddingTop: 10,
            borderTop: `1px solid var(--border-subtle, rgba(255,255,255,0.08))`,
          }}
        >
          <button
            type="button"
            data-act="focus-add-set"
            onClick={() => p.onAddSet(ei)}
            style={{ minHeight: 44, ...PILL, fontSize: 11 }}
          >
            ＋ Подход
          </button>
          <button
            type="button"
            data-act="focus-duplicate-set"
            onClick={() => p.onDuplicateLastSet(ei)}
            style={{ minHeight: 44, ...PILL, fontSize: 11 }}
          >
            ⧉ Дубль
          </button>
          <button
            type="button"
            data-act="focus-swap"
            onClick={() => setSwapOpen(true)}
            style={{ minHeight: 44, ...PILL, fontSize: 11 }}
          >
            ⇄ Замена
          </button>
          <button
            type="button"
            data-act="focus-up"
            disabled={safePos <= 0}
            onClick={() => p.onReorder(ei, -1)}
            aria-label="Поднять упражнение выше"
            style={{ minHeight: 44, ...PILL, fontSize: 11, opacity: safePos <= 0 ? 0.4 : 1 }}
          >
            ↑
          </button>
          <button
            type="button"
            data-act="focus-down"
            disabled={safePos >= focusList.length - 1}
            onClick={() => p.onReorder(ei, 1)}
            aria-label="Опустить упражнение ниже"
            style={{ minHeight: 44, ...PILL, fontSize: 11, opacity: safePos >= focusList.length - 1 ? 0.4 : 1 }}
          >
            ↓
          </button>
          <button
            type="button"
            data-act="focus-add-exercise"
            onClick={() => setAddExOpen(true)}
            style={{ minHeight: 44, ...PILL, fontSize: 11 }}
          >
            ＋ Упражнение
          </button>
          <button
            type="button"
            data-act="focus-skip-exercise"
            onClick={() => p.onSkipExercise(ei)}
            style={{ minHeight: 44, ...PILL, fontSize: 11, color: MUTED }}
          >
            ⏭ Пропустить
          </button>
        </div>
      </div>

      {/* «Брось кости» (D-19): кубики выбирают упражнения и число подходов */}
      <div
        data-dice-panel="1"
        style={{
          padding: 10,
          borderRadius: 'var(--ath-radius, 14px)',
          background: SURFACE,
          border: `1px solid ${BORDER}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-dice-roll="1"
            aria-expanded={diceOpen}
            onClick={() => setDiceOpen((open) => !open)}
            style={{ ...PILL, minHeight: 44, fontSize: 12 }}
          >
            Брось кости
          </button>
          <span style={{ fontSize: 10, color: MUTED, flex: 1, minWidth: 120, lineHeight: 1.35 }}>
            Два кубика d6: выберут упражнения и число подходов
          </span>
        </div>
        {diceOpen && (
          <div data-dice-body="1" style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, marginBottom: 6 }}>Группа мышц</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Группа мышц для броска">
              <button
                type="button"
                data-act="dice-group"
                data-dice-group=""
                aria-pressed={diceGroup === ''}
                onClick={() => setDiceGroup('')}
                style={{
                  minHeight: 44,
                  padding: '7px 10px',
                  borderRadius: 999,
                  border: diceGroup === '' ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                  background:
                    diceGroup === '' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  color: diceGroup === '' ? ACCENT : WHITE,
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Все
              </button>
              {diceGroups.map((group) => {
                const active = diceGroup === group.key;
                return (
                  <button
                    key={group.key}
                    type="button"
                    data-act="dice-group"
                    data-dice-group={group.key}
                    aria-pressed={active}
                    onClick={() => setDiceGroup(group.key)}
                    style={{
                      minHeight: 44,
                      padding: '7px 10px',
                      borderRadius: 999,
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {group.label}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-act="dice-roll-submit"
                onClick={rollDiceForSession}
                style={{ ...PRIMARY, flex: '1 1 140px', minHeight: 44, fontSize: 13 }}
              >
                Бросить
              </button>
              {diceResult && (
                <button
                  type="button"
                  data-act="dice-clear"
                  onClick={() => {
                    setDiceResult(null);
                    setDiceRolls([]);
                    setDiceStatus('');
                  }}
                  style={{ minHeight: 44, ...PILL, fontSize: 11 }}
                >
                  Очистить
                </button>
              )}
            </div>
            {diceResult && (
              <div
                data-dice-result="1"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>
                  Выпало: {diceRolls.join(' + ')}
                  {diceRolls.length > 1 ? ` = ${diceRolls.reduce((sum, value) => sum + value, 0)}` : ''}
                </div>
                {diceResult.exercises.length === 0 ? (
                  <div style={{ fontSize: 11, color: MUTED, marginTop: 4 }}>В выбранной группе нет упражнений</div>
                ) : (
                  <>
                    <ul
                      style={{
                        listStyle: 'none',
                        margin: '6px 0 0',
                        padding: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {diceResult.exercises.map((item) => (
                        <li
                          key={item.exercise.id}
                          data-dice-exercise={item.exercise.id}
                          style={{
                            display: 'flex',
                            gap: 6,
                            justifyContent: 'space-between',
                            fontSize: 12,
                            fontWeight: 700,
                            color: WHITE,
                          }}
                        >
                          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.exercise.name}</span>
                          <span style={{ color: ACCENT, whiteSpace: 'nowrap' }}>
                            {item.sets} {ruSetsWord(item.sets)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div style={{ fontSize: 10, color: MUTED, marginTop: 4 }}>
                      Всего подходов: {diceResult.totalSets}
                    </div>
                    <button
                      type="button"
                      data-act="dice-add-session"
                      onClick={addDiceToSession}
                      style={{
                        minHeight: 44,
                        ...PILL,
                        marginTop: 8,
                        fontSize: 12,
                        color: ACCENT,
                        borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
                      }}
                    >
                      Добавить в сессию
                    </button>
                  </>
                )}
                {diceStatus && (
                  <div data-dice-status="1" role="status" style={{ fontSize: 10, color: MUTED, marginTop: 6 }}>
                    {diceStatus}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Калистеника: прогрессии (D-19) */}
      <CalisthenicsProgressionsBlock />

      {/* Ещё: RPE/RIR, техника, заметка, темп, холд, VBT, MMC/SFR */}
      {moreOpen && showEditor && target && (
        <div
          data-sheet="focus-more"
          role="dialog"
          aria-modal="true"
          aria-label="Дополнительные параметры подхода"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(6, 8, 12, 0.82)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '12px 12px calc(12px + env(safe-area-inset-bottom, 0px))',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 480,
              maxHeight: '88vh',
              overflowY: 'auto',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              borderRadius: 'var(--ath-radius, 14px)',
              padding: 14,
              boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ flex: 1, color: WHITE, fontSize: 14, fontWeight: 800 }}>
                Ещё · {ex.name} · подход {activeSetIdx + 1}
              </div>
              <button
                type="button"
                aria-label="Закрыть дополнительные параметры"
                onClick={() => setMoreOpen(false)}
                style={{ minHeight: 44, ...PILL, minWidth: 44, padding: '8px 10px' }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: 10, color: MUTED, lineHeight: 1.4, marginBottom: 10 }}>
              RPE/RIR — только фактические измерения; пустое поле = «нет данных», ноль — «до отказа».
            </div>
            {p.liveHr && (
              <div
                data-session="focus-hr-status"
                style={{
                  fontSize: 10,
                  color: MUTED,
                  marginBottom: 10,
                  lineHeight: 1.4,
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span>
                  {liveHrLabel(p.liveHr)}
                  {liveHrExtra ? ` · ${liveHrExtra}` : ''}
                </span>
                {p.liveHr.status === 'permission_denied' && p.onHrRequestAccess && (
                  <button
                    type="button"
                    data-act="focus-hr-enable"
                    onClick={p.onHrRequestAccess}
                    style={{ ...PILL, minHeight: 44, padding: '6px 10px', fontSize: 11 }}
                  >
                    Включить пульс
                  </button>
                )}
              </div>
            )}

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, marginBottom: 6 }}>RPE (усилие)</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {[6, 7, 8, 9, 10].map((v) => {
                const active = Math.round(display.rpe) === v;
                return (
                  <button
                    key={v}
                    type="button"
                    data-act={`focus-rpe-${v}`}
                    aria-pressed={active}
                    onClick={() => patch({ rpe: v, rirMissing: false })}
                    style={{
                      minHeight: 44,
                      minWidth: 48,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {v}
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>
              RIR (запас повторов)
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {[0, 1, 2, 3, 4].map((v) => {
                const active = !!(p.setValues[k]?.rir !== undefined && Number(p.setValues[k]?.rir) === v);
                return (
                  <button
                    key={v}
                    type="button"
                    data-act={`focus-rir-${v}`}
                    aria-pressed={active}
                    onClick={() => patch({ rir: v, rirMissing: false })}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {v}
                  </button>
                );
              })}
              <SetOptionalNumberField
                value={display.rir ?? null}
                min={0}
                max={10}
                ariaLabel="RIR факт"
                placeholder="RIR"
                style={{
                  width: 68,
                  height: 44,
                  borderRadius: 'var(--ath-radius, 14px)',
                  border: `1px solid ${BORDER}`,
                  background: 'var(--surface-2, #181d26)',
                  color: WHITE,
                  textAlign: 'center',
                  fontSize: 13,
                  fontWeight: 700,
                }}
                onCommit={(v) =>
                  patch(v == null ? { rir: undefined, rirMissing: true } : { rir: v, rirMissing: false })
                }
              />
            </div>

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>Режим отдыха</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['timer', '⏳ Таймер'],
                  ['stopwatch', '⏱ Секундомер'],
                ] as const
              ).map(([mode, label]) => {
                const active = p.restCountMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-act={`focus-rest-mode-${mode}`}
                    aria-pressed={active}
                    onClick={() => p.onSetRestCountMode(mode)}
                    style={{
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 999,
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>
              Отдых для этого упражнения
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(() => {
                const ov = p.getExerciseRestOverride(ei);
                const opts: Array<{ label: string; value: number | null }> = [
                  { label: 'По плану', value: null },
                  { label: '60 с', value: 60 },
                  { label: '90 с', value: 90 },
                  { label: '120 с', value: 120 },
                  { label: '180 с', value: 180 },
                ];
                return opts.map((opt) => {
                  const active = opt.value === null ? ov === undefined : ov === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      data-act={`focus-ex-rest-${opt.value === null ? 'plan' : opt.value}`}
                      aria-pressed={active}
                      onClick={() => p.onSetExerciseRest(ei, opt.value)}
                      style={{
                        minHeight: 44,
                        padding: '8px 10px',
                        borderRadius: 999,
                        border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                        background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                        color: active ? ACCENT : WHITE,
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                });
              })()}
            </div>

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>Техника</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[3, 4, 5].map((v) => {
                const active = display.techniqueScore === v;
                return (
                  <button
                    key={v}
                    type="button"
                    data-act={`focus-tech-${v}`}
                    aria-pressed={active}
                    onClick={() => patch({ techniqueScore: v })}
                    style={{
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 'var(--ath-radius, 14px)',
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {v}/5 · {v === 5 ? 'чисто' : v === 4 ? 'мелкие' : 'заметные'}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => patch({ techniqueScore: undefined })}
                style={{ minHeight: 44, ...PILL, fontSize: 11 }}
              >
                Снять
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
              <label style={{ fontSize: 10, color: MUTED, fontWeight: 700 }}>
                Темп (факт)
                <input
                  aria-label="Темп факт"
                  value={String(display.tempo ?? '')}
                  placeholder="3-1-1"
                  onChange={(e) => patch({ tempo: e.target.value })}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    minHeight: 44,
                    marginTop: 4,
                    borderRadius: 'var(--ath-radius, 14px)',
                    border: `1px solid ${BORDER}`,
                    background: 'var(--surface-2, #181d26)',
                    color: WHITE,
                    padding: '8px 10px',
                    fontSize: 13,
                  }}
                />
              </label>
              <label style={{ fontSize: 10, color: MUTED, fontWeight: 700 }}>
                Холд, сек
                <SetOptionalNumberField
                  value={display.holdSec ?? null}
                  min={1}
                  max={600}
                  ariaLabel="Секунды удержания"
                  placeholder="—"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    height: 44,
                    marginTop: 4,
                    borderRadius: 'var(--ath-radius, 14px)',
                    border: `1px solid ${BORDER}`,
                    background: 'var(--surface-2, #181d26)',
                    color: WHITE,
                    textAlign: 'center',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                  onCommit={(v) => patch({ holdSec: v })}
                />
              </label>
              <label style={{ fontSize: 10, color: MUTED, fontWeight: 700 }}>
                Скорость VBT, м/с
                <SetOptionalNumberField
                  value={p.vel[k] ?? null}
                  min={0.1}
                  max={5}
                  ariaLabel="Скорость штанги"
                  placeholder="—"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    height: 44,
                    marginTop: 4,
                    borderRadius: 'var(--ath-radius, 14px)',
                    border: `1px solid ${BORDER}`,
                    background: 'var(--surface-2, #181d26)',
                    color: WHITE,
                    textAlign: 'center',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                  onCommit={(v) => p.onPatchVelocity(k, v ?? 0)}
                />
              </label>
            </div>

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>VBT-намерение</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['strength', 'hypertrophy', 'power_heavy', 'speed'] as VBTIntent[]).map((it) => {
                const active = p.vbtIntent === it;
                const label =
                  it === 'strength'
                    ? 'Сила'
                    : it === 'hypertrophy'
                      ? 'Гипертрофия'
                      : it === 'power_heavy'
                        ? 'Мощь'
                        : 'Скорость';
                return (
                  <button
                    key={it}
                    type="button"
                    aria-pressed={active}
                    onClick={() => p.onChangeVbtIntent(it)}
                    style={{
                      minHeight: 44,
                      padding: '8px 10px',
                      borderRadius: 999,
                      border: active ? `1px solid ${ACCENT}` : `1px solid ${BORDER}`,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? ACCENT : WHITE,
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>Заметка к подходу</div>
            <SetNoteField
              value={String(display.notes ?? '')}
              ariaLabel="Заметка к подходу"
              placeholder="До 200 символов"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                minHeight: 44,
                borderRadius: 'var(--ath-radius, 14px)',
                border: `1px solid ${BORDER}`,
                background: 'var(--surface-2, #181d26)',
                color: WHITE,
                padding: '8px 10px',
                fontSize: 13,
              }}
              onCommit={(v) => patch({ notes: v })}
            />

            <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, margin: '10px 0 6px' }}>
              MMC / Пампинг / Суставы / Энергия
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {(
                [
                  ['mmc', 'MMC', 7],
                  ['pump', 'Пампинг', 6],
                  ['joint', 'Суставы', 0],
                  ['energy', 'Энергия', 7],
                ] as const
              ).map(([field, label, def]) => {
                const vk = `${k}_${field}`;
                return (
                  <label key={field} style={{ fontSize: 9, color: MUTED, fontWeight: 700 }}>
                    {label}
                    <input
                      type="number"
                      min={0}
                      max={10}
                      inputMode="numeric"
                      aria-label={label}
                      value={p.mmcVals[vk] ?? def}
                      onChange={(e) => p.onPatchMmc(vk, Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                      style={{
                        minHeight: 48,
                        width: '100%',
                        boxSizing: 'border-box',
                        height: 44,
                        marginTop: 4,
                        borderRadius: 'var(--ath-radius, 14px)',
                        border: `1px solid ${BORDER}`,
                        background: 'var(--surface-2, #181d26)',
                        color: WHITE,
                        textAlign: 'center',
                        fontSize: 13,
                      }}
                    />
                  </label>
                );
              })}
            </div>

            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: WHITE, marginBottom: 4 }}>
                Личный SFR по упражнению
              </div>
              <SessionSfrFeedbackRow exerciseId={ex.name} exerciseName={ex.name} muscle={ex.muscle} />
            </div>

            <button
              type="button"
              data-act="focus-more-done"
              onClick={() => setMoreOpen(false)}
              style={{ ...PRIMARY, marginTop: 12, minHeight: 48, fontSize: 14 }}
            >
              Готово
            </button>
          </div>
        </div>
      )}

      {/* Замена упражнения */}
      {swapOpen && (
        <div
          data-sheet="focus-swap"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(6, 8, 12, 0.82)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '12px 12px calc(12px + env(safe-area-inset-bottom, 0px))',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwapOpen(false);
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 480,
              maxHeight: '86vh',
              overflowY: 'auto',
              background: 'var(--surface-1, #12161d)',
              borderRadius: 'var(--ath-radius, 14px)',
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              padding: 12,
            }}
          >
            {swapPicked ? (
              <div data-session="swap-scope" style={{ padding: 6 }}>
                <div style={{ fontSize: 14, fontWeight: 900, color: WHITE, lineHeight: 1.3 }}>
                  Заменить «{ex.name}» на «{swapPicked.name}»?
                </div>
                <div style={{ fontSize: 11, color: MUTED, marginTop: 4, lineHeight: 1.4 }}>
                  «Только сегодня» — план не меняется. «Заменить в плане» — заменим это упражнение во всех днях плана
                  после завершения тренировки.
                </div>
                {loggedInExCount > 0 && (
                  <div
                    data-session="swap-logged-note"
                    style={{
                      fontSize: 11,
                      color: 'var(--warning, #ffa502)',
                      marginTop: 6,
                      lineHeight: 1.4,
                      padding: '7px 9px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      border: '1px solid var(--warning, #ffa502)',
                    }}
                  >
                    Уже записано {loggedInExCount} подх.: они останутся за «{ex.name}», а «{swapPicked.name}» начнётся с
                    подхода 1.
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                  <button
                    type="button"
                    data-act="swap-scope-today"
                    onClick={() => {
                      p.onSwapPick(ei, swapPicked);
                      setSwapPicked(null);
                      setSwapOpen(false);
                    }}
                    style={{ ...PRIMARY, minHeight: 48, fontSize: 14 }}
                  >
                    Только сегодня
                  </button>
                  <button
                    type="button"
                    data-act="swap-scope-plan"
                    onClick={() => {
                      if (!ex.isExtra) p.onSwapPickInPlan(ei, swapPicked);
                      p.onSwapPick(ei, swapPicked);
                      setSwapPicked(null);
                      setSwapOpen(false);
                    }}
                    style={{
                      ...PILL,
                      minHeight: 48,
                      fontSize: 13,
                      color: ACCENT,
                      borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
                    }}
                  >
                    Заменить в плане
                  </button>
                  <button
                    type="button"
                    data-act="swap-scope-back"
                    onClick={() => setSwapPicked(null)}
                    style={{ ...PILL, minHeight: 44, fontSize: 12 }}
                  >
                    ← Назад к списку
                  </button>
                </div>
              </div>
            ) : (
              <ExerciseSwapSheet
                original={ex.name}
                group={ex.muscleGroup}
                taken={p.swapInfoFor(ei).takenNames.filter((n) => norm(n) !== norm(ex.name))}
                swappedTo={p.swapInfoFor(ei).swappedTo}
                revertLocked={p.swapInfoFor(ei).revertLocked}
                onPick={(pick) => setSwapPicked(pick)}
                onRevert={() => {
                  p.onSwapRevert(ei);
                  setSwapOpen(false);
                }}
                onCancel={() => {
                  setSwapPicked(null);
                  setSwapOpen(false);
                }}
              />
            )}
          </div>
        </div>
      )}

      <FocusAddExerciseSheet
        open={addExOpen}
        takenNames={focusList.map((x) => x.ex.name)}
        onClose={() => setAddExOpen(false)}
        onAdd={(input) => {
          const ok = p.onAddExercise(input);
          if (ok) setPendingSelectName(input.name);
          return ok;
        }}
      />

      <GymProfileSheet
        open={gymOpen}
        onClose={() => setGymOpen(false)}
        onProfileChanged={(profile) => p.onGymProfileChanged(profile)}
      />
    </div>
  );
};
