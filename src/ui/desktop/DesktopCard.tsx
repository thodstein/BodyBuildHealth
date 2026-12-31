/**
 * DesktopCard.tsx — карточка кита v3 Windows-оболочки: tier
 * hero/summary/standard/ghost и интерактивное состояние. Презентационная
 * обёртка классов `.d-card` / `.d-card--<tier>` / `.is-interactive`;
 * остальные атрибуты (onClick, role, tabIndex, data-*, aria-*) пробрасываются.
 */

import React from 'react';

export type DesktopCardTier = 'hero' | 'summary' | 'standard' | 'ghost';

export interface DesktopCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tier?: DesktopCardTier;
  interactive?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export const DesktopCard: React.FC<DesktopCardProps> = ({
  tier = 'standard',
  interactive = false,
  className,
  children,
  ...rest
}) => (
  <div
    {...rest}
    className={'d-card d-card--' + tier + (interactive ? ' is-interactive' : '') + (className ? ' ' + className : '')}
    data-interactive={interactive ? 'true' : undefined}
  >
    {children}
  </div>
);
