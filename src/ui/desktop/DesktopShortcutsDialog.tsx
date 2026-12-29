/**
 * DesktopShortcutsDialog.tsx — диалог «Горячие клавиши» Windows-версии.
 *
 * Показывает DESKTOP_SHORTCUTS по группам (навигация / приложение). Esc и
 * клик по подложке закрывают диалог; фокус удерживается внутри карточки.
 */

import React, { useEffect, useRef } from 'react';
import { DESKTOP_SHORTCUTS } from '../../core/desktop-shortcuts';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: { id: 'navigation' | 'system'; titleRu: string; titleEn: string }[] = [
  { id: 'navigation', titleRu: 'Навигация', titleEn: 'Navigation' },
  { id: 'system', titleRu: 'Приложение', titleEn: 'App' },
];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const DesktopShortcutsDialog: React.FC<DesktopShortcutsDialogProps> = ({ open, onClose }) => {
  const locale = useLocale();
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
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
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const title = pick(locale, 'Горячие клавиши', 'Keyboard shortcuts');
  const closeLabel = pick(locale, 'Закрыть', 'Close');

  return (
    <div
      className="d-dialog-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="d-dialog" role="dialog" aria-modal="true" aria-labelledby="d-shortcuts-title" ref={dialogRef}>
        <div className="d-dialog-head">
          <h2 id="d-shortcuts-title">{title}</h2>
          <button ref={closeRef} type="button" className="d-dialog-close" onClick={onClose} aria-label={closeLabel}>
            <DesktopIcon name="close" size={18} />
          </button>
        </div>

        <div className="d-shortcuts-body">
          {SHORTCUT_GROUPS.map((group) => {
            const items = DESKTOP_SHORTCUTS.filter((shortcut) => shortcut.group === group.id);
            if (items.length === 0) return null;
            return (
              <div className="d-shortcut-group" key={group.id}>
                <div className="d-shortcut-group-title">{pick(locale, group.titleRu, group.titleEn)}</div>
                {items.map((shortcut) => (
                  <div className="d-shortcut-row" key={shortcut.id}>
                    <span className="d-shortcut-label">{pick(locale, shortcut.labelRu, shortcut.labelEn)}</span>
                    <kbd className="d-shortcut-keys">{shortcut.keys}</kbd>
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        <div className="d-dialog-foot">
          <span className="d-dialog-foot-hint">
            <kbd>Esc</kbd> — {pick(locale, 'закрыть', 'close')}
          </span>
        </div>
      </div>
    </div>
  );
};
