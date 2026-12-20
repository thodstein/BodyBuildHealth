/**
 * UndoSnackbar.tsx — «Записано … · Отменить» на 6 секунд после записи подхода.
 * Листовой компонент: не тянет состояние плеера, живёт поверх контента и не
 * перехватывает скролл (только собственные кнопки).
 */
import React from 'react';

export interface UndoSnackbarProps {
  label: string;
  onUndo: () => void;
  onDismiss?: () => void;
}

export const UndoSnackbar: React.FC<UndoSnackbarProps> = ({ label, onUndo, onDismiss }) => {
  if (!label) return null;
  return (
    <div
      data-session="undo-snackbar"
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
        zIndex: 75,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 10px 10px 14px',
        borderRadius: 16,
        background: '#111827',
        border: '1px solid rgba(255,255,255,0.14)',
        boxShadow: '0 14px 32px rgba(0,0,0,0.45)',
        color: '#fff',
      }}
    >
      <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 700, lineHeight: 1.35 }}>{label}</span>
      <button
        type="button"
        data-act="undo-set"
        onClick={onUndo}
        style={{
          minHeight: 44,
          minWidth: 44,
          padding: '8px 14px',
          borderRadius: 12,
          border: '1px solid var(--accent, #00e68a)',
          background: 'rgba(0,230,138,0.12)',
          color: 'var(--accent, #00e68a)',
          fontSize: 12,
          fontWeight: 800,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        Отменить
      </button>
      {onDismiss && (
        <button
          type="button"
          aria-label="Скрыть уведомление об отмене"
          onClick={onDismiss}
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            border: 'none',
            background: 'transparent',
            color: 'rgba(255,255,255,0.7)',
            fontSize: 16,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
};
