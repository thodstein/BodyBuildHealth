/**
 * DesktopErrorState.tsx — состояние ошибки кита v3 Windows-оболочки:
 * `role="alert"`, заголовок, пояснение и действие «Повторить» (retry).
 * Текст по умолчанию и подпись кнопки локализованы (RU/EN).
 */

import React from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopErrorStateProps {
  title: string;
  text?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export const DesktopErrorState: React.FC<DesktopErrorStateProps> = ({
  title,
  text,
  onRetry,
  retryLabel,
  className,
}) => {
  const locale = useLocale();
  const body =
    text ?? pick(locale, 'Не удалось загрузить данные. Попробуйте ещё раз.', 'Could not load data. Please try again.');
  const retry = retryLabel ?? pick(locale, 'Повторить', 'Retry');

  return (
    <div className={'d-error-state' + (className ? ' ' + className : '')} role="alert">
      <span className="d-error-icon" aria-hidden="true">
        <DesktopIcon name="alert" size={22} />
      </span>
      <div className="d-error-title">{title}</div>
      <p className="d-error-text">{body}</p>
      {onRetry ? (
        <button type="button" className="d-btn d-error-retry" onClick={onRetry}>
          {retry}
        </button>
      ) : null}
    </div>
  );
};
