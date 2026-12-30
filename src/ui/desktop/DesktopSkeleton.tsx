/**
 * DesktopSkeleton.tsx — скелетон загрузки Windows-оболочки: карточки, список
 * или строки текста с shimmer (мастер-план §11.5.4). Семантика: role=status,
 * aria-busy, aria-label; оформление — pure CSS классы.
 */

import React from 'react';

function clampRows(rows: number | undefined): number {
  const n = Number(rows);
  if (!Number.isFinite(n)) return 3;
  return Math.max(0, Math.min(30, Math.floor(n)));
}

export const DesktopSkeleton: React.FC<{
  rows?: number;
  variant?: 'cards' | 'list' | 'text';
  className?: string;
  label?: string;
}> = ({ rows, variant = 'list', className, label }) => {
  const count = clampRows(rows);
  const itemClass = variant === 'cards' ? 'd-skeleton-card' : 'd-skeleton-line';
  const items = Array.from({ length: count }, (_, index) => <div key={index} className={itemClass} />);

  return (
    <div
      className={'d-skeleton d-skeleton-' + variant + (className ? ' ' + className : '')}
      role="status"
      aria-busy="true"
      aria-label={label || 'Загрузка…'}
    >
      {items}
    </div>
  );
};
