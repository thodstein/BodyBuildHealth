/**
 * strength-sport-build-worker-handler.ts — чистая обработка задачи сборки плана ТА/стронга.
 *
 * Вынесено из `strength-sport-build.worker.ts`, чтобы логику можно было:
 *  • тестировать в jsdom без настоящего Worker;
 *  • переиспользовать в синхронном fallback.
 *
 * ЗАЧЕМ ВОРКЕР. Параметрическая сборка ТА/стронга — сотни миллисекунд
 * синхронной работы (сетка недель × сессий × упражнений, аудит объёма/INOL,
 * прогноз пика). На главном потоке это «замороженный» UI на телефоне.
 *
 * Волна 2A (TP-B-12): сборка (`buildStrengthSportPlan` и `buildStrengthSportCyclePlan`)
 * больше НЕ читает localStorage — HRV-история приходит снимком входа `hrvHistory`
 * (чек-ины/дневник UI также передаёт готовыми полями `checkinScore`, `diaryTrend`,
 * `hrvZone`). Поэтому worker = sync байт-в-байт без снимка хранилища.
 * Снимок/шим и `SS_WORKER_STORAGE_KEYS` оставлены для обратной совместимости
 * (внешние вызовы/старые тесты) и не влияют на результат сборки.
 */
import { buildStrengthSportPlan } from './strength-sport-builder.engine';
import type { StrengthSportInput, StrengthSportPlan } from './strength-sport.types';

export type SSTaskRequest = { kind: 'build'; input: any };

export interface SSTaskResult {
  plan: StrengthSportPlan;
  ms?: number;
}

/**
 * Исторический список ключей localStorage, которые сборка читала до волны 2A
 * (сейчас сборка storage-free; список оставлен для совместимости снапшота/ратчета).
 */
export const SS_WORKER_STORAGE_KEYS: readonly string[] = ['he_hrv_log'];

function makeStorageShim(snapshot: Record<string, string | null>) {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(snapshot || {})) {
    if (v != null) map.set(k, String(v));
  }
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  };
}

/**
 * Выполнить задачу со «снимком» localStorage вместо настоящего.
 * В воркере localStorage нет — шим просто появляется; в браузере/тестах
 * исходный объект/дескриптор восстанавливается в finally.
 */
function withSSStorageSnapshot<T>(snapshot: Record<string, string | null>, fn: () => T): T {
  const g: any = globalThis;
  let previous: PropertyDescriptor | undefined;
  try {
    previous = Object.getOwnPropertyDescriptor(g, 'localStorage');
  } catch {
    previous = undefined;
  }
  let installed = false;
  try {
    Object.defineProperty(g, 'localStorage', {
      value: makeStorageShim(snapshot),
      configurable: true,
      writable: true,
      enumerable: false,
    });
    installed = true;
  } catch {
    installed = false; // не смогли подменить — движок сработает на своём хранилище
  }
  try {
    return fn();
  } finally {
    if (installed) {
      try {
        if (previous) Object.defineProperty(g, 'localStorage', previous);
        else delete g.localStorage;
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Собрать план по задаче (чистая функция, без postMessage).
 * Бросает при неизвестной задаче/ошибке сборки — вызывающий (worker/caller)
 * ловит исключение и отдаёт `{ ok: false, error }` / синхронный fallback.
 */
export function handleStrengthSportWorkerRequest(
  req: SSTaskRequest,
  storageSnapshot: Record<string, string | null> = {},
): SSTaskResult {
  if (!req || req.kind !== 'build') {
    throw new Error(`Неизвестная задача сборки strength-sport: ${String((req as any)?.kind)}`);
  }
  const plan = withSSStorageSnapshot(storageSnapshot || {}, () =>
    buildStrengthSportPlan(req.input as StrengthSportInput),
  );
  return { plan };
}
