/**
 * DesktopCommandPalette.tsx — командная палитра Windows-версии (Ctrl+K).
 *
 * Поиск по каталогу команд core/desktop-command-palette: недавние, разделы,
 * действия и системные команды. В v2 добавлены открытые вкладки рабочего
 * пространства и ленивый сквозной поиск по данным (с debounce 180 мс).
 * В v3 (Command Center) — режимы по ведущему префиксу (`>` действия, `@`
 * разделы, `#` вкладки, `/` данные, `?` справка), панель превью активного
 * пункта, live-region «Найдено N», Home/End/PageUp/PageDown и Alt+Enter
 * (split). Клавиатура: ↑/↓ с закольцовыванием по общему плоскому списку,
 * Enter — выбор (Ctrl+Enter — в новой вкладке, Alt+Enter — в разделённой
 * панели), Esc — закрыть. Активный пункт связан с input через
 * aria-activedescendant.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DESKTOP_COMMANDS,
  DESKTOP_COMMAND_GROUPS,
  groupDesktopCommandHits,
  searchDesktopCommands,
  type DesktopCommand,
  type DesktopCommandAction,
  type DesktopCommandHit,
} from '../../core/desktop-command-palette';
import {
  COMMAND_MODE_HINTS,
  COMMAND_MODE_PREFIX,
  modeAllows,
  parseCommandQuery,
  type CommandCenterMode,
} from '../../core/desktop-search-modes';
import {
  DESKTOP_DATA_KIND_LABELS,
  searchDesktopData,
  type DesktopDataHit,
  type DesktopDataKind,
} from '../../core/desktop-data-search';
import { DESKTOP_SHORTCUTS } from '../../core/desktop-shortcuts';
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
  split?: boolean;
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
  /** Alt+Enter по открытой вкладке — открыть её во второй панели. */
  onSplitTab?: (id: string) => void;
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

type PalettePreviewKind = 'command' | 'tab' | 'data' | 'help';

interface PalettePreview {
  kind: PalettePreviewKind;
  title: string;
  sub?: string;
  meta?: string;
  kbd: string[];
}

interface PaletteHelpRow {
  key: string;
  kind: 'shortcut' | 'mode';
  group: 'shortcuts' | 'modes';
  title: string;
  subtitle?: string;
  meta: string;
  keys: string;
}

const EMPTY_OPEN_TABS: DesktopPaletteOpenTab[] = [];
const DATA_SEARCH_DEBOUNCE_MS = 180;
const DATA_SEARCH_MIN_QUERY = 2;
const DATA_SEARCH_LIMIT_PER_KIND = 4;
const PAGE_JUMP = 5;
const HELP_MODE_ORDER: Exclude<CommandCenterMode, 'all'>[] = ['actions', 'sections', 'tabs', 'data', 'help'];

const DATA_KIND_ICONS: Record<DesktopDataKind, DesktopIconName> = {
  exercise: 'training',
  food: 'nutrition',
  lab: 'labs',
  note: 'notes',
  task: 'calendar',
  article: 'articles',
  workout: 'training',
  supplement: 'supplements',
  calendar: 'calendar',
  biomech: 'training',
};

const EMPTY_BY_MODE: Record<CommandCenterMode, { ru: string; en: string }> = {
  all: { ru: 'Ничего не найдено', en: 'No results' },
  actions: { ru: 'Нет подходящих действий', en: 'No matching actions' },
  sections: { ru: 'Нет подходящих разделов', en: 'No matching sections' },
  tabs: { ru: 'Нет подходящих вкладок', en: 'No matching tabs' },
  data: { ru: 'Ничего не найдено в данных', en: 'No data found' },
  help: { ru: 'Справка не найдена', en: 'No help matches' },
};

/** NAV-цель для открытия в новой вкладке: deep-link заметок/задач или раздел. */
function routeNavTarget(route: DesktopPaletteRoute): string {
  if (route.subTab && (route.tab === 'notes' || route.tab === 'calendar')) {
    if (route.subTab.startsWith('note:') || route.subTab.startsWith('task:')) return route.subTab;
  }
  return route.tab;
}

function normalizeMatchText(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function queryTokens(query: string): string[] {
  return normalizeMatchText(query).split(' ').filter(Boolean);
}

function filterTabsByQuery(tabs: readonly DesktopPaletteOpenTab[], query: string): DesktopPaletteOpenTab[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [...tabs];
  return tabs.filter((tab) => {
    const haystack = normalizeMatchText(`${tab.title} ${tab.subtitle ?? ''}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

function commandGroupTitle(group: DesktopCommand['group'], locale: 'ru' | 'en'): string {
  const def = DESKTOP_COMMAND_GROUPS.find((item) => item.id === group);
  if (!def) return group;
  return locale === 'en' ? def.titleEn : def.titleRu;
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
  onSplitTab,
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
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);

  const parsed = useMemo(() => parseCommandQuery(query), [query]);
  const mode = parsed.mode;

  useEffect(() => {
    if (!open) return;
    dataRequestIdRef.current += 1;
    // Запоминаем элемент-источник ДО фокуса в поле: иначе при закрытии палитры
    // фокус «возвращался» в уже удалённый input и терялся на body.
    const active = document.activeElement as HTMLElement | null;
    previousFocusRef.current = active && active !== inputRef.current ? active : null;
    setQuery('');
    setActiveIndex(0);
    setDataHits([]);
    setDataSearching(false);
    setActiveHelpId(null);
    inputRef.current?.focus();
  }, [open]);

  // Esc в любом месте диалога (фокус мог уйти с поля на опцию/кнопку),
  // удержание Tab внутри палитры и возврат фокуса на элемент-источник.
  useEffect(() => {
    if (!open) return;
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
    const parsedQuery = parseCommandQuery(query);
    if (!open || !enableDataSearch || !modeAllows(parsedQuery.mode, 'data')) {
      setDataHits([]);
      setDataSearching(false);
      return;
    }
    if (parsedQuery.query.length < DATA_SEARCH_MIN_QUERY) {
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
        .then(() => searchDesktopData(parsedQuery.query, { limitPerKind: DATA_SEARCH_LIMIT_PER_KIND }))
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
    if (!modeAllows(parsed.mode, 'command')) return [];
    if (parsed.mode === 'tabs' || parsed.mode === 'data' || parsed.mode === 'help') return [];
    const scopedCommands =
      parsed.mode === 'sections' ? commands.filter((command) => command.id.startsWith('nav:')) : commands;
    const useRecent = parsed.mode === 'all' ? recentIds : [];
    const hits = searchDesktopCommands(parsed.query, { commands: scopedCommands, recentIds: useRecent });
    return groupDesktopCommandHits(hits, { recentIds: useRecent, query: parsed.query });
  }, [parsed.mode, parsed.query, commands, recentIds]);

  const tabs = openTabs ?? EMPTY_OPEN_TABS;
  const matchedTabs = useMemo(() => {
    if (!modeAllows(parsed.mode, 'tab')) return EMPTY_OPEN_TABS;
    if (parsed.mode === 'all') {
      if (query.trim().length >= DATA_SEARCH_MIN_QUERY) return EMPTY_OPEN_TABS;
      return tabs;
    }
    return filterTabsByQuery(tabs, parsed.query);
  }, [parsed.mode, parsed.query, query, tabs]);

  const dataVisible =
    modeAllows(parsed.mode, 'data') &&
    enableDataSearch === true &&
    parsed.query.length >= DATA_SEARCH_MIN_QUERY &&
    dataHits.length > 0;

  const renderGroups = useMemo<PaletteRenderGroup[]>(() => {
    const list: PaletteRenderGroup[] = [];
    if (modeAllows(parsed.mode, 'tab') && matchedTabs.length > 0) {
      list.push({
        key: 'tabs',
        title: pick(locale, 'Открытые вкладки', 'Open tabs'),
        items: matchedTabs.map((tab) => ({ type: 'tab' as const, key: `tab:${tab.id}`, tab })),
      });
    }
    if (modeAllows(parsed.mode, 'command')) {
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
    }
    if (modeAllows(parsed.mode, 'data') && dataVisible) {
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
  }, [parsed.mode, matchedTabs, commandGroups, dataVisible, dataHits, locale]);

  const helpRows = useMemo<PaletteHelpRow[]>(() => {
    if (parsed.mode !== 'help') return [];
    const tokens = queryTokens(parsed.query);
    const rows: PaletteHelpRow[] = [];
    for (const shortcut of DESKTOP_SHORTCUTS) {
      const haystack = normalizeMatchText(
        `${shortcut.keys} ${shortcut.labelRu} ${shortcut.labelEn} ${shortcut.id} ${shortcut.group}`,
      );
      if (tokens.length > 0 && !tokens.every((token) => haystack.includes(token))) continue;
      const groupLabel =
        shortcut.group === 'navigation' ? pick(locale, 'Навигация', 'Navigation') : pick(locale, 'Система', 'System');
      rows.push({
        key: `shortcut:${shortcut.id}`,
        kind: 'shortcut',
        group: 'shortcuts',
        title: locale === 'en' ? shortcut.labelEn : shortcut.labelRu,
        subtitle: groupLabel,
        meta: shortcut.id,
        keys: shortcut.keys,
      });
    }
    for (const hintMode of HELP_MODE_ORDER) {
      const hint = COMMAND_MODE_HINTS[hintMode];
      const prefix = COMMAND_MODE_PREFIX[hintMode];
      const haystack = normalizeMatchText(
        `${prefix} ${hintMode} ${hint.ru} ${hint.en} ${hint.placeholderRu} ${hint.placeholderEn}`,
      );
      if (tokens.length > 0 && !tokens.every((token) => haystack.includes(token))) continue;
      rows.push({
        key: `mode:${hintMode}`,
        kind: 'mode',
        group: 'modes',
        title: locale === 'en' ? hint.en : hint.ru,
        subtitle: locale === 'en' ? hint.placeholderEn : hint.placeholderRu,
        meta: hintMode,
        keys: prefix,
      });
    }
    return rows;
  }, [parsed.mode, parsed.query, locale]);

  const helpShortcutRows = useMemo(() => helpRows.filter((row) => row.group === 'shortcuts'), [helpRows]);
  const helpModeRows = useMemo(() => helpRows.filter((row) => row.group === 'modes'), [helpRows]);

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
    (hit: DesktopDataHit, mods?: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }) => {
      const newTab = mods?.ctrlKey === true || mods?.metaKey === true;
      const split = mods?.altKey === true;
      if (onOpenRoute) {
        if (split) onOpenRoute(hit.route, { newTab, split: true });
        else onOpenRoute(hit.route, { newTab });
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
    (tab: DesktopPaletteOpenTab, mods?: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }) => {
      const split = mods?.altKey === true && !(mods?.ctrlKey === true || mods?.metaKey === true);
      if (split && onSplitTab) onSplitTab(tab.id);
      else onSelectTab?.(tab.id);
      onClose();
    },
    [onSelectTab, onSplitTab, onClose],
  );

  const chooseItem = useCallback(
    (item: PaletteFlatItem, mods?: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }) => {
      if (item.type === 'command') chooseCommand(item.commandHit, mods);
      else if (item.type === 'tab') chooseTab(item.tab, mods);
      else chooseData(item.dataHit, mods);
    },
    [chooseCommand, chooseTab, chooseData],
  );

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    dataRequestIdRef.current += 1;
    const nextParsed = parseCommandQuery(next);
    setQuery(next);
    setActiveIndex(0);
    setActiveHelpId(null);
    setDataHits([]);
    setDataSearching(
      enableDataSearch === true &&
        modeAllows(nextParsed.mode, 'data') &&
        nextParsed.query.length >= DATA_SEARCH_MIN_QUERY,
    );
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
    } else if (event.key === 'Home') {
      event.preventDefault();
      if (total === 0) return;
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      if (total === 0) return;
      setActiveIndex(total - 1);
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      if (total === 0) return;
      setActiveIndex(Math.min(total - 1, activeFlatIndex + PAGE_JUMP));
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      if (total === 0) return;
      setActiveIndex(Math.max(0, activeFlatIndex - PAGE_JUMP));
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
  const modeHint = COMMAND_MODE_HINTS[mode];
  const inputPlaceholder = placeholder ?? (locale === 'en' ? modeHint.placeholderEn : modeHint.placeholderRu);
  const emptyText = pick(locale, EMPTY_BY_MODE[mode].ru, EMPTY_BY_MODE[mode].en);
  const activeId = activeFlatIndex >= 0 ? `d-palette-opt-${activeFlatIndex}` : undefined;
  const resultCount = mode === 'help' ? helpRows.length : total;
  const liveText = pick(locale, `Найдено ${resultCount}`, `${resultCount} results`);
  const isHelp = mode === 'help';

  let preview: PalettePreview | null = null;
  if (isHelp) {
    const row = helpRows.find((item) => item.key === activeHelpId) ?? helpRows[0];
    if (row) {
      preview = {
        kind: 'help',
        title: row.title,
        sub: row.subtitle,
        meta: row.kind === 'shortcut' ? row.meta : COMMAND_MODE_PREFIX[row.meta as Exclude<CommandCenterMode, 'all'>],
        kbd: row.keys ? [row.keys] : [],
      };
    }
  } else if (activeFlatIndex >= 0 && activeFlatIndex < total) {
    const activeItem = flatItems[activeFlatIndex];
    if (activeItem.type === 'command') {
      const command = activeItem.commandHit.command;
      preview = {
        kind: 'command',
        title: command.title,
        sub: command.subtitle,
        meta: `${command.id} · ${commandGroupTitle(command.group, locale)}`,
        kbd: command.shortcut ? [command.shortcut] : [],
      };
    } else if (activeItem.type === 'tab') {
      const tab = activeItem.tab;
      preview = {
        kind: 'tab',
        title: tab.title,
        sub: tab.subtitle,
        meta: tab.active ? pick(locale, 'Активна', 'Active') : pick(locale, 'Вкладка', 'Tab'),
        kbd: [],
      };
    } else {
      const hit = activeItem.dataHit;
      preview = {
        kind: 'data',
        title: hit.title,
        sub: hit.subtitle,
        meta: DESKTOP_DATA_KIND_LABELS[hit.kind] ?? hit.kind,
        kbd: [],
      };
    }
  }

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
      <div
        className={`d-palette${preview ? ' d-palette-with-preview' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={dialogTitle}
        ref={dialogRef}
      >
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
          {isHelp ? (
            helpRows.length === 0 ? (
              <div className="d-palette-empty">{emptyText}</div>
            ) : (
              <>
                {helpShortcutRows.length > 0 ? (
                  <div
                    className="d-palette-group"
                    role="group"
                    aria-label={pick(locale, 'Горячие клавиши', 'Keyboard shortcuts')}
                    key="help-shortcuts"
                  >
                    <div className="d-palette-group-title">{pick(locale, 'Горячие клавиши', 'Keyboard shortcuts')}</div>
                    {helpShortcutRows.map((row) => (
                      <div
                        key={row.key}
                        className="d-palette-item d-palette-help-row"
                        data-help-kind={row.kind}
                        onMouseEnter={() => setActiveHelpId(row.key)}
                      >
                        <DesktopIcon name="keyboard" size={18} className="d-palette-item-icon" />
                        <span className="d-palette-item-main">
                          <span className="d-palette-item-title">{row.title}</span>
                          {row.subtitle ? <span className="d-palette-item-sub">{row.subtitle}</span> : null}
                        </span>
                        <kbd className="d-palette-item-kbd">{row.keys}</kbd>
                      </div>
                    ))}
                  </div>
                ) : null}
                {helpModeRows.length > 0 ? (
                  <div
                    className="d-palette-group"
                    role="group"
                    aria-label={pick(locale, 'Режимы поиска', 'Search modes')}
                    key="help-modes"
                  >
                    <div className="d-palette-group-title">{pick(locale, 'Режимы поиска', 'Search modes')}</div>
                    {helpModeRows.map((row) => (
                      <div
                        key={row.key}
                        className="d-palette-item d-palette-help-row"
                        data-help-kind={row.kind}
                        onMouseEnter={() => setActiveHelpId(row.key)}
                      >
                        <DesktopIcon name="search" size={18} className="d-palette-item-icon" />
                        <span className="d-palette-item-main">
                          <span className="d-palette-item-title">{row.title}</span>
                          {row.subtitle ? <span className="d-palette-item-sub">{row.subtitle}</span> : null}
                        </span>
                        <kbd className="d-palette-item-kbd">{row.keys}</kbd>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            )
          ) : total === 0 ? (
            dataSearching ? null : (
              <div className="d-palette-empty">{emptyText}</div>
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

        {preview ? (
          <aside
            className="d-palette-preview"
            data-preview-kind={preview.kind}
            aria-label={pick(locale, 'Превью', 'Preview')}
          >
            <div className="d-palette-preview-title">{preview.title}</div>
            {preview.sub ? <div className="d-palette-preview-sub">{preview.sub}</div> : null}
            {preview.meta ? <div className="d-palette-preview-meta">{preview.meta}</div> : null}
            {preview.kbd.length > 0 ? (
              <div className="d-palette-preview-keys">
                {preview.kbd.map((key) => (
                  <kbd className="d-palette-preview-kbd" key={key}>
                    {key}
                  </kbd>
                ))}
              </div>
            ) : null}
          </aside>
        ) : null}

        <div className="d-palette-live d-sr-only" aria-live="polite" aria-atomic="true">
          {liveText}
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
          {onOpenRoute || onSplitTab ? (
            <span className="d-palette-hint">
              <kbd>Alt+Enter</kbd> {pick(locale, 'в разделённой панели', 'split pane')}
            </span>
          ) : null}
          {tabSwitchHint ? (
            <span className="d-palette-hint">
              <kbd>Ctrl+Tab</kbd> {pick(locale, 'вкладки', 'tabs')}
            </span>
          ) : null}
          <span className="d-palette-hint">
            <kbd>&gt; @ # / ?</kbd> {pick(locale, 'режимы', 'modes')}
          </span>
        </div>
      </div>
    </div>
  );
};
