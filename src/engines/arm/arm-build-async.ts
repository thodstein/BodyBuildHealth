/**
 * arm-build-async.ts — сборка ARM-плана (год и один план) вне главного потока.
 *
 * Год ARM-конструктора — это N последовательных `buildArmBlock` (база/сила/
 * пик/тейпер), а один план — `buildArmPlan(input)`; на телефоне это заметная
 * синхронная работа. Выносим в Worker по образцу `bb-build-async.ts`:
 * главный поток отправляет данные задачи и получает готовый результат.
 *
 * Хранилища на пути сборки нет (`arm-annual`/`arm-builder` чистые, все данные
 * уже в запросе/`input`), поэтому снимок localStorage, как у BB, не требуется.
 *
 * Протокол: `{ id, blocks, level }` — годовая задача (как раньше);
 * `{ id, kind: 'build', input }` — сборка одного плана. Задачи разных видов
 * разделены по `id` в общем pending и могут идти параллельно.
 *
 * FALLBACK (обязателен): нет `Worker` (старый WebView, jsdom), ошибка
 * создания, DataCloneError, падение воркера, messageerror или таймаут —
 * считаем синхронно в основном потоке. Пользователь никогда не остаётся без
 * результата; при ошибке и синхронной сборки промис отклоняется честно.
 */
import { buildArmPlan } from './arm-builder.engine';
import {
  runArmYearTask,
  type ArmBuildTaskRequest,
  type ArmYearTaskRequest,
  type ArmYearTaskRow,
} from './arm-build-worker-handler';
import type { ArmBuilderInput, ArmPlan } from './arm-types';

const DEFAULT_TIMEOUT_MS = 30000;

interface PendingBase {
  timer: ReturnType<typeof setTimeout> | null;
  done: boolean;
}

interface PendingYearEntry extends PendingBase {
  kind: 'year';
  req: ArmYearTaskRequest;
  resolve: (rows: ArmYearTaskRow[]) => void;
  reject: (error: Error) => void;
}

interface PendingBuildEntry extends PendingBase {
  kind: 'build';
  input: ArmBuilderInput;
  resolve: (plan: ArmPlan) => void;
  reject: (error: Error) => void;
}

type PendingEntry = PendingYearEntry | PendingBuildEntry;

let worker: Worker | null = null;
let workerUnavailable = false;
let workerTimeouts = 0;
let seq = 0;
const pending = new Map<number, PendingEntry>();

function asError(e: any): Error {
  return e instanceof Error ? e : new Error(String(e?.message || e || 'arm-build-failed'));
}

/** Синхронная годовая сборка — путь fallback (всё в одном месте с воркером). */
function runSyncYear(req: ArmYearTaskRequest): ArmYearTaskRow[] {
  const res = runArmYearTask(req);
  if (!res.ok) throw new Error(res.error);
  return res.result;
}

/** Синхронная сборка одного плана — путь fallback. */
function runSyncBuild(input: ArmBuilderInput): ArmPlan {
  return buildArmPlan(input);
}

function clearTimer(entry: PendingEntry): void {
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
}

/** Успешный ответ воркера (форма payload проверена вызывающим). */
function settleResolved(entry: PendingEntry, payload: ArmYearTaskRow[] | ArmPlan): void {
  if (entry.done) return;
  entry.done = true;
  clearTimer(entry);
  if (entry.kind === 'year') entry.resolve(payload as ArmYearTaskRow[]);
  else entry.resolve(payload as ArmPlan);
}

/** Синхронный fallback в основном потоке для конкретной задачи. */
function settleSync(entry: PendingEntry): void {
  if (entry.done) return;
  entry.done = true;
  clearTimer(entry);
  try {
    if (entry.kind === 'year') entry.resolve(runSyncYear(entry.req));
    else entry.resolve(runSyncBuild(entry.input));
  } catch (e: any) {
    entry.reject(asError(e));
  }
}

/** Падение воркера: все ожидающие задачи (оба вида) честно считаем синхронно. */
function failAll(): void {
  const entries = Array.from(pending.values());
  pending.clear();
  for (const entry of entries) settleSync(entry);
}

function getWorker(): Worker | null {
  if (worker) return worker;
  if (workerUnavailable) return null;
  try {
    if (typeof Worker === 'undefined') {
      workerUnavailable = true;
      return null;
    }
    const created = new Worker(new URL('./arm-build.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent) => {
      if (worker !== created) return;
      const data: any = event?.data || {};
      const entry = pending.get(data.id);
      if (!entry) return;
      if (entry.kind === 'year') {
        if (data.ok === true && Array.isArray(data.result)) {
          pending.delete(data.id);
          settleResolved(entry, data.result as ArmYearTaskRow[]);
          return;
        }
      } else if (data.ok === true && data.plan && typeof data.plan === 'object') {
        pending.delete(data.id);
        settleResolved(entry, data.plan as ArmPlan);
        return;
      }
      // Воркер не смог собрать/склонировать результат — честный fallback.
      pending.delete(data.id);
      settleSync(entry);
    };
    created.onerror = () => {
      if (worker !== created) return;
      workerUnavailable = true;
      try {
        created.terminate();
      } catch {
        /* ignore */
      }
      worker = null;
      failAll();
    };
    created.onmessageerror = () => {
      if (worker !== created) return;
      workerUnavailable = true;
      try {
        created.terminate();
      } catch {
        /* ignore */
      }
      worker = null;
      failAll();
    };
    worker = created;
    return created;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

/**
 * Отправить задачу в воркер; при ошибке клонирования входа или таймауте
 * задача (и при зависании воркера — все остальные) честно уходит в sync.
 */
function dispatchPending<T extends object>(
  w: Worker,
  id: number,
  entry: PendingEntry,
  payload: T,
  timeoutMs: number,
): void {
  pending.set(id, entry);
  entry.timer = setTimeout(() => {
    if (entry.done) return;
    if (pending.get(id) !== entry) return;
    pending.delete(id);
    // Зависший воркер прибиваем и сбрасываем очередь: остальные ожидающие
    // задачи считаем синхронно, а не держим до их собственных таймаутов.
    if (worker) {
      try {
        worker.terminate();
      } catch {
        /* ignore */
      }
      worker = null;
    }
    // После повторного таймаута не пересоздаём заведомо зависший worker на каждый клик:
    // остаток сессии собираем синхронно. Первый таймаут даёт один шанс новому worker.
    workerTimeouts++;
    if (workerTimeouts >= 2) workerUnavailable = true;
    if (pending.size > 0) failAll();
    settleSync(entry);
  }, timeoutMs);
  try {
    w.postMessage({ ...payload, id });
  } catch {
    // DataCloneError и подобное — вход не клонируется, собираем на месте.
    if (pending.get(id) === entry) pending.delete(id);
    clearTimer(entry);
    settleSync(entry);
  }
}

/** Собрать год ARM-блоков: в воркере, с синхронным fallback. */
export async function buildArmYearAsync(
  blocks: ArmYearTaskRequest['blocks'],
  opts: { level: string },
  options: { timeoutMs?: number } = {},
): Promise<ArmYearTaskRow[]> {
  const req: ArmYearTaskRequest = { blocks, level: opts?.level };
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const w = getWorker();
  if (!w) {
    try {
      return runSyncYear(req);
    } catch (e: any) {
      throw asError(e);
    }
  }

  const id = ++seq;
  return new Promise<ArmYearTaskRow[]>((resolve, reject) => {
    const entry: PendingYearEntry = { kind: 'year', req, resolve, reject, timer: null, done: false };
    dispatchPending(w, id, entry, req, timeoutMs);
  });
}

/** Собрать один ARM-план: в воркере, с синхронным fallback `buildArmPlan(input)`. */
export async function buildArmPlanAsync(
  input: ArmBuilderInput,
  options: { timeoutMs?: number } = {},
): Promise<ArmPlan> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const w = getWorker();
  if (!w) {
    try {
      return runSyncBuild(input);
    } catch (e: any) {
      throw asError(e);
    }
  }

  const id = ++seq;
  return new Promise<ArmPlan>((resolve, reject) => {
    const entry: PendingBuildEntry = { kind: 'build', input, resolve, reject, timer: null, done: false };
    const payload: ArmBuildTaskRequest = { kind: 'build', input };
    dispatchPending(w, id, entry, payload, timeoutMs);
  });
}

/**
 * Доступен ли фоновый воркер ARM-сборки. Ничего не создаёт: проверяет только
 * наличие `Worker` и флаг недоступности (после ошибки конструктора/воркера).
 * UI может использовать это для выбора sync/async пути; если вернулось true,
 * воркер всё равно создастся лениво при первом `build*Async` (или в prewarm).
 */
export function isArmBuildWorkerSupported(): boolean {
  try {
    if (worker) return true;
    if (workerUnavailable) return false;
    return typeof Worker !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * Прогреть singleton-воркер заранее (например, при открытии экрана ARM).
 * Возвращает true, если воркер доступен/создан; false — среда без Worker
 * (jsdom/старый WebView), сборка останется на синхронном fallback.
 */
export function prewarmArmBuildWorker(): boolean {
  return getWorker() !== null;
}

/** Только для тестов: сбросить состояние клиента (воркер, очередь обоих видов задач). */
export function __resetArmBuildAsyncForTests(): void {
  const entries = Array.from(pending.values());
  pending.clear();
  for (const entry of entries) {
    entry.done = true;
    clearTimer(entry);
  }
  if (worker) {
    try {
      worker.terminate();
    } catch {
      /* ignore */
    }
  }
  worker = null;
  workerUnavailable = false;
  workerTimeouts = 0;
  seq = 0;
}
