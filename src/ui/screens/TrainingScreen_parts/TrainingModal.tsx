import React, { useEffect, useRef } from 'react';
import { useAndroidBackHandler } from '../../../core/use-android-back';

interface TrainingModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}

/** Shared dialog shell for constructor libraries and planner tools. */
export const TrainingModal: React.FC<TrainingModalProps> = ({ title, onClose, children, wide = false }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Фокус/Escape/Back — один раз на монтирование: раньше эффект зависел от
  // onClose, родитель передавал новую inline-функцию, и каждый его ререндер
  // возвращал фокус наружу и снова фокусировал диалог (выбивая ввод из поиска).
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // ConfirmDialog поверх модалки — верхний слой: Escape закрывает только его.
        if (event.defaultPrevented || document.querySelector('.train-confirm')) return;
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.hasAttribute('disabled'));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey && (active === first || active === dialogRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, []);

  // APK: системная «назад» закрывает окно, а не уводит со вкладки.
  useAndroidBackHandler(true, () => onCloseRef.current());

  return (
    <div
      role="presentation"
      className="training-modal-backdrop"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(0,0,0,0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="training-modal-dialog"
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: wide ? 980 : 760,
          maxHeight: 'calc(100dvh - 24px)',
          overflowY: 'auto',
          overscrollBehaviorY: 'contain',
          WebkitOverflowScrolling: 'touch',
          background: 'var(--card-bg, #18181b)',
          border: '1px solid var(--border-light, rgba(255,255,255,0.12))',
          borderRadius: 16,
          padding: 12,
          outline: 'none',
          boxShadow: '0 20px 70px rgba(0,0,0,0.5)',
        }}
      >
        {/* Шапка окна закреплена внутри прокручиваемого диалога: заголовок и ✕
            остаются на месте, контент проезжает под непрозрачной полосой. */}
        <div
          className="training-modal-head"
          data-training-modal-head="1"
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            margin: '-12px -12px 10px',
            padding: '12px 12px 10px',
            background: 'var(--card-bg, #18181b)',
            boxShadow: '0 -12px 0 0 var(--card-bg, #18181b)',
            borderBottom: '1px solid var(--border-light, rgba(255,255,255,0.08))',
          }}
        >
          <strong style={{ color: 'var(--text, #fff)', fontSize: 14 }}>{title}</strong>
          <button
            type="button"
            aria-label="Закрыть окно"
            onClick={onClose}
            style={{
              minWidth: 44,
              minHeight: 44,
              border: '1px solid var(--border, rgba(255,255,255,0.12))',
              borderRadius: 10,
              background: 'transparent',
              color: 'var(--text-dim, #aaa)',
              cursor: 'pointer',
              fontSize: 16,
            }}
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};
