import { buildDayPlan, type MealPlanInput, type DayPlanV2 } from './meal-plan-engine';
import type { MealPlanWorkerRequest, MealPlanWorkerResponse } from './meal-plan-build.worker';

let _worker: Worker | null = null;
let _seq = 1;
const _pending = new Map<
  number,
  { resolve: (plan: DayPlanV2) => void; reject: (err: unknown) => void }
>();

function canUseWebWorker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
  );
}

function getWorker(): Worker | null {
  if (!canUseWebWorker()) return null;
  if (_worker) return _worker;
  try {
    _worker = new Worker(new URL('./meal-plan-build.worker.ts', import.meta.url), { type: 'module' });
    _worker.addEventListener('message', (ev: MessageEvent<MealPlanWorkerResponse>) => {
      const data = ev.data;
      if (!data || typeof data.id !== 'number') return;
      const entry = _pending.get(data.id);
      if (!entry) return;
      _pending.delete(data.id);
      if (data.ok && data.plan) entry.resolve(data.plan);
      else entry.reject(new Error(data.error || 'Worker buildDayPlan failed'));
    });
    _worker.addEventListener('error', () => {
      for (const [, p] of _pending) {
        p.reject(new Error('MealPlan Worker runtime error'));
      }
      _pending.clear();
      try {
        _worker?.terminate();
      } catch {}
      _worker = null;
    });
    return _worker;
  } catch {
    _worker = null;
    return null;
  }
}

function serializeInput(input: MealPlanInput): MealPlanWorkerRequest['input'] {
  return {
    ...input,
    excludedIds: input.excludedIds ? Array.from(input.excludedIds) : [],
    allergenTags: input.allergenTags ? Array.from(input.allergenTags) : [],
  };
}

/**
 * Offloads buildDayPlan to a Web Worker in real browser environments,
 * with automatic synchronous fallback in Node/Vitest/SSR or on worker errors.
 */
export async function buildDayPlanAsync(input: MealPlanInput): Promise<DayPlanV2> {
  const worker = getWorker();
  if (!worker) {
    return buildDayPlan(input);
  }
  const id = _seq++;
  return new Promise<DayPlanV2>((resolve) => {
    const timer = setTimeout(() => {
      if (_pending.has(id)) {
        _pending.delete(id);
        resolve(buildDayPlan(input));
      }
    }, 15000);
    _pending.set(id, {
      resolve: (plan) => {
        clearTimeout(timer);
        resolve(plan);
      },
      reject: () => {
        clearTimeout(timer);
        resolve(buildDayPlan(input));
      },
    });
    try {
      worker.postMessage({ id, input: serializeInput(input) } satisfies MealPlanWorkerRequest);
    } catch {
      clearTimeout(timer);
      _pending.delete(id);
      resolve(buildDayPlan(input));
    }
  });
}
