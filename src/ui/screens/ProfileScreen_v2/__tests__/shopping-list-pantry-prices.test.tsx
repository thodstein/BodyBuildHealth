/**
 * shopping-list-pantry-prices.test.tsx — волна 30: мини-склад (D-11) в
 * ShoppingListPanel (добавление, статусы low/out/expiring/expired, списание,
 * удаление, перенос заканчивающегося в список покупок без дублей) и
 * open-prices (D-19): редактирование цены, строка «Итого: N ₽», честное
 * «цены не указаны», JSON-экспорт/импорт с ценой. Всё APK-safe: кнопки 44px,
 * без нативных select/checkbox.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ShoppingListPanel } from '../../ShoppingListPanel';
import { setLocale } from '../../../../data/interactions-labels';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { addPantryItem, consumePantryItem, listPantryItems } from '../../../../engines/studios/pantry-stock.engine';
import { parseShoppingListJson, readShoppingStore } from '../../../../engines/shopping-list.engine';

const hook = (container: HTMLElement, name: string): HTMLElement => {
  const el = container.querySelector(`[data-shopping="${name}"]`) as HTMLElement | null;
  expect(el, `data-shopping="${name}"`).not.toBeNull();
  return el as HTMLElement;
};

const hookAll = (container: HTMLElement, name: string): HTMLElement[] =>
  Array.from(container.querySelectorAll(`[data-shopping="${name}"]`)) as HTMLElement[];

const ph = (container: HTMLElement, name: string): HTMLElement => {
  const el = container.querySelector(`[data-pantry="${name}"]`) as HTMLElement | null;
  expect(el, `data-pantry="${name}"`).not.toBeNull();
  return el as HTMLElement;
};

const phAll = (container: HTMLElement, name: string): HTMLElement[] =>
  Array.from(container.querySelectorAll(`[data-pantry="${name}"]`)) as HTMLElement[];

const pantryRow = (container: HTMLElement, name: string): HTMLElement => {
  const found = phAll(container, 'item').find(
    (el) => el.querySelector('[data-pantry="item-name"]')?.textContent?.includes(name) ?? false,
  );
  expect(found, `pantry item ${name}`).toBeTruthy();
  return found as HTMLElement;
};

const items = (container: HTMLElement): HTMLElement[] => hookAll(container, 'item');

const itemByName = (container: HTMLElement, name: string): HTMLElement => {
  const found = items(container).find(
    (el) => el.querySelector('[data-shopping="item-name"]')?.textContent?.includes(name) ?? false,
  );
  expect(found, `shopping item ${name}`).toBeTruthy();
  return found as HTMLElement;
};

const addViaInput = (container: HTMLElement, text: string) => {
  fireEvent.change(hook(container, 'add-input'), { target: { value: text } });
  fireEvent.click(hook(container, 'add-item'));
};

beforeEach(() => {
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ShoppingListPanel — мини-склад (D-11)', () => {
  it('пустое состояние, добавление через форму, быстрый срок и персистентность', () => {
    const { container } = render(<ShoppingListPanel />);
    const root = ph(container, 'root');
    expect(root.className).toContain('w2d-card');
    expect(ph(container, 'empty').textContent).toContain('Склад пуст');
    const toShopping = ph(container, 'to-shopping') as HTMLButtonElement;
    expect(toShopping.disabled).toBe(true);
    const addBtn = ph(container, 'add');
    expect(addBtn.tagName).toBe('BUTTON');
    expect(addBtn.style.minHeight).toBe('44px');
    // APK-safe: внутри склада нет нативных select/checkbox
    expect(root.querySelector('select')).toBeNull();
    expect(root.querySelector('input[type="checkbox"]')).toBeNull();

    fireEvent.change(ph(container, 'name'), { target: { value: 'Курица' } });
    fireEvent.change(ph(container, 'qty'), { target: { value: '2' } });
    fireEvent.click(container.querySelector('[data-pantry="unit"][data-unit="кг"]') as HTMLElement);
    fireEvent.change(ph(container, 'expiry'), { target: { value: '+1m' } });
    fireEvent.change(ph(container, 'threshold'), { target: { value: '1' } });
    expect(ph(container, 'expiry-hint').textContent).toContain('Срок годности: 20');
    fireEvent.click(ph(container, 'add'));

    expect(hook(container, 'notice').textContent).toContain('На склад добавлено: Курица');
    expect(phAll(container, 'item')).toHaveLength(1);
    const row = pantryRow(container, 'Курица');
    expect(row.getAttribute('data-status')).toBe('ok');
    expect(row.querySelector('[data-pantry="status"]')?.textContent).toBe('в наличии');
    expect(row.querySelector('[data-pantry="item-meta"]')?.textContent).toContain('2 кг');
    expect(row.querySelector('[data-pantry="item-meta"]')?.textContent).toContain('порог 1 кг');
    expect((ph(container, 'to-shopping') as HTMLButtonElement).disabled).toBe(true);

    const saved = listPantryItems(localStorage);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Курица', qty: 2, unit: 'кг', lowThreshold: 1 });
    expect(saved[0].expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // форма очищена
    expect(ph(container, 'name')).toHaveValue('');
    expect(ph(container, 'qty')).toHaveValue('1');

    // невалидный срок не добавляет позицию
    fireEvent.change(ph(container, 'name'), { target: { value: 'Сыр' } });
    fireEvent.change(ph(container, 'expiry'), { target: { value: 'мусор' } });
    expect(ph(container, 'expiry-hint').textContent).toContain('Не удалось разобрать срок');
    fireEvent.click(ph(container, 'add'));
    expect(hook(container, 'notice').textContent).toContain('Не удалось разобрать срок');
    expect(listPantryItems(localStorage)).toHaveLength(1);
  });

  it('статусы low/out/expiring/expired, «−1», «Списать» и удаление в 2 шага', () => {
    const today = localIsoDate();
    const add = (input: Parameters<typeof addPantryItem>[0], now: number) => {
      const res = addPantryItem(input, { storage: localStorage, now });
      expect(res.ok).toBe(true);
      return res.itemId as string;
    };
    add({ name: 'Творог', qty: 0.5, unit: 'кг', lowThreshold: 1 }, 1000); // low
    const kefirId = add({ name: 'Кефир', qty: 1, unit: 'л' }, 2000);
    expect(consumePantryItem(kefirId, 1, { storage: localStorage, now: 3000 }).ok).toBe(true); // out
    add({ name: 'Сыр', qty: 2, unit: 'кг', expiresAt: shiftIsoDate(today, 2) }, 4000); // expiring
    add({ name: 'Курица', qty: 2, unit: 'кг', expiresAt: shiftIsoDate(today, -1) }, 5000); // expired
    add({ name: 'Рис', qty: 5, unit: 'кг' }, 6000); // ok

    const { container } = render(<ShoppingListPanel />);
    expect(phAll(container, 'item')).toHaveLength(5);
    expect(pantryRow(container, 'Творог').getAttribute('data-status')).toBe('low');
    expect(pantryRow(container, 'Творог').querySelector('[data-pantry="status"]')?.textContent).toBe('заканчивается');
    expect(pantryRow(container, 'Кефир').getAttribute('data-status')).toBe('out');
    expect(pantryRow(container, 'Кефир').querySelector('[data-pantry="status"]')?.textContent).toBe('закончилось');
    expect(pantryRow(container, 'Сыр').getAttribute('data-status')).toBe('expiring');
    expect(pantryRow(container, 'Сыр').querySelector('[data-pantry="status"]')?.textContent).toBe('скоро истекает');
    expect(pantryRow(container, 'Курица').getAttribute('data-status')).toBe('expired');
    expect(pantryRow(container, 'Курица').querySelector('[data-pantry="status"]')?.textContent).toBe('истёк срок');
    expect(pantryRow(container, 'Курица').querySelector('[data-pantry="item-meta"]')?.textContent).toContain(
      `до ${shiftIsoDate(today, -1)}`,
    );
    expect(pantryRow(container, 'Рис').getAttribute('data-status')).toBe('ok');
    expect(ph(container, 'count-low').textContent).toContain('заканчивается: 1');
    expect(ph(container, 'count-out').textContent).toContain('закончилось: 1');
    expect(ph(container, 'count-expiring').textContent).toContain('скоро истекает: 1');
    expect(ph(container, 'count-expired').textContent).toContain('истёк срок: 1');

    // «−1» у Риса: 5 кг → 4 кг
    fireEvent.click(pantryRow(container, 'Рис').querySelector('[data-pantry="consume-1"]') as HTMLElement);
    expect(pantryRow(container, 'Рис').querySelector('[data-pantry="item-meta"]')?.textContent).toContain('4 кг');
    expect(hook(container, 'notice').textContent).toContain('Списано: Рис');
    // «Списать» остаток: 4 кг → 0, статус out
    fireEvent.click(pantryRow(container, 'Рис').querySelector('[data-pantry="consume"]') as HTMLElement);
    expect(pantryRow(container, 'Рис').getAttribute('data-status')).toBe('out');
    expect(pantryRow(container, 'Рис').querySelector('[data-pantry="item-meta"]')?.textContent).toContain('0 кг');
    expect(listPantryItems(localStorage).find((i) => i.name === 'Рис')?.qty).toBe(0);

    // удаление в 2 шага
    fireEvent.click(pantryRow(container, 'Кефир').querySelector('[data-pantry="remove"]') as HTMLElement);
    expect(phAll(container, 'item')).toHaveLength(5);
    fireEvent.click(pantryRow(container, 'Кефир').querySelector('[data-pantry="remove-confirm"]') as HTMLElement);
    expect(phAll(container, 'item')).toHaveLength(4);
    expect(hook(container, 'notice').textContent).toContain('Позиция склада удалена');
    expect(listPantryItems(localStorage).map((i) => i.name)).not.toContain('Кефир');
  });

  it('«Добавить заканчивающееся в список покупок»: позиции, заметки, без дублей при повторе', () => {
    const today = localIsoDate();
    const add = (input: Parameters<typeof addPantryItem>[0], now: number) =>
      addPantryItem(input, { storage: localStorage, now });
    add({ name: 'Творог', qty: 0.5, unit: 'кг', lowThreshold: 2 }, 1000); // low → 1.5 кг
    const kefir = add({ name: 'Кефир', qty: 1, unit: 'л' }, 2000);
    consumePantryItem(kefir.itemId as string, 1, { storage: localStorage, now: 2500 }); // out → 1 л
    add({ name: 'Курица', qty: 2, unit: 'кг', expiresAt: shiftIsoDate(today, -1) }, 3000); // expired → 2 кг
    add({ name: 'Рис', qty: 5, unit: 'кг' }, 4000); // ok — не переносится
    add({ name: 'Сыр', qty: 1, unit: 'кг', expiresAt: shiftIsoDate(today, 1) }, 5000); // expiring — не переносится

    const { container } = render(<ShoppingListPanel />);
    const toShopping = ph(container, 'to-shopping') as HTMLButtonElement;
    expect(toShopping.disabled).toBe(false);
    expect(toShopping.textContent).toContain('(3)');
    fireEvent.click(toShopping);

    expect(hook(container, 'notice').textContent).toContain('Со склада в список покупок: добавлено 3');
    expect(items(container)).toHaveLength(3);
    expect(itemByName(container, 'Творог').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('1,5 кг');
    expect(itemByName(container, 'Творог').querySelector('[data-shopping="item-note"]')?.textContent).toContain(
      'склад: заканчивается',
    );
    expect(itemByName(container, 'Кефир').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('1 л');
    expect(itemByName(container, 'Кефир').querySelector('[data-shopping="item-note"]')?.textContent).toContain(
      'склад: закончилось',
    );
    expect(itemByName(container, 'Курица').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2 кг');
    expect(itemByName(container, 'Курица').querySelector('[data-shopping="item-note"]')?.textContent).toContain(
      'склад: истёк срок',
    );

    // повторный клик не создаёт дублей и не раздувает количество
    fireEvent.click(toShopping);
    expect(hook(container, 'notice').textContent).toContain('добавлено 0');
    expect(hook(container, 'notice').textContent).toContain('пропущено 3');
    expect(items(container)).toHaveLength(3);
    expect(itemByName(container, 'Творог').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('1,5 кг');
    expect(readShoppingStore(localStorage).lists[0].items).toHaveLength(3);
  });
});

describe('ShoppingListPanel — open-prices (D-19): цена, итог, JSON', () => {
  it('редактирование цены с запятой/точкой, строка «Итого», пустые цены честные', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, '2 кг курица');
    expect(hook(container, 'total-line').textContent).toBe('Итого: цены не указаны');
    expect(hook(container, 'total-cost').textContent).toContain('Цены не указаны');

    // цена с запятой: 350,5 ₽ × 2 кг = 701 ₽
    fireEvent.click(itemByName(container, 'курица').querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(hook(container, 'price-input'), { target: { value: '350,5' } });
    fireEvent.click(hook(container, 'price-save'));
    expect(itemByName(container, 'курица').querySelector('[data-shopping="price-edit"]')?.textContent).toContain(
      '701 ₽',
    );
    expect(hook(container, 'total-line').textContent).toBe('Итого: 701 ₽');
    expect(hook(container, 'total-cost').textContent).toContain('Бюджет: 701 ₽');

    // вторая позиция без цены: итог не врёт про полное покрытие
    addViaInput(container, 'хлеб');
    expect(hook(container, 'total-line').textContent).toContain('Итого: 701 ₽');
    expect(hook(container, 'total-line').textContent).toContain('цены у 1 из 2');

    // цена с точкой: 50 ₽ × 1 = 50 ₽ → 751 ₽
    fireEvent.click(itemByName(container, 'хлеб').querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(hook(container, 'price-input'), { target: { value: '50' } });
    fireEvent.click(hook(container, 'price-save'));
    expect(hook(container, 'total-line').textContent).toBe('Итого: 751 ₽');

    // отрицательная цена отклоняется, итог не меняется
    fireEvent.click(itemByName(container, 'хлеб').querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(hook(container, 'price-input'), { target: { value: '-10' } });
    fireEvent.click(hook(container, 'price-save'));
    expect(hook(container, 'notice').textContent).toContain('Цена должна быть числом от 0');
    expect(hook(container, 'total-line').textContent).toBe('Итого: 751 ₽');
    fireEvent.click(itemByName(container, 'хлеб').querySelector('[data-shopping="price-cancel"]') as HTMLElement);

    // очистка цены: пустое поле = «цены нет», а не ноль
    fireEvent.click(itemByName(container, 'хлеб').querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(hook(container, 'price-input'), { target: { value: '' } });
    fireEvent.click(hook(container, 'price-save'));
    expect(hook(container, 'total-line').textContent).toContain('Итого: 701 ₽');
    expect(hook(container, 'total-line').textContent).toContain('цены у 1 из 2');
    expect(readShoppingStore(localStorage).lists[0].items.find((i) => i.name === 'хлеб')?.price).toBeUndefined();

    // очистка всех цен → честное «цены не указаны»
    fireEvent.click(itemByName(container, 'курица').querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(hook(container, 'price-input'), { target: { value: '' } });
    fireEvent.click(hook(container, 'price-save'));
    expect(hook(container, 'total-line').textContent).toBe('Итого: цены не указаны');
    expect(hook(container, 'total-cost').textContent).toContain('Цены не указаны');
  });

  it('JSON-экспорт сохраняет цену, JSON-импорт восстанавливает её в итоге', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, '2 кг курица');
    fireEvent.click(itemByName(container, 'курица').querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(hook(container, 'price-input'), { target: { value: '420' } });
    fireEvent.click(hook(container, 'price-save'));
    addViaInput(container, 'хлеб');

    fireEvent.click(hook(container, 'open-export'));
    fireEvent.click(container.querySelector('[data-shopping="export-format"][data-format="json"]') as HTMLElement);
    const preview = hook(container, 'export-preview').textContent ?? '';
    const parsed = parseShoppingListJson(preview);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const chicken = parsed.list.items.find((i) => i.name === 'курица');
    const bread = parsed.list.items.find((i) => i.name === 'хлеб');
    expect(chicken).toMatchObject({ qty: 2, unit: 'кг', price: 420 });
    // у хлеба цены нет — в JSON её нет (не 0)
    expect(bread).toBeTruthy();
    expect(bread?.price).toBeUndefined();
    fireEvent.click(hook(container, 'close-panel'));

    // импорт JSON с ценой в режиме замены
    fireEvent.click(hook(container, 'open-import'));
    fireEvent.click(container.querySelector('[data-shopping="import-mode"][data-mode="replace"]') as HTMLElement);
    const json = JSON.stringify({
      version: 1,
      list: {
        name: 'Цены',
        items: [{ name: 'Лосось', qty: 2, unit: 'кг', category: 'meat_fish', price: 500 }],
      },
    });
    fireEvent.change(hook(container, 'import-text'), { target: { value: json } });
    expect(hook(container, 'import-json-info').textContent).toContain('Цены');
    fireEvent.click(hook(container, 'import-apply'));
    expect(hook(container, 'notice').textContent).toContain('Импорт: добавлено 1');
    expect(items(container)).toHaveLength(1);
    expect(hook(container, 'total-line').textContent).toBe('Итого: 1000 ₽');
    expect(itemByName(container, 'Лосось').querySelector('[data-shopping="price-edit"]')?.textContent).toContain(
      '1000 ₽',
    );
  });
});
