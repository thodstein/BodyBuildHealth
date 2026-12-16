/**
 * ExerciseLabPicker.tsx — выбор упражнения через полную "Лабораторию упражнений".
 * Открывает модальное окно с ExerciseLabMerged (все 7 режимов).
 * При выборе упражнения вызывает onSelect с каноническим упражнением.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import ExerciseLabMerged from './ExerciseLabMerged';
import type { Exercise } from '../../../core/types';
import { useAndroidBackHandler } from '../../../core/use-android-back';

const FOCUSABLE_SELECTOR = 'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])';

export const ExerciseLabPicker: React.FC<{
  value: string;
  muscle: string;
  equipment?: string[];
  onSelect: (ex: Exercise) => void;
}> = ({ value, muscle, equipment = [], onSelect }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const handleSelect = (ex: Exercise) => {
    onSelect(ex);
    setOpen(false);
  };

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  // АПК: системная «назад» закрывает пикер, а не уводит со вкладки.
  useAndroidBackHandler(open, handleClose);

  // Фокус внутрь модалки, Escape/Tab-trap как в TrainingModal, возврат на триггер.
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const focusables = dialog
      ? Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => !el.hasAttribute('disabled'),
        )
      : [];
    (focusables[0] ?? dialog)?.focus?.();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // ConfirmDialog поверх пикера — верхний слой: Escape закрывает только его.
        if (event.defaultPrevented || document.querySelector('.train-confirm')) return;
        event.preventDefault();
        handleClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute('disabled'),
      );
      if (items.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || active === dialogRef.current || !dialogRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      triggerRef.current?.focus?.();
    };
  }, [open, handleClose]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="train-exlabpicker"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        style={{
          flex: '1 1 160px',
          minWidth: 140,
          maxWidth: '100%',
          padding: '8px 10px',
          fontSize: 11,
          fontWeight: 700,
          textAlign: 'left',
          cursor: 'pointer',
          color: value ? '#fff' : 'rgba(255,255,255,0.85)',
          background: value ? 'rgba(0,230,138,0.10)' : 'rgba(118,118,128,0.12)',
          border: value ? '1px solid rgba(0,230,138,0.30)' : '0.5px solid rgba(255,255,255,0.10)',
          borderRadius: 12,
          minHeight: 44,
          transition: 'all 0.2s',
          whiteSpace: 'normal',
          wordBreak: 'normal',
          overflowWrap: 'anywhere',
          lineHeight: 1.3,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'normal', whiteSpace: 'normal' }}>
          {value || '🧬 Выбрать из лаборатории…'}
        </span>
      </button>

      {open &&
        ReactDOM.createPortal(
          <div
            className="train-exlabpicker-modal manual-exlab-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleClose();
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              background: 'rgba(0,0,0,0.85)',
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
              aria-label="Лаборатория упражнений"
              tabIndex={-1}
              className="manual-exlab-sheet"
              style={{
                background: '#18181b',
                borderRadius: 16,
                border: '1px solid rgba(255,255,255,0.1)',
                maxWidth: 900,
                width: '100%',
                maxHeight: '90vh',
                overflow: 'auto',
                boxShadow: '0 20px 60px rgba(0,0,0,0.8)',
                outline: 'none',
              }}
            >
              <ExerciseLabMerged onSelectExercise={handleSelect} onClose={handleClose} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
