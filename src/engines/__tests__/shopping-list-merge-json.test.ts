/**
 * shopping-list-merge-json.test.ts — D-09: объединение позиций с совместимыми
 * единицами (г/кг, мл/л; несовместимые — отдельными строками), слияние дублей
 * в списке, JSON-экспорт/импорт списка (round-trip) и пустое состояние.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  SHOPPING_LIST_JSON_VERSION,
  addShoppingItem,
  addShoppingList,
  areShoppingUnitsCompatible,
  convertShoppingQty,
  deleteShoppingItem,
  emptyShoppingStore,
  exportShoppingListJson,
  importShoppingListJson,
  importShoppingItems,
  mergeCompatibleShoppingItems,
  parseShoppingListJson,
  readShoppingStore,
  shoppingListSummary,
  toggleShoppingItem,
  writeShoppingStoreChecked,
  type ShoppingItem,
  type ShoppingListStore,
  type ShoppingUnit,
} from '../shopping-list.engine';

interface MockStorage extends Storage {
  map: Map<string, string>;
  failNextSet: boolean;
}

function makeStorage(): MockStorage {
  const map = new Map<string, string>();
  const storage: MockStorage = {
    map,
    failNextSet: false,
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
      map.set(key, String(value));
    },
  };
  return storage;
}

let storage: MockStorage;
let seq = 5000;
const nextNow = () => ++seq;
const T = (now: number) => ({ storage, now });

function mkItem(
  id: string,
  name: string,
  qty: number | undefined,
  unit: ShoppingUnit,
  category: ShoppingItem['category'],
  extra: Partial<ShoppingItem> = {},
): ShoppingItem {
  return {
    id,
    name,
    ...(qty === undefined ? {} : { qty }),
    unit,
    category,
    checked: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    order: 0,
    ...extra,
  };
}

describe('совместимые единицы и объединение позиций', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('areShoppingUnitsCompatible/convertShoppingQty: вес и объём конвертируются, прочие несовместимы', () => {
    expect(areShoppingUnitsCompatible('г', 'кг')).toBe(true);
    expect(areShoppingUnitsCompatible('мл', 'л')).toBe(true);
    expect(areShoppingUnitsCompatible('шт', 'шт')).toBe(true);
    expect(areShoppingUnitsCompatible('г', 'шт')).toBe(false);
    expect(areShoppingUnitsCompatible('г', 'мл')).toBe(false);
    expect(areShoppingUnitsCompatible('уп', 'пач')).toBe(false);
    expect(convertShoppingQty(1.5, 'кг', 'г')).toBe(1500);
    expect(convertShoppingQty(1500, 'г', 'кг')).toBe(1.5);
    expect(convertShoppingQty(1.5, 'л', 'мл')).toBe(1500);
    expect(convertShoppingQty(750, 'мл', 'л')).toBe(0.75);
    expect(convertShoppingQty(1, 'шт', 'г')).toBeNull();
    expect(convertShoppingQty(2, 'уп', 'шт')).toBeNull();
  });

  it('addShoppingItem: «Куриная грудка» кг + «куриная  грудка » г → одна строка 1,5 кг', () => {
    const first = addShoppingItem(
      'list_default',
      { name: 'Куриная грудка', qty: 1, unit: 'кг', category: 'meat_fish' },
      T(nextNow()),
    );
    expect(first.ok).toBe(true);
    const second = addShoppingItem('list_default', { name: '  куриная  грудка ', qty: 500, unit: 'г' }, T(nextNow()));
    expect(second.ok).toBe(true);
    expect(second.merged).toBe(true);
    expect(second.itemId).toBe(first.itemId);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Куриная грудка', qty: 1.5, unit: 'кг', category: 'meat_fish' });
  });

  it('обратная конвертация: существующие 500 г + новые 1 кг → 1500 г; мл + л → мл', () => {
    const a = addShoppingItem('list_default', { name: 'Творог', qty: 500, unit: 'г' }, T(nextNow()));
    const b = addShoppingItem('list_default', { name: 'творог', qty: 1, unit: 'кг' }, T(nextNow()));
    expect(b.merged).toBe(true);
    expect(b.itemId).toBe(a.itemId);
    let items = readShoppingStore(storage).lists[0].items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Творог', qty: 1500, unit: 'г' });

    addShoppingItem('list_default', { name: 'Молоко', qty: 500, unit: 'мл' }, T(nextNow()));
    const milk = addShoppingItem('list_default', { name: 'молоко', qty: 1, unit: 'л' }, T(nextNow()));
    expect(milk.merged).toBe(true);
    items = readShoppingStore(storage).lists[0].items;
    expect(items.find((i) => i.name === 'Молоко')).toMatchObject({ qty: 1500, unit: 'мл' });
  });

  it('несовместимые единицы — отдельными строками; mergeDuplicate=false → duplicate для совместимой', () => {
    addShoppingItem('list_default', { name: 'Яйца', qty: 10, unit: 'шт' }, T(nextNow()));
    const grams = addShoppingItem('list_default', { name: 'яйца', qty: 500, unit: 'г' }, T(nextNow()));
    expect(grams.merged).toBe(false);
    const pack = addShoppingItem('list_default', { name: 'Яйца', qty: 2, unit: 'уп' }, T(nextNow()));
    expect(pack.merged).toBe(false);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items.map((i) => `${i.name}:${i.unit}:${i.qty}`)).toEqual(['Яйца:шт:10', 'яйца:г:500', 'Яйца:уп:2']);

    const blocked = addShoppingItem(
      'list_default',
      { name: 'яйца', qty: 3, unit: 'шт' },
      { ...T(nextNow()), mergeDuplicate: false },
    );
    expect(blocked.error).toBe('duplicate');
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(3);
  });

  it('importShoppingItems: импорт 500 г к существующим 1 кг суммирует в единицу списка', () => {
    addShoppingItem('list_default', { name: 'Говядина', qty: 1, unit: 'кг' }, T(nextNow()));
    const res = importShoppingItems(
      'list_default',
      [{ name: 'говядина', qty: 500, unit: 'г', category: 'meat_fish' }],
      T(nextNow()),
    );
    expect(res.ok).toBe(true);
    expect(res.mergedCount).toBe(1);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Говядина', qty: 1.5, unit: 'кг' });
  });

  it('mergeCompatibleShoppingItems: склеивает дубли из «сырого» стора, несовместимые оставляет', () => {
    const base = emptyShoppingStore(1000);
    const rawStore: ShoppingListStore = {
      ...base,
      lists: [
        {
          ...base.lists[0],
          items: [
            mkItem('a', 'Куриная грудка', 1, 'кг', 'meat_fish', { checked: true, order: 0, important: true }),
            mkItem('b', 'куриная  грудка', 500, 'г', 'meat_fish', { order: 1, note: 'охлаждённая' }),
            mkItem('c', 'Куриная грудка', 250, 'г', 'meat_fish', { order: 2, checked: true }),
            mkItem('d', 'Яйца', 10, 'шт', 'dairy', { order: 3 }),
            mkItem('e', 'яйца', 500, 'г', 'dairy', { order: 4 }),
          ],
        },
      ],
      updatedAt: base.updatedAt,
    };
    expect(writeShoppingStoreChecked(rawStore, storage)).toBe(true);
    const res = mergeCompatibleShoppingItems('list_default', T(nextNow()));
    expect(res.ok).toBe(true);
    // b и c влились в a (1 кг + 500 г + 250 г = 1.75 кг); яйца в шт и г несовместимы
    expect(res.removed).toBe(2);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items).toHaveLength(3);
    const chicken = items.find((i) => i.name === 'Куриная грудка')!;
    expect(chicken).toMatchObject({
      qty: 1.75,
      unit: 'кг',
      important: true,
      checked: false, // одна из строк не куплена → объединённая не куплена
      note: 'охлаждённая',
    });
    expect(items.filter((i) => i.name.toLowerCase().includes('яйца'))).toHaveLength(2);
    expect(items.map((i) => i.order)).toEqual([0, 1, 2]);

    // повторный вызов — no-op
    const again = mergeCompatibleShoppingItems('list_default', T(nextNow()));
    expect(again.ok).toBe(true);
    expect(again.removed).toBe(0);
    expect(mergeCompatibleShoppingItems('nope', T(nextNow())).error).toBe('not_found');
  });
});

describe('JSON экспорт/импорт списка (round-trip)', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  function seedList() {
    addShoppingItem(
      'list_default',
      {
        name: 'Куриная грудка',
        qty: 1.5,
        unit: 'кг',
        category: 'meat_fish',
        price: 420,
        important: true,
        note: 'без кожи',
      },
      T(nextNow()),
    );
    const milk = addShoppingItem(
      'list_default',
      { name: 'Молоко', qty: 2, unit: 'л', category: 'dairy', price: 95 },
      T(nextNow()),
    );
    toggleShoppingItem('list_default', milk.itemId!, T(nextNow()));
    addShoppingItem('list_default', { name: 'Хлеб', qty: 1, unit: 'шт', category: 'bakery' }, T(nextNow()));
  }

  it('exportShoppingListJson: версия, дата, имя, поля позиций; includeChecked=false отсекает купленное', () => {
    seedList();
    const list = readShoppingStore(storage).lists[0];
    const raw = exportShoppingListJson(list, { exportedAt: '2026-01-02T00:00:00.000Z' });
    const parsed = JSON.parse(raw) as {
      version: number;
      exportedAt: string;
      list: { name: string; items: Array<Record<string, unknown>> };
    };
    expect(parsed.version).toBe(SHOPPING_LIST_JSON_VERSION);
    expect(parsed.exportedAt).toBe('2026-01-02T00:00:00.000Z');
    expect(parsed.list.name).toBe('Мои покупки');
    expect(parsed.list.items).toHaveLength(3);
    expect(parsed.list.items[0]).toEqual({
      name: 'Куриная грудка',
      qty: 1.5,
      unit: 'кг',
      category: 'meat_fish',
      checked: false,
      important: true,
      note: 'без кожи',
      price: 420,
    });
    expect(parsed.list.items[1]).toMatchObject({ name: 'Молоко', qty: 2, unit: 'л', checked: true });

    const openOnly = JSON.parse(
      exportShoppingListJson(list, { includeChecked: false, exportedAt: '2026-01-02T00:00:00.000Z' }),
    ) as { list: { items: Array<{ name: string }> } };
    expect(openOnly.list.items.map((i) => i.name)).toEqual(['Куриная грудка', 'Хлеб']);
  });

  it('parseShoppingListJson: валидный JSON, битые строки skipped, невалидный → invalid', () => {
    expect(parseShoppingListJson('')).toEqual({ ok: false, error: 'invalid' });
    expect(parseShoppingListJson('{битый')).toEqual({ ok: false, error: 'invalid' });
    expect(parseShoppingListJson('{"version":2,"list":{"items":[]}}')).toEqual({ ok: false, error: 'invalid' });
    expect(parseShoppingListJson('{"version":1,"list":{}}')).toEqual({ ok: false, error: 'invalid' });

    const parsed = parseShoppingListJson(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-01-02T00:00:00.000Z',
        list: {
          name: '  Закупка  ',
          items: [
            { name: 'Курица', qty: '2', unit: 'кг', category: 'meat_fish', checked: true, important: true },
            { name: 'Молоко', qty: 1, unit: 'л', category: 'dairy', price: '90', note: '3.2%' },
            { name: '', qty: 1, unit: 'кг' },
            null,
            { name: 'Странный', qty: 0, unit: 'ведро', category: 'нет' },
          ],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.list.name).toBe('Закупка');
    expect(parsed.list.skipped).toBe(2);
    expect(parsed.list.items).toHaveLength(3);
    expect(parsed.list.items[0]).toMatchObject({
      name: 'Курица',
      qty: 2,
      unit: 'кг',
      category: 'meat_fish',
      checked: true,
      important: true,
    });
    expect(parsed.list.items[1]).toMatchObject({ name: 'Молоко', qty: 1, unit: 'л', price: 90, note: '3.2%' });
    expect(parsed.list.items[2]).toMatchObject({ name: 'Странный', unit: 'шт', category: 'other' });
    expect(parsed.list.items[2].qty).toBeUndefined();
  });

  it('round-trip: export → clear → importShoppingListJson → re-export совпадает', () => {
    seedList();
    const exportedAt = '2026-01-02T00:00:00.000Z';
    const listBefore = readShoppingStore(storage).lists[0];
    const json1 = exportShoppingListJson(listBefore, { exportedAt });
    const snapshotItems = listBefore.items.map((i) => ({
      name: i.name,
      qty: i.qty,
      unit: i.unit,
      category: i.category,
      checked: i.checked,
      important: i.important,
      note: i.note,
      price: i.price,
    }));

    // очищаем список и импортируем JSON в режиме replace
    let store = readShoppingStore(storage);
    for (const it of [...store.lists[0].items]) {
      expect(deleteShoppingItem('list_default', it.id, T(nextNow())).ok).toBe(true);
    }
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(0);

    const imported = importShoppingListJson('list_default', json1, {
      ...T(nextNow()),
      mode: 'replace',
    });
    expect(imported.ok).toBe(true);
    store = readShoppingStore(storage);
    expect(store.lists[0].name).toBe('Мои покупки');
    const afterItems = store.lists[0].items.map((i) => ({
      name: i.name,
      qty: i.qty,
      unit: i.unit,
      category: i.category,
      checked: i.checked,
      important: i.important,
      note: i.note,
      price: i.price,
    }));
    expect(afterItems).toEqual(snapshotItems);

    const json2 = exportShoppingListJson(store.lists[0], { exportedAt });
    expect(JSON.parse(json2)).toEqual(JSON.parse(json1));
  });

  it('импорт JSON в другой список заменяет имя (если не занято) и позиции; merge добавляет', () => {
    seedList();
    const json = exportShoppingListJson(readShoppingStore(storage).lists[0], {
      exportedAt: '2026-01-02T00:00:00.000Z',
    });
    const second = addShoppingList('Дача', T(nextNow()));
    expect(second.ok).toBe(true);
    const imported = importShoppingListJson(second.listId!, json, { ...T(nextNow()), mode: 'replace' });
    expect(imported.ok).toBe(true);
    const store = readShoppingStore(storage);
    const target = store.lists.find((l) => l.id === second.listId)!;
    // «Мои покупки» уже занято первым списком → имя Дача сохраняется
    expect(target.name).toBe('Дача');
    expect(target.items).toHaveLength(3);

    // в тот же список в режиме merge — позиции объединяются по совместимым единицам
    const merged = importShoppingListJson(
      second.listId!,
      JSON.stringify({
        version: 1,
        list: { name: 'Дача', items: [{ name: 'куриная грудка', qty: 500, unit: 'г', category: 'meat_fish' }] },
      }),
      { ...T(nextNow()), mode: 'merge' },
    );
    expect(merged.ok).toBe(true);
    expect(merged.mergedCount).toBe(1);
    const chicken = readShoppingStore(storage)
      .lists.find((l) => l.id === second.listId)!
      .items.find((i) => i.name === 'Куриная грудка')!;
    expect(chicken).toMatchObject({ qty: 2, unit: 'кг' });
  });

  it('пустые состояния: пустой JSON-список, битый JSON, пустой список без ошибок', () => {
    seedList();
    const emptyJson = JSON.stringify({ version: 1, list: { name: 'Пусто', items: [] } });

    // merge пустого JSON → empty
    const mergeEmpty = importShoppingListJson('list_default', emptyJson, { ...T(nextNow()), mode: 'merge' });
    expect(mergeEmpty.ok).toBe(false);
    expect(mergeEmpty.error).toBe('empty');

    // битый JSON → invalid
    const invalid = importShoppingListJson('list_default', '{"version":1,"list":', {
      ...T(nextNow()),
      mode: 'replace',
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.error).toBe('invalid');

    // replace пустого JSON очищает список
    const replaceEmpty = importShoppingListJson('list_default', emptyJson, {
      ...T(nextNow()),
      mode: 'replace',
    });
    expect(replaceEmpty.ok).toBe(true);
    expect(replaceEmpty.added).toBe(0);
    expect(replaceEmpty.removed).toBe(3);
    const store = readShoppingStore(storage);
    expect(store.lists[0].items).toEqual([]);
    expect(shoppingListSummary(store.lists[0])).toMatchObject({
      totalCount: 0,
      checkedCount: 0,
      progressPct: 0,
      totalCost: 0,
    });
    // пустой список экспортируется с пустым items
    const exported = JSON.parse(exportShoppingListJson(store.lists[0])) as {
      list: { name: string; items: unknown[] };
    };
    expect(exported.list.items).toEqual([]);
    expect(exported.list.name).toBe('Пусто');
    // несуществующий список
    expect(importShoppingListJson('nope', emptyJson, T(nextNow())).error).toBe('not_found');
  });
});
