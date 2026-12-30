/**
 * CommandPalette.tsx — командная палитра Lumen Ledger (волна UI-W1).
 *
 * Презентационный примитив: запрос, группы и выбор контролирует вызывающий
 * (App + nav-palette), здесь — портал в document.body, стеклянный диалог,
 * combobox/listbox с aria-activedescendant, клавиатура (стрелки с закольцовыванием,
 * Home/End, Enter, Escape), focus-trap по Tab и возврат фокуса на открывший элемент.
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface PaletteItemView {
  id: string;
  icon: string;
  title: string;
  subtitle?: string;
  hint?: string;
}

export interface PaletteGroupView {
  id: string;
  title: string;
  items: PaletteItemView[];
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  title: string;
  placeholder: string;
  query: string;
  onQueryChange: (q: string) => void;
  groups: PaletteGroupView[];
  onPick: (item: PaletteItemView) => void;
  emptyText: string;
  closeLabel?: string;
  hintText?: string;
  testId?: string;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface FlatItem {
  item: PaletteItemView;
  groupId: string;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  title,
  placeholder,
  query,
  onQueryChange,
  groups,
  onPick,
  emptyText,
  closeLabel = 'Закрыть',
  hintText,
  testId,
}) => {
  const rawId = useId();
  const baseId = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'lx-palette', [rawId]);
  const listId = `${baseId}-list`;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // Запоминаем открывший элемент ДО коммита: input с autoFocus получает фокус
  // ещё в фазе мутаций, поэтому в useEffect активным элементом был бы уже он.
  if (open && !wasOpenRef.current && typeof document !== 'undefined') {
    restoreRef.current = (document.activeElement as HTMLElement | null) ?? null;
  }
  wasOpenRef.current = open;

  const flatItems = useMemo<FlatItem[]>(() => {
    const out: FlatItem[] = [];
    for (const group of groups) {
      for (const item of group.items) out.push({ item, groupId: group.id });
    }
    return out;
  }, [groups]);

  // Сброс активного пункта при смене запроса, состава групп или открытии.
  // Сигнатура по содержимому: новая ссылка на массив групп с теми же пунктами
  // (частый ререндер родителя) не должна сбивать выбор со стрелок.
  const groupsKey = useMemo(
    () => groups.map((g) => `${g.id}:${g.items.map((i) => i.id).join(',')}`).join('|'),
    [groups],
  );
  useEffect(() => {
    setActiveIndex(0);
  }, [query, groupsKey, open]);

  // Фокус в поле поиска при открытии и возврат фокуса на открывший элемент при закрытии.
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => {
      (inputRef.current ?? dialogRef.current)?.focus();
    }, 0);
    return () => {
      clearTimeout(timer);
      const prev = restoreRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) prev.focus();
    };
  }, [open]);

  const total = flatItems.length;
  const activeFlatIndex = total === 0 ? -1 : Math.min(Math.max(activeIndex, 0), total - 1);
  const activeId = activeFlatIndex >= 0 ? `${baseId}-opt-${activeFlatIndex}` : undefined;

  const pickAt = useCallback(
    (index: number) => {
      if (index < 0 || index >= flatItems.length) return;
      onPick(flatItems[index].item);
    },
    [flatItems, onPick],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const root = dialogRef.current;
        if (!root) return;
        const nodes = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (nodes.length === 0) {
          e.preventDefault();
          root.focus();
          return;
        }
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement as HTMLElement | null;
        // root (tabIndex=-1) и фокус вне диалога считаются «вне списка»: и Tab,
        // и Shift+Tab циклично ведут на first/last, не выпуская фокус наружу.
        const inside = active !== null && active !== root && root.contains(active);
        if (e.shiftKey) {
          if (!inside || active === first) {
            e.preventDefault();
            last.focus();
          }
        } else if (!inside || active === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (total === 0) return;
        setActiveIndex((activeFlatIndex + 1) % total);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (total === 0) return;
        setActiveIndex((activeFlatIndex - 1 + total) % total);
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        if (total === 0) return;
        setActiveIndex(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        if (total === 0) return;
        setActiveIndex(total - 1);
        return;
      }
      if (e.key === 'Enter') {
        // Enter на кнопке (закрытие/пункт) обрабатывает её нативный клик — иначе
        // выбор сработал бы дважды.
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === 'BUTTON') return;
        e.preventDefault();
        pickAt(activeFlatIndex);
      }
    },
    [activeFlatIndex, total, onClose, pickAt],
  );

  if (!open || typeof document === 'undefined') return null;

  let cursor = 0;
  const renderedGroups = groups.map((group) => {
    const start = cursor;
    cursor += group.items.length;
    return { group, start };
  });

  const body = (
    <div
      className="lx-sheet-backdrop lx-palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="lx-sheet lx-palette"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
        onKeyDown={onKeyDown}
      >
        <div className="lx-palette__head">
          <Icon name="search" size={18} className="lx-palette__search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="lx-palette__input"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label={placeholder || title}
            placeholder={placeholder}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
          <button type="button" className="lx-sheet__close" aria-label={closeLabel} onClick={onClose}>
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="lx-palette__list" id={listId} role="listbox" aria-label={title}>
          {total === 0 ? (
            <div className="lx-palette__empty">{emptyText}</div>
          ) : (
            renderedGroups.map(({ group, start }) =>
              group.items.length === 0 ? null : (
                <div className="lx-palette__group" role="group" aria-label={group.title} key={group.id}>
                  <div className="lx-palette__group-title">{group.title}</div>
                  {group.items.map((item, index) => {
                    const flatIndex = start + index;
                    const isActive = flatIndex === activeFlatIndex;
                    return (
                      <button
                        key={`${group.id}:${item.id}`}
                        type="button"
                        role="option"
                        id={`${baseId}-opt-${flatIndex}`}
                        aria-selected={isActive}
                        className={'lx-palette__item' + (isActive ? ' is-active' : '')}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onPick(item)}
                      >
                        <Icon name={item.icon} size={18} className="lx-palette__item-icon" />
                        <span className="lx-palette__item-main">
                          <span className="lx-palette__item-title">{item.title}</span>
                          {item.subtitle ? <span className="lx-palette__item-sub">{item.subtitle}</span> : null}
                        </span>
                        {item.hint ? <span className="lx-palette__item-hint">{item.hint}</span> : null}
                      </button>
                    );
                  })}
                </div>
              ),
            )
          )}
        </div>
        {hintText ? (
          <div className="lx-palette__foot">
            <span className="lx-palette__hint">{hintText}</span>
          </div>
        ) : null}
      </div>
    </div>
  );

  return createPortal(body, document.body);
};
