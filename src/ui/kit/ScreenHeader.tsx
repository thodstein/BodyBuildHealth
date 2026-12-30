/**
 * ScreenHeader.tsx — серифная обложка экрана Lumen Ledger.
 * Оверлайн 11px → display-заголовок (Palatino/Georgia) → подзаголовок →
 * тонкая линейка; действия справа (на узких экранах уходят под заголовок).
 */
import React from 'react';

export interface ScreenHeaderProps {
  /** Надзаголовок (uppercase-оверлайн). */
  overline?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  as?: 'h1' | 'h2';
  className?: string;
  id?: string;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  overline,
  title,
  subtitle,
  actions,
  as = 'h1',
  className,
  id,
}) => {
  const Heading = as;
  const cls = ['lx-header', className || ''].filter(Boolean).join(' ');
  return (
    <header className={cls} data-lx-header>
      <div className="lx-header__main">
        {overline && <span className="lx-overline lx-header__overline">{overline}</span>}
        <Heading id={id} className="lx-header__title">
          {title}
        </Heading>
        {subtitle && <p className="lx-header__sub">{subtitle}</p>}
        <hr className="lx-header__rule" aria-hidden="true" />
      </div>
      {actions && <div className="lx-header__actions">{actions}</div>}
    </header>
  );
};
