/**
 * Список покупок из дневника питания: группирует продукты за последние
 * `days` дней по суммарным граммам и форматирует текстовый список.
 */

export interface ShoppingItem {
  name: string;
  grams: number;
  times: number;
}

function parseLocalDate(iso: string): Date | null {
  const parts = String(iso).split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts.map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseQty(qty: unknown): number {
  if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) return qty;
  if (typeof qty === 'string') {
    const match = qty.match(/[\d.,]+/);
    if (match) {
      const value = parseFloat(match[0].replace(',', '.'));
      if (Number.isFinite(value) && value > 0) return value;
    }
  }
  return 100;
}

function normalizeName(name: unknown): { display: string; key: string } | null {
  if (typeof name !== 'string') return null;
  const display = name.trim().replace(/\s+/g, ' ');
  if (!display) return null;
  return { display, key: display.toLowerCase() };
}

function collectDayItems(day: any, out: any[]): void {
  if (!day || typeof day !== 'object') return;
  if (Array.isArray(day)) {
    out.push(...day);
    return;
  }
  const meals = (day as any).meals;
  if (meals && typeof meals === 'object') {
    for (const items of Object.values(meals)) {
      if (Array.isArray(items)) out.push(...items);
    }
    return;
  }
  for (const items of Object.values(day)) {
    if (Array.isArray(items)) out.push(...items);
  }
}

export function aggregateShoppingList(
  diaryData: Record<string, any>,
  opts: { days: number; endDateISO: string; limit?: number },
): ShoppingItem[] {
  if (!diaryData || typeof diaryData !== 'object') return [];
  const dayCount = Math.floor(opts?.days ?? 0);
  if (!(dayCount >= 1)) return [];

  const endDate = parseLocalDate(opts.endDateISO);
  if (!endDate) return [];

  const startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  startDate.setDate(startDate.getDate() - (dayCount - 1));
  const startISO = toLocalISO(startDate);
  const endISO = toLocalISO(endDate);

  const dates = Object.keys(diaryData)
    .filter((date) => date >= startISO && date <= endISO)
    .sort();

  const grouped = new Map<string, ShoppingItem>();
  for (const date of dates) {
    const items: any[] = [];
    collectDayItems(diaryData[date], items);
    for (const item of items) {
      const rawName = typeof item === 'string' ? item : item?.name;
      const normalized = normalizeName(rawName);
      if (!normalized) continue;
      const grams = parseQty(typeof item === 'string' ? undefined : item?.qty);
      const existing = grouped.get(normalized.key);
      if (existing) {
        existing.grams += grams;
        existing.times += 1;
      } else {
        grouped.set(normalized.key, { name: normalized.display, grams, times: 1 });
      }
    }
  }

  const limit = opts.limit === undefined ? 20 : Math.max(0, Math.floor(opts.limit));
  const safeLimit = Number.isFinite(limit) ? limit : 20;
  return Array.from(grouped.values())
    .sort((a, b) => b.grams - a.grams)
    .slice(0, safeLimit);
}

function formatGrams(grams: number): string {
  return grams >= 1000 ? `${(grams / 1000).toFixed(1).replace('.', ',')} кг` : `${grams} г`;
}

export function formatShoppingList(items: ShoppingItem[], days: number): string {
  if (!items || items.length === 0) {
    return '🛒 Список покупок пуст: за этот период в дневнике ничего нет.';
  }
  const lines = items.map((item) => `• ${item.name} — ${formatGrams(item.grams)} (×${item.times})`);
  return [`🛒 Список покупок на ${days} дн.:`, ...lines].join('\n');
}
