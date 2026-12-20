/**
 * usual-meals.ts — «обычные приёмы» и «как вчера» из реального дневника.
 *
 * Считает по последним 14 дням:
 *  - usual: для каждого приёма — набор продуктов, которые чаще всего едят
 *    вместе в этом приёме (не менее 2 дней с записями, продукт встречается в
 *    ≥ половине дней приёма; до 4 позиций). Нет истории — нет шаблона.
 *  - repeatYesterday: приёмы вчерашнего дня целиком (для чипа «Как вчера»).
 * Никаких «средних по пустым дням» и выдуманных порций: только фактические
 * записи дневника.
 */
import { diaryItemQty } from './diary-item-qty';

export interface UsualMealItem {
  name: string;
  /** КБЖУ за фактическую порцию (kcal — целое, Б/Ж/У — 0.1). */
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty: number;
  foodId?: string;
  category?: string;
  micros?: Record<string, number>;
  /** Сколько дней из истории встречался продукт в этом приёме. */
  days: number;
}

export interface UsualMealTemplate {
  meal: string;
  label: string;
  items: UsualMealItem[];
  total: { kcal: number; p: number; f: number; c: number };
  /** Сколько дней с этим приёмом участвовало в расчёте. */
  basedOnDays: number;
}

export interface RepeatMealTemplate {
  meal: string;
  label: string;
  items: Array<{
    name: string;
    kcal: number;
    p: number;
    f: number;
    c: number;
    qty: number;
    foodId?: string;
    category?: string;
    micros?: Record<string, number>;
  }>;
  total: { kcal: number; p: number; f: number; c: number };
}

const MEAL_LABEL: Record<string, string> = {
  Завтрак: 'Обычный завтрак',
  Обед: 'Обычный обед',
  Ужин: 'Обычный ужин',
  Перекус: 'Обычный перекус',
  Полдник: 'Обычный полдник',
  'Второй завтрак': 'Обычный второй завтрак',
};

export function usualMealLabel(meal: string): string {
  return MEAL_LABEL[meal] || `Обычный ${String(meal || 'приём').toLowerCase()}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d + days);
  const mm = `${dt.getMonth() + 1}`.padStart(2, '0');
  const dd = `${dt.getDate()}`.padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

const round1 = (v: number) => Math.round((Number(v) || 0) * 10) / 10;

function normalizeItem(item: any): {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty: number;
  foodId?: string;
  category?: string;
  micros?: Record<string, number>;
} | null {
  if (!item || typeof item !== 'object') return null;
  const name = String(item.name ?? '').trim();
  if (!name) return null;
  // Дневник хранит старые порции строкой («250 г»): Number() давал NaN → 100.
  const qty = Math.max(1, Math.round(diaryItemQty(item.qty)));
  return {
    name,
    kcal: Math.max(0, Math.round(Number(item.kcal) || 0)),
    p: Math.max(0, round1(Number(item.p))),
    f: Math.max(0, round1(Number(item.f))),
    c: Math.max(0, round1(Number(item.c))),
    qty,
    ...(item.foodId ? { foodId: String(item.foodId) } : {}),
    ...(item.category ? { category: String(item.category) } : {}),
    ...(item.micros && typeof item.micros === 'object' ? { micros: item.micros } : {}),
  };
}

function sumTotals(items: Array<{ kcal: number; p: number; f: number; c: number }>) {
  return items.reduce(
    (acc, it) => ({
      kcal: acc.kcal + Math.round(it.kcal || 0),
      p: round1(acc.p + (it.p || 0)),
      f: round1(acc.f + (it.f || 0)),
      c: round1(acc.c + (it.c || 0)),
    }),
    { kcal: 0, p: 0, f: 0, c: 0 },
  );
}

/**
 * «Обычные приёмы» по последним `days` дням до `todayIso` (сегодня не берём,
 * чтобы шаблон не строился из текущего незавершённого приёма; вчера — можно).
 */
export function buildUsualMeals(
  diary: Record<string, any> | null | undefined,
  todayIso: string,
  options: { days?: number; minDays?: number } = {},
): UsualMealTemplate[] {
  const daysToScan = Math.max(3, Math.min(30, Math.round(options.days ?? 14)));
  const minDays = Math.max(2, Math.round(options.minDays ?? 2));
  const source = diary && typeof diary === 'object' ? diary : {};
  const byMeal = new Map<string, Array<Record<string, any>>>();

  for (let n = 1; n <= daysToScan; n++) {
    const date = addDaysIso(todayIso, -n);
    const meals = source[date]?.meals;
    if (!meals || typeof meals !== 'object') continue;
    for (const [meal, rawItems] of Object.entries(meals)) {
      if (!Array.isArray(rawItems) || rawItems.length === 0) continue;
      const items = rawItems.map(normalizeItem).filter(Boolean) as Array<NonNullable<ReturnType<typeof normalizeItem>>>;
      if (items.length === 0) continue;
      const list = byMeal.get(meal) || [];
      list.push({ date, items });
      byMeal.set(meal, list);
    }
  }

  const out: UsualMealTemplate[] = [];
  for (const [meal, dayRecords] of byMeal.entries()) {
    const daysWithMeal = dayRecords.length;
    if (daysWithMeal < minDays) continue;
    // Сколько дней встречался каждый продукт (по нормализованному имени).
    const stats = new Map<
      string,
      { name: string; days: number; last: any; foodId?: string; category?: string; order: number }
    >();
    for (const rec of dayRecords) {
      const seenToday = new Set<string>();
      for (let idx = 0; idx < rec.items.length; idx++) {
        const item = rec.items[idx];
        const key = item.name.toLowerCase().replace(/ё/g, 'е');
        if (seenToday.has(key)) continue;
        seenToday.add(key);
        const prev = stats.get(key);
        stats.set(key, {
          name: prev?.name ?? item.name,
          days: (prev?.days || 0) + 1,
          // dayRecords идёт от вчера к более старым дням: первое вхождение — самое свежее.
          last: prev?.last ?? item,
          foodId: prev?.foodId || item.foodId,
          category: prev?.category || item.category,
          // Порядок как в самом свежем дне (dayRecords начинается со вчера).
          order: prev?.order ?? idx,
        });
      }
    }
    const threshold = Math.max(minDays, Math.ceil(daysWithMeal / 2));
    const candidates = [...stats.values()]
      .filter((s) => s.days >= threshold)
      .sort((a, b) => b.days - a.days || a.order - b.order || a.name.localeCompare(b.name, 'ru'))
      .slice(0, 4);
    if (candidates.length === 0) continue;
    const items: UsualMealItem[] = candidates.map((c) => ({
      name: c.last.name,
      kcal: c.last.kcal,
      p: c.last.p,
      f: c.last.f,
      c: c.last.c,
      qty: c.last.qty,
      ...(c.foodId ? { foodId: c.foodId } : {}),
      ...(c.category ? { category: c.category } : {}),
      ...(c.last.micros ? { micros: c.last.micros } : {}),
      days: c.days,
    }));
    out.push({
      meal,
      label: usualMealLabel(meal),
      items,
      total: sumTotals(items),
      basedOnDays: daysWithMeal,
    });
  }
  const order = ['Завтрак', 'Второй завтрак', 'Обед', 'Полдник', 'Ужин', 'Перекус'];
  return out.sort((a, b) => {
    const ai = order.indexOf(a.meal);
    const bi = order.indexOf(b.meal);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}

/** Вчерашние приёмы целиком — для «Как вчера · Обед». */
export function buildRepeatYesterday(
  diary: Record<string, any> | null | undefined,
  todayIso: string,
): RepeatMealTemplate[] {
  const yesterday = addDaysIso(todayIso, -1);
  const meals = diary?.[yesterday]?.meals;
  if (!meals || typeof meals !== 'object') return [];
  const out: RepeatMealTemplate[] = [];
  for (const [meal, rawItems] of Object.entries(meals)) {
    if (!Array.isArray(rawItems) || rawItems.length === 0) continue;
    const items = rawItems
      .map(normalizeItem)
      .filter(Boolean)
      .map((it) => ({ ...it! }));
    if (items.length === 0) continue;
    out.push({
      meal,
      label: `Как вчера · ${meal}`,
      items,
      total: sumTotals(items),
    });
  }
  return out;
}

/**
 * Шаблон «обычного приёма» → одна агрегированная запись для чипа виджета:
 * тап пишет одну строку с итогом и составом в `recipe`-совместимом виде
 * (дневник при желании раскрывает состав). Возвращает null, если нет позиций.
 */
export function usualMealToQuick(template: UsualMealTemplate): {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty: number;
  meal: string;
} | null {
  if (!template || template.items.length === 0) return null;
  const total = template.total;
  const qty = template.items.reduce((s, it) => s + (Number(it.qty) || 0), 0) || 100;
  return {
    name: template.label.slice(0, 28),
    kcal: Math.max(0, Math.round(total.kcal)),
    p: Math.max(0, Math.round(total.p)),
    f: Math.max(0, Math.round(total.f)),
    c: Math.max(0, Math.round(total.c)),
    qty: Math.round(qty),
    meal: template.meal,
  };
}

/** Вчерашний приём → одна агрегированная запись для чипа «Как вчера». */
export function repeatMealToQuick(
  template: RepeatMealTemplate,
): { name: string; kcal: number; p: number; f: number; c: number; qty: number; meal: string } | null {
  if (!template || template.items.length === 0) return null;
  const qty = template.items.reduce((s, it) => s + (Number(it.qty) || 0), 0) || 100;
  return {
    name: template.label.slice(0, 28),
    kcal: Math.max(0, Math.round(template.total.kcal)),
    p: Math.max(0, Math.round(template.total.p)),
    f: Math.max(0, Math.round(template.total.f)),
    c: Math.max(0, Math.round(template.total.c)),
    qty: Math.round(qty),
    meal: template.meal,
  };
}
