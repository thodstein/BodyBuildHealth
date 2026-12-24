/**
 * articles-reader-polish.test.tsx — доводка блока статей и читалки:
 *  - нижние блоки читалки (теги/навигация/похожие/дисклеймер) с полями 12px;
 *  - панель шрифта и «наверх» подняты над док-навбаром;
 *  - глобальные ⚠️/EN и FAB «+» скрыты в читалке и PDF-вьюере;
 *  - тулбар списка резервирует место под ⚠️/EN;
 *  - hero «Статей» резервирует полосу под FAB (паритет с APK §116g).
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { ArticlesScreen } from '../screens/ArticlesScreen';

const stylesCss = readFileSync('src/styles.css', 'utf8');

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

function openMarkdownReader(container: HTMLElement): HTMLElement {
  fireEvent.click(container.querySelector('.articles-hero-card') as HTMLElement);
  expect(container.querySelector('.articles-toolbar')).not.toBeNull();
  const grid = container.querySelector('.articles-grid') as HTMLElement;
  expect(grid).not.toBeNull();
  for (const child of Array.from(grid.children)) {
    const el = child as HTMLElement;
    if (el.textContent && el.textContent.includes('Открыть PDF')) continue;
    fireEvent.click(el);
    const reader = container.querySelector('.articles-reader') as HTMLElement | null;
    if (reader) return reader;
  }
  throw new Error('markdown reader did not open');
}

describe('Articles: читалка и список — финальная полировка', () => {
  it('тулбар списка резервирует место под глобальные ⚠️/EN (paddingRight: 104px)', () => {
    const { container } = render(<ArticlesScreen />);
    fireEvent.click(container.querySelector('.articles-hero-card') as HTMLElement);
    const toolbar = container.querySelector('.articles-toolbar') as HTMLElement;
    expect(toolbar).not.toBeNull();
    expect(toolbar.style.paddingRight).toBe('104px');
  });

  it('читалка: нижние блоки внутри .articles-reader-bottom с полями 0 12px', () => {
    const { container } = render(<ArticlesScreen />);
    const reader = openMarkdownReader(container);
    const bottom = reader.querySelector('.articles-reader-bottom') as HTMLElement;
    expect(bottom).not.toBeNull();
    expect(bottom.style.padding).toBe('0px 12px');
    expect(bottom.querySelector('.articles-nav')).not.toBeNull();
    expect(bottom.querySelector('.articles-related')).not.toBeNull();
    // теги и дисклеймер — тоже внутри паддированного контейнера, не во всю ширину
    expect(bottom.textContent).toContain('Материал подготовлен командой Health Engine');
  });

  it('читалка: панель шрифта и «наверх» подняты над док-навбаром (--nav-height)', () => {
    const { container } = render(<ArticlesScreen />);
    const reader = openMarkdownReader(container);
    const fontbar = reader.querySelector('.articles-fontbar') as HTMLElement;
    expect(fontbar).not.toBeNull();
    expect(fontbar.style.bottom).toContain('var(--nav-height');
    const body = reader.querySelector('.articles-reader-body') as HTMLElement;
    // jsdom не парсит calc(var(...)) в shorthands — проверяем атрибут style
    expect(body.getAttribute('style') || '').toContain('var(--nav-height');
    const topBtn = reader.querySelector('.articles-top') as HTMLElement | null;
    if (topBtn) {
      expect(topBtn.style.bottom).toContain('var(--nav-height');
      expect(topBtn.style.bottom).toContain('88px');
    }
  });

  it('читалка: дубль-пилюля времени чтения помечена .articles-reader-mini (скрывается на узких)', () => {
    const { container } = render(<ArticlesScreen />);
    const reader = openMarkdownReader(container);
    const bar = reader.querySelector('.articles-reader-bar') as HTMLElement;
    expect(bar.querySelector('.articles-reader-mini')).not.toBeNull();
  });

  it('CSS: ⚠️/EN и FAB скрываются в читалке и PDF; hero «Статей» резервирует полосу под FAB', () => {
    expect(stylesCss).toContain(".app:has(.articles-reader) main > div > div[style*='z-index: 1000']");
    expect(stylesCss).toContain(".app:has(.articles-pdf) main > div > div[style*='z-index: 1000']");
    expect(stylesCss).toContain('.app:has(.articles-reader) .native-fab-wrap');
    expect(stylesCss).toContain('.app:has(.articles-pdf) .native-fab-wrap');
    expect(stylesCss).toContain('.articles-reader-mini');
    expect(stylesCss).toMatch(/\.articles-hero\s*\{\s*padding-bottom:\s*96px !important;/);
  });
});
