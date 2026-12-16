/**
 * arm-build.worker.ts — воркер годовой сборки ARM-плана.
 *
 * Тонкая обвязка: принимает `{ id, blocks, level }`, отвечает
 * `{ id, ok, result | error }`. Вся логика — в `arm-build-worker-handler.ts`
 * (её можно тестировать без воркера).
 *
 * Подключение: `src/engines/arm/arm-build-async.ts`
 * (`new Worker(new URL('./arm-build.worker.ts', import.meta.url), { type: 'module' })`).
 */
import { runArmYearTask, type ArmYearTaskRequest } from './arm-build-worker-handler';

type IncomingMessage = ArmYearTaskRequest & { id: number };

// `any` намеренно: файл компилируется и с lib.dom (tsc проекта), и с
// webworker (сборка Vite) — пересечение типов `self` там конфликтует.
const ctx: any = self as any;

ctx.onmessage = (event: MessageEvent<IncomingMessage>) => {
  const data = event.data;
  const id = data?.id;
  const result = runArmYearTask(data);
  try {
    ctx.postMessage({ id, ...result });
  } catch (e: any) {
    // Структурное клонирование не переварило результат — честно сообщаем наверх,
    // клиент сделает синхронную сборку в основном потоке.
    ctx.postMessage({ id, ok: false, error: 'clone-failed: ' + String(e?.message || e) });
  }
};
