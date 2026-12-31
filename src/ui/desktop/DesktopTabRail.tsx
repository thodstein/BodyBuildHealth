/**
 * DesktopTabRail.tsx — лента рабочих вкладок Windows-оболочки (40px,
 * Precision Glass Workspace §11.4.2–11.4.3).
 *
 * Показывает все открытые вкладки рабочего пространства: pinned (без
 * крестика), singleton/transient (крестик), preview (курсив), dirty (точка).
 * Поддерживает перестановку drag-and-drop (и клавиатурную альтернативу через
 * контекстное меню), закрытие средней кнопкой, контекстное меню, «⋯»-меню
 * (все вкладки / вернуть закрытую / split) и горизонтальную прокрутку колесом.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import type { WorkspacePaneId, WorkspaceRoute, WorkspaceSection, WorkspaceTab } from '../../core/desktop-workspace';
import { sectionLabel } from '../../core/desktop-workspace';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';
import { DesktopTabPreview } from './DesktopTabPreview';

const TAB_DRAG_MIME = 'application/x-he-tab';
const PREVIEW_DELAY_MS = 300;
const SCROLL_STEP_PX = 200;

export type DesktopTabReorderPosition = 'before' | 'after';

/** Включён ли reduced-motion (настройка data-motion или системный prefers-reduced-motion). */
function shouldReduceMotion(): boolean {
  try {
    if (document.documentElement.getAttribute('data-motion') === 'reduced') return true;
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

const FLIP_EASING = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

export interface DesktopTabRailProps {
  /** Вкладки в порядке ленты. */
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  /** Панель, которой принадлежит активная вкладка (подсветка). */
  pane?: WorkspacePaneId;
  splitEnabled: boolean;
  /** Для вкладок второй панели — пометка data-pane="p2". */
  tabPane?: (tabId: string) => WorkspacePaneId | null;
  closedCount?: number;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onNewTab: () => void;
  onToggleSplit: () => void;
  onReorder: (tabId: string, targetTabId: string, position: DesktopTabReorderPosition) => void;
  onTogglePin?: (tabId: string) => void;
  onMoveTab?: (tabId: string, direction: -1 | 1) => void;
  onSplitTab?: (tabId: string) => void;
  onDuplicateTab?: (tabId: string) => void;
  onCloseOthers?: (tabId: string) => void;
  onCloseRight?: (tabId: string) => void;
  onReopenClosed?: () => void;
  /** Добавить/убрать маршрут вкладки в избранное (★). */
  isFavorite?: (tab: WorkspaceTab) => boolean;
  onToggleFavorite?: (tabId: string) => void;
  /** Открыть вкладку в отдельном окне (мультиокно Windows, W5-52). */
  onOpenNewWindow?: (tabId: string) => void;
}

const SECTION_ICON: Record<WorkspaceSection, DesktopIconName> = {
  home: 'home',
  training: 'training',
  nutrition: 'nutrition',
  labs: 'labs',
  risks: 'risks',
  pharma: 'pharma',
  support: 'support',
  profile: 'profile',
  notes: 'notes',
  calendar: 'calendar',
  journal: 'journal',
  coach: 'coach',
  articles: 'articles',
  marketplace: 'marketplace',
  health: 'health',
  start: 'plus',
};

const SUBTAB_LABELS_RU: Record<string, string> = {
  diary: 'Дневник',
  runtime: 'Тренировка',
  analytics: 'Аналитика',
  planner: 'Планировщик',
  intelligence: 'Интеллект тренировки',
  library: 'Библиотека',
  course: 'Курс',
  reports: 'Отчёты',
  trends: 'Тренды',
  overview: 'Обзор',
  catalog: 'Каталог',
  clinical: 'Клиника',
  calculations: 'Расчёт рисков',
  calculator: 'Калькулятор',
  protocols: 'Протоколы',
  info: 'Информация',
  symptoms: 'Симптомы',
  women: 'Женщины и ААС',
  charts: 'Графики',
  mealplan: 'Рацион',
  reference: 'Справочник',
  recipes: 'Рецепты',
  settings: 'Настройки',
  current: 'Текущие',
  risks: 'Риски и индексы',
  tz_spec: 'T3-модель',
};

const SUBTAB_LABELS_EN: Record<string, string> = {
  diary: 'Diary',
  runtime: 'Workout',
  analytics: 'Analytics',
  planner: 'Planner',
  intelligence: 'Training intelligence',
  library: 'Library',
  course: 'Course',
  reports: 'Reports',
  trends: 'Trends',
  overview: 'Overview',
  catalog: 'Catalog',
  clinical: 'Clinic',
  calculations: 'Risk calculation',
  calculator: 'Calculator',
  protocols: 'Protocols',
  info: 'Information',
  symptoms: 'Symptoms',
  women: 'Women & AAS',
  charts: 'Charts',
  mealplan: 'Meal plan',
  reference: 'Reference',
  recipes: 'Recipes',
  settings: 'Settings',
  current: 'Current',
  risks: 'Risks & indices',
  tz_spec: 'T3 model',
};

/** Подпись подраздела для крошек/ленты (null — если подраздел неизвестен). */
export function routeSubLabel(route: WorkspaceRoute, locale: 'ru' | 'en'): string | null {
  if (!route.subTab) return null;
  const map = locale === 'ru' ? SUBTAB_LABELS_RU : SUBTAB_LABELS_EN;
  return map[route.subTab] ?? null;
}

/** Человекочитаемая подпись маршрута вкладки (раздел · подраздел). */
export function tabRailSubtitle(tab: Pick<WorkspaceTab, 'route' | 'title'>, locale: 'ru' | 'en'): string {
  const section = sectionLabel(tab.route.tab, locale);
  const sub = tab.route.subTab;
  if (!sub) return section;
  const label = routeSubLabel(tab.route, locale);
  if (label) return `${section} · ${label}`;
  if (tab.title && tab.title !== section) return `${section} · ${tab.title}`;
  return section;
}

interface MenuState {
  x: number;
  y: number;
  tabId: string | null;
  mode: 'tab' | 'overflow';
}

interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  onSelect: () => void;
}

function tabIcon(tab: WorkspaceTab): DesktopIconName {
  if (tab.route.tab === 'start') return 'plus';
  return SECTION_ICON[tab.route.tab] || 'circle';
}

export const DesktopTabRail: React.FC<DesktopTabRailProps> = ({
  tabs,
  activeTabId,
  pane = 'p1',
  splitEnabled,
  tabPane,
  closedCount = 0,
  onActivate,
  onClose,
  onNewTab,
  onToggleSplit,
  onReorder,
  onTogglePin,
  onMoveTab,
  onSplitTab,
  onDuplicateTab,
  onCloseOthers,
  onCloseRight,
  onReopenClosed,
  isFavorite,
  onToggleFavorite,
  onOpenNewWindow,
}) => {
  const locale = useLocale();
  const ru = locale !== 'en';
  const scrollRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ tabId: string; position: DesktopTabReorderPosition } | null>(null);
  const [preview, setPreview] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const [scrollState, setScrollState] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimerRef.current !== null) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const hidePreview = useCallback(() => {
    clearPreviewTimer();
    setPreview((prev) => (prev ? null : prev));
  }, [clearPreviewTimer]);

  const schedulePreview = useCallback(
    (tabId: string, element: HTMLElement | null) => {
      clearPreviewTimer();
      previewTimerRef.current = setTimeout(() => {
        previewTimerRef.current = null;
        if (!element) return;
        let rect = { left: 8, top: 8, bottom: 40 } as Pick<DOMRect, 'left' | 'top' | 'bottom'>;
        try {
          rect = element.getBoundingClientRect();
        } catch {
          /* геометрия недоступна — остаётся позиция по умолчанию */
        }
        const viewportW = typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
        const viewportH = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
        const x = Math.max(8, Math.min(rect.left, Math.max(8, viewportW - 276)));
        const y = rect.bottom + 6 > viewportH - 120 ? Math.max(8, rect.top - 96) : rect.bottom + 6;
        setPreview({ tabId, x, y });
      }, PREVIEW_DELAY_MS);
    },
    [clearPreviewTimer],
  );

  useEffect(
    () => () => {
      if (previewTimerRef.current !== null) {
        clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    },
    [],
  );

  const railLabel = pick(locale, 'Вкладки', 'Tabs');
  const newTabLabel = pick(locale, 'Новая вкладка', 'New tab');
  const splitOnLabel = pick(locale, 'Объединить панели', 'Merge panes');
  const splitOffLabel = pick(locale, 'Разделить панели', 'Split panes');
  const overflowLabel = pick(locale, 'Все вкладки и действия', 'All tabs and actions');
  const closeLabelBase = pick(locale, 'Закрыть вкладку', 'Close tab');

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setScrollState((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setScrollState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // Активная вкладка всегда в зоне видимости ленты.
  useEffect(() => {
    if (!activeTabId) return;
    const el = tabRefs.current.get(activeTabId);
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        /* jsdom/старые движки не поддерживают options */
      }
    }
  }, [activeTabId, tabs.length]);

  // FLIP вкладок (Bioforge Motion 2.3): при перестановке/открытии/закрытии
  // элементы плавно доезжают из старой позиции (WAAPI, только transform и
  // opacity, finite; reduced-motion — без анимации).
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const flipKey = tabs.map((tab) => tab.id).join('|');
  useLayoutEffect(() => {
    const prev = prevRectsRef.current;
    const next = new Map<string, DOMRect>();
    const reduced = shouldReduceMotion();
    tabRefs.current.forEach((el, id) => {
      const rect = el.getBoundingClientRect();
      next.set(id, rect);
      if (reduced || typeof el.animate !== 'function') return;
      const old = prev.get(id);
      if (!old) {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(4px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 160, easing: FLIP_EASING },
        );
        return;
      }
      const dx = old.left - rect.left;
      if (Math.abs(dx) > 1) {
        el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
          duration: 180,
          easing: FLIP_EASING,
        });
      }
    });
    prevRectsRef.current = next;
  }, [flipKey]);

  // Стрелки прокрутки ленты: видны только при переполнении в эту сторону.
  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      try {
        observer = new ResizeObserver(() => updateScrollState());
        observer.observe(el);
      } catch {
        observer = null;
      }
    }
    window.addEventListener('resize', updateScrollState);
    return () => {
      window.removeEventListener('resize', updateScrollState);
      try {
        observer?.disconnect();
      } catch {
        /* observer уже недоступен */
      }
    };
  }, [updateScrollState, tabs.length, flipKey]);

  const scrollRailBy = useCallback(
    (delta: number) => {
      const el = scrollRef.current;
      if (!el) return;
      hidePreview();
      try {
        if (typeof el.scrollBy === 'function') {
          el.scrollBy({ left: delta, behavior: shouldReduceMotion() ? 'auto' : 'smooth' });
        } else {
          el.scrollLeft += delta;
        }
      } catch {
        try {
          el.scrollLeft += delta;
        } catch {
          /* прокрутка недоступна */
        }
      }
      updateScrollState();
    },
    [hidePreview, updateScrollState],
  );

  // Закрытие меню по клику вне и по Esc.
  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenu(null);
      }
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menu]);

  const openMenuAt = useCallback((x: number, y: number, tabId: string | null, mode: MenuState['mode']) => {
    const maxX = (typeof window !== 'undefined' ? window.innerWidth : 1280) - 244;
    const maxY = (typeof window !== 'undefined' ? window.innerHeight : 800) - 340;
    setMenu({
      x: Math.max(8, Math.min(x, maxX)),
      y: Math.max(8, Math.min(y, maxY)),
      tabId,
      mode,
    });
  }, []);

  const menuItems = useMemo<MenuItem[]>(() => {
    if (!menu) return [];
    if (menu.mode === 'overflow') {
      const items: MenuItem[] = [
        { id: 'new-tab', label: newTabLabel, onSelect: onNewTab },
        {
          id: 'reopen',
          label: pick(locale, 'Вернуть закрытую вкладку', 'Reopen closed tab'),
          disabled: closedCount <= 0 || !onReopenClosed,
          onSelect: () => onReopenClosed?.(),
        },
        { id: 'split', label: splitEnabled ? splitOnLabel : splitOffLabel, onSelect: onToggleSplit },
      ];
      if (tabs.length > 0 && activeTabId && onCloseOthers) {
        items.push({
          id: 'close-others',
          label: pick(locale, 'Закрыть другие вкладки', 'Close other tabs'),
          onSelect: () => onCloseOthers(activeTabId),
        });
      }
      items.push({ id: 'sep-1', label: '', separator: true, onSelect: () => {} });
      for (const tab of tabs) {
        items.push({
          id: `open:${tab.id}`,
          label: `${tab.title}${tab.id === activeTabId ? ' •' : ''}`,
          onSelect: () => onActivate(tab.id),
        });
      }
      return items;
    }
    const tab = tabs.find((item) => item.id === menu.tabId);
    if (!tab) return [];
    // Границы «влево/вправо/закрыть справа» — внутри своей панели.
    const paneOf = (id: string) => tabPane?.(id) || 'p1';
    const paneTabs = tabs.filter((item) => paneOf(item.id) === paneOf(tab.id));
    const index = paneTabs.findIndex((item) => item.id === tab.id);
    const items: MenuItem[] = [];
    const homeTab = tab.route.tab === 'home';
    if (onTogglePin && !homeTab) {
      items.push({
        id: 'pin',
        label: tab.pinned ? pick(locale, 'Открепить', 'Unpin') : pick(locale, 'Закрепить', 'Pin'),
        onSelect: () => onTogglePin(tab.id),
      });
    }
    if (onToggleFavorite) {
      const fav = isFavorite?.(tab) === true;
      items.push({
        id: 'favorite',
        label: fav
          ? pick(locale, 'Убрать из избранного', 'Remove from favorites')
          : pick(locale, 'В избранное', 'Add to favorites'),
        onSelect: () => onToggleFavorite(tab.id),
      });
    }
    if (onMoveTab) {
      items.push({
        id: 'move-left',
        label: pick(locale, 'Переместить влево', 'Move left'),
        disabled: index <= 0,
        onSelect: () => onMoveTab(tab.id, -1),
      });
      items.push({
        id: 'move-right',
        label: pick(locale, 'Переместить вправо', 'Move right'),
        disabled: index < 0 || index >= paneTabs.length - 1,
        onSelect: () => onMoveTab(tab.id, 1),
      });
    }
    if (onSplitTab) {
      items.push({
        id: 'split',
        label: pick(locale, 'Открыть в новой панели', 'Open in split pane'),
        onSelect: () => onSplitTab(tab.id),
      });
    }
    if (onDuplicateTab) {
      items.push({
        id: 'duplicate',
        label: pick(locale, 'Дублировать', 'Duplicate'),
        onSelect: () => onDuplicateTab(tab.id),
      });
    }
    if (onOpenNewWindow) {
      items.push({
        id: 'open-new-window',
        label: pick(locale, 'Открыть в новом окне', 'Open in new window'),
        onSelect: () => onOpenNewWindow(tab.id),
      });
    }
    items.push({
      id: 'close',
      label: pick(locale, 'Закрыть', 'Close'),
      disabled: !tab.closable || homeTab,
      onSelect: () => onClose(tab.id),
    });
    if (onCloseOthers) {
      items.push({
        id: 'close-others',
        label: pick(locale, 'Закрыть другие', 'Close others'),
        onSelect: () => onCloseOthers(tab.id),
      });
    }
    if (onCloseRight) {
      items.push({
        id: 'close-right',
        label: pick(locale, 'Закрыть справа', 'Close to the right'),
        disabled: index < 0 || index >= paneTabs.length - 1,
        onSelect: () => onCloseRight(tab.id),
      });
    }
    if (onReopenClosed) {
      items.push({ id: 'sep-1', label: '', separator: true, onSelect: () => {} });
      items.push({
        id: 'reopen',
        label: pick(locale, 'Вернуть закрытую', 'Reopen closed'),
        disabled: closedCount <= 0,
        onSelect: () => onReopenClosed(),
      });
    }
    return items;
  }, [
    menu,
    tabs,
    locale,
    closedCount,
    activeTabId,
    splitEnabled,
    newTabLabel,
    splitOnLabel,
    splitOffLabel,
    onNewTab,
    onToggleSplit,
    onReopenClosed,
    onCloseOthers,
    onTogglePin,
    onMoveTab,
    onSplitTab,
    onDuplicateTab,
    onClose,
    onCloseRight,
    onActivate,
    tabPane,
    isFavorite,
    onToggleFavorite,
    onOpenNewWindow,
  ]);

  const runMenuItem = (item: MenuItem) => {
    if (item.disabled || item.separator) return;
    setMenu(null);
    item.onSelect();
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const nodes = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('.d-context-item:not(:disabled)') || [],
    );
    if (nodes.length === 0) return;
    const current = nodes.indexOf(document.activeElement as HTMLButtonElement);
    let next = current;
    if (event.key === 'ArrowDown') next = (current + 1) % nodes.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + nodes.length) % nodes.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = nodes.length - 1;
    nodes[next]?.focus();
  };

  useEffect(() => {
    if (!menu) return;
    const first = menuRef.current?.querySelector<HTMLButtonElement>('.d-context-item:not(:disabled)');
    first?.focus();
  }, [menu]);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, tab: WorkspaceTab, index: number) => {
    const key = event.key;
    if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'Home' || key === 'End') {
      event.preventDefault();
      let nextIndex = index;
      if (key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (key === 'Home') nextIndex = 0;
      else nextIndex = tabs.length - 1;
      const nextTab = tabs[nextIndex];
      if (!nextTab) return;
      onActivate(nextTab.id);
      tabRefs.current.get(nextTab.id)?.focus();
      return;
    }
    if (key === 'Delete') {
      event.preventDefault();
      if (tab.closable && tab.route.tab !== 'home') onClose(tab.id);
      return;
    }
    if (key === 'ContextMenu' || (event.shiftKey && key === 'F10')) {
      event.preventDefault();
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      openMenuAt(rect.left, rect.bottom + 4, tab.id, 'tab');
    }
  };

  const handleDragStart = (event: React.DragEvent<HTMLDivElement>, tabId: string) => {
    hidePreview();
    setMenu(null);
    setDragId(tabId);
    try {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', tabId);
      event.dataTransfer.setData(TAB_DRAG_MIME, tabId);
    } catch {
      /* drag-data недоступен — перестановка всё равно сработает по state */
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>, targetId: string) => {
    if (!dragId || dragId === targetId) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const position: DesktopTabReorderPosition = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
    if (!dropTarget || dropTarget.tabId !== targetId || dropTarget.position !== position) {
      setDropTarget({ tabId: targetId, position });
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = dragId || event.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== targetId) {
      const position = dropTarget && dropTarget.tabId === targetId ? dropTarget.position : 'before';
      onReorder(sourceId, targetId, position);
    }
    setDragId(null);
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    setDragId(null);
    setDropTarget(null);
  };

  const previewTab = preview ? (tabs.find((tab) => tab.id === preview.tabId) ?? null) : null;
  const previewSubtitle = previewTab
    ? (() => {
        const sectionText = sectionLabel(previewTab.route.tab, locale === 'en' ? 'en' : 'ru');
        const sub = routeSubLabel(previewTab.route, locale === 'en' ? 'en' : 'ru');
        if (sub) return sub;
        return previewTab.title && previewTab.title !== sectionText ? previewTab.title : undefined;
      })()
    : undefined;

  return (
    <div className={'d-tab-rail' + (splitEnabled ? ' is-split' : '')} data-desktop="tab-rail" data-pane={pane}>
      <button
        type="button"
        className="d-tab-scroll-btn d-tab-scroll-left"
        data-act="scroll-left"
        hidden={!scrollState.left}
        aria-label={pick(locale, 'Прокрутить вкладки влево', 'Scroll tabs left')}
        title={pick(locale, 'Прокрутить вкладки влево', 'Scroll tabs left')}
        onClick={() => scrollRailBy(-SCROLL_STEP_PX)}
      >
        <DesktopIcon name="back" size={14} />
      </button>
      <div
        className="d-tab-rail-scroll"
        ref={scrollRef}
        role="tablist"
        aria-label={railLabel}
        aria-orientation="horizontal"
        onScroll={() => {
          updateScrollState();
          hidePreview();
        }}
        onDoubleClick={(event) => {
          if (event.target === event.currentTarget || event.target === scrollRef.current) onNewTab();
        }}
        onWheel={(event) => {
          const el = scrollRef.current;
          if (!el) return;
          if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) el.scrollLeft += event.deltaY;
        }}
      >
        {tabs.map((tab, index) => {
          const active = tab.id === activeTabId;
          const isHome = tab.route.tab === 'home';
          const tabPaneId = tabPane?.(tab.id) || 'p1';
          const subtitle = tabRailSubtitle(tab, locale === 'en' ? 'en' : 'ru');
          const label = tab.title || sectionLabel(tab.route.tab, locale === 'en' ? 'en' : 'ru');
          const classes = [
            'd-tab',
            active ? 'is-active' : '',
            tab.pinned ? 'is-pinned' : '',
            tab.preview ? 'is-preview' : '',
            tab.dirty ? 'is-dirty' : '',
            dragId === tab.id ? 'is-dragging' : '',
            dropTarget?.tabId === tab.id ? `is-drop-${dropTarget.position}` : '',
            tabPaneId === 'p2' ? 'is-secondary' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={tab.id}
              ref={(node) => {
                if (node) tabRefs.current.set(tab.id, node);
                else tabRefs.current.delete(tab.id);
              }}
              className={classes}
              role="tab"
              id={`d-tab-${tab.id}`}
              data-tab-id={tab.id}
              data-section={tab.route.tab}
              data-pane={tabPaneId}
              data-pinned={tab.pinned ? '1' : '0'}
              data-preview={tab.preview ? '1' : '0'}
              data-dirty={tab.dirty ? '1' : '0'}
              aria-selected={active}
              aria-controls={`d-pane-${tabPaneId}`}
              aria-label={`${label}${tab.dirty ? `, ${pick(locale, 'есть несохранённые изменения', 'unsaved changes')}` : ''}`}
              aria-keyshortcuts="Delete"
              tabIndex={active ? 0 : -1}
              title={subtitle}
              draggable
              onClick={() => {
                hidePreview();
                onActivate(tab.id);
              }}
              onMouseEnter={(event) => schedulePreview(tab.id, event.currentTarget)}
              onMouseLeave={hidePreview}
              onFocus={(event) => schedulePreview(tab.id, event.currentTarget)}
              onBlur={hidePreview}
              onAuxClick={(event) => {
                if (event.button === 1 && tab.closable && !isHome) {
                  event.preventDefault();
                  onClose(tab.id);
                }
              }}
              onKeyDown={(event) => handleTabKeyDown(event, tab, index)}
              onContextMenu={(event) => {
                event.preventDefault();
                hidePreview();
                openMenuAt(event.clientX, event.clientY, tab.id, 'tab');
              }}
              onDragStart={(event) => handleDragStart(event, tab.id)}
              onDragOver={(event) => handleDragOver(event, tab.id)}
              onDrop={(event) => handleDrop(event, tab.id)}
              onDragEnd={handleDragEnd}
            >
              <DesktopIcon name={tabIcon(tab)} size={15} className="d-tab-icon" />
              <span className="d-tab-title">{label}</span>
              {tab.dirty ? <span className="d-tab-dirty" aria-hidden="true" /> : null}
              {tab.closable && !isHome && !tab.pinned ? (
                <button
                  type="button"
                  className="d-tab-close"
                  tabIndex={-1}
                  aria-label={`${closeLabelBase}: ${label}`}
                  title={pick(locale, 'Закрыть вкладку', 'Close tab')}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose(tab.id);
                  }}
                >
                  <DesktopIcon name="close" size={12} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="d-tab-scroll-btn d-tab-scroll-right"
        data-act="scroll-right"
        hidden={!scrollState.right}
        aria-label={pick(locale, 'Прокрутить вкладки вправо', 'Scroll tabs right')}
        title={pick(locale, 'Прокрутить вкладки вправо', 'Scroll tabs right')}
        onClick={() => scrollRailBy(SCROLL_STEP_PX)}
      >
        <DesktopIcon name="forward" size={14} />
      </button>

      <div className="d-tab-rail-actions">
        <button
          type="button"
          className="d-tab-rail-btn d-tab-add"
          data-act="new-tab"
          onClick={onNewTab}
          aria-label={newTabLabel}
          title={`${newTabLabel} (Ctrl+T)`}
        >
          <DesktopIcon name="plus" size={15} />
        </button>
        <button
          type="button"
          className={'d-tab-rail-btn d-tab-split' + (splitEnabled ? ' is-active' : '')}
          data-act="split"
          onClick={onToggleSplit}
          aria-label={splitEnabled ? splitOnLabel : splitOffLabel}
          aria-pressed={splitEnabled}
          title={`${splitEnabled ? splitOnLabel : splitOffLabel} (Ctrl+\\)`}
        >
          <DesktopIcon name="collapse" size={15} />
        </button>
        <button
          type="button"
          className="d-tab-rail-btn d-tab-overflow"
          data-act="overflow"
          aria-label={overflowLabel}
          aria-haspopup="menu"
          aria-expanded={menu?.mode === 'overflow'}
          title={overflowLabel}
          onClick={(event) => {
            hidePreview();
            const rect = event.currentTarget.getBoundingClientRect();
            openMenuAt(rect.right - 224, rect.bottom + 4, activeTabId, 'overflow');
          }}
        >
          <DesktopIcon name="chevronDown" size={15} />
        </button>
      </div>

      {preview && previewTab ? (
        <DesktopTabPreview
          tab={{
            id: previewTab.id,
            title: previewTab.title,
            subtitle: previewSubtitle,
            section: previewTab.route.tab,
            pinned: previewTab.pinned,
            preview: previewTab.preview,
            dirty: previewTab.dirty,
          }}
          style={{ left: preview.x, top: preview.y }}
        />
      ) : null}

      {menu ? (
        <div
          className="d-context-menu d-tab-menu"
          role="menu"
          ref={menuRef}
          style={{ left: menu.x, top: menu.y }}
          onKeyDown={handleMenuKeyDown}
          data-menu-mode={menu.mode}
        >
          {menuItems.map((item) =>
            item.separator ? (
              <div key={item.id} className="d-context-sep" role="separator" />
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={'d-context-item' + (item.danger ? ' is-danger' : '')}
                data-act={item.id}
                disabled={item.disabled}
                onClick={() => runMenuItem(item)}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
};

export default DesktopTabRail;
