/**
 * LxButton.tsx — кнопка Lumen Ledger (pill, min-height 44px, press-scale 0.98,
 * focus-visible по токену --focus-ring). Варианты: default / primary / ghost /
 * danger; размеры md/sm; иконочная кнопка 44×44 с обязательным aria-label
 * (тип-контракт + runtime-страховка: в dev без имени бросает, в prod — не падает).
 */
import React from 'react';
import { Icon, type IconName } from './Icon';

export type LxButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';
export type LxButtonSize = 'md' | 'sm';

type LxButtonCommon = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> & {
  variant?: LxButtonVariant;
  size?: LxButtonSize;
  icon?: IconName;
  iconRight?: IconName;
};

export type LxButtonProps = LxButtonCommon &
  (
    | { iconOnly: true; 'aria-label': string; children?: never }
    | { iconOnly?: false; 'aria-label'?: string; children?: React.ReactNode }
  );

/** Внутренний «широкий» тип для деструктуризации объединения без any. */
type LxButtonInternalProps = LxButtonCommon & {
  iconOnly?: boolean;
  'aria-label'?: string;
  children?: React.ReactNode;
};

export const LxButton: React.FC<LxButtonProps> = (rawProps) => {
  const {
    variant = 'default',
    size = 'md',
    icon,
    iconRight,
    iconOnly,
    className,
    children,
    type = 'button',
    ...rest
  } = rawProps as LxButtonInternalProps;
  const iconOnlyOn = iconOnly === true;
  if (iconOnlyOn && !rest['aria-label'] && !rest['aria-labelledby']) {
    if (import.meta.env?.DEV) {
      throw new Error('LxButton iconOnly требует aria-label');
    }
    if (rest.title) rest['aria-label'] = rest.title;
  }
  const cls = [
    'lx-btn',
    variant !== 'default' ? `lx-btn--${variant}` : '',
    size === 'sm' ? 'lx-btn--sm' : '',
    iconOnlyOn ? 'lx-btn--icon' : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={cls} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      {!iconOnlyOn && children}
      {iconRight && <Icon name={iconRight} size={16} />}
    </button>
  );
};
