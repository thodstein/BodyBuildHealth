/**
 * strength-sport-build-async.ts — сборка плана ТА/стронга вне главного потока.
 *
 * ЗАЧЕМ. Параметрический билдер строит недели × сессии × упражнения плюс
 * аудит объёма/INOL и прогноз пика — на телефоне это заметная синхронная
 * работа, то есть «замороженный» интерфейс на каждое «Собрать». Вынос в
 * Worker убирает фриз: главный поток отправляет вход + снимок хранилища и
 * получает готовый план.
 *
 * ПОЧЕМУ ЭТО БЕЗОПАСНО:
 *  • вход и выход — простые данные (план сериализуется/клонируется);
 *  • из хранилища сборка читает только `he_hrv_log` (см.
 *    `SS_WORKER_STORAGE_KEYS`) — снимок уходит в воркер, поэтому план в
 *    воркере совпадает с собранным в основном потоке (закреплено тестом).
 *    Чек-ины/дневник UI передаёт в input готовыми полями (`checkinScore`,
 *    `diaryTrend`) — воркер их из localStorage не читает.
 *
 * FALLBACK (обязателен): нет `Worker` (старый WebView, jsdom), ошибка
 * создания, DataCloneError, ответ `{ ok: false }`, падение воркера, ошибка
 * клонирования ответа или таймаут — считаем синхронно в основном потоке.
 * Пользователь никогда не остаётся без плана; при ошибке и синхронной сборки
 * промис отклоняется честно.
 */
import { buildStrengthSportPlan } from './strength-sport-builder.engine';
import type { StrengthSportInput, StrengthSportPlan } from './strength-sport.types';
import { SS_WORKER_STORAGE_KEYS } from './strength-sport-build-worker-handler';

const DEFAULT_TIMEOUT_MS = 30000;

export interface SSBuildAsyncOpts {
  timeoutMs?: number;
  deps?: {
    createWorker?: () => Worker | null;
    buildSync?: (input: StrengthSportInput) => StrengthSportPlan;
  };
}

export interface SSBuildAsyncResult {
  plan: StrengthSportPlan;
  usedWorker: boolean;
  fallbackReason?: string;
  ms: number;
}

interface PendingEntry {
  input: StrengthSportInput;
  buildSync: (input: StrengthSportInput) => StrengthSportPlan;
  t0: number;
  timer: ReturnType<typeof setTimeout> | null;
  done: boolean;
  resolve: (result: SSBuildAsyncResult) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let workerUnavailable = false;
let seq = 0;
const pending = new Map<number, PendingEntry>();

function asError(e: any): Error {
  return e instanceof Error ? e : new Error(String(e?.message || e || 'strength-sport-build-failed'));
}

function elapsed(t0: number): number {
  return Math.max(0, Date.now() - t0);
}

function readStorageSnapshot(): Record<string, string | null> {
  const snapshot: Record<string, string | null> = {};
  let ls: Storage | null = null;
  try {
    ls = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    ls = null; // приватный режим / заблокированное хранилище
  }
  for (const key of SS_WORKER_STORAGE_KEYS) {
    try {
      snapshot[key] = ls ? ls.getItem(key) : null;
    } catch {
      snapshot[key] = null;
    }
  }
  return snapshot;
}

function settleSuccess(entry: PendingEntry, plan: StrengthSportPlan): void {
  if (entry.done) return;
  entry.done = true;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  entry.resolve({ plan, usedWorker: true, ms: elapsed(entry.t0) });
}

function settleFallback(entry: PendingEntry, reason: string): void {
  if (entry.done) return;
  entry.done = true;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  try {
    const plan = entry.buildSync(entry.input);
    entry.resolve({ plan, usedWorker: false, fallbackReason: reason, ms: elapsed(entry.t0) });
  } catch (e: any) {
    entry.reject(asError(e));
  }
}

/** Закрыть/пометить воркер и посчитать все ожидающие задачи синхронно. */
function abortWorker(reason: string, markUnavailable: boolean): void {
  const w = worker;
  worker = null;
  if (markUnavailable) workerUnavailable = true;
  if (w) {
    try {
      w.terminate();
    } catch {
      /* ignore */
    }
  }
  const entries = Array.from(pending.values());
  pending.clear();
  for (const entry of entries) settleFallback(entry, reason);
}

function getWorker(createWorker?: () => Worker | null): { worker: Worker | null; reason?: string } {
  if (worker) return { worker };
  if (workerUnavailable) return { worker: null, reason: 'worker-unavailable' };

  let created: Worker | null;
  try {
    if (createWorker) {
      created = createWorker();
    } else if (typeof Worker !== 'undefined') {
      created = new Worker(new URL('./strength-sport-build.worker.ts', import.meta.url), { type: 'module' });
    } else {
      workerUnavailable = true;
      return { worker: null, reason: 'no-worker' };
    }
  } catch {
    workerUnavailable = true;
    return { worker: null, reason: 'worker-create-failed' };
  }
  if (!created) {
    workerUnavailable = true;
    return { worker: null, reason: 'no-worker' };
  }

  const w: any = created;
  w.onmessage = (event: MessageEvent) => {
    if (worker !== created) return;
    const data: any = event?.data || {};
    const id = data?.id;
    const entry = pending.get(id);
    if (!entry) return;
    if (data.ok === true && data.result && typeof data.result === 'object' && (data.result as any).plan) {
      pending.delete(id);
      settleSuccess(entry, (data.result as any).plan as StrengthSportPlan);
      return;
    }
    // ok:false или ответ без плана — воркер не смог собрать/склонировать
    // результат: закрываем/помечаем воркер, все ожидающие считаем синхронно.
    abortWorker(data.ok === true ? 'bad-worker-response' : 'worker-error', true);
  };
  w.onerror = () => {
    if (worker !== created) return;
    abortWorker('worker-error', true);
  };
  w.onmessageerror = () => {
    if (worker !== created) return;
    abortWorker('worker-message-error', true);
  };
  worker = created;
  return { worker: created };
}

/**
 * Собрать план ТА/стронга: в воркере, с синхронным fallback.
 * Возвращает план + диагностику (`usedWorker`, `fallbackReason`, `ms`).
 */
export async function buildStrengthPlanAsync(
  input: StrengthSportInput,
  opts: SSBuildAsyncOpts = {},
): Promise<SSBuildAsyncResult> {
  const t0 = Date.now();
  const buildSync = opts.deps?.buildSync ?? buildStrengthSportPlan;
  const timeoutMs =
    typeof opts.timeoutMs === 'number' && Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0
      ? opts.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  const resolved = getWorker(opts.deps?.createWorker);
  const w = resolved.worker;
  if (!w) {
    try {
      const plan = buildSync(input);
      return { plan, usedWorker: false, fallbackReason: resolved.reason || 'no-worker', ms: elapsed(t0) };
    } catch (e: any) {
      throw asError(e);
    }
  }

  const id = ++seq;
  const storage = readStorageSnapshot();
  return new Promise<SSBuildAsyncResult>((resolve, reject) => {
    const entry: PendingEntry = { input, buildSync, t0, timer: null, done: false, resolve, reject };
    entry.timer = setTimeout(() => {
      const cur = pending.get(id);
      if (!cur) return;
      pending.delete(id);
      // Зависший воркер прибиваем и сбрасываем очередь: остальные ожидающие
      // задачи считаем синхронно, а не держим до их собственных таймаутов.
      const dead = worker;
      worker = null;
      if (dead) {
        try {
          dead.terminate();
        } catch {
          /* ignore */
        }
      }
      if (pending.size > 0) {
        const rest = Array.from(pending.values());
        pending.clear();
        for (const restEntry of rest) settleFallback(restEntry, 'worker-timeout');
      }
      settleFallback(cur, 'timeout');
    }, timeoutMs);
    pending.set(id, entry);
    try {
      w.postMessage({ id, req: { kind: 'build', input }, storage });
    } catch {
      // DataCloneError и подобное — вход не клонируется: закрываем/помечаем
      // воркер, задача (и прочие ожидающие) считаются синхронно.
      abortWorker('post-message-failed', true);
    }
  });
}

/** Доступен ли фоновый воркер (для тестов и диагностики). */
export function isSSBuildWorkerSupported(): boolean {
  try {
    if (worker) return true;
    if (workerUnavailable) return false;
    return typeof Worker !== 'undefined';
  } catch {
    return false;
  }
}

/** Только для тестов: сбросить состояние клиента (воркер, очередь). */
export function _resetSSBuildWorkerForTests(): void {
  for (const [, entry] of pending) {
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.done = true;
  }
  pending.clear();
  if (worker) {
    try {
      worker.terminate();
    } catch {
      /* ignore */
    }
  }
  worker = null;
  workerUnavailable = false;
  seq = 0;
}
