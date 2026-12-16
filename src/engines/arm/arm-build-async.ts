/**
 * arm-build-async.ts — годовая сборка ARM-плана вне главного потока.
 *
 * Год ARM-конструктора — это N последовательных `buildArmBlock` (база/сила/
 * пик/тейпер), на телефоне это заметная синхронная работа. Выносим в Worker
 * по образцу `bb-build-async.ts`: главный поток отправляет список блоков с
 * конфигами и получает готовые строки результата.
 *
 * Хранилища на пути сборки нет (`arm-annual`/`arm-builder` чистые, все данные
 * уже в `cfg`), поэтому снимок localStorage, как у BB, не требуется.
 *
 * FALLBACK (обязателен): нет `Worker` (старый WebView, jsdom), ошибка
 * создания, DataCloneError, падение воркера, messageerror или таймаут —
 * считаем синхронно в основном потоке. Пользователь никогда не остаётся без
 * результата; при ошибке и синхронной сборки промис отклоняется честно.
 */
import { runArmYearTask, type ArmYearTaskRequest, type ArmYearTaskRow } from './arm-build-worker-handler';

const DEFAULT_TIMEOUT_MS = 30000;

interface PendingEntry {
  req: ArmYearTaskRequest;
  resolve: (rows: ArmYearTaskRow[]) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

let worker: Worker | null = null;
let workerUnavailable = false;
let seq = 0;
const pending = new Map<number, PendingEntry>();

function asError(e: any): Error {
  return e instanceof Error ? e : new Error(String(e?.message || e || 'arm-year-build-failed'));
}

/** Синхронная сборка — общий путь для fallback (всё в одном месте с воркером). */
function runSync(req: ArmYearTaskRequest): ArmYearTaskRow[] {
  const res = runArmYearTask(req);
  if (!res.ok) throw new Error(res.error);
  return res.result;
}

function settleSync(entry: PendingEntry): void {
  try {
    entry.resolve(runSync(entry.req));
  } catch (e: any) {
    entry.reject(asError(e));
  }
}

function failAll(): void {
  const items = Array.from(pending.entries());
  pending.clear();
  for (const [, entry] of items) {
    if (entry.timer) clearTimeout(entry.timer);
    // Падение воркера не должно ломать UX — считаем в основном потоке.
    settleSync(entry);
  }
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
      const data: any = event?.data || {};
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      if (entry.timer) clearTimeout(entry.timer);
      if (data.ok === true && Array.isArray(data.result)) {
        entry.resolve(data.result as ArmYearTaskRow[]);
        return;
      }
      // Воркер не смог собрать/склонировать результат — честный fallback.
      settleSync(entry);
    };
    created.onerror = () => {
      workerUnavailable = true;
      try {
        created.terminate();
      } catch {
        /* ignore */
      }
      if (worker === created) worker = null;
      failAll();
    };
    created.onmessageerror = () => {
      workerUnavailable = true;
      try {
        created.terminate();
      } catch {
        /* ignore */
      }
      if (worker === created) worker = null;
      failAll();
    };
    worker = created;
    return created;
  } catch {
    workerUnavailable = true;
    return null;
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
      return runSync(req);
    } catch (e: any) {
      throw asError(e);
    }
  }

  const id = ++seq;
  return new Promise<ArmYearTaskRow[]>((resolve, reject) => {
    const fallback = () => {
      try {
        resolve(runSync(req));
      } catch (e: any) {
        reject(asError(e));
      }
    };
    const timer = setTimeout(() => {
      if (!pending.has(id)) return;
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
      if (pending.size > 0) failAll();
      fallback();
    }, timeoutMs);
    pending.set(id, { req, resolve, reject, timer });
    try {
      w.postMessage({ ...req, id });
    } catch {
      // DataCloneError и подобное — вход не клонируется, собираем на месте.
      pending.delete(id);
      clearTimeout(timer);
      fallback();
    }
  });
}

/** Только для тестов: сбросить состояние клиента (воркер, очередь). */
export function __resetArmBuildAsyncForTests(): void {
  for (const [, entry] of pending) if (entry.timer) clearTimeout(entry.timer);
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
