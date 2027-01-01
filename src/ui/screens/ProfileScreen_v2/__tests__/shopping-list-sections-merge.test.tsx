/**
 * shopping-list-sections-merge.test.tsx — D-09: UI списка покупок — секции-
 * лейблы, объединённые строки (кнопка «Объединить одинаковые»), пустое
 * состояние, JSON-экспорт/импорт и APK-safe контролы (кнопки-чекбоксы 44px,
 * без нативных checkbox/select).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ShoppingListPanel } from '../../ShoppingListPanel';
import { setLocale } from '../../../../data/interactions-labels';
import {
  addShoppingItem,
  emptyShoppingStore,
  parseShoppingListJson,
  writeShoppingStoreChecked,
  type ShoppingCategory,
  type ShoppingItem,
  type ShoppingListStore,
  type ShoppingUnit,
} from '../../../../engines/shopping-list.engine';

const EXT_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

const hook = (container: HTMLElement, name: string): HTMLElement => {
  const el = container.querySelector(`[data-shopping="${name}"]`) as HTMLElement | null;
  expect(el, `data-shopping="${name}"`).not.toBeNull();
  return el as HTMLElement;
};

const hookAll = (container: HTMLElement, name: string): HTMLElement[] =>
  Array.from(container.querySelectorAll(`[data-shopping="${name}"]`)) as HTMLElement[];

const items = (container: HTMLElement): HTMLElement[] => hookAll(container, 'item');

const itemByName = (container: HTMLElement, name: string): HTMLElement => {
  const found = items(container).find(
    (el) => el.querySelector('[data-shopping="item-name"]')?.textContent?.includes(name) ?? false,
  );
  expect(found, `item ${name}`).toBeTruthy();
  return found as HTMLElement;
};

function mkItem(
  id: string,
  name: string,
  qty: number | undefined,
  unit: ShoppingUnit,
  category: ShoppingCategory,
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

describe('ShoppingListPanel: секции, объединённые строки, APK-safe', () => {
  it('пустое состояние: сообщение и отсутствие секций/нативных контролов', () => {
    const { container } = render(<ShoppingListPanel />);
    const empty = hook(container, 'empty-state');
    expect(empty.textContent).toContain('Список пуст');
    expect(container.querySelector('[data-shopping="sections"]')).toBeNull();
    expect(container.querySelector('[data-shopping="group"]')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
    const add = hook(container, 'add-item');
    expect(add.tagName).toBe('BUTTON');
    expect(add.style.minHeight).toBe('44px');
  });

  it('секции-лейблы из категорий и объединение одинаковых строк кнопкой', () => {
    const base = emptyShoppingStore(1000);
    const store: ShoppingListStore = {
      ...base,
      lists: [
        {
          ...base.lists[0],
          items: [
            mkItem('a', 'Куриная грудка', 1, 'кг', 'meat_fish', { order: 0 }),
            mkItem('b', 'куриная  грудка', 500, 'г', 'meat_fish', { order: 1 }),
            mkItem('c', 'Молоко', 1, 'л', 'dairy', { order: 2 }),
            mkItem('d', 'Рис', 500, 'г', 'grains', { order: 3 }),
          ],
        },
      ],
    };
    expect(writeShoppingStoreChecked(store, localStorage)).toBe(true);
    const { container } = render(<ShoppingListPanel />);

    expect(items(container)).toHaveLength(4);
    const chips = hookAll(container, 'section-chip');
    expect(chips.map((c) => c.getAttribute('data-category'))).toEqual(['meat_fish', 'dairy', 'grains']);
    expect(chips.map((c) => c.textContent ?? '').join(' ')).toContain('Мясо/Рыба');
    expect(chips.map((c) => c.textContent ?? '').join(' ')).toContain('Молочное');
    expect(chips.map((c) => c.textContent ?? '').join(' ')).toContain('Бакалея/Крупы');
    const groups = hookAll(container, 'group');
    expect(groups.map((g) => g.getAttribute('data-category'))).toEqual(['meat_fish', 'dairy', 'grains']);
    expect(groups.map((g) => g.getAttribute('data-section'))).toEqual(['meat_fish', 'dairy', 'grains']);
    const labels = hookAll(container, 'section-label');
    expect(labels.map((l) => l.textContent)).toEqual(['Мясо/Рыба', 'Молочное', 'Бакалея/Крупы']);
    expect(
      labels.every(
        (l) => l.querySelector('[data-lx-icon]') !== null || l.parentElement?.querySelector('[data-lx-icon]') !== null,
      ),
    ).toBe(true);

    // объединение дублей: 1 кг + 500 г → 1,5 кг одной строкой
    fireEvent.click(hook(container, 'merge-duplicates'));
    expect(hook(container, 'notice').textContent).toContain('Объединено строк: 1');
    expect(items(container)).toHaveLength(3);
    const chicken = itemByName(container, 'Куриная грудка');
    expect(chicken.querySelector('[data-shopping="item-qty"]')?.textContent).toBe('1,5 кг');
    // у курицы нормализованное имя совпало с «куриная  грудка» → строка одна
    expect(items(container).filter((el) => /куриная/i.test(el.textContent ?? ''))).toHaveLength(1);

    // APK-safe: чекбокс — кнопка 44px, не нативный input
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
    const toggle = chicken.querySelector('[data-shopping="toggle"]') as HTMLElement;
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.style.minHeight).toBe('44px');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(itemByName(container, 'Куриная грудка').getAttribute('data-checked')).toBe('1');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('ShoppingListPanel: JSON экспорт/импорт и пустое состояние', () => {
  it('экспорт JSON, невалидный JSON отклоняется, импорт replace заменяет список и имя', () => {
    addShoppingItem(
      'list_default',
      { name: 'Куриная грудка', qty: 1, unit: 'кг', category: 'meat_fish', price: 420 },
      { storage: localStorage, now: 1000 },
    );
    addShoppingItem(
      'list_default',
      { name: 'Молоко', qty: 1, unit: 'л', category: 'dairy' },
      { storage: localStorage, now: 2000 },
    );
    const { container } = render(<ShoppingListPanel />);
    expect(items(container)).toHaveLength(2);

    // экспорт JSON
    fireEvent.click(hook(container, 'open-export'));
    fireEvent.click(container.querySelector('[data-shopping="export-format"][data-format="json"]') as HTMLElement);
    const preview = hook(container, 'export-preview').textContent ?? '';
    expect(preview).not.toMatch(EXT_PICTOGRAPHIC);
    const parsed = parseShoppingListJson(preview);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.list.name).toBe('Мои покупки');
    expect(parsed.list.items.map((i) => i.name)).toEqual(['Куриная грудка', 'Молоко']);
    expect(parsed.list.items[0]).toMatchObject({ qty: 1, unit: 'кг', price: 420 });
    fireEvent.click(hook(container, 'close-panel'));

    // импорт: битый JSON → сообщение, кнопка недоступна
    fireEvent.click(hook(container, 'open-import'));
    fireEvent.change(hook(container, 'import-text'), { target: { value: '{битый' } });
    expect(hook(container, 'import-json-invalid').textContent).toContain('Не удалось разобрать JSON');
    expect((hook(container, 'import-apply') as HTMLButtonElement).disabled).toBe(true);

    // импорт JSON в режиме замены
    fireEvent.click(container.querySelector('[data-shopping="import-mode"][data-mode="replace"]') as HTMLElement);
    const json = JSON.stringify({
      version: 1,
      list: {
        name: 'Закупка',
        items: [
          { name: 'Лосось', qty: 2, unit: 'кг', category: 'meat_fish' },
          { name: 'Гречка', qty: 1, unit: 'кг', category: 'grains' },
        ],
      },
    });
    fireEvent.change(hook(container, 'import-text'), { target: { value: json } });
    expect(hook(container, 'import-json-info').textContent).toContain('Закупка');
    expect(hook(container, 'import-json-info').textContent).toContain('позиций: 2');
    expect(hookAll(container, 'import-preview-item')).toHaveLength(2);
    expect((hook(container, 'import-apply') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(hook(container, 'import-apply'));
    expect(hook(container, 'notice').textContent).toContain('Импорт: добавлено 2');
    expect(items(container)).toHaveLength(2);
    expect(itemByName(container, 'Лосось')).toBeTruthy();
    expect(itemByName(container, 'Гречка')).toBeTruthy();
    // имя списка из JSON применилось (не занято)
    expect(hook(container, 'summary').textContent).toContain('Закупка');
    expect(hookAll(container, 'group').map((g) => g.getAttribute('data-category'))).toEqual(['meat_fish', 'grains']);

    // пустой JSON в режиме замены очищает список → пустое состояние
    fireEvent.click(hook(container, 'open-import'));
    fireEvent.click(container.querySelector('[data-shopping="import-mode"][data-mode="replace"]') as HTMLElement);
    const emptyJson = JSON.stringify({ version: 1, list: { name: 'Пусто', items: [] } });
    fireEvent.change(hook(container, 'import-text'), { target: { value: emptyJson } });
    expect(hook(container, 'import-skipped').textContent).toContain('JSON-список пуст');
    fireEvent.click(hook(container, 'import-apply'));
    expect(items(container)).toHaveLength(0);
    expect(hook(container, 'empty-state').textContent).toContain('Список пуст');
    expect(container.querySelector('[data-shopping="sections"]')).toBeNull();
  });
});
