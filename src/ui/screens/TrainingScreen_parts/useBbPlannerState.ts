/**
 * useBbPlannerState.ts — Extracted BB-Auto persisted UI state helper & hook
 * (Wave 7 modularization companion to bb-auto-state-store.ts and useBbBridgeSync.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import { readBbAutoState, writeBbAutoState, type BbAutoPersistedState } from './bb-auto-state-store';

export type BbUiMode = 'basic' | 'normal' | 'pro';

export function normalizeBbUiMode(raw: unknown): BbUiMode {
  if (raw === 'basic' || raw === 'normal' || raw === 'pro') return raw;
  return 'normal';
}

export function useBbPlannerState(initialStep = 'params') {
  const [uiMode, setUiModeState] = useState<BbUiMode>(() => normalizeBbUiMode(readBbAutoState()?.uiMode));
  const [activeStep, setActiveStepState] = useState<string>(() => {
    const saved = readBbAutoState()?.step;
    return typeof saved === 'string' && saved.trim() ? saved : initialStep;
  });

  const persistPatch = useCallback((patch: Partial<BbAutoPersistedState>) => {
    const cur = readBbAutoState() ?? {};
    writeBbAutoState({ ...cur, ...patch });
  }, []);

  useEffect(() => {
    persistPatch({ uiMode, step: activeStep });
  }, [uiMode, activeStep, persistPatch]);

  return {
    uiMode,
    setUiMode: setUiModeState,
    activeStep,
    setActiveStep: setActiveStepState,
    persistPatch,
  };
}
