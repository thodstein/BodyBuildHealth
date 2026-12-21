/**
 * shopping-list.engine.test.ts — движок списков покупок.
 *
 * Проверяем: дефолтный список и CRUD списков, CRUD/дедупликацию позиций,
 * авто-категоризацию RU/EN, парсер количества `2 кг курица`, итоги/бюджет/
 * прогресс, шаблоны (встроенные/сохранение/применение merge/replace),
 * историю (архивация/восстановление/очистка), экспорт text/md/csv с
 * экранированием и защитой от формул, импорт текста, квоту/read-back и
 * безопасное чтение повреждённого хранилища.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  SHOPPING_LISTS_KEY,
  SHOPPING_LISTS_DAMAGED_KEY,
  SHOPPING_LISTS_MAX,
  SHOPPING_ITEMS_MAX,
  SHOPPING_TEMPLATES_MAX,
  SHOPPING_HISTORY_MAX,
  SHOPPING_BUILTIN_TEMPLATES,
  emptyShoppingStore,
  readShoppingStore,
  readShoppingStoreResult,
  writeShoppingStoreChecked,
  serializeShoppingStore,
  addShoppingList,
  renameShoppingList,
  deleteShoppingList,
  setShoppingListArchived,
  clearShoppingList,
  setActiveShoppingList,
  addShoppingItem,
  updateShoppingItem,
  toggleShoppingItem,
  setShoppingItemChecked,
  stepShoppingItemQty,
  deleteShoppingItem,
  checkAllShoppingItems,
  moveShoppingItem,
  moveShoppingItemToCategory,
  moveShoppingItemToList,
  clearCheckedShoppingItems,
  completeShoppingList,
  restoreShoppingHistoryEntry,
  clearShoppingHistory,
  deleteShoppingHistoryEntry,
  shoppingListSummary,
  groupShoppingItems,
  filterShoppingItems,
  autoCategorizeShoppingItem,
  parseShoppingLine,
  parseShoppingImport,
  getBuiltInShoppingTemplates,
  getShoppingTemplates,
  saveShoppingTemplateFromList,
  applyShoppingTemplate,
  renameShoppingTemplate,
  deleteShoppingTemplate,
  exportShoppingListText,
  exportShoppingListMarkdown,
  exportShoppingListCsv,
  importShoppingItemsText,
  normalizeShoppingKey,
  type ShoppingListStore,
} from '../shopping-list.engine';

interface MockStorage extends Storage {
  map: Map<string, string>;
  failNextSet: boolean;
  silentIgnoreSet: boolean;
  corruptReadBack: boolean;
}

function makeStorage(): MockStorage {
  const map = new Map<string, string>();
  const storage: MockStorage = {
    map,
    failNextSet: false,
    silentIgnoreSet: false,
    corruptReadBack: false,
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

function addItem(listId: string, name: string, extra: Record<string, unknown> = {}) {
  return addShoppingItem(listId, { name, ...(extra as object) } as any, T(nextNow()));
}

describe('списки: дефолт и CRUD', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('пустое хранилище: дефолтный список «Мои покупки», version 1', () => {
    const res = readShoppingStoreResult(storage);
    expect(res.damaged).toBe(false);
    expect(res.persisted).toBe(false);
    expect(res.store.version).toBe(1);
    expect(res.store.lists).toHaveLength(1);
    expect(res.store.lists[0]).toMatchObject({ id: 'list_default', name: 'Мои покупки', items: [] });
    expect(res.store.activeListId).toBe('list_default');
    expect(readShoppingStore(storage).lists[0].name).toBe('Мои покупки');
  });

  it('создание/переименование/архивация/удаление списка', () => {
    const created = addShoppingList('Дача', { ...T(nextNow()), icon: '🌿' });
    expect(created.ok).toBe(true);
    expect(created.store.lists).toHaveLength(2);
    expect(created.store.activeListId).toBe(created.listId);
    expect(created.store.lists[1]).toMatchObject({ name: 'Дача', icon: '🌿' });

    // дубль имени без регистра
    expect(addShoppingList('  дача ', T(nextNow())).error).toBe('duplicate');
    // пустое/длинное имя
    expect(addShoppingList('   ', T(nextNow())).error).toBe('name');
    expect(addShoppingList('x'.repeat(41), T(nextNow())).error).toBe('name');

    const renamed = renameShoppingList(created.listId!, 'Дача и сад', T(nextNow()));
    expect(renamed.ok).toBe(true);
    expect(renamed.store.lists.find((l) => l.id === created.listId)?.name).toBe('Дача и сад');
    expect(renameShoppingList(created.listId!, 'Мои покупки', T(nextNow())).error).toBe('duplicate');
    expect(renameShoppingList('nope', 'X', T(nextNow())).error).toBe('not_found');

    const archived = setShoppingListArchived(created.listId!, true, T(nextNow()));
    expect(archived.ok).toBe(true);
    expect(archived.store.lists.find((l) => l.id === created.listId)?.archived).toBe(true);
    expect(archived.store.activeListId).toBe('list_default');

    const active = setActiveShoppingList('list_default', T(nextNow()));
    expect(active.ok).toBe(true);
    expect(active.store.activeListId).toBe('list_default');
    expect(setActiveShoppingList('nope', T(nextNow())).error).toBe('not_found');

    const removed = deleteShoppingList(created.listId!, T(nextNow()));
    expect(removed.ok).toBe(true);
    expect(removed.store.lists).toHaveLength(1);
    expect(deleteShoppingList('nope', T(nextNow())).error).toBe('not_found');
  });

  it('удаление последнего списка создаёт свежий дефолтный', () => {
    const created = addShoppingList('Второй', T(nextNow()));
    deleteShoppingList('list_default', T(nextNow()));
    const last = deleteShoppingList(created.listId!, T(nextNow()));
    expect(last.ok).toBe(true);
    expect(last.store.lists).toHaveLength(1);
    expect(last.store.lists[0].name).toBe('Мои покупки');
    expect(last.store.lists[0].items).toEqual([]);
    expect(last.store.activeListId).toBe(last.store.lists[0].id);
  });

  it('лимит 30 списков честный', () => {
    for (let i = 1; i < SHOPPING_LISTS_MAX; i += 1) {
      expect(addShoppingList(`Список ${i}`, T(nextNow())).ok).toBe(true);
    }
    expect(addShoppingList('Ещё один', T(nextNow())).error).toBe('limit');
    expect(readShoppingStore(storage).lists).toHaveLength(SHOPPING_LISTS_MAX);
  });
});

describe('позиции: CRUD, дедупликация, количество, перемещение', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('добавление, обновление, toggle, удаление', () => {
    const a = addItem('list_default', 'Молоко', { qty: 2, unit: 'л', price: 90, category: 'dairy' });
    expect(a.ok).toBe(true);
    const itemId = a.itemId!;
    let item = readShoppingStore(storage).lists[0].items[0];
    expect(item).toMatchObject({
      id: itemId,
      name: 'Молоко',
      qty: 2,
      unit: 'л',
      category: 'dairy',
      checked: false,
      price: 90,
    });

    const upd = updateShoppingItem('list_default', itemId, { name: 'Молоко 3,2%', note: 'безлактозное' }, T(nextNow()));
    expect(upd.ok).toBe(true);
    item = readShoppingStore(storage).lists[0].items[0];
    expect(item.name).toBe('Молоко 3,2%');
    expect(item.note).toBe('безлактозное');

    const cleared = updateShoppingItem('list_default', itemId, { qty: null, price: null, note: null }, T(nextNow()));
    expect(cleared.ok).toBe(true);
    item = readShoppingStore(storage).lists[0].items[0];
    expect(item.qty).toBeUndefined();
    expect(item.price).toBeUndefined();
    expect(item.note).toBeUndefined();

    const toggled = toggleShoppingItem('list_default', itemId, T(nextNow()));
    expect(toggled.ok).toBe(true);
    item = readShoppingStore(storage).lists[0].items[0];
    expect(item.checked).toBe(true);
    expect(typeof item.checkedAt).toBe('string');
    toggleShoppingItem('list_default', itemId, T(nextNow()));
    item = readShoppingStore(storage).lists[0].items[0];
    expect(item.checked).toBe(false);
    expect(item.checkedAt).toBeUndefined();

    expect(setShoppingItemChecked('list_default', itemId, true, T(nextNow())).ok).toBe(true);
    expect(readShoppingStore(storage).lists[0].items[0].checked).toBe(true);

    expect(deleteShoppingItem('list_default', itemId, T(nextNow())).ok).toBe(true);
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(0);
    expect(deleteShoppingItem('list_default', itemId, T(nextNow())).error).toBe('not_found');
  });

  it('валидация имени/количества/цены/заметки и лимит позиций', () => {
    expect(addItem('list_default', '   ').error).toBe('name');
    expect(addItem('list_default', 'x'.repeat(81)).error).toBe('name');
    expect(addItem('list_default', 'Сахар', { qty: 0 }).error).toBe('qty');
    expect(addItem('list_default', 'Сахар', { qty: -1 }).error).toBe('qty');
    expect(addItem('list_default', 'Сахар', { price: -5 }).error).toBe('price');
    expect(addItem('list_default', 'Сахар', { note: 'n'.repeat(121) }).error).toBe('note');
    expect(addItem('list_default', 'Сахар', { category: 'bad' as any }).error).toBe('invalid');
    expect(addItem('nope', 'Сахар').error).toBe('not_found');

    for (let i = 0; i < SHOPPING_ITEMS_MAX; i += 1) {
      expect(addItem('list_default', `Товар ${i}`).ok).toBe(true);
    }
    expect(addItem('list_default', 'Лишний').error).toBe('limit');
  });

  it('дубликат по имени+единице суммирует количество; mergeDuplicate=false → ошибка duplicate', () => {
    const first = addItem('list_default', 'Курица', { qty: 1, unit: 'кг', price: 350, category: 'meat_fish' });
    expect(first.ok).toBe(true);
    const second = addItem('list_default', '  курица ', { qty: 2, unit: 'кг' });
    expect(second.ok).toBe(true);
    expect(second.merged).toBe(true);
    expect(second.itemId).toBe(first.itemId);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Курица', qty: 3, unit: 'кг', price: 350, category: 'meat_fish' });

    // другая единица — не дубликат
    expect(addItem('list_default', 'Курица', { qty: 5, unit: 'шт' }).ok).toBe(true);
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(2);

    const blocked = addShoppingItem(
      'list_default',
      { name: 'Курица', qty: 1, unit: 'кг' },
      {
        ...T(nextNow()),
        mergeDuplicate: false,
      },
    );
    expect(blocked.error).toBe('duplicate');
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(2);
  });

  it('повторное добавление купленного товара возвращает его в список (checked=false)', () => {
    const first = addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт' });
    toggleShoppingItem('list_default', first.itemId!, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items[0].checked).toBe(true);
    addItem('list_default', 'Хлеб', { qty: 2, unit: 'шт' });
    const item = readShoppingStore(storage).lists[0].items[0];
    expect(item.checked).toBe(false);
    expect(item.qty).toBe(3);
  });

  it('update: переименование в дубликат запрещено, смена категории/единицы работает', () => {
    const a = addItem('list_default', 'Яблоки', { qty: 1, unit: 'кг' });
    const b = addItem('list_default', 'Груши', { qty: 1, unit: 'кг' });
    expect(updateShoppingItem('list_default', b.itemId!, { name: 'яблоки' }, T(nextNow())).error).toBe('duplicate');
    expect(updateShoppingItem('list_default', a.itemId!, { unit: 'шт' }, T(nextNow())).ok).toBe(true);
    expect(updateShoppingItem('list_default', a.itemId!, { category: 'other' }, T(nextNow())).ok).toBe(true);
    const item = readShoppingStore(storage).lists[0].items.find((i) => i.id === a.itemId)!;
    expect(item.unit).toBe('шт');
    expect(item.category).toBe('other');
  });

  it('степпер количества учитывает единицу и не уходит ниже шага', () => {
    const kg = addItem('list_default', 'Картофель', { qty: 2, unit: 'кг' });
    stepShoppingItemQty('list_default', kg.itemId!, 1, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === kg.itemId)?.qty).toBe(2.5);
    stepShoppingItemQty('list_default', kg.itemId!, -1, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === kg.itemId)?.qty).toBe(2);

    const pcs = addItem('list_default', 'Яйца', { qty: 1, unit: 'шт' });
    stepShoppingItemQty('list_default', pcs.itemId!, -1, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === pcs.itemId)?.qty).toBe(1);

    const gram = addItem('list_default', 'Сыр', { qty: 200, unit: 'г' });
    stepShoppingItemQty('list_default', gram.itemId!, 1, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === gram.itemId)?.qty).toBe(300);

    const noQty = addItem('list_default', 'Пакет', { unit: 'шт' });
    stepShoppingItemQty('list_default', noQty.itemId!, -1, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === noQty.itemId)?.qty).toBeUndefined();
    stepShoppingItemQty('list_default', noQty.itemId!, 1, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === noQty.itemId)?.qty).toBe(1);
  });

  it('массовые отметки и очистка списка', () => {
    addItem('list_default', 'А');
    addItem('list_default', 'Б');
    addItem('list_default', 'В');
    const all = checkAllShoppingItems('list_default', true, T(nextNow()));
    expect(all.ok).toBe(true);
    expect(readShoppingStore(storage).lists[0].items.every((i) => i.checked)).toBe(true);
    checkAllShoppingItems('list_default', false, T(nextNow()));
    expect(readShoppingStore(storage).lists[0].items.every((i) => !i.checked)).toBe(true);

    expect(clearShoppingList('list_default', T(nextNow())).removed).toBe(3);
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(0);
  });

  it('move up/down меняет порядок внутри категории; moveToCategory и moveToList', () => {
    const a = addItem('list_default', 'Яблоки', { qty: 2, unit: 'кг', category: 'produce' });
    const b = addItem('list_default', 'Бананы', { category: 'produce' });
    const c = addItem('list_default', 'Хлеб', { category: 'bakery' });
    moveShoppingItem('list_default', b.itemId!, 'up', T(nextNow()));
    let items = readShoppingStore(storage).lists[0].items;
    expect(items.map((i) => i.name)).toEqual(['Бананы', 'Яблоки', 'Хлеб']);
    moveShoppingItem('list_default', b.itemId!, 'down', T(nextNow()));
    items = readShoppingStore(storage).lists[0].items;
    expect(items.map((i) => i.name)).toEqual(['Яблоки', 'Бананы', 'Хлеб']);
    // у «Хлеба» нет соседа в своей категории — no-op
    const noop = moveShoppingItem('list_default', c.itemId!, 'up', T(nextNow()));
    expect(noop.ok).toBe(true);
    expect(readShoppingStore(storage).lists[0].items.map((i) => i.name)).toEqual(['Яблоки', 'Бананы', 'Хлеб']);

    const movedCat = moveShoppingItemToCategory('list_default', a.itemId!, 'frozen', T(nextNow()));
    expect(movedCat.ok).toBe(true);
    expect(readShoppingStore(storage).lists[0].items.find((i) => i.id === a.itemId)?.category).toBe('frozen');

    const secondList = addShoppingList('Второй', T(nextNow()));
    addItem(secondList.listId!, 'Яблоки', { qty: 2, unit: 'кг', category: 'produce' });
    const moved = moveShoppingItemToList('list_default', a.itemId!, secondList.listId!, T(nextNow()));
    expect(moved.ok).toBe(true);
    expect(moved.merged).toBe(true);
    const store = readShoppingStore(storage);
    expect(store.lists.find((l) => l.id === 'list_default')!.items.some((i) => i.id === a.itemId)).toBe(false);
    expect(store.lists.find((l) => l.id === secondList.listId)!.items[0]).toMatchObject({ qty: 4, unit: 'кг' });

    expect(moveShoppingItemToList('list_default', b.itemId!, 'list_default', T(nextNow())).error).toBe('same_list');
    expect(moveShoppingItemToList('list_default', b.itemId!, 'nope', T(nextNow())).error).toBe('not_found');
  });
});

describe('авто-категоризация и парсер строк', () => {
  it('RU/EN категории по словарю', () => {
    const cases: Array<[string, string]> = [
      ['Картофель', 'produce'],
      ['Яблоки', 'produce'],
      ['Куриная грудка', 'meat_fish'],
      ['Лосось', 'meat_fish'],
      ['Молоко 3,2%', 'dairy'],
      ['Яйца', 'dairy'],
      ['Гречка', 'grains'],
      ['Оливковое масло', 'grains'],
      ['Томатная паста', 'grains'],
      ['Хлеб бородинский', 'bakery'],
      ['Замороженные овощи', 'frozen'],
      ['Мороженое', 'frozen'],
      ['Кофе', 'drinks'],
      ['Стиральный порошок', 'household'],
      ['Зубная паста', 'household'],
      ['Витамин D3', 'pharmacy'],
      ['Омега-3', 'pharmacy'],
      ['chicken breast', 'meat_fish'],
      ['milk', 'dairy'],
      ['frozen vegetables', 'frozen'],
      ['olive oil', 'grains'],
      ['toilet paper', 'household'],
      ['vitamin d', 'pharmacy'],
      ['Неизвестный предмет', 'other'],
      ['', 'other'],
    ];
    for (const [name, cat] of cases) {
      expect(autoCategorizeShoppingItem(name), name).toBe(cat);
    }
  });

  it('parseShoppingLine: «2 кг курица», «молоко 1 л», префиксы/хвосты/чекбоксы', () => {
    expect(parseShoppingLine('2 кг курица')).toEqual({
      name: 'курица',
      qty: 2,
      unit: 'кг',
      category: 'meat_fish',
    });
    expect(parseShoppingLine('молоко 1 л')).toEqual({ name: 'молоко', qty: 1, unit: 'л', category: 'dairy' });
    expect(parseShoppingLine('500г творог')).toMatchObject({ name: 'творог', qty: 500, unit: 'г', category: 'dairy' });
    expect(parseShoppingLine('3 шт яйца')).toMatchObject({ name: 'яйца', qty: 3, unit: 'шт', category: 'dairy' });
    expect(parseShoppingLine('2,5 кг картофель')).toMatchObject({ name: 'картофель', qty: 2.5, unit: 'кг' });
    expect(parseShoppingLine('- [ ] хлеб')).toMatchObject({ name: 'хлеб', unit: 'шт', category: 'bakery' });
    expect(parseShoppingLine('1. сахар 1 кг')).toMatchObject({ name: 'сахар', qty: 1, unit: 'кг', category: 'grains' });
    expect(parseShoppingLine('2 курица')).toMatchObject({ name: 'курица', qty: 2, unit: 'шт' });
    expect(parseShoppingLine('   ')).toBeNull();
    expect(parseShoppingLine('2 кг')).toBeNull();
    expect(parseShoppingLine('2% молоко')).toMatchObject({ name: '2% молоко', unit: 'шт', category: 'dairy' });
  });

  it('parseShoppingImport пропускает пустые строки и считает невалидные', () => {
    const parsed = parseShoppingImport('2 кг курица\n\nмолоко 1 л\n2 кг\n—\nхлеб');
    expect(parsed.items.map((i) => [i.name, i.qty ?? null, i.unit, i.category])).toEqual([
      ['курица', 2, 'кг', 'meat_fish'],
      ['молоко', 1, 'л', 'dairy'],
      ['хлеб', null, 'шт', 'bakery'],
    ]);
    expect(parsed.skipped).toBe(2);
  });
});

describe('сводка, фильтры и группировка', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  function seedList() {
    addItem('list_default', 'Курица', { qty: 2, unit: 'кг', price: 350, category: 'meat_fish' });
    addItem('list_default', 'Молоко', { qty: 2, unit: 'л', price: 90, category: 'dairy' });
    addItem('list_default', 'Яйца', { qty: 10, unit: 'шт', category: 'dairy', important: true });
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт', price: 50, category: 'bakery' });
    return readShoppingStore(storage).lists[0];
  }

  it('стоимость = Σ qty*price, прогресс, вес/объём/штуки', () => {
    const list = seedList();
    const id = list.items.find((i) => i.name === 'Яйца')!.id;
    toggleShoppingItem('list_default', id, T(nextNow()));
    const updated = readShoppingStore(storage).lists[0];
    const s = shoppingListSummary(updated);
    // 2*350 + 2*90 + 1*50 = 930; у яиц цены нет
    expect(s.totalCost).toBe(930);
    expect(s.pricedCount).toBe(3);
    expect(s.totalCount).toBe(4);
    expect(s.checkedCount).toBe(1);
    expect(s.openCount).toBe(3);
    expect(s.progressPct).toBe(25);
    expect(s.importantCount).toBe(1);
    expect(s.weightKg).toBe(2);
    expect(s.volumeL).toBe(2);
    expect(s.pieceCount).toBe(11);
    expect(s.qtyByUnit['кг']).toBe(2);
    expect(s.qtyByUnit['шт']).toBe(11);
    expect(s.itemsWithQty).toBe(4);
  });

  it('пустой список: нули без деления на ноль', () => {
    const s = shoppingListSummary(readShoppingStore(storage).lists[0]);
    expect(s).toMatchObject({
      totalCount: 0,
      checkedCount: 0,
      openCount: 0,
      progressPct: 0,
      totalCost: 0,
      weightKg: 0,
      volumeL: 0,
      pieceCount: 0,
    });
  });

  it('фильтры (all/open/important/checked/hideChecked/search) и сортировка/группы', () => {
    let list = seedList();
    const milkId = list.items.find((i) => i.name === 'Молоко')!.id;
    toggleShoppingItem('list_default', milkId, T(nextNow()));
    list = readShoppingStore(storage).lists[0];

    expect(filterShoppingItems(list.items, { filter: 'open' }).map((i) => i.name)).toEqual(['Курица', 'Яйца', 'Хлеб']);
    expect(filterShoppingItems(list.items, { filter: 'checked' }).map((i) => i.name)).toEqual(['Молоко']);
    expect(filterShoppingItems(list.items, { filter: 'important' }).map((i) => i.name)).toEqual(['Яйца']);
    expect(filterShoppingItems(list.items, { filter: 'all', hideChecked: true }).map((i) => i.name)).toEqual([
      'Курица',
      'Яйца',
      'Хлеб',
    ]);
    expect(filterShoppingItems(list.items, { search: 'молок' }).map((i) => i.name)).toEqual(['Молоко']);
    expect(filterShoppingItems(list.items, { search: 'яйца', filter: 'checked' })).toHaveLength(0);

    const groups = groupShoppingItems(list, { sort: 'name' });
    expect(groups.map((g) => g.category)).toEqual(
      ['produce', 'meat_fish', 'dairy', 'bakery'].filter((c) => c !== 'produce'),
    );
    const dairy = groups.find((g) => g.category === 'dairy')!;
    expect(dairy.items.map((i) => i.name)).toEqual(['Молоко', 'Яйца']);
    expect(dairy.totalCount).toBe(2);
    expect(dairy.checkedCount).toBe(1);
    expect(dairy.openCount).toBe(1);
    expect(dairy.totalCost).toBe(180);

    const byNew = groupShoppingItems(list, { sort: 'created' }).find((g) => g.category === 'dairy')!;
    expect(byNew.items.map((i) => i.name)).toEqual(['Яйца', 'Молоко']);
  });
});

describe('шаблоны', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('встроенные шаблоны: 4 штуки с позициями, копия не мутирует оригинал', () => {
    expect(SHOPPING_BUILTIN_TEMPLATES.map((t) => t.name)).toEqual([
      'Недельные продукты',
      'Протеиновые продукты',
      'Бытовая химия',
      'Аптека/БАДы',
    ]);
    const all = getBuiltInShoppingTemplates();
    expect(all.length).toBe(4);
    expect(all.every((t) => t.items.length >= 5 && t.builtin === true)).toBe(true);
    all[0].name = 'Изменено';
    all[0].items[0].name = 'Изменено';
    expect(getBuiltInShoppingTemplates()[0].name).toBe('Недельные продукты');
    expect(getBuiltInShoppingTemplates()[0].items[0].name).toBe('Курица');
    expect(getShoppingTemplates(emptyShoppingStore(nextNow()))).toHaveLength(4);
  });

  it('сохранение текущего некупленного списка в шаблон + лимиты/ошибки', () => {
    addItem('list_default', 'Курица', { qty: 2, unit: 'кг' });
    const bread = addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт' });
    toggleShoppingItem('list_default', bread.itemId!, T(nextNow()));

    expect(saveShoppingTemplateFromList('list_default', '', T(nextNow())).error).toBe('name');
    expect(saveShoppingTemplateFromList('nope', 'Шаблон', T(nextNow())).error).toBe('not_found');
    expect(saveShoppingTemplateFromList('list_default', 'Недельные продукты', T(nextNow())).error).toBe('duplicate');

    const saved = saveShoppingTemplateFromList('list_default', 'Мой набор', T(nextNow()));
    expect(saved.ok).toBe(true);
    const store = readShoppingStore(storage);
    expect(store.templates).toHaveLength(1);
    const tpl = store.templates[0];
    expect(tpl.name).toBe('Мой набор');
    // купленный хлеб не попал
    expect(tpl.items.map((i) => i.name)).toEqual(['Курица']);
    expect(saveShoppingTemplateFromList('list_default', 'Мой набор', T(nextNow())).error).toBe('duplicate');

    // пустой шаблон
    clearShoppingList('list_default', T(nextNow()));
    const emptyList = emptyShoppingStore(nextNow());
    writeShoppingStoreChecked(emptyList, storage);
    expect(saveShoppingTemplateFromList('list_default', 'Пусто', T(nextNow())).error).toBe('empty');
  });

  it('лимит 30 пользовательских шаблонов и переименование/удаление', () => {
    for (let i = 0; i < SHOPPING_TEMPLATES_MAX; i += 1) {
      addItem('list_default', `Товар ${i}`);
      expect(saveShoppingTemplateFromList('list_default', `Шаблон ${i}`, T(nextNow())).ok).toBe(true);
      clearShoppingList('list_default', T(nextNow()));
    }
    addItem('list_default', 'Лишний');
    expect(saveShoppingTemplateFromList('list_default', 'Шаблон 31', T(nextNow())).error).toBe('limit');

    const store = readShoppingStore(storage);
    const tplId = store.templates[0].id;
    expect(renameShoppingTemplate(tplId, 'Новое имя', T(nextNow())).ok).toBe(true);
    expect(renameShoppingTemplate(tplId, 'Шаблон 1', T(nextNow())).error).toBe('duplicate');
    expect(renameShoppingTemplate('builtin_weekly', 'X', T(nextNow())).error).toBe('builtin');
    expect(renameShoppingTemplate('nope', 'X', T(nextNow())).error).toBe('not_found');
    expect(deleteShoppingTemplate('builtin_weekly', T(nextNow())).error).toBe('builtin');
    expect(deleteShoppingTemplate(tplId, T(nextNow())).ok).toBe(true);
    expect(readShoppingStore(storage).templates).toHaveLength(SHOPPING_TEMPLATES_MAX - 1);
    expect(deleteShoppingTemplate(tplId, T(nextNow())).error).toBe('not_found');
  });

  it('применение шаблона: merge с суммой количества, merge без суммы, replace', () => {
    addItem('list_default', 'Курица', { qty: 1, unit: 'кг' });
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт' });

    const merge = applyShoppingTemplate('list_default', 'builtin_weekly', {
      ...T(nextNow()),
      mode: 'merge',
      mergeQty: true,
    });
    expect(merge.ok).toBe(true);
    // Курица и Хлеб уже были — количества суммируются
    expect(merge.mergedCount).toBe(2);
    expect(merge.added).toBe(15);
    let list = readShoppingStore(storage).lists[0];
    expect(list.items.find((i) => i.name === 'Курица')?.qty).toBe(3);
    expect(list.items.find((i) => i.name === 'Хлеб')?.qty).toBe(2);
    expect(list.items).toHaveLength(17);

    // merge без суммирования — дубли пропущены
    const noQty = applyShoppingTemplate('list_default', 'builtin_weekly', {
      ...T(nextNow()),
      mode: 'merge',
      mergeQty: false,
    });
    expect(noQty.ok).toBe(true);
    expect(noQty.added).toBe(0);
    expect(noQty.skipped).toBe(17);

    // replace очищает список и ставит шаблон
    const replace = applyShoppingTemplate('list_default', 'builtin_household', {
      ...T(nextNow()),
      mode: 'replace',
    });
    expect(replace.ok).toBe(true);
    expect(replace.removed).toBe(17);
    list = readShoppingStore(storage).lists[0];
    expect(list.items).toHaveLength(9);
    expect(list.items.every((i) => i.category === 'household')).toBe(true);
    expect(list.items.every((i) => !i.checked)).toBe(true);

    expect(applyShoppingTemplate('list_default', 'nope', T(nextNow())).error).toBe('not_found');
  });

  it('применение пользовательского шаблона и лимит позиций', () => {
    addItem('list_default', 'Курица', { qty: 1, unit: 'кг' });
    const saved = saveShoppingTemplateFromList('list_default', 'Курица-набор', T(nextNow()));
    expect(saved.ok).toBe(true);
    clearShoppingList('list_default', T(nextNow()));
    const applied = applyShoppingTemplate('list_default', saved.templateId!, T(nextNow()));
    expect(applied.ok).toBe(true);
    expect(applied.added).toBe(1);
    expect(readShoppingStore(storage).lists[0].items[0]).toMatchObject({ name: 'Курица', qty: 1, unit: 'кг' });
  });
});

describe('история: архивация, восстановление, очистка', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('clearCheckedShoppingItems архивирует только купленное; complete — весь список', () => {
    addItem('list_default', 'Курица', { qty: 2, unit: 'кг', price: 300, category: 'meat_fish' });
    const bread = addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт', price: 50, category: 'bakery' });
    addItem('list_default', 'Молоко', { qty: 1, unit: 'л', price: 90, category: 'dairy' });

    expect(clearCheckedShoppingItems('list_default', T(nextNow())).error).toBe('empty');
    toggleShoppingItem('list_default', bread.itemId!, T(nextNow()));
    const cleared = clearCheckedShoppingItems('list_default', T(nextNow()));
    expect(cleared.ok).toBe(true);
    expect(cleared.removed).toBe(1);
    let store = readShoppingStore(storage);
    expect(store.lists[0].items.map((i) => i.name)).toEqual(['Курица', 'Молоко']);
    expect(store.history).toHaveLength(1);
    expect(store.history[0]).toMatchObject({
      listName: 'Мои покупки',
      reason: 'clear_checked',
      total: 50,
      checkedCount: 1,
      totalCount: 1,
    });
    expect(store.history[0].items[0]).toMatchObject({ name: 'Хлеб', checked: true, price: 50 });

    // complete архивирует всё и очищает список
    const completed = completeShoppingList('list_default', T(nextNow()));
    expect(completed.ok).toBe(true);
    expect(completed.removed).toBe(2);
    store = readShoppingStore(storage);
    expect(store.lists[0].items).toHaveLength(0);
    expect(store.history).toHaveLength(2);
    expect(store.history[0]).toMatchObject({ reason: 'complete', total: 690, totalCount: 2, checkedCount: 0 });
    expect(store.history[0].items.map((i) => i.name)).toEqual(['Курица', 'Молоко']);
    expect(completeShoppingList('list_default', T(nextNow())).error).toBe('empty');
  });

  it('restoreShoppingHistoryEntry: replace и merge (с суммой количества), позиции неотмечены', () => {
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт', price: 50 });
    const breadId = readShoppingStore(storage).lists[0].items[0].id;
    toggleShoppingItem('list_default', breadId, T(nextNow()));
    const cleared = clearCheckedShoppingItems('list_default', T(nextNow()));
    const histId = cleared.historyId!;

    addItem('list_default', 'Молоко', { qty: 1, unit: 'л' });
    addItem('list_default', 'Хлеб', { qty: 2, unit: 'шт' });
    const merged = restoreShoppingHistoryEntry(histId, { ...T(nextNow()), mode: 'merge', mergeQty: true });
    expect(merged.ok).toBe(true);
    expect(merged.mergedCount).toBe(1);
    expect(merged.added).toBe(0);
    let items = readShoppingStore(storage).lists[0].items;
    expect(items.find((i) => i.name === 'Хлеб')).toMatchObject({ qty: 3, checked: false });
    expect(items.find((i) => i.name === 'Молоко')).toBeTruthy();

    const replaced = restoreShoppingHistoryEntry(histId, { ...T(nextNow()), mode: 'replace' });
    expect(replaced.ok).toBe(true);
    expect(replaced.removed).toBe(2);
    items = readShoppingStore(storage).lists[0].items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Хлеб', qty: 1, unit: 'шт', checked: false, price: 50 });
    expect(items[0].id).not.toBe(breadId);
    expect(restoreShoppingHistoryEntry('nope', T(nextNow())).error).toBe('not_found');
  });

  it('история ограничена 50 записями; удаление записи и очистка истории', () => {
    for (let i = 0; i < SHOPPING_HISTORY_MAX + 5; i += 1) {
      addItem('list_default', `Товар ${i}`);
      toggleShoppingItem('list_default', readShoppingStore(storage).lists[0].items[0].id, T(nextNow()));
      expect(clearCheckedShoppingItems('list_default', T(nextNow())).ok).toBe(true);
    }
    let store = readShoppingStore(storage);
    expect(store.history).toHaveLength(SHOPPING_HISTORY_MAX);
    expect(store.history[0].items[0].name).toBe(`Товар ${SHOPPING_HISTORY_MAX + 4}`);
    expect(store.history[SHOPPING_HISTORY_MAX - 1].items[0].name).toBe('Товар 5');

    const histId = store.history[0].id;
    expect(deleteShoppingHistoryEntry(histId, T(nextNow())).ok).toBe(true);
    expect(readShoppingStore(storage).history).toHaveLength(SHOPPING_HISTORY_MAX - 1);
    expect(deleteShoppingHistoryEntry(histId, T(nextNow())).error).toBe('not_found');
    expect(clearShoppingHistory(T(nextNow())).removed).toBe(SHOPPING_HISTORY_MAX - 1);
    store = readShoppingStore(storage);
    expect(store.history).toHaveLength(0);
  });
});

describe('экспорт: текст, Markdown, CSV', () => {
  function buildList() {
    storage = makeStorage();
    addItem('list_default', 'Курица', { qty: 2, unit: 'кг', price: 350, category: 'meat_fish', note: 'для запекания' });
    const eggs = addItem('list_default', 'Яйца', { qty: 10, unit: 'шт', category: 'dairy', important: true });
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт', price: 50, category: 'bakery' });
    toggleShoppingItem('list_default', eggs.itemId!, T(nextNow()));
    return readShoppingStore(storage).lists[0];
  }

  it('текст: группы по категориям, чекбоксы, количество, цены и итог', () => {
    const list = buildList();
    const text = exportShoppingListText(list);
    expect(text).toContain('🛒 Мои покупки');
    expect(text).toContain('🥩 Мясо/Рыба');
    expect(text).toContain('[ ] Курица — 2 кг · 700 ₽ · для запекания');
    expect(text).toContain('🥛 Молочное');
    expect(text).toContain('[x] Яйца — 10 шт · важно');
    expect(text).toContain('[ ] Хлеб — 1 шт · 50 ₽');
    expect(text).toContain('Итого: 750 ₽ · Куплено 1/3');
    expect(text.indexOf('Мясо/Рыба')).toBeLessThan(text.indexOf('Молочное'));
    expect(text.indexOf('Молочное')).toBeLessThan(text.indexOf('Хлеб/Выпечка'));

    // без купленного
    const openOnly = exportShoppingListText(list, { includeChecked: false });
    expect(openOnly).not.toContain('Яйца');
    expect(openOnly).toContain('Куплено 0/2');

    // EN
    const en = exportShoppingListText(list, { locale: 'en' });
    expect(en).toContain('Meat/Fish');
    expect(en).toContain('Total: 750 ₽ · Checked 1/3');

    // пустой список
    const empty = exportShoppingListText({ ...list, items: [] });
    expect(empty).toContain('Список пуст.');
    // без цен — честная подпись
    const noPrices = exportShoppingListText({ ...list, items: [{ ...list.items[0], price: undefined }] });
    expect(noPrices).toContain('цены не указаны');
  });

  it('Markdown: заголовки, чеклист и экранирование спецсимволов', () => {
    const list = buildList();
    const md = exportShoppingListMarkdown(list);
    expect(md).toContain('# 🛒 Мои покупки');
    expect(md).toContain('## 🥩 Мясо/Рыба');
    expect(md).toContain('- [ ] **Курица** — 2 кг · 700 ₽ · для запекания');
    expect(md).toContain('- [x] **Яйца** — 10 шт · ⭐');
    expect(md).toContain('**Итого: 750 ₽ · Куплено 1/3**');

    const tricky = {
      ...list,
      items: [{ ...list.items[0], name: 'Соль *50*_кг', note: 'a`b[c]' }],
    };
    const escaped = exportShoppingListMarkdown(tricky);
    expect(escaped).toContain('**Соль \\*50\\*\\_кг**');
    expect(escaped).toContain('a\\`b\\[c\\]');
  });

  it('CSV: RFC 4180 + защита от формульной инъекции (= + - @)', () => {
    const list = buildList();
    const csv = exportShoppingListCsv(list);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Категория,Название,Количество,Единица,Куплено,Важно,Цена,Заметка');
    expect(lines).toContain('Мясо/Рыба,Курица,2,кг,0,0,350,для запекания');
    expect(lines).toContain('Молочное,Яйца,10,шт,1,1,,');
    // опасные значения
    const evil = {
      ...list,
      items: [
        {
          ...list.items[0],
          name: '=SUM(A1:A2)',
          note: '+cmd|"x",y',
          price: 10,
        },
      ],
    };
    const evilCsv = exportShoppingListCsv(evil);
    expect(evilCsv).toContain("'=SUM(A1:A2)");
    expect(evilCsv).toContain('"\'+cmd|""x"",y"');
    expect(evilCsv).not.toContain('\n=SUM');
    // пустой список — только заголовок
    expect(exportShoppingListCsv({ ...list, items: [] }).split('\r\n')).toHaveLength(1);
  });
});

describe('импорт текста в список', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('importShoppingItemsText: добавляет с авто-категорией и количеством, дубли суммирует', () => {
    addItem('list_default', 'Курица', { qty: 1, unit: 'кг' });
    const res = importShoppingItemsText('list_default', '2 кг курица\nмолоко 1 л\n3 шт яйца\n2 кг', T(nextNow()));
    expect(res.ok).toBe(true);
    expect(res.added).toBe(2);
    expect(res.mergedCount).toBe(1);
    expect(res.skipped).toBe(1);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items.find((i) => i.name === 'Курица')).toMatchObject({ qty: 3, unit: 'кг', category: 'meat_fish' });
    expect(items.find((i) => i.name === 'молоко')).toMatchObject({ qty: 1, unit: 'л', category: 'dairy' });
    expect(items.find((i) => i.name === 'яйца')).toMatchObject({ qty: 3, unit: 'шт', category: 'dairy' });
  });

  it('импорт: пустой текст → empty; replace очищает старый список; mergeDuplicate=false пропускает дубли', () => {
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт' });
    expect(importShoppingItemsText('list_default', '  \n ', T(nextNow())).error).toBe('empty');

    const skipped = importShoppingItemsText('list_default', 'хлеб', {
      ...T(nextNow()),
      mergeDuplicate: false,
    });
    expect(skipped.ok).toBe(true);
    expect(skipped.added).toBe(0);
    expect(skipped.skipped).toBe(1);
    expect(readShoppingStore(storage).lists[0].items).toHaveLength(1);

    const replaced = importShoppingItemsText('list_default', '2 кг курица\nсыр 300 г', {
      ...T(nextNow()),
      mode: 'replace',
    });
    expect(replaced.ok).toBe(true);
    expect(replaced.removed).toBe(1);
    expect(replaced.added).toBe(2);
    const items = readShoppingStore(storage).lists[0].items;
    expect(items.map((i) => i.name)).toEqual(['курица', 'сыр']);
    expect(items.every((i) => !i.checked)).toBe(true);
  });
});

describe('хранилище: квота, read-back, повреждённые данные, терпимость', () => {
  beforeEach(() => {
    storage = makeStorage();
  });

  it('ошибка квоты при записи → ok:false error quota, стор не меняется', () => {
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт' });
    storage.failNextSet = true;
    const res = addItem('list_default', 'Молоко');
    expect(res.ok).toBe(false);
    expect(res.error).toBe('quota');
    expect(readShoppingStore(storage).lists[0].items.map((i) => i.name)).toEqual(['Хлеб']);
  });

  it('read-back расхождение (setItem молча проигнорирован) → false / quota', () => {
    addItem('list_default', 'Хлеб');
    const before = readShoppingStore(storage);
    storage.silentIgnoreSet = true;
    const res = addItem('list_default', 'Молоко');
    expect(res.ok).toBe(false);
    expect(res.error).toBe('quota');
    storage.silentIgnoreSet = false;
    expect(readShoppingStore(storage).lists[0].items).toEqual(before.lists[0].items);
    expect(writeShoppingStoreChecked(emptyShoppingStore(nextNow()), storage)).toBe(true);
  });

  it('битый JSON: damaged=true, пустой дефолтный стор; запись копирует повреждённое в damaged-ключ', () => {
    storage.map.set(SHOPPING_LISTS_KEY, '{битый json');
    const read = readShoppingStoreResult(storage);
    expect(read.damaged).toBe(true);
    expect(read.persisted).toBe(true);
    expect(read.store.lists[0].name).toBe('Мои покупки');
    expect(read.store.lists[0].items).toEqual([]);

    const ok = addItem('list_default', 'Хлеб');
    expect(ok.ok).toBe(true);
    expect(storage.map.get(SHOPPING_LISTS_DAMAGED_KEY)).toBe('{битый json');
    expect(readShoppingStoreResult(storage).damaged).toBe(false);
  });

  it('неверная версия/форма → damaged; пустой стор не повреждён', () => {
    storage.map.set(SHOPPING_LISTS_KEY, JSON.stringify({ version: 2, lists: [] }));
    expect(readShoppingStoreResult(storage).damaged).toBe(true);
    storage.map.clear();
    storage.map.set(SHOPPING_LISTS_KEY, JSON.stringify({ version: 1, lists: [{}] }));
    expect(readShoppingStoreResult(storage).damaged).toBe(true);
    storage.map.set(SHOPPING_LISTS_KEY, '');
    expect(readShoppingStoreResult(storage).damaged).toBe(false);
  });

  it('если повреждённую копию не положить — запись отменяется (сырьё не теряется)', () => {
    storage.map.set(SHOPPING_LISTS_KEY, '{bad');
    const original = storage.setItem.bind(storage);
    let calls = 0;
    storage.setItem = (key: string, value: string) => {
      calls += 1;
      if (key === SHOPPING_LISTS_DAMAGED_KEY) throw new DOMException('quota', 'QuotaExceededError');
      original(key, value);
    };
    expect(writeShoppingStoreChecked(emptyShoppingStore(nextNow()), storage)).toBe(false);
    expect(storage.map.get(SHOPPING_LISTS_KEY)).toBe('{bad');
    expect(calls).toBe(1);
  });

  it('терпимый parse: лишние/битые позиции и списки отбрасываются, лимиты применяются', () => {
    const raw = {
      version: 1,
      lists: [
        {
          id: 'l1',
          name: 'Первый',
          items: [
            { id: 'i1', name: 'Хлеб', unit: 'шт', category: 'bakery', checked: true },
            null,
            { id: 'i2', name: '' },
            { id: 'i1', name: 'Молоко', unit: 'л', qty: '2', category: 'нет такой' },
            { id: 'i3', name: 'Странный юнит', unit: 'ведро', qty: 5, price: -1 },
          ],
        },
        { id: 'l1', name: 'Дубль id' },
        { name: '' },
        'garbage',
      ],
      templates: [
        { id: 't1', name: 'Мой', items: [{ name: 'Курица', qty: 2, unit: 'кг' }, { name: '' }] },
        { id: 't2', name: 'Пустой', items: [] },
      ],
      history: [
        {
          id: 'h1',
          date: '2026-12-01T00:00:00.000Z',
          listName: 'Первый',
          total: 100,
          items: [{ name: 'Хлеб', checked: true }],
        },
        { id: 'h2', items: [] },
      ],
      activeListId: 'missing',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    storage.map.set(SHOPPING_LISTS_KEY, JSON.stringify(raw));
    const res = readShoppingStoreResult(storage);
    expect(res.damaged).toBe(false);
    expect(res.store.lists).toHaveLength(2);
    expect(res.store.activeListId).toBe('l1');
    const first = res.store.lists[0];
    expect(first.items.map((i) => i.name)).toEqual(['Хлеб', 'Молоко', 'Странный юнит']);
    expect(first.items[1]).toMatchObject({ name: 'Молоко', qty: 2, unit: 'л', category: 'dairy' });
    expect(first.items[2]).toMatchObject({ name: 'Странный юнит', unit: 'шт', qty: 5, category: 'other' });
    expect(first.items[2].price).toBeUndefined();
    // дубль id списка переименован
    expect(res.store.lists[1].id).not.toBe('l1');
    expect(res.store.templates).toHaveLength(1);
    expect(res.store.templates[0].name).toBe('Мой');
    expect(res.store.history).toHaveLength(1);
    expect(res.store.history[0]).toMatchObject({ id: 'h1', total: 100, checkedCount: 1, totalCount: 1 });
  });

  it('сериализация/повторное чтение сохраняют стор (round-trip)', () => {
    addItem('list_default', 'Курица', { qty: 2, unit: 'кг', price: 350 });
    addItem('list_default', 'Хлеб', { qty: 1, unit: 'шт', important: true });
    const tpl = saveShoppingTemplateFromList('list_default', 'Набор', T(nextNow()));
    expect(tpl.ok).toBe(true);
    toggleShoppingItem('list_default', readShoppingStore(storage).lists[0].items[0].id, T(nextNow()));
    const cleared = clearCheckedShoppingItems('list_default', T(nextNow()));
    expect(cleared.ok).toBe(true);

    const before = readShoppingStore(storage);
    const raw = serializeShoppingStore(before);
    const after = JSON.parse(raw) as ShoppingListStore;
    expect(after.version).toBe(1);
    expect(after.lists[0].items.map((i) => i.name)).toEqual(['Хлеб']);
    expect(after.templates.map((t) => t.name)).toEqual(['Набор']);
    expect(after.history).toHaveLength(1);
    expect(normalizeShoppingKey('  Куриная   Грудка ')).toBe('куриная грудка');
  });
});
