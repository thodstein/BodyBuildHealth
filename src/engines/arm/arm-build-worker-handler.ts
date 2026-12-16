/**
 * arm-build-worker-handler.ts — чистая обработка задачи годовой ARM-сборки.
 *
 * Вынесено из `arm-build.worker.ts`, чтобы логику можно было:
 *  • тестировать в jsdom без настоящего Worker;
 *  • переиспользовать в синхронном fallback.
 *
 * Год ARM-конструктора собирает блоки ПОСЛЕДОВАТЕЛЬНО: workMax следующего
 * блока без явных данных профиля переносится из предыдущего собранного
 * (`nextArmWorkMax` → `progressedArmWorkMaxFromPlan`, кап +15%/блок) — тот же
 * гейт, что у `buildAnnualPlan` §5 P2. Поэтому воркер получает весь список
 * блоков и возвращает готовые строки результата в том же порядке.
 *
 * Хранилища на пути сборки нет: `arm-annual`/`arm-builder` чистые, все данные
 * (профиль, workMax, даты, дневник) приходят в `cfg`. Поэтому снимок
 * localStorage, как в bb-build-worker-handler, не нужен.
 */
import { buildArmBlock, hasArmWorkMaxData, nextArmWorkMax } from './arm-annual';
import type { ArmPlan } from './arm-types';

export interface ArmYearTaskBlock {
  blockKey: string;
  weeks: number;
  phase: string;
  priority: string;
  cfg: any;
}

export interface ArmYearTaskRequest {
  blocks: ArmYearTaskBlock[];
  level: string;
}

export interface ArmYearTaskRow {
  blockKey: string;
  kind: 'ARM';
  weeks: any[];
  phase: string;
  priority: string;
  workMaxUsed: Record<string, number>;
  workMaxSource: 'profile' | 'prev' | 'none';
  warnings: string[];
  taperApplied: boolean;
  peakApplied: boolean;
  armPlan: ArmPlan | null;
  [key: string]: any;
}

export type ArmYearTaskResult = { ok: true; result: ArmYearTaskRow[] } | { ok: false; error: string };

/** Собрать год ARM-блоков (чистая функция, без postMessage). */
export function runArmYearTask(req: ArmYearTaskRequest): ArmYearTaskResult {
  try {
    const res: ArmYearTaskRow[] = [];
    let prevArmPlan: ArmPlan | null = null;
    for (const b of req?.blocks || []) {
      const cfg: any = b?.cfg && typeof b.cfg === 'object' ? b.cfg : {};
      const explicitWorkMax = (cfg.workMax || {}) as Record<string, number>;
      const wmForBlock = nextArmWorkMax(prevArmPlan, explicitWorkMax);
      const workMaxSource: 'profile' | 'prev' | 'none' = hasArmWorkMaxData(explicitWorkMax)
        ? 'profile'
        : hasArmWorkMaxData(wmForBlock)
          ? 'prev'
          : 'none';
      // Автоперенос помечаем: пересборка downstream возьмёт свежий
      // inherited, а не это материализованное значение (2026-12).
      const built = buildArmBlock(
        { blockKey: b.blockKey, weeks: b.weeks, phase: b.phase },
        {
          ...cfg,
          workMax: wmForBlock,
          workMaxAuto: workMaxSource === 'prev' ? true : undefined,
        },
        { level: req.level },
      );
      res.push({
        ...built,
        blockKey: b.blockKey,
        phase: b.phase,
        priority: b.priority,
        workMaxUsed: wmForBlock,
        workMaxSource,
      });
      prevArmPlan = built.armPlan;
    }
    return { ok: true, result: res };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}
