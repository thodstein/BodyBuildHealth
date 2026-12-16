/**
 * strength-sport-build.worker.ts — воркер сборки параметрического плана ТА/стронга.
 *
 * Тонкая обвязка: принимает `{ id, req, storage }`, отвечает
 * `{ id, ok: true, result }` либо `{ id, ok: false, error }`. Вся логика — в
 * `strength-sport-build-worker-handler.ts` (её можно тестировать без воркера).
 *
 * Подключение: `src/engines/strength-sport/strength-sport-build-async.ts`
 * (`new Worker(new URL('./strength-sport-build.worker.ts', import.meta.url), { type: 'module' })`).
 */
import {
  handleStrengthSportWorkerRequest,
  type SSTaskRequest,
  type SSTaskResult,
} from './strength-sport-build-worker-handler';

export interface SSWorkerRequestMessage {
  id: number;
  req: SSTaskRequest;
  storage?: Record<string, string | null>;
}

export type SSWorkerResponseMessage =
  { id: number; ok: true; result: SSTaskResult } | { id: number; ok: false; error: string };

// `any` намеренно: файл компилируется и с lib.dom (tsc проекта), и с
// webworker (сборка Vite) — пересечение типов `self` там конфликтует.
// Проверка `typeof self` нужна, чтобы импорт модуля в node/без-worker среде
// не падал на этапе загрузки (в jsdom `self` есть — как в bb-build.worker.ts).
const ctx: any = typeof self !== 'undefined' ? (self as any) : null;

if (ctx) {
  ctx.onmessage = (event: MessageEvent<SSWorkerRequestMessage>) => {
    const data = event?.data ?? ({} as SSWorkerRequestMessage);
    const id = data?.id;
    let response: SSWorkerResponseMessage;
    try {
      const result = handleStrengthSportWorkerRequest(data.req, data.storage);
      response = { id, ok: true, result };
    } catch (e: any) {
      response = { id, ok: false, error: String(e?.message || e) };
    }
    try {
      ctx.postMessage(response);
    } catch (e: any) {
      // Структурное клонирование не переварило план — честно сообщаем наверх,
      // клиент сделает синхронную сборку в основном потоке.
      try {
        ctx.postMessage({ id, ok: false, error: 'clone-failed: ' + String(e?.message || e) });
      } catch {
        /* ignore */
      }
    }
  };
}
