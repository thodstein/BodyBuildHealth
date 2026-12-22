/**
 * useStrengthSportPlanUi.ts — UI-состояние интерактивных панелей, свёрнутых дней/упражнений,
 * добавления/копирования упражнений и эффекты фокуса/сброса (вынесено из StrengthSportPlanView.tsx).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  searchAddableExercisesSS,
  type AddableExerciseOptionSS,
} from '../../../engines/strength-sport/strength-sport-plan-edit.engine';
import { SS_DEMO_ACK_STORAGE_KEY } from './strength-sport-planview-helpers';

export type SsAddStatus = { sessionKey: string; tone: 'ok' | 'warn' | 'err'; text: string };
export type SsCopyStatus = { key: string; tone: 'ok' | 'warn' | 'err'; text: string };
export type SsDupWeekConfirm = { week: number; sourceIdx: number };

type UseStrengthSportPlanUiArgs = {
  plan: StrengthSportPlan;
  expandedWeek: number | null;
  setPmDeselected: React.Dispatch<React.SetStateAction<Set<string>>>;
};

export function useStrengthSportPlanUi({ plan, expandedWeek, setPmDeselected }: UseStrengthSportPlanUiArgs) {
  /** Раскрытие дней/упражнений — как в ББ-плане: по умолчанию всё открыто. */
  const [collapsedDays, setCollapsedDays] = React.useState<Set<string>>(new Set());
  const [collapsedEx, setCollapsedEx] = React.useState<Set<string>>(new Set());
  const toggleDay = (key: string) =>
    setCollapsedDays((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const toggleEx = (key: string) =>
    setCollapsedEx((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  /** P1-1/P1-2: тренажёр тренировки и экран старта (открываются из экспортной карточки). */
  const [runnerOpen, setRunnerOpen] = React.useState(false);
  const [runnerFromLog, setRunnerFromLog] = React.useState(false);
  const [meetOpen, setMeetOpen] = React.useState(false);
  /** P1-8: ключ `${week}:${day}:${exerciseId}` упражнения, для которого открыт выбор замены. */
  const [replaceFor, setReplaceFor] = React.useState<string | null>(null);
  /** Волна 16: ключ упражнения, для которого открыто inline-подтверждение удаления. */
  const [removeFor, setRemoveFor] = React.useState<string | null>(null);
  /** Волна 17: ключ сессии `${week}:${day}`, где открыта панель «＋ Упражнение» из каталога. */
  const [addFor, setAddFor] = React.useState<string | null>(null);
  /** Волна 21 (B-5): inline-подтверждение дубля недели, когда в журнале есть логи недель > N. */
  const [dupWeekConfirm, setDupWeekConfirm] = React.useState<{ week: number; sourceIdx: number } | null>(null);
  /** Волна 21 (F-8): inline-редактор названия блока недели (номер недели + черновик). */
  const [phaseTitleFor, setPhaseTitleFor] = React.useState<number | null>(null);
  const [phaseTitleDraft, setPhaseTitleDraft] = React.useState('');
  const closePhaseTitleEditor = () => {
    setPhaseTitleFor(null);
    setPhaseTitleDraft('');
  };
  const [addQuery, setAddQuery] = React.useState('');
  const [addStatus, setAddStatus] = React.useState<{
    sessionKey: string;
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const ADD_LIMIT = 12;
  const addResults: AddableExerciseOptionSS[] = React.useMemo(
    () => searchAddableExercisesSS(addQuery, ADD_LIMIT, plan),
    [addQuery, plan],
  );
  const addPanelId = React.useId();
  const addSearchRef = React.useRef<HTMLInputElement | null>(null);
  const addBtnRefs = React.useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const addOpenerRef = React.useRef<{ key: string; el: HTMLButtonElement | null } | null>(null);
  const addReturnFocusRef = React.useRef(false);
  const addWasOpenRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const prev = addWasOpenRef.current;
    if (addFor) {
      if (prev !== addFor) {
        try {
          addSearchRef.current?.focus();
        } catch {}
      }
    } else if (prev && addReturnFocusRef.current) {
      addReturnFocusRef.current = false;
      const opener = addOpenerRef.current;
      if (opener && opener.key === prev) {
        try {
          opener.el?.focus();
        } catch {}
      }
    }
    addWasOpenRef.current = addFor;
    if (!addFor) addReturnFocusRef.current = false;
  }, [addFor]);
  /** Волна 18: inline-панель «Копировать в другую сессию» (ключ карточки, как removeKey). */
  const [copyFor, setCopyFor] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState<{
    key: string;
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  /** Волна 20 (B-17): фильтр целевых/исходных сессий в панели копирования упражнения. */
  const [copyFilter, setCopyFilter] = React.useState('');
  /** Волна 20 (F-12): выбор источника «из другой сессии» внутри панели копирования. */
  const [copySourceMode, setCopySourceMode] = React.useState(false);
  const [copySourceSession, setCopySourceSession] = React.useState<{ week: number; day: number } | null>(null);
  const [copySourcePick, setCopySourcePick] = React.useState<{
    week: number;
    day: number;
    exerciseId: string;
    occurrence: number;
    name: string;
  } | null>(null);
  const clearCopySource = () => {
    setCopySourceMode(false);
    setCopySourceSession(null);
    setCopySourcePick(null);
  };
  const closeCopyPanel = () => {
    setCopyFor(null);
    setCopyFilter('');
    clearCopySource();
  };
  const [demoAckForId, setDemoAckForId] = React.useState<string | null>(() => {
    try {
      return localStorage.getItem(SS_DEMO_ACK_STORAGE_KEY) === plan.id ? plan.id : null;
    } catch {
      return null;
    }
  });
  // Волна 15 (ревью): подтверждение демо-весов общее с Constructor (ключ хранит plan.id).
  const toggleDemoAck = () => {
    const next = demoAckForId === plan.id ? null : plan.id;
    setDemoAckForId(next);
    try {
      if (next) localStorage.setItem(SS_DEMO_ACK_STORAGE_KEY, next);
      else if (localStorage.getItem(SS_DEMO_ACK_STORAGE_KEY) === plan.id)
        localStorage.removeItem(SS_DEMO_ACK_STORAGE_KEY);
    } catch {
      // Хранилище недоступно — остаётся локальное состояние.
    }
  };
  // Сброс локального состояния при смене плана: иначе свёрнутые дни/упражнения,
  // открытый выбор замены, выбор калибровки и раннер/старт переезжают в чужой план.
  React.useEffect(() => {
    setCollapsedDays(new Set());
    setCollapsedEx(new Set());
    setReplaceFor(null);
    setRemoveFor(null);
    setAddFor(null);
    setAddQuery('');
    setAddStatus(null);
    setDupWeekConfirm(null);
    setPhaseTitleFor(null);
    setPhaseTitleDraft('');
    setCopyFor(null);
    setCopyStatus(null);
    setCopyFilter('');
    setCopySourceMode(false);
    setCopySourceSession(null);
    setCopySourcePick(null);
    addReturnFocusRef.current = false;
    addOpenerRef.current = null;
    setPmDeselected(new Set());
    try {
      setDemoAckForId(localStorage.getItem(SS_DEMO_ACK_STORAGE_KEY) === plan.id ? plan.id : null);
    } catch {
      setDemoAckForId(null);
    }
    setRunnerOpen(false);
    setRunnerFromLog(false);
    setMeetOpen(false);
  }, [plan.id]);
  // Волна 21: inline-подтверждение дубля недели и редактор названия блока закрываются
  // при смене/сворачивании недели и при любой правке плана (другом действии).
  React.useEffect(() => {
    setDupWeekConfirm(null);
    setPhaseTitleFor(null);
    setPhaseTitleDraft('');
  }, [expandedWeek, plan]);

  return {
    collapsedDays,
    setCollapsedDays,
    collapsedEx,
    setCollapsedEx,
    toggleDay,
    toggleEx,
    runnerOpen,
    setRunnerOpen,
    runnerFromLog,
    setRunnerFromLog,
    meetOpen,
    setMeetOpen,
    replaceFor,
    setReplaceFor,
    removeFor,
    setRemoveFor,
    addFor,
    setAddFor,
    dupWeekConfirm,
    setDupWeekConfirm,
    phaseTitleFor,
    setPhaseTitleFor,
    phaseTitleDraft,
    setPhaseTitleDraft,
    closePhaseTitleEditor,
    addQuery,
    setAddQuery,
    addStatus,
    setAddStatus,
    ADD_LIMIT,
    addResults,
    addPanelId,
    addSearchRef,
    addBtnRefs,
    addOpenerRef,
    addReturnFocusRef,
    addWasOpenRef,
    copyFor,
    setCopyFor,
    copyStatus,
    setCopyStatus,
    copyFilter,
    setCopyFilter,
    copySourceMode,
    setCopySourceMode,
    copySourceSession,
    setCopySourceSession,
    copySourcePick,
    setCopySourcePick,
    clearCopySource,
    closeCopyPanel,
    demoAckForId,
    setDemoAckForId,
    toggleDemoAck,
  };
}
