/**
 * metabolic-hub.parts.tsx — presentational primitives for MetabolicHub.
 *
 * Вынесено из god-файла MetabolicHub.tsx: карточка-секция, числовое поле с
 * честным «не задано» (раньше поля показывали фиктивные 45/120/50, а движок
 * считал undefined — пользователь видел число, которого нет), тогл, плитка
 * метрики, шкала и SVG-график EMA.
 *
 * Важно: никаких нативных <select>/<input type=checkbox> — это залочено
 * guard-тестом metabolic-hub-toggles.test.tsx.
 */
import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { mhAlpha } from './metabolic-palette';

export const MH_GLASS: React.CSSProperties = {
  background: 'var(--surface-1, var(--mh-popup, #12161d))',
  border: '1px solid var(--border-subtle, rgba(var(--mh-text-rgb, 255, 255, 255), 0.08))',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(var(--mh-black-rgb, 0, 0, 0), 0.28))',
  transition: 'border-color 0.18s ease, background-color 0.18s ease',
};
export const MH_CARD: React.CSSProperties = {
  ...MH_GLASS,
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 12,
  marginBottom: 10,
};

/** Карточка-секция: один заголовок, подпись и слот справа. */
export const MhSection: React.FC<{
  icon?: string;
  title: string;
  hint?: string;
  accent?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  tone?: string;
}> = ({ icon, title, hint, accent = 'var(--mh-info, #60a5fa)', right, children, tone }) => (
  <div style={{ ...MH_CARD, ...(tone ? { background: tone, border: `1px solid ${mhAlpha(accent, '22')}` } : {}) }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
      {icon != null && (
        <span
          aria-hidden
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            flexShrink: 0,
            background: `${mhAlpha(accent, '18')}`,
            border: `1px solid ${mhAlpha(accent, '33')}`,
          }}
        >
          {icon}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.3, textTransform: 'uppercase', color: accent }}>
          {title}
        </div>
        {hint != null && (
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.6)', lineHeight: 1.35, marginTop: 1 }}>
            {hint}
          </div>
        )}
      </div>
      {right}
    </div>
    {children}
  </div>
);

/** Сетка полей: 2 колонки на телефоне, 3 на широком экране. */
export const MhGrid: React.FC<{ children: React.ReactNode; cols?: 2 | 3 }> = ({ children, cols = 2 }) => (
  <div
    style={{
      display: 'grid',
      // На телефоне 2 колонки (даже cols=3), на широком экране до 3+ без жёсткого 3-колоночного сжатия.
      gridTemplateColumns: cols === 3 ? 'repeat(auto-fit, minmax(150px, 1fr))' : 'repeat(2, minmax(0,1fr))',
      gap: 6,
    }}
  >
    {children}
  </div>
);

const fieldStyle = (has: boolean): React.CSSProperties => ({
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'flex-start',
  width: '100%',
  minHeight: 48,
  padding: '7px 10px',
  borderRadius: 10,
  cursor: 'pointer',
  textAlign: 'left',
  background: has ? 'rgba(var(--mh-info-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
  border: has ? '1px solid rgba(var(--mh-info-rgb), 0.22)' : '1px solid rgba(var(--mh-text-rgb), 0.07)',
  color: 'var(--mh-text, #fff)',
  transition: 'all ease 0.15s',
});

const FOCUSABLE_SELECTOR = 'button,input,textarea,select,[href],[tabindex]:not([tabindex="-1"])';

const getDialogFocusables = (dialog: HTMLElement): HTMLElement[] =>
  Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      !el.hasAttribute('hidden') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getAttribute('tabindex') !== '-1',
  );

/**
 * useDialogA11y — общий a11y-каркас модальных попапов хаба (MhNum, MhRename):
 * запоминает триггер до открытия (autoFocus инпута срабатывает раньше эффектов),
 * возвращает на него фокус при закрытии/размонтировании, ловит Escape и
 * зацикливает Tab внутри [role="dialog"].
 */
let lastExternalFocus: HTMLElement | null = null;

function useDialogA11y(
  open: boolean,
  onClose: () => void,
): { dialogRef: React.RefObject<HTMLDivElement>; rememberTrigger: (el: HTMLElement | null) => void } {
  const dialogRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpenRef = React.useRef(false);
  const explicitTriggerRef = React.useRef(false);

  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || t === document.body || typeof t.focus !== 'function' || t.closest?.('.mh-popupoverlay')) return;
      lastExternalFocus = t;
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  // Триггер запоминаем на рендере перехода closed→open: к моменту эффекта
  // autoFocus уже перевёл document.activeElement на инпут внутри портала.
  // На тач-устройствах (iOS/Safari) кнопка по тапу может не получить фокус —
  // тогда берём последний сфокусированный элемент вне попапа.
  if (!open) explicitTriggerRef.current = false;
  if (open && !wasOpenRef.current && typeof document !== 'undefined' && !explicitTriggerRef.current) {
    const active = document.activeElement as HTMLElement | null;
    const candidate = active && active !== document.body ? active : lastExternalFocus;
    if (candidate && candidate !== document.body && typeof candidate.focus === 'function')
      triggerRef.current = candidate;
  }
  wasOpenRef.current = open;

  React.useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const restoreTarget = triggerRef.current;

    if (!dialog.contains(document.activeElement)) {
      getDialogFocusables(dialog)[0]?.focus?.();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // capture-фаза: гасим событие до React-обработчиков, чтобы onClose сработал один раз.
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = getDialogFocusables(dialog);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      const idx = active ? focusables.indexOf(active) : -1;
      if (idx === -1) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (!e.shiftKey && idx === focusables.length - 1) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && idx === 0) {
        e.preventDefault();
        last.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (restoreTarget && restoreTarget.isConnected && typeof restoreTarget.focus === 'function') {
        restoreTarget.focus();
      }
    };
  }, [open]);

  const rememberTrigger = React.useCallback((el: HTMLElement | null) => {
    if (el && typeof el.focus === 'function') {
      triggerRef.current = el;
      explicitTriggerRef.current = true;
    }
  }, []);
  return { dialogRef, rememberTrigger };
}

/** Попап-оверлей внутри портала (containing-block bug: backdrop-filter ломает fixed). */
const MhOverlay: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({ onClose, children }) => {
  if (typeof document === 'undefined') return null;
  return ReactDOM.createPortal(
    <div
      className="mh-popupoverlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--mh-overlay-bg, rgba(0, 0, 0, 0.85))',
      }}
    >
      {children}
    </div>,
    document.body,
  );
};

/**
 * MhNum — числовое поле с честным состоянием «не задано».
 *
 * Отличие от PopupNumber: `value?: number` и `optional` → движок и UI говорят
 * одно и то же. Раньше `value={hct ?? 45}` показывал 45%, а hematology считал
 * «нет HCT» — вкладка «Кровь» выглядела сломанной.
 */
export const MhNum: React.FC<{
  label: string;
  value?: number | null;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  hint?: string;
  optional?: boolean;
  /** Показать как «из профиля», если значение подтянуто автоматически. */
  fromProfile?: boolean;
  onChange: (v: number | undefined) => void;
}> = ({ label, value, min, max, step = 1, suffix = '', hint, optional, fromProfile, onChange }) => {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const errId = `mh-num-err-${uid}`;
  const hintId = `mh-num-hint-${uid}`;
  const describedBy = [hint ? hintId : null, err ? errId : null].filter(Boolean).join(' ') || undefined;
  const cancel = () => {
    setOpen(false);
    setErr(null);
  };
  const { dialogRef, rememberTrigger } = useDialogA11y(open, cancel);
  const has = typeof value === 'number' && Number.isFinite(value);
  const commit = () => {
    const raw = edit.trim().replace(',', '.');
    if (!raw) {
      onChange(undefined);
      setOpen(false);
      return;
    }
    if (!/^-?\d+(?:\.\d+)?$/.test(raw)) {
      setErr('Введите число (например 72,5 или 72.5)');
      return;
    }
    let v = Number.parseFloat(raw);
    if (!Number.isFinite(v)) {
      setErr('Введите число');
      return;
    }
    if (min !== undefined && v < min) {
      setErr(`Минимум ${min}${suffix}`);
      return;
    }
    if (max !== undefined && v > max) {
      setErr(`Максимум ${max}${suffix}`);
      return;
    }
    onChange(v);
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        className="mh-num"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${has ? `${value}${suffix}` : 'не задано'}`}
        onClick={(e) => {
          rememberTrigger(e.currentTarget);
          setEdit(has ? String(value).replace('.', ',') : '');
          setErr(null);
          setOpen(true);
        }}
        style={fieldStyle(has)}
      >
        <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.62)', fontWeight: 600, lineHeight: 1.25 }}>
          {label}
        </span>
        <span
          style={{
            fontSize: 14,
            fontWeight: has ? 800 : 500,
            color: has ? 'var(--mh-text, #fff)' : 'rgba(var(--mh-text-rgb), 0.42)',
            lineHeight: 1.3,
          }}
        >
          {has ? `${value}${suffix}` : optional ? 'не задано' : '—'}
        </span>
        {fromProfile && has && <span style={{ fontSize: 7, color: 'var(--mh-success, #22c55e)' }}>из профиля</span>}
      </button>
      {open && (
        <MhOverlay onClose={cancel}>
          <div
            ref={dialogRef}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            style={{
              width: '88%',
              maxWidth: 340,
              borderRadius: 16,
              background: 'var(--mh-popup, #18181b)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.1)',
              padding: 16,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--mh-info, #60a5fa)', marginBottom: 8 }}>
              {label}
            </div>
            {hint && (
              <div
                id={hintId}
                style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.6)', marginBottom: 8, lineHeight: 1.4 }}
              >
                {hint}
              </div>
            )}
            <input
              type="text"
              inputMode="decimal"
              value={edit}
              aria-label={label}
              aria-invalid={err ? true : undefined}
              aria-describedby={describedBy}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                setEdit(e.target.value);
                setErr(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
              }}
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 8,
                border: `1px solid ${err ? 'rgba(var(--mh-danger-rgb), 0.5)' : 'rgba(var(--mh-text-rgb), 0.1)'}`,
                background: 'var(--mh-input-bg, rgba(0, 0, 0, 0.3))',
                color: 'var(--mh-text, #fff)',
                fontSize: 16,
                boxSizing: 'border-box',
                textAlign: 'center',
                marginBottom: err ? 4 : 12,
              }}
            />
            {err && (
              <div
                id={errId}
                role="alert"
                style={{ fontSize: 10, color: 'var(--mh-danger-bright, #f87171)', marginBottom: 8 }}
              >
                {err}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              {optional && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(undefined);
                    setOpen(false);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 8,
                    border: '1px solid rgba(var(--mh-text-rgb), 0.1)',
                    background: 'transparent',
                    color: 'rgba(var(--mh-text-rgb), 0.7)',
                    fontWeight: 700,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Очистить
                </button>
              )}
              <button
                type="button"
                onClick={cancel}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb), 0.1)',
                  background: 'transparent',
                  color: 'rgba(var(--mh-text-rgb), 0.7)',
                  fontWeight: 700,
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={commit}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 8,
                  border: 'none',
                  cursor: 'pointer',
                  background: 'var(--mh-info, #60a5fa)',
                  color: 'var(--mh-on-accent, #000)',
                  fontWeight: 800,
                  fontSize: 12,
                }}
              >
                OK
              </button>
            </div>
          </div>
        </MhOverlay>
      )}
    </>
  );
};

/**
 * MhRename — модалка переименования (сценарий/что угодно текстовое).
 *
 * Зачем отдельный примитив: автоимена сценариев («Сценарий 3 · 05.11.2026 · 80кг Сушка»)
 * нельзя было изменить, а сравнение двух похожих конфигураций из-за этого путалось.
 * Текстовый ввод живёт здесь, а не в JSX хаба, чтобы не нарушать guard на нативные
 * `<select>`/checkbox и держать god-файл без форм.
 */
export const MhRename: React.FC<{
  open: boolean;
  title: string;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}> = ({ open, title, value, onChange, onSubmit, onCancel }) => {
  const { dialogRef } = useDialogA11y(open, onCancel);
  if (!open) return null;
  return (
    <MhOverlay onClose={onCancel}>
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: '88%',
          maxWidth: 340,
          borderRadius: 16,
          background: 'var(--mh-popup, #18181b)',
          border: '1px solid rgba(var(--mh-text-rgb), 0.1)',
          padding: 16,
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--mh-violet, #a78bfa)', marginBottom: 8 }}>
          {title}
        </div>
        <input
          type="text"
          value={value}
          aria-label={`Новое имя: ${title}`}
          autoFocus
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSubmit();
          }}
          style={{
            width: '100%',
            padding: 12,
            borderRadius: 8,
            border: '1px solid rgba(var(--mh-text-rgb), 0.1)',
            background: 'var(--mh-input-bg, rgba(0, 0, 0, 0.3))',
            color: 'var(--mh-text, #fff)',
            fontSize: 16,
            boxSizing: 'border-box',
            textAlign: 'center',
            marginBottom: 12,
          }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 8,
              border: '1px solid rgba(var(--mh-text-rgb), 0.1)',
              background: 'transparent',
              color: 'rgba(var(--mh-text-rgb), 0.7)',
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onSubmit}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: 'var(--mh-violet, #a78bfa)',
              color: 'var(--mh-on-accent, #000)',
              fontWeight: 800,
              fontSize: 12,
            }}
          >
            Сохранить
          </button>
        </div>
      </div>
    </MhOverlay>
  );
};

/** MhToggle — карточка-переключатель вместо нативного checkbox. */ export const MhToggle: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: string;
  title: string;
  desc?: string;
  accent?: string;
  compact?: boolean;
  span?: boolean;
}> = ({ checked, onChange, icon, title, desc, accent = 'var(--mh-success, #22c55e)', compact, span }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={title}
    onClick={() => onChange(!checked)}
    className="mh-toggle"
    data-on={checked ? 'true' : 'false'}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      width: '100%',
      textAlign: 'left',
      cursor: 'pointer',
      minHeight: compact ? 44 : 52,
      padding: compact ? '8px 10px' : '10px 12px',
      borderRadius: 12,
      border: checked ? `1px solid ${mhAlpha(accent, '66')}` : '1px solid rgba(var(--mh-text-rgb), 0.07)',
      background: checked ? `${mhAlpha(accent, '14')}` : 'rgba(var(--mh-text-rgb), 0.03)',
      color: 'var(--mh-text, #fff)',
      boxShadow: checked ? `0 4px 14px ${mhAlpha(accent, '22')}` : 'none',
      transition: 'all 0.18s ease',
      ...(span ? { gridColumn: '1 / -1' } : {}),
    }}
  >
    {icon != null && (
      <span
        aria-hidden
        style={{
          width: 30,
          height: 30,
          borderRadius: 9,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 15,
          flexShrink: 0,
          background: checked ? `${mhAlpha(accent, '1e')}` : 'rgba(var(--mh-text-rgb), 0.05)',
          border: `1px solid ${checked ? `${mhAlpha(accent, '44')}` : 'rgba(var(--mh-text-rgb), 0.07)'}`,
        }}
      >
        {icon}
      </span>
    )}
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'block', fontSize: compact ? 10 : 11, fontWeight: 700, lineHeight: 1.3 }}>{title}</span>
      {desc != null && (
        <span style={{ display: 'block', fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', marginTop: 1 }}>
          {desc}
        </span>
      )}
    </span>
    <span
      aria-hidden
      style={{
        width: 42,
        height: 25,
        borderRadius: 999,
        flexShrink: 0,
        position: 'relative',
        transition: 'background 0.18s ease',
        background: checked ? accent : 'rgba(var(--mh-text-rgb), 0.12)',
        boxShadow: checked ? `0 0 10px ${mhAlpha(accent, '55')}` : 'none',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: checked ? 20 : 3,
          width: 19,
          height: 19,
          borderRadius: '50%',
          background: 'var(--mh-text, #fff)',
          transition: 'left 0.18s ease',
          boxShadow: '0 1px 4px rgba(var(--mh-black-rgb), 0.4)',
        }}
      />
    </span>
  </button>
);

/** Плитка метрики — крупное число + подпись. */
/** Текст из JSX-детей для aria-label плитки (value/sub — фрагменты и <span>). */
const nodeText = (n: React.ReactNode): string => {
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(nodeText).join('');
  if (React.isValidElement(n)) return nodeText((n.props as { children?: React.ReactNode }).children);
  return '';
};

export const MhTile: React.FC<{
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  color?: string;
  accent?: string;
  onClick?: () => void;
  active?: boolean;
}> = ({ label, value, sub, color = 'var(--mh-text, #fff)', accent = 'var(--mh-info, #60a5fa)', onClick, active }) => {
  const Tag: any = onClick ? 'button' : 'div';
  const valueText = nodeText(value).replace(/\s+/g, ' ').trim();
  const subText = nodeText(sub).replace(/\s+/g, ' ').trim();
  const a11yLabel = `${label}: ${valueText}${subText ? `, ${subText}` : ''}`.trim();
  // Только длинные свойства границ: смешивать `border`-шорткат с `borderLeft` нельзя —
  // React предупреждает, и при ререндере (active → не active) рамка может залипнуть.
  const edge = active ? `${mhAlpha(accent, '44')}` : 'rgba(var(--mh-text-rgb), 0.07)';
  return (
    <Tag
      {...(onClick
        ? {
            type: 'button',
            onClick,
            'aria-label': a11yLabel,
          }
        : {})}
      style={{
        background: active ? `${mhAlpha(accent, '14')}` : MH_GLASS.background,
        transition: MH_GLASS.transition,
        borderRadius: 14,
        padding: 10,
        marginBottom: 0,
        minHeight: 72,
        borderTopWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderLeftWidth: 3,
        borderStyle: 'solid',
        borderTopColor: edge,
        borderRightColor: edge,
        borderBottomColor: edge,
        borderLeftColor: accent,
        ...(onClick ? { width: '100%', textAlign: 'left', cursor: 'pointer' } : {}),
      }}
    >
      <div style={{ fontSize: 10, fontWeight: 800, color: accent, letterSpacing: 0.4, textTransform: 'uppercase' }}>
        {label}
      </div>
      <div style={{ fontSize: 16, fontWeight: 900, color, lineHeight: 1.2 }}>{value}</div>
      {sub != null && (
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.65)', lineHeight: 1.35 }}>{sub}</div>
      )}
    </Tag>
  );
};

export const MhBar: React.FC<{ v: number; max: number; color: string; label?: string }> = ({
  v,
  max,
  color,
  label,
}) => {
  const pct = Math.max(4, Math.min(100, Math.round((v / Math.max(1, max)) * 100)));
  return (
    <div style={{ flex: 1 }}>
      {label && (
        <div
          style={{
            fontSize: 10,
            color: 'rgba(var(--mh-text-rgb), 0.6)',
            marginBottom: 3,
            textTransform: 'uppercase',
            letterSpacing: 0.3,
          }}
        >
          {label}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label ?? 'шкала'}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, max)}
        aria-valuenow={Math.round(v)}
        style={{
          height: 10,
          borderRadius: 20,
          background: 'rgba(var(--mh-text-rgb), 0.06)',
          border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: color,
            borderRadius: 20,
            transition: 'width 0.35s ease',
          }}
        />
      </div>
    </div>
  );
};

/** EmaChart — вес (точки + EMA) + intake-бары (ккал) + линия TDEE. Чистый SVG. */
export const MhEmaChart: React.FC<{
  ema: Array<{ date: string; emaKg: number }>;
  raw: number[];
  intakeByDate: Record<string, number>;
  tdee: number;
}> = ({ ema, raw, intakeByDate, tdee }) => {
  const n = ema.length;
  if (n < 2) return null;
  const W = 300,
    H1 = 104,
    H2 = 62,
    PAD = 10;
  const xs = (i: number): number => PAD + (i * (W - 2 * PAD)) / Math.max(1, n - 1);
  const tail = raw.slice(-n);
  const allKg = [...tail, ...ema.map((e) => e.emaKg)];
  let lo = Math.min(...allKg),
    hi = Math.max(...allKg);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  if (hi - lo < 0.4) {
    const m = (hi + lo) / 2;
    lo = m - 0.2;
    hi = m + 0.2;
  }
  const yw = (kg: number): number => 8 + (1 - (kg - lo) / (hi - lo)) * (H1 - 20);
  const kcalVals = ema.map((e) => intakeByDate[e.date] ?? 0);
  const kMax = Math.max(tdee * 1.25, ...kcalVals, 1);
  const yk = (k: number): number => 4 + (1 - k / kMax) * (H2 - 14);
  const bw = Math.max(2, ((W - 2 * PAD) / n) * 0.55);
  const pts = ema.map((e, i) => `${xs(i).toFixed(1)},${yw(e.emaKg).toFixed(1)}`).join(' ');
  const dim = 'rgba(var(--mh-text-rgb), 0.45)';
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H1}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Вес и EMA">
        <polyline
          points={pts}
          fill="none"
          style={{ stroke: 'var(--mh-success, #22c55e)' }}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {tail.map((kg, i) => (
          <circle key={i} cx={xs(i)} cy={yw(kg)} r={2} style={{ fill: 'rgba(var(--mh-text-rgb), 0.4)' }}>
            <title>{`${ema[i]?.date ?? ''}: ${kg}кг · EMA ${ema[i]?.emaKg ?? ''}`}</title>
          </circle>
        ))}
        <text x={PAD} y={H1 - 1} fontSize={7} style={{ fill: dim }}>
          {ema[0]?.date.slice(5)}
        </text>
        <text x={W - PAD} y={H1 - 1} fontSize={7} style={{ fill: dim }} textAnchor="end">
          {ema[n - 1]?.date.slice(5)}
        </text>
        <text x={W - PAD} y={12} fontSize={7} style={{ fill: 'var(--mh-success, #22c55e)' }} textAnchor="end">
          EMA {ema[n - 1]?.emaKg}кг
        </text>
      </svg>
      <svg
        viewBox={`0 0 ${W} ${H2}`}
        style={{ width: '100%', display: 'block', marginTop: 2 }}
        role="img"
        aria-label="Ккал и TDEE"
      >
        {kcalVals.map((k, i) =>
          k > 0 ? (
            <rect
              key={i}
              x={xs(i) - bw / 2}
              y={yk(k)}
              width={bw}
              height={Math.max(1.5, H2 - 10 - yk(k))}
              rx={1.5}
              style={{
                fill:
                  Math.abs(k - tdee) / tdee <= 0.1
                    ? 'rgba(var(--mh-success-rgb), 0.55)'
                    : 'rgba(var(--mh-warning-rgb), 0.55)',
              }}
            >
              <title>{`${ema[i]?.date ?? ''}: ${k}ккал`}</title>
            </rect>
          ) : (
            <rect
              key={i}
              x={xs(i) - 1}
              y={H2 - 12}
              width={2}
              height={3}
              style={{ fill: 'rgba(var(--mh-text-rgb), 0.15)' }}
            />
          ),
        )}
        <line
          x1={PAD}
          y1={yk(tdee)}
          x2={W - PAD}
          y2={yk(tdee)}
          style={{ stroke: 'var(--mh-yellow, #eab308)' }}
          strokeWidth={1.2}
          strokeDasharray="4 3"
        />
        <text x={W - PAD} y={yk(tdee) - 3} fontSize={7} style={{ fill: 'var(--mh-yellow, #eab308)' }} textAnchor="end">
          TDEE {tdee}
        </text>
      </svg>
    </div>
  );
};
