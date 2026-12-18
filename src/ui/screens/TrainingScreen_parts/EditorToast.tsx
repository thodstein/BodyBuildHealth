/**
 * EditorToast.tsx — V6: Toast component with success/warning/error variants.
 *
 * Replaces the plain <div> editorToast in ProgramEditorView with a styled
 * component that has icons, colors, and slide-in animation.
 */
import React, { useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { UI_METRICS } from './training-ui';

export type ToastVariant = 'success' | 'warning' | 'error' | 'info';

interface ToastState {
  message: string;
  variant: ToastVariant;
  visible: boolean;
}

const VARIANT_META: Record<ToastVariant, { icon: string; color: string; bg: string; border: string }> = {
  success: { icon: '✅', color: '#00e68a', bg: 'rgba(0,230,138,0.12)', border: 'rgba(0,230,138,0.4)' },
  warning: { icon: '⚠', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.4)' },
  error: { icon: '✕', color: '#ef4444', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.4)' },
  info: { icon: 'ℹ', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', border: 'rgba(59,130,246,0.4)' },
};

export function useEditorToast(): {
  toast: ToastState;
  showToast: (message: string, variant?: ToastVariant) => void;
  ToastNode: ReactNode;
} {
  const [toast, setToast] = useState<ToastState>({ message: '', variant: 'success', visible: false });
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, variant: ToastVariant = 'success') => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast({ message, variant, visible: true });
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setToast((s) => ({ ...s, visible: false }));
    }, UI_METRICS.toastMs);
  }, []);
  // Тост живёт UI_METRICS.toastMs: при размонтировании гасим таймер, чтобы
  // не обновлять состояние уже снятого компонента и не держать ссылку.
  useEffect(
    () => () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [],
  );

  const meta = VARIANT_META[toast.variant];
  const isError = toast.variant === 'error';

  const ToastNode = toast.visible ? (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      data-editor-toast={toast.variant}
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: 'calc(var(--nav-height, 68px) + env(safe-area-inset-bottom, 0px) + 16px)',
        width: 'calc(100% - 32px)',
        maxWidth: 480,
        boxSizing: 'border-box',
        zIndex: 1500,
        pointerEvents: 'none',
        padding: '10px 14px',
        background: 'rgba(16,18,26,0.94)',
        border: `1px solid ${meta.border}`,
        borderLeft: `3px solid ${meta.color}`,
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 700,
        lineHeight: 1.4,
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        animation: 'editorToastSlideIn 0.2s ease-out',
        overflowWrap: 'anywhere',
      }}
    >
      <span style={{ fontSize: 14, flexShrink: 0 }}>{meta.icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{toast.message}</span>
    </div>
  ) : null;

  return { toast, showToast, ToastNode };
}
