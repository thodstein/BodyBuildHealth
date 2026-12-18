/**
 * arm-build-worker-handler.ts — чистая обработка задач ARM-сборки:
 *  • годовая сборка (`runArmYearTask`): последовательные блоки;
 *  • сборка одного плана (`runArmBuildTask`): `buildArmPlan(input)`.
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
import { buildArmBlock, canonicalArmWorkMaxKey, isArmWorkMaxKey, nextArmWorkMax } from './arm-annual';
import { buildArmPlan } from './arm-builder.engine';
import type { ArmBuilderInput, ArmPlan } from './arm-types';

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
  workMaxSource: 'profile' | 'prev' | 'mixed' | 'none';
  /** Явные канонические ключи профиля (без перенесённых из прошлого блока); пусто — явных нет. */
  workMaxExplicit: Record<string, number>;
  warnings: string[];
  taperApplied: boolean;
  peakApplied: boolean;
  armPlan: ArmPlan | null;
  [key: string]: any;
}

export type ArmYearTaskResult = { ok: true; result: ArmYearTaskRow[] } | { ok: false; error: string };

/** Задача сборки одного ARM-плана в воркере: вход целиком клонируется. */
export interface ArmBuildTaskRequest {
  kind: 'build';
  input: ArmBuilderInput;
}

export type ArmBuildTaskResult = { ok: true; plan: ArmPlan } | { ok: false; error: string };

/** Собрать один ARM-план (чистая функция, без postMessage). */
export function runArmBuildTask(req: ArmBuildTaskRequest): ArmBuildTaskResult {
  try {
    return { ok: true, plan: buildArmPlan(req?.input) };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

/** Канонические положительные ARM-ключи явного workMax: exact-ключ важнее
 *  legacy-алиаса (те же правила, что у nextArmWorkMax/buildAnnualBlock). */
export function canonicalExplicitWorkMax(raw: Record<string, number> | null | undefined): Record<string, number> {
  const clean: Record<string, number> = {};
  const exact = new Set<string>();
  for (const [k, v] of Object.entries(raw || {})) {
    const n = Number(v);
    if (!(n > 0) || !isArmWorkMaxKey(k)) continue;
    const key = canonicalArmWorkMaxKey(k);
    if (k === key) {
      clean[key] = n;
      exact.add(key);
    }
  }
  for (const [k, v] of Object.entries(raw || {})) {
    const n = Number(v);
    if (!(n > 0) || !isArmWorkMaxKey(k)) continue;
    const key = canonicalArmWorkMaxKey(k);
    if (k !== key && !exact.has(key)) clean[key] = n;
  }
  return clean;
}

/** Собрать год ARM-блоков (чистая функция, без postMessage). */
export function runArmYearTask(req: ArmYearTaskRequest): ArmYearTaskResult {
  try {
    const res: ArmYearTaskRow[] = [];
    let prevArmPlan: ArmPlan | null = null;
    for (const b of req?.blocks || []) {
      const cfg: any = b?.cfg && typeof b.cfg === 'object' ? b.cfg : {};
      const explicitRaw = (cfg.workMax || {}) as Record<string, number>;
      const workMaxExplicit = canonicalExplicitWorkMax(explicitRaw);
      const wmForBlock = nextArmWorkMax(prevArmPlan, explicitRaw);
      const explicitKeys = new Set(Object.keys(workMaxExplicit));
      const hasInherited = Object.keys(wmForBlock).some((k) => !explicitKeys.has(k));
      const workMaxSource: ArmYearTaskRow['workMaxSource'] = explicitKeys.size
        ? hasInherited
          ? 'mixed'
          : 'profile'
        : hasInherited
          ? 'prev'
          : 'none';
      const autoInherit = workMaxSource === 'prev' || workMaxSource === 'mixed';
      // Автоперенос помечаем: пересборка downstream возьмёт свежий
      // inherited (+ явные ключи из workMaxExplicit), а не это материализованное
      // значение (2026-12).
      const built = buildArmBlock(
        { blockKey: b.blockKey, weeks: b.weeks, phase: b.phase },
        {
          ...cfg,
          workMax: wmForBlock,
          workMaxAuto: autoInherit ? true : undefined,
          ...(workMaxSource === 'mixed' ? { workMaxExplicit } : {}),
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
        workMaxExplicit,
      });
      prevArmPlan = built.armPlan;
    }
    return { ok: true, result: res };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}
