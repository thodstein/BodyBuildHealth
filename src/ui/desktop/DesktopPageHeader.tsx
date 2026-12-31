/**
 * DesktopPageHeader.tsx — заголовок экрана Windows-оболочки
 * («Precision Glass Workspace»): крошки, eyebrow, h1, подзаголовок, meta-чипы
 * и действия справа. Один h1 на экран — ответственность вызывающего кода.
 */

import React from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopPageBreadcrumb {
  label: string;
  onClick?: () => void;
}

export interface DesktopPageHeaderProps {
  eyebrow?: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumbs?: DesktopPageBreadcrumb[];
  className?: string;
}

export const DesktopPageHeader: React.FC<DesktopPageHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  meta,
  actions,
  breadcrumbs,
  className,
}) => {
  const locale = useLocale();
  const crumbs = Array.isArray(breadcrumbs) ? breadcrumbs.filter((crumb) => crumb && crumb.label) : [];

  return (
    <header className={'d-page-header' + (className ? ' ' + className : '')}>
      <div className="d-page-header-text">
        {crumbs.length > 0 ? (
          <nav className="d-page-breadcrumbs" aria-label={pick(locale, 'Хлебные крошки', 'Breadcrumbs')}>
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1;
              return (
                <React.Fragment key={`${crumb.label}-${index}`}>
                  {index > 0 ? (
                    <span className="d-page-crumb-sep" aria-hidden="true">
                      <DesktopIcon name="chevronRight" size={12} />
                    </span>
                  ) : null}
                  {crumb.onClick ? (
                    <button
                      type="button"
                      className="d-page-crumb d-page-crumb-link"
                      aria-current={last ? 'page' : undefined}
                      onClick={crumb.onClick}
                    >
                      {crumb.label}
                    </button>
                  ) : (
                    <span className="d-page-crumb" aria-current={last ? 'page' : undefined}>
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        ) : null}
        {eyebrow ? <div className="d-page-eyebrow">{eyebrow}</div> : null}
        <h1 className="d-page-title">{title}</h1>
        {subtitle ? <p className="d-page-sub">{subtitle}</p> : null}
        {meta ? <div className="d-page-meta">{meta}</div> : null}
      </div>
      {actions ? <div className="d-page-actions">{actions}</div> : null}
    </header>
  );
};
