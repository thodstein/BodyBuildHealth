/**
 * DesktopSidebar.tsx — глобальная навигация Windows-версии (Precision Console).
 *
 * Группы разделов + футер (вторичные кнопки и строка статуса). Сворачивание
 * в иконочный рельс делает внешний класс на <html> (core/desktop-shell.ts),
 * поэтому переключателя внутри нет. Первый <span> в .nav-btn — всегда
 * .d-nav-label (его скрывает CSS в свёрнутом виде).
 */

import React from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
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

export interface DesktopSidebarProps {
  groups: DesktopNavGroup[];
  footerItems?: DesktopNavItem[];
  activeTab: string;
  onSelect: (target: string) => void;
  statusText?: string;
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
}) => {
  const locale = useLocale();
  const secondaryItems = footerItems ?? [];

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

  return (
    <nav
      className="tabs d-sidebar"
      id="desktop-global-nav"
      aria-label={pick(locale, 'Основная навигация', 'Main navigation')}
    >
      <div className="d-sidebar-scroll">
        {groups.map((group) => (
          <div className="d-nav-group" key={group.id}>
            <div className="d-nav-group-title">{localizedText(locale, group.title, group.titleEn)}</div>
            {group.items.map((item) => renderItem(item, false))}
          </div>
        ))}
      </div>
      <div className="d-sidebar-foot">
        {secondaryItems.map((item) => renderItem(item, true))}
        {statusText ? (
          <div className="d-sidebar-status" title={statusText}>
            {statusText}
          </div>
        ) : null}
      </div>
    </nav>
  );
};
