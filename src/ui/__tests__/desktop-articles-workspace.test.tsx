/**
 * desktop-articles-workspace.test.tsx — desktop-раскладка «Статьи» (W5-43):
 * 2-pane библиотека + читалка 72ch, поиск/фильтры/сохранённые, прочитано +
 * недавние, A−/A+ (персист `he_desktop_article_font_v1`), «Классический вид»
 * с legacy-children, EN-хром без кириллицы, клавиатура listbox и TOC-якоря.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { ARTICLES_MANIFEST, getSortedArticles } from '../../data/articles-manifest';
import {
  extractArticleToc,
  loadReadIds,
  loadRecentArticleIds,
  loadSavedArticles,
  pushRecentArticleId,
  toggleSavedArticle,
} from '../screens/ArticlesScreen';
import DefaultWorkspace, { DesktopArticlesWorkspace } from '../desktop/screens/DesktopArticlesWorkspace';

const CYRILLIC = /[А-Яа-яЁё]/;
const FONT_KEY = 'he_desktop_article_font_v1';

function renderWorkspace(children: React.ReactNode = <div data-testid="legacy">legacy ArticlesScreen</div>) {
  return render(
    <DesktopArticlesWorkspace onBackHub={() => {}} actions={<button type="button">action</button>}>
      {children}
    </DesktopArticlesWorkspace>,
  );
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* localStorage недоступен */
  }
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* localStorage недоступен */
  }
});

describe('DesktopArticlesWorkspace — 2-pane библиотека + читалка', () => {
  it('1. по умолчанию 2-pane (data-desktop-layout="articles"), legacy children не в DOM', () => {
    const { container } = renderWorkspace();
    expect(DefaultWorkspace).toBe(DesktopArticlesWorkspace);
    expect(container.querySelector('[data-desktop-shell="articles"]')).not.toBeNull();
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Статьи');
    expect(container.querySelector('[data-desktop-layout="articles"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="legacy"]')).toBeNull();
    expect(screen.queryByText('legacy ArticlesScreen')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Библиотека статей' })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Читалка' })).toBeInTheDocument();
    expect(screen.getByRole('listbox', { name: 'Список статей' })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(ARTICLES_MANIFEST.length);
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('action');
  });

  it('2. первая статья выбрана и её markdown отрендерен в читалке; TOC-якоря совпадают с заголовками; прогрессбар', () => {
    const first = getSortedArticles()[0];
    const { container } = renderWorkspace();
    const reader = container.querySelector('.d-articles-reader') as HTMLElement;
    expect(reader.querySelector('h1.d-articles-title')?.textContent).toBe(first.title);
    expect(reader.textContent).toContain('фокальный сегментарный гломерулосклероз');
    expect(reader.textContent).toContain(first.description);
    expect(reader.textContent).toContain('мин чтения');

    const options = screen.getAllByRole('option');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[0].getAttribute('data-article-id')).toBe(first.id);

    const toc = extractArticleToc(first.content ?? '');
    expect(toc.length).toBeGreaterThan(0);
    for (const item of toc) {
      expect(document.getElementById(item.id), item.id).not.toBeNull();
    }
    const heading = document.getElementById(toc[0].id) as HTMLElement;
    const scrollSpy = vi.fn();
    Object.defineProperty(heading, 'scrollIntoView', { value: scrollSpy, configurable: true });
    const tocButton = screen.getByRole('button', { name: toc[0].title });
    fireEvent.click(tocButton);
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

    const bar = screen.getByRole('progressbar', { name: 'Прогресс чтения' });
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
  });

  it('3. поиск фильтрует по названию/категории, пустое состояние и сброс фильтров', () => {
    renderWorkspace();
    const searchBox = screen.getByRole('searchbox', { name: 'Поиск по статьям' });

    fireEvent.change(searchBox, { target: { value: 'тренболон' } });
    let options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain('Как Тренболон влияет на почки');
    expect(screen.getByRole('status').textContent).toContain('Статей: 1');

    fireEvent.change(searchBox, { target: { value: 'pharma' } });
    expect(screen.getAllByRole('option')).toHaveLength(
      ARTICLES_MANIFEST.filter((article) => article.category === 'pharma').length,
    );

    fireEvent.change(searchBox, { target: { value: 'нет-такой-статьи' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Статьи не найдены')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(screen.getAllByRole('option')).toHaveLength(ARTICLES_MANIFEST.length);
    expect((searchBox as HTMLInputElement).value).toBe('');
  });

  it('4. фильтр «Сохранённые» работает после toggleSavedArticle; «Сохранить» переключает aria-pressed', () => {
    const all = getSortedArticles();
    const target = all[2];
    toggleSavedArticle(target.id);
    renderWorkspace();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранённые' }));
    let options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0].getAttribute('data-article-id')).toBe(target.id);
    expect(options[0].textContent).toContain(target.title);
    expect(options[0].querySelector('.d-articles-row-star')).not.toBeNull();

    const saveButton = screen.getByRole('button', { name: /Сохранить/ });
    expect(saveButton.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(saveButton);
    expect(saveButton.getAttribute('aria-pressed')).toBe('true');
    expect(saveButton.textContent).toContain('В избранном');
    expect(loadSavedArticles()).toEqual(expect.arrayContaining([all[0].id]));
    options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options.map((el) => el.getAttribute('data-article-id'))).toEqual([all[0].id, target.id]);
  });

  it('5. пустые «Сохранённые» показывают пустое состояние, сброс возвращает список', () => {
    renderWorkspace();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранённые' }));
    expect(screen.getByText('Пока пусто')).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(screen.getAllByRole('option')).toHaveLength(ARTICLES_MANIFEST.length);
  });

  it('6. клик по статье помечает прочитанной, пишет recent и меняет читалку', () => {
    const all = getSortedArticles();
    const first = all[0];
    const target = all[3];
    const { container } = renderWorkspace();
    expect(loadReadIds()).toContain(first.id);
    expect(loadRecentArticleIds()[0]).toBe(first.id);

    const targetOption = container.querySelector(`[data-article-id="${target.id}"]`) as HTMLElement;
    fireEvent.click(targetOption);
    expect(loadReadIds()).toContain(target.id);
    expect(loadReadIds()[0]).toBe(target.id);
    expect(loadRecentArticleIds()[0]).toBe(target.id);
    expect(container.querySelector('h1.d-articles-title')?.textContent).toBe(target.title);
    expect(container.querySelector(`[data-article-id="${target.id}"]`)?.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector(`[data-article-id="${first.id}"]`)?.getAttribute('aria-selected')).toBe('false');
    expect(container.querySelector(`[data-article-id="${target.id}"] .d-articles-row-read`)).not.toBeNull();
  });

  it('7. стартовая статья — последняя из недавних (loadLastArticleId), иначе первая', () => {
    const all = getSortedArticles();
    const recentPick = all[4];
    pushRecentArticleId(recentPick.id);
    const firstRender = renderWorkspace();
    expect(firstRender.container.querySelector('h1.d-articles-title')?.textContent).toBe(recentPick.title);
    expect(
      firstRender.container.querySelector(`[data-article-id="${recentPick.id}"]`)?.getAttribute('aria-selected'),
    ).toBe('true');
    firstRender.unmount();
    localStorage.clear();

    const secondRender = renderWorkspace();
    expect(secondRender.container.querySelector('h1.d-articles-title')?.textContent).toBe(all[0].title);
  });

  it('8. A+ / A− меняют размер шрифта 14–22px и пишут персист; битые значения → 16', () => {
    const { container, unmount } = renderWorkspace();
    const scroll = container.querySelector('.d-articles-reader-scroll') as HTMLElement;
    const plus = screen.getByRole('button', { name: 'Увеличить шрифт' });
    const minus = screen.getByRole('button', { name: 'Уменьшить шрифт' });
    expect(scroll.getAttribute('data-font-size')).toBe('16');
    expect(scroll.style.getPropertyValue('--d-article-font-size')).toBe('16px');
    expect(screen.getByText('16px')).toBeInTheDocument();

    fireEvent.click(plus);
    expect(scroll.getAttribute('data-font-size')).toBe('18');
    expect(scroll.style.getPropertyValue('--d-article-font-size')).toBe('18px');
    expect(localStorage.getItem(FONT_KEY)).toBe('18');

    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(scroll.getAttribute('data-font-size')).toBe('22');
    expect(plus.hasAttribute('disabled')).toBe(true);
    expect(localStorage.getItem(FONT_KEY)).toBe('22');
    unmount();

    localStorage.clear();
    localStorage.setItem(FONT_KEY, '999');
    const invalidRender = renderWorkspace();
    expect(invalidRender.container.querySelector('.d-articles-reader-scroll')?.getAttribute('data-font-size')).toBe(
      '16',
    );
    invalidRender.unmount();

    localStorage.setItem(FONT_KEY, 'не-число');
    const garbageRender = renderWorkspace();
    expect(garbageRender.container.querySelector('.d-articles-reader-scroll')?.getAttribute('data-font-size')).toBe(
      '16',
    );
    garbageRender.unmount();

    localStorage.setItem(FONT_KEY, '20');
    const storedRender = renderWorkspace();
    const storedPlus = screen.getByRole('button', { name: 'Увеличить шрифт' });
    expect(storedRender.container.querySelector('.d-articles-reader-scroll')?.getAttribute('data-font-size')).toBe(
      '20',
    );
    fireEvent.click(storedPlus);
    expect(localStorage.getItem(FONT_KEY)).toBe('22');
    expect(storedPlus.hasAttribute('disabled')).toBe(true);
    const storedMinus = screen.getByRole('button', { name: 'Уменьшить шрифт' });
    fireEvent.click(storedMinus);
    expect(localStorage.getItem(FONT_KEY)).toBe('20');
  });

  it('9. «Классический вид» (data-desktop-classic-toggle) рендерит children и убирает нативную раскладку', () => {
    const { container } = renderWorkspace(<div data-testid="legacy">legacy ArticlesScreen</div>);
    expect(container.querySelector('[data-testid="legacy"]')).toBeNull();
    const toggle = container.querySelector('[data-desktop-classic-toggle]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.textContent).toBe('Классический вид');

    fireEvent.click(toggle);
    expect(container.querySelector('[data-desktop-layout="classic"]')).not.toBeNull();
    expect(container.querySelector('[data-desktop-layout="articles"]')).toBeNull();
    expect(screen.getByTestId('legacy').textContent).toBe('legacy ArticlesScreen');
    expect(screen.queryByRole('searchbox')).toBeNull();
    const classicToggle = container.querySelector('[data-desktop-classic-toggle]') as HTMLElement;
    expect(classicToggle.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(classicToggle);
    expect(container.querySelector('[data-desktop-layout="articles"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="legacy"]')).toBeNull();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
  });

  it('10. клавиатура listbox: ↑↓ / Home / End / Enter двигают активную опцию и открывают статью', () => {
    const all = getSortedArticles();
    const { container } = renderWorkspace();
    const listbox = screen.getByRole('listbox', { name: 'Список статей' });
    const optionId = (id: string) => container.querySelector(`[data-article-id="${id}"]`)?.getAttribute('id') ?? null;

    expect(listbox.getAttribute('aria-activedescendant')).toBe(optionId(all[0].id));
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    expect(listbox.getAttribute('aria-activedescendant')).toBe(optionId(all[1].id));
    fireEvent.keyDown(listbox, { key: 'End' });
    expect(listbox.getAttribute('aria-activedescendant')).toBe(optionId(all[all.length - 1].id));
    fireEvent.keyDown(listbox, { key: 'Home' });
    expect(listbox.getAttribute('aria-activedescendant')).toBe(optionId(all[0].id));
    fireEvent.keyDown(listbox, { key: 'ArrowUp' });
    expect(listbox.getAttribute('aria-activedescendant')).toBe(optionId(all[0].id));

    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    fireEvent.keyDown(listbox, { key: 'Enter' });
    expect(container.querySelector('h1.d-articles-title')?.textContent).toBe(all[1].title);
    expect(container.querySelector(`[data-article-id="${all[1].id}"]`)?.getAttribute('aria-selected')).toBe('true');
  });

  it('11. сортировка «Новые/Старые» и фильтр «Новые» (3 свежих) + категорийный чип', () => {
    const all = getSortedArticles();
    const { container } = renderWorkspace();
    const sortButton = container.querySelector('[data-articles-sort]') as HTMLElement;
    expect(sortButton.textContent).toContain('Новые');

    fireEvent.click(sortButton);
    expect(sortButton.textContent).toContain('Старые');
    expect(screen.getAllByRole('option')[0].getAttribute('data-article-id')).toBe(all[all.length - 1].id);

    fireEvent.click(sortButton);
    fireEvent.click(screen.getByRole('button', { name: 'Новые' }));
    const fresh = screen.getAllByRole('option');
    expect(fresh).toHaveLength(3);
    expect(fresh[0].getAttribute('data-article-id')).toBe(all[0].id);

    fireEvent.click(container.querySelector('[data-articles-filter="category:labs"]') as HTMLElement);
    const labs = screen.getAllByRole('option');
    expect(labs).toHaveLength(ARTICLES_MANIFEST.filter((article) => article.category === 'labs').length);
  });

  it('12. «← Библиотека» на узких экранах переключает панель и фокусирует поиск', () => {
    const { container } = renderWorkspace();
    const root = container.querySelector('.d-articles') as HTMLElement;
    expect(root.getAttribute('data-mobile-pane')).toBe('reader');

    fireEvent.click(screen.getByRole('button', { name: /Библиотека/ }));
    expect(root.getAttribute('data-mobile-pane')).toBe('library');
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Поиск по статьям' }));

    const all = getSortedArticles();
    fireEvent.click(container.querySelector(`[data-article-id="${all[2].id}"]`) as HTMLElement);
    expect(root.getAttribute('data-mobile-pane')).toBe('reader');
  });

  it('13. прогресс чтения следует за прокруткой читалки; «Предыдущая/Следующая» листают отсортированный список', () => {
    const all = getSortedArticles();
    const { container } = renderWorkspace();
    const scroll = container.querySelector('.d-articles-reader-scroll') as HTMLElement;
    Object.defineProperty(scroll, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 500 });
    scroll.scrollTop = 250;
    fireEvent.scroll(scroll);
    const bar = screen.getByRole('progressbar', { name: 'Прогресс чтения' });
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(bar.querySelector('.d-articles-progress-fill')?.getAttribute('style')).toContain('width: 50%');

    const prev = screen.getByRole('button', { name: 'Предыдущая статья' }) as HTMLButtonElement;
    const next = screen.getByRole('button', { name: 'Следующая статья' }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(container.querySelector('h1.d-articles-title')?.textContent).toBe(all[1].title);
    expect(container.querySelector(`[data-article-id="${all[1].id}"]`)?.getAttribute('aria-selected')).toBe('true');
    expect((screen.getByRole('button', { name: 'Предыдущая статья' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Предыдущая статья' }));
    expect(container.querySelector('h1.d-articles-title')?.textContent).toBe(all[0].title);
    expect(scroll.scrollTop).toBe(0);
  });

  it('14. EN-режим: хром, подписи, aria-label и пустое состояние без кириллицы', () => {
    setLocale('en');
    const { container } = renderWorkspace();
    const noCyr = (label: string, text: string | null | undefined) => {
      expect(CYRILLIC.test(text ?? ''), `${label}: ${text ?? ''}`).toBe(false);
    };

    noCyr('screen bar', container.querySelector('.d-screen-bar')?.textContent);
    const search = screen.getByRole('searchbox', { name: 'Search articles' });
    noCyr('search placeholder', search.getAttribute('placeholder'));
    noCyr('library aria', screen.getByRole('complementary', { name: 'Article library' }).getAttribute('aria-label'));
    noCyr('library title', container.querySelector('.d-articles-lib-title')?.textContent);

    const chips = Array.from(container.querySelectorAll('.d-articles-chip')).map((el) => el.textContent ?? '');
    expect(chips.slice(0, 4)).toEqual(['All', 'New', 'Recommended', 'Saved']);
    for (const chip of chips) noCyr('chip', chip);

    noCyr('sort', container.querySelector('[data-articles-sort]')?.textContent);
    noCyr('classic toggle', container.querySelector('[data-desktop-classic-toggle]')?.textContent);
    noCyr('back', container.querySelector('.d-articles-back')?.textContent);
    noCyr('font value', container.querySelector('.d-articles-font-value')?.textContent);
    for (const btn of Array.from(container.querySelectorAll('.d-articles-font-btn'))) {
      noCyr('font aria', btn.getAttribute('aria-label'));
    }
    noCyr('save', container.querySelector('.d-articles-save')?.textContent);
    noCyr('progress aria', container.querySelector('[role="progressbar"]')?.getAttribute('aria-label'));
    noCyr('listbox aria', container.querySelector('[role="listbox"]')?.getAttribute('aria-label'));
    noCyr('reader aria', container.querySelector('main.d-articles-reader')?.getAttribute('aria-label'));
    noCyr('toc aria', container.querySelector('.d-articles-toc')?.getAttribute('aria-label'));
    noCyr('toc title', container.querySelector('.d-articles-toc-title')?.textContent);
    noCyr('disclaimer', container.querySelector('.d-articles-note')?.textContent);
    for (const btn of Array.from(container.querySelectorAll('.d-articles-nav-btn'))) {
      noCyr('nav text', btn.textContent);
      noCyr('nav aria', btn.getAttribute('aria-label'));
    }

    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    noCyr('saved empty title', container.querySelector('.d-empty2-title')?.textContent);
    noCyr('saved empty text', container.querySelector('.d-empty2-text')?.textContent);
    noCyr('saved empty action', container.querySelector('.d-empty2-action button')?.textContent);

    fireEvent.change(search, { target: { value: 'zzzz-no-match' } });
    noCyr('empty title', container.querySelector('.d-empty2-title')?.textContent);
    noCyr('empty action', container.querySelector('.d-empty2-action button')?.textContent);
  });
});
