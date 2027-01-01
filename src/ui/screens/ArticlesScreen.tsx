import React, { useMemo, useState } from 'react';
import { HeroImg } from '../HeroImg';
import { getSortedArticles, type ArticleManifestEntry, ARTICLES_MANIFEST } from '../../data/articles-manifest';
import { isNativeApp } from '../../core/app-platform';
import { Icon, LxBadge, LxButton, ScreenHeader, SegmentedRail, type IconName, type SegmentedRailItem } from '../kit';

const SAVED_KEY = 'he_articles_saved_v1';
const LAST_KEY = 'he_articles_last_v1';
const UI_KEY = 'he_articles_ui_v1';

interface ArticlesUIState {
  page: 'hero' | 'list';
  listSection: string;
  category: string;
  sortDir: 'desc' | 'asc';
}

const READ_KEY = 'he_articles_read_v1';
const READ_CAP = 100;

export function loadReadIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(READ_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, READ_CAP) : [];
  } catch {
    return [];
  }
}

export function markReadId(id: string, prev: string[] = loadReadIds()): string[] {
  const next = [id, ...prev.filter((x) => x !== id)].slice(0, READ_CAP);
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(next));
  } catch {
    /* quota — только сессия */
  }
  return next;
}

export function loadArticlesUI(): ArticlesUIState {
  const fallback: ArticlesUIState = { page: 'hero', listSection: 'all', category: 'all', sortDir: 'desc' };
  try {
    const raw = localStorage.getItem(UI_KEY);
    if (!raw) return fallback;
    const v = JSON.parse(raw) as Partial<ArticlesUIState>;
    return {
      page: v.page === 'list' ? 'list' : 'hero',
      listSection: v.listSection === 'new' || v.listSection === 'recommended' ? v.listSection : 'all',
      category:
        typeof v.category === 'string' &&
        (v.category === 'all' || v.category === 'saved' || CATEGORIES.some((c) => c.value === v.category))
          ? v.category
          : 'all',
      sortDir: v.sortDir === 'asc' ? 'asc' : 'desc',
    };
  } catch {
    return fallback;
  }
}

const RECENT_KEY = 'he_articles_recent_v1';
const RECENT_CAP = 5;

export function loadRecentArticleIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string').slice(0, RECENT_CAP);
    }
    // миграция со старого одиночного ключа
    const legacy = localStorage.getItem(LAST_KEY) || '';
    if (legacy) {
      const seeded = [legacy];
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(seeded));
      } catch {
        /* quota — только сессия */
      }
      return seeded;
    }
  } catch {
    /* битый стор → пусто */
  }
  return [];
}

export function pushRecentArticleId(id: string, prev: string[] = loadRecentArticleIds()): string[] {
  const next = [id, ...prev.filter((x) => x !== id)].slice(0, RECENT_CAP);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* quota — только сессия */
  }
  return next;
}

export function loadLastArticleId(): string {
  return loadRecentArticleIds()[0] || '';
}

export function lastArticleEntry(): ArticleManifestEntry | null {
  const id = loadLastArticleId();
  if (!id) return null;
  return ARTICLES_MANIFEST.find((a) => a.id === id) || null;
}

export function loadSavedArticles(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleSavedArticle(id: string): string[] {
  const cur = loadSavedArticles();
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next.slice(0, 200)));
  } catch {
    /* quota — состояние останется в памяти */
  }
  return next;
}

/* Категории v2: без hex-палитры, цвет приходит из токенов [data-cat=…] в CSS (§127.24). */
const CATEGORIES = [
  { value: 'all', label: 'Все', icon: 'bookOpen' as IconName },
  { value: 'pharma', label: 'Фарма', icon: 'pill' as IconName },
  { value: 'labs', label: 'Анализы', icon: 'flask' as IconName },
  { value: 'training', label: 'Тренировки', icon: 'dumbbell' as IconName },
  { value: 'nutrition', label: 'Питание', icon: 'leaf' as IconName },
  { value: 'support', label: 'Поддержка', icon: 'shield' as IconName },
] as const;

const ARTICLE_SECTIONS: readonly { id: 'new' | 'recommended' | 'all'; icon: IconName; title: string; desc: string }[] =
  [
    { id: 'new', icon: 'zap', title: 'Новые статьи', desc: 'Последние добавленные' },
    { id: 'recommended', icon: 'star', title: 'Рекомендуемое', desc: 'Подборка под ваши темы' },
    { id: 'all', icon: 'bookOpen', title: 'Все статьи', desc: 'Полная библиотека' },
  ];

const CAT_ICON: Record<string, IconName> = {
  pharma: 'pill',
  labs: 'flask',
  training: 'dumbbell',
  nutrition: 'leaf',
  support: 'shield',
};

function estimateReadTime(md: string): number {
  const words = md.split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}

const READER_FONT_KEY = 'he_articles_font_v1';
const READER_FONT_STEPS = [14, 16, 18];
function loadReaderFont(): number {
  try {
    const v = parseInt(localStorage.getItem(READER_FONT_KEY) || '', 10);
    return READER_FONT_STEPS.includes(v) ? v : 14;
  } catch {
    return 14;
  }
}

export function slugifyHeading(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-zа-я0-9ё]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'sec'
  );
}

export function extractArticleToc(md: string): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = [];
  const re = /^## (.+)$/gm;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(md || '')) && out.length < 12) {
    const title = m[1].trim();
    out.push({ id: `art-sec-${i}-${slugifyHeading(title)}`, title });
    i += 1;
  }
  return out;
}

/**
 * Честное «Рекомендуемое»: без бэкенда популярности не выдумываем —
 * ранжируем по недавнему чтению (та же категория +2, непрочитанное +1),
 * ties держат исходный порядок (свежие сверху). Без истории — как было.
 */
export function rankRecommended(list: ArticleManifestEntry[], recentIds: string[]): ArticleManifestEntry[] {
  if (recentIds.length === 0) return list;
  const cats = new Set(
    recentIds
      .map((id) => ARTICLES_MANIFEST.find((a) => a.id === id)?.category)
      .filter((c): c is ArticleManifestEntry['category'] => Boolean(c)),
  );
  const read = new Set(recentIds);
  return [...list].sort((a, b) => {
    const sa = (cats.has(a.category) ? 2 : 0) + (read.has(a.id) ? 0 : 1);
    const sb = (cats.has(b.category) ? 2 : 0) + (read.has(b.id) ? 0 : 1);
    return sb - sa;
  });
}

/**
 * Дубль заголовка: тело markdown часто начинается с `# <тот же титул>`,
 * а обложка читалки титул уже показывает. Срезаем только точное
 * совпадение (нормализованное) — похожие, но другие заголовки живут.
 */
export function stripDuplicateTitle(md: string, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const lines = (md || '').split('\n');
  const idx = lines.findIndex((l) => l.trim().length > 0);
  if (idx >= 0) {
    const m = lines[idx].match(/^#\s+(.+)$/);
    if (m && norm(m[1]) === norm(title)) return [...lines.slice(0, idx), ...lines.slice(idx + 1)].join('\n');
  }
  return md;
}

/** Поисковая нормализация: кейс + ё→е + ведущие # (1:1 по длине — индексы честные). */
export function foldSearch(s: string): string {
  return (s || '').toLowerCase().replace(/ё/g, 'е');
}

export function normQuery(q: string): string {
  return foldSearch((q || '').trim().replace(/^#+/, ''));
}

/** Непрочитанное — вверх, порядок внутри групп исходный (stable). */
export function rankUnreadFirst<T extends { id: string }>(list: T[], readIds: string[]): T[] {
  if (readIds.length === 0) return list;
  const read = new Set(readIds);
  return [...list].sort((a, b) => Number(read.has(a.id)) - Number(read.has(b.id)));
}

export function highlightMatch(text: string, q: string): React.ReactNode {
  const query = normQuery(q);
  if (!query) return text;
  const idx = foldSearch(text).indexOf(query);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="articles-mark">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

/**
 * Markdown → HTML для читалки. Только токены v2 (без raw-hex) и без эмодзи
 * в разметке: каллауты-предупреждения/подсказки узнаются по escape-кодам и рендерятся
 * классами, цвет — из CSS (§127.24). Инлайн здесь — только размеры кегля
 * (A−/A+ масштабирует всю мелкую типографику).
 */
export function renderMarkdown(md: string, bodyPx = 14): string {
  const liPx = bodyPx - 1;
  const smPx = bodyPx - 2;
  const h3Px = bodyPx + 3;
  let h3Idx = 0;
  let html = md
    .replace(
      /^### (.+)$/gm,
      (_, h) =>
        `<h4 class="articles-md__h4" style="font-size:${liPx}px;font-weight:700;color:var(--chart-12);margin:22px 0 8px;letter-spacing:-0.01em;border-left:3px solid var(--accent);padding-left:10px">${h}</h4>`,
    )
    .replace(/^## (.+)$/gm, (_, h) => {
      const id = `art-sec-${h3Idx}-${slugifyHeading(h)}`;
      h3Idx += 1;
      return `<h3 id="${id}" class="articles-md__h3" style="font-size:${h3Px}px;font-weight:700;color:var(--ink);margin:26px 0 4px;letter-spacing:-0.02em;display:flex;align-items:center;gap:8px"><span class="articles-md__sec" aria-hidden="true">§</span>${h}</h3>`;
    })
    .replace(
      /^# (.+)$/gm,
      (_, h) =>
        `<h2 class="articles-md__h2" style="font-size:22px;font-weight:700;color:var(--ink);margin:6px 0 12px;letter-spacing:-0.03em;line-height:1.15">${h}</h2>`,
    )
    .replace(/\*\*(.+?)\*\*/g, '<strong style="color:var(--ink);font-weight:700">$1</strong>')
    .replace(/`([^`]+?)`/g, '<code class="articles-md__code" style="font-size:0.86em">$1</code>')
    .replace(
      /\[([^\]]+?)\]\((https?:[^)]+?)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer" class="articles-md__link">$1</a>',
    )
    .replace(/(^|\s)\*(.+?)\*/g, '$1<em style="color:var(--ink);font-style:italic">$2</em>');

  let inTable = false;
  html = html
    .split('\n')
    .map((line) => {
      if (/^\|(.+)\|$/.test(line.trim())) {
        const cells = line.split('|').filter((c) => c.trim());
        if (cells.every((c) => /^[-: ]+$/.test(c))) return '';
        if (!inTable) {
          inTable = true;
          const headerCells = line.split('|').filter((c) => c.trim());
          const headerRow =
            '<tr>' +
            headerCells
              .map((c) => `<th class="articles-md__th" style="font-size:${smPx}px">${c.trim()}</th>`)
              .join('') +
            '</tr>';
          return `<div class="articles-md__table-wrap"><table class="articles-md__table" style="font-size:${smPx}px"><thead>${headerRow}</thead><tbody>`;
        }
        return (
          '<tr>' +
          cells.map((c) => `<td class="articles-md__td" style="font-size:${smPx}px">${c.trim()}</td>`).join('') +
          '</tr>'
        );
      }
      if (inTable) {
        inTable = false;
        return '</tbody></table></div>\n' + line;
      }
      return line;
    })
    .join('\n');
  if (inTable) html += '</tbody></table></div>';

  // NOTE: чеклисты ДО списков — иначе `^- ` заворачивает `- [ ]` в <li>
  // с тире-префиксом и чекбокс-паттерны (дефис) больше не матчатся.
  html = html
    .replace(
      /^- \[ \] (.+)$/gm,
      (_, t) =>
        `<span class="articles-md__check" style="font-size:${smPx}px"><span class="articles-md__box" aria-hidden="true"></span>${t}</span><br/>`,
    )
    .replace(
      /^- \[x\] (.+)$/gm,
      (_, t) =>
        `<span class="articles-md__check articles-md__check--done" style="font-size:${smPx}px"><span class="articles-md__box articles-md__box--done" aria-hidden="true">✓</span>${t}</span><br/>`,
    )
    .replace(/^- (.+)$/gm, (_, item) => `<li class="articles-md__li" style="font-size:${liPx}px">— ${item}</li>`)
    .replace(/(<li.*<\/li>\n?)+/g, (m) => `<ul class="articles-md__list">${m}</ul>`)
    .replace(/^---$/gm, '<hr class="articles-md__rule"/>');

  html = html
    .replace(
      /^\d+\. (.+)$/gm,
      (_, item) => `<li data-num="1" class="articles-md__num" style="font-size:${liPx + 0.5}px">${item}</li>`,
    )
    .replace(
      /^> \u26A0\uFE0F?[ \t]*(.+)$/gmu,
      (_, q) =>
        `<blockquote class="articles-md__quote articles-md__quote--danger" style="font-size:${liPx}px">${q}</blockquote>`,
    )
    .replace(
      /^> \u{1F4A1}\uFE0F?[ \t]*(.+)$/gmu,
      (_, q) =>
        `<blockquote class="articles-md__quote articles-md__quote--tip" style="font-size:${liPx}px">${q}</blockquote>`,
    )
    .replace(
      /^> (.+)$/gm,
      (_, q) => `<blockquote class="articles-md__quote" style="font-size:${liPx}px">${q}</blockquote>`,
    );

  // Обычные текстовые строки → <p>; первый абзац после заголовка — лид (крупнее, акцентная полоса).
  let leadDone = false;
  html = html
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (!t || t.startsWith('<') || t.startsWith('</') || t.startsWith('◆') || t.startsWith('—')) return line;
      if (/^(#{1,4}\s|[-*>|]|\d+\.)/.test(t)) return line;
      if (t.length < 2) return line;
      if (!leadDone && t.length > 40) {
        leadDone = true;
        return `<p class="articles-md__lead" style="font-size:${bodyPx + 2}px;line-height:1.7;color:var(--ink);font-weight:500;margin:10px 0 14px;padding-left:12px;border-left:3px solid var(--accent)">${t}</p>`;
      }
      return `<p class="articles-md__p" style="font-size:${bodyPx}px;line-height:1.8;color:var(--ink);margin:9px 0">${t}</p>`;
    })
    .join('\n');
  html = html.replace(/\n\n/g, '<div class="articles-md__spacer"></div>');

  return `<div class="articles-md" style="line-height:1.8;font-size:${bodyPx}px;color:var(--ink)">${html}</div>`;
}

/**
 * PDF-ридер для АПК: Android WebView (Capacitor) не умеет рендерить PDF
 * в <iframe> — виден пустой белый экран. Поэтому на native страницы
 * рендерим через pdf.js (уже в бандле: pdfjs-dist + локальный воркер
 * /pdfjs) в canvas внутри скроллящегося контейнера. На web/Telegram
 * используется прежний iframe 1-в-1.
 * Класс articles-pdf-frame сохранён на обоих путях (контракт тестов).
 */
function ArticlesPdfReader({ url, title }: { url: string; title: string }) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [pages, setPages] = React.useState(0);
  const [renderedCount, setRenderedCount] = React.useState(0);
  const [errText, setErrText] = React.useState('');
  // Чтобы повтор открытия того же PDF не попадал в кэш битой страницы
  const retryKeyRef = React.useRef(0);

  React.useEffect(() => {
    let cancelled = false;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const clearWatchdog = () => {
      try {
        if (watchdog !== undefined) clearTimeout(watchdog);
      } catch {
        /* ignore */
      }
    };
    const markSettled = () => {
      settled = true;
      clearWatchdog();
    };

    try {
      if (hostRef.current) hostRef.current.innerHTML = '';
    } catch {
      /* ignore */
    }
    setStatus('loading');
    setPages(0);
    setRenderedCount(0);
    setErrText('');

    // Сторож — если Worker/getDocument повиснут без resolve/reject (реальное
    // поведение WebView с воркером), не висим вечно.
    try {
      watchdog = setTimeout(() => {
        if (!cancelled && !settled) {
          settled = true;
          setStatus('error');
          setErrText(
            'Превышено время ожидания (45с). Попробуйте ещё раз или откройте через «Скачать» — файл не повреждён, завис рендер WebView.',
          );
        }
      }, 45000);
    } catch {
      /* ignore */
    }

    (async () => {
      // Полифилл старого WebView — без него pdf.js v6 падает до старта
      try {
        const PC = Promise as unknown as {
          withResolvers?: () => {
            promise: Promise<unknown>;
            resolve: (v: unknown) => void;
            reject: (r?: unknown) => void;
          };
        };
        if (!PC.withResolvers) {
          PC.withResolvers = () => {
            let resolve!: (v: unknown) => void;
            let reject!: (r?: unknown) => void;
            const promise = new Promise<unknown>((res, rej) => {
              resolve = res as (v: unknown) => void;
              reject = rej;
            });
            return { promise, resolve, reject };
          };
        }
      } catch {
        /* ignore */
      }

      // fetch с таймаутом — capacitor://localhost иногда виснет без ответа
      const ac = (() => {
        try {
          return new AbortController();
        } catch {
          return null as unknown as AbortController;
        }
      })();
      let fetchTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        fetchTimer = setTimeout(() => {
          try {
            ac.abort();
          } catch {
            /* ignore */
          }
        }, 15000);
      } catch {
        /* ignore */
      }
      let buf: ArrayBuffer;
      try {
        const res = await fetch(url + (url.includes('?') ? '&' : '?') + `v=${retryKeyRef.current}`, {
          signal: ac?.signal,
          cache: 'no-store',
        } as RequestInit);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buf = await res.arrayBuffer();
      } catch (e) {
        if (!cancelled) {
          markSettled();
          setStatus('error');
          setErrText(e instanceof Error ? e.message : String(e));
        }
        return;
      } finally {
        try {
          if (fetchTimer !== undefined) clearTimeout(fetchTimer);
        } catch {
          /* ignore */
        }
      }

      let pdfjsLib: any;
      try {
        pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      } catch (e) {
        if (!cancelled) {
          markSettled();
          setStatus('error');
          setErrText(e instanceof Error ? e.message : String(e));
        }
        return;
      }

      const data = new Uint8Array(buf);
      const native = isNativeApp();
      let pdf: any;
      if (native) {
        // На native — строго без воркера: создание Worker виснет без reject
        try {
          pdf = await (pdfjsLib as any).getDocument({ data, disableWorker: true }).promise;
        } catch (e) {
          if (!cancelled) {
            markSettled();
            setStatus('error');
            setErrText(e instanceof Error ? e.message : String(e));
          }
          return;
        }
      } else {
        try {
          if (typeof Worker !== 'undefined') {
            const { resolvePdfjsWorkerSrc } = await import('../../engines/ocr-assets');
            const resolved = await resolvePdfjsWorkerSrc();
            // В тесте resolvePdfjsWorkerSrc замокан и без 15с — не ждём
            pdfjsLib.GlobalWorkerOptions.workerSrc = resolved.workerSrc;
          }
        } catch {
          /* без воркера */
        }
        try {
          pdf = await pdfjsLib.getDocument({ data }).promise;
        } catch (workerError) {
          try {
            pdf = await (pdfjsLib as any).getDocument({ data, disableWorker: true }).promise;
          } catch {
            if (!cancelled) {
              markSettled();
              setStatus('error');
              setErrText(workerError instanceof Error ? workerError.message : String(workerError));
            }
            return;
          }
        }
      }
      if (cancelled) {
        try {
          await pdf.cleanup();
        } catch {
          /* ignore */
        }
        return;
      }

      // Получили документ — watchdog больше не нужен для зависания getDocument
      markSettled();
      setPages(pdf.numPages);

      // Рендерим ТОЛЬКО первую страницу сразу — чтобы UI ожил мгновенно.
      // Остальные — по требованию (кнопка) или лениво на скролле, с yield между страницами.
      const dpr = 1; // 1×: DPR 2 на PDF-странице даёт 4× пикселей → OOM/фриз на слабых девайсах
      let rendered = 0;
      const renderPage = async (idx: number) => {
        const page = await pdf.getPage(idx);
        const hostW = hostRef.current?.clientWidth || scrollRef.current?.clientWidth || 360;
        const v1 = page.getViewport({ scale: 1 });
        const cssScale = hostW > 0 ? Math.min(1.4, hostW / v1.width) : 1;
        const viewport = page.getViewport({ scale: cssScale * dpr });
        const canvas = document.createElement('canvas');
        canvas.className = 'articles-pdf-canvas';
        canvas.setAttribute('aria-label', `Страница ${idx} из ${pdf.numPages}`);
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        await page.render({ canvas, viewport }).promise;
        if (cancelled) return false;
        const wrap = document.createElement('div');
        wrap.className = 'articles-pdf-page';
        wrap.dataset.page = String(idx);
        wrap.appendChild(canvas);
        const badge = document.createElement('div');
        badge.className = 'articles-pdf-badge';
        badge.textContent = `Стр. ${idx} / ${pdf.numPages}`;
        wrap.appendChild(badge);
        hostRef.current?.appendChild(wrap);
        if (idx < pdf.numPages) {
          const gap = document.createElement('div');
          gap.className = 'articles-pdf-gap';
          hostRef.current?.appendChild(gap);
        }
        rendered += 1;
        setRenderedCount(rendered);
        setStatus('ready');
        // Даём WebView отрисовать кадр — иначе цикл страниц фризит UI
        await new Promise<void>((r) => {
          try {
            requestAnimationFrame(() => r());
          } catch {
            setTimeout(r, 16);
          }
        });
        return true;
      };

      try {
        await renderPage(1);
      } catch {
        try {
          const stub = document.createElement('div');
          stub.className = 'articles-pdf-stub';
          stub.textContent = 'Страница 1 не отобразилась — скачайте файл кнопкой выше';
          hostRef.current?.appendChild(stub);
        } catch {
          /* ignore */
        }
      }
      // Остальные страницы — не блокируем. Догрузим лениво (кнопка + авто-дозагрузка при скролле)
      if (!cancelled && pdf.numPages > 1) {
        // Авто-дозагрузка следующих страниц, но с паузой — UI не виснет
        for (let i = 2; i <= pdf.numPages; i++) {
          if (cancelled) break;
          // Пауза между страницами особенно важна на Android
          await new Promise<void>((r) => setTimeout(r, 80));
          if (cancelled) break;
          try {
            await renderPage(i);
          } catch {
            try {
              const stub = document.createElement('div');
              stub.className = 'articles-pdf-stub';
              stub.textContent = `Страница ${i} не отобразилась — скачайте файл кнопкой выше`;
              hostRef.current?.appendChild(stub);
            } catch {
              /* ignore */
            }
          }
        }
      }
      if (!cancelled && rendered === 0) {
        setStatus('error');
        setErrText('Не удалось отрендерить ни одной страницы');
      }
      try {
        await pdf.cleanup();
      } catch {
        /* ignore */
      }
    })();

    return () => {
      cancelled = true;
      clearWatchdog();
      try {
        if (hostRef.current) hostRef.current.innerHTML = '';
      } catch {
        /* ignore */
      }
    };
  }, [url]);

  if (status === 'error') {
    return (
      <div className="articles-pdf-frame articles-pdf-native articles-pdf-error" data-status="error" title={title}>
        <div className="articles-pdf-error__title">Не удалось открыть PDF внутри приложения</div>
        <div className="articles-pdf-error__text">{errText || 'Ошибка загрузки документа'}</div>
        <div className="articles-pdf-error__hint">
          Попробуйте ещё раз или воспользуйтесь кнопками «Скачать» / «Открыть снаружи».
        </div>
        <button
          type="button"
          className="lx-btn lx-btn--primary articles-pdf-error__retry"
          onClick={() => {
            retryKeyRef.current += 1;
            setStatus('loading');
            setErrText('');
            if (hostRef.current) hostRef.current.innerHTML = '';
            setRenderedCount(0);
            setPages(0);
            // хак: дергаем эффект через перерисовку хоста
            setTimeout(() => {
              try {
                window.dispatchEvent(new Event('resize'));
              } catch {
                /* ignore */
              }
            }, 0);
          }}
        >
          <Icon name="refresh" size={15} />
          <span>Попробовать ещё раз</span>
        </button>
      </div>
    );
  }
  return (
    <div className="articles-pdf-native-wrap">
      {(status === 'loading' || pages === 0) && (
        <div className="articles-pdf-status">
          <Icon name="clock" size={13} />
          <span>
            Открываем PDF… {renderedCount > 0 ? `готово ${renderedCount}/${pages || '?'}` : 'рендерим первую страницу'}
          </span>
        </div>
      )}
      {status === 'ready' && pages > 1 && renderedCount < pages && (
        <div className="articles-pdf-status articles-pdf-status--row">
          <span>
            Показано {renderedCount}/{pages} стр.
          </span>
          <span className="articles-pdf-status__muted">Догружаем…</span>
        </div>
      )}
      <div ref={scrollRef} className="articles-pdf-scroll">
        <div ref={hostRef} className="articles-pdf-frame articles-pdf-native" data-status={status} title={title} />
      </div>
    </div>
  );
}

export const ArticlesScreen: React.FC = () => {
  const [initialUI] = useState<ArticlesUIState>(() => loadArticlesUI());
  const [page, setPage] = useState<'hero' | 'list'>(initialUI.page);
  const [listSection, setListSection] = useState<string>(initialUI.listSection);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialUI.category);
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>(initialUI.sortDir);

  // Персист UI: переключение вкладок размонтирует экран — возвращаемся туда же.
  React.useEffect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({ page, listSection, category, sortDir }));
    } catch {
      /* quota — только сессия */
    }
  }, [page, listSection, category, sortDir]);
  const [readingArticle, setReadingArticle] = useState<ArticleManifestEntry | null>(null);
  const [pdfViewer, setPdfViewer] = useState<string | null>(null);
  const [pdfTitle, setPdfTitle] = useState<string>('PDF-документ');
  const [saved, setSaved] = useState<string[]>(() => loadSavedArticles());
  const [copied, setCopied] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => loadRecentArticleIds());

  const rememberLast = (id: string) => {
    if (!id) return;
    setRecent(pushRecentArticleId(id));
    try {
      localStorage.setItem(LAST_KEY, id);
    } catch {
      /* quota — только сессия */
    }
  };

  React.useEffect(() => {
    if (readingArticle?.id) rememberLast(readingArticle.id);
  }, [readingArticle?.id]);
  const [readerFont, setReaderFont] = useState<number>(() => loadReaderFont());
  const [readProgress, setReadProgress] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds());
  const readerBodyRef = React.useRef<HTMLDivElement | null>(null);
  const changeReaderFont = (delta: number) => {
    setReaderFont((prev) => {
      const i = Math.max(0, Math.min(READER_FONT_STEPS.length - 1, READER_FONT_STEPS.indexOf(prev) + delta));
      const next = READER_FONT_STEPS[i];
      try {
        localStorage.setItem(READER_FONT_KEY, String(next));
      } catch {
        /* quota — только сессия */
      }
      return next;
    });
  };
  const onReaderScroll = () => {
    const el = readerBodyRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (el.scrollTop / max) * 100)) : 0;
    setReadProgress(pct);
    setShowTop(el.scrollTop > 400);
    // Доскроллил до конца — статья считается прочитанной.
    if (max > 0 && readingArticle && pct >= 98 && !readIds.includes(readingArticle.id)) {
      setReadIds(markReadId(readingArticle.id, readIds));
    }
  };

  const scrollReaderTop = () => {
    const el = readerBodyRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      try {
        el.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      } catch {
        /* fallthrough — старый WebView */
      }
    }
    el.scrollTop = 0;
  };
  const [offline, setOffline] = useState(() => {
    try {
      return typeof navigator !== 'undefined' && navigator.onLine === false;
    } catch {
      return false;
    }
  });

  React.useEffect(() => {
    setReadProgress(0);
    setShowTop(false);
    readerBodyRef.current?.scrollTo?.(0, 0);
  }, [readingArticle?.id]);

  React.useEffect(() => {
    if (!isNativeApp()) return;
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const articles = useMemo(() => {
    let list = getSortedArticles();
    if (listSection === 'new') list = list.slice(0, 3);
    else if (listSection === 'recommended') list = rankRecommended(list, recent);
    if (category === 'saved') list = list.filter((a) => saved.includes(a.id));
    else if (category !== 'all') list = list.filter((a) => a.category === category);
    if (search.trim()) {
      const q = normQuery(search);
      list = list.filter(
        (a) =>
          foldSearch(a.title).includes(q) ||
          foldSearch(a.description).includes(q) ||
          a.tags.some((t) => foldSearch(t).includes(q)) ||
          foldSearch(a.content || '').includes(q),
      );
    }
    // Сортировка: в «Новых» всегда свежие сверху по определению, иначе — по переключателю.
    if (sortDir === 'asc' && listSection !== 'new') list = [...list].reverse();
    return list;
  }, [category, search, listSection, saved, sortDir, recent]);

  const openPDFExternal = async (url: string) => {
    // АПК: window.open/Telegram-openLink в Capacitor WebView PDF не покажут
    // (тот же пустой экран). Сохраняем файл в Documents + системный Share —
    // откроется штатной читалкой устройства.
    if (isNativeApp()) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const name = decodeURIComponent(url.split('/').pop() || 'article.pdf');
        const { saveBlobApk } = await import('../../core/apk-share');
        await saveBlobApk(name, blob);
        return;
      } catch {
        /* fallback ниже */
      }
    }
    const tg = (window as unknown as { Telegram?: { WebApp?: { openLink?: (u: string) => void } } }).Telegram?.WebApp;
    if (tg?.openLink) {
      tg.openLink(window.location.origin + url);
    } else {
      window.open(url, '_blank');
    }
  };

  /** Скачать PDF: native — Documents + Share, web — классический <a download>. */
  const downloadPDF = async (url: string) => {
    if (!isNativeApp()) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const name = decodeURIComponent(url.split('/').pop() || 'article.pdf');
      const { saveBlobApk } = await import('../../core/apk-share');
      await saveBlobApk(name, blob);
    } catch {
      /* тихо: файл и так доступен через «Открыть снаружи» */
    }
  };

  const openPDF = (url: string, title?: string, id?: string) => {
    setPdfTitle(title || 'PDF-документ');
    setPdfViewer(url);
    if (id) rememberLast(id);
  };

  const resumeEntry = (a: ArticleManifestEntry) => {
    setPage('list');
    if (a.content_type === 'pdf') openPDF(a.file_url || '', a.title, a.id);
    else setReadingArticle(a);
  };

  /** Единая точка открытия: PDF — в inline-просмотр, markdown — в читалку. */
  const activateArticle = (a: ArticleManifestEntry) => {
    if (a.content_type === 'pdf') {
      setReadingArticle(null);
      openPDF(a.file_url || '', a.title, a.id);
    } else {
      setReadingArticle(a);
    }
  };

  const activateKeyDown = (a: ArticleManifestEntry) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activateArticle(a);
    }
  };

  const copyArticleLink = async (a: ArticleManifestEntry) => {
    const text = `${a.title} — Health Engine · Статьи`;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const scrollToToc = (id: string) => {
    const root = readerBodyRef.current;
    if (!root) return;
    const el = root.querySelector(`#${CSS.escape(id)}`);
    if (el && (el as HTMLElement).scrollIntoView) {
      (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const goToList = (section: string) => {
    setListSection(section);
    setPage('list');
  };

  const nativeUi = isNativeApp();

  if (page === 'hero') {
    const entries = recent
      .map((id) => ARTICLES_MANIFEST.find((a) => a.id === id))
      .filter((a): a is ArticleManifestEntry => Boolean(a));
    const last = entries[0];
    const tail = entries.slice(1, 3);
    return (
      <div className="articles-hero w2d-articles-hero">
        <HeroImg
          webp="/articles-hero.webp?v=20250827h"
          src="/articles-hero.png?v=20250827h"
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="hero-fullscreen-img articles-hero__img"
        />
        <div className="articles-hero__scrim" aria-hidden="true" />
        <div className="articles-hero__body">
          <div className="articles-hero__intro">
            <span className="articles-hero__badge">
              <Icon name="bookOpen" size={12} />
              <span>БАЗА ЗНАНИЙ</span>
            </span>
            <h1 className="articles-hero-title lx-display">Статьи</h1>
            <p className="articles-hero-sub">
              Фармакология · Анализы · Тренировки · Питание · Поддержка — концентрат практики и науки
            </p>
            <div className="articles-hero__meta">
              <span className="articles-hero__chip">{ARTICLES_MANIFEST.length} материалов</span>
              <span className="articles-hero__chip">{CATEGORIES.length - 1} категорий</span>
              <span className="articles-hero__chip articles-hero__chip--accent">Еженедельно</span>
            </div>
          </div>
          <div className="articles-hero-cards">
            {ARTICLE_SECTIONS.map((s) => (
              <button
                type="button"
                key={s.id}
                onClick={() => goToList(s.id)}
                className="articles-hero-card"
                data-id={s.id}
                data-tone={s.id}
              >
                <span className="articles-hero-card__icon" aria-hidden="true">
                  <Icon name={s.icon} size={19} />
                </span>
                <span className="articles-hero-card__text">
                  <span className="articles-hero-card__title">{s.title}</span>
                  <span className="articles-hero-card__desc">
                    {s.desc} · {s.id === 'new' ? Math.min(3, ARTICLES_MANIFEST.length) : ARTICLES_MANIFEST.length} ст.
                  </span>
                </span>
                <span className="articles-hero-card__go" aria-hidden="true">
                  <Icon name="chevronRight" size={14} />
                </span>
              </button>
            ))}
            {last && (
              <>
                <button
                  type="button"
                  key="continue"
                  onClick={() => resumeEntry(last)}
                  className="articles-hero-continue"
                  data-id="continue"
                >
                  <span className="articles-hero-continue__icon" data-cat={last.category} aria-hidden="true">
                    <Icon name="play" size={16} />
                  </span>
                  <span className="articles-hero-continue__text">
                    <span className="articles-hero-continue__overline">Продолжить чтение</span>
                    <span className="articles-hero-continue__title">{last.title}</span>
                  </span>
                  <span className="articles-hero-continue__cta">Читать</span>
                </button>
                {tail.length > 0 && (
                  <div className="articles-hero-recent">
                    <div className="articles-hero-recent__label">Недавно</div>
                    {tail.map((a) => (
                      <button
                        type="button"
                        key={`recent-${a.id}`}
                        onClick={() => resumeEntry(a)}
                        className="articles-hero-recent-item"
                      >
                        <Icon name="refresh" size={13} />
                        <span className="articles-hero-recent-item__title">{a.title}</span>
                        <Icon name="chevronRight" size={14} />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const categoryRailItems: SegmentedRailItem[] = [];
  if (nativeUi) {
    categoryRailItems.push({
      id: 'saved',
      label: 'Сохранённые',
      icon: 'bookmark',
      badge: saved.length > 0 ? saved.length : undefined,
      ariaLabel: 'Сохранённые статьи',
    });
  }
  for (const c of CATEGORIES) {
    const count =
      c.value === 'all' ? ARTICLES_MANIFEST.length : ARTICLES_MANIFEST.filter((x) => x.category === c.value).length;
    categoryRailItems.push({ id: c.value, label: c.label, icon: c.icon, badge: count });
  }

  const listTitle =
    category === 'saved'
      ? 'Сохранённые'
      : listSection === 'new'
        ? 'Новые статьи'
        : listSection === 'recommended'
          ? 'Рекомендуемое'
          : 'Все статьи';
  const listCatLabel =
    category !== 'all' && category !== 'saved' ? CATEGORIES.find((c) => c.value === category)?.label : null;
  const listSubtitle = `${listCatLabel ? `${listCatLabel} · ` : ''}${articles.length} ст.${listSection === 'new' && category === 'all' ? ' · свежие сверху' : ''}${listSection === 'recommended' && recent.length > 0 ? ' · под ваши темы' : ''}`;

  return (
    <div className="screen articles-list w2d-articles">
      {/* Верхняя строка списка: назад к категориям, офлайн-бейдж, счётчик */}
      <div className="articles-toolbar">
        <LxButton
          variant="ghost"
          size="sm"
          className="articles-back"
          icon="chevronLeft"
          onClick={() => setPage('hero')}
          aria-label="Назад к категориям"
        >
          Категории
        </LxButton>
        <div className="articles-toolbar__spacer" />
        {nativeUi && offline && (
          <LxBadge tone="warn" icon="cloud" className="articles-offline">
            Офлайн · читалка доступна
          </LxBadge>
        )}
        <LxBadge plain className="articles-count">
          {articles.length} ст.
        </LxBadge>
      </div>

      {/* Фильтры — поиск + SegmentedRail категорий */}
      <div className="articles-filterbar">
        <div className="articles-search-wrap">
          <span className="articles-search__icon" aria-hidden="true">
            <Icon name="search" size={16} />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск — заголовок, тег или слово из текста..."
            aria-label="Поиск по статьям"
            className="articles-search"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Очистить поиск"
              className="articles-search__clear lx-btn lx-btn--ghost lx-btn--icon"
            >
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <div className="articles-chips">
          <SegmentedRail
            items={categoryRailItems}
            value={category}
            onChange={(next) => setCategory(next)}
            ariaLabel="Категории статей"
            idPrefix="articles-cat"
            panelId={(id) => `articles-panel-${id}`}
            sticky={false}
            className="articles-rail"
          />
        </div>
      </div>

      {/* PDF Viewer — INLINE внутри приложения (iframe + фолбэк наружу) */}
      {pdfViewer && (
        <div className="articles-pdf">
          <div className="articles-pdf__bar">
            <span className="articles-pdf__title-wrap">
              <span className="articles-pdf__icon" aria-hidden="true">
                <Icon name="file" size={15} />
              </span>
              <span className="articles-pdf__title">{pdfTitle}</span>
              <LxBadge tone="danger" plain className="articles-pdf__badge">
                PDF · внутри
              </LxBadge>
            </span>
            <div className="articles-pdf__actions">
              {nativeUi ? (
                <LxButton
                  variant="default"
                  size="sm"
                  iconOnly
                  icon="download"
                  aria-label="Скачать PDF"
                  className="articles-pdf-download"
                  onClick={() => downloadPDF(pdfViewer)}
                />
              ) : (
                <a
                  href={pdfViewer}
                  download
                  aria-label="Скачать PDF"
                  className="articles-pdf-download lx-btn lx-btn--sm lx-btn--icon"
                >
                  <Icon name="download" size={16} />
                </a>
              )}
              <LxButton
                variant="primary"
                size="sm"
                icon="globe"
                onClick={() => openPDFExternal(pdfViewer)}
                aria-label="Открыть PDF в браузере"
              >
                {nativeUi ? 'Читалка' : 'Браузер'}
              </LxButton>
              <button
                type="button"
                onClick={() => setPdfViewer(null)}
                aria-label="Закрыть PDF"
                className="articles-iconbtn lx-btn lx-btn--ghost lx-btn--icon"
              >
                <Icon name="x" size={18} />
              </button>
            </div>
          </div>
          <div className="articles-pdf__body">
            {nativeUi ? (
              <ArticlesPdfReader url={pdfViewer} title={pdfTitle} />
            ) : (
              <iframe className="articles-pdf-frame" src={pdfViewer} title={pdfTitle} allowFullScreen />
            )}
            <div className="articles-pdf__foot">
              <span className="articles-pdf__hint">Не видно документ?</span>
              <LxButton variant="default" size="sm" onClick={() => openPDFExternal(pdfViewer)}>
                Открыть снаружи
              </LxButton>
            </div>
          </div>
        </div>
      )}

      {/* Полноэкранная читалка — Lumen Ledger v2 */}
      {readingArticle &&
        (() => {
          const catLabel =
            CATEGORIES.find((c) => c.value === readingArticle.category)?.label || readingArticle.category;
          const toc = extractArticleToc(readingArticle.content || '');
          const mins = estimateReadTime(readingArticle.content || '');
          const initial = (readingArticle.authorName || 'H').trim().charAt(0).toUpperCase();
          const order = articles.length > 0 ? articles : getSortedArticles();
          const idx = order.findIndex((a) => a.id === readingArticle.id);
          const prev = idx > 0 ? order[idx - 1] : null;
          const nextEntry = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null;
          const related = rankUnreadFirst(
            ARTICLES_MANIFEST.filter((a) => a.id !== readingArticle.id && a.category === readingArticle.category),
            recent,
          ).slice(0, 3);
          const savedOn = saved.includes(readingArticle.id);
          return (
            <div className="articles-reader">
              <div className="articles-reader-bar">
                <button
                  type="button"
                  onClick={() => setReadingArticle(null)}
                  aria-label="Назад к списку статей"
                  className="articles-iconbtn lx-btn lx-btn--ghost lx-btn--icon"
                >
                  <Icon name="chevronLeft" size={20} />
                </button>
                <div className="articles-reader-bar__titles">
                  <div className="articles-reader-bar__title">{readingArticle.title}</div>
                  <div className="articles-reader-bar__meta">
                    <span className="articles-cat-dot" data-cat={readingArticle.category} aria-hidden="true">
                      <Icon name={CAT_ICON[readingArticle.category] || 'file'} size={11} />
                    </span>
                    <span>{catLabel}</span>
                    <span className="articles-dot" aria-hidden="true">
                      ·
                    </span>
                    <span>{mins} мин</span>
                    <span className="articles-dot" aria-hidden="true">
                      ·
                    </span>
                    <span>{readingArticle.date}</span>
                  </div>
                </div>
                <span className="articles-reader-mini">{mins}′</span>
                <span className="articles-progress-label lx-num">{Math.round(readProgress)}%</span>
                <button
                  type="button"
                  onClick={() => copyArticleLink(readingArticle)}
                  aria-label="Скопировать название статьи"
                  title={copied ? 'Скопировано!' : 'Скопировать название'}
                  className="articles-iconbtn lx-btn lx-btn--ghost lx-btn--icon"
                  data-copied={copied ? 'true' : undefined}
                >
                  <Icon name={copied ? 'check' : 'share'} size={16} />
                </button>
                {/* Закладка — только native: контракт волны D (см. чип выше) */}
                {nativeUi && (
                  <button
                    type="button"
                    onClick={() => setSaved(toggleSavedArticle(readingArticle.id))}
                    aria-label={savedOn ? 'Убрать из сохранённых' : 'Сохранить статью'}
                    className="article-bookmark articles-iconbtn lx-btn lx-btn--ghost lx-btn--icon"
                    data-active={savedOn}
                  >
                    <Icon name="bookmark" size={17} />
                  </button>
                )}
              </div>

              <progress className="articles-progress" max={100} value={readProgress} aria-label="Прогресс чтения" />

              <div ref={readerBodyRef} onScroll={onReaderScroll} className="articles-reader-body">
                {/* Обложка статьи — журнальная шапка */}
                <div className="articles-reader-cover" data-cat={readingArticle.category}>
                  <div className="articles-reader-cover__meta">
                    <button
                      type="button"
                      onClick={() => {
                        setReadingArticle(null);
                        setSearch('');
                        setCategory(readingArticle.category);
                      }}
                      aria-label={`Все статьи категории ${catLabel}`}
                      className="articles-cover-cat"
                    >
                      <Icon name={CAT_ICON[readingArticle.category] || 'file'} size={13} />
                      <span>{catLabel}</span>
                      <Icon name="chevronRight" size={12} />
                    </button>
                    <LxBadge plain icon="clock">
                      {mins} мин
                    </LxBadge>
                    <LxBadge plain icon="calendar">
                      {readingArticle.date}
                    </LxBadge>
                  </div>
                  <ScreenHeader
                    className="articles-reader-cover__header"
                    title={readingArticle.title}
                    subtitle={readingArticle.description}
                    as="h1"
                  />
                  <div className="articles-reader-author">
                    <span className="articles-reader-avatar" data-cat={readingArticle.category} aria-hidden="true">
                      {initial}
                    </span>
                    <span className="articles-reader-author__text">
                      <span className="articles-reader-author__name">{readingArticle.authorName}</span>
                      <span className="articles-reader-author__note">Проверено редакцией · Health Engine</span>
                    </span>
                  </div>
                  <div className="articles-reader-cover__rule" aria-hidden="true" />
                </div>

                {/* Содержание — от 2 разделов; одиночный § — шум, а не навигация */}
                {toc.length > 1 && (
                  <nav className="articles-toc" aria-label="Содержание статьи">
                    <div className="articles-toc__label">§ Содержание</div>
                    <div className="articles-toc__list">
                      {toc.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => scrollToToc(t.id)}
                          className="articles-toc__link"
                        >
                          {t.title}
                        </button>
                      ))}
                    </div>
                  </nav>
                )}

                <div className="articles-reader-content">
                  <div
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(
                        stripDuplicateTitle(readingArticle.content || '', readingArticle.title),
                        readerFont,
                      ),
                    }}
                  />
                </div>

                <div className="articles-reader-bottom">
                  {readingArticle.tags.length > 0 && (
                    <div className="articles-reader-tags">
                      {readingArticle.tags.map((t) => (
                        <span key={t} className="articles-tag">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  {(prev || nextEntry) && (
                    <div className="articles-nav">
                      <button
                        type="button"
                        onClick={() => prev && activateArticle(prev)}
                        disabled={!prev}
                        aria-label="Предыдущая статья"
                        className="articles-nav-prev articles-nav__btn"
                      >
                        <Icon name="chevronLeft" size={14} />
                        <span>{prev ? prev.title.slice(0, 26) : 'Начало'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => nextEntry && activateArticle(nextEntry)}
                        disabled={!nextEntry}
                        aria-label="Следующая статья"
                        className="articles-nav-next articles-nav__btn"
                      >
                        <span>{nextEntry ? nextEntry.title.slice(0, 26) : 'Конец'}</span>
                        <Icon name="chevronRight" size={14} />
                      </button>
                    </div>
                  )}

                  {related.length > 0 && (
                    <div className="articles-related">
                      <div className="articles-related__label">Читайте также</div>
                      <div className="articles-related__list">
                        {related.map((r) => (
                          <div
                            key={r.id}
                            role="button"
                            tabIndex={0}
                            aria-label={r.title}
                            onClick={() => activateArticle(r)}
                            onKeyDown={activateKeyDown(r)}
                            className="articles-related__item"
                            data-cat={r.category}
                          >
                            <span className="articles-cat-dot" data-cat={r.category} aria-hidden="true">
                              <Icon name={CAT_ICON[r.category] || 'file'} size={14} />
                            </span>
                            <span className="articles-related__text">
                              <span className="articles-related__title">{r.title}</span>
                              <span className="articles-related__meta">
                                {r.content_type === 'pdf' ? 'PDF · внутри' : `${estimateReadTime(r.content || '')} мин`}{' '}
                                · {r.date}
                              </span>
                            </span>
                            <Icon name="chevronRight" size={14} />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="articles-reader-disclaimer">
                    <span className="articles-reader-disclaimer__icon" aria-hidden="true">
                      <Icon name="checkCircle" size={16} />
                    </span>
                    <span>
                      Материал подготовлен командой Health Engine. Не является медицинской рекомендацией —
                      проконсультируйтесь с врачом.
                    </span>
                  </div>
                  <div className="articles-reader-foot">Health Engine · {readingArticle.date}</div>
                </div>
              </div>

              {/* Кнопка «Наверх» — видна после прокрутки */}
              {showTop && (
                <button
                  type="button"
                  onClick={scrollReaderTop}
                  aria-label="Наверх к началу статьи"
                  className="articles-top articles-iconbtn lx-btn lx-btn--default lx-btn--icon"
                >
                  <Icon name="arrowUp" size={18} />
                </button>
              )}

              {/* Плавающая панель размера шрифта — читабельность на телефоне */}
              <div className="articles-fontbar">
                <button
                  type="button"
                  onClick={() => changeReaderFont(-1)}
                  disabled={readerFont <= READER_FONT_STEPS[0]}
                  aria-label="Уменьшить шрифт"
                  className="articles-fontbar__btn"
                >
                  A−
                </button>
                <span className="articles-fontbar__value lx-num" aria-live="polite">
                  {readerFont}
                </span>
                <button
                  type="button"
                  onClick={() => changeReaderFont(1)}
                  disabled={readerFont >= READER_FONT_STEPS[READER_FONT_STEPS.length - 1]}
                  aria-label="Увеличить шрифт"
                  className="articles-fontbar__btn"
                >
                  A+
                </button>
              </div>
            </div>
          );
        })()}

      {/* Empty state */}
      {articles.length === 0 && (
        <div className="articles-empty">
          <span className="articles-empty__icon" aria-hidden="true">
            <Icon name="inbox" size={26} />
          </span>
          <div className="articles-empty__title">{category === 'saved' ? 'Пока пусто' : 'Статьи не найдены'}</div>
          <div className="articles-empty__text">
            {category === 'saved'
              ? 'Откройте любую статью и нажмите «Сохранить» — она останется для офлайн-чтения.'
              : 'Попробуйте изменить запрос или сбросить фильтры — покажем всё снова.'}
          </div>
          <LxButton
            variant="default"
            size="sm"
            icon="refresh"
            onClick={() => {
              setSearch('');
              setCategory('all');
            }}
          >
            Сбросить фильтры
          </LxButton>
        </div>
      )}

      {/* Заголовок раздела — контекст выдачи */}
      <ScreenHeader
        as="h2"
        className="articles-list-title"
        title={listTitle}
        subtitle={listSubtitle}
        actions={
          listSection !== 'new' ? (
            <LxButton
              variant="ghost"
              size="sm"
              className="articles-sort"
              icon="list"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              aria-label="Порядок сортировки"
            >
              {sortDir === 'desc' ? 'Новые' : 'Старые'}
            </LxButton>
          ) : undefined
        }
      />

      {/* Featured — материал номера (без фильтров) */}
      {category === 'all' &&
        !search.trim() &&
        articles.length > 1 &&
        (() => {
          const f = articles[0];
          const isPDF = f.content_type === 'pdf';
          return (
            <div
              key={`featured-${f.id}`}
              data-featured="true"
              role="button"
              tabIndex={0}
              aria-label={f.title}
              onClick={() => activateArticle(f)}
              onKeyDown={activateKeyDown(f)}
              className="articles-featured"
              data-cat={f.category}
            >
              <div className="articles-featured__body">
                <div className="articles-featured__badges">
                  <span className="articles-featured__flag">Материал номера</span>
                  <LxBadge plain>{isPDF ? 'PDF · внутри' : `${estimateReadTime(f.content || '')}′ чтения`}</LxBadge>
                </div>
                <div className="articles-featured__title">{f.title}</div>
                <div className="articles-featured__desc">{f.description}</div>
                <div className="articles-featured__foot">
                  <span className="articles-featured__author">
                    {f.authorName.replace('Health Engine Team', 'HE Team')} · {f.date}
                  </span>
                  <span className="articles-cta">
                    {isPDF ? 'Открыть PDF внутри' : 'Читать'}
                    <Icon name="chevronRight" size={14} />
                  </span>
                </div>
              </div>
              <div className="articles-featured__rule" aria-hidden="true" />
            </div>
          );
        })()}

      {/* Article cards — magazine grid */}
      <div className="articles-grid">
        {(category === 'all' && !search.trim() && articles.length > 1 ? articles.slice(1) : articles).map((article) => {
          const catLabel = CATEGORIES.find((c) => c.value === article.category)?.label || article.category;
          const catIcon: IconName = CAT_ICON[article.category] || 'file';
          const readTime = article.content ? estimateReadTime(article.content) : 0;
          const isPDF = article.content_type === 'pdf';
          const savedOn = saved.includes(article.id);

          return (
            <div
              key={article.id}
              role="button"
              tabIndex={0}
              aria-label={article.title}
              onClick={() => activateArticle(article)}
              onKeyDown={activateKeyDown(article)}
              className="articles-card"
              data-cat={article.category}
            >
              <div className="articles-card__rule" data-pdf={isPDF ? 'true' : undefined} aria-hidden="true" />
              {/* Быстрое сохранение — только native (контракт волны D: сохранённые = офлайн-фича АПК) */}
              {nativeUi && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSaved(toggleSavedArticle(article.id));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                  }}
                  aria-label={savedOn ? 'Убрать из сохранённых' : 'Сохранить статью'}
                  className="article-card-save lx-btn lx-btn--ghost lx-btn--icon"
                  data-active={savedOn}
                >
                  <Icon name="bookmark" size={17} />
                </button>
              )}
              <div className="articles-card__body">
                <div className="articles-card__top">
                  <span className="articles-cat" data-cat={article.category}>
                    <Icon name={catIcon} size={12} />
                    <span>{catLabel}</span>
                  </span>
                  {isPDF ? (
                    <LxBadge tone="danger" plain>
                      PDF
                    </LxBadge>
                  ) : (
                    <LxBadge plain icon="clock">
                      {readTime}′
                    </LxBadge>
                  )}
                </div>
                <div className="articles-card__title">{highlightMatch(article.title, search)}</div>
                <div className="articles-card__desc">{highlightMatch(article.description, search)}</div>
                <div className="articles-card__meta">
                  {readIds.includes(article.id) && <Icon name="check" size={13} label="Прочитано" />}
                  <span className="articles-card__date">{article.date}</span>
                  <span className="articles-card__author">
                    {article.authorName.replace('Health Engine Team', 'HE Team')}
                  </span>
                </div>
              </div>
              <div className="articles-card__foot">
                <span className="articles-card__more">
                  {isPDF ? (
                    <>
                      <Icon name="file" size={12} />
                      <span>Читать внутри</span>
                    </>
                  ) : (
                    <span>Читать</span>
                  )}
                  <Icon name="chevronRight" size={12} />
                </span>
                {nativeUi && savedOn && (
                  <span className="articles-card__saved" aria-label="Сохранена">
                    <Icon name="bookmark" size={13} />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer stats */}
      <div className="articles-footer">
        <div className="articles-footer__pill">
          <span className="articles-footer__item">
            <Icon name="bookOpen" size={13} /> {ARTICLES_MANIFEST.length}
          </span>
          <span className="articles-dot" aria-hidden="true" />
          <span className="articles-footer__item">
            <Icon name="file" size={13} /> {ARTICLES_MANIFEST.filter((a) => a.content_type === 'pdf').length} PDF
          </span>
          <span className="articles-dot" aria-hidden="true" />
          <span className="articles-footer__item">
            <Icon name="notebook" size={13} /> {ARTICLES_MANIFEST.filter((a) => a.content_type === 'markdown').length}
          </span>
        </div>
      </div>
    </div>
  );
};
