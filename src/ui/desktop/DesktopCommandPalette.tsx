/**
 * DesktopCommandPalette.tsx — командная палитра Windows-версии (Ctrl+K).
 *
 * Поиск по каталогу команд core/desktop-command-palette: недавние, разделы,
 * действия и системные команды. Клавиатура: ↑/↓ с закольцовыванием, Enter —
 * выбор, Esc — закрыть. Активный пункт связан с input через
 * aria-activedescendant.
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
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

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
}) => {
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();
  }, [open]);

  const groups = useMemo(() => {
    const hits = searchDesktopCommands(query, { commands, recentIds });
    return groupDesktopCommandHits(hits, { recentIds, query });
  }, [query, commands, recentIds]);

  const flatHits = useMemo(() => groups.flatMap((group) => group.hits), [groups]);
  const total = flatHits.length;
  const activeFlatIndex = total === 0 ? -1 : Math.min(Math.max(activeIndex, 0), total - 1);

  const choose = useCallback(
    (hit: DesktopCommandHit) => {
      onRemember?.(hit.command.id);
      if (hit.command.target) {
        onNavigate(hit.command.target);
      } else if (hit.command.action) {
        onAction(hit.command.action);
      }
      onClose();
    },
    [onRemember, onNavigate, onAction, onClose],
  );

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
    setActiveIndex(0);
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
        choose(flatHits[activeFlatIndex]);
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
  const renderedGroups = groups.map((group) => {
    const start = cursor;
    cursor += group.hits.length;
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
      <div className="d-palette" role="dialog" aria-modal="true" aria-label={dialogTitle}>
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
            <div className="d-palette-empty">{pick(locale, 'Ничего не найдено', 'No results')}</div>
          ) : (
            renderedGroups.map(({ group, start }) => (
              <div className="d-palette-group" role="group" aria-label={group.title} key={group.group}>
                <div className="d-palette-group-title">{group.title}</div>
                {group.hits.map((hit, index) => {
                  const flatIndex = start + index;
                  const isActive = flatIndex === activeFlatIndex;
                  return (
                    <button
                      key={hit.command.id}
                      type="button"
                      role="option"
                      id={`d-palette-opt-${flatIndex}`}
                      aria-selected={isActive}
                      className={`d-palette-item${isActive ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(hit)}
                    >
                      <DesktopIcon name={hit.command.icon} size={18} className="d-palette-item-icon" />
                      <span className="d-palette-item-main">
                        <span className="d-palette-item-title">{hit.command.title}</span>
                        {hit.command.subtitle ? (
                          <span className="d-palette-item-sub">{hit.command.subtitle}</span>
                        ) : null}
                      </span>
                      {hit.command.shortcut ? <kbd className="d-palette-item-kbd">{hit.command.shortcut}</kbd> : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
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
        </div>
      </div>
    </div>
  );
};
