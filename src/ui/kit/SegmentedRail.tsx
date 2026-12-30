/**
 * SegmentedRail.tsx — единая под-навигация Lumen Ledger: липкая стеклянная
 * лента с underline-индикатором, горизонтальным скроллом и roving focus
 * (role=tablist, aria-selected, стрелки/Home/End). Сохраняет data-tab-id.
 */
import React, { useCallback, useMemo, useRef } from 'react';
import { Icon, type IconName } from './Icon';

export interface SegmentedRailItem<T extends string = string> {
  id: T;
  label: string;
  icon?: IconName;
  badge?: string | number;
  disabled?: boolean;
  /** Доп. подпись для скринридера (например, «Раздел»). */
  ariaLabel?: string;
}

export interface SegmentedRailProps<T extends string = string> {
  items: readonly SegmentedRailItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  /** id-префикс для id табов (`<prefix>-tab-<id>`) и связки aria-controls. */
  idPrefix?: string;
  /** id панели для aria-controls. */
  panelId?: (id: T) => string;
  /** Липкая лента (по умолчанию да). */
  sticky?: boolean;
  /** Писать data-tab-id (по умолчанию да — совместимость с тестами/хуками). */
  tabDataAttr?: boolean;
  className?: string;
}

function isEnabled<T extends string>(item: SegmentedRailItem<T>): boolean {
  return !item.disabled;
}

export function SegmentedRail<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  panelId,
  sticky = true,
  tabDataAttr = true,
  className,
}: SegmentedRailProps<T>): React.ReactElement {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabledIndexes = useMemo(() => items.map((it, i) => (isEnabled(it) ? i : -1)).filter((i) => i >= 0), [items]);

  const focusAndSelect = useCallback(
    (index: number) => {
      const item = items[index];
      if (!item || !isEnabled(item)) return;
      onChange(item.id);
      const btn = refs.current[index];
      if (btn) btn.focus();
    },
    [items, onChange],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, index: number) => {
      if (enabledIndexes.length === 0) return;
      const pos = enabledIndexes.indexOf(index);
      if (pos < 0) return;
      let nextPos: number | null = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextPos = (pos + 1) % enabledIndexes.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
        nextPos = (pos - 1 + enabledIndexes.length) % enabledIndexes.length;
      else if (e.key === 'Home') nextPos = 0;
      else if (e.key === 'End') nextPos = enabledIndexes.length - 1;
      if (nextPos === null) return;
      e.preventDefault();
      focusAndSelect(enabledIndexes[nextPos]);
    },
    [enabledIndexes, focusAndSelect],
  );

  if (items.length === 0) return <></>;

  const activeIndex = items.findIndex((it) => it.id === value && isEnabled(it));
  const fallbackIndex = enabledIndexes.length ? enabledIndexes[0] : -1;
  const tabbableIndex = activeIndex >= 0 ? activeIndex : fallbackIndex;
  const cls = ['lx-rail', sticky ? 'lx-rail--sticky' : '', className || ''].filter(Boolean).join(' ');

  return (
    <div role="tablist" aria-label={ariaLabel} className={cls} data-lx-rail>
      {items.map((item, index) => {
        const enabled = isEnabled(item);
        const selected = enabled && item.id === value;
        const tabId = idPrefix ? `${idPrefix}-tab-${item.id}` : undefined;
        const controls = panelId ? panelId(item.id) : undefined;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={tabId}
            aria-selected={selected}
            aria-controls={controls}
            aria-label={item.ariaLabel}
            aria-disabled={!enabled || undefined}
            disabled={!enabled}
            tabIndex={index === tabbableIndex ? 0 : -1}
            data-tab-id={tabDataAttr ? item.id : undefined}
            className="lx-rail__item"
            onClick={() => {
              if (enabled) onChange(item.id);
            }}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {item.icon && <Icon name={item.icon} size={16} />}
            <span>{item.label}</span>
            {item.badge != null && <span className="lx-rail__badge lx-num">{item.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
