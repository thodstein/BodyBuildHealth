/**
 * combat-edit-guard.ts — гейт патча упражнения ДО мутации плана и истории.
 *
 * Раньше `updateEx` дергал `pushHistory(prev)` до проверок диапазонов: отклонённая
 * правка (вес 501, RIR 6) уже лежала в истории, и «Отменить» возвращал состояние,
 * которого не было. Правила: вес 0–500, RIR 0–5, reps — непустые число/диапазон.
 */
import type { CombatInput, CombatPlan, CombatSet } from '../../../engines/combat/combat.types';

export interface ExPatch {
  weight?: number;
  reps?: string;
  rir?: number;
}

/** Возвращает текст ошибки для пользователя или null, если патч валиден. */
export function validateExPatch(patch: ExPatch): string | null {
  if (patch.weight != null && (patch.weight < 0 || patch.weight > 500)) return 'Вес 0–500';
  if (patch.rir != null && (patch.rir < 0 || patch.rir > 5)) return 'RIR 0–5';
  // PRO-4 review: пустая строка оставляла упражнение без заголовка повторов
  // (сеты при этом пересчитывались на 5) — запрещаем после trim.
  if (patch.reps != null && patch.reps.trim() === '') return 'Повторы: введите число или диапазон';
  return null;
}

const roundTo2_5 = (kg: number) => Math.round(kg / 2.5) * 2.5;

/**
 * PRO-4 review: сохраняет относительную лестницу разминки при смене рабочего
 * веса (100→60 кг больше не оставляет «40/60/75/85» над рабочими 60).
 * `null` — трогать не нужно: старый/новый вес ≤0 или разминки нет.
 */
export function rescaleWarmup(
  oldWeight: number,
  newWeight: number,
  warmupSets: CombatSet[] | null | undefined,
): CombatSet[] | null {
  if (!(oldWeight > 0) || !(newWeight > 0) || !Array.isArray(warmupSets) || warmupSets.length === 0) return null;
  return warmupSets.map((s) => {
    const ratio = (Number.isFinite(s.weight) ? s.weight : 0) / oldWeight;
    // PRO-8: пол лестницы относительный. Абсолютные 20 кг превращали разминку
    // 25-кг упражнения в «20/20/20», то есть в один вес вместо лестницы.
    const floor = newWeight >= 40 ? 20 : Math.max(2.5, roundTo2_5(newWeight * 0.4));
    const scaled = Math.min(newWeight, Math.max(floor, roundTo2_5(newWeight * ratio)));
    return { ...s, weight: scaled };
  });
}

/** PRO-4 review: карта hash→planId — пересбор ищет СВОЮ конфигурацию, а не последний план. */
export const COMBAT_MESO_MAP_KEY = 'he_combat_meso_plans_v1';
export const COMBAT_MESO_MAP_CAP = 10;

/** LRU-запись hash→planId: повторный hash переставляется в конец, кап 10. */
export function recordMesoPlan(
  map: Record<string, string> | null | undefined,
  hash: string | null,
  planId: string,
): Record<string, string> {
  const out: Record<string, string> = { ...(map || {}) };
  if (!hash || !planId) return out;
  delete out[hash];
  out[hash] = planId;
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - COMBAT_MESO_MAP_CAP))) delete out[k];
  return out;
}

/**
 * PRO-4 review: база весов для пересбора.
 *  1) карта hash→planId (та же конфигурация, даже если [0] — другой план);
 *  2) legacy-фолбэк: старый одиночный `lastHash`, совпавший с hash, — plans[0].
 * Кросс-дисциплина веса не переносит (иначе бокс→ММА или ММА→борьба).
 */
export function resolveMesocycleBase(
  plans: CombatPlan[],
  hash: string | null,
  input: CombatInput,
  lastHash?: string | null,
  map?: Record<string, string> | null,
): CombatPlan | null {
  if (!hash) return null;
  const list = (plans || []).filter((p) => p && p.inputSnapshot);
  const mappedId = map?.[hash];
  if (mappedId) {
    const mapped = list.find((p) => p.id === mappedId);
    if (!mapped) return null;
    return mapped.discipline === input.discipline ? mapped : null;
  }
  // обратная совместимость: старый ключ хранил только последний успешный hash
  if (!lastHash || lastHash !== hash) return null;
  const prev = list[0];
  return prev && prev.discipline === input.discipline ? prev : null;
}
