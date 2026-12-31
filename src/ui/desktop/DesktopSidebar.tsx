/**
 * DesktopSidebar.tsx — глобальная навигация Windows-версии (Precision Glass
 * Workspace §11.4.1): каталог разделов (4 группы), поиск-пилюля (палитра
 * Ctrl+K), избранное, недавние, футер (вторичные кнопки, мини-профиль и
 * строка статуса). Сворачивание в иконочный рельс делает внешний класс на
 * <html> (core/desktop-shell.ts), поэтому переключателя внутри нет. Первый
 * <span> в .nav-btn — всегда .d-nav-label (его скрывает CSS в свёрнутом виде).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import type { WorkspaceRoute } from '../../core/desktop-workspace';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';

export interface DesktopNavItem {
  tab: string;
  target: string;
  label: string;
  labelEn?: string;
  icon: DesktopIconName;
  badge?: string | number;
  shortcut?: string;
}

export interface DesktopNavGroup {
  id: string;
  title: string;
  titleEn?: string;
  items: DesktopNavItem[];
}

export interface DesktopSidebarRouteLink {
  route: WorkspaceRoute;
  label: string;
}

export interface DesktopSidebarWorkspace {
  id: string;
  name: string;
  onOpen: () => void;
  onDelete: () => void;
}

/** Состояние свёрнутых групп навигации (persist в localStorage). */
const SIDEBAR_GROUPS_KEY = 'he_desktop_sidebar_groups_v1';

function readCollapsedGroups(): Record<string, boolean> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(SIDEBAR_GROUPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'boolean') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeCollapsedGroups(value: Record<string, boolean>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(value));
  } catch {
    /* приватный режим/квота: состояние свёрнутых групп живёт до перезапуска */
  }
}

export interface DesktopSidebarProps {
  groups: DesktopNavGroup[];
  footerItems?: DesktopNavItem[];
  activeTab: string;
  onSelect: (target: string) => void;
  statusText?: string;
  /** Строка-пилюля «Поиск и команды» вверху сайдбара (открывает палитру). */
  onOpenPalette?: () => void;
  paletteLabel?: string;
  /** Избранные маршруты (★). */
  favorites?: DesktopSidebarRouteLink[];
  /** Недавние маршруты. */
  recent?: DesktopSidebarRouteLink[];
  onSelectRoute?: (route: WorkspaceRoute) => void;
  /** Мини-профиль в футере над статусом. */
  profile?: { name: string; caption?: string; onOpen: () => void };
  /** Сохранённые рабочие пространства (пресеты раскладки). */
  workspaces?: DesktopSidebarWorkspace[];
}

function localizedText(locale: 'ru' | 'en', ru: string, en?: string): string {
  const fallback = en && en.trim().length > 0 ? en : ru;
  return pick(locale, ru, fallback);
}

function hasVisibleBadge(badge: string | number | undefined): boolean {
  if (typeof badge === 'number') return badge > 0;
  if (typeof badge === 'string') return badge.trim().length > 0;
  return false;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  groups,
  footerItems,
  activeTab,
  onSelect,
  statusText,
  onOpenPalette,
  paletteLabel,
  favorites,
  recent,
  onSelectRoute,
  profile,
  workspaces,
}) => {
  const locale = useLocale();
  const secondaryItems = footerItems ?? [];
  const favoriteItems = favorites ?? [];
  const recentItems = recent ?? [];
  const workspaceItems = workspaces ?? [];
  const scrollRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => readCollapsedGroups());

  const toggleGroup = useCallback((groupId: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      writeCollapsedGroups(next);
      return next;
    });
  }, []);

  // Активный пункт всегда в зоне видимости списка (при длинном «Личном» и
  // высокой шапке футера).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const active = root.querySelector<HTMLElement>('.nav-btn.active');
    if (active && typeof active.scrollIntoView === 'function') {
      try {
        active.scrollIntoView({ block: 'nearest' });
      } catch {
        /* среда без поддержки опций scrollIntoView */
      }
    }
  }, [activeTab]);

  const renderItem = (item: DesktopNavItem, secondary: boolean) => {
    const label = localizedText(locale, item.label, item.labelEn);
    const active = item.tab === activeTab;
    const showBadge = hasVisibleBadge(item.badge);
    const className = `nav-btn${active ? ' active' : ''}${secondary ? ' d-nav-secondary' : ''}`;
    return (
      <button
        type="button"
        key={item.tab}
        data-tab={item.tab}
        data-target={item.target}
        data-badge={item.badge ?? ''}
        data-badge-value={typeof item.badge === 'number' ? item.badge : undefined}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        title={`${label}${item.shortcut ? ` (${item.shortcut})` : ''}`}
        className={className}
        onClick={() => onSelect(item.target)}
      >
        <DesktopIcon name={item.icon} size={19} className="d-nav-icon" />
        <span className="d-nav-label">{label}</span>
        {showBadge ? (
          <span className="d-nav-badge" aria-hidden="true">
            {item.badge}
          </span>
        ) : null}
        {item.shortcut ? <kbd className="d-nav-kbd">{item.shortcut}</kbd> : null}
      </button>
    );
  };

  const renderRouteLink = (link: DesktopSidebarRouteLink, index: number, kind: 'fav' | 'recent') => {
    const key = `${kind}:${link.route.tab}|${link.route.subTab ?? ''}:${index}`;
    return (
      <button
        key={key}
        type="button"
        className="d-side-link"
        data-route-tab={link.route.tab}
        data-route-sub={link.route.subTab ?? ''}
        title={link.label}
        onClick={() => onSelectRoute?.(link.route)}
      >
        <span className="d-side-link-dot" aria-hidden="true" />
        <span className="d-side-link-label">{link.label}</span>
      </button>
    );
  };

  return (
    <nav
      className="tabs d-sidebar"
      id="desktop-global-nav"
      aria-label={pick(locale, 'Основная навигация', 'Main navigation')}
    >
      <div className="d-sidebar-scroll" ref={scrollRef}>
        {onOpenPalette ? (
          <button
            type="button"
            className="d-side-palette"
            data-act="open-palette"
            onClick={onOpenPalette}
            aria-label={paletteLabel || pick(locale, 'Поиск и команды', 'Search and commands')}
            aria-keyshortcuts="Control+K"
          >
            <DesktopIcon name="search" size={15} className="d-side-palette-icon" />
            <span className="d-side-palette-label">
              {paletteLabel || pick(locale, 'Поиск и команды', 'Search and commands')}
            </span>
            <kbd className="d-side-palette-kbd">Ctrl K</kbd>
          </button>
        ) : null}
        {groups.map((group) => {
          const isCollapsed = collapsed[group.id] === true;
          const heading = localizedText(locale, group.title, group.titleEn);
          const itemsId = `d-nav-group-${group.id}`;
          return (
            <div className={`d-nav-group${isCollapsed ? ' is-collapsed' : ''}`} key={group.id} data-group={group.id}>
              <button
                type="button"
                className="d-nav-group-toggle"
                aria-expanded={!isCollapsed}
                aria-controls={itemsId}
                onClick={() => toggleGroup(group.id)}
              >
                <span className="d-nav-group-title">{heading}</span>
                <span className="d-nav-group-chev" aria-hidden="true" />
              </button>
              <div className="d-nav-group-items" id={itemsId} hidden={isCollapsed}>
                {group.items.map((item) => renderItem(item, false))}
              </div>
            </div>
          );
        })}
        {workspaceItems.length > 0 ? (
          <div className="d-nav-group d-side-section" data-side-section="workspaces">
            <div className="d-nav-group-title">{pick(locale, 'Рабочие пространства', 'Workspaces')}</div>
            {workspaceItems.map((workspace) => {
              const deleteLabel = pick(locale, 'Удалить раскладку', 'Delete workspace');
              return (
                <div className="d-workspace-item" key={workspace.id} data-workspace-id={workspace.id}>
                  <button
                    type="button"
                    className="d-side-link"
                    data-workspace-open={workspace.id}
                    title={workspace.name}
                    onClick={workspace.onOpen}
                  >
                    <span className="d-side-link-dot" aria-hidden="true" />
                    <span className="d-side-link-label">{workspace.name}</span>
                  </button>
                  <button
                    type="button"
                    className="d-side-link-star"
                    data-workspace-delete={workspace.id}
                    aria-label={deleteLabel}
                    title={deleteLabel}
                    onClick={workspace.onDelete}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
        {favoriteItems.length > 0 ? (
          <div className="d-nav-group d-side-section" data-side-section="favorites">
            <div className="d-nav-group-title">{pick(locale, 'Избранное', 'Favorites')}</div>
            {favoriteItems.map((link, index) => renderRouteLink(link, index, 'fav'))}
          </div>
        ) : null}
        {recentItems.length > 0 ? (
          <div className="d-nav-group d-side-section" data-side-section="recent">
            <div className="d-nav-group-title">{pick(locale, 'Недавние', 'Recent')}</div>
            {recentItems.map((link, index) => renderRouteLink(link, index, 'recent'))}
          </div>
        ) : null}
      </div>
      <div className="d-sidebar-foot">
        {secondaryItems.map((item) => renderItem(item, true))}
        {profile ? (
          <button
            type="button"
            className="d-side-profile"
            data-act="open-profile"
            onClick={profile.onOpen}
            title={profile.name}
          >
            <span className="d-side-avatar" aria-hidden="true">
              {profile.name.trim().slice(0, 1).toUpperCase() || 'A'}
            </span>
            <span className="d-side-profile-text">
              <span className="d-side-profile-name">{profile.name}</span>
              {profile.caption ? <span className="d-side-profile-caption">{profile.caption}</span> : null}
            </span>
          </button>
        ) : null}
        {statusText ? (
          <div className="d-sidebar-status" title={statusText}>
            {statusText}
          </div>
        ) : null}
      </div>
    </nav>
  );
};
