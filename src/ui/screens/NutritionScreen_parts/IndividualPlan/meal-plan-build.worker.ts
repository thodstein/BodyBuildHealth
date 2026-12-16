/// <reference lib="webworker" />
import { buildDayPlan } from './meal-plan-engine';
import {
  hydrateMealPlanInput,
  type MealPlanWorkerRequest,
  type MealPlanWorkerResponse,
} from './meal-plan-worker-codec';

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', (ev: MessageEvent<MealPlanWorkerRequest>) => {
    const { id, input } = ev.data || ({} as MealPlanWorkerRequest);
    try {
      const plan = buildDayPlan(hydrateMealPlanInput(input));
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
