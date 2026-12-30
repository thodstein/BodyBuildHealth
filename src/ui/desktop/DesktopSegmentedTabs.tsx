/**
 * DesktopSegmentedTabs.tsx — pill-сегменты в glass-контейнере (2–5 коротких
 * разделов) по мастер-плану §11.5.3: `role="tablist"`, roving tabindex,
 * стрелки ←→ (с пропуском disabled и переносом), Home/End, `aria-selected`,
 * панель активной вкладки `role="tabpanel"`.
 */

import React, { useRef } from 'react';

export interface DesktopTabItem {
  id: string;
  label: string;
  badge?: string | number;
  disabled?: boolean;
}

export interface DesktopTabsProps {
  tabs: DesktopTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
  className?: string;
  idPrefix?: string;
  children?: React.ReactNode;
}

export function hasVisibleTabBadge(badge: string | number | undefined): boolean {
  if (typeof badge === 'number') return badge > 0;
  if (typeof badge === 'string') return badge.trim().length > 0;
  return false;
}

export const DesktopSegmentedTabs: React.FC<DesktopTabsProps> = ({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  className,
  idPrefix,
  children,
}) => {
  const prefix = idPrefix || 'd-tabs';
  const listRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
    const enabled = tabs.map((tab, index) => ({ tab, index })).filter((entry) => !entry.tab.disabled);
    if (enabled.length === 0) return;
    event.preventDefault();

    const target = event.target as HTMLElement | null;
    const targetTab = target && typeof target.closest === 'function' ? target.closest('[role="tab"]') : null;
    const currentId = targetTab?.getAttribute('data-tab-id') || activeId;
    let currentIndex = enabled.findIndex((entry) => entry.tab.id === currentId);
    if (currentIndex < 0) currentIndex = enabled.findIndex((entry) => entry.tab.id === activeId);
    if (currentIndex < 0) currentIndex = 0;

    let nextIndex = currentIndex;
    if (key === 'ArrowRight') nextIndex = (currentIndex + 1) % enabled.length;
    else if (key === 'ArrowLeft') nextIndex = (currentIndex - 1 + enabled.length) % enabled.length;
    else if (key === 'Home') nextIndex = 0;
    else nextIndex = enabled.length - 1;

    const next = enabled[nextIndex];
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[next.index]?.focus();
    if (next.tab.id !== activeId) onChange(next.tab.id);
  };

  return (
    <>
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        className={'d-seg' + (className ? ' ' + className : '')}
        onKeyDown={handleKeyDown}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${prefix}-tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`${prefix}-panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              className={'d-seg-tab' + (active ? ' is-active' : '')}
              disabled={tab.disabled}
              data-tab-id={tab.id}
              onClick={() => {
                if (!tab.disabled) onChange(tab.id);
              }}
            >
              {tab.label}
              {hasVisibleTabBadge(tab.badge) ? (
                <span className="d-tab-badge" aria-hidden="true">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${prefix}-panel-${activeId}`}
        aria-labelledby={`${prefix}-tab-${activeId}`}
        className="d-tabs-panel"
      >
        {children}
      </div>
    </>
  );
};
