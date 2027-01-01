/**
 * apk-w2d-screens.test.tsx — Slot 2 Lane A / W2d (APK-A4 / A-02):
 * самостоятельные экраны Календарь / Заметки / Журнал / Тренер / Статьи / Магазин
 * переведены на Lumen Ledger v2 (ToolScreenShell → ScreenHeader/Icon, Notes →
 * v2-рейл, Статьи → v2-ридер, Магазин → v2-витрина/корзина без hex-палитры).
 * Сторож: 0 эмодзи, 0 raw-hex, 0 JSX inline-стилей в новых/переписанных файлах;
 * CSS §127.24 без raw-hex и blur; сценарии рендера и хуки (data-*).
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';

const shareMocks = vi.hoisted(() => ({
  copyOrShareText: vi.fn(async (_text: string, _title?: string) => 'copied' as const),
}));

vi.mock('../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/apk-share')>();
  return { ...actual, copyOrShareText: shareMocks.copyOrShareText };
});

vi.mock('../screens/ProfileScreen_v2/ProfilePlannerTab', () => ({
  ProfilePlannerTab: (props: { initialAthleteId?: string; initialTask?: { date: string; id: string } | null }) => (
    <div
      data-testid="w2d-planner"
      data-athlete={props.initialAthleteId ?? ''}
      data-task={JSON.stringify(props.initialTask ?? null)}
    />
  ),
}));

vi.mock('../screens/ProfileScreen_v2/ProfileNotesTab', () => ({
  ProfileNotesTab: (props: { initialAthleteId?: string; initialNoteId?: string }) => (
    <div
      data-testid="w2d-notes-tab"
      data-athlete={props.initialAthleteId ?? ''}
      data-note={props.initialNoteId ?? ''}
    />
  ),
}));

vi.mock('../screens/ProfileScreen_v2/ProfileCoachTab', () => ({
  ProfileCoachTab: () => <div data-testid="w2d-coach-tab" />,
}));

vi.mock('../screens/ProfileScreen_v2/ProfileAthleteLogTab', () => ({
  ProfileAthleteLogTab: (props: { initialAthleteId?: string }) => (
    <div data-testid="w2d-log-tab" data-athlete={props.initialAthleteId ?? ''} />
  ),
}));

vi.mock('../screens/ShoppingListPanel', () => ({
  ShoppingListPanel: () => <div data-testid="w2d-shopping-panel" />,
}));

import { ToolScreenShell, toolScreenTone } from '../screens/ProfileScreen_v2/ToolScreenShell';
import { CalendarScreen } from '../screens/CalendarScreen';
import { NotesScreen } from '../screens/NotesScreen';
import { JournalScreen } from '../screens/JournalScreen';
import { CoachScreen } from '../screens/CoachScreen';
import { ArticlesScreen, renderMarkdown } from '../screens/ArticlesScreen';
import { MarketplaceScreen, readMarketplaceCart, marketplaceShareText } from '../screens/MarketplaceScreen';
import { resetAppPlatformCache } from '../../core/app-platform';
import { setLocale } from '../../data/interactions-labels';

const SCREENS_DIR = path.join(process.cwd(), 'src', 'ui', 'screens');
const EXT_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/;

/** Файлы, переписанные/созданные в W2d: строгий сторож (0 эмодзи/hex/JSX-inline). */
const STRICT_FILES = [
  'ProfileScreen_v2/ToolScreenShell.tsx',
  'CalendarScreen.tsx',
  'NotesScreen.tsx',
  'JournalScreen.tsx',
  'CoachScreen.tsx',
  'ArticlesScreen.tsx',
  'MarketplaceScreen.tsx',
];

/** Точечно правленные файлы с легаси-контентом: эмодзи/hex не возвращаем. */
const CLEAN_FILES = [
  'ShoppingListPanel.tsx',
  'ProfileScreen_v2/ProfilePlannerTab.tsx',
  'ProfileScreen_v2/ProfileNotesTab.tsx',
  'ProfileScreen_v2/ProfileCoachTab.tsx',
  'ProfileScreen_v2/ProfileAthleteLogTab.tsx',
];

function setNative(on: boolean): void {
  const w = window as unknown as { Capacitor?: unknown };
  if (on) w.Capacitor = { isNativePlatform: () => true };
  else delete w.Capacitor;
  resetAppPlatformCache();
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  setLocale('ru');
  setNative(false);
  shareMocks.copyOrShareText.mockClear();
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  setNative(false);
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('W2d — сторож исходников: 0 эмодзи / 0 raw-hex / 0 inline-стилей', () => {
  it.each(STRICT_FILES)('%s: нет эмодзи, raw-hex и JSX style-атрибутов', (rel) => {
    const src = fs.readFileSync(path.join(SCREENS_DIR, rel), 'utf8');
    expect(src.match(new RegExp(EXT_PICTOGRAPHIC.source, 'gu')) ?? [], rel + ': эмодзи').toEqual([]);
    expect(src.match(new RegExp(RAW_HEX.source, 'g')) ?? [], rel + ': raw-hex').toEqual([]);
    expect(src, rel + ': inline style={').not.toContain('style={');
    expect(src, rel + ': TODO/FIXME').not.toMatch(/TODO|FIXME|XXX/);
  });

  it.each(CLEAN_FILES)('%s: нет эмодзи в UI (легаси-hex глубокого контента гигантских вкладок не трогаем)', (rel) => {
    const src = fs.readFileSync(path.join(SCREENS_DIR, rel), 'utf8');
    expect(src.match(new RegExp(EXT_PICTOGRAPHIC.source, 'gu')) ?? [], rel + ': эмодзи').toEqual([]);
    if (rel === 'ShoppingListPanel.tsx') {
      // Панель покупок — точечная правка: hex-фолбэки убраны полностью.
      expect(src.match(new RegExp(RAW_HEX.source, 'g')) ?? [], rel + ': raw-hex').toEqual([]);
    }
  });

  it('MarketplaceScreen типизирован без any (cart → CartEntry[])', () => {
    const src = fs.readFileSync(path.join(SCREENS_DIR, 'MarketplaceScreen.tsx'), 'utf8');
    expect(src).not.toMatch(/:\s*any\b|\bas\s+any\b/);
    expect(src).toContain('CartEntry[]');
    expect(src).toContain("const CART_KEY = 'supportCart'");
    expect(src).toContain('generateAffiliateLink');
  });

  it('CSS §127.24 (web + APK): без raw-hex, APK-селекторы html.app-native, reduced-motion на месте', () => {
    const webCss = fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf8');
    const nativeCss = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf8');
    const webStart = webCss.indexOf('127.24.');
    const nativeStart = nativeCss.indexOf('127.24.');
    expect(webStart, 'styles.css §127.24').toBeGreaterThan(0);
    expect(nativeStart, 'styles-native.css §127.24').toBeGreaterThan(0);
    const webBlock = webCss.slice(webStart);
    const nativeBlock = nativeCss.slice(nativeStart);

    expect(webBlock).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(nativeBlock).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // Стекло — только kit (.lx-*), в слое W2d backdrop-filter не вводится.
    expect(webBlock).not.toMatch(/backdrop-filter/);
    expect(webBlock).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    for (const sel of [
      '.w2d-shell',
      '.w2d-shell__body',
      '.w2d-seg__btn',
      '.w2d-card',
      '.articles-hero',
      '.articles-rail',
      '.articles-reader',
      '.articles-fontbar',
      '.articles-md__quote--danger',
      '.market-card',
      '.market-tabs',
      '.market-cart__total',
    ]) {
      expect(webBlock, sel).toContain(sel);
    }
    for (const line of nativeBlock.split('\n')) {
      const t = line.trim();
      if (!t.endsWith('{')) continue;
      if (t.startsWith('@') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('//')) continue;
      const sel = t.slice(0, -1).trim();
      for (const part of sel
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)) {
        expect(part.startsWith('html.app-native'), `UNSCOPED ${part}`).toBe(true);
      }
    }
  });
});

describe('W2d — ToolScreenShell v2 (ScreenHeader/Icon, 44px, без inline)', () => {
  it('рендерит обложку, иконку, кнопку «Назад» 44px и data-screen; inline-стилей нет', () => {
    const onBack = vi.fn();
    const { container } = render(
      <ToolScreenShell
        title="Календарь"
        subtitle="План на неделю"
        icon="calendar"
        color="var(--info)"
        onBack={onBack}
        testId="calendar"
      >
        <div>тело</div>
      </ToolScreenShell>,
    );
    const root = container.querySelector('[data-screen="calendar"]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.className).toContain('w2d-shell');
    expect(root.getAttribute('data-tone')).toBe('info');
    expect(root.hasAttribute('style')).toBe(false);
    expect(screen.getByRole('heading', { level: 1, name: 'Календарь' }).tagName).toBe('H1');
    expect(container.querySelector('.lx-header__sub')?.textContent).toBe('План на неделю');
    expect(container.querySelector('.w2d-shell__icon [data-lx-icon="calendar"]')).not.toBeNull();
    const back = screen.getByRole('button', { name: 'Назад' });
    expect(back.className).toContain('lx-bar__back');
    expect(back.hasAttribute('style')).toBe(false);
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    for (const sel of ['.w2d-shell__head', '.w2d-shell__body', '.w2d-shell__back']) {
      expect(container.querySelector(sel)?.hasAttribute('style'), sel).toBe(false);
    }
    expect(screen.getByText('тело')).toBeTruthy();
  });

  it('без onBack кнопки «Назад» нет; тон выбирается по токену', () => {
    const { container } = render(
      <ToolScreenShell title="X" icon="file" color="var(--warn)">
        <span>body</span>
      </ToolScreenShell>,
    );
    expect(container.querySelector('.lx-bar__back')).toBeNull();
    expect(container.querySelector('.w2d-shell')?.getAttribute('data-tone')).toBe('warn');
    expect(toolScreenTone('var(--info)')).toBe('info');
    expect(toolScreenTone('var(--chart-12)')).toBe('violet');
    expect(toolScreenTone('var(--chart-11)')).toBe('cyan');
    expect(toolScreenTone('#3b82f6')).toBe('accent');
  });
});

describe('W2d — обёртки Календарь / Журнал / Тренер', () => {
  it('CalendarScreen: v2-обложка, data-screen="calendar", deep-link athlete/task', () => {
    const onBack = vi.fn();
    const { container } = render(<CalendarScreen initialSubTab="athlete:a2" onBack={onBack} />);
    expect(container.querySelector('[data-screen="calendar"]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Календарь' })).toBeTruthy();
    expect(container.querySelector('[data-testid="w2d-planner"]')?.getAttribute('data-athlete')).toBe('a2');
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('CalendarScreen/JournalScreen/CoachScreen: EN-локаль обложки', () => {
    setLocale('en');
    const cal = render(<CalendarScreen />);
    expect(within(cal.container).getByRole('heading', { level: 1, name: 'Calendar' })).toBeTruthy();
    cleanup();
    const journal = render(<JournalScreen initialSubTab="athlete:a1" />);
    expect(within(journal.container).getByRole('heading', { level: 1, name: 'Journal' })).toBeTruthy();
    expect(journal.container.querySelector('[data-testid="w2d-log-tab"]')?.getAttribute('data-athlete')).toBe('a1');
    cleanup();
    const coach = render(<CoachScreen />);
    expect(within(coach.container).getByRole('heading', { level: 1, name: 'Coach mode' })).toBeTruthy();
    expect(coach.container.querySelector('[data-screen="coach"]')).not.toBeNull();
  });

  it('CoachScreen: data-screen="coach", «Назад» вызывает onBack', () => {
    const onBack = vi.fn();
    const { container } = render(<CoachScreen onBack={onBack} />);
    expect(container.querySelector('[data-screen="coach"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="w2d-coach-tab"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-screen="coach"] button[aria-label="Назад"]') as HTMLElement);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('W2d — NotesScreen: v2-рейл вкладок с сохранёнными data-хуками', () => {
  it('role=tablist/tab + aria-selected + data-notes/data-shopping хуки', () => {
    const { container } = render(<NotesScreen initialSubTab="note:n1" />);
    expect(container.querySelector('[data-screen="notes"]')).not.toBeNull();
    const tablist = screen.getByRole('tablist', { name: 'Разделы заметок' });
    expect(tablist.className).toContain('lx-rail');
    expect(tablist.getAttribute('data-notes')).toBe('tabs');
    const notesTab = container.querySelector('[data-notes="tab-notes"]') as HTMLElement;
    const shopTab = container.querySelector('[data-shopping="tab-shopping"]') as HTMLElement;
    expect(notesTab.getAttribute('role')).toBe('tab');
    expect(notesTab.className).toContain('lx-rail__item');
    expect(notesTab.getAttribute('aria-selected')).toBe('true');
    expect(shopTab.getAttribute('role')).toBe('tab');
    expect(shopTab.getAttribute('aria-selected')).toBe('false');
    expect(notesTab.hasAttribute('style')).toBe(false);
    expect(shopTab.hasAttribute('style')).toBe(false);
    expect(screen.getByRole('heading', { level: 1, name: 'Заметки' })).toBeTruthy();
    const notesMock = container.querySelector('[data-testid="w2d-notes-tab"]') as HTMLElement;
    expect(notesMock.getAttribute('data-note')).toBe('n1');
    expect(container.querySelector('[data-testid="w2d-shopping-panel"]')).toBeNull();

    fireEvent.click(shopTab);
    expect(shopTab.getAttribute('aria-selected')).toBe('true');
    expect(notesTab.getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('heading', { level: 1, name: 'Покупки' })).toBeTruthy();
    const panel = container.querySelector('[data-shopping="screen"]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.getAttribute('role')).toBe('tabpanel');
    expect(container.querySelector('[data-testid="w2d-shopping-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="w2d-notes-tab"]')).toBeNull();

    // клавиатура: ArrowLeft возвращает на «Заметки» и переносит фокус
    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    expect(notesTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(notesTab);
    expect(container.querySelector('[data-testid="w2d-notes-tab"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="w2d-shopping-panel"]')).toBeNull();
  });

  it('EN-локаль вкладок и заголовка', () => {
    setLocale('en');
    const { container } = render(<NotesScreen />);
    expect(screen.getByRole('tablist', { name: 'Notes sections' })).toBeTruthy();
    expect(container.querySelector('[data-notes="tab-notes"]')?.textContent).toBe('Notes');
    expect(container.querySelector('[data-shopping="tab-shopping"]')?.textContent).toBe('Shopping');
    expect(screen.getByRole('heading', { level: 1, name: 'Notes' })).toBeTruthy();
  });
});

describe('W2d — ArticlesScreen: v2-ридер (SegmentedRail категорий, progress, шрифт)', () => {
  it('hero без emoji/инлайна, 3 карточки разделов', () => {
    const { container } = render(<ArticlesScreen />);
    const hero = container.querySelector('.articles-hero') as HTMLElement;
    expect(hero).not.toBeNull();
    expect(hero.hasAttribute('style')).toBe(false);
    expect(hero.textContent ?? '').not.toMatch(EXT_PICTOGRAPHIC);
    expect(container.querySelectorAll('.articles-hero-card')).toHaveLength(3);
    expect(container.querySelector('.articles-hero img')?.getAttribute('class')).toContain('articles-hero__img');
  });

  it('список: SegmentedRail категорий (role=tablist/tab, счётчики бейджем), без inline-стилей', () => {
    const { container } = render(<ArticlesScreen />);
    fireEvent.click(container.querySelector('.articles-hero-card') as HTMLElement);
    expect(container.querySelector('.articles-toolbar')?.hasAttribute('style')).toBe(false);
    expect(container.querySelector('.articles-filterbar')?.hasAttribute('style')).toBe(false);
    const rail = container.querySelector('.articles-chips [role="tablist"]') as HTMLElement;
    expect(rail).not.toBeNull();
    expect(rail.className).toContain('lx-rail');
    const tabs = Array.from(rail.querySelectorAll('[role="tab"]')) as HTMLElement[];
    expect(tabs.length).toBeGreaterThanOrEqual(6);
    const pharma = rail.querySelector('[data-tab-id="pharma"]') as HTMLElement;
    expect(pharma.getAttribute('aria-selected')).toBe('false');
    expect(pharma.querySelector('.lx-rail__badge')?.textContent).toBe('3');
    fireEvent.click(pharma);
    expect(pharma.getAttribute('aria-selected')).toBe('true');
    const cards = Array.from(container.querySelectorAll('.articles-card, .articles-featured')) as HTMLElement[];
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card.hasAttribute('style')).toBe(false);
  });

  it('читалка: progress-элемент, fontbar 44px, без inline-стилей; каллауты markdown без эмодзи', () => {
    const { container } = render(<ArticlesScreen />);
    fireEvent.click(container.querySelector('.articles-hero-card') as HTMLElement);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent?.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    const reader = container.querySelector('.articles-reader') as HTMLElement;
    expect(reader).not.toBeNull();
    expect(reader.hasAttribute('style')).toBe(false);
    const progress = container.querySelector('.articles-progress') as HTMLElement;
    expect(progress.tagName).toBe('PROGRESS');
    expect(progress.getAttribute('max')).toBe('100');
    expect(container.querySelector('.articles-fontbar')?.hasAttribute('style')).toBe(false);
    expect(container.querySelector('.articles-reader-body')?.hasAttribute('style')).toBe(false);
    expect(container.querySelector('.articles-reader-bar')?.textContent ?? '').not.toMatch(EXT_PICTOGRAPHIC);
    const plus = container.querySelector('[aria-label="Увеличить шрифт"]') as HTMLButtonElement;
    const minus = container.querySelector('[aria-label="Уменьшить шрифт"]') as HTMLButtonElement;
    expect(minus.disabled).toBe(true);
    fireEvent.click(plus);
    expect(localStorage.getItem('he_articles_font_v1')).toBe('16');
  });

  it('renderMarkdown: каллауты — классами без ⚠/💡, чеклист сохраняет ✓', () => {
    const html = renderMarkdown('> \u26A0\uFE0F Внимание\n\n> \u{1F4A1} Совет\n\n- [x] Готово\n- [ ] Нет');
    expect(html).toContain('articles-md__quote--danger');
    expect(html).toContain('articles-md__quote--tip');
    expect(html).not.toMatch(/\u26A0|\u{1F4A1}/u);
    expect(html).toContain('✓');
    expect(html).toContain('articles-md__check--done');
    expect(html).not.toMatch(RAW_HEX);
  });

  it('native: чип «Сохранённые» в SegmentedRail с aria-label', () => {
    setNative(true);
    const { container } = render(<ArticlesScreen />);
    fireEvent.click(container.querySelector('.articles-hero-card') as HTMLElement);
    const saved = screen.getByLabelText('Сохранённые статьи');
    expect(saved.getAttribute('role')).toBe('tab');
    expect(saved.getAttribute('data-tab-id')).toBe('saved');
    fireEvent.click(saved);
    expect(saved.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('.articles-empty__title')?.textContent).toBe('Пока пусто');
  });
});

describe('W2d — MarketplaceScreen: v2-витрина/корзина без hex-палитры', () => {
  it('readMarketplaceCart: битый JSON и мусор безопасны, валидные записи нормализуются', () => {
    localStorage.setItem('supportCart', '{oops');
    expect(readMarketplaceCart()).toEqual([]);
    localStorage.setItem(
      'supportCart',
      JSON.stringify([{ id: 'x' }, null, 5, { id: 'a', name: 'A', dose: '1', timing: 'утро' }]),
    );
    expect(readMarketplaceCart()).toEqual([{ id: 'a', name: 'A', dose: '1', timing: 'утро' }]);
    expect(marketplaceShareText([{ id: 'a', name: 'A', dose: '1' }])).toBe('Мой список покупок:\n• A (1)');
    expect(marketplaceShareText([{ id: 'a', name: 'A' }])).not.toMatch(EXT_PICTOGRAPHIC);
  });

  it('каталог: шапка/табы/фильтры/карточки v2, карточки без inline-стилей', () => {
    const { container } = render(<MarketplaceScreen />);
    expect(container.querySelector('.market-root')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Магазин' })).toBeTruthy();
    expect(container.querySelector('.market-head')?.hasAttribute('style')).toBe(false);
    const tabs = container.querySelectorAll('.market-tab');
    expect(tabs).toHaveLength(2);
    expect((tabs[0] as HTMLElement).getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('.market-body')).not.toBeNull();
    expect(container.querySelector('.market-filters')).not.toBeNull();
    const cards = container.querySelectorAll('.market-card');
    expect(cards.length).toBeGreaterThan(0);
    for (const card of Array.from(cards)) expect(card.hasAttribute('style')).toBe(false);
    const mech = container.querySelector('.market-mech') as HTMLElement | null;
    if (mech) {
      expect(mech.getAttribute('data-mech')).toBeTruthy();
      expect(mech.textContent ?? '').not.toMatch(EXT_PICTOGRAPHIC);
    }
  });

  it('корзина: добавление пишет supportCart, таб корзины, удаление/очистка и шаринг без эмодзи', async () => {
    const { container } = render(<MarketplaceScreen />);
    const addBtn = container.querySelector('.market-add') as HTMLButtonElement;
    expect(addBtn).not.toBeNull();
    fireEvent.click(addBtn);
    const stored = JSON.parse(localStorage.getItem('supportCart') || '[]') as Array<{ id: string; name: string }>;
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBeTruthy();

    const tabs = container.querySelectorAll('.market-tab');
    const cartTab = tabs[1] as HTMLElement;
    fireEvent.click(cartTab);
    expect(cartTab.getAttribute('aria-selected')).toBe('true');
    expect(cartTab.dataset.active).toBe('true');
    expect(container.querySelector('.market-cart__item')).not.toBeNull();
    expect(container.querySelector('.market-cart__item')?.hasAttribute('style')).toBe(false);
    expect(container.querySelector('.market-head')?.hasAttribute('style')).toBe(false);

    const share = container.querySelector('.market-share') as HTMLButtonElement;
    fireEvent.click(share);
    expect(shareMocks.copyOrShareText).toHaveBeenCalledTimes(1);
    const sharedText = shareMocks.copyOrShareText.mock.calls[0][0];
    expect(sharedText).toContain('Мой список покупок:');
    expect(sharedText).not.toMatch(EXT_PICTOGRAPHIC);
    await waitFor(() => expect(container.querySelector('.market-cart__status')?.textContent).toBeTruthy());

    fireEvent.click(container.querySelector('[aria-label="Очистить корзину"]') as HTMLElement);
    expect(JSON.parse(localStorage.getItem('supportCart') || '[]')).toEqual([]);
    expect(container.querySelector('.market-empty--cart')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Перейти в каталог/ }));
    expect(container.querySelector('.market-filters')).not.toBeNull();
  });

  it('native: поиск по каталогу фильтрует карточки; web — поиска нет', () => {
    setNative(true);
    const { container } = render(<MarketplaceScreen />);
    const input = screen.getByLabelText('Поиск по каталогу') as HTMLInputElement;
    const before = container.querySelectorAll('.market-card').length;
    expect(before).toBeGreaterThan(0);
    fireEvent.change(input, { target: { value: 'zzz-нет-такого' } });
    expect(container.querySelectorAll('.market-card').length).toBe(0);
    expect(container.querySelector('.market-empty__title')?.textContent).toBe('Ничего не найдено');
    fireEvent.change(input, { target: { value: '' } });
    expect(container.querySelectorAll('.market-card').length).toBe(before);
    cleanup();
    setNative(false);
    render(<MarketplaceScreen />);
    expect(screen.queryByLabelText('Поиск по каталогу')).toBeNull();
  });
});
