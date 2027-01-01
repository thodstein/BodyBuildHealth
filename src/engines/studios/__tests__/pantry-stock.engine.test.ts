/**
 * pantry-stock.engine.test.ts — мини-склад (D-11): CRUD и лимиты, списание,
 * статусы с границами срока (сегодня/через 3 дня/вчера), сводка, перенос в
 * список покупок без дублей, быстрый ввод срока (+1m/+2w/+3d/+1y, MMDD,
 * DD.MM, DD.MM.YYYY, ISO) с переходами месяца/года и битое хранилище.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  PANTRY_ITEMS_MAX,
  PANTRY_STOCK_KEY,
  addPantryItem,
  consumePantryItem,
  listPantryItems,
  pantryStatus,
  pantrySummary,
  pantryToShoppingItems,
  parseQuickExpiry,
  removePantryItem,
  updatePantryItem,
  type PantryItem,
} from '../pantry-stock.engine';

interface MockStorage extends Storage {
  map: Map<string, string>;
  failNextSet: boolean;
  silentIgnoreSet: boolean;
}

function makeStorage(): MockStorage {
  const map = new Map<string, string>();
  const storage: MockStorage = {
    map,
    failNextSet: false,
    silentIgnoreSet: false,
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (storage.failNextSet) {
        storage.failNextSet = false;
        throw new DOMException('quota', 'QuotaExceededError');
      }
      if (storage.silentIgnoreSet) return;
      map.set(key, String(value));
    },
  };
  return storage;
}

let storage: MockStorage;
let seq = 1000;
const nextNow = () => ++seq;
const T = (now: number) => ({ storage, now });

function mkPantryItem(partial: Partial<PantryItem> & Pick<PantryItem, 'name'>): PantryItem {
  return {
    id: 'p1',
    qty: 1,
    unit: 'шт',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

describe('склад: CRUD, лимиты и валидация', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('пустое хранилище → пустой список; добавление сохраняет поля и дефолты', () => {
    expect(listPantryItems(storage)).toEqual([]);

    const res = addPantryItem(
      { name: '  Творог   5% ', qty: 0.5, unit: 'кг', expiresAt: '2026-02-01', lowThreshold: 1 },
      T(5000),
    );
    expect(res.ok).toBe(true);
    expect(res.item).toMatchObject({
      id: res.itemId,
      name: 'Творог 5%',
      qty: 0.5,
      unit: 'кг',
      expiresAt: '2026-02-01',
      lowThreshold: 1,
      addedAt: new Date(5000).toISOString(),
      updatedAt: new Date(5000).toISOString(),
    });
    const items = listPantryItems(storage);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Творог 5%', qty: 0.5, unit: 'кг' });
    const raw = JSON.parse(storage.map.get(PANTRY_STOCK_KEY) || '{}') as { version: number; items: unknown[] };
    expect(raw.version).toBe(1);
    expect(raw.items).toHaveLength(1);

    // дефолты: qty=1, unit=шт, без срока и порога
    const salt = addPantryItem({ name: 'Соль' }, T(nextNow()));
    expect(salt.ok).toBe(true);
    expect(salt.item).toMatchObject({ name: 'Соль', qty: 1, unit: 'шт' });
    expect(salt.item?.expiresAt).toBeUndefined();
    expect(salt.item?.lowThreshold).toBeUndefined();

    // результат — копия: мутация не портит хранилище
    items[0].name = 'Испорчено';
    expect(listPantryItems(storage)[0].name).toBe('Творог 5%');
  });

  it('валидация имени/количества/единицы/срока/порога и опций id', () => {
    expect(addPantryItem({ name: '   ' }, T(nextNow())).error).toBe('name');
    expect(addPantryItem({ name: 'x'.repeat(81) }, T(nextNow())).error).toBe('name');
    expect(addPantryItem({ name: 'Сахар', qty: 0 }, T(nextNow())).error).toBe('qty');
    expect(addPantryItem({ name: 'Сахар', qty: -1 }, T(nextNow())).error).toBe('qty');
    expect(addPantryItem({ name: 'Сахар', qty: Number.NaN }, T(nextNow())).error).toBe('qty');
    expect(addPantryItem({ name: 'Сахар', unit: 'ведро' as never }, T(nextNow())).error).toBe('invalid');
    expect(addPantryItem({ name: 'Сахар', expiresAt: '2026-02-30' }, T(nextNow())).error).toBe('invalid');
    expect(addPantryItem({ name: 'Сахар', expiresAt: 'завтра' }, T(nextNow())).error).toBe('invalid');
    expect(addPantryItem({ name: 'Сахар', lowThreshold: 0 }, T(nextNow())).error).toBe('invalid');
    expect(addPantryItem({ name: 'Сахар', lowThreshold: -2 }, T(nextNow())).error).toBe('invalid');
    expect(listPantryItems(storage)).toEqual([]);

    const withId = addPantryItem({ name: 'Сахар' }, { ...T(nextNow()), id: 'sugar' });
    expect(withId.ok).toBe(true);
    expect(withId.itemId).toBe('sugar');
    expect(addPantryItem({ name: 'Сахар' }, { ...T(nextNow()), id: 'sugar' }).error).toBe('duplicate');
    expect(addPantryItem({ name: 'Сахар' }, { ...T(nextNow()), id: '   ' }).error).toBe('invalid');
  });

  it('лимит 200 позиций', () => {
    for (let i = 0; i < PANTRY_ITEMS_MAX; i += 1) {
      expect(addPantryItem({ name: `Продукт ${i}`, qty: 1 }, T(nextNow())).ok).toBe(true);
    }
    expect(listPantryItems(storage)).toHaveLength(PANTRY_ITEMS_MAX);
    expect(addPantryItem({ name: 'Лишний' }, T(nextNow())).error).toBe('limit');
    expect(listPantryItems(storage)).toHaveLength(PANTRY_ITEMS_MAX);
  });

  it('update меняет поля и очищает срок/порог через null; ошибки not_found/invalid/qty', () => {
    const added = addPantryItem(
      { name: 'Курица', qty: 2, unit: 'кг', expiresAt: '2026-03-01', lowThreshold: 1 },
      T(nextNow()),
    );
    expect(added.ok).toBe(true);
    const id = added.itemId!;

    const upd = updatePantryItem(
      id,
      { name: 'Куриная грудка', qty: 1.5, unit: 'г', expiresAt: '2026-03-05', lowThreshold: 300 },
      T(nextNow()),
    );
    expect(upd.ok).toBe(true);
    expect(upd.item).toMatchObject({
      name: 'Куриная грудка',
      qty: 1.5,
      unit: 'г',
      expiresAt: '2026-03-05',
      lowThreshold: 300,
    });

    const cleared = updatePantryItem(id, { expiresAt: null, lowThreshold: null, qty: 0 }, T(nextNow()));
    expect(cleared.ok).toBe(true);
    const item = listPantryItems(storage)[0];
    expect(item.qty).toBe(0);
    expect(item.expiresAt).toBeUndefined();
    expect(item.lowThreshold).toBeUndefined();

    expect(updatePantryItem(id, { name: '  ' }, T(nextNow())).error).toBe('name');
    expect(updatePantryItem(id, { qty: -1 }, T(nextNow())).error).toBe('qty');
    expect(updatePantryItem(id, { unit: 'ведро' as never }, T(nextNow())).error).toBe('invalid');
    expect(updatePantryItem(id, { expiresAt: '2026-13-01' }, T(nextNow())).error).toBe('invalid');
    expect(updatePantryItem(id, { lowThreshold: 0 }, T(nextNow())).error).toBe('invalid');
    expect(updatePantryItem('nope', { qty: 1 }, T(nextNow())).error).toBe('not_found');
    expect(listPantryItems(storage)[0].name).toBe('Куриная грудка');
  });

  it('remove удаляет позицию; повторный вызов → not_found', () => {
    const a = addPantryItem({ name: 'Рис', qty: 2, unit: 'кг' }, T(nextNow()));
    const b = addPantryItem({ name: 'Гречка', qty: 1, unit: 'кг' }, T(nextNow()));
    const removed = removePantryItem(a.itemId!, T(nextNow()));
    expect(removed.ok).toBe(true);
    expect(removed.removed).toBe(1);
    expect(listPantryItems(storage).map((i) => i.name)).toEqual(['Гречка']);
    expect(removePantryItem(a.itemId!, T(nextNow())).error).toBe('not_found');
    expect(listPantryItems(storage).map((i) => i.id)).toEqual([b.itemId]);
  });

  it('квота/молчаливый игнор записи → quota, стор не меняется', () => {
    addPantryItem({ name: 'Хлеб', qty: 1 }, T(nextNow()));
    storage.failNextSet = true;
    const failed = addPantryItem({ name: 'Молоко', qty: 1 }, T(nextNow()));
    expect(failed.ok).toBe(false);
    expect(failed.error).toBe('quota');
    expect(listPantryItems(storage).map((i) => i.name)).toEqual(['Хлеб']);
    expect(failed.items.map((i) => i.name)).toEqual(['Хлеб']);

    storage.silentIgnoreSet = true;
    const ignored = addPantryItem({ name: 'Кефир', qty: 1 }, T(nextNow()));
    expect(ignored.ok).toBe(false);
    expect(ignored.error).toBe('quota');
    storage.silentIgnoreSet = false;
    expect(listPantryItems(storage).map((i) => i.name)).toEqual(['Хлеб']);
  });
});

describe('склад: списание consumePantryItem', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('частичное списание, списание в ноль с клампом, qty<0/NaN → ошибка, qty=0 → no-op', () => {
    const added = addPantryItem({ name: 'Творог', qty: 2.5, unit: 'кг' }, T(nextNow()));
    const id = added.itemId!;

    const partial = consumePantryItem(id, 1, T(nextNow()));
    expect(partial.ok).toBe(true);
    expect(partial.consumed).toBe(1);
    expect(partial.item?.qty).toBe(1.5);
    expect(listPantryItems(storage)[0].qty).toBe(1.5);

    // отрицательное и нечисловое количество — ошибка, стор не меняется
    const negative = consumePantryItem(id, -1, T(nextNow()));
    expect(negative.ok).toBe(false);
    expect(negative.error).toBe('qty');
    expect(negative.items[0].qty).toBe(1.5);
    expect(consumePantryItem(id, Number.NaN, T(nextNow())).error).toBe('qty');
    expect(listPantryItems(storage)[0].qty).toBe(1.5);

    // ноль — no-op
    const zero = consumePantryItem(id, 0, T(nextNow()));
    expect(zero.ok).toBe(true);
    expect(zero.consumed).toBe(0);
    expect(listPantryItems(storage)[0].qty).toBe(1.5);

    // больше остатка — списывается ровно остаток, qty = 0
    const all = consumePantryItem(id, 10, T(nextNow()));
    expect(all.ok).toBe(true);
    expect(all.consumed).toBe(1.5);
    expect(all.item?.qty).toBe(0);
    expect(listPantryItems(storage)[0].qty).toBe(0);

    // повторное списание с нуля — 0
    const again = consumePantryItem(id, 1, T(nextNow()));
    expect(again.ok).toBe(true);
    expect(again.consumed).toBe(0);
    expect(listPantryItems(storage)[0].qty).toBe(0);

    expect(consumePantryItem('nope', 1, T(nextNow())).error).toBe('not_found');
  });

  it('ошибка записи при списании не меняет остаток на складе', () => {
    const added = addPantryItem({ name: 'Сыр', qty: 3, unit: 'кг' }, T(nextNow()));
    storage.failNextSet = true;
    const res = consumePantryItem(added.itemId!, 1, T(nextNow()));
    expect(res.ok).toBe(false);
    expect(res.error).toBe('quota');
    expect(listPantryItems(storage)[0].qty).toBe(3);
  });
});

describe('склад: статусы и сводка', () => {
  const TODAY = '2026-03-10';

  beforeEach(() => {
    storage = makeStorage();
  });

  it('границы срока: сегодня / через 3 дня / через 4 дня / вчера', () => {
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-10' }), TODAY)).toBe('expiring');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-13' }), TODAY)).toBe('expiring');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-14' }), TODAY)).toBe('ok');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-09' }), TODAY)).toBe('expired');
    // переход месяца: 27.02 → 01.03 = 2 дня, 03.03 = 4 дня
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-01' }), '2026-02-27')).toBe('expiring');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-02' }), '2026-02-27')).toBe('expiring');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2, expiresAt: '2026-03-03' }), '2026-02-27')).toBe('ok');
  });

  it('low/out/ok: порог по умолчанию 1, заданный порог, out при qty<=0', () => {
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 2 }), TODAY)).toBe('ok');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 1.5 }), TODAY)).toBe('ok');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 1 }), TODAY)).toBe('low');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 0.5 }), TODAY)).toBe('low');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 3, lowThreshold: 3 }), TODAY)).toBe('low');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 3.01, lowThreshold: 3 }), TODAY)).toBe('ok');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 0 }), TODAY)).toBe('out');
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: -1 }), TODAY)).toBe('out');
    // отсутствие / битые поля не роняют
    expect(pantryStatus(null, TODAY)).toBe('out');
    expect(pantryStatus({ qty: 2, expiresAt: 'мусор' }, TODAY)).toBe('ok');
  });

  it('приоритет статусов: out > expired > expiring > low > ok', () => {
    // qty 0 важнее истёкшего срока
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 0, expiresAt: '2026-03-01' }), TODAY)).toBe('out');
    // истёкший срок важнее низкого остатка
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 0.5, expiresAt: '2026-03-01' }), TODAY)).toBe('expired');
    // «скоро истекает» важнее низкого остатка
    expect(pantryStatus(mkPantryItem({ name: 'A', qty: 0.5, expiresAt: '2026-03-12' }), TODAY)).toBe('expiring');
  });

  it('pantrySummary считает взаимоисключающие статусы и total', () => {
    addPantryItem({ name: 'Рис', qty: 5, unit: 'кг' }, T(nextNow())); // ok
    addPantryItem({ name: 'Творог', qty: 1, unit: 'кг' }, T(nextNow())); // low (порог 1)
    const kefir = addPantryItem({ name: 'Кефир', qty: 1, unit: 'л' }, T(nextNow()));
    consumePantryItem(kefir.itemId!, 1, T(nextNow())); // out
    addPantryItem({ name: 'Сыр', qty: 5, unit: 'кг', expiresAt: '2026-03-12' }, T(nextNow())); // expiring
    addPantryItem({ name: 'Курица', qty: 5, unit: 'кг', expiresAt: '2026-03-09' }, T(nextNow())); // expired

    expect(pantrySummary(TODAY, storage)).toEqual({ total: 5, low: 1, out: 1, expiring: 1, expired: 1 });
    expect(pantrySummary(TODAY, makeStorage())).toEqual({ total: 0, low: 0, out: 0, expiring: 0, expired: 0 });
  });
});

describe('склад → список покупок: pantryToShoppingItems', () => {
  const TODAY = '2026-03-10';

  it('берёт low/out/expired, qty = недостающее или 1, заметки, без дублей', () => {
    const items: PantryItem[] = [
      mkPantryItem({ id: '1', name: 'Творог', qty: 0.5, unit: 'кг', lowThreshold: 2 }), // low → 1.5
      mkPantryItem({ id: '2', name: 'Кефир', qty: 0, unit: 'л' }), // out → 1 (порог по умолчанию)
      mkPantryItem({ id: '3', name: 'Курица', qty: 2, unit: 'кг', expiresAt: '2026-03-09' }), // expired → 2
      mkPantryItem({ id: '4', name: 'Сыр', qty: 1, unit: 'кг', expiresAt: '2026-03-12' }), // expiring — не берём
      mkPantryItem({ id: '5', name: 'Рис', qty: 5, unit: 'кг' }), // ok — не берём
      // дубль по имени+единице — схлопывается
      mkPantryItem({ id: '6', name: ' творог ', qty: 0.2, unit: 'кг', lowThreshold: 2 }),
      // то же имя, другая единица — отдельная строка
      mkPantryItem({ id: '7', name: 'Творог', qty: 0, unit: 'шт' }),
    ];
    const out = pantryToShoppingItems(items, TODAY);
    expect(out).toEqual([
      { name: 'Творог', qty: 1.5, unit: 'кг', category: 'dairy', note: 'склад: заканчивается' },
      { name: 'Кефир', qty: 1, unit: 'л', category: 'dairy', note: 'склад: закончилось' },
      { name: 'Курица', qty: 2, unit: 'кг', category: 'meat_fish', note: 'склад: истёк срок' },
      { name: 'Творог', qty: 1, unit: 'шт', category: 'dairy', note: 'склад: закончилось' },
    ]);

    // low, когда до порога «ноль» (qty === порог) → минимум 1
    const edge = pantryToShoppingItems([mkPantryItem({ name: 'Хлеб', qty: 1, unit: 'шт' })], TODAY);
    expect(edge).toEqual([{ name: 'Хлеб', qty: 1, unit: 'шт', category: 'bakery', note: 'склад: заканчивается' }]);

    // expired с нулевым остатком → out
    const zeroExpired = pantryToShoppingItems(
      [mkPantryItem({ name: 'Молоко', qty: 0, unit: 'л', expiresAt: '2026-03-01' })],
      TODAY,
    );
    expect(zeroExpired[0].note).toBe('склад: закончилось');

    // пустой/битый вход
    expect(pantryToShoppingItems([], TODAY)).toEqual([]);
    expect(pantryToShoppingItems(null, TODAY)).toEqual([]);
  });
});

describe('быстрый ввод срока: parseQuickExpiry', () => {
  it('смещения +Nm/+Nw/+Nd/+Ny с переходами месяца и года', () => {
    expect(parseQuickExpiry('+1m', '2026-01-31')).toBe('2026-02-28');
    expect(parseQuickExpiry('+1m', '2024-01-31')).toBe('2024-02-29');
    expect(parseQuickExpiry('+1m', '2026-12-15')).toBe('2027-01-15');
    expect(parseQuickExpiry('+2m', '2026-11-30')).toBe('2027-01-30');
    expect(parseQuickExpiry('+2w', '2026-12-25')).toBe('2027-01-08');
    expect(parseQuickExpiry('+3d', '2026-12-30')).toBe('2027-01-02');
    expect(parseQuickExpiry('+1y', '2024-02-29')).toBe('2025-02-28');
    expect(parseQuickExpiry('+1y', '2026-12-31')).toBe('2027-12-31');
    // регистр и пробелы
    expect(parseQuickExpiry(' +1M ', '2026-03-31')).toBe('2026-04-30');
    // невалидные смещения
    expect(parseQuickExpiry('+1x', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('+0d', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('+1000d', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('+', '2026-03-01')).toBeNull();
  });

  it('MMDD: текущий год, прошедшая дата → следующий год, границы года', () => {
    expect(parseQuickExpiry('1225', '2026-03-01')).toBe('2026-12-25');
    // сегодняшняя дата ещё «не прошла» — остаётся в текущем году
    expect(parseQuickExpiry('0102', '2026-01-02')).toBe('2026-01-02');
    expect(parseQuickExpiry('0101', '2026-12-31')).toBe('2027-01-01');
    expect(parseQuickExpiry('1225', '2026-12-26')).toBe('2027-12-25');
    // високосный февраль
    expect(parseQuickExpiry('0229', '2024-01-01')).toBe('2024-02-29');
    expect(parseQuickExpiry('0229', '2026-01-01')).toBeNull();
    // несуществующие даты
    expect(parseQuickExpiry('1301', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('0230', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('0000', '2026-03-01')).toBeNull();
  });

  it('DD.MM и DD.MM.YYYY', () => {
    expect(parseQuickExpiry('25.12', '2026-03-01')).toBe('2026-12-25');
    expect(parseQuickExpiry('01.01', '2026-12-31')).toBe('2027-01-01');
    expect(parseQuickExpiry('31.12', '2026-12-31')).toBe('2026-12-31');
    expect(parseQuickExpiry('05.03', '2026-03-06')).toBe('2027-03-05');
    expect(parseQuickExpiry('25.12.2027', '2026-03-01')).toBe('2027-12-25');
    expect(parseQuickExpiry('29.02.2028', '2026-01-01')).toBe('2028-02-29');
    expect(parseQuickExpiry('29.02.2027', '2026-01-01')).toBeNull();
    expect(parseQuickExpiry('31.02.2027', '2026-01-01')).toBeNull();
    expect(parseQuickExpiry('32.12', '2026-01-01')).toBeNull();
    expect(parseQuickExpiry('12.13', '2026-01-01')).toBeNull();
    expect(parseQuickExpiry('25.12.26', '2026-01-01')).toBeNull();
  });

  it('ISO YYYY-MM-DD и мусор → null', () => {
    expect(parseQuickExpiry('2027-01-01', '2026-03-01')).toBe('2027-01-01');
    expect(parseQuickExpiry('2024-02-29', '2026-03-01')).toBe('2024-02-29');
    expect(parseQuickExpiry('2026-02-30', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('2026-13-01', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('2026-2-3', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('   ', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('завтра', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('12/25', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry('123', '2026-03-01')).toBeNull();
    expect(parseQuickExpiry(null as never, '2026-03-01')).toBeNull();
  });
});

describe('склад: битое хранилище', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('битый JSON и объект без items → пустой список', () => {
    storage.map.set(PANTRY_STOCK_KEY, '{битый json');
    expect(listPantryItems(storage)).toEqual([]);
    storage.map.set(PANTRY_STOCK_KEY, JSON.stringify({ version: 1, items: 'nope' }));
    expect(listPantryItems(storage)).toEqual([]);
    storage.map.set(PANTRY_STOCK_KEY, JSON.stringify({ version: 1 }));
    expect(listPantryItems(storage)).toEqual([]);
    storage.map.set(PANTRY_STOCK_KEY, '');
    expect(listPantryItems(storage)).toEqual([]);
  });

  it('мусорные записи отбрасываются, поля нормализуются, дубли id переименовываются', () => {
    const raw = {
      version: 1,
      items: [
        null,
        'garbage',
        { name: '' },
        { name: '  Хлеб  ', qty: '2', unit: 'ведро' },
        { name: 'Молоко', qty: -1 },
        { name: 'Кефир', qty: 0, unit: 'л', expiresAt: '2026-02-30' },
        { id: 'a', name: 'Сыр', qty: 1, unit: 'кг', expiresAt: '2026-03-01', lowThreshold: '0.5' },
        { id: 'a', name: 'Дубль', qty: 1_000_000_000, unit: 'кг' },
      ],
    };
    storage.map.set(PANTRY_STOCK_KEY, JSON.stringify(raw));
    const items = listPantryItems(storage);
    expect(items.map((i) => i.name)).toEqual(['Хлеб', 'Кефир', 'Сыр', 'Дубль']);
    expect(items[0]).toMatchObject({ name: 'Хлеб', qty: 2, unit: 'шт' });
    expect(items[0].expiresAt).toBeUndefined();
    expect(items[1]).toMatchObject({ name: 'Кефир', qty: 0, unit: 'л' });
    expect(items[1].expiresAt).toBeUndefined();
    expect(items[2]).toMatchObject({ id: 'a', name: 'Сыр', lowThreshold: 0.5, expiresAt: '2026-03-01' });
    expect(items[3].id).toBe('a_2');
    expect(items[3].qty).toBe(1_000_000);
    // добавление новой позиции после «мусора» работает и чистит стор
    expect(addPantryItem({ name: 'Соль' }, T(nextNow())).ok).toBe(true);
    expect(listPantryItems(storage).map((i) => i.name)).toContain('Соль');
  });

  it('сырой массив тоже читается; лимит 200 применяется к хранилищу', () => {
    storage.map.set(PANTRY_STOCK_KEY, JSON.stringify([{ name: 'Соль', qty: 1, unit: 'г' }]));
    expect(listPantryItems(storage)).toHaveLength(1);

    const many = Array.from({ length: PANTRY_ITEMS_MAX + 50 }, (_, i) => ({
      id: `i${i}`,
      name: `Товар ${i}`,
      qty: 1,
      unit: 'шт',
    }));
    storage.map.set(PANTRY_STOCK_KEY, JSON.stringify({ version: 1, items: many }));
    const items = listPantryItems(storage);
    expect(items).toHaveLength(PANTRY_ITEMS_MAX);
    expect(items[PANTRY_ITEMS_MAX - 1].name).toBe(`Товар ${PANTRY_ITEMS_MAX - 1}`);
  });
});
