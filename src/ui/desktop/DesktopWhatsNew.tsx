/**
 * DesktopWhatsNew.tsx — одноразовая панель «Что нового» после обновления
 * (план Bioforge Atlas 3.0 §6.9, W5-28). Заголовок с версией, список
 * изменений, кнопка «Понятно»; Esc/клик по подложке закрывают, фокус
 * удерживается в карточке и возвращается после закрытия.
 */

import React, { useEffect, useRef } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { WHATS_NEW_ITEMS, WHATS_NEW_VERSION, type WhatsNewItem } from '../../core/desktop-whats-new';

export interface DesktopWhatsNewProps {
  open: boolean;
  onClose: () => void;
  version?: string;
  items?: readonly WhatsNewItem[];
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const DesktopWhatsNew: React.FC<DesktopWhatsNewProps> = ({
  open,
  onClose,
  version = WHATS_NEW_VERSION,
  items = WHATS_NEW_ITEMS,
}) => {
  const locale = useLocale();
  const cardRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const overlayCloseGuardRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const previous = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    prevFocusRef.current = previous && previous !== document.body ? previous : null;
    overlayCloseGuardRef.current = false;
    try {
      buttonRef.current?.focus();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      try {
        if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const card = cardRef.current;
      if (!card) return;
      const focusables = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!active || active === first || !card.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !card.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const title = pick(locale, `Что нового в версии ${version}`, `What's new in version ${version}`);
  const gotIt = pick(locale, 'Понятно', 'Got it');
  const list = Array.isArray(items) ? items : [];
  const requestOverlayClose = () => {
    if (overlayCloseGuardRef.current) return;
    overlayCloseGuardRef.current = true;
    onClose();
  };

  return (
    <div
      className="d-whatsnew"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestOverlayClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestOverlayClose();
      }}
    >
      <div className="d-whatsnew-card" role="dialog" aria-modal="true" aria-labelledby="d-whatsnew-title" ref={cardRef}>
        <div className="d-whatsnew-version">v{version}</div>
        <h2 id="d-whatsnew-title" className="d-whatsnew-title">
          {title}
        </h2>
        <ul className="d-whatsnew-list">
          {list.map((item) => (
            <li key={item.id}>{pick(locale, item.textRu, item.textEn)}</li>
          ))}
        </ul>
        <div className="d-whatsnew-actions">
          <button ref={buttonRef} type="button" className="d-btn d-btn-primary" onClick={onClose}>
            {gotIt}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DesktopWhatsNew;
