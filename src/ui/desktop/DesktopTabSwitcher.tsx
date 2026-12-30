/**
 * DesktopTabSwitcher.tsx — оверлей переключения вкладок по Ctrl+Tab
 * (Precision Glass Workspace §11.4.6): карточки открытых вкладок в стекле,
 * выбор стрелками/мышью, активация по отпусканию Ctrl или Enter, Esc отменяет.
 */

import React, { useEffect, useRef } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { sectionLabel, type WorkspaceTab } from '../../core/desktop-workspace';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';

export interface DesktopTabSwitcherProps {
  open: boolean;
  tabs: WorkspaceTab[];
  activeIndex: number;
  activeTabId: string | null;
  onMove: (delta: number) => void;
  onSelect: (tabId: string) => void;
  onCancel: () => void;
  onHover: (index: number) => void;
}

const SECTION_ICON: Record<string, DesktopIconName> = {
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

export const DesktopTabSwitcher: React.FC<DesktopTabSwitcherProps> = ({
  open,
  tabs,
  activeIndex,
  activeTabId,
  onMove,
  onSelect,
  onCancel,
  onHover,
}) => {
  const locale = useLocale();
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) dialogRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-switcher-index="${activeIndex}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest' });
      } catch {
        /* ignore */
      }
    }
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key;
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return;
      }
      if (key === 'ArrowRight' || key === 'ArrowDown') {
        event.preventDefault();
        onMove(1);
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowUp') {
        event.preventDefault();
        onMove(-1);
        return;
      }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        const tab = tabs[activeIndex];
        if (tab) onSelect(tab.id);
        return;
      }
      if (key === 'Home') {
        event.preventDefault();
        onHover(0);
        return;
      }
      if (key === 'End') {
        event.preventDefault();
        onHover(Math.max(0, tabs.length - 1));
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, tabs, activeIndex, onMove, onSelect, onCancel, onHover]);

  if (!open) return null;

  const title = pick(locale, 'Вкладки', 'Tabs');
  const hint = pick(
    locale,
    'Отпустите Ctrl, чтобы переключить · Esc — отмена',
    'Release Ctrl to switch · Esc to cancel',
  );

  return (
    <div
      className="d-switcher-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="d-switcher" role="dialog" aria-modal="true" aria-label={title} ref={dialogRef} tabIndex={-1}>
        <div className="d-switcher-head">
          <h2 className="d-switcher-title">{title}</h2>
          <span className="d-switcher-count">{tabs.length}</span>
        </div>
        <div
          className="d-switcher-list"
          role="listbox"
          aria-label={title}
          aria-activedescendant={tabs[activeIndex] ? `d-switcher-opt-${tabs[activeIndex].id}` : undefined}
          ref={listRef}
        >
          {tabs.map((tab, index) => {
            const active = index === activeIndex;
            const section = sectionLabel(tab.route.tab, locale === 'en' ? 'en' : 'ru');
            const sub = tab.route.subTab ? ` · ${tab.route.subTab}` : '';
            return (
              <button
                key={tab.id}
                type="button"
                role="option"
                id={`d-switcher-opt-${tab.id}`}
                data-switcher-index={index}
                data-tab-id={tab.id}
                className={
                  'd-switcher-card' + (active ? ' is-active' : '') + (tab.id === activeTabId ? ' is-current' : '')
                }
                aria-selected={active}
                onMouseEnter={() => onHover(index)}
                onClick={() => onSelect(tab.id)}
              >
                <span className="d-switcher-icon">
                  <DesktopIcon name={SECTION_ICON[tab.route.tab] || 'circle'} size={20} />
                </span>
                <span className="d-switcher-body">
                  <span className="d-switcher-name">{tab.title || section}</span>
                  <span className="d-switcher-sub">
                    {section}
                    {sub}
                  </span>
                </span>
                <span className="d-switcher-badges">
                  {tab.pinned ? (
                    <span className="d-switcher-badge" title={pick(locale, 'Закреплена', 'Pinned')}>
                      ★
                    </span>
                  ) : null}
                  {tab.dirty ? (
                    <span
                      className="d-switcher-badge d-switcher-badge-dirty"
                      title={pick(locale, 'Есть правки', 'Unsaved')}
                    >
                      •
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        <div className="d-switcher-foot">{hint}</div>
      </div>
    </div>
  );
};

export default DesktopTabSwitcher;
