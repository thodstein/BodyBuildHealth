/**
 * DesktopBanner.tsx — информационный баннер кита v3 Windows-оболочки:
 * тона info/ok/warning/danger (`data-tone`), опциональные иконка, заголовок,
 * тело и действие. `danger` объявляется ролью alert, остальные — status.
 */

import React from 'react';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';

export type DesktopBannerTone = 'info' | 'ok' | 'warning' | 'danger';

export interface DesktopBannerProps {
  tone?: DesktopBannerTone;
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  icon?: DesktopIconName;
}

export const DesktopBanner: React.FC<DesktopBannerProps> = ({ tone = 'info', title, children, action, icon }) => (
  <div className="d-banner" data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
    {icon ? (
      <span className="d-banner-icon" aria-hidden="true">
        <DesktopIcon name={icon} size={18} />
      </span>
    ) : null}
    <div className="d-banner-body">
      {title ? <div className="d-banner-title">{title}</div> : null}
      {children}
    </div>
    {action ? <div className="d-banner-action">{action}</div> : null}
  </div>
);
