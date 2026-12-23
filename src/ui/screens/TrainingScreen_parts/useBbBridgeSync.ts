/**
 * useBbBridgeSync.ts — Extracted hook encapsulating BB-Auto planner-bridge subscription
 * & diagnostics payload handling (Wave 5 modularization of BbAutoConstructor.tsx).
 */
import { useEffect, useState } from 'react';
import {
  clearPlannerApply,
  getPlannerApply,
  subscribePlannerApply,
  type PlannerApply,
} from './planner-bridge';

export function useBbBridgeSync() {
  const [pendingBridge, setPendingBridge] = useState<PlannerApply | null>(() => {
    const p = getPlannerApply();
    return p && (p.kind === 'weakpoints' || p.kind === 'limiter' || p.kind === 'deload' || p.kind === 'pri' || p.kind === 'rir' || p.kind === 'tempo')
      ? p
      : null;
  });

  useEffect(() => {
    return subscribePlannerApply((payload) => {
      if (!payload) {
        setPendingBridge(null);
        return;
      }
      setPendingBridge(payload);
    });
  }, []);

  const dismissBridge = () => {
    clearPlannerApply();
    setPendingBridge(null);
  };

  return { pendingBridge, setPendingBridge, dismissBridge };
}
