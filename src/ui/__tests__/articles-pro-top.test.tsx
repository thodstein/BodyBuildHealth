/**
 * articles-pro-top.test.tsx — TOP-подача статей: featured, TOC, PDF-inline,
 * закладка везде, богатый markdown. Только подача, логика не тронута.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import {
  ArticlesScreen,
  renderMarkdown,
  extractArticleToc,
  pushRecentArticleId,
  loadRecentArticleIds,
  highlightMatch,
  rankRecommended,
  stripDuplicateTitle,
  rankUnreadFirst,
  normQuery,
  markReadId,
} from '../screens/ArticlesScreen';
import { ARTICLES_MANIFEST } from '../../data/articles-manifest';
import { resetAppPlatformCache } from '../../core/app-platform';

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
  try {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    delete (window as unknown as { Telegram?: unknown }).Telegram;
  } catch {
    /* ignore */
  }
  try {
    resetAppPlatformCache();
  } catch {
    /* ignore */
  }
});

function goToList(container: HTMLElement) {
  const first = container.querySelector('.articles-hero-card') as HTMLElement;
  expect(first).not.toBeNull();
  fireEvent.click(first);
  expect(container.querySelector('.articles-toolbar')).not.toBeNull();
}

describe('ArticlesScreen PRO TOP', () => {
  it('1. featured-карточка есть без фильтров', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    expect(container.querySelector('.articles-featured')).not.toBeNull();
  });

  it('2. TOC извлекается из markdown', () => {
    const toc = extractArticleToc('## Раз\n\ntext\n\n## Два');
    expect(toc.length).toBe(2);
    expect(toc[0].id).toContain('art-sec-0');
  });

  it('3. markdown: ссылка + код + лид', () => {
    const html = renderMarkdown('# T\n\n' + 'x'.repeat(60) + '\n\n[док](https://example.com)\n\n`KIM-1`');
    expect(html).toContain('<a href="https://example.com"');
    expect(html).toContain('<code');
    expect(html).toContain('border-left:3px solid');
  });

  it('4. PDF открывается ВНУТРИ (iframe), а не заглушкой', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    let opened = false;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) {
        fireEvent.click(el);
        if (container.querySelector('.articles-pdf-frame')) {
          opened = true;
          break;
        }
      }
    }
    expect(opened).toBe(true);
    expect(container.querySelector('.articles-pdf')).not.toBeNull();
  });

  it('5. ридер: обложка + содержание + шаринг + закладка', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    expect(container.querySelector('.articles-toc')).not.toBeNull();
    expect(container.querySelector('[aria-label="Скопировать название статьи"]')).not.toBeNull();
    // Закладка/чип «Сохранённые» — контракт волны D (только native), их покрывает home-profile-shop-native.
  });

  it('7. в читалке есть навигация prev/next', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    expect(container.querySelector('.articles-nav')).not.toBeNull();
    expect(container.querySelector('.articles-nav-prev')).not.toBeNull();
  });

  it('8. в читалке есть «Читайте также»', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    expect(container.querySelector('.articles-related')).not.toBeNull();
  });

  it('9. hero-карточки показывают счётчики статей', () => {
    const { container } = render(<ArticlesScreen />);
    const first = container.querySelector('.articles-hero-card') as HTMLElement;
    expect(first.textContent).toContain('ст.');
  });

  it('10. hero: «Продолжить чтение» появляется после открытия статьи', () => {
    const { container } = render(<ArticlesScreen />);
    expect(container.querySelector('.articles-hero-continue')).toBeNull();
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    // назад: читалка → список → hero
    fireEvent.click(container.querySelector('.articles-reader-bar button') as HTMLElement);
    fireEvent.click(container.querySelector('.articles-toolbar button') as HTMLElement);
    expect(container.querySelector('.articles-hero')).not.toBeNull();
    const cont = container.querySelector('.articles-hero-continue') as HTMLElement;
    expect(cont).not.toBeNull();
    expect(cont.textContent).toContain('Продолжить чтение');
  });

  it('11. заголовок списка отражает раздел', () => {
    const { container } = render(<ArticlesScreen />);
    const card = container.querySelector('.articles-hero-card[data-id="new"]') as HTMLElement;
    fireEvent.click(card);
    expect(container.querySelector('.articles-list-title')?.textContent).toContain('Новые');
  });

  it('12. native: пустые сохранённые с подсказкой про ★', () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    resetAppPlatformCache();
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    fireEvent.click(screen.getByLabelText('Сохранённые статьи'));
    expect(container.querySelector('.articles-list-title')?.textContent).toContain('Сохранённые');
    expect(container.textContent).toContain('Пока пусто');
  });

  it('13. поиск находит слово из тела статьи (FSGS)', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const search = container.querySelector('.articles-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'FSGS' } });
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    expect(grid.children.length).toBe(1);
    expect(grid.textContent).toContain('Тренболон');
  });

  it('14. чипы категорий (SegmentedRail) показывают счётчики бейджем', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const pharmaTab = container.querySelector('.articles-chips [role="tab"][data-tab-id="pharma"]') as HTMLElement;
    expect(pharmaTab).not.toBeNull();
    expect(pharmaTab.textContent).toContain('Фарма');
    expect(pharmaTab.querySelector('.lx-rail__badge')?.textContent).toBe('3');
    expect(pharmaTab.getAttribute('aria-selected')).toBe('false');
  });

  it('15. в баре читалки есть процент прогресса', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    expect(container.querySelector('.articles-progress-label')?.textContent).toBe('0%');
    expect(container.querySelector('.articles-top')).toBeNull();
  });

  it('16. после прокрутки появляется «Наверх» и возвращает топ', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    const body = container.querySelector('.articles-reader-body') as HTMLElement;
    Object.defineProperty(body, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(body, 'clientHeight', { value: 600, configurable: true });
    body.scrollTop = 600;
    const scrollTo = vi.fn();
    (body as unknown as { scrollTo: unknown }).scrollTo = scrollTo;
    fireEvent.scroll(body);
    const top = container.querySelector('.articles-top') as HTMLElement;
    expect(top).not.toBeNull();
    fireEvent.click(top);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('17. Enter на карточке списка открывает читалку', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    const card = Array.from(grid.children).find((c) => !(c as HTMLElement).textContent?.includes('PDF')) as HTMLElement;
    expect(card.getAttribute('role')).toBe('button');
    expect(card.getAttribute('tabindex')).toBe('0');
    expect(card.hasAttribute('aria-label')).toBe(true);
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(container.querySelector('.articles-reader')).not.toBeNull();
  });

  it('18. Пробел на featured-карточке открывает читалку', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const feat = container.querySelector('.articles-featured') as HTMLElement;
    expect(feat).not.toBeNull();
    expect(feat.getAttribute('role')).toBe('button');
    fireEvent.keyDown(feat, { key: ' ' });
    const opened = container.querySelector('.articles-reader') || container.querySelector('.articles-pdf');
    expect(opened).not.toBeNull();
  });

  it('19. связанные статьи доступны с клавиатуры', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    const rel = container.querySelector('.articles-related [role="button"]') as HTMLElement;
    expect(rel).not.toBeNull();
    expect(rel.getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(rel, { key: 'Enter' });
    // открылась другая статья (заголовок сменился) либо PDF — главное без краша и читалка/PDF живы
    const alive = container.querySelector('.articles-reader') || container.querySelector('.articles-pdf');
    expect(alive).not.toBeNull();
  });

  it('20. native: ★ на карточке сохраняет без открытия', () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    resetAppPlatformCache();
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const saveBtn = container.querySelector('.article-card-save') as HTMLElement;
    expect(saveBtn).not.toBeNull();
    fireEvent.click(saveBtn);
    // статья сохранилась, но ни читалка, ни PDF не открылись
    expect(container.querySelector('.articles-reader')).toBeNull();
    expect(container.querySelector('.articles-pdf')).toBeNull();
    const raw = localStorage.getItem('he_articles_saved_v1') || '[]';
    expect(JSON.parse(raw).length).toBe(1);
    expect(saveBtn.getAttribute('data-active')).toBe('true');
    // повторный клик — снять
    fireEvent.click(container.querySelector('.article-card-save') as HTMLElement);
    expect(JSON.parse(localStorage.getItem('he_articles_saved_v1') || '[]').length).toBe(0);
  });

  it('21. web: кнопки ★ на карточках нет (контракт волны D)', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    expect(container.querySelector('.article-card-save')).toBeNull();
  });

  it('22. recent: порядок/дедуп/кап-5', () => {
    expect(pushRecentArticleId('a', [])).toEqual(['a']);
    expect(pushRecentArticleId('b', ['a'])).toEqual(['b', 'a']);
    expect(pushRecentArticleId('a', ['b', 'a'])).toEqual(['a', 'b']);
    expect(pushRecentArticleId('f', ['e', 'd', 'c', 'b', 'a'])).toEqual(['f', 'e', 'd', 'c', 'b']);
    expect(loadRecentArticleIds().length).toBeLessThanOrEqual(5);
  });

  it('23. recent: миграция со старого ключа', () => {
    localStorage.setItem('he_articles_last_v1', 'trenbolone-kidneys');
    expect(loadRecentArticleIds()).toEqual(['trenbolone-kidneys']);
  });

  it('24. hero: continue — свежая, рядом «Недавно» со старой', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    // открыть lab-guide (вторая карточка без PDF)
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    const lab = Array.from(grid.children).find((c) => !(c as HTMLElement).textContent?.includes('PDF')) as HTMLElement;
    fireEvent.click(lab);
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    fireEvent.click(container.querySelector('.articles-reader-bar button') as HTMLElement);
    // открыть featured (trenbolone) — станет головой recent
    fireEvent.click(container.querySelector('.articles-featured') as HTMLElement);
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    fireEvent.click(container.querySelector('.articles-reader-bar button') as HTMLElement);
    fireEvent.click(container.querySelector('.articles-toolbar button') as HTMLElement);
    expect(container.querySelector('.articles-hero')).not.toBeNull();
    const cont = container.querySelector('.articles-hero-continue') as HTMLElement;
    expect(cont.textContent).toContain('Тренболон');
    const recent = container.querySelector('.articles-hero-recent') as HTMLElement;
    expect(recent).not.toBeNull();
    expect(recent.textContent).toContain('Полный гид по анализам');
  });

  it('25. highlightMatch подсвечивает первое вхождение', () => {
    const { container } = render(<div>{highlightMatch('Как Тренболон влияет', 'трен')}</div>);
    const mark = container.querySelector('mark');
    expect(mark).not.toBeNull();
    expect(mark?.textContent).toBe('Трен');
    const plain = render(<div>{highlightMatch('Текст', '')}</div>);
    expect(plain.container.querySelector('mark')).toBeNull();
  });

  it('26. поиск подсвечивает совпадения в карточках', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const search = container.querySelector('.articles-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'трен' } });
    const marks = container.querySelectorAll('.articles-grid mark');
    expect(marks.length).toBeGreaterThan(0);
  });

  it('27. пилюля категории в обложке ведёт в категорию', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    fireEvent.click(container.querySelector('.articles-cover-cat') as HTMLElement);
    expect(container.querySelector('.articles-reader')).toBeNull();
    expect(container.querySelector('.articles-list-title')?.textContent).toContain('Анализы');
  });

  it('28. #тег ищет как тег (решетка не ломает выдачу)', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const search = container.querySelector('.articles-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'фарма' } });
    const plainCount = container.querySelector('.articles-grid')?.children.length || 0;
    fireEvent.change(search, { target: { value: '#фарма' } });
    const hashGrid = container.querySelector('.articles-grid') as HTMLElement;
    expect(hashGrid.children.length).toBe(plainCount);
    expect(hashGrid.textContent).toContain('Тренболон');
  });

  it('29. сортировка старые→новые меняет первую карточку', () => {
    const { container } = render(<ArticlesScreen />);
    const all = container.querySelector('.articles-hero-card[data-id="all"]') as HTMLElement;
    fireEvent.click(all);
    const grid = () => container.querySelector('.articles-grid') as HTMLElement;
    expect(grid().textContent).toContain('Гид по анализам');
    fireEvent.click(container.querySelector('.articles-sort') as HTMLElement);
    expect(container.querySelector('.articles-sort')?.textContent).toContain('Старые');
    expect(grid().textContent).toContain('Основы нутрициологии');
  });

  it('30. в PDF-тулбаре есть скачивание', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    const pdf = Array.from(grid.children).find((c) => (c as HTMLElement).textContent?.includes('PDF')) as HTMLElement;
    fireEvent.click(pdf);
    const dl = container.querySelector('.articles-pdf-download') as HTMLAnchorElement;
    expect(dl).not.toBeNull();
    expect(dl.hasAttribute('download')).toBe(true);
    expect(dl.getAttribute('href')).toContain('.pdf');
  });

  it('31. кегль масштабирует таблицы и списки', () => {
    const md = '## Раздел\n\n- пункт\n\n| A | B |\n|---|---|\n| 1 | 2 |';
    const small = renderMarkdown(md, 14);
    const big = renderMarkdown(md, 18);
    // дефолт 14 — прежние значения
    expect(small).toContain('font-size:13px');
    expect(small).toContain('font-size:12px');
    // 18: списки 17, ячейки 16, подзаголовки 21
    expect(big).toContain('font-size:17px');
    expect(big).toContain('font-size:16px');
    expect(big).toContain('font-size:21px');
    expect(big).not.toContain('font-size:13px');
  });

  it('32. панель фильтров в потоке (CSS position: static), поиск + рельс категорий', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const bar = container.querySelector('.articles-filterbar') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.hasAttribute('style')).toBe(false);
    expect(stylesCss).toMatch(/\.articles-filterbar\s*\{[^}]*position:\s*static/);
    expect(bar.querySelector('.articles-search')).not.toBeNull();
    expect(bar.querySelector('.articles-chips')).not.toBeNull();
    expect(bar.querySelector('.articles-chips [role="tablist"]')).not.toBeNull();
  });

  it('33. hero считает категории из каталога', () => {
    const { container } = render(<ArticlesScreen />);
    expect(container.textContent).toContain('5 категорий');
  });

  it('34. rankRecommended: своя категория и непрочитанное — вверх', () => {
    const base = [...ARTICLES_MANIFEST].sort((a, b) => b.date.localeCompare(a.date));
    expect(rankRecommended(base, []).map((a) => a.id)).toEqual(base.map((a) => a.id));
    const ranked = rankRecommended(base, ['lab-guide-course']);
    expect(ranked[0].id).toBe('gid-po-analizam');
    expect(ranked[1].id).toBe('lab-biomarkers-guide');
    // прочитанное — ниже непрочитанного той же категории
    expect(ranked.findIndex((a) => a.id === 'lab-guide-course')).toBeGreaterThan(1);
  });

  it('35. раздел «Рекомендуемое» строится по недавним', () => {
    localStorage.setItem('he_articles_recent_v1', JSON.stringify(['lab-guide-course']));
    const { container } = render(<ArticlesScreen />);
    const card = container.querySelector('.articles-hero-card[data-id="recommended"]') as HTMLElement;
    fireEvent.click(card);
    expect(container.querySelector('.articles-list-title')?.textContent).toContain('Рекомендуемое');
    expect(container.querySelector('.articles-featured')?.textContent).toContain('Гид по анализам');
  });

  it('36. без истории «Рекомендуемое» — свежие сверху', () => {
    const { container } = render(<ArticlesScreen />);
    const card = container.querySelector('.articles-hero-card[data-id="recommended"]') as HTMLElement;
    fireEvent.click(card);
    expect(container.querySelector('.articles-featured')?.textContent).toContain('Тренболон');
  });

  it('37. stripDuplicateTitle режет только точный дубль', () => {
    expect(stripDuplicateTitle('# Титл\n\nТекст', 'Титл')).toBe('\nТекст');
    expect(stripDuplicateTitle('\n\n# Титл\n\nТекст', 'титл ')).toBe('\n\n\nТекст');
    expect(stripDuplicateTitle('# Титл: подзаголовок\n\nТекст', 'Титл')).toContain('# Титл: подзаголовок');
    expect(stripDuplicateTitle('## Раздел\n\nТекст', 'Раздел')).toContain('## Раздел');
  });

  it('38. в читалке титул один (обложка), дубля из тела нет', () => {
    const { container } = render(<ArticlesScreen />);
    const all = container.querySelector('.articles-hero-card[data-id="all"]') as HTMLElement;
    fireEvent.click(all);
    fireEvent.click(screen.getByLabelText('Основы нутрициологии для спортсменов'));
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    // h1 обложки жив, h2-дубля из markdown-тела нет
    expect(container.querySelectorAll('.articles-reader h1').length).toBe(1);
    expect(container.querySelector('.articles-md h2')).toBeNull();
  });

  it('39. ё-поиск: «приемов» находит «приёмов»', () => {
    expect(normQuery('#Приёмов')).toBe('приемов');
    const { container } = render(<ArticlesScreen />);
    const all = container.querySelector('.articles-hero-card[data-id="all"]') as HTMLElement;
    fireEvent.click(all);
    const search = container.querySelector('.articles-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'приемов' } });
    expect(container.querySelector('.articles-grid')?.textContent).toContain('Основы нутрициологии');
  });

  it('40. TOC только от 2 разделов', () => {
    const { container } = render(<ArticlesScreen />);
    const all = container.querySelector('.articles-hero-card[data-id="all"]') as HTMLElement;
    fireEvent.click(all);
    // trenbolone: один ## — содержания нет
    fireEvent.click(container.querySelector('.articles-featured') as HTMLElement);
    expect(container.querySelector('.articles-reader')).not.toBeNull();
    expect(container.querySelector('.articles-toc')).toBeNull();
  });

  it('41. связанные: непрочитанное выше прочитанного', () => {
    expect(rankUnreadFirst([{ id: 'a' }, { id: 'b' }], []).map((x) => x.id)).toEqual(['a', 'b']);
    expect(rankUnreadFirst([{ id: 'a' }, { id: 'b' }], ['a']).map((x) => x.id)).toEqual(['b', 'a']);
    localStorage.setItem('he_articles_recent_v1', JSON.stringify(['gid-po-analizam']));
    const { container } = render(<ArticlesScreen />);
    const all = container.querySelector('.articles-hero-card[data-id="all"]') as HTMLElement;
    fireEvent.click(all);
    fireEvent.click(screen.getByLabelText('Анализ крови: расшифровка ключевых biomarkers'));
    const rel = container.querySelector('.articles-related') as HTMLElement;
    expect(rel.textContent?.indexOf('Полный гид') || 0).toBeLessThan(rel.textContent?.indexOf('Гид по анализам') || 0);
  });

  it('42. UI переживает размонтирование: раздел+экран', () => {
    const first = render(<ArticlesScreen />);
    const card = first.container.querySelector('.articles-hero-card[data-id="recommended"]') as HTMLElement;
    fireEvent.click(card);
    expect(first.container.querySelector('.articles-list-title')?.textContent).toContain('Рекомендуемое');
    first.unmount();
    const second = render(<ArticlesScreen />);
    expect(second.container.querySelector('.articles-hero')).toBeNull();
    expect(second.container.querySelector('.articles-list-title')?.textContent).toContain('Рекомендуемое');
  });

  it('43. UI переживает размонтирование: категория+сортировка', () => {
    const first = render(<ArticlesScreen />);
    const all = first.container.querySelector('.articles-hero-card[data-id="all"]') as HTMLElement;
    fireEvent.click(all);
    const chipsBar = first.container.querySelector('.articles-chips') as HTMLElement;
    const pharmaChip = Array.from(chipsBar.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Фарма'),
    ) as HTMLElement;
    fireEvent.click(pharmaChip);
    fireEvent.click(first.container.querySelector('.articles-sort') as HTMLElement);
    first.unmount();
    const second = render(<ArticlesScreen />);
    expect(second.container.querySelector('.articles-sort')?.textContent).toContain('Старые');
    const chips = Array.from(second.container.querySelectorAll('.articles-chips [role="tab"]'));
    const pharma = chips.find((b) => b.textContent?.includes('Фарма')) as HTMLElement | undefined;
    expect(pharma?.getAttribute('aria-selected')).toBe('true');
  });

  it('44. битый UI-стор → дефолты без краша', () => {
    localStorage.setItem('he_articles_ui_v1', '{oops');
    const { container } = render(<ArticlesScreen />);
    expect(container.querySelector('.articles-hero')).not.toBeNull();
    expect(container.querySelector('.articles-hero-card[data-id="all"]')).not.toBeNull();
  });

  it('45. markReadId: дедуп и кап', () => {
    expect(markReadId('a', [])).toEqual(['a']);
    expect(markReadId('a', ['a', 'b'])).toEqual(['a', 'b']);
    const full = Array.from({ length: 100 }, (_, i) => `x${i}`);
    const next = markReadId('new', full);
    expect(next.length).toBe(100);
    expect(next[0]).toBe('new');
  });

  it('46. доскролл до конца ставит «Прочитано» на карточку', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    for (const child of Array.from(grid.children)) {
      const el = child as HTMLElement;
      if (el.textContent && el.textContent.includes('PDF')) continue;
      fireEvent.click(el);
      if (container.querySelector('.articles-reader')) break;
    }
    const body = container.querySelector('.articles-reader-body') as HTMLElement;
    Object.defineProperty(body, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(body, 'clientHeight', { value: 600, configurable: true });
    body.scrollTop = 1400;
    fireEvent.scroll(body);
    expect(JSON.parse(localStorage.getItem('he_articles_read_v1') || '[]')).toContain('lab-guide-course');
    expect(container.querySelector('.articles-progress-label')?.textContent).toBe('100%');
    fireEvent.click(container.querySelector('.articles-reader-bar button') as HTMLElement);
    expect(container.querySelector('.articles-grid [aria-label="Прочитано"]')).not.toBeNull();
  });

  it('6. PDF-карточка зовёт читать внутри', () => {
    const { container } = render(<ArticlesScreen />);
    goToList(container);
    const grid = container.querySelector('.articles-grid') as HTMLElement;
    const pdfCard = Array.from(grid.children).find((c) => (c as HTMLElement).textContent?.includes('PDF')) as
      HTMLElement | undefined;
    expect(pdfCard).not.toBeUndefined();
    expect(pdfCard!.textContent).toContain('Читать внутри');
  });

  it('47. native: PDF читается внутри через pdf.js-ридер (без пустого iframe)', () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    resetAppPlatformCache();
    // fetch виснет: ридер должен остаться внутри приложения (loading),
    // а не пустым iframe (Android WebView PDF в iframe не рендерит).
    // Висящий промис вместо reject — без act-варнингов от поздних setState.
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    try {
      const { container } = render(<ArticlesScreen />);
      goToList(container);
      const grid = container.querySelector('.articles-grid') as HTMLElement;
      const pdfCard = Array.from(grid.children).find((c) => (c as HTMLElement).textContent?.includes('PDF')) as
        HTMLElement | undefined;
      expect(pdfCard).not.toBeUndefined();
      fireEvent.click(pdfCard!);
      expect(container.querySelector('.articles-pdf')).not.toBeNull();
      expect(container.querySelector('.articles-pdf-native')).not.toBeNull();
      expect(container.querySelector('iframe.articles-pdf-frame')).toBeNull();
      // <a download> в Capacitor не работает — на native кнопка с Filesystem+Share
      const dl = container.querySelector('.articles-pdf-download') as HTMLElement;
      expect(dl).not.toBeNull();
      expect(dl.tagName).toBe('BUTTON');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('48. native: битый PDF показывает ошибку внутри (без краша)', async () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    resetAppPlatformCache();
    // 404 от fetch → ридер уходит в error-состояние с текстом внутри приложения.
    // findBy* ждёт асинхронное обновление в act — без act-варнингов.
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: false, status: 404 } as Response));
    try {
      const { container } = render(<ArticlesScreen />);
      goToList(container);
      const grid = container.querySelector('.articles-grid') as HTMLElement;
      const pdfCard = Array.from(grid.children).find((c) => (c as HTMLElement).textContent?.includes('PDF')) as
        HTMLElement | undefined;
      expect(pdfCard).not.toBeUndefined();
      fireEvent.click(pdfCard!);
      const err = await screen.findByText('Не удалось открыть PDF внутри приложения');
      expect(err).not.toBeNull();
      expect(container.querySelector('.articles-pdf-native')?.getAttribute('data-status')).toBe('error');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
