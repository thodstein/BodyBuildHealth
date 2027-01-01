/**
 * off-match.ts — «подходит мне» для продукта Open Food Facts (ODbL).
 *
 * Mandatory-ограничения (жёсткий фильтр, вес 1): мои аллергены + диетические
 * предпочтения из профиля, которые реально читаются из OFF-паспорта
 * (vegan, vegetarian; gluten_free/dairy_free — по метке или аллергену).
 * Необязательные сигналы (вес 1/2): пальмовое масло, Eco-Score, добавки — только
 * причины, без «рейтинга здоровья с потолка» и без числовой оценки.
 *
 * Статус: 'no-match' при любом нарушенном mandatory, 'unknown' если обязательное
 * нельзя проверить (нет тегов/данных), 'match' если все обязательные пройдены.
 * Данные — маркировка упаковки OFF, не медицинская оценка.
 */

import {
  allergenDisplayName,
  canonicalAllergenKeys,
  matchAllergens,
  readMyAllergens,
  type AllergenSource,
} from './allergen-match';
import {
  parseOffAdditives,
  parseOffEcoScoreValue,
  parseOffTags,
  parseOffTriState,
  type OffEcoScoreValue,
  type OffPassport,
} from './off-passport';
import { getSettings } from './unified-profile';

export type OffMatchStatus = 'match' | 'unknown' | 'no-match';
export type OffMatchTone = 'ok' | 'warn' | 'danger' | 'muted';
export type OffMatchEffect = 'pass' | 'fail' | 'unknown' | 'info';
/** Mandatory = 1, необязательные = 1/2. */
export type OffMatchWeight = 1 | 0.5;

export interface OffMatchReason {
  code: string;
  text: string;
  tone: OffMatchTone;
  weight: OffMatchWeight;
  effect: OffMatchEffect;
}

export interface OffMatchResult {
  status: OffMatchStatus;
  reasons: OffMatchReason[];
}

export interface OffMatchPreferences {
  allergens?: readonly unknown[] | null;
  dietPrefs?: readonly unknown[] | null;
  /** Необязательное пожелание (вес 1/2): без пальмового масла. */
  palmOilFree?: boolean;
  /** Необязательное пожелание (вес 1/2): без добавок. */
  lowAdditives?: boolean;
}

export interface OffUserPreferences {
  allergens: string[];
  dietPrefs: string[];
}

type SupportedDietPref = 'vegan' | 'vegetarian' | 'gluten_free' | 'dairy_free';

const DIET_ALIASES: Record<string, SupportedDietPref> = {
  vegan: 'vegan',
  veganism: 'vegan',
  веган: 'vegan',
  веганство: 'vegan',
  vegetarian: 'vegetarian',
  vegetarianism: 'vegetarian',
  вегетарианец: 'vegetarian',
  вегетарианство: 'vegetarian',
  gluten_free: 'gluten_free',
  'gluten free': 'gluten_free',
  no_gluten: 'gluten_free',
  'no gluten': 'gluten_free',
  'без глютена': 'gluten_free',
  dairy_free: 'dairy_free',
  'dairy free': 'dairy_free',
  lactose_free: 'dairy_free',
  'lactose free': 'dairy_free',
  no_dairy: 'dairy_free',
  'no dairy': 'dairy_free',
  'без лактозы': 'dairy_free',
  'без молочного': 'dairy_free',
};

const GLUTEN_FREE_LABELS = new Set(['gluten free', 'no gluten', 'без глютена']);
const DAIRY_FREE_LABELS = new Set(['dairy free', 'lactose free', 'milk free', 'no milk', 'без лактозы', 'без молока']);

const MEAT_OR_ANIMAL_ALLERGENS = ['milk', 'eggs', 'fish', 'shellfish', 'molluscs'];
const FLESH_ALLERGENS = ['fish', 'shellfish', 'molluscs'];

function normalizeLabel(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/^[a-z]{2}:/, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasDirectAllergen(passport: OffPassport | null | undefined, allergens: readonly string[]): boolean {
  return matchAllergens(passport as AllergenSource | null | undefined, allergens).status === 'match';
}

function hasLabel(passport: OffPassport | null | undefined, wanted: ReadonlySet<string>): boolean {
  const labels = parseOffTags(passport?.labels) ?? [];
  return labels.some((tag) => wanted.has(normalizeLabel(tag)));
}

function collectDietPrefs(raw: readonly unknown[] | null | undefined): SupportedDietPref[] {
  if (!Array.isArray(raw)) return [];
  const out: SupportedDietPref[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const key = normalizeLabel(item);
    const mapped = DIET_ALIASES[key];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  return out;
}

function hasUnsupportedDietPrefs(raw: readonly unknown[] | null | undefined): boolean {
  if (!Array.isArray(raw)) return false;
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const key = normalizeLabel(item);
    if (!key || key === 'omnivore' || key === 'омнивор') continue;
    if (!DIET_ALIASES[key]) return true;
  }
  return false;
}

function addOptionalReasons(
  reasons: OffMatchReason[],
  passport: OffPassport | null | undefined,
  prefs: OffMatchPreferences,
): void {
  const palmOilFree = parseOffTriState(passport?.palmOilFree);
  if (palmOilFree === true) {
    reasons.push({
      code: 'palm-oil-free',
      text: 'Без пальмового масла (по маркировке OFF)',
      tone: 'ok',
      weight: 0.5,
      effect: 'info',
    });
  } else if (palmOilFree === false) {
    reasons.push({
      code: 'palm-oil',
      text: 'Содержит пальмовое масло (по маркировке OFF)',
      tone: 'warn',
      weight: 0.5,
      effect: 'info',
    });
  }

  const ecoScore: OffEcoScoreValue = parseOffEcoScoreValue(passport?.ecoScore);
  if (ecoScore !== 'unknown') {
    reasons.push({
      code: 'eco-score',
      text: `Eco-Score ${ecoScore.toUpperCase()} (Open Food Facts)`,
      tone: ecoScore === 'a' || ecoScore === 'b' ? 'ok' : 'warn',
      weight: 0.5,
      effect: 'info',
    });
  }

  const additives = parseOffAdditives(passport?.additives);
  if (additives.count !== null || additives.tags.length > 0) {
    const count = additives.count ?? additives.tags.length;
    const tags = additives.tags.slice(0, 5);
    const suffix = tags.length > 0 ? ` (${tags.join(', ')}${additives.tags.length > tags.length ? '…' : ''})` : '';
    if (count === 0 && additives.tags.length === 0) {
      reasons.push({
        code: 'additives-free',
        text: 'Без добавок (по данным OFF)',
        tone: 'ok',
        weight: 0.5,
        effect: 'info',
      });
    } else {
      reasons.push({
        code: 'additives',
        text: `Добавки: ${count}${suffix} (по данным OFF)`,
        tone: 'warn',
        weight: 0.5,
        effect: 'info',
      });
    }
  }

  if (prefs.palmOilFree === true && palmOilFree === false) {
    reasons.push({
      code: 'palm-oil-preference',
      text: 'Пожелание «без пальмового масла» не выполнено',
      tone: 'warn',
      weight: 0.5,
      effect: 'info',
    });
  }
  if (prefs.lowAdditives === true && additives.count !== null && additives.count > 0) {
    reasons.push({
      code: 'additives-preference',
      text: `Пожелание «без добавок» не выполнено: ${additives.count}`,
      tone: 'warn',
      weight: 0.5,
      effect: 'info',
    });
  }
}

function sortReasons(reasons: OffMatchReason[]): OffMatchReason[] {
  const effectRank: Record<OffMatchEffect, number> = { fail: 0, unknown: 1, pass: 2, info: 3 };
  const toneRank: Record<OffMatchTone, number> = { danger: 0, warn: 1, muted: 2, ok: 3 };
  return [...reasons].sort((a, b) => {
    const byEffect = effectRank[a.effect] - effectRank[b.effect];
    if (byEffect !== 0) return byEffect;
    return toneRank[a.tone] - toneRank[b.tone];
  });
}

/**
 * «Подходит мне»: mandatory-ограничения — жёсткий фильтр, необязательные сигналы
 * идут с весом 1/2 и только объясняют причины. Числового рейтинга здоровья нет.
 */
export function matchOffProduct(
  passport: OffPassport | null | undefined,
  prefs: OffMatchPreferences | null | undefined,
): OffMatchResult {
  const safePrefs: OffMatchPreferences = prefs && typeof prefs === 'object' ? prefs : {};
  const reasons: OffMatchReason[] = [];

  const hasAllergenPrefs =
    Array.isArray(safePrefs.allergens) &&
    safePrefs.allergens.some((raw) => typeof raw === 'string' && canonicalAllergenKeys(raw).length > 0);
  const dietPrefs = collectDietPrefs(safePrefs.dietPrefs);
  const unsupportedDiet = hasUnsupportedDietPrefs(safePrefs.dietPrefs);

  if (hasAllergenPrefs) {
    const allergenResult = matchAllergens(passport as AllergenSource | null | undefined, safePrefs.allergens);
    if (allergenResult.status === 'match') {
      const labels = allergenResult.matched.map(allergenDisplayName).join(', ');
      reasons.push({
        code: 'allergen-match',
        text: `Содержит ваш аллерген: ${labels}`,
        tone: 'danger',
        weight: 1,
        effect: 'fail',
      });
    } else if (allergenResult.status === 'maybe_traces') {
      const labels = allergenResult.matched.map(allergenDisplayName).join(', ');
      reasons.push({
        code: 'allergen-traces',
        text: `Возможные следы вашего аллергена: ${labels}`,
        tone: 'warn',
        weight: 1,
        effect: 'fail',
      });
    } else if (allergenResult.status === 'clear') {
      reasons.push({
        code: 'allergen-clear',
        text: 'Аллергенов из вашего списка не указано',
        tone: 'ok',
        weight: 1,
        effect: 'pass',
      });
    } else {
      reasons.push({
        code: 'allergen-unknown',
        text: 'Аллергены продукта не указаны в Open Food Facts — проверьте состав',
        tone: 'muted',
        weight: 1,
        effect: 'unknown',
      });
    }
  }

  const veganPref = dietPrefs.includes('vegan');
  const vegetarianPref = dietPrefs.includes('vegetarian') && !veganPref;

  if (veganPref) {
    const vegan = parseOffTriState(passport?.vegan);
    if (hasDirectAllergen(passport, MEAT_OR_ANIMAL_ALLERGENS)) {
      reasons.push({
        code: 'diet-vegan-fail',
        text: 'Не подходит для веганского рациона: в аллергенах животные продукты',
        tone: 'danger',
        weight: 1,
        effect: 'fail',
      });
    } else if (vegan === true) {
      reasons.push({
        code: 'diet-vegan-pass',
        text: 'Маркировка OFF: веган',
        tone: 'ok',
        weight: 1,
        effect: 'pass',
      });
    } else if (vegan === false) {
      reasons.push({
        code: 'diet-vegan-fail',
        text: 'Не подходит для веганского рациона (маркировка OFF: не веган)',
        tone: 'danger',
        weight: 1,
        effect: 'fail',
      });
    } else {
      reasons.push({
        code: 'diet-vegan-unknown',
        text: 'Нет данных, подходит ли продукт для веганского рациона',
        tone: 'muted',
        weight: 1,
        effect: 'unknown',
      });
    }
  }

  if (vegetarianPref) {
    const vegetarian = parseOffTriState(passport?.vegetarian);
    const vegan = parseOffTriState(passport?.vegan);
    if (hasDirectAllergen(passport, FLESH_ALLERGENS)) {
      reasons.push({
        code: 'diet-vegetarian-fail',
        text: 'Не подходит для вегетарианского рациона: в аллергенах рыба/морепродукты',
        tone: 'danger',
        weight: 1,
        effect: 'fail',
      });
    } else if (vegetarian === true || vegan === true) {
      reasons.push({
        code: 'diet-vegetarian-pass',
        text: 'Маркировка OFF: вегетарианское',
        tone: 'ok',
        weight: 1,
        effect: 'pass',
      });
    } else if (vegetarian === false) {
      reasons.push({
        code: 'diet-vegetarian-fail',
        text: 'Не подходит для вегетарианского рациона (маркировка OFF: не вегетарианское)',
        tone: 'danger',
        weight: 1,
        effect: 'fail',
      });
    } else {
      reasons.push({
        code: 'diet-vegetarian-unknown',
        text: 'Нет данных, подходит ли продукт для вегетарианского рациона',
        tone: 'muted',
        weight: 1,
        effect: 'unknown',
      });
    }
  }

  if (dietPrefs.includes('gluten_free')) {
    if (hasLabel(passport, GLUTEN_FREE_LABELS)) {
      reasons.push({
        code: 'diet-gluten-free-pass',
        text: 'Маркировка OFF: без глютена',
        tone: 'ok',
        weight: 1,
        effect: 'pass',
      });
    } else {
      const gluten = matchAllergens(passport as AllergenSource | null | undefined, ['gluten']).status;
      if (gluten === 'match' || gluten === 'maybe_traces') {
        reasons.push({
          code: 'diet-gluten-free-fail',
          text: 'Не подходит для безглютенового рациона: глютен или его следы в данных OFF',
          tone: 'danger',
          weight: 1,
          effect: 'fail',
        });
      } else {
        reasons.push({
          code: 'diet-gluten-free-unknown',
          text: 'Нет данных, гарантирующих отсутствие глютена',
          tone: 'muted',
          weight: 1,
          effect: 'unknown',
        });
      }
    }
  }

  if (dietPrefs.includes('dairy_free')) {
    if (hasLabel(passport, DAIRY_FREE_LABELS)) {
      reasons.push({
        code: 'diet-dairy-free-pass',
        text: 'Маркировка OFF: без молочного',
        tone: 'ok',
        weight: 1,
        effect: 'pass',
      });
    } else {
      const milk = matchAllergens(passport as AllergenSource | null | undefined, ['milk']).status;
      if (milk === 'match' || milk === 'maybe_traces') {
        reasons.push({
          code: 'diet-dairy-free-fail',
          text: 'Не подходит для безмолочного рациона: молоко или его следы в данных OFF',
          tone: 'danger',
          weight: 1,
          effect: 'fail',
        });
      } else {
        reasons.push({
          code: 'diet-dairy-free-unknown',
          text: 'Нет данных, гарантирующих отсутствие молочного',
          tone: 'muted',
          weight: 1,
          effect: 'unknown',
        });
      }
    }
  }

  if (!hasAllergenPrefs && dietPrefs.length === 0) {
    reasons.push({
      code: unsupportedDiet ? 'diet-unsupported' : 'prefs-empty',
      text: unsupportedDiet
        ? 'Диетическое предпочтение из профиля не проверяется по данным Open Food Facts'
        : 'В профиле не указаны аллергены и диетические предпочтения — персональная проверка недоступна',
      tone: 'muted',
      weight: 1,
      effect: 'unknown',
    });
  }

  addOptionalReasons(reasons, passport, safePrefs);

  const mandatory = reasons.filter((r) => r.weight === 1);
  let status: OffMatchStatus;
  if (mandatory.some((r) => r.effect === 'fail')) status = 'no-match';
  else if (mandatory.length === 0 || mandatory.some((r) => r.effect === 'unknown')) status = 'unknown';
  else status = 'match';
  if (!passport && status === 'unknown') {
    reasons.push({
      code: 'product-missing',
      text: 'Нет данных о продукте Open Food Facts',
      tone: 'muted',
      weight: 1,
      effect: 'unknown',
    });
  }

  return { status, reasons: sortReasons(reasons) };
}

/** Предпочтения для бейджа «подходит мне»: профиль → nutrition.foodAllergies + dietType(s). */
export function readOffUserPreferences(): OffUserPreferences {
  const allergens = readMyAllergens();
  const dietPrefs: string[] = [];
  try {
    const settings = getSettings();
    const nutrition = settings?.nutrition;
    const dietTypesRaw = nutrition?.dietTypes;
    const many: unknown[] = Array.isArray(dietTypesRaw) ? dietTypesRaw : [];
    const oneType = nutrition?.dietType;
    const one: unknown[] = typeof oneType === 'string' ? [oneType] : [];
    const list: unknown[] = many.length > 0 ? many : one;
    const seen = new Set<string>();
    for (const raw of list) {
      if (typeof raw !== 'string') continue;
      const value = raw.trim().toLowerCase();
      if (!value || value === 'omnivore') continue;
      if (seen.has(value)) continue;
      seen.add(value);
      dietPrefs.push(value);
    }
  } catch {
    /* профиль недоступен — остаются только аллергены */
  }
  return { allergens, dietPrefs };
}
