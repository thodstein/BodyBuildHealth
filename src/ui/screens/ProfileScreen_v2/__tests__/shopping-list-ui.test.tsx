/**
 * shopping-list-ui.test.tsx — UI списка покупок (ShoppingListPanel + вкладка в NotesScreen).
 *
 * Промисы: быстрый ввод «2 кг курица», степперы/категория, чек/прогресс,
 * заметка/цена/важное/удаление (2 шага), перенос по категориям/спискам,
 * поиск/фильтры, списки, шаблоны (merge/save/delete/replace), история
 * (restore/clear), экспорт (preview + статус share/save), импорт с превью и
 * из дневника питания, EN-локаль и переключатель вкладок Заметки↔Покупки
 * (по умолчанию рендерится ProfileNotesTab).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ShoppingListPanel } from '../../ShoppingListPanel';
import { NotesScreen } from '../../NotesScreen';
import { setLocale } from '../../../../data/interactions-labels';
import { localIsoDate } from '../../../../core/local-date';
import {
  SHOPPING_LISTS_KEY,
  addShoppingItem,
  readShoppingStore,
  toggleShoppingItem,
} from '../../../../engines/shopping-list.engine';

const shareMocks = vi.hoisted(() => ({
  copyOrShareText: vi.fn(async (_text: string, _shareTitle?: string) => 'copied' as const),
  saveTextFileApk: vi.fn(async (_filename: string, _text: string, _mime?: string) => 'saved' as const),
  saveCsvApk: vi.fn(async (_filename: string, _csv: string) => 'saved' as const),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    copyOrShareText: shareMocks.copyOrShareText,
    saveTextFileApk: shareMocks.saveTextFileApk,
    saveCsvApk: shareMocks.saveCsvApk,
  };
});

beforeEach(() => {
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  shareMocks.copyOrShareText.mockClear();
  shareMocks.saveTextFileApk.mockClear();
  shareMocks.saveCsvApk.mockClear();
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

const hook = (container: HTMLElement, name: string): HTMLElement => {
  const el = container.querySelector(`[data-shopping="${name}"]`) as HTMLElement | null;
  expect(el, `data-shopping="${name}"`).not.toBeNull();
  return el as HTMLElement;
};

const hookAll = (container: HTMLElement, name: string): HTMLElement[] =>
  Array.from(container.querySelectorAll(`[data-shopping="${name}"]`)) as HTMLElement[];

const click = (container: HTMLElement, name: string) => {
  fireEvent.click(hook(container, name));
};

const items = (container: HTMLElement): HTMLElement[] => hookAll(container, 'item');

const itemByName = (container: HTMLElement, name: string): HTMLElement => {
  const found = items(container).find(
    (el) => el.querySelector('[data-shopping="item-name"]')?.textContent?.includes(name) ?? false,
  );
  expect(found, `item ${name}`).toBeTruthy();
  return found as HTMLElement;
};

const addViaInput = (container: HTMLElement, text: string) => {
  fireEvent.change(hook(container, 'add-input'), { target: { value: text } });
  click(container, 'add-item');
};

describe('ShoppingListPanel — добавление, чек, количество, правка', () => {
  it('быстрый ввод «2 кг курица»: парсит количество/единицу/категорию и сохраняет', () => {
    const { container } = render(<ShoppingListPanel />);
    expect(hook(container, 'progress-label').textContent).toContain('Куплено 0 из 0 · 0%');

    fireEvent.change(hook(container, 'add-input'), { target: { value: '2 кг курица' } });
    expect(hook(container, 'add-parse-hint').textContent).toContain('Распознано: курица');
    expect(hook(container, 'add-parse-hint').textContent).toContain('2 кг');
    expect(hook(container, 'add-parse-hint').textContent).toContain('Мясо/Рыба');
    click(container, 'add-item');

    expect(items(container)).toHaveLength(1);
    expect(itemByName(container, 'курица').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2 кг');
    expect(hook(container, 'group').getAttribute('data-category')).toBe('meat_fish');
    expect(hook(container, 'notice').textContent).toContain('Добавлено: курица');
    expect(hook(container, 'add-input')).toHaveValue('');

    const saved = readShoppingStore(localStorage);
    expect(saved.lists[0].items[0]).toMatchObject({
      name: 'курица',
      qty: 2,
      unit: 'кг',
      category: 'meat_fish',
      checked: false,
    });
    expect(JSON.parse(localStorage.getItem(SHOPPING_LISTS_KEY) || '{}').version).toBe(1);
  });

  it('добавление со степпером, единицей и ручной категорией', () => {
    const { container } = render(<ShoppingListPanel />);
    fireEvent.change(hook(container, 'add-input'), { target: { value: 'молоко' } });
    click(container, 'add-qty-plus');
    click(container, 'add-qty-plus');
    expect(hook(container, 'add-qty').textContent).toBe('2');
    fireEvent.click(container.querySelector('[data-shopping="add-unit"][data-unit="л"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-shopping="add-category"][data-category="dairy"]') as HTMLElement);
    click(container, 'add-item');

    expect(items(container)).toHaveLength(1);
    expect(itemByName(container, 'молоко').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2 л');
    expect(hook(container, 'group').getAttribute('data-category')).toBe('dairy');
    expect(readShoppingStore(localStorage).lists[0].items[0]).toMatchObject({
      name: 'молоко',
      qty: 2,
      unit: 'л',
      category: 'dairy',
    });
  });

  it('пустой ввод не создаёт позицию и объясняет почему', () => {
    const { container } = render(<ShoppingListPanel />);
    click(container, 'add-item');
    expect(hook(container, 'notice').textContent).toContain('Введите название');
    expect(items(container)).toHaveLength(0);
    expect(readShoppingStore(localStorage).lists[0].items).toHaveLength(0);
  });

  it('чек обновляет прогресс и счётчики, повторный клик снимает отметку', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, '2 кг курица');
    addViaInput(container, 'молоко 1 л');
    addViaInput(container, 'хлеб');
    expect(items(container)).toHaveLength(3);

    const chicken = itemByName(container, 'курица');
    fireEvent.click(chicken.querySelector('[data-shopping="toggle"]') as HTMLElement);
    expect(itemByName(container, 'курица').getAttribute('data-checked')).toBe('1');
    expect(hook(container, 'progress-label').textContent).toContain('Куплено 1 из 3 · 33%');
    expect(hook(container, 'open-count').textContent).toContain('Осталось: 2');

    fireEvent.click(itemByName(container, 'курица').querySelector('[data-shopping="toggle"]') as HTMLElement);
    expect(itemByName(container, 'курица').getAttribute('data-checked')).toBe('0');
    expect(hook(container, 'progress-label').textContent).toContain('Куплено 0 из 3 · 0%');
  });

  it('степпер количества позиции: 2 кг → 2,5 кг → 2 кг; заметка, цена, важное, удаление в 2 шага', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, '2 кг курица');
    const row = () => itemByName(container, 'курица');

    fireEvent.click(row().querySelector('[data-shopping="qty-plus"]') as HTMLElement);
    expect(row().querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2,5 кг');
    fireEvent.click(row().querySelector('[data-shopping="qty-minus"]') as HTMLElement);
    expect(row().querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2 кг');

    // заметка
    fireEvent.click(row().querySelector('[data-shopping="note-edit"]') as HTMLElement);
    fireEvent.change(row().querySelector('[data-shopping="note-input"]') as HTMLInputElement, {
      target: { value: 'для запекания' },
    });
    fireEvent.click(row().querySelector('[data-shopping="note-save"]') as HTMLElement);
    expect(itemByName(container, 'курица').textContent).toContain('для запекания');

    // цена за единицу 350 → 2 кг = 700 ₽, бюджет
    fireEvent.click(row().querySelector('[data-shopping="price-edit"]') as HTMLElement);
    fireEvent.change(row().querySelector('[data-shopping="price-input"]') as HTMLInputElement, {
      target: { value: '350' },
    });
    fireEvent.click(row().querySelector('[data-shopping="price-save"]') as HTMLElement);
    expect(row().querySelector('[data-shopping="price-edit"]')?.textContent).toContain('700 ₽');
    expect(hook(container, 'total-cost').textContent).toContain('Бюджет: 700 ₽');

    // важное
    fireEvent.click(row().querySelector('[data-shopping="important"]') as HTMLElement);
    const impBtn = itemByName(container, 'курица').querySelector('[data-shopping="important"]');
    expect(impBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(impBtn?.querySelector('svg')).not.toBeNull();
    expect(itemByName(container, 'курица').querySelector('[data-shopping="item-name"]')?.textContent).toBe('курица');
    expect(readShoppingStore(localStorage).lists[0].items[0]).toMatchObject({
      important: true,
      note: 'для запекания',
      price: 350,
    });

    // удаление: первый клик — подтверждение, второй — удаление
    fireEvent.click(row().querySelector('[data-shopping="delete"]') as HTMLElement);
    expect(items(container)).toHaveLength(1);
    fireEvent.click(row().querySelector('[data-shopping="delete-confirm"]') as HTMLElement);
    expect(items(container)).toHaveLength(0);
    expect(hook(container, 'empty-state').textContent).toContain('Список пуст');
  });

  it('перенос по категориям, ручной порядок и перенос в другой список', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, 'яблоки');
    addViaInput(container, 'бананы');

    // порядок внутри категории: яблоки, бананы → бананы выше
    fireEvent.click(itemByName(container, 'бананы').querySelector('[data-shopping="item-details"]') as HTMLElement);
    fireEvent.click(itemByName(container, 'бананы').querySelector('[data-shopping="move-up"]') as HTMLElement);
    let produceItems = items(container)
      .filter((el) => el.getAttribute('data-category') === 'produce')
      .map((el) => el.querySelector('[data-shopping="item-name"]')?.textContent);
    expect(produceItems[0]).toContain('бананы');
    expect(produceItems[1]).toContain('яблоки');

    // смена категории у бананов → Заморозка
    const bananas = itemByName(container, 'бананы');
    fireEvent.click(bananas.querySelector('[data-shopping="item-category"][data-category="frozen"]') as HTMLElement);
    expect(itemByName(container, 'бананы').getAttribute('data-category')).toBe('frozen');

    // создаём второй список и переносим туда яблоки
    click(container, 'lists-manage');
    fireEvent.change(hook(container, 'list-name-input'), { target: { value: 'Дача' } });
    click(container, 'list-add');
    expect(hook(container, 'notice').textContent).toContain('Список создан');
    const secondId = readShoppingStore(localStorage).lists.find((l) => l.name === 'Дача')!.id;
    // возвращаемся в основной список (после создания активным стал новый)
    const mainChip = hookAll(container, 'list-chip').find((el) => el.getAttribute('data-list-id') === 'list_default')!;
    fireEvent.click(mainChip);
    expect(itemByName(container, 'яблоки')).toBeTruthy();

    const apples = itemByName(container, 'яблоки');
    fireEvent.click(apples.querySelector('[data-shopping="item-details"]') as HTMLElement);
    fireEvent.click(
      itemByName(container, 'яблоки').querySelector(
        `[data-shopping="item-move-list"][data-list-id="${secondId}"]`,
      ) as HTMLElement,
    );
    expect(hook(container, 'notice').textContent).toContain('Перенесено');
    expect(items(container).some((el) => el.textContent?.includes('яблоки'))).toBe(false);

    const dachaChip = hookAll(container, 'list-chip').find((el) => el.getAttribute('data-list-id') === secondId)!;
    fireEvent.click(dachaChip);
    expect(items(container)).toHaveLength(1);
    expect(itemByName(container, 'яблоки')).toBeTruthy();
  });
});

describe('ShoppingListPanel — поиск, фильтры, списки, шаблоны, история', () => {
  it('поиск, фильтры (все/открытые/важные/купленные), скрытие купленного, сортировка', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, 'курица');
    addViaInput(container, 'молоко 1 л');
    addViaInput(container, 'хлеб');

    fireEvent.click(itemByName(container, 'молоко').querySelector('[data-shopping="important"]') as HTMLElement);
    fireEvent.click(itemByName(container, 'хлеб').querySelector('[data-shopping="toggle"]') as HTMLElement);

    fireEvent.click(container.querySelector('[data-shopping="filter"][data-filter="open"]') as HTMLElement);
    expect(items(container).map((el) => el.querySelector('[data-shopping="item-name"]')?.textContent)).toEqual([
      'курица',
      'молоко',
    ]);
    fireEvent.click(container.querySelector('[data-shopping="filter"][data-filter="important"]') as HTMLElement);
    expect(items(container)).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-shopping="filter"][data-filter="checked"]') as HTMLElement);
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('хлеб');

    fireEvent.click(container.querySelector('[data-shopping="filter"][data-filter="all"]') as HTMLElement);
    click(container, 'hide-checked');
    expect(items(container)).toHaveLength(2);
    expect(items(container).some((el) => el.textContent?.includes('хлеб'))).toBe(false);

    fireEvent.change(hook(container, 'search'), { target: { value: 'кури' } });
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('курица');

    fireEvent.change(hook(container, 'search'), { target: { value: 'нет такого' } });
    expect(hook(container, 'empty-state').textContent).toContain('Ничего не найдено');

    click(container, 'search-clear');
    click(container, 'hide-checked');
    fireEvent.click(container.querySelector('[data-shopping="sort"][data-sort="name"]') as HTMLElement);
    expect(items(container).map((el) => el.querySelector('[data-shopping="item-name"]')?.textContent)).toEqual([
      'курица',
      'молоко',
      'хлеб',
    ]);
  });

  it('менеджер списков: добавление, переключение, переименование, архив, удаление', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, 'хлеб');

    click(container, 'lists-manage');
    fireEvent.change(hook(container, 'list-name-input'), { target: { value: 'Дача' } });
    click(container, 'list-add');

    const dacha = readShoppingStore(localStorage).lists.find((l) => l.name === 'Дача')!;
    expect(hookAll(container, 'list-chip')).toHaveLength(2);
    expect(hookAll(container, 'list-chip').find((el) => el.getAttribute('data-list-id') === dacha.id)).toBeTruthy();
    expect(hook(container, 'empty-state').textContent).toContain('Список пуст');

    // переключение на «Мои покупки»
    fireEvent.click(hookAll(container, 'list-chip').find((el) => el.getAttribute('data-list-id') === 'list_default')!);
    expect(itemByName(container, 'хлеб')).toBeTruthy();

    // переименование Дачи
    const dachaRow = hookAll(container, 'list-manage-row').find((el) => el.getAttribute('data-list-id') === dacha.id)!;
    fireEvent.click(dachaRow.querySelector('[data-shopping="list-rename"]') as HTMLElement);
    const renameInput = dachaRow.querySelector('[data-shopping="list-rename-input"]') as HTMLInputElement;
    fireEvent.change(renameInput, { target: { value: 'Дача и сад' } });
    fireEvent.click(dachaRow.querySelector('[data-shopping="list-rename-save"]') as HTMLElement);
    expect(readShoppingStore(localStorage).lists.find((l) => l.id === dacha.id)?.name).toBe('Дача и сад');

    // архив
    const dachaRow2 = hookAll(container, 'list-manage-row').find((el) => el.getAttribute('data-list-id') === dacha.id)!;
    fireEvent.click(dachaRow2.querySelector('[data-shopping="list-archive"]') as HTMLElement);
    expect(readShoppingStore(localStorage).lists.find((l) => l.id === dacha.id)?.archived).toBe(true);
    expect(hookAll(container, 'list-chip')).toHaveLength(1);

    // удаление в 2 шага
    const dachaRow3 = hookAll(container, 'list-manage-row').find((el) => el.getAttribute('data-list-id') === dacha.id)!;
    fireEvent.click(dachaRow3.querySelector('[data-shopping="list-delete"]') as HTMLElement);
    fireEvent.click(dachaRow3.querySelector('[data-shopping="list-delete-confirm"]') as HTMLElement);
    expect(readShoppingStore(localStorage).lists.some((l) => l.id === dacha.id)).toBe(false);
    expect(hook(container, 'notice').textContent).toContain('Список удалён');
  });

  it('шаблоны: применение встроенного (merge/replace), сохранение своего и удаление', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, '1 кг курица');

    click(container, 'open-templates');
    const weekly = container.querySelector(
      '[data-shopping="template-item"][data-template-id="builtin_weekly"]',
    ) as HTMLElement;
    expect(weekly).toBeTruthy();
    fireEvent.click(weekly.querySelector('[data-shopping="template-apply-merge"]') as HTMLElement);
    expect(hook(container, 'notice').textContent).toContain('Шаблон применён');
    expect(container.querySelector('[data-shopping="templates-panel"]')).toBeNull();
    // Курица 1 кг + 2 кг = 3 кг
    expect(itemByName(container, 'курица').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('3 кг');
    expect(items(container)).toHaveLength(17);

    // сохраняем текущий список как свой шаблон
    click(container, 'open-templates');
    fireEvent.change(hook(container, 'template-name-input'), { target: { value: 'Мой набор' } });
    click(container, 'template-save');
    const custom = readShoppingStore(localStorage).templates[0];
    expect(custom.name).toBe('Мой набор');
    expect(custom.items.length).toBe(17);
    const customEl = container.querySelector(
      `[data-shopping="template-item"][data-template-id="${custom.id}"]`,
    ) as HTMLElement;
    expect(customEl).toBeTruthy();
    expect(customEl.querySelector('[data-shopping="template-delete"]')).toBeTruthy();
    fireEvent.click(customEl.querySelector('[data-shopping="template-delete"]') as HTMLElement);
    expect(readShoppingStore(localStorage).templates).toHaveLength(0);

    // replace встроенным «Бытовая химия»
    const household = container.querySelector(
      '[data-shopping="template-item"][data-template-id="builtin_household"]',
    ) as HTMLElement;
    fireEvent.click(household.querySelector('[data-shopping="template-apply-replace"]') as HTMLElement);
    expect(items(container)).toHaveLength(9);
    expect(hookAll(container, 'group').every((g) => g.getAttribute('data-category') === 'household')).toBe(true);
  });

  it('история: очистка купленного архивирует, восстановление возвращает неотмеченным, очистка истории', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, '2 кг курица');
    addViaInput(container, 'хлеб');
    fireEvent.click(itemByName(container, 'хлеб').querySelector('[data-shopping="toggle"]') as HTMLElement);
    expect(
      items(container)
        .find((el) => el.textContent?.includes('хлеб'))
        ?.getAttribute('data-checked'),
    ).toBe('1');

    click(container, 'clear-checked');
    expect(hook(container, 'notice').textContent).toContain('убраны в историю: 1');
    expect(items(container)).toHaveLength(1);
    expect(readShoppingStore(localStorage).history).toHaveLength(1);

    click(container, 'open-history');
    expect(hookAll(container, 'history-item')).toHaveLength(1);
    const entry = hookAll(container, 'history-item')[0];
    expect(entry.textContent).toContain('хлеб');
    fireEvent.click(entry.querySelector('[data-shopping="history-restore"]') as HTMLElement);
    fireEvent.click(entry.querySelector('[data-shopping="history-restore-confirm"]') as HTMLElement);
    expect(container.querySelector('[data-shopping="history-panel"]')).toBeNull();
    expect(items(container)).toHaveLength(1);
    expect(itemByName(container, 'хлеб').getAttribute('data-checked')).toBe('0');
    expect(hook(container, 'notice').textContent).toContain('восстановлен');

    // очистка истории в 2 шага
    click(container, 'open-history');
    click(container, 'history-clear');
    click(container, 'history-clear-confirm');
    expect(readShoppingStore(localStorage).history).toHaveLength(0);
    expect(hook(container, 'history-empty').textContent).toContain('История пуста');
  });

  it('завершение списка требует подтверждения и архивирует всё', () => {
    const { container } = render(<ShoppingListPanel />);
    addViaInput(container, 'курица');
    click(container, 'complete-list');
    expect(items(container)).toHaveLength(1); // ещё не удалено — ждём подтверждения
    click(container, 'complete-confirm');
    expect(items(container)).toHaveLength(0);
    expect(hook(container, 'empty-state')).toBeTruthy();
    expect(readShoppingStore(localStorage).history[0]).toMatchObject({
      reason: 'complete',
      totalCount: 1,
    });
  });
});

describe('ShoppingListPanel — экспорт и импорт', () => {
  beforeEach(() => {
    // список с «опасным» названием для CSV-инъекции
    addShoppingItem(
      'list_default',
      { name: '=SUM(A1)', qty: 1, unit: 'шт', price: 10, category: 'other' },
      {
        storage: localStorage,
        now: 1000,
      },
    );
    addShoppingItem(
      'list_default',
      { name: 'Курица', qty: 2, unit: 'кг', price: 350, category: 'meat_fish' },
      {
        storage: localStorage,
        now: 2000,
      },
    );
    toggleShoppingItem('list_default', readShoppingStore(localStorage).lists[0].items[0].id, {
      storage: localStorage,
      now: 3000,
    });
  });

  it('экспорт: preview text/md/csv, copy/share и save со статусом', async () => {
    const { container } = render(<ShoppingListPanel />);
    click(container, 'open-export');
    const preview = hook(container, 'export-preview');
    // W2d: экспорт/копирование без эмодзи (структурные 🛒/иконки категорий/⭐ снимаются на границе панели)
    expect(preview.textContent).toContain('Мои покупки');
    expect(preview.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(preview.textContent).toContain('[ ] Курица — 2 кг · 700 ₽');
    expect(preview.textContent).toContain('[x] =SUM(A1) — 1 шт · 10 ₽');
    expect(preview.textContent).toContain('Итого: 710 ₽ · Куплено 1/2');

    fireEvent.click(container.querySelector('[data-shopping="export-format"][data-format="md"]') as HTMLElement);
    expect(hook(container, 'export-preview').textContent).toContain('# Мои покупки');
    expect(hook(container, 'export-preview').textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(hook(container, 'export-preview').textContent).toContain('- [ ] **Курица** — 2 кг · 700 ₽');

    fireEvent.click(container.querySelector('[data-shopping="export-format"][data-format="csv"]') as HTMLElement);
    const csvPreview = hook(container, 'export-preview').textContent || '';
    expect(csvPreview).toContain('Категория,Название');
    expect(csvPreview).toContain("'=SUM(A1)");
    expect(csvPreview).not.toContain('\n=SUM');

    click(container, 'export-copy');
    await waitFor(() => {
      expect(hook(container, 'export-status').textContent).toContain('Скопировано');
    });
    expect(shareMocks.copyOrShareText).toHaveBeenCalledTimes(1);
    expect(shareMocks.copyOrShareText.mock.calls[0][0]).toContain("'=SUM(A1)");

    click(container, 'export-save');
    await waitFor(() => {
      expect(hook(container, 'export-status').textContent).toContain('Сохранено');
    });
    expect(shareMocks.saveCsvApk).toHaveBeenCalledTimes(1);
    expect(shareMocks.saveCsvApk.mock.calls[0][0]).toMatch(/Мои_покупки-\d{4}-\d{2}-\d{2}\.csv/);

    fireEvent.click(container.querySelector('[data-shopping="export-format"][data-format="text"]') as HTMLElement);
    click(container, 'export-save');
    await waitFor(() => {
      expect(shareMocks.saveTextFileApk).toHaveBeenCalledTimes(1);
    });
    expect(shareMocks.saveTextFileApk.mock.calls[0][0]).toMatch(/\.txt$/);
  });

  it('импорт текста: предпросмотр с количеством/категорией и пропущенными строками, затем добавление', () => {
    const { container } = render(<ShoppingListPanel />);
    click(container, 'open-import');
    fireEvent.change(hook(container, 'import-text'), {
      target: { value: '2 кг индейка\nмолоко 1 л\n2 кг' },
    });
    const previewItems = hookAll(container, 'import-preview-item');
    expect(previewItems).toHaveLength(2);
    expect(previewItems[0].textContent).toContain('индейка');
    expect(previewItems[0].textContent).toContain('2 кг');
    expect(previewItems[0].textContent).toContain('Мясо/Рыба');
    expect(previewItems[1].textContent).toContain('молоко');
    expect(previewItems[1].textContent).toContain('1 л');
    expect(hook(container, 'import-skipped').textContent).toContain('пропущено строк: 1');

    click(container, 'import-apply');
    expect(container.querySelector('[data-shopping="import-panel"]')).toBeNull();
    expect(hook(container, 'notice').textContent).toContain('Импорт: добавлено 2');
    expect(hook(container, 'notice').textContent).toContain('пропущено 1');
    expect(items(container)).toHaveLength(4);
    const turkey = itemByName(container, 'индейка');
    expect(turkey.querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2 кг');
  });

  it('импорт из дневника питания за 7 дней', () => {
    localStorage.clear();
    const today = localIsoDate();
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: {
          meals: {
            Обед: [
              { name: 'Курица', qty: 2000, kcal: 300, p: 40, f: 10, c: 0 },
              { name: 'Гречка', qty: 500, kcal: 150, p: 5, f: 1, c: 30 },
            ],
          },
        },
      }),
    );
    const { container } = render(<ShoppingListPanel />);
    click(container, 'open-import');
    click(container, 'import-diary');
    expect(hook(container, 'notice').textContent).toContain('Из дневника питания: добавлено 2');
    expect(items(container)).toHaveLength(2);
    expect(itemByName(container, 'Курица').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('2 кг');
    expect(itemByName(container, 'Гречка').querySelector('[data-shopping="item-qty"]')?.textContent).toBe('500 г');
  });
});

describe('Локаль и вкладки Заметки ↔ Покупки', () => {
  it('EN-локаль: интерфейс списка переводится', () => {
    setLocale('en');
    const { container } = render(<ShoppingListPanel />);
    expect(hook(container, 'progress-label').textContent).toContain('0 of 0 checked');
    expect(hook(container, 'total-cost').textContent).toContain('No prices');
    expect(hook(container, 'add-item').textContent).toBe('Add');
    expect(hook(container, 'lists-manage').textContent).toBe('Lists');
    expect(hook(container, 'empty-state').textContent).toContain('The list is empty');
    fireEvent.change(hook(container, 'add-input'), { target: { value: '2 kg chicken' } });
    click(container, 'add-item');
    expect(hook(container, 'group').textContent).toContain('Meat/Fish');
    click(container, 'open-templates');
    expect(hook(container, 'templates-panel').textContent).toContain('Weekly groceries');
  });

  it('NotesScreen: по умолчанию рендерится ProfileNotesTab, вкладка «Покупки» открывает список и возвращается', () => {
    const { container } = render(<NotesScreen initialSubTab="note:n1" />);
    expect(container.querySelector('[data-screen="notes"]')).toBeTruthy();
    expect(container.querySelector('[data-notes="root"]')).toBeTruthy();
    expect(container.querySelector('[data-shopping="root"]')).toBeNull();
    expect(container.querySelector('[data-notes="tab-notes"]')?.getAttribute('aria-selected')).toBe('true');

    fireEvent.click(container.querySelector('[data-shopping="tab-shopping"]') as HTMLElement);
    expect(container.querySelector('[data-shopping="tab-shopping"]')?.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('[data-shopping="root"]')).toBeTruthy();
    expect(container.querySelector('[data-notes="root"]')).toBeNull();
    expect(container.querySelector('[data-screen="notes"]')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-notes="tab-notes"]') as HTMLElement);
    expect(container.querySelector('[data-notes="root"]')).toBeTruthy();
    expect(container.querySelector('[data-shopping="root"]')).toBeNull();
  });
});
