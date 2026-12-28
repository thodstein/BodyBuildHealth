import React, { useCallback, useEffect, useId, useRef } from 'react';
import './arm-design.css';
import './arm-design-v2.css';
import { armL, armPick, subscribeArmLang, useArmLang } from '../../../data/arm-i18n';

/** Прокрутить внешний контейнер приложения (не только window) к началу ARM-планировщика. */
export function armScrollTop() {
  try {
    if (typeof document === 'undefined') return;
    if (/jsdom/i.test(String(globalThis.navigator?.userAgent || ''))) return;
    const root = document.querySelector('[data-arm="v2-app"], [data-arm="v2-library"], [data-arm="v2-plan-viewer"]');
    let node: HTMLElement | null = root?.parentElement || null;
    while (node) {
      if (node.scrollHeight > node.clientHeight + 2 && node.scrollTop > 0) node.scrollTop = 0;
      node = node.parentElement;
    }
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
    (root as HTMLElement | null)?.scrollIntoView?.({ block: 'start', inline: 'nearest' });
  } catch {
    /* прокрутка — не критично */
  }
}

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
  const locale = useArmLang();
  const tr = (ru: string, en: string) => armPick(locale, ru, en);
  return (
    <div className="av2-card" role="status" aria-live="polite" data-arm="v2-loading">
      <div className="av2-row">
        <span className="av2-badge av2-badge-info">{tr('Сборка', 'Building')}</span>
        <span className="av2-sub">{props.text || tr('Собираем план…', 'Building the plan…')}</span>
      </div>
      <div className="av2-bar-track" style={{ marginTop: 12 }} aria-hidden="true">
        <div className="av2-bar-fill" style={{ width: '55%' }} />
      </div>
    </div>
  );
}

export function ArmErrorState(props: { message: string; onRetry?: () => void; details?: string }) {
  const locale = useArmLang();
  const tr = (ru: string, en: string) => armPick(locale, ru, en);
  return (
    <div className="av2-card" role="alert" data-arm="v2-error">
      <h3 className="av2-card-title">{tr('Не удалось выполнить действие', 'Could not complete the action')}</h3>
      <p className="av2-sub">{props.message}</p>
      {props.onRetry ? (
        <button type="button" className="av2-btn av2-btn-primary" onClick={props.onRetry}>
          {tr('Повторить', 'Retry')}
        </button>
      ) : null}
      {props.details ? (
        <details style={{ marginTop: 8 }}>
          <summary className="av2-cap">{tr('Технические детали', 'Technical details')}</summary>
          <pre className="av2-cap" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {props.details}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export function ArmOfflinePill() {
  const locale = useArmLang();
  const tr = (ru: string, en: string) => armPick(locale, ru, en);
  return (
    <span
      className="av2-badge av2-badge-info"
      data-arm="v2-offline"
      title={tr('Данные сохраняются на устройстве', 'Data is stored on this device')}
    >
      {tr('Офлайн · локально', 'Offline · on-device')}
    </span>
  );
}

export function ArmModeSwitch(props: {
  value: 'fast' | 'standard' | 'pro';
  onChange: (m: 'fast' | 'standard' | 'pro') => void;
}) {
  const locale = useArmLang();
  const tr = (ru: string, en: string) => armPick(locale, ru, en);
  const modes: Array<{ id: 'fast' | 'standard' | 'pro'; label: string; hint: string }> = [
    { id: 'fast', label: tr('Быстрый', 'Fast'), hint: tr('6–10 ответов, план сразу', '6–10 answers, plan right away') },
    {
      id: 'standard',
      label: tr('Обычный', 'Standard'),
      hint: tr('5 шагов, базовые настройки', '5 steps, core settings'),
    },
    {
      id: 'pro',
      label: tr('Про', 'Pro'),
      hint: tr('все параметры, диагностика, ПЭД, год', 'all settings, diagnostics, PED, year'),
    },
  ];
  return (
    <div
      role="group"
      aria-label={tr('Режим планировщика', 'Planner mode')}
      className="av2-row"
      data-arm="v2-mode-switch"
    >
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
  private unsubLang: (() => void) | null = null;
  componentDidMount() {
    this.unsubLang = subscribeArmLang(() => this.forceUpdate());
  }
  componentWillUnmount() {
    this.unsubLang?.();
    this.unsubLang = null;
  }
  render() {
    if (this.state.error) {
      return (
        <div className="arm-v2 train-arm ath-scope">
          <div className="av2-card" role="alert">
            <h2 className="av2-title">{armL('ARM-планировщик: ошибка интерфейса', 'ARM planner: interface error')}</h2>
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
                {armL('Перезапустить экран', 'Restart screen')}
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocus = useRef<Element | null>(null);
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;
  const locale = useArmLang();
  const tr = (ru: string, en: string) => armPick(locale, ru, en);
  const titleId = useId();
  useEffect(() => {
    if (!props.open) return;
    prevFocus.current = typeof document !== 'undefined' ? document.activeElement : null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const nodes = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
          e.preventDefault();
          first.focus();
        }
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
  }, [props.open, titleId]);
  const onBackdrop = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onCloseRef.current();
  }, []);
  if (!props.open) return null;
  return (
    <div className="av2-sheet-backdrop" onClick={onBackdrop} data-arm="v2-sheet">
      <div
        ref={dialogRef}
        className="av2-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-label={props.title}
      >
        <div className="av2-row av2-row-between" style={{ marginBottom: 12 }}>
          <h2 id={titleId} className="av2-card-title" style={{ margin: 0 }}>
            {props.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="av2-btn av2-btn-ghost"
            onClick={() => onCloseRef.current()}
            aria-label={tr('Закрыть', 'Close')}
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
