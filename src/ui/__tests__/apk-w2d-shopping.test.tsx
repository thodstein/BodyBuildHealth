/**
 * apk-w2d-shopping.test.tsx — W2d: ShoppingListPanel — экспорт без эмодзи,
 * штриховые иконки категорий вместо глифов, v2-классы шапки/сводки.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ShoppingListPanel } from '../screens/ShoppingListPanel';
import { addShoppingItem } from '../../engines/shopping-list.engine';
import { SHOPPING_CATEGORIES } from '../../engines/shopping-list.engine';

const EXT_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/;

const hook = (container: HTMLElement, name: string): HTMLElement => {
  const el = container.querySelector(`[data-shopping="${name}"]`) as HTMLElement | null;
  expect(el, `data-shopping="${name}"`).not.toBeNull();
  return el as HTMLElement;
};

function seed() {
  addShoppingItem(
    'list_default',
    { name: 'Курица', qty: 2, unit: 'кг', price: 350, category: 'meat_fish', important: true },
    { storage: localStorage, now: 1000 },
  );
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('W2d — ShoppingListPanel: гигиена эмодзи/hex и v2-классы', () => {
  it('исходник: нет эмодзи и raw-hex', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'ShoppingListPanel.tsx'), 'utf8');
    expect(src.match(new RegExp(EXT_PICTOGRAPHIC.source, 'gu')) ?? []).toEqual([]);
    expect(src.match(new RegExp(RAW_HEX.source, 'g')) ?? []).toEqual([]);
    expect(src).toContain('stripShoppingExportEmoji');
  });

  it('сводка/список v2: w2d-shop, w2d-card, категории — штриховые Icon без эмодзи', () => {
    seed();
    const { container } = render(<ShoppingListPanel />);
    expect(container.querySelector('[data-shopping="root"]')?.className).toContain('w2d-shop');
    const summary = hook(container, 'summary');
    expect(summary.className).toContain('w2d-card');
    expect(summary.textContent ?? '').not.toMatch(EXT_PICTOGRAPHIC);
    expect(hook(container, 'toolbar').className).toContain('w2d-card');
    const group = hook(container, 'group');
    expect(group.textContent ?? '').not.toMatch(EXT_PICTOGRAPHIC);
    expect(group.querySelector('[data-lx-icon]')).not.toBeNull();
    // выбор категории в добавлении — все категории с иконками kit, не глифами
    const catButtons = Array.from(
      container.querySelectorAll('[data-shopping="add-category"][data-category]:not([data-category="auto"])'),
    ) as HTMLElement[];
    expect(catButtons.length).toBe(SHOPPING_CATEGORIES.length);
    for (const btn of catButtons) {
      expect(btn.querySelector('[data-lx-icon]'), btn.textContent ?? '').not.toBeNull();
      expect(btn.textContent ?? '', btn.textContent ?? '').not.toMatch(EXT_PICTOGRAPHIC);
    }
  });

  it('экспорт text/md: превью и копирование без эмодзи (структурные глифы движка сняты)', () => {
    seed();
    const { container } = render(<ShoppingListPanel />);
    fireEvent.click(hook(container, 'open-export'));
    const preview = hook(container, 'export-preview');
    expect(preview.textContent).toContain('Мои покупки');
    expect(preview.textContent).not.toMatch(EXT_PICTOGRAPHIC);
    expect(preview.textContent).toContain('[ ] Курица — 2 кг · 700 ₽ · важно');

    fireEvent.click(container.querySelector('[data-shopping="export-format"][data-format="md"]') as HTMLElement);
    const md = hook(container, 'export-preview');
    expect(md.textContent).toContain('# Мои покупки');
    expect(md.textContent).toContain('Мясо/Рыба');
    expect(md.textContent).not.toMatch(EXT_PICTOGRAPHIC);
    expect(md.textContent).not.toContain('\u2B50');
  });
});
