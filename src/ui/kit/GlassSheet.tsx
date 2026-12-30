/**
 * GlassSheet.tsx — стеклянный оверлей-шит Lumen Ledger (bottom sheet на
 * телефоне, центрированный диалог на широком экране). Доступность: role=dialog,
 * aria-modal, aria-labelledby, Escape, клик по подложке, focus-trap по Tab и
 * возврат фокуса на открывший элемент. Стекло — только на chrome-слое шита.
 */
import React, { useCallback, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface GlassSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Доп. действия в шапке (до кнопки закрытия). */
  actions?: React.ReactNode;
  closeLabel?: string;
  className?: string;
  testId?: string;
  /** Вернуть фокус на элемент, открывший шит (по умолчанию да). */
  restoreFocus?: boolean;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const GlassSheet: React.FC<GlassSheetProps> = ({
  open,
  onClose,
  title,
  children,
  actions,
  closeLabel = 'Закрыть',
  className,
  testId,
  restoreFocus = true,
}) => {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const root = sheetRef.current;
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
      // root (tabIndex=-1) и фокус вне шита считаются «вне списка»: и Tab, и
      // Shift+Tab циклично ведут на first/last, не выпуская фокус наружу.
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
    },
    [onClose],
  );

  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const timer = setTimeout(() => {
      (closeRef.current ?? sheetRef.current)?.focus();
    }, 0);
    return () => {
      clearTimeout(timer);
      if (restoreFocus) {
        const prev = restoreRef.current;
        if (prev && typeof prev.focus === 'function' && document.contains(prev)) prev.focus();
      }
    };
  }, [open, restoreFocus]);

  if (!open || typeof document === 'undefined') return null;

  const sheetCls = ['lx-sheet', className || ''].filter(Boolean).join(' ');
  const body = (
    <div
      className="lx-sheet-backdrop"
      data-lx-sheet-backdrop
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className={sheetCls}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-lx-sheet
        data-testid={testId}
        onKeyDown={onKeyDown}
      >
        <div className="lx-sheet__grab" aria-hidden="true" />
        <div className="lx-sheet__head">
          <h2 id={titleId} className="lx-sheet__title">
            {title}
          </h2>
          {actions}
          <button ref={closeRef} type="button" className="lx-sheet__close" aria-label={closeLabel} onClick={onClose}>
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="lx-sheet__body">{children}</div>
      </div>
    </div>
  );

  return createPortal(body, document.body);
};
