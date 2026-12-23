import React, { useCallback, useEffect, useRef } from 'react';
import './arm-design.css';
import './arm-design-v2.css';

/** ARM-R10: состояния/ошибки/уведомления/переключатель режимов (без raw hex и banned API). */

export function ArmNotice(props: {
  tone?: 'info' | 'ok' | 'warn' | 'danger';
  children: React.ReactNode;
  role?: string;
}) {
  const cls =
    props.tone === 'warn'
      ? 'av2-notice av2-notice-warn'
      : props.tone === 'danger'
        ? 'av2-notice av2-notice-danger'
        : props.tone === 'ok'
          ? 'av2-notice av2-notice-ok'
          : 'av2-notice';
  return (
    <div className={cls} role={props.role || (props.tone === 'danger' ? 'alert' : 'status')}>
      {props.children}
    </div>
  );
}

export function ArmBadge(props: { tone?: 'ok' | 'warn' | 'danger' | 'info' | 'muted'; children: React.ReactNode }) {
  const cls =
    props.tone === 'ok'
      ? 'av2-badge av2-badge-ok'
      : props.tone === 'warn'
        ? 'av2-badge av2-badge-warn'
        : props.tone === 'danger'
          ? 'av2-badge av2-badge-danger'
          : props.tone === 'info'
            ? 'av2-badge av2-badge-info'
            : 'av2-badge';
  return <span className={cls}>{props.children}</span>;
}

export function ArmEmptyState(props: { title: string; text?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="av2-card" data-arm="v2-empty">
      <h3 className="av2-card-title">{props.title}</h3>
      {props.text ? <p className="av2-sub">{props.text}</p> : null}
      {props.actionLabel && props.onAction ? (
        <button type="button" className="av2-btn av2-btn-primary" onClick={props.onAction}>
          {props.actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ArmLoading(props: { text?: string }) {
  return (
    <div className="av2-card" role="status" aria-live="polite" data-arm="v2-loading">
      <div className="av2-row">
        <span className="av2-badge av2-badge-info">Сборка</span>
        <span className="av2-sub">{props.text || 'Собираем план…'}</span>
      </div>
      <div className="av2-bar-track" style={{ marginTop: 12 }} aria-hidden="true">
        <div className="av2-bar-fill" style={{ width: '55%' }} />
      </div>
    </div>
  );
}

export function ArmErrorState(props: { message: string; onRetry?: () => void; details?: string }) {
  return (
    <div className="av2-card" role="alert" data-arm="v2-error">
      <h3 className="av2-card-title">Не удалось выполнить действие</h3>
      <p className="av2-sub">{props.message}</p>
      {props.onRetry ? (
        <button type="button" className="av2-btn av2-btn-primary" onClick={props.onRetry}>
          Повторить
        </button>
      ) : null}
      {props.details ? (
        <details style={{ marginTop: 8 }}>
          <summary className="av2-cap">Технические детали</summary>
          <pre className="av2-cap" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {props.details}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export function ArmOfflinePill() {
  return (
    <span className="av2-badge av2-badge-info" data-arm="v2-offline" title="Данные сохраняются на устройстве">
      Офлайн · локально
    </span>
  );
}

export function ArmModeSwitch(props: {
  value: 'fast' | 'standard' | 'pro';
  onChange: (m: 'fast' | 'standard' | 'pro') => void;
}) {
  const modes: Array<{ id: 'fast' | 'standard' | 'pro'; label: string; hint: string }> = [
    { id: 'fast', label: 'Быстрый', hint: '6–10 ответов, план сразу' },
    { id: 'standard', label: 'Обычный', hint: '5 шагов, базовые настройки' },
    { id: 'pro', label: 'Про', hint: 'все параметры, диагностика, ПЭД, год' },
  ];
  return (
    <div role="group" aria-label="Режим планировщика" className="av2-row" data-arm="v2-mode-switch">
      {modes.map((m) => (
        <button
          key={m.id}
          type="button"
          className="av2-chip"
          aria-pressed={props.value === m.id}
          title={m.hint}
          onClick={() => props.onChange(m.id)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

export class ArmErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset?: () => void },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode; onReset?: () => void }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch() {
    /* не роняем всё окно приложения */
  }
  render() {
    if (this.state.error) {
      return (
        <div className="arm-v2 train-arm ath-scope">
          <div className="av2-card" role="alert">
            <h2 className="av2-title">ARM-планировщик: ошибка интерфейса</h2>
            <p className="av2-sub">{String(this.state.error?.message || this.state.error)}</p>
            <div className="av2-actions">
              <button
                type="button"
                className="av2-btn av2-btn-primary"
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onReset?.();
                }}
              >
                Перезапустить экран
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Доступный bottom-sheet: Esc/фон/кнопка закрытия, возврат фокуса (ARM-R10). */
export function ArmSheet(props: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  tabs?: React.ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const prevFocus = useRef<Element | null>(null);
  useEffect(() => {
    if (!props.open) return;
    prevFocus.current = typeof document !== 'undefined' ? document.activeElement : null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        props.onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => closeRef.current?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
      try {
        (prevFocus.current as HTMLElement | null)?.focus?.();
      } catch {
        /* ignore */
      }
    };
  }, [props.open, props.onClose]);
  const onBackdrop = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) props.onClose();
    },
    [props.onClose],
  );
  if (!props.open) return null;
  return (
    <div className="av2-sheet-backdrop" onClick={onBackdrop} data-arm="v2-sheet">
      <div className="av2-sheet" role="dialog" aria-modal="true" aria-label={props.title}>
        <div className="av2-row av2-row-between" style={{ marginBottom: 12 }}>
          <h2 className="av2-card-title" style={{ margin: 0 }}>
            {props.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="av2-btn av2-btn-ghost"
            onClick={props.onClose}
            aria-label="Закрыть"
          >
            ✕
          </button>
        </div>
        {props.tabs}
        {props.children}
      </div>
    </div>
  );
}
