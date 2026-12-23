/**
 * useStrengthSportPlanHistory.ts — история правок плана (undo/redo), тосты, лист «Почему?»
 * и флаги раскрытия предупреждений (вынесено из StrengthSportPlanView.tsx).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  clonePlanSnapshot,
  createPlanHistory,
  recordPlanHistory,
  redoPlanHistory,
  undoPlanHistory,
  type SSPlanHistory,
} from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import {
  explainPlan,
  explainWeek,
  explainDay,
  explainExercise,
  explainSet,
  type StrengthSportExplanationNode,
} from '../../../engines/strength-sport/strength-sport-plan-explanations.engine';
import { planWeeksSignature } from './strength-sport-planview-helpers';
import { useSsT } from './strength-sport-i18n';
import { safeExplainNode } from './SsWhyNodeView';

export type SsReplanInfo = {
  tone: 'ok' | 'warn' | 'info';
  text: string;
  warnings: string[];
  /** Волна 20 (B-25): отпечаток факта журнала плана на момент применённой пересборки. */
  factSig?: string;
};

type UseStrengthSportPlanHistoryArgs = {
  plan: StrengthSportPlan;
  onReplaceExercise?: (next: StrengthSportPlan) => boolean | void;
  onUpdatePlan?: (next: StrengthSportPlan) => boolean | void;
  setMsg?: (s: string) => void;
};

export function useStrengthSportPlanHistory({
  plan,
  onReplaceExercise,
  onUpdatePlan,
  setMsg,
}: UseStrengthSportPlanHistoryArgs) {
  const { L } = useSsT();
  // Тост-таймер: один активный, чистим при unmount (иначе колбэк после teardown
  // среды/закрытия экрана дёргает setMsg у размонтированного родителя).
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    },
    [],
  );
  const doMsg = (m: string, ms = 1800) => {
    setMsg?.(m);
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => setMsg?.(''), ms);
  };
  /** Волна 6: история правок плана (undo/redo), сдвиг дат, прогресс недель, сравнение. */
  const [history, setHistoryState] = React.useState<SSPlanHistory>(() => createPlanHistory());
  const historyRef = React.useRef<SSPlanHistory>(history);
  const setHistory = (next: SSPlanHistory) => {
    historyRef.current = next;
    setHistoryState(next);
  };
  const [historyMsg, setHistoryMsg] = React.useState('');
  /** Волна 14: последний результат «Пересобрать остаток по журналу» (honest-статус под кнопкой). */
  const [replanInfo, setReplanInfo] = React.useState<{
    tone: 'ok' | 'warn' | 'info';
    text: string;
    warnings: string[];
    /** Волна 20 (B-25): отпечаток факта журнала плана на момент применённой пересборки. */
    factSig?: string;
  } | null>(null);
  /** Волна 19 (B-21): раскрытие полных списков buildWarnings и живой проверки плана. */
  const [buildWarningsExpanded, setBuildWarningsExpanded] = React.useState(false);
  const [validationExpanded, setValidationExpanded] = React.useState(false);
  React.useEffect(() => {
    setBuildWarningsExpanded(false);
    setValidationExpanded(false);
  }, [plan.id]);
  /** Волна 15 (ревью): подтверждение после «Применить выбранные ПМ» (честная синхронизация с мастером). */
  const [pmAppliedNote, setPmAppliedNote] = React.useState<string | null>(null);
  /** W5A: лист «Почему?» (L0–L5) — один экземпляр SsWhySheet на PlanView. */
  const [whySheet, setWhySheet] = React.useState<{
    title: string;
    level?: string;
    nodes: StrengthSportExplanationNode[];
  } | null>(null);
  const openWhyPlan = () =>
    setWhySheet({
      title: L('Почему такой план?', 'Why this plan?'),
      level: L('L0 · план', 'L0 · plan'),
      nodes: [safeExplainNode(() => explainPlan(plan, plan.inputSnapshot), 'Почему такой план?')],
    });
  const openWhyWeek = (weekNo: number) =>
    setWhySheet({
      title: L(`Почему неделя ${weekNo}?`, `Why week ${weekNo}?`),
      level: L('L1 · неделя', 'L1 · week'),
      nodes: [safeExplainNode(() => explainWeek(plan, weekNo, plan.inputSnapshot), `Неделя ${weekNo}`)],
    });
  const openWhyDay = (weekNo: number, dayNo: number) =>
    setWhySheet({
      title: L(`Почему день ${dayNo}?`, `Why day ${dayNo}?`),
      level: L('L2 · день', 'L2 · day'),
      nodes: [safeExplainNode(() => explainDay(plan, weekNo, dayNo, plan.inputSnapshot), `День ${dayNo}`)],
    });
  const openWhyExercise = (weekNo: number, dayNo: number, exIdx: number, exName: string) =>
    setWhySheet({
      title: L(`Почему: ${exName}`, `Why: ${exName}`),
      level: L('L3 · упражнение', 'L3 · exercise'),
      nodes: [
        safeExplainNode(() => explainExercise(plan, weekNo, dayNo, exIdx, plan.inputSnapshot), exName || 'Упражнение'),
      ],
    });
  const openWhyWeight = (weekNo: number, dayNo: number, exIdx: number, exName: string, setsCount: number) => {
    const total = Math.max(1, Number.isFinite(setsCount) ? Math.round(setsCount) : 0);
    const nodes = Array.from({ length: total }, (_, si) =>
      safeExplainNode(
        () => explainSet(plan, weekNo, dayNo, exIdx, si, plan.inputSnapshot),
        `Сет ${si + 1} · ${exName || 'упражнение'}`,
      ),
    );
    setWhySheet({
      title: L(`Как получился вес: ${exName}`, `How the weight was calculated: ${exName}`),
      level: L('L4 · сет/вес', 'L4 · set/weight'),
      nodes,
    });
  };
  /** Волна 16 (P2-1/P2-3): своё применение калибровки не должно гаситься эффектом [plan]
   *  как «внешняя правка»; храним workMax-сигнатуру ожидаемого плана. */
  const calibrationPendingWmRef = React.useRef<string | null>(null);
  const pendingBeforeRef = React.useRef<StrengthSportPlan | null>(null);
  const lastPlanRef = React.useRef<StrengthSportPlan>(plan);
  const lastPlanIdRef = React.useRef<string>(plan.id);
  /** Волна 14 (ревью): сигнатура недель плана, который вернула наша же пересборка остатка.
   *  Любое другое изменение plan с тем же id (undo/redo/замена/ручная правка) сбрасывает статус. */
  const replanAppliedSigRef = React.useRef<string | null>(null);
  const clearReplanInfo = () => {
    replanAppliedSigRef.current = null;
    setReplanInfo(null);
  };

  React.useEffect(() => {
    if (lastPlanIdRef.current !== plan.id) {
      lastPlanIdRef.current = plan.id;
      lastPlanRef.current = plan;
      pendingBeforeRef.current = null;
      const reset = createPlanHistory();
      historyRef.current = reset;
      setHistoryState(reset);
      setHistoryMsg('');
      clearReplanInfo();
      calibrationPendingWmRef.current = null;
      setPmAppliedNote(null);
      return;
    }
    const before = pendingBeforeRef.current;
    pendingBeforeRef.current = null;
    if (before && lastPlanRef.current !== plan && JSON.stringify(before) !== JSON.stringify(plan)) {
      const nextHist = recordPlanHistory(historyRef.current, before);
      historyRef.current = nextHist;
      setHistoryState(nextHist);
    }
    if (lastPlanRef.current !== plan) {
      const appliedSig = replanAppliedSigRef.current;
      const matchesReplan = appliedSig !== null && planWeeksSignature(plan) === appliedSig;
      const planChangedJson = JSON.stringify(lastPlanRef.current) !== JSON.stringify(plan);
      if (matchesReplan) {
        // Это результат нашего же commitWholePlan(res.plan): статус «Остаток пересобран» остаётся.
        replanAppliedSigRef.current = null;
      } else if (planChangedJson) {
        // План изменился вне пересборки (внешняя правка/загрузка) — старый статус устарел.
        replanAppliedSigRef.current = null;
        setReplanInfo(null);
      }
      if (planChangedJson) {
        // Волна 16 (P2-3): внешняя правка плана (не наше применение калибровки) сбрасывает
        // устаревшую строку «ПМ применены…».
        const expectedWm = calibrationPendingWmRef.current;
        calibrationPendingWmRef.current = null;
        const curWm = JSON.stringify(plan.workMax || {});
        if (expectedWm === null || expectedWm !== curWm) {
          setPmAppliedNote(null);
        }
      }
    }
    lastPlanRef.current = plan;
  }, [plan]);

  const rememberBeforeEdit = () => {
    pendingBeforeRef.current = clonePlanSnapshot(plan);
    setPmAppliedNote(null);
  };

  const commitWholePlan = (next: StrengthSportPlan): boolean => {
    let res: boolean | void = false;
    if (onUpdatePlan) res = onUpdatePlan(next);
    else if (onReplaceExercise) res = onReplaceExercise(next);
    else res = false;
    return res !== false;
  };

  const handleUndo = () => {
    const res = undoPlanHistory(historyRef.current, plan);
    if (!res.plan) return;
    pendingBeforeRef.current = null;
    clearReplanInfo();
    setPmAppliedNote(null);
    const ok = commitWholePlan(res.plan);
    if (!ok) {
      doMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'), 2400);
      setHistoryMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'));
      return;
    }
    setHistory(res.state);
    doMsg(L('↶ Правка отменена', '↶ Edit undone'), 1800);
    setHistoryMsg(L('↶ Правка отменена', '↶ Edit undone'));
  };

  const handleRedo = () => {
    const res = redoPlanHistory(historyRef.current, plan);
    if (!res.plan) return;
    pendingBeforeRef.current = null;
    clearReplanInfo();
    setPmAppliedNote(null);
    const ok = commitWholePlan(res.plan);
    if (!ok) {
      doMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'), 2400);
      setHistoryMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'));
      return;
    }
    setHistory(res.state);
    doMsg(L('↷ Правка повторена', '↷ Edit redone'), 1800);
    setHistoryMsg(L('↷ Правка повторена', '↷ Edit redone'));
  };

  return {
    doMsg,
    history,
    setHistory,
    historyMsg,
    setHistoryMsg,
    replanInfo,
    setReplanInfo,
    buildWarningsExpanded,
    setBuildWarningsExpanded,
    validationExpanded,
    setValidationExpanded,
    pmAppliedNote,
    setPmAppliedNote,
    whySheet,
    setWhySheet,
    openWhyPlan,
    openWhyWeek,
    openWhyDay,
    openWhyExercise,
    openWhyWeight,
    calibrationPendingWmRef,
    pendingBeforeRef,
    replanAppliedSigRef,
    clearReplanInfo,
    rememberBeforeEdit,
    commitWholePlan,
    handleUndo,
    handleRedo,
  };
}
