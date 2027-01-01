/**
 * DesktopArticlesWorkspace.tsx — desktop-раскладка «Статьи» (W5-43/W5-44):
 * библиотека 360px (поиск, чипы-фильтры, сортировка, виртуализированный
 * список-listbox) + читалка 72ch (TOC с якорями, прогресс чтения, A−/A+,
 * закладка, навигация «Предыдущая/Следующая»). Контент читается через
 * экспорты `ArticlesScreen` (`renderMarkdown`, `extractArticleToc`, стор
 * прочитанного/сохранённого/недавнего). Legacy-экран (`children`) монтируется
 * только в «Классическом виде» (`data-desktop-classic-toggle`); пока активна
 * нативная раскладка, `children` не в DOM.
 *
 * Данные статей — из `ARTICLES_MANIFEST`: категории берутся уникальными
 * значениями `entry.category` (без собственных словарей), подписи хрома —
 * RU/EN через `useLocale()`/`pick()`.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopIcon } from '../DesktopIcons';
import { useVirtualWindow } from '../virtual-window';
import { pick, useLocale } from '../../../data/interactions-labels';
import { ARTICLES_MANIFEST, getSortedArticles, type ArticleManifestEntry } from '../../../data/articles-manifest';
import {
  extractArticleToc,
  foldSearch,
  loadLastArticleId,
  loadReadIds,
  loadRecentArticleIds,
  loadSavedArticles,
  markReadId,
  normQuery,
  pushRecentArticleId,
  rankRecommended,
  renderMarkdown,
  stripDuplicateTitle,
  toggleSavedArticle,
} from '../../screens/ArticlesScreen';
import './DesktopArticlesWorkspace.css';

export type DesktopArticlesWorkspaceProps = DesktopScreenWrapperProps;

/** Высота строки списка библиотеки (px) — контракт с `useVirtualWindow`. */
const ROW_HEIGHT = 76;
/** Виртуализация включается только длиннее порога (статей в манифесте мало). */
const VIRTUAL_THRESHOLD = 60;

const FONT_KEY = 'he_desktop_article_font_v1';
const FONT_MIN = 14;
const FONT_MAX = 22;
const FONT_STEP = 2;
const FONT_DEFAULT = 16;

const FILTER_ALL = 'all';
const FILTER_NEW = 'new';
const FILTER_RECOMMENDED = 'recommended';
const FILTER_SAVED = 'saved';
const CATEGORY_PREFIX = 'category:';

/** Уникальные категории манифеста в порядке появления — без выдуманных значений. */
const ARTICLE_CATEGORIES: string[] = (() => {
  const seen: string[] = [];
  for (const article of ARTICLES_MANIFEST) {
    if (!seen.includes(article.category)) seen.push(article.category);
  }
  return seen;
})();

/** Размер шрифта читалки 14–22px из localStorage; битые значения → 16. */
function loadArticleFontSize(): number {
  try {
    const raw = localStorage.getItem(FONT_KEY);
    if (raw === null) return FONT_DEFAULT;
    const trimmed = raw.trim();
    if (!/^\d{1,3}$/.test(trimmed)) return FONT_DEFAULT;
    const value = Number.parseInt(trimmed, 10);
    return value >= FONT_MIN && value <= FONT_MAX ? value : FONT_DEFAULT;
  } catch {
    return FONT_DEFAULT;
  }
}

/** Время чтения: ~200 слов/мин, минимум 1 минута. */
function estimateReadMinutes(markdown: string): number {
  const words = (markdown || '').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** DOM-id строки-опции (безопасный для `aria-activedescendant`). */
function optionDomId(articleId: string): string {
  return `d-articles-opt-${articleId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

/** Стартовая статья: последняя из недавних (если ещё есть в манифесте), иначе первая. */
function initialArticleId(): string {
  const last = loadLastArticleId();
  const all = getSortedArticles();
  if (last && all.some((article) => article.id === last)) return last;
  return all[0]?.id ?? '';
}

export const DesktopArticlesWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => {
  const locale = useLocale();

  const [classic, setClassic] = useState(false);
  const [filter, setFilter] = useState<string>(FILTER_ALL);
  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [saved, setSaved] = useState<string[]>(() => loadSavedArticles());
  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds());
  const [recent, setRecent] = useState<string[]>(() => loadRecentArticleIds());
  const [selectedId, setSelectedId] = useState<string>(() => initialArticleId());
  const [activeIndex, setActiveIndex] = useState(0);
  const [mobilePane, setMobilePane] = useState<'library' | 'reader'>('reader');
  const [fontSize, setFontSize] = useState<number>(() => loadArticleFontSize());
  const [progress, setProgress] = useState(0);

  const readerScrollRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const articles = useMemo<ArticleManifestEntry[]>(() => {
    const base = getSortedArticles();
    let list: ArticleManifestEntry[];
    if (filter === FILTER_NEW) {
      list = base.slice(0, 3);
    } else if (filter === FILTER_RECOMMENDED) {
      list = rankRecommended(base, recent);
    } else if (filter === FILTER_SAVED) {
      list = base.filter((article) => saved.includes(article.id));
    } else if (filter.startsWith(CATEGORY_PREFIX)) {
      const category = filter.slice(CATEGORY_PREFIX.length);
      list = base.filter((article) => article.category === category);
    } else {
      list = base;
    }
    const query = normQuery(search);
    if (query) {
      list = list.filter(
        (article) =>
          foldSearch(article.title).includes(query) ||
          foldSearch(article.description).includes(query) ||
          foldSearch(article.category).includes(query),
      );
    }
    if (sortDir === 'asc') list = [...list].reverse();
    return list;
  }, [filter, search, saved, recent, sortDir]);

  const {
    scrollRef,
    onScroll,
    range,
    active: virtualActive,
  } = useVirtualWindow({
    count: articles.length,
    rowHeight: ROW_HEIGHT,
    threshold: VIRTUAL_THRESHOLD,
  });

  const selectedArticle = useMemo<ArticleManifestEntry | null>(
    () => ARTICLES_MANIFEST.find((article) => article.id === selectedId) ?? null,
    [selectedId],
  );
  const selectedContent = selectedArticle?.content ?? '';
  const selectedIsPdf = selectedArticle?.content_type === 'pdf';
  const readMinutes = useMemo(() => estimateReadMinutes(selectedContent), [selectedContent]);
  const toc = useMemo(() => extractArticleToc(selectedContent), [selectedContent]);

  // Открытие статьи: прочитано + недавние (персист через экспорты ArticlesScreen).
  useEffect(() => {
    if (!selectedId) return;
    const readNow = loadReadIds();
    if (!readNow.includes(selectedId)) setReadIds(markReadId(selectedId, readNow));
    const recentNow = loadRecentArticleIds();
    if (recentNow[0] !== selectedId) setRecent(pushRecentArticleId(selectedId, recentNow));
  }, [selectedId]);

  // Новая статья — прогресс с нуля и скролл читалки наверх.
  useEffect(() => {
    setProgress(0);
    const el = readerScrollRef.current;
    if (el) el.scrollTop = 0;
  }, [selectedId]);

  // Курсор клавиатуры следует за выбранной статьёй в текущем списке.
  useEffect(() => {
    const index = articles.findIndex((article) => article.id === selectedId);
    setActiveIndex(index >= 0 ? index : 0);
  }, [articles, selectedId]);

  const selectArticle = useCallback((id: string) => {
    setSelectedId(id);
    setMobilePane('reader');
  }, []);

  const focusActiveOption = useCallback(
    (index: number) => {
      const el = scrollRef.current;
      if (!el) return;
      const viewport = el.clientHeight || 600;
      const rowTop = index * ROW_HEIGHT;
      let nextTop = el.scrollTop;
      if (rowTop < el.scrollTop) nextTop = rowTop;
      else if (rowTop + ROW_HEIGHT > el.scrollTop + viewport) nextTop = rowTop + ROW_HEIGHT - viewport;
      if (nextTop === el.scrollTop) return;
      el.scrollTop = Math.max(0, nextTop);
      onScroll({ currentTarget: el });
    },
    [onScroll, scrollRef],
  );

  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (articles.length === 0) return;
    const current = activeIndex >= 0 && activeIndex < articles.length ? activeIndex : 0;
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = articles[current];
      if (item) selectArticle(item.id);
      return;
    }
    let next = current;
    if (event.key === 'ArrowDown') next = Math.min(articles.length - 1, current + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, current - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = articles.length - 1;
    else return;
    event.preventDefault();
    setActiveIndex(next);
    focusActiveOption(next);
  };

  const onReaderScroll = () => {
    const el = readerScrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (el.scrollTop / max) * 100)) : 0;
    setProgress((prev) => (Math.abs(prev - pct) < 0.5 ? prev : pct));
  };

  const scrollToHeading = (id: string) => {
    const root = readerScrollRef.current;
    if (!root) return;
    let target: HTMLElement | null = null;
    for (const heading of Array.from(root.querySelectorAll<HTMLElement>('h3[id]'))) {
      if (heading.id === id) {
        target = heading;
        break;
      }
    }
    if (!target) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    } else {
      root.scrollTop = target.offsetTop;
    }
  };

  const changeFont = (delta: number) => {
    const next = Math.min(FONT_MAX, Math.max(FONT_MIN, fontSize + delta));
    if (next === fontSize) return;
    setFontSize(next);
    try {
      localStorage.setItem(FONT_KEY, String(next));
    } catch {
      /* quota — размер остаётся только в сессии */
    }
  };

  const toggleSaved = (id: string) => {
    setSaved(toggleSavedArticle(id));
  };

  const resetFilters = () => {
    setFilter(FILTER_ALL);
    setSearch('');
  };

  const backToLibrary = () => {
    setMobilePane('library');
    searchRef.current?.focus();
  };

  const activeArticle = articles[activeIndex];
  const activeOptionId =
    activeArticle && activeIndex >= range.start && activeIndex < range.end ? optionDomId(activeArticle.id) : undefined;

  const filterChips: { key: string; label: string }[] = [
    { key: FILTER_ALL, label: pick(locale, 'Все', 'All') },
    { key: FILTER_NEW, label: pick(locale, 'Новые', 'New') },
    { key: FILTER_RECOMMENDED, label: pick(locale, 'Рекомендуемые', 'Recommended') },
    { key: FILTER_SAVED, label: pick(locale, 'Сохранённые', 'Saved') },
    ...ARTICLE_CATEGORIES.map((category) => ({ key: CATEGORY_PREFIX + category, label: category })),
  ];

  const navList = useMemo(() => {
    if (articles.some((article) => article.id === selectedId)) return articles;
    const all = getSortedArticles();
    return sortDir === 'asc' ? [...all].reverse() : all;
  }, [articles, selectedId, sortDir]);
  const navIndex = navList.findIndex((article) => article.id === selectedId);
  const prevArticle = navIndex > 0 ? navList[navIndex - 1] : null;
  const nextArticle = navIndex >= 0 && navIndex < navList.length - 1 ? navList[navIndex + 1] : null;

  const savedEmpty = filter === FILTER_SAVED && !search.trim();
  const emptyTitle = savedEmpty
    ? pick(locale, 'Пока пусто', 'Nothing saved yet')
    : pick(locale, 'Статьи не найдены', 'No articles found');
  const emptyDescription = savedEmpty
    ? pick(
        locale,
        'Нажмите «Сохранить» в читалке — статья появится здесь.',
        'Press Save in the reader to keep an article here.',
      )
    : pick(locale, 'Измените запрос или сбросьте фильтры.', 'Change the query or reset the filters.');

  const isSaved = selectedArticle ? saved.includes(selectedArticle.id) : false;
  const classicToggleLabel = pick(locale, 'Классический вид', 'Classic view');

  if (classic) {
    return (
      <DesktopScreenShell
        section="articles"
        titleRu="Статьи"
        titleEn="Articles"
        onBackHub={onBackHub}
        actions={actions}
      >
        <div className="d-articles d-articles--classic" data-desktop-layout="classic">
          <div className="d-articles-classic-bar">
            <button
              type="button"
              className="d-articles-btn d-articles-classic-toggle"
              data-desktop-classic-toggle
              aria-pressed={true}
              onClick={() => setClassic(false)}
            >
              {classicToggleLabel}
            </button>
          </div>
          <div className="d-articles-classic-body">{children}</div>
        </div>
      </DesktopScreenShell>
    );
  }

  return (
    <DesktopScreenShell section="articles" titleRu="Статьи" titleEn="Articles" onBackHub={onBackHub} actions={actions}>
      <div className="d-articles" data-desktop-layout="articles" data-mobile-pane={mobilePane}>
        <aside
          className="d-articles-pane d-articles-library"
          aria-label={pick(locale, 'Библиотека статей', 'Article library')}
        >
          <div className="d-articles-lib-head">
            <div className="d-articles-lib-top">
              <span className="d-articles-lib-title">{pick(locale, 'Библиотека', 'Library')}</span>
              <button
                type="button"
                className="d-articles-btn d-articles-classic-toggle"
                data-desktop-classic-toggle
                aria-pressed={false}
                onClick={() => setClassic(true)}
              >
                {classicToggleLabel}
              </button>
            </div>
            <div className="d-articles-search-wrap">
              <span className="d-articles-search-icon" aria-hidden="true">
                <DesktopIcon name="search" size={14} />
              </span>
              <input
                ref={searchRef}
                type="search"
                className="d-articles-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label={pick(locale, 'Поиск по статьям', 'Search articles')}
                placeholder={pick(
                  locale,
                  'Поиск: название, описание, категория',
                  'Search: title, description, category',
                )}
              />
              {search ? (
                <button
                  type="button"
                  className="d-articles-search-clear"
                  aria-label={pick(locale, 'Очистить поиск', 'Clear search')}
                  onClick={() => {
                    setSearch('');
                    searchRef.current?.focus();
                  }}
                >
                  <DesktopIcon name="close" size={12} />
                </button>
              ) : null}
            </div>
            <div
              className="d-articles-chips"
              role="group"
              aria-label={pick(locale, 'Фильтры статей', 'Article filters')}
            >
              {filterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className="d-articles-chip"
                  data-articles-filter={chip.key}
                  aria-pressed={filter === chip.key}
                  onClick={() => setFilter(chip.key)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <div className="d-articles-lib-meta">
              <span className="d-articles-count" role="status">
                {pick(locale, `Статей: ${articles.length}`, `Articles: ${articles.length}`)}
              </span>
              <button
                type="button"
                className="d-articles-btn d-articles-sort"
                data-articles-sort={sortDir}
                aria-label={pick(locale, 'Сортировка статей', 'Article sort')}
                onClick={() => setSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'))}
              >
                {sortDir === 'desc' ? pick(locale, '↓ Новые', '↓ Newest') : pick(locale, '↑ Старые', '↑ Oldest')}
              </button>
            </div>
          </div>

          {articles.length === 0 ? (
            <div className="d-articles-empty">
              <DesktopEmptyState
                title={emptyTitle}
                description={emptyDescription}
                action={
                  <button type="button" className="d-articles-btn" onClick={resetFilters}>
                    {pick(locale, 'Сбросить фильтры', 'Reset filters')}
                  </button>
                }
              />
            </div>
          ) : (
            <div
              ref={scrollRef}
              className="d-articles-list"
              role="listbox"
              tabIndex={0}
              aria-label={pick(locale, 'Список статей', 'Article list')}
              aria-activedescendant={activeOptionId}
              data-articles-virtualized={virtualActive ? 'true' : 'false'}
              onScroll={onScroll}
              onKeyDown={onListKeyDown}
            >
              {range.padTop > 0 ? (
                <div className="d-articles-pad" style={{ height: range.padTop }} aria-hidden="true" />
              ) : null}
              {articles.slice(range.start, range.end).map((article, offset) => {
                const index = range.start + offset;
                const isSelected = article.id === selectedId;
                const isRead = readIds.includes(article.id);
                const isItemSaved = saved.includes(article.id);
                return (
                  <div
                    key={article.id}
                    id={optionDomId(article.id)}
                    role="option"
                    aria-selected={isSelected}
                    data-article-id={article.id}
                    data-active={index === activeIndex ? 'true' : undefined}
                    className="d-articles-row"
                    onClick={() => {
                      setActiveIndex(index);
                      selectArticle(article.id);
                    }}
                  >
                    <span className="d-articles-row-title">{article.title}</span>
                    <span className="d-articles-row-meta">
                      <span className="d-articles-row-cat">{article.category}</span>
                      <span className="d-articles-row-date">{article.date}</span>
                      {isRead ? (
                        <span className="d-articles-row-read" aria-label={pick(locale, 'Прочитано', 'Read')}>
                          ✓
                        </span>
                      ) : null}
                      <span className="d-articles-row-spacer" />
                      {isItemSaved ? (
                        <span className="d-articles-row-star" aria-label={pick(locale, 'Сохранено', 'Saved')}>
                          ★
                        </span>
                      ) : null}
                    </span>
                  </div>
                );
              })}
              {range.padBottom > 0 ? (
                <div className="d-articles-pad" style={{ height: range.padBottom }} aria-hidden="true" />
              ) : null}
            </div>
          )}
        </aside>

        <main className="d-articles-pane d-articles-reader" aria-label={pick(locale, 'Читалка', 'Reader')}>
          <div className="d-articles-reader-bar">
            <button type="button" className="d-articles-btn d-articles-back" onClick={backToLibrary}>
              ← {pick(locale, 'Библиотека', 'Library')}
            </button>
            <div className="d-articles-reader-actions">
              <div className="d-articles-font" role="group" aria-label={pick(locale, 'Размер шрифта', 'Font size')}>
                <button
                  type="button"
                  className="d-articles-font-btn"
                  onClick={() => changeFont(-FONT_STEP)}
                  disabled={fontSize <= FONT_MIN}
                  aria-label={pick(locale, 'Уменьшить шрифт', 'Decrease font size')}
                >
                  A−
                </button>
                <span className="d-articles-font-value" aria-live="polite">
                  {fontSize}px
                </span>
                <button
                  type="button"
                  className="d-articles-font-btn"
                  onClick={() => changeFont(FONT_STEP)}
                  disabled={fontSize >= FONT_MAX}
                  aria-label={pick(locale, 'Увеличить шрифт', 'Increase font size')}
                >
                  A+
                </button>
              </div>
              {selectedArticle ? (
                <button
                  type="button"
                  className="d-articles-btn d-articles-save"
                  aria-pressed={isSaved}
                  onClick={() => toggleSaved(selectedArticle.id)}
                >
                  <span aria-hidden="true">{isSaved ? '★' : '☆'}</span>
                  {isSaved ? pick(locale, 'В избранном', 'Saved') : pick(locale, 'Сохранить', 'Save')}
                </button>
              ) : null}
            </div>
          </div>

          <div
            className="d-articles-progress"
            role="progressbar"
            aria-label={pick(locale, 'Прогресс чтения', 'Reading progress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
          >
            <div className="d-articles-progress-fill" style={{ width: `${progress}%` }} />
          </div>

          {selectedArticle ? (
            <div
              ref={readerScrollRef}
              className="d-articles-reader-scroll"
              data-font-size={fontSize}
              style={
                {
                  fontSize: `${fontSize}px`,
                  '--d-article-font-size': `${fontSize}px`,
                } as React.CSSProperties
              }
              onScroll={onReaderScroll}
            >
              <article className="d-articles-article" style={{ maxWidth: 'var(--w-reading, 760px)' }}>
                <header className="d-articles-article-head">
                  <div className="d-articles-meta">
                    <span className="d-articles-cat">{selectedArticle.category}</span>
                    <span>{selectedArticle.date}</span>
                    <span>{selectedIsPdf ? 'PDF' : `${readMinutes} ${pick(locale, 'мин чтения', 'min read')}`}</span>
                  </div>
                  <h1 className="d-articles-title">{selectedArticle.title}</h1>
                  <p className="d-articles-desc">{selectedArticle.description}</p>
                  <div className="d-articles-byline">{selectedArticle.authorName}</div>
                </header>

                {toc.length > 0 ? (
                  <nav className="d-articles-toc" aria-label={pick(locale, 'Содержание', 'Contents')}>
                    <div className="d-articles-toc-title">{pick(locale, 'Содержание', 'Contents')}</div>
                    <ul className="d-articles-toc-list">
                      {toc.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className="d-articles-toc-link"
                            onClick={() => scrollToHeading(item.id)}
                          >
                            {item.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </nav>
                ) : null}

                {selectedIsPdf ? (
                  <div className="d-articles-pdf">
                    {selectedArticle.file_url ? (
                      <>
                        <iframe
                          className="d-articles-pdf-frame"
                          src={selectedArticle.file_url}
                          title={selectedArticle.title}
                        />
                        <a
                          className="d-articles-btn d-articles-pdf-open"
                          href={selectedArticle.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {pick(locale, 'Открыть PDF в новой вкладке', 'Open PDF in new tab')}
                        </a>
                      </>
                    ) : (
                      <p className="d-articles-note">
                        {pick(locale, 'PDF-файл недоступен.', 'PDF file is unavailable.')}
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    className="d-articles-md"
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(stripDuplicateTitle(selectedContent, selectedArticle.title), fontSize),
                    }}
                  />
                )}

                {selectedArticle.tags.length > 0 ? (
                  <div className="d-articles-tags">
                    {selectedArticle.tags.map((tag) => (
                      <span key={tag} className="d-articles-tag">
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}

                <nav className="d-articles-nav" aria-label={pick(locale, 'Навигация по статьям', 'Article navigation')}>
                  <button
                    type="button"
                    className="d-articles-btn d-articles-nav-btn"
                    data-dir="prev"
                    disabled={!prevArticle}
                    onClick={() => {
                      if (prevArticle) selectArticle(prevArticle.id);
                    }}
                    title={prevArticle ? prevArticle.title : undefined}
                    aria-label={pick(locale, 'Предыдущая статья', 'Previous article')}
                  >
                    ← {pick(locale, 'Предыдущая', 'Previous')}
                  </button>
                  <button
                    type="button"
                    className="d-articles-btn d-articles-nav-btn"
                    data-dir="next"
                    disabled={!nextArticle}
                    onClick={() => {
                      if (nextArticle) selectArticle(nextArticle.id);
                    }}
                    title={nextArticle ? nextArticle.title : undefined}
                    aria-label={pick(locale, 'Следующая статья', 'Next article')}
                  >
                    {pick(locale, 'Следующая', 'Next')} →
                  </button>
                </nav>

                <p className="d-articles-note">
                  {pick(
                    locale,
                    'Материал подготовлен командой Health Engine. Не является медицинской рекомендацией — проконсультируйтесь с врачом.',
                    'Prepared by the Health Engine team. Not medical advice — consult a physician.',
                  )}
                </p>
              </article>
            </div>
          ) : (
            <div className="d-articles-reader-empty">
              <DesktopEmptyState
                title={pick(locale, 'Выберите статью', 'Pick an article')}
                description={pick(locale, 'Статья откроется здесь.', 'The article will open here.')}
              />
            </div>
          )}
        </main>
      </div>
    </DesktopScreenShell>
  );
};

export default DesktopArticlesWorkspace;
