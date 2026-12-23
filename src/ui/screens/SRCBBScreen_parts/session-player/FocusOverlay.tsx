/**
 * FocusOverlay.tsx — полноэкранная оболочка «Зал-фокус» поверх всего приложения.
 *
 * SessionPlayer живёт внутри карточки ExecutionZone (внутри .screen с z-index:1),
 * поэтому fixed-слой внутри неё не может перекрыть нижнюю навигацию (z-index:100)
 * и оказывается ниже свёртки тренинга. Портал в document.body выносит фокус на
 * верхний уровень приложения: он открывается сразу на весь экран и закрывает
 * нижнюю навигацию, пока идёт основная часть тренировки.
 */
import React from 'react';
import { createPortal } from 'react-dom';

export function FocusOverlay({ children }: { children: React.ReactNode }) {
  const content = (
    <div
      data-session="focus-shell"
      role="dialog"
      aria-modal="true"
      aria-label="Проведение тренировки"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        overflowY: 'auto',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch',
        overscrollBehavior: 'contain',
        background:
          'radial-gradient(circle at 50% 0%, var(--accent-soft, rgba(0,230,138,0.14)), transparent 46%), var(--surface-1, #12161d)',
        padding: 'max(8px, env(safe-area-inset-top)) 12px max(24px, env(safe-area-inset-bottom))',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto' }}>{children}</div>
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}
