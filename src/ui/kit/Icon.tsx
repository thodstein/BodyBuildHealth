/**
 * Icon.tsx — единая иконка Lumen Ledger (kit v2, волна 16 / UI-W0).
 *
 * 24-сетка, stroke 1.6, currentColor. База — 84 имени NativeIcons
 * (63 прежних + 21 добор для навигации, хаба и действий). Без сторонних
 * зависимостей и эмодзи. Доступность: без `label` иконка декоративная
 * (aria-hidden), с `label` — role="img" и aria-label.
 */
import React from 'react';
import { NATIVE_ICON_NAMES, NATIVE_ICON_PATHS, type NativeIconName } from '../native/NativeIcons';

export type IconName = NativeIconName;

/** Все имена набора (для тестов полноты и документации). */
export const ICON_NAMES: readonly IconName[] = NATIVE_ICON_NAMES;

export interface IconProps {
  name: IconName | string;
  size?: number;
  strokeWidth?: number;
  className?: string;
  /** Доступное имя: задано → role="img" + aria-label; не задано → декоративная (aria-hidden). */
  label?: string;
}

export const Icon: React.FC<IconProps> = ({ name, size = 20, strokeWidth = 1.6, className, label }) => {
  const labelled = typeof label === 'string' && label.trim().length > 0;
  const cls = ['lx-icon', className || ''].filter(Boolean).join(' ');
  const node = (NATIVE_ICON_PATHS as Record<string, React.ReactNode>)[name] ?? <circle cx="12" cy="12" r="5" />;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cls}
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? label : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      data-lx-icon={name}
    >
      {node}
    </svg>
  );
};
