/**
 * athletic-ui.tsx — Unified Athletic Precision Dark primitives (.ath-*)
 * Shared across BB-Auto, PL-Auto, and ExecutionZone.
 * - Always enforces type="button" and >= 44px touch targets
 * - Zero bare #hex colors (uses CSS custom properties from styles-athletic.css)
 * - Uses NativeIcon vector SVGs instead of raw emojis
 */
import React from 'react';
import { NativeIcon, type NativeIconName } from '../native/NativeIcons';

export const AthIcon: React.FC<{
  name: NativeIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}> = ({ name, size = 18, strokeWidth = 1.85, className }) => (
  <NativeIcon name={name} size={size} strokeWidth={strokeWidth} className={className} />
);

export const AthCard: React.FC<{
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: NativeIconName;
  badge?: React.ReactNode;
  elevated?: boolean;
  interactive?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ title, subtitle, icon, badge, elevated, interactive, className, style, children }) => {
  const cls = [
    'ath-card',
    elevated ? 'ath-card--elevated' : '',
    interactive ? 'ath-card--interactive' : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <section className={cls} style={style}>
      {(title || icon || badge) && (
        <div className="ath-card__head">
          {icon && (
            <span className="ath-card__icon" aria-hidden="true">
              <AthIcon name={icon} size={16} />
            </span>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            {title && <div className="ath-card__title">{title}</div>}
            {subtitle && <div className="ath-card__sub">{subtitle}</div>}
          </div>
          {badge && <div style={{ flexShrink: 0 }}>{badge}</div>}
        </div>
      )}
      {children}
    </section>
  );
};

export const AthKpiGrid: React.FC<{
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ className, style, children }) => (
  <div className={['ath-kpi-grid', className || ''].filter(Boolean).join(' ')} style={style}>
    {children}
  </div>
);

export const AthKpiTile: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: string;
  accent?: string;
}> = ({ label, value, hint, accent }) => (
  <div className="ath-kpi">
    <span className="ath-kpi__label">{label}</span>
    <span className="ath-kpi__value ath-num" style={accent ? { color: accent } : undefined}>
      {value}
    </span>
    {hint && <span className="ath-kpi__hint">{hint}</span>}
  </div>
);

export interface AthStepItem<T extends string = string> {
  id: T;
  label: string;
  num?: string | number;
  icon?: NativeIconName;
  badge?: string | number;
}

export function AthStepNav<T extends string = string>({
  steps,
  active,
  onSelect,
  ariaLabel = 'Шаги планировщика',
  className,
}: {
  steps: AthStepItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  ariaLabel?: string;
  className?: string;
}): React.ReactElement {
  return (
    <nav
      className={['ath-step-nav', className || ''].filter(Boolean).join(' ')}
      aria-label={ariaLabel}
    >
      {steps.map((s, idx) => {
        const isActive = s.id === active;
        return (
          <button
            key={s.id}
            type="button"
            className={['ath-step-pill', isActive ? 'ath-step-pill--active' : ''].filter(Boolean).join(' ')}
            aria-current={isActive ? 'step' : undefined}
            data-step={s.id}
            onClick={() => onSelect(s.id)}
          >
            {s.num != null ? (
              <span className="ath-step-pill__num">{s.num}</span>
            ) : s.icon ? (
              <AthIcon name={s.icon} size={15} />
            ) : (
              <span className="ath-step-pill__num">{idx + 1}</span>
            )}
            <span>{s.label}</span>
            {s.badge != null && <span className="ath-badge">{s.badge}</span>}
          </button>
        );
      })}
    </nav>
  );
}

export interface AthSegmentOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: NativeIconName;
  disabled?: boolean;
  ariaLabel?: string;
}

export function AthSegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  style,
}: {
  options: AthSegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}): React.ReactElement {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={['ath-segmented', className || ''].filter(Boolean).join(' ')}
      style={style}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            aria-label={opt.ariaLabel}
            disabled={opt.disabled}
            className={['ath-segmented__item', active ? 'ath-segmented__item--active' : ''].filter(Boolean).join(' ')}
            onClick={() => onChange(opt.value)}
          >
            {opt.icon && <AthIcon name={opt.icon} size={15} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type AthButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';

export const AthButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: AthButtonVariant;
    icon?: NativeIconName;
  }
> = ({ variant = 'default', icon, className, children, type = 'button', ...rest }) => {
  const cls = [
    'ath-btn',
    variant !== 'default' ? `ath-btn--${variant}` : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={cls} {...rest}>
      {icon && <AthIcon name={icon} size={15} />}
      {children}
    </button>
  );
};

export const AthBadge: React.FC<{
  tone?: 'default' | 'accent' | 'warn' | 'danger' | 'info';
  icon?: NativeIconName;
  children: React.ReactNode;
}> = ({ tone = 'default', icon, children }) => (
  <span className={['ath-badge', tone !== 'default' ? `ath-badge--${tone}` : ''].filter(Boolean).join(' ')}>
    {icon && <AthIcon name={icon} size={12} />}
    {children}
  </span>
);

export const AthConsentBanner: React.FC<{
  title: string;
  description: string;
  changes?: string[];
  acceptLabel?: string;
  rejectLabel?: string;
  acceptProps?: React.ButtonHTMLAttributes<HTMLButtonElement> & Record<string, unknown>;
  rejectProps?: React.ButtonHTMLAttributes<HTMLButtonElement> & Record<string, unknown>;
  onAccept: () => void;
  onReject: () => void;
  testId?: string;
}> = ({
  title,
  description,
  changes,
  acceptLabel = 'Применить изменения к циклу',
  rejectLabel = 'Оставить исходный цикл',
  acceptProps,
  rejectProps,
  onAccept,
  onReject,
  testId,
}) => (
  <div className="ath-consent-banner" role="alertdialog" aria-live="polite" data-testid={testId}>
    <div className="ath-consent-banner__title">
      <AthIcon name="shield" size={16} />
      <span>{title}</span>
    </div>
    <div className="ath-consent-banner__body">{description}</div>
    {changes && changes.length > 0 && (
      <ul className="ath-consent-banner__list">
        {changes.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    )}
    <div className="ath-consent-banner__actions">
      <AthButton variant="primary" icon="check" onClick={onAccept} {...acceptProps}>
        {acceptLabel}
      </AthButton>
      <AthButton variant="ghost" icon="x" onClick={onReject} {...rejectProps}>
        {rejectLabel}
      </AthButton>
    </div>
  </div>
);
