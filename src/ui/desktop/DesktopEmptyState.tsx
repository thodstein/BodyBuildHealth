/**
 * DesktopEmptyState.tsx — пустое состояние Windows-оболочки (мастер-план
 * §11.5.4): контурная иконка в glass-круге, заголовок, 1–2 строки
 * объяснения и одно действие. Без стоковых иллюстраций.
 */

import React from 'react';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopEmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const DesktopEmptyState: React.FC<DesktopEmptyStateProps> = ({
  title,
  description,
  icon,
  action,
  className,
}) => (
  <div className={'d-empty2' + (className ? ' ' + className : '')}>
    <div className="d-empty2-icon" aria-hidden="true">
      {icon ?? <DesktopIcon name="circle" size={24} />}
    </div>
    <h3 className="d-empty2-title">{title}</h3>
    {description ? <p className="d-empty2-text">{description}</p> : null}
    {action ? <div className="d-empty2-action">{action}</div> : null}
  </div>
);
