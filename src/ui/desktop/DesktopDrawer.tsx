/**
 * DesktopDrawer.tsx — правая выезжающая панель (drawer) Windows-оболочки:
 * glass/floating по мастер-плану §11.6. Фокус-трап, Esc, клик по подложке,
 * блокировка прокрутки body и возврат фокуса на предыдущий элемент.
 */

import React, { useEffect, useRef } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  id?: string;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const DesktopDrawer: React.FC<DesktopDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width,
  id,
}) => {
  const locale = useLocale();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) {
      closeRef.current?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const currentDialog = dialogRef.current;
      if (!currentDialog) return;
      const focusables = Array.from(currentDialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      let index = active ? focusables.indexOf(active) : -1;
      if (event.shiftKey) {
        index = index <= 0 ? focusables.length - 1 : index - 1;
      } else {
        index = index === -1 || index >= focusables.length - 1 ? 0 : index + 1;
      }
      focusables[index]?.focus();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous && document.contains(previous) && typeof previous.focus === 'function') {
        previous.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const baseId = id || 'd-drawer';
  const titleId = `${baseId}-title`;
  const closeLabel = pick(locale, 'Закрыть', 'Close');

  return (
    <div
      className="d-drawer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        id={id}
        className="d-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={width !== undefined ? { width: `${width}px` } : undefined}
      >
        <div className="d-drawer-head">
          <h2 id={titleId}>{title}</h2>
          {subtitle ? <p className="d-drawer-sub">{subtitle}</p> : null}
          <button ref={closeRef} type="button" className="d-drawer-close" aria-label={closeLabel} onClick={onClose}>
            <DesktopIcon name="close" size={18} />
          </button>
        </div>
        <div className="d-drawer-body">{children}</div>
        {footer ? <div className="d-drawer-foot">{footer}</div> : null}
      </div>
    </div>
  );
};
