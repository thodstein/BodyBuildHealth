/**
 * HubGrid.tsx — хаб-паттерн Lumen Ledger: сетка карточек-разделов с живыми
 * показаниями (2 колонки на телефоне, auto-fit на широком экране). Карточка —
 * кнопка ≥44px с иконкой, оверлайном, серифным названием и показанием.
 */
import React from 'react';
import { Icon, type IconName } from './Icon';

export interface HubCardProps {
  title: string;
  overline?: string;
  icon?: IconName;
  reading?: React.ReactNode;
  hint?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** Доступное имя кнопки (если текст карточки недостаточен). */
  ariaLabel?: string;
  className?: string;
  testId?: string;
  /** Значение `data-tab` для карточек-сегментов навигации. */
  dataTab?: string;
  /** Бейдж-сигнал карточки (`data-badge`); пустая строка — бейджа нет. */
  badge?: string;
}

export const HubCard: React.FC<HubCardProps> = ({
  title,
  overline,
  icon,
  reading,
  hint,
  onClick,
  disabled,
  ariaLabel,
  className,
  testId,
  dataTab,
  badge,
}) => {
  const cls = ['lx-hub-card', className || ''].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      className={cls}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={testId}
      data-tab={dataTab}
      data-badge={badge ?? ''}
    >
      <span className="lx-hub-card__top">
        {icon && (
          <span className="lx-hub-card__icon" aria-hidden="true">
            <Icon name={icon} size={18} />
          </span>
        )}
        {overline && <span className="lx-hub-card__overline">{overline}</span>}
        <span className="lx-hub-card__arrow" aria-hidden="true">
          <Icon name="chevronRight" size={16} />
        </span>
      </span>
      <span className="lx-hub-card__title">{title}</span>
      {reading != null && <span className="lx-hub-card__reading lx-num">{reading}</span>}
      {hint && <span className="lx-hub-card__hint">{hint}</span>}
    </button>
  );
};

export interface HubGridProps {
  children: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

export const HubGrid: React.FC<HubGridProps> = ({ children, ariaLabel, className }) => {
  const cls = ['lx-hub-grid', className || ''].filter(Boolean).join(' ');
  return (
    <div className={cls} role="group" aria-label={ariaLabel} data-lx-hub-grid>
      {children}
    </div>
  );
};
