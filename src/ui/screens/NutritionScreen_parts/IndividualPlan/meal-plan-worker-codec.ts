import type { MealPlanInput, DayPlanV2 } from './meal-plan-engine';

const SET_KEYS = [
  'excludedIds',
  'allergenTags',
  'preferredIds',
  'favoriteIds',
  'favoriteRecipeNames',
  'deprioritizedIds',
  'lockedIds',
  'recentFoodIds',
  'recentStapleFamilies',
  'hardRecentIds',
] as const;

type SetKey = (typeof SET_KEYS)[number];

export type SerializedMealPlanInput = Omit<MealPlanInput, SetKey | 'preferredByMeal'> & {
  [K in SetKey]?: string[];
} & {
  preferredByMeal?: Record<string, string[]>;
};

export interface MealPlanWorkerRequest {
  id: number;
  input: SerializedMealPlanInput;
}

export interface MealPlanWorkerResponse {
  id: number;
  ok: boolean;
  plan?: DayPlanV2;
  error?: string;
}

export function serializeMealPlanInput(input: MealPlanInput): SerializedMealPlanInput {
  const out: any = { ...input };
  for (const key of SET_KEYS) {
    const val = (input as any)[key];
    if (val instanceof Set) out[key] = Array.from(val);
    else if (Array.isArray(val)) out[key] = val.slice();
  }
  if (input.preferredByMeal && typeof input.preferredByMeal === 'object') {
    const rec: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(input.preferredByMeal)) {
      const val: unknown = v;
      rec[k] = val instanceof Set ? Array.from(val) : Array.isArray(val) ? val.slice() : [];
    }
    out.preferredByMeal = rec;
  }
  return out as SerializedMealPlanInput;
}

export function hydrateMealPlanInput(raw: SerializedMealPlanInput): MealPlanInput {
  const out: any = { ...raw };
  for (const key of SET_KEYS) {
    const val: unknown = (raw as any)[key];
    if (Array.isArray(val)) out[key] = new Set<string>(val);
    else if (val instanceof Set) out[key] = new Set<string>(val);
  }
  if (raw.preferredByMeal && typeof raw.preferredByMeal === 'object') {
    const map: Record<string, Set<string>> = {};
    for (const [k, v] of Object.entries(raw.preferredByMeal)) {
      const val: unknown = v;
      map[k] = new Set<string>(Array.isArray(val) ? val : val instanceof Set ? Array.from(val) : []);
    }
    out.preferredByMeal = map;
  }
  return out as MealPlanInput;
}
