/**
 * DesktopPageHeader.tsx — заголовок экрана Windows-оболочки
 * («Precision Glass Workspace»): eyebrow, h1, подзаголовок, meta-чипы и
 * действия справа. Один h1 на экран — ответственность вызывающего кода.
 */

import React from 'react';

export interface DesktopPageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const DesktopPageHeader: React.FC<DesktopPageHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  meta,
  actions,
  className,
}) => (
  <header className={'d-page-header' + (className ? ' ' + className : '')}>
    <div className="d-page-header-text">
      {eyebrow ? <div className="d-page-eyebrow">{eyebrow}</div> : null}
      <h1 className="d-page-title">{title}</h1>
      {subtitle ? <p className="d-page-sub">{subtitle}</p> : null}
      {meta ? <div className="d-page-meta">{meta}</div> : null}
    </div>
    {actions ? <div className="d-page-actions">{actions}</div> : null}
  </header>
);
