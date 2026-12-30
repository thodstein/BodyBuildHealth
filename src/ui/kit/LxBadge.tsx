/**
 * LxBadge.tsx — статусный бейдж Lumen Ledger: тоновая точка (цвет — не
 * единственный носитель смысла: текст всегда видим) + подпись. Без интерактива.
 */
import React from 'react';
import { Icon, type IconName } from './Icon';

export type LxBadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';

export interface LxBadgeProps {
  tone?: LxBadgeTone;
  /** Без цветной точки (просто подпись). */
  plain?: boolean;
  icon?: IconName;
  children: React.ReactNode;
  className?: string;
  title?: string;
}

export const LxBadge: React.FC<LxBadgeProps> = ({ tone = 'neutral', plain, icon, children, className, title }) => {
  const cls = [
    'lx-badge',
    tone !== 'neutral' ? `lx-badge--${tone}` : '',
    plain ? 'lx-badge--plain' : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls} title={title}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
};
