export const CAT_MAP_LABEL: Record<string, string> = {
  protein: '🥩 Мясо/Рыба',
  carb: '🥔 Углеводы',
  fat: '🧈 Жиры',
  dairy: '🥛 Молочка',
  veg_fruit: '🥦 Овощи/Фрукты',
  grain: '🌾 Крупы',
  supplement: '💊 Добавки',
  fast_food: '🍔 Фаст-фуд',
  other: '📦 Прочее',
};

export const CAT_MAP_EMOJI: Record<string, string> = {
  protein: '🥩',
  carb: '🥔',
  fat: '🧈',
  dairy: '🥛',
  veg_fruit: '🥦',
  grain: '🌾',
  supplement: '💊',
  fast_food: '🍔',
  other: '📦',
};

export function addToCart(item: {
  name: string;
  kcal: number;
  amount?: number;
  category?: string;
  protein?: number;
  fat?: number;
  carbs?: number;
}): boolean {
  // FIX button-audit: возвращаем результат записи и при создании дефолтного списка
  // используем именно новый id, а не carts[0].id; диспатчим he-cart-updated для живого UI.
  try {
    let activeId = localStorage.getItem('he_active_store_id') || '';
    const raw = JSON.parse(localStorage.getItem('he_nutrition_carts') || '[]');
    const carts: CartStore[] = Array.isArray(raw) ? raw : [];
    if (!activeId || !carts.find((s) => s.id === activeId)) {
      const id = 'store_' + Date.now();
      carts.push({ id, name: 'Основной список', notes: '', sortOrder: carts.length, items: [] });
      localStorage.setItem('he_active_store_id', id);
      activeId = id;
    }
    const si = carts.findIndex((s) => s.id === activeId);
    if (si >= 0) {
      carts[si].items.push({
        id: 'ci_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: item.name,
        kcal: Math.round(item.kcal),
        amount: item.amount ?? 100,
        category: item.category ?? 'other',
        price: 0,
        note: '',
        checked: false,
        ...(typeof item.protein === 'number' ? { protein: item.protein } : {}),
        ...(typeof item.fat === 'number' ? { fat: item.fat } : {}),
        ...(typeof item.carbs === 'number' ? { carbs: item.carbs } : {}),
      });
      localStorage.setItem('he_nutrition_carts', JSON.stringify(carts));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('he-cart-updated'));
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface CartItemEnhanced {
  id: string;
  name: string;
  kcal: number;
  amount: number;
  category: string;
  price: number;
  note: string;
  checked?: boolean;
  protein?: number;
  fat?: number;
  carbs?: number;
}
export interface CartStore {
  id: string;
  name: string;
  notes: string;
  sortOrder: number;
  items: CartItemEnhanced[];
}
export const CART_CAT_LABELS: Record<string, string> = {
  protein: '🥩 Мясо/рыба',
  dairy: '🥛 Молочка',
  carb: '🍚 Крупы',
  grain: '🌾 Зерновые',
  fat: '🧈 Жиры/масла',
  veg_fruit: '🥦 Овощи/фрукты',
  fast_food: '🍔 Фастфуд',
  supplement: '💊 Добавки',
  other: '📦 Прочее',
};
export function getCarts(): CartStore[] {
  try {
    const raw = JSON.parse(localStorage.getItem('he_nutrition_carts') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}
/**
 * FIX (аудит NUT-35): запись корзины не имеет права бросать из обработчика клика.
 * Возвращает false при квоте — состояние в памяти остаётся, пользователь не теряет экран.
 */
export function saveCarts(carts: CartStore[]): boolean {
  try {
    localStorage.setItem('he_nutrition_carts', JSON.stringify(carts));
    return true;
  } catch (e) {
    console.warn('[Carts] save failed (quota?)', e);
    return false;
  }
}
export function getActiveStoreId(): string {
  return localStorage.getItem('he_active_store_id') || '';
}
export function setActiveStoreId(id: string) {
  localStorage.setItem('he_active_store_id', id);
}
