/**
 * DesktopToolbar.tsx — строка фильтров/поиска/сортировки/действий экрана
 * Windows-оболочки (кит v3): `role="toolbar"` с доступным именем.
 */

import React from 'react';

export interface DesktopToolbarProps {
  label: string;
  children: React.ReactNode;
  className?: string;
}

export const DesktopToolbar: React.FC<DesktopToolbarProps> = ({ label, children, className }) => (
  <div role="toolbar" aria-label={label} className={'d-toolbar' + (className ? ' ' + className : '')}>
    {children}
  </div>
);
