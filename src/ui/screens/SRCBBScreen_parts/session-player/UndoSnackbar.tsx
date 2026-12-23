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
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'var(--surface-1, #12161d)',
        border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
        boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
        color: 'var(--text, #f8fafc)',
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
          borderRadius: 'var(--ath-radius, 14px)',
          border: '1px solid var(--accent, #00e68a)',
          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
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
            minHeight: 44,
            width: 44,
            height: 44,
            borderRadius: 'var(--ath-radius, 14px)',
            border: 'none',
            background: 'transparent',
            color: 'var(--text-dim, rgba(248,250,252,0.68))',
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
