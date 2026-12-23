/**
 * useStrengthSportPlanAnnualHistory.ts — история правок годового плана (undo/redo),
 * commitAnnualChange и сдвиг дат плана (вынесено из StrengthSportPlanView.tsx).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  canRedoAnnualHistory,
  canUndoAnnualHistory,
  cloneAnnualSnapshot,
  createAnnualHistory,
  recordAnnualHistory,
  redoAnnualHistory,
  undoAnnualHistory,
  type AnnualSS,
  type AnnualSSHistory,
} from '../../../engines/strength-sport/strength-sport-annual';
import { planStartDateIso, shiftPlanDates } from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import { useSsT } from './strength-sport-i18n';

type UseStrengthSportPlanAnnualHistoryArgs = {
  annual: any;
  onAnnualChange: (ann: any) => boolean | void;
  plan: StrengthSportPlan;
  doMsg: (m: string, ms?: number) => void;
  rememberBeforeEdit: () => void;
  clearReplanInfo: () => void;
  commitWholePlan: (next: StrengthSportPlan) => boolean;
  pendingBeforeRef: React.MutableRefObject<StrengthSportPlan | null>;
};

export function useStrengthSportPlanAnnualHistory({
  annual,
  onAnnualChange,
  plan,
  doMsg,
  rememberBeforeEdit,
  clearReplanInfo,
  commitWholePlan,
  pendingBeforeRef,
}: UseStrengthSportPlanAnnualHistoryArgs) {
  const { L } = useSsT();
  /** Волна 9: история правок годового плана (undo/redo) — та же семантика, что у плана. */
  const [annualHistory, setAnnualHistoryState] = React.useState<AnnualSSHistory>(() => createAnnualHistory());
  const annualHistoryRef = React.useRef<AnnualSSHistory>(annualHistory);
  const setAnnualHistory = (next: AnnualSSHistory) => {
    annualHistoryRef.current = next;
    setAnnualHistoryState(next);
  };
  const [annualMsg, setAnnualMsg] = React.useState('');
  /** Очередь «до/после» коммитов годового редактора: history пишется только
   *  если пришедший annual совпал с ожидаемым «после» (отказ родителя/внешнее
   *  изменение → снимок отбрасывается, устаревшие снимки в историю не попадают). */
  const pendingAnnualQueueRef = React.useRef<Array<{ before: AnnualSS; after: AnnualSS }>>([]);
  const lastAnnualRef = React.useRef<any>(annual ?? null);
  const lastAnnualIdRef = React.useRef<string | null>(annual?.id ?? null);

  React.useEffect(() => {
    const cur = annual ?? null;
    const curId = cur?.id ?? null;
    if (lastAnnualIdRef.current !== curId) {
      lastAnnualIdRef.current = curId;
      lastAnnualRef.current = cur;
      pendingAnnualQueueRef.current = [];
      const reset = createAnnualHistory();
      annualHistoryRef.current = reset;
      setAnnualHistoryState(reset);
      setAnnualMsg('');
      return;
    }
    const queue = pendingAnnualQueueRef.current;
    pendingAnnualQueueRef.current = [];
    if (queue.length && lastAnnualRef.current !== cur) {
      const curJson = JSON.stringify(cur);
      let matched = -1;
      for (let i = 0; i < queue.length; i++) {
        if (JSON.stringify(queue[i].after) === curJson) matched = i;
      }
      if (matched >= 0) {
        let hist = annualHistoryRef.current;
        let prevAfter = '';
        for (let i = 0; i <= matched; i++) {
          const beforeJson = JSON.stringify(queue[i].before);
          if (i > 0 && beforeJson !== prevAfter) break;
          if (beforeJson !== JSON.stringify(queue[i].after)) hist = recordAnnualHistory(hist, queue[i].before);
          prevAfter = JSON.stringify(queue[i].after);
        }
        annualHistoryRef.current = hist;
        setAnnualHistoryState(hist);
      }
    }
    lastAnnualRef.current = cur;
  }, [annual]);

  const commitAnnualChange = (next: AnnualSS | null): boolean => {
    if (!next) return false;
    const before = annual && typeof annual === 'object' ? cloneAnnualSnapshot(annual as AnnualSS) : null;
    const entry = before ? { before, after: cloneAnnualSnapshot(next) } : null;
    if (entry) pendingAnnualQueueRef.current.push(entry);
    const res = onAnnualChange(next);
    if (res === false) {
      if (entry) {
        const q = pendingAnnualQueueRef.current;
        const i = q.lastIndexOf(entry);
        if (i >= 0) q.splice(i, 1);
      }
      setAnnualMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'));
      return false;
    }
    return true;
  };
  const annualCanUndo = canUndoAnnualHistory(annualHistory);
  const annualCanRedo = canRedoAnnualHistory(annualHistory);
  const applyAnnualHistoryStep = (kind: 'undo' | 'redo') => {
    if (!annual) return;
    const res =
      kind === 'undo'
        ? undoAnnualHistory(annualHistoryRef.current, annual as AnnualSS)
        : redoAnnualHistory(annualHistoryRef.current, annual as AnnualSS);
    if (!res.annual) return;
    pendingAnnualQueueRef.current = [];
    const applied = onAnnualChange(res.annual);
    if (applied === false) {
      // Родитель отказал (квота/хранилище): историю не двигаем, success-тост не показываем.
      setAnnualMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'));
      return;
    }
    setAnnualHistory(res.state);
    const msg =
      kind === 'undo'
        ? L('↶ Годовая правка отменена', '↶ Annual edit undone')
        : L('↷ Годовая правка повторена', '↷ Annual edit redone');
    setAnnualMsg(msg);
    doMsg(msg, 1800);
  };
  const handleAnnualUndo = () => applyAnnualHistoryStep('undo');
  const handleAnnualRedo = () => applyAnnualHistoryStep('redo');

  const handleShiftDates = (days: number) => {
    const next = shiftPlanDates(plan, days);
    if (!next) {
      doMsg(L('⚠ Дата старта не задана или некорректна', '⚠ Start date is not set or invalid'), 2200);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const ok = commitWholePlan(next);
    if (!ok) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'), 2400);
      return;
    }
    doMsg(
      L(
        `Даты сдвинуты: старт ${planStartDateIso(next) || '—'}`,
        `Dates shifted: start ${planStartDateIso(next) || '—'}`,
      ),
      2400,
    );
  };

  return {
    annualHistory,
    setAnnualHistory,
    annualMsg,
    setAnnualMsg,
    commitAnnualChange,
    applyAnnualHistoryStep,
    annualCanUndo,
    annualCanRedo,
    handleAnnualUndo,
    handleAnnualRedo,
    handleShiftDates,
  };
}
