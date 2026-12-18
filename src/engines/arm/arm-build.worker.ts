/**
 * arm-build.worker.ts — воркер ARM-сборки (год и один план).
 *
 * Тонкая обвязка. Принимает:
 *  • `{ id, blocks, level }` — годовая задача (без kind);
 *  • `{ id, kind: 'build', input }` — сборка одного плана.
 * Отвечает `{ id, ok: true, result | plan }` или `{ id, ok: false, error }`.
 * Вся логика — в `arm-build-worker-handler.ts`
 * (её можно тестировать без воркера).
 *
 * Подключение: `src/engines/arm/arm-build-async.ts`
 * (`new Worker(new URL('./arm-build.worker.ts', import.meta.url), { type: 'module' })`).
 */
import {
  runArmBuildTask,
  runArmYearTask,
  type ArmBuildTaskRequest,
  type ArmYearTaskRequest,
} from './arm-build-worker-handler';

type IncomingMessage = (ArmYearTaskRequest | ArmBuildTaskRequest) & { id: number };

// `any` намеренно: файл компилируется и с lib.dom (tsc проекта), и с
// webworker (сборка Vite) — пересечение типов `self` там конфликтует.
const ctx: any = self as any;

ctx.onmessage = (event: MessageEvent<IncomingMessage>) => {
  const data: any = event.data;
  const id = data?.id;
  const result = data?.kind === 'build' ? runArmBuildTask(data) : runArmYearTask(data);
  try {
    ctx.postMessage({ id, ...result });
  } catch (e: any) {
    // Структурное клонирование не переварило результат — честно сообщаем наверх,
    // клиент сделает синхронную сборку в основном потоке.
    ctx.postMessage({ id, ok: false, error: 'clone-failed: ' + String(e?.message || e) });
  }
};
