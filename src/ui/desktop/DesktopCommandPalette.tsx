/**
 * DesktopCommandPalette.tsx — командная палитра Windows-версии (Ctrl+K).
 *
 * Поиск по каталогу команд core/desktop-command-palette: недавние, разделы,
 * действия и системные команды. В v2 добавлены открытые вкладки рабочего
 * пространства и ленивый сквозной поиск по данным (с debounce 180 мс).
 * Клавиатура: ↑/↓ с закольцовыванием по общему плоскому списку, Enter —
 * выбор (Ctrl+Enter — в новой вкладке), Esc — закрыть. Активный пункт связан
 * с input через aria-activedescendant.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DESKTOP_COMMANDS,
  groupDesktopCommandHits,
  searchDesktopCommands,
  type DesktopCommand,
  type DesktopCommandAction,
  type DesktopCommandHit,
} from '../../core/desktop-command-palette';
import {
  DESKTOP_DATA_KIND_LABELS,
  searchDesktopData,
  type DesktopDataHit,
  type DesktopDataKind,
} from '../../core/desktop-data-search';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';

export interface DesktopPaletteOpenTab {
  id: string;
  title: string;
  subtitle?: string;
  active?: boolean;
}

export interface DesktopPaletteRoute {
  tab: string;
  subTab: string | null;
}

export interface DesktopOpenRouteOptions {
  newTab?: boolean;
  title?: string;
}

export interface DesktopCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (target: string) => void;
  onAction: (action: DesktopCommandAction) => void;
  recentIds?: string[];
  onRemember?: (id: string) => void;
  commands?: DesktopCommand[];
  title?: string;
  placeholder?: string;
  openTabs?: DesktopPaletteOpenTab[];
  onSelectTab?: (id: string) => void;
  onCloseTab?: (id: string) => void;
  onOpenInNewTab?: (target: string, title?: string) => void;
  onOpenRoute?: (route: DesktopPaletteRoute, opts?: DesktopOpenRouteOptions) => void;
  /** Сквозной поиск по данным (по умолчанию выключен). */
  enableDataSearch?: boolean;
  /** Подсказка Ctrl+Tab в подвале палитры. */
  tabSwitchHint?: boolean;
}

type PaletteFlatItem =
  | { type: 'command'; key: string; commandHit: DesktopCommandHit }
  | { type: 'tab'; key: string; tab: DesktopPaletteOpenTab }
  | { type: 'data'; key: string; dataHit: DesktopDataHit };

interface PaletteRenderGroup {
  key: string;
  title: string;
  items: PaletteFlatItem[];
}

const EMPTY_OPEN_TABS: DesktopPaletteOpenTab[] = [];
const DATA_SEARCH_DEBOUNCE_MS = 180;
const DATA_SEARCH_MIN_QUERY = 2;
const DATA_SEARCH_LIMIT_PER_KIND = 4;

const DATA_KIND_ICONS: Record<DesktopDataKind, DesktopIconName> = {
  exercise: 'training',
  food: 'nutrition',
  lab: 'labs',
  note: 'notes',
  task: 'calendar',
  article: 'articles',
};

/** NAV-цель для открытия в новой вкладке: deep-link заметок/задач или раздел. */
function routeNavTarget(route: DesktopPaletteRoute): string {
  if (route.subTab && (route.tab === 'notes' || route.tab === 'calendar')) {
    if (route.subTab.startsWith('note:') || route.subTab.startsWith('task:')) return route.subTab;
  }
  return route.tab;
}

export const DesktopCommandPalette: React.FC<DesktopCommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onAction,
  recentIds,
  onRemember,
  commands = DESKTOP_COMMANDS,
  title,
  placeholder,
  openTabs,
  onSelectTab,
  onOpenInNewTab,
  onOpenRoute,
  enableDataSearch = false,
  tabSwitchHint = false,
}) => {
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dataRequestIdRef = useRef(0);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [dataHits, setDataHits] = useState<DesktopDataHit[]>([]);
  const [dataSearching, setDataSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    dataRequestIdRef.current += 1;
    setQuery('');
    setActiveIndex(0);
    setDataHits([]);
    setDataSearching(false);
    inputRef.current?.focus();
  }, [open]);

  // Esc в любом месте диалога (фокус мог уйти с поля на опцию/кнопку),
  // удержание Tab внутри палитры и возврат фокуса на элемент-источник.
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!active || active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === 'function') {
        try {
          prev.focus();
        } catch {
          /* фокус — необязательный слой */
        }
      }
    };
  }, [open]);

  useEffect(() => {
    const requestId = (dataRequestIdRef.current += 1);
    if (!open || !enableDataSearch) {
      setDataHits([]);
      setDataSearching(false);
      return;
    }
    if (query.trim().length < DATA_SEARCH_MIN_QUERY) {
      setDataHits([]);
      setDataSearching(false);
      return;
    }
    let cancelled = false;
    setDataHits([]);
    setDataSearching(true);
    const timer = window.setTimeout(() => {
      if (cancelled || requestId !== dataRequestIdRef.current) return;
      Promise.resolve()
        .then(() => searchDesktopData(query, { limitPerKind: DATA_SEARCH_LIMIT_PER_KIND }))
        .then((hits) => {
          if (cancelled || requestId !== dataRequestIdRef.current) return;
          setDataHits(Array.isArray(hits) ? hits : []);
          setDataSearching(false);
        })
        .catch(() => {
          if (cancelled || requestId !== dataRequestIdRef.current) return;
          setDataHits([]);
          setDataSearching(false);
        });
    }, DATA_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, enableDataSearch, query]);

  const commandGroups = useMemo(() => {
    const hits = searchDesktopCommands(query, { commands, recentIds });
    return groupDesktopCommandHits(hits, { recentIds, query });
  }, [query, commands, recentIds]);

  const tabs = openTabs ?? EMPTY_OPEN_TABS;
  const trimmedQuery = query.trim();
  const tabsVisible = tabs.length > 0 && trimmedQuery.length < DATA_SEARCH_MIN_QUERY;
  const dataVisible = enableDataSearch === true && trimmedQuery.length >= DATA_SEARCH_MIN_QUERY && dataHits.length > 0;

  const renderGroups = useMemo<PaletteRenderGroup[]>(() => {
    const list: PaletteRenderGroup[] = [];
    if (tabsVisible) {
      list.push({
        key: 'tabs',
        title: pick(locale, 'Открытые вкладки', 'Open tabs'),
        items: tabs.map((tab) => ({ type: 'tab' as const, key: `tab:${tab.id}`, tab })),
      });
    }
    for (const group of commandGroups) {
      list.push({
        key: group.group,
        title: group.title,
        items: group.hits.map((hit) => ({
          type: 'command' as const,
          key: hit.command.id,
          commandHit: hit,
        })),
      });
    }
    if (dataVisible) {
      list.push({
        key: 'data',
        title: pick(locale, 'Данные', 'Data'),
        items: dataHits.map((hit) => ({
          type: 'data' as const,
          key: `data:${hit.id}`,
          dataHit: hit,
        })),
      });
    }
    return list;
  }, [tabsVisible, tabs, commandGroups, dataVisible, dataHits, locale]);

  const flatItems = useMemo(() => renderGroups.flatMap((group) => group.items), [renderGroups]);
  const total = flatItems.length;
  const activeFlatIndex = total === 0 ? -1 : Math.min(Math.max(activeIndex, 0), total - 1);

  const chooseCommand = useCallback(
    (hit: DesktopCommandHit, mods?: { ctrlKey?: boolean; metaKey?: boolean }) => {
      const newTab = mods?.ctrlKey === true || mods?.metaKey === true;
      onRemember?.(hit.command.id);
      if (newTab && onOpenInNewTab && hit.command.target) {
        onOpenInNewTab(hit.command.target, hit.command.title);
      } else if (hit.command.target) {
        onNavigate(hit.command.target);
      } else if (hit.command.action) {
        onAction(hit.command.action);
      }
      onClose();
    },
    [onRemember, onNavigate, onAction, onOpenInNewTab, onClose],
  );

  const chooseData = useCallback(
    (hit: DesktopDataHit, mods?: { ctrlKey?: boolean; metaKey?: boolean }) => {
      const newTab = mods?.ctrlKey === true || mods?.metaKey === true;
      if (onOpenRoute) {
        onOpenRoute(hit.route, { newTab });
      } else if (newTab && onOpenInNewTab) {
        onOpenInNewTab(routeNavTarget(hit.route), hit.title);
      } else {
        onNavigate(hit.route.tab);
      }
      onClose();
    },
    [onOpenRoute, onOpenInNewTab, onNavigate, onClose],
  );

  const chooseTab = useCallback(
    (tab: DesktopPaletteOpenTab) => {
      onSelectTab?.(tab.id);
      onClose();
    },
    [onSelectTab, onClose],
  );

  const chooseItem = useCallback(
    (item: PaletteFlatItem, mods?: { ctrlKey?: boolean; metaKey?: boolean }) => {
      if (item.type === 'command') chooseCommand(item.commandHit, mods);
      else if (item.type === 'tab') chooseTab(item.tab);
      else chooseData(item.dataHit, mods);
    },
    [chooseCommand, chooseTab, chooseData],
  );

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    dataRequestIdRef.current += 1;
    setQuery(next);
    setActiveIndex(0);
    setDataHits([]);
    setDataSearching(enableDataSearch === true && next.trim().length >= DATA_SEARCH_MIN_QUERY);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (total === 0) return;
      setActiveIndex((activeFlatIndex + 1) % total);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (total === 0) return;
      setActiveIndex((activeFlatIndex - 1 + total) % total);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeFlatIndex >= 0 && activeFlatIndex < total) {
        chooseItem(flatItems[activeFlatIndex], event);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  if (!open) return null;

  const dialogTitle = title ?? pick(locale, 'Поиск и команды', 'Search and commands');
  const inputPlaceholder = placeholder ?? pick(locale, 'Раздел, действие или команда…', 'Section, action or command…');
  const activeId = activeFlatIndex >= 0 ? `d-palette-opt-${activeFlatIndex}` : undefined;

  let cursor = 0;
  const renderedGroups = renderGroups.map((group) => {
    const start = cursor;
    cursor += group.items.length;
    return { group, start };
  });

  return (
    <div
      className="d-palette-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="d-palette" role="dialog" aria-modal="true" aria-label={dialogTitle} ref={dialogRef}>
        <div className="d-palette-head">
          <DesktopIcon name="search" size={18} className="d-palette-search" />
          <input
            ref={inputRef}
            className="d-palette-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="d-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label={dialogTitle}
            placeholder={inputPlaceholder}
            value={query}
            autoComplete="off"
            spellCheck={false}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
          />
          <kbd className="d-palette-esc">Esc</kbd>
        </div>

        <div id="d-palette-list" className="d-palette-list" role="listbox" aria-label={dialogTitle}>
          {total === 0 ? (
            dataSearching ? null : (
              <div className="d-palette-empty">{pick(locale, 'Ничего не найдено', 'No results')}</div>
            )
          ) : (
            renderedGroups.map(({ group, start }) => (
              <div className="d-palette-group" role="group" aria-label={group.title} key={group.key}>
                <div className="d-palette-group-title">{group.title}</div>
                {group.items.map((item, index) => {
                  const flatIndex = start + index;
                  const isActive = flatIndex === activeFlatIndex;
                  let content: React.ReactNode;
                  if (item.type === 'command') {
                    const hit = item.commandHit;
                    content = (
                      <>
                        <DesktopIcon name={hit.command.icon} size={18} className="d-palette-item-icon" />
                        <span className="d-palette-item-main">
                          <span className="d-palette-item-title">{hit.command.title}</span>
                          {hit.command.subtitle ? (
                            <span className="d-palette-item-sub">{hit.command.subtitle}</span>
                          ) : null}
                        </span>
                        {hit.command.shortcut ? <kbd className="d-palette-item-kbd">{hit.command.shortcut}</kbd> : null}
                      </>
                    );
                  } else if (item.type === 'tab') {
                    const tab = item.tab;
                    content = (
                      <>
                        <DesktopIcon name="notes" size={18} className="d-palette-item-icon" />
                        <span className="d-palette-item-main">
                          <span className="d-palette-item-title">{tab.title}</span>
                          {tab.subtitle ? <span className="d-palette-item-sub">{tab.subtitle}</span> : null}
                        </span>
                        {tab.active ? (
                          <span className="d-palette-kind d-palette-item-kbd">{pick(locale, 'активна', 'active')}</span>
                        ) : null}
                      </>
                    );
                  } else {
                    const hit = item.dataHit;
                    content = (
                      <>
                        <DesktopIcon
                          name={DATA_KIND_ICONS[hit.kind] ?? 'search'}
                          size={18}
                          className="d-palette-item-icon"
                        />
                        <span className="d-palette-item-main">
                          <span className="d-palette-item-title">{hit.title}</span>
                          {hit.subtitle ? <span className="d-palette-item-sub">{hit.subtitle}</span> : null}
                        </span>
                        <span className="d-palette-kind d-palette-item-kbd" data-kind={hit.kind}>
                          {DESKTOP_DATA_KIND_LABELS[hit.kind] ?? hit.kind}
                        </span>
                      </>
                    );
                  }
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      id={`d-palette-opt-${flatIndex}`}
                      aria-selected={isActive}
                      className={`d-palette-item${isActive ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => chooseItem(item, event)}
                    >
                      {content}
                    </button>
                  );
                })}
              </div>
            ))
          )}
          {dataSearching ? (
            <div className="d-palette-searching" role="status" aria-live="polite">
              {pick(locale, 'Ищем по данным…', 'Searching data…')}
            </div>
          ) : null}
        </div>

        <div className="d-palette-foot">
          <span className="d-palette-hint">
            <kbd>↑↓</kbd> {pick(locale, 'выбор', 'select')}
          </span>
          <span className="d-palette-hint">
            <kbd>Enter</kbd> {pick(locale, 'открыть', 'open')}
          </span>
          <span className="d-palette-hint">
            <kbd>Esc</kbd> {pick(locale, 'закрыть', 'close')}
          </span>
          {onOpenInNewTab || onOpenRoute ? (
            <span className="d-palette-hint">
              <kbd>Ctrl+Enter</kbd> {pick(locale, 'в новой вкладке', 'new tab')}
            </span>
          ) : null}
          {tabSwitchHint ? (
            <span className="d-palette-hint">
              <kbd>Ctrl+Tab</kbd> {pick(locale, 'вкладки', 'tabs')}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};
