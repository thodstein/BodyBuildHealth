/**
 * DesktopInspector.tsx — правый инспектор деталей кита v3 Windows-оболочки
 * (на базе DesktopDrawer): варианты `inline` (role=region, немодальный) и
 * `overlay` (role=dialog, aria-modal, фокус-трап Tab). Esc закрывает, фокус
 * при открытии уходит на кнопку закрытия и возвращается на прежний элемент.
 * Ширина задаётся CSS-переменной `--d-inspector-w` (по умолчанию 400px).
 */

import React, { useEffect, useRef } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export type DesktopInspectorVariant = 'inline' | 'overlay';

export interface DesktopInspectorProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  variant?: DesktopInspectorVariant;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const DesktopInspector: React.FC<DesktopInspectorProps> = ({
  open,
  onClose,
  title,
  children,
  footer,
  width,
  variant = 'inline',
}) => {
  const locale = useLocale();
  const asideRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isOverlay = variant === 'overlay';

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const aside = asideRef.current;
    if (aside && !aside.contains(document.activeElement)) {
      closeRef.current?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (!isOverlay || event.key !== 'Tab') return;
      const current = asideRef.current;
      if (!current) return;
      const focusables = Array.from(current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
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
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous && document.contains(previous) && typeof previous.focus === 'function') {
        previous.focus();
      }
    };
  }, [open, isOverlay]);

  if (!open) return null;

  const widthValue = typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 400;
  const closeLabel = pick(locale, 'Закрыть', 'Close');

  return (
    <aside
      ref={asideRef}
      className="d-inspector"
      data-variant={variant}
      role={isOverlay ? 'dialog' : 'region'}
      aria-modal={isOverlay ? 'true' : undefined}
      aria-label={title}
      style={{ ['--d-inspector-w' as string]: `${widthValue}px` }}
    >
      <div className="d-inspector-head">
        <h2 className="d-inspector-title">{title}</h2>
        <button ref={closeRef} type="button" className="d-inspector-close" aria-label={closeLabel} onClick={onClose}>
          <DesktopIcon name="close" size={18} />
        </button>
      </div>
      <div className="d-inspector-body">{children}</div>
      {footer ? <div className="d-inspector-foot">{footer}</div> : null}
    </aside>
  );
};
