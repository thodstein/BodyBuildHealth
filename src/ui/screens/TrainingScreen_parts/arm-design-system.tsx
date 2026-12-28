/**
 * arm-design-system.tsx — презентационные примитивы арм-планировщика.
 *
 * Тонкие обёртки над классами arm-design.css (импорт стилей — здесь же,
 * статически, как SupportVisualUpgrade.css в своём экране; shared-файлы
 * и main.tsx не тронуты). Логики ноль: все пропсы уходят в DOM 1-в-1,
 * строки/aria/роли задаёт вызывающий (контракты тестов не меняются).
 */
import React from 'react';
import ReactDOM from 'react-dom';
import './arm-design.css';
import { isNativeApp } from '../../../core/app-platform';
import { ensureArmApkStyles } from './arm-apk-loader';
import { haptics } from '../../../core/native-bridge';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { armL, useArmLang } from '../../../data/arm-i18n';

function buzz(): void {
  try {
    void haptics('light');
  } catch {
    /* no-op: тихий режим вне устройства */
  }
}

type DivProps = React.HTMLAttributes<HTMLDivElement>;
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

/** Корень поверхности: держит train-* класс + arm-apk только в native. */
export function AdRoot({
  rootClass,
  maxWidth,
  children,
}: {
  rootClass: string;
  maxWidth?: number;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    ensureArmApkStyles();
  }, []);
  return (
    <div
      className={isNativeApp() ? `${rootClass} arm-apk ad-wrap ath-scope` : `${rootClass} ad-wrap ath-scope`}
      style={maxWidth ? { maxWidth } : undefined}
    >
      {children}
    </div>
  );
}

/** Шапка поверхности: иконка + заголовок + подзаголовок + правый слот. */
export function AdHead({
  icon,
  title,
  sub,
  side,
}: {
  icon: string;
  title: string;
  sub?: string;
  side?: React.ReactNode;
}) {
  return (
    <div className="ad-head">
      <div className="ad-head-ic" aria-hidden>
        {icon}
      </div>
      <div className="ad-head-tx">
        <h2 className="ad-head-title">{title}</h2>
        {sub ? <p className="ad-head-sub">{sub}</p> : null}
      </div>
      {side ? <div className="ad-head-side">{side}</div> : null}
    </div>
  );
}

export type AdStepDef = { id: string; label: string };

/**
 * Липкая лента шагов. Нумерация — визуальная (aria-hidden), доступное имя
 * кнопки = label 1-в-1 (контракт getByRole exact). numbered=false — для
 * лент категорий (табы хаба): там порядок не означает последовательность.
 */
export function AdSteps({
  steps,
  active,
  onSelect,
  hook,
  numbered = true,
  label,
}: {
  steps: AdStepDef[];
  active: string;
  onSelect: (id: string) => void;
  hook: string;
  numbered?: boolean;
  label?: string;
}) {
  useArmLang();
  return (
    <div className="ad-steps" data-arm={hook} aria-label={label ?? (numbered ? armL('Шаги') : armL('Вкладки'))}>
      {steps.map((s, i) => (
        <button
          key={s.id}
          aria-label={s.label}
          aria-pressed={active === s.id}
          data-active={active === s.id}
          className="ad-step"
          onClick={() => {
            buzz();
            onSelect(s.id);
          }}
        >
          {numbered ? (
            <span className="ad-step-n" aria-hidden>
              {i + 1}
            </span>
          ) : null}
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function AdCard({ className, children, ...rest }: DivProps) {
  return (
    <div className={className ? `ad-card ${className}` : 'ad-card'} {...rest}>
      {children}
    </div>
  );
}

export function AdSec({
  title,
  hint,
  children,
  hook,
  collapsible,
  defaultOpen,
  summary,
  status,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  hook?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  summary?: React.ReactNode;
  status?: 'ok' | 'warn';
}) {
  const [open, setOpen] = React.useState(defaultOpen ?? true);
  const dot = status ? <span className="ad-dot" data-s={status} aria-hidden /> : null;
  if (!collapsible) {
    return (
      <div className="ad-sec" {...(hook ? { 'data-arm': hook } : {})}>
        <div className="ad-sec-t">
          {dot}
          {title}
        </div>
        {hint ? <div className="ad-sec-hint">{hint}</div> : null}
        {children}
      </div>
    );
  }
  return (
    <div className="ad-sec" {...(hook ? { 'data-arm': hook } : {})}>
      <button type="button" className="ad-sec-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ad-sec-chev" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
        {dot}
        <span className="ad-sec-t">{title}</span>
        {!open && summary ? <span className="ad-sec-sum">{summary}</span> : null}
      </button>
      <div className="ad-sec-body" data-collapsed={!open}>
        {/* Один ребёнок для grid-template-rows: 0fr/1fr (как в AdSec конструктора):
            раньше hint+children лежали отдельными детьми, 0fr схлопывал только
            первого, а остальные оставались implicit-строками — свёрнутая секция
            занимала пустую высоту (аудит 2026-12: 338px пустого блока в экспорте). */}
        <div>
          {hint ? <div className="ad-sec-hint">{hint}</div> : null}
          {children}
        </div>
      </div>
    </div>
  );
}

export function AdGrid({ cols, children }: { cols: '2' | '3' | 'auto' | 'auto-sm'; children: React.ReactNode }) {
  return (
    <div className="ad-grid" data-cols={cols}>
      {children}
    </div>
  );
}

export function AdField({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="ad-field">
      <span className="ad-fl">{label}</span>
      {children}
    </label>
  );
}

export function AdSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="ad-switch"
      data-on={checked}
      onClick={() => {
        buzz();
        onChange(!checked);
      }}
    >
      <span className="ad-switch-track" aria-hidden>
        <span className="ad-switch-thumb" />
      </span>
      <span className="ad-switch-label">{label}</span>
    </button>
  );
}

export type AdSheetOption = { id: string; label: string; desc?: string };

const SHEET_FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const sheetFocusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(SHEET_FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true',
  );

export function AdSheetSelect({
  label,
  value,
  options,
  onChange,
  hook,
}: {
  label: string;
  value: string;
  options: AdSheetOption[];
  onChange: (v: string) => void;
  hook?: string;
}) {
  useArmLang();
  const [open, setOpen] = React.useState(false);
  const cur = options.find((o) => o.id === value);
  const titleId = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const initialOptionRef = React.useRef<HTMLButtonElement>(null);
  const selectedIndex = options.findIndex((o) => o.id === value);
  const focusIndex = selectedIndex >= 0 ? selectedIndex : options.length > 0 ? 0 : -1;
  useAndroidBackHandler(open, () => setOpen(false));
  React.useEffect(() => {
    if (!open) return;
    // Фокус внутрь шита (выбранная опция, иначе первая, иначе сам диалог),
    // Escape/Tab-трап не выпускают фокус из диалога, а закрытие любым путём
    // (включая Android back) возвращает фокус на триггер (паритет с BB/ТА).
    (initialOptionRef.current ?? dialogRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = sheetFocusableIn(dialog);
      if (focusable.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active);
      const onDialog = active === dialog;
      if (e.shiftKey && (active === first || onDialog || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || onDialog || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      triggerRef.current?.focus();
    };
  }, [open]);
  return (
    <div className="ad-sheet" {...(hook ? { 'data-arm': hook } : {})}>
      <button
        ref={triggerRef}
        type="button"
        className="ad-sheet-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${cur ? cur.label : '—'}`}
        onClick={() => {
          buzz();
          setOpen(true);
        }}
      >
        <span className="ad-fl">{label}</span>
        <span className="ad-sheet-value">{cur ? cur.label : '—'}</span>
        <span className="ad-sheet-chev" aria-hidden>
          ▾
        </span>
      </button>
      {open &&
        typeof document !== 'undefined' &&
        ReactDOM.createPortal(
          // Скоуп-обёртка: шит живёт в body (fixed ровно по вьюпорту, без
          // влияния backdrop-filter/transform предков), а классы .ad-* цепляются.
          // В native — тот же arm-apk скоуп, чтобы работали APK-правила шита.
          <div
            className={isNativeApp() ? 'train-arm arm-apk ath-scope' : 'train-arm ath-scope'}
            data-arm="sheet-portal"
          >
            <style>
              {
                '@keyframes adPopFade{from{opacity:0}to{opacity:1}}@keyframes adPopSheetUp{from{opacity:0;transform:translateY(8px) scale(0.98)}to{opacity:1;transform:none}}'
              }
            </style>
            <div
              className="ad-sheet-backdrop"
              style={{ alignItems: 'center', background: 'rgba(0,0,0,0.85)', animation: 'adPopFade 0.20s ease' }}
              onClick={() => setOpen(false)}
            >
              <div
                ref={dialogRef}
                className="ad-sheet-card"
                role="dialog"
                aria-modal="true"
                aria-label={label}
                aria-labelledby={titleId}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '88%',
                  maxWidth: 420,
                  maxHeight: '78vh',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border-subtle)',
                  boxShadow: 'var(--ath-shadow-card)',
                  padding: 0,
                  // overflow: hidden задаётся классом .ad-sheet-card в arm-design.css:
                  // глобальный mobile-рул styles.css (`div[style*='overflow: hidden']`)
                  // превращал inline-скрытие в visible и ломал скругление/клип шита.
                  display: 'flex',
                  flexDirection: 'column',
                  animation: 'adPopSheetUp 0.22s ease',
                }}
              >
                <div
                  style={{
                    height: 3,
                    flexShrink: 0,
                    background: 'var(--accent)',
                  }}
                />
                <div style={{ padding: '14px 16px', overflowY: 'auto', maxHeight: 'calc(78vh - 3px)' }}>
                  <div
                    id={titleId}
                    className="ad-sheet-title"
                    style={{
                      margin: '0 0 10px',
                      fontSize: 14,
                      fontWeight: 700,
                      color: 'var(--ad-acc)',
                      letterSpacing: 0,
                    }}
                  >
                    {label}
                  </div>
                  {options.map((o, i) => (
                    <button
                      key={o.id}
                      ref={i === focusIndex ? initialOptionRef : undefined}
                      type="button"
                      className="ad-sheet-opt"
                      data-active={o.id === value}
                      aria-pressed={o.id === value}
                      onClick={() => {
                        buzz();
                        onChange(o.id);
                        setOpen(false);
                      }}
                      style={{
                        display: 'block',
                        width: '100%',
                        marginBottom: 6,
                        padding: '10px 12px',
                        minHeight: 48,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        textAlign: 'left',
                        fontSize: 12,
                        fontWeight: o.id === value ? 700 : 400,
                        background: o.id === value ? 'var(--accent-soft)' : 'var(--surface-3)',
                        border: o.id === value ? '1px solid var(--accent-line)' : '1px solid var(--border-subtle)',
                        color: o.id === value ? 'var(--accent)' : 'var(--text)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span
                        className="ad-sheet-opt-tx"
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span>{o.label}</span>
                        {o.id === value ? <span aria-hidden>✓</span> : null}
                      </span>
                      {o.desc ? (
                        <span
                          className="ad-sheet-desc"
                          style={{
                            display: 'block',
                            fontSize: 11,
                            fontWeight: 400,
                            color: 'var(--text-muted)',
                            marginTop: 2,
                            lineHeight: 1.4,
                          }}
                        >
                          {o.desc}
                        </span>
                      ) : null}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ad-sheet-done"
                    onClick={() => setOpen(false)}
                    style={{
                      width: '100%',
                      minHeight: 48,
                      marginTop: 12,
                      padding: '10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--surface-1)',
                      color: 'var(--text)',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {armL('Готово')}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function AdChip({
  active,
  tone,
  dim,
  children,
  onClick,
  ...rest
}: BtnProps & { active?: boolean; tone?: 'red' | 'green'; dim?: boolean }) {
  return (
    <button
      className="ad-chip"
      data-active={!!active}
      aria-pressed={!!active}
      {...(tone ? { 'data-tone': tone } : {})}
      {...(dim ? { 'data-dim': 'true' } : {})}
      onClick={(e) => {
        buzz();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

export function AdBtn({
  variant = 'primary',
  block,
  hero,
  children,
  onClick,
  ...rest
}: BtnProps & { variant?: 'primary' | 'ghost' | 'amber' | 'danger' | 'dark'; block?: boolean; hero?: boolean }) {
  const cls = `ad-btn${block ? ' ad-btn-block' : ''}${hero ? ' ad-btn-hero' : ''}`;
  return (
    <button
      className={cls}
      data-variant={variant}
      onClick={(e) => {
        buzz();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

export function AdEmpty({
  icon,
  title,
  sub,
  children,
}: {
  icon: string;
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="ad-empty">
      <div className="ad-empty-ic" aria-hidden>
        {icon}
      </div>
      <div className="ad-empty-t">{title}</div>
      {sub ? <p className="ad-empty-s">{sub}</p> : null}
      {children}
    </div>
  );
}

export function AdCta({ children }: { children: React.ReactNode }) {
  return <div className="ad-cta">{children}</div>;
}

export function AdBanner({
  tone = 'info',
  children,
  hook,
}: {
  tone?: 'info' | 'ok' | 'warn' | 'bad';
  children: React.ReactNode;
  hook?: string;
}) {
  return (
    <div className="ad-banner" data-tone={tone} {...(hook ? { 'data-arm': hook } : {})}>
      {children}
    </div>
  );
}

export function AdStat({ value, label, sub }: { value: React.ReactNode; label: string; sub?: React.ReactNode }) {
  return (
    <div className="ad-stat">
      <div className="ad-stat-v">{value}</div>
      <div className="ad-stat-l">{label}</div>
      {sub ? <div className="ad-stat-s">{sub}</div> : null}
    </div>
  );
}
