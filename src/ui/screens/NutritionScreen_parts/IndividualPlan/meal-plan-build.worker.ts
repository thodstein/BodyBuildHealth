/// <reference lib="webworker" />
import { buildDayPlan, type MealPlanInput, type DayPlanV2 } from './meal-plan-engine';

export interface MealPlanWorkerRequest {
  id: number;
  input: Omit<MealPlanInput, 'excludedIds' | 'allergenTags'> & {
    excludedIds?: string[];
    allergenTags?: string[];
  };
}

export interface MealPlanWorkerResponse {
  id: number;
  ok: boolean;
  plan?: DayPlanV2;
  error?: string;
}

function hydrateInput(raw: MealPlanWorkerRequest['input']): MealPlanInput {
  return {
    ...raw,
    excludedIds: new Set<string>(Array.isArray(raw.excludedIds) ? raw.excludedIds : []),
    allergenTags: new Set<string>(Array.isArray(raw.allergenTags) ? raw.allergenTags : []),
  };
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', (ev: MessageEvent<MealPlanWorkerRequest>) => {
    const { id, input } = ev.data || ({} as MealPlanWorkerRequest);
    try {
      const plan = buildDayPlan(hydrateInput(input));
      const resp: MealPlanWorkerResponse = { id, ok: true, plan };
      self.postMessage(resp);
    } catch (err) {
      const resp: MealPlanWorkerResponse = {
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(resp);
    }
  });
}
