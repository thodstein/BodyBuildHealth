/**
 * arm-plan-import.ts — безопасный импорт JSON плана/варианта ARM (v2 и legacy).
 *
 * Правила:
 *  - никаких побочных эффектов/Storage/времени — чистая функция для тестов и UI;
 *  - структурная валидация и защитные лимиты (≤52 недель, ≤200 сетов на упражнение,
 *    ≤400 подходов в workSets), чтобы файл не мог подвесить WebView;
 *  - неизвестные/лишние поля сохраняются как есть (оживляем совместимость), но
 *    `__proto__`/`constructor`/`prototype` вычищаются;
 *  - отсутствующие объяснения генерируются детерминированно (`attachArmExplanations`),
 *    снимок пересчитывается (`refreshArmPlanSnapshot`).
 */
import type { ArmPlan } from './arm-types';
import { attachArmExplanations } from './arm-rationale.engine';
import { refreshArmPlanSnapshot } from './arm-plan-snapshot.engine';
import { normalizeArmStoredVariant, type ArmStoredVariant } from './arm-variants';
import { isArmAnnotation, type ArmAnnotation } from './arm-annotations.engine';

const MAX_WEEKS = 52;
const MAX_SETS = 200;
const MAX_WORK_SETS = 400;
const VALID_ROLES = new Set(['primary', 'accessory', 'table', 'prehab', 'test']);

export interface ArmPlanImportResult {
  ok: boolean;
  kind?: 'plan' | 'variant';
  plan?: ArmPlan;
  variant?: ArmStoredVariant;
  annotations?: ArmAnnotation[];
  warnings: string[];
  error?: string;
}

function scrubJson(text: string): unknown {
  try {
    return JSON.parse(text, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
      return value;
    });
  } catch {
    return undefined;
  }
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** Нормализовать план (структура + лимиты + объяснения/снимок). */
export function normalizeArmImportedPlan(raw: unknown): ArmPlanImportResult {
  const wrapped = isPlainObject(raw) && isPlainObject(raw.plan) && Array.isArray(raw.plan.weeks) ? raw.plan : raw;
  if (!isPlainObject(wrapped)) {
    return { ok: false, warnings: [], error: 'JSON не является объектом плана.' };
  }
  const src: any = wrapped;
  if (!Array.isArray(src.weeks) || src.weeks.length === 0) {
    return { ok: false, warnings: [], error: 'В плане нет недель (weeks).' };
  }
  const warnings: string[] = [];
  if (src.weeks.length > MAX_WEEKS) {
    warnings.push(`Недели обрезаны до ${MAX_WEEKS} (было ${src.weeks.length}).`);
  }
  let clampedSets = false;
  let clampedWorkSets = false;
  const weeks = src.weeks.slice(0, MAX_WEEKS).map((w: any, wi: number) => {
    const weekNoRaw = Number(w?.week);
    const weekNo = Number.isFinite(weekNoRaw) && weekNoRaw > 0 ? Math.round(weekNoRaw) : wi + 1;
    const sessions = (Array.isArray(w?.sessions) ? w.sessions : []).map((s: any, si: number) => {
      const exercises = (Array.isArray(s?.exercises) ? s.exercises : []).map((ex: any, ei: number) => {
        const setsRaw = Number(ex?.sets);
        const sets = Number.isFinite(setsRaw) && setsRaw > 0 ? Math.min(MAX_SETS, Math.round(setsRaw)) : 1;
        if (Number.isFinite(setsRaw) && setsRaw > MAX_SETS) clampedSets = true;
        let workSets = Array.isArray(ex?.workSets) ? ex.workSets.filter((x: any) => isPlainObject(x)) : [];
        if (workSets.length > MAX_WORK_SETS) {
          workSets = workSets.slice(0, MAX_WORK_SETS);
          clampedWorkSets = true;
        }
        const rirRaw = Number(ex?.rir);
        let repsRange: any;
        if (Array.isArray(ex?.repsRange)) {
          repsRange = [
            Number.isFinite(Number(ex.repsRange[0])) ? Math.max(0, Math.round(Number(ex.repsRange[0]))) : 0,
            Number.isFinite(Number(ex.repsRange[1]))
              ? Math.max(
                  Number.isFinite(Number(ex.repsRange[0])) ? Math.round(Number(ex.repsRange[0])) : 0,
                  Math.round(Number(ex.repsRange[1])),
                )
              : 0,
          ];
        } else if (ex?.repsRange && typeof ex.repsRange === 'object' && Number.isFinite(Number(ex.repsRange.holdSec))) {
          repsRange = { holdSec: Math.max(1, Math.min(600, Math.round(Number(ex.repsRange.holdSec)))) };
        }
        const role = typeof ex?.role === 'string' && VALID_ROLES.has(ex.role) ? ex.role : 'primary';
        return {
          ...ex,
          name: typeof ex?.name === 'string' && ex.name.trim() ? ex.name : `Упражнение ${ei + 1}`,
          muscle: typeof ex?.muscle === 'string' && ex.muscle ? ex.muscle : 'wrist_flexors',
          role,
          character: typeof ex?.character === 'string' && ex.character ? ex.character : 'тяжёлая',
          sets,
          ...(repsRange === undefined ? {} : { repsRange }),
          rir: Number.isFinite(rirRaw) ? Math.max(0, Math.min(10, Math.round(rirRaw))) : 2,
          workSets,
        };
      });
      return {
        ...s,
        day: clampInt(s?.day, 1, 7, si + 1),
        sessionTag: typeof s?.sessionTag === 'string' && s.sessionTag ? s.sessionTag : 'Support',
        character: typeof s?.character === 'string' && s.character ? s.character : 'тяжёлая',
        exercises,
      };
    });
    return {
      ...w,
      week: weekNo,
      phase: typeof w?.phase === 'string' && w.phase ? w.phase : 'accumulation',
      sessions,
    };
  });
  if (clampedSets) warnings.push(`Число сетов ограничено ${MAX_SETS} на упражнение.`);
  if (clampedWorkSets) warnings.push(`Число подходов workSets ограничено ${MAX_WORK_SETS}.`);

  let plan: any = {
    ...src,
    weeks,
    pattern:
      isPlainObject(src.pattern) && typeof src.pattern.id === 'string'
        ? src.pattern
        : { id: 'imported', name: 'Импортированный план', schedule: [] },
    rationale: Array.isArray(src.rationale) ? src.rationale.map(String) : [],
    rotationMuscleVolume: isPlainObject(src.rotationMuscleVolume) ? src.rotationMuscleVolume : {},
    level: typeof src.level === 'string' && src.level ? src.level : 'intermediate',
  };
  // Объяснения и снимок: пересобираем детерминированно, если их нет или они без ссылок.
  try {
    const needExpl =
      !Array.isArray(plan.explanations) || plan.explanations.length === 0 || plan.explanations.some((e: any) => !e?.id);
    if (needExpl) {
      plan = attachArmExplanations(plan, isPlainObject(plan.inputSnapshot) ? plan.inputSnapshot : undefined);
      warnings.push('Объяснения плана пересобраны движком.');
    }
    const level = String(plan.level || plan.inputSnapshot?.level || 'intermediate');
    plan = refreshArmPlanSnapshot(plan, level);
  } catch (e: any) {
    warnings.push(`Не удалось пересчитать объяснения/снимок: ${String(e?.message || e)}`);
  }
  return { ok: true, kind: 'plan', plan: plan as ArmPlan, warnings };
}

function importHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Разобрать JSON строку: план (`{weeks}` / экспорт `{version:2, plan}`)
 * или вариант (`{name, plan}` / legacy `{id, name, dateIso, plan}`).
 */
export function parseArmPlanImportJson(text: string): ArmPlanImportResult {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return { ok: false, warnings: [], error: 'Вставьте JSON плана или варианта.' };
  const parsed = scrubJson(trimmed);
  if (parsed === undefined) return { ok: false, warnings: [], error: 'Некорректный JSON.' };
  if (!isPlainObject(parsed)) return { ok: false, warnings: [], error: 'Ожидался JSON-объект.' };
  const obj: any = parsed;
  const hasVariantShape =
    !Array.isArray(obj.weeks) &&
    isPlainObject(obj.plan) &&
    (typeof obj.name === 'string' || obj.week != null || obj.sets != null || obj.dateIso || obj.savedAtIso);
  if (hasVariantShape) {
    const planRes = normalizeArmImportedPlan(obj.plan);
    if (!planRes.ok || !planRes.plan) return { ...planRes, kind: 'variant' };
    const weekRaw = Number(obj.week);
    const week = Number.isFinite(weekRaw) && weekRaw > 0 ? Math.round(weekRaw) : 1;
    const setsRaw = Number(obj.sets);
    const sets =
      Number.isFinite(setsRaw) && setsRaw >= 0
        ? Math.round(setsRaw)
        : Number((planRes.plan.weeks[0] as any)?.sets || 0);
    const v0 = normalizeArmStoredVariant({
      ...obj,
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : `v-import-${importHash(trimmed)}`,
      week,
      sets,
      savedAtIso: obj.savedAtIso || obj.dateIso || undefined,
      plan: planRes.plan,
    });
    if (!v0) return { ok: false, warnings: planRes.warnings, error: 'Не удалось нормализовать вариант.' };
    return {
      ok: true,
      kind: 'variant',
      variant: v0,
      plan: planRes.plan,
      warnings: planRes.warnings,
    };
  }
  if (!Array.isArray(obj.weeks) && isPlainObject(obj.plan) && Array.isArray(obj.plan.weeks)) {
    const planRes = normalizeArmImportedPlan(obj.plan);
    if (planRes.ok && Array.isArray(obj.annotations)) {
      const rawAnns = obj.annotations as unknown[];
      const valid = rawAnns.filter(isArmAnnotation);
      const dropped = rawAnns.length - valid.length;
      if (valid.length) planRes.annotations = valid;
      if (dropped > 0) planRes.warnings.push(`Некорректные заметки пропущены: ${dropped}.`);
    }
    return planRes;
  }
  return normalizeArmImportedPlan(parsed);
}
