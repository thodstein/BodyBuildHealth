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

const cssRule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(stylesCss);
  return m ? m[1] : '';
};

describe('Articles: читалка и список — финальная полировка (v2, без inline-стилей)', () => {
  it('тулбар списка v2: кнопка «Назад к категориям» 44px и счётчик, стили — в CSS (§127.24)', () => {
    const { container } = render(<ArticlesScreen />);
    fireEvent.click(container.querySelector('.articles-hero-card') as HTMLElement);
    const toolbar = container.querySelector('.articles-toolbar') as HTMLElement;
    expect(toolbar).not.toBeNull();
    // v2: глобальные Sync/EN живут в AppBar оболочки, резерв 104px больше не нужен
    expect(toolbar.hasAttribute('style')).toBe(false);
    const back = toolbar.querySelector('button') as HTMLElement;
    expect(back.getAttribute('aria-label')).toBe('Назад к категориям');
    expect(back.className).toContain('lx-btn');
    expect(cssRule('.articles-toolbar')).toMatch(/min-height:\s*56px/);
  });

  it('читалка: нижние блоки внутри .articles-reader-bottom с полями 0 12px (CSS)', () => {
    const { container } = render(<ArticlesScreen />);
    const reader = openMarkdownReader(container);
    const bottom = reader.querySelector('.articles-reader-bottom') as HTMLElement;
    expect(bottom).not.toBeNull();
    expect(bottom.hasAttribute('style')).toBe(false);
    expect(cssRule('.articles-reader-bottom')).toMatch(/padding:\s*0 12px/);
    expect(bottom.querySelector('.articles-nav')).not.toBeNull();
    expect(bottom.querySelector('.articles-related')).not.toBeNull();
    // теги и дисклеймер — тоже внутри паддированного контейнера, не во всю ширину
    expect(bottom.textContent).toContain('Материал подготовлен командой Health Engine');
  });

  it('читалка: панель шрифта и «наверх» подняты над док-навбаром (--nav-height в CSS)', () => {
    const { container } = render(<ArticlesScreen />);
    const reader = openMarkdownReader(container);
    const fontbar = reader.querySelector('.articles-fontbar') as HTMLElement;
    expect(fontbar).not.toBeNull();
    expect(fontbar.hasAttribute('style')).toBe(false);
    expect(cssRule('.articles-fontbar')).toMatch(/bottom:\s*calc\(var\(--nav-height[^)]*\)\s*\+\s*28px\s*\+\s*16px\)/);
    expect(cssRule('.articles-reader-body')).toMatch(/padding:[^;]*var\(--nav-height/);
    expect(cssRule('.articles-top')).toMatch(/bottom:\s*calc\(var\(--nav-height[^)]*\)\s*\+\s*28px\s*\+\s*88px\)/);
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
