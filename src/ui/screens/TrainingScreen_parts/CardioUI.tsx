/**
 * CardioUI.tsx — единый UI-слой кардио-конструктора: общие стили (карточки,
 * кнопки, чипы, инпуты) и переиспользуемые компоненты (SectionCard, StatTile,
 * Stepper, ChipToggle, SectionNav). Все вкладки используют эти примитивы,
 * чтобы структура и оформление были едиными.
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAndroidBackHandler } from '../../../core/use-android-back';

// ─── Токены Athletic Precision (.ath-*) — единый слой с ББ-авто / ПЛ-авто ───
export const ACCENT = 'var(--accent, #00e68a)';
export const ACCENT_SOFT = 'var(--accent-soft, rgba(0,230,138,0.14))';
export const ACCENT_BORDER = 'var(--accent-line, rgba(0,230,138,0.45))';
export const ACCENT_HOVER = 'var(--surface-hover, rgba(255,255,255,0.075))';
export const ACCENT_GRAD = 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))';
export const GLASS_BG = 'var(--surface-1)';
export const GLASS_BORDER = 'var(--border-subtle)';
export const SURFACE_0 = 'var(--surface-subtle)';
export const SURFACE_1 = 'var(--surface-2)';
export const SURFACE_2 = 'var(--surface-3)';
export const TEXT_1 = 'var(--text, #f8fafc)';
export const TEXT_2 = 'var(--text-secondary, rgba(248,250,252,0.82))';
export const TEXT_3 = 'var(--text-dim, rgba(248,250,252,0.68))';
export const RADIUS_LG = 14;
export const RADIUS_MD = 10;
export const SHADOW_CARD = 'var(--ath-shadow-card)';
export const SHADOW_ACCENT = 'var(--ath-shadow-card)';
export const EDGE_TOP = 'none';
/** Табличные цифры — метрики не «прыгают» при смене значений. */
export const TABULAR: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' as const };
/** Нажатие-кнопка: лёгкий press вместо плоского hover (тач-экраны). */
export const PRESSABLE = 'ck-press';

// ─── Единые стили ───

export const CARD: React.CSSProperties = {
  background: GLASS_BG,
  border: `1px solid ${GLASS_BORDER}`,
  borderRadius: RADIUS_LG, padding: 14, display: 'flex', flexDirection: 'column', gap: 12,
  boxShadow: SHADOW_CARD,
  position: 'relative' };
export const CARD_ACCENT: React.CSSProperties = {
  ...CARD,
  // Полный `border` вместо `borderColor`: базовый CARD уже несёт `1px solid`,
  // а микс шорткат+лонгхенд заставляет React на каждом рендере «удалять»
  // borderColor из DOM (warning + лишний стиль-чоунс). Визуал идентичен.
  border: `1px solid ${ACCENT_BORDER}`,
  background: 'linear-gradient(180deg, var(--accent-soft, rgba(0,230,138,0.14)), var(--surface-1))',
  boxShadow: SHADOW_ACCENT };
export const CARD_SOFT: React.CSSProperties = {
  ...CARD,
  background: 'var(--surface-2)',
  boxShadow: 'none' };
export const CARD_HERO: React.CSSProperties = {
  background: 'linear-gradient(180deg, var(--surface-2), var(--surface-1))',
  border: '1px solid var(--border-strong)',
  borderRadius: RADIUS_LG, padding: 14, display: 'flex', flexDirection: 'column', gap: 12,
  boxShadow: SHADOW_CARD };
export const ROW: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
export const ROW_TIGHT: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' };
export const COL: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 };
export const LABEL: React.CSSProperties = { fontSize: 11, color: 'var(--text-muted, rgba(248,250,252,0.58))', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, lineHeight: 1 };
export const LABEL_SM: React.CSSProperties = { fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 };
export const HINT: React.CSSProperties = { fontSize: 12, color: TEXT_3, lineHeight: 1.55 };
export const HINT_SM: React.CSSProperties = { fontSize: 11, color: 'var(--text-muted, rgba(248,250,252,0.58))', lineHeight: 1.5 };
export const BTN: React.CSSProperties = {
  padding: '10px 14px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
  border: '1px solid var(--border-strong)',
  background: 'var(--surface-2)',
  color: TEXT_1, minHeight: 44, whiteSpace: 'nowrap',
  transition: 'background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease, opacity 0.14s ease' };
export const BTN_PRIMARY: React.CSSProperties = { ...BTN, background: ACCENT_GRAD, border: '1px solid transparent', color: 'var(--accent-contrast, #06281c)', fontWeight: 800 };
export const BTN_CTA: React.CSSProperties = { ...BTN_PRIMARY, fontWeight: 850, fontSize: 13 };
export const BTN_GHOST: React.CSSProperties = { ...BTN, background: 'transparent', border: `1px solid ${ACCENT_BORDER}`, color: ACCENT };
export const BTN_DANGER: React.CSSProperties = { ...BTN, background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid rgba(255,71,87,0.4)', color: 'var(--danger, #ff4757)' };
export const BTN_SMALL: React.CSSProperties = { ...BTN, minHeight: 44, padding: '8px 12px', fontSize: 11.5, borderRadius: 10 };
/** Компактная кнопка для плотных строк: 40px — осознанное исключение из 44px-нормы. */
export const BTN_XS: React.CSSProperties = { ...BTN, minHeight: 40, padding: '6px 10px', fontSize: 11, borderRadius: 8 };
export const INPUT: React.CSSProperties = {
  background: 'var(--surface-2)', border: '1px solid var(--border-subtle)',
  borderRadius: 10, padding: '11px 12px', color: TEXT_1, fontSize: 16,
  outline: 'none', minHeight: 48 };
export const CHIP: React.CSSProperties = {
  padding: '8px 12px', borderRadius: 10, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
  border: '1px solid var(--border-subtle)', background: 'var(--surface-2)',
  color: TEXT_2, whiteSpace: 'nowrap', minHeight: 44,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease' };
export const CHIP_ACTIVE: React.CSSProperties = {
  ...CHIP,
  border: `1px solid ${ACCENT_BORDER}`, background: ACCENT_SOFT, color: TEXT_1, fontWeight: 750 };
export const CHIP_MUTED: React.CSSProperties = {
  ...CHIP, opacity: 0.5, cursor: 'not-allowed' };

export const PHASE_COLOR: Record<string, string> = {
  base: '#22c55e', build: '#3b82f6', maintenance: '#8b5cf6', contest_prep: '#f59e0b', taper: '#eab308', peak: '#ef4444', transition: '#64748b' };
export const PHASE_BG: Record<string, string> = {
  base: 'rgba(34,197,94,0.14)', build: 'rgba(59,130,246,0.14)', maintenance: 'rgba(139,92,246,0.14)', contest_prep: 'rgba(245,158,11,0.14)', taper: 'rgba(234,179,8,0.14)', peak: 'rgba(239,68,68,0.14)', transition: 'rgba(100,116,139,0.14)' };
export const TYPE_COLOR: Record<string, string> = { zone2: '#4ade80', miss: '#60a5fa', hiit: '#a78bfa', recovery: '#94a3b8' };
export const GOAL_COLOR: Record<string, string> = {
  health: '#22c55e', mass: '#3b82f6', cut: '#f59e0b', recomp: '#a78bfa',
  maintenance: '#8b5cf6', recovery: '#71717a', bb_prep: '#ec4899', pl_prep: '#06b6d4', bb_taper: '#ef4444' };
export const CK_COLORS = { phase: PHASE_COLOR, goal: GOAL_COLOR, type: TYPE_COLOR };

// ─── Компоненты ───

export const SectionCard: React.FC<{
  id?: string;
  title?: React.ReactNode;
  right?: React.ReactNode;
  accent?: boolean;
  hint?: string;
  children: React.ReactNode;
}> = ({ id, title, right, accent, hint, children }) => (
  <div className="ck-card kit-section" data-accent={accent ? '1' : undefined} style={accent ? CARD_ACCENT : CARD} id={id}>
    {title != null && (
      <div style={ROW}>
        <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', letterSpacing: 0.1 }}>{title}</span>
        <span style={{ flex: 1 }} />
        {right}
      </div>
    )}
    {children}
    {hint && <div style={HINT}>{hint}</div>}
  </div>
);

export const StatTile: React.FC<{ label: string; value: string; color?: string; sub?: string }> = ({ label, value, color = 'var(--accent, #00e68a)', sub }) => (
  <div className="ck-tile kit-stat" style={{ flex: '1 1 104px', padding: '10px 10px 9px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border-subtle)', borderTop: `2px solid ${color}`, display: 'flex', flexDirection: 'column', gap: 3 }}>
    <span style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
    <span style={{ fontSize: 19, fontWeight: 800, color: 'var(--text)', lineHeight: 1.15, ...TABULAR }}>{value}</span>
    {sub && <span style={{ fontSize: 10, color: 'var(--text-dim)', ...TABULAR }}>{sub}</span>}
  </div>
);

export const NoteList: React.FC<{ items: string[]; color?: string }> = ({ items, color }) => (
  <div style={{ fontSize: 11, color: color ?? 'var(--text-dim)', lineHeight: 1.5 }}>
    {items.map((it, i) => <div key={i}>• {it}</div>)}
  </div>
);

export const InfoBanner: React.FC<{ tone?: 'ok' | 'warn' | 'info'; children: React.ReactNode }> = ({ tone = 'info', children }) => {
  const palette = tone === 'warn'
    ? { color: 'var(--text)', bg: 'var(--warn-soft, rgba(255,165,2,0.14))', border: 'rgba(255,165,2,0.35)', bar: 'var(--warning, #ffa502)', icon: '⚠' }
    : tone === 'ok'
      ? { color: 'var(--text)', bg: 'var(--accent-soft, rgba(0,230,138,0.14))', border: 'var(--accent-line, rgba(0,230,138,0.45))', bar: 'var(--accent, #00e68a)', icon: '✓' }
      : { color: 'var(--text)', bg: 'var(--info-soft, rgba(56,189,248,0.14))', border: 'rgba(56,189,248,0.35)', bar: 'var(--accent-cyan, #38bdf8)', icon: 'ℹ' };
  return (
    <div role="status" style={{ fontSize: 12, color: palette.color, background: palette.bg, border: `1px solid ${palette.border}`, borderLeft: `3px solid ${palette.bar}`, borderRadius: 10, padding: '9px 11px', lineHeight: 1.5 }}>
      {children}
    </div>
  );
};

export const SectionNav: React.FC<{ items: { id: string; label: string }[] }> = ({ items }) => {
  const goTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {items.map(n => (
        <button key={n.id} className="ck-btn" style={{ ...BTN_SMALL, fontSize: 10 }} onClick={() => goTo(n.id)} aria-label={`К разделу ${n.label}`}>{n.label}</button>
      ))}
    </div>
  );
};

export const GroupHeading: React.FC<{ icon: string; text: string; desc?: string }> = ({ icon, text, desc }) => (
  <div className="ck-group-head kit-grouphead" style={{ display: 'flex', flexDirection: 'column', gap: 3, paddingTop: 2 }}>
    <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
      <span aria-hidden="true">{icon}</span>
      {text}
    </span>
    {desc && <span style={HINT_SM}>{desc}</span>}
  </div>
);

// ─── Универсальные компоненты ввода ───

export interface NumberInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  suffix?: string;
  width?: number;
  error?: string;
}

export const NumberInput: React.FC<NumberInputProps> = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  placeholder,
  ariaLabel,
  disabled,
  suffix,
  width,
  error }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow empty, negative (during typing), and decimal points
    if (raw === '' || raw === '-' || raw === '.') {
      onChange(raw);
      return;
    }
    const num = parseFloat(raw);
    if (!isNaN(num)) {
      onChange(raw);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '' || raw === '-' || raw === '.') {
      onChange(String(min ?? 0));
      return;
    }
    const num = parseFloat(raw);
    if (!isNaN(num)) {
      let clamped = num;
      if (min !== undefined) clamped = Math.max(min, clamped);
      if (max !== undefined) clamped = Math.min(max, clamped);
      if (step !== undefined && step > 0) {
        const remainder = clamped % step;
        if (remainder !== 0) {
          clamped = Math.round(clamped / step) * step;
        }
      }
      onChange(String(clamped));
    } else {
      onChange(String(min ?? 0));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const raw = e.currentTarget.value;
      const num = parseFloat(raw) || 0;
      const delta = e.key === 'ArrowUp' ? step : -step;
      let next = num + delta;
      if (min !== undefined) next = Math.max(min, next);
      if (max !== undefined) next = Math.min(max, next);
      onChange(String(next));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      {label && <span style={LABEL}>{label}</span>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <input
          type="text"
          inputMode="numeric"
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          disabled={disabled}
          style={{
            ...INPUT,
            width: width ?? 100,
            border: `1px solid ${error ? 'var(--danger, #ff4757)' : 'var(--border-subtle)'}`,
            background: error ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-2)' }}
        />
        {suffix && <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{suffix}</span>}
      </div>
      {error && <span style={{ fontSize: 10, color: 'var(--danger, #ff4757)' }}>⚠ {error}</span>}
    </div>
  );
};

export interface DraftNumberInputProps {
  /** Текущее сохранённое значение; '' — поле пустое (для необязательных границ). */
  value: number | '';
  min: number;
  max: number;
  onCommit: (value: number) => void;
  ariaLabel: string;
  /** Округление при коммите: 1 — целые, 0.5 — вес, 0 — как есть. */
  step?: number;
  width?: number;
  placeholder?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  /** Разрешить пустое значение: blur в пустом поле вызовет onCommitEmpty. */
  allowEmpty?: boolean;
  onCommitEmpty?: () => void;
}

/**
 * Числовое поле с черновиком: набор цифр не клэмпится на каждый символ.
 *
 * Дефект, который это лечит: `Math.max(5, ...)` в `onChange` превращал набор
 * «30» в 50 (первая «3» → 5, вторая цифра дописывалась к 5), «145» уд/мин — в
 * 220, а вес «75» — в 300. Здесь в state живёт ровно то, что набрал атлет;
 * валидное число коммитится сразу (превью живое), а границы применяются на
 * blur/Enter. Заодно один коммит = один снапшот версии, а не один на символ.
 */
export const DraftNumberInput: React.FC<DraftNumberInputProps> = ({
  value, min, max, onCommit, ariaLabel, step = 1, width = 100,
  placeholder, style, disabled, allowEmpty, onCommitEmpty }) => {
  const [draft, setDraft] = useState(value === '' ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value === '' ? '' : String(value));
  }, [value]);

  const round = (n: number): number => {
    if (!step || step <= 0) return n;
    return Math.round(n / step) * step;
  };
  const parse = (raw: string): number | null => {
    const t = raw.trim().replace(',', '.');
    if (t === '' || t === '-' || t === '.' || t === '-.') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };

  const handleChange = (raw: string) => {
    setDraft(raw);
    const n = parse(raw);
    if (n == null) return;
    // Валидное число коммитим сразу — подписи структуры/превью не отстают.
    if (n >= min && n <= max) {
      const next = round(n);
      if (next !== value) onCommit(next);
    }
  };

  const commit = () => {
    focused.current = false;
    const n = parse(draft);
    if (n == null) {
      if (allowEmpty) {
        setDraft('');
        onCommitEmpty?.();
        return;
      }
      setDraft(String(value === '' ? min : value));
      return;
    }
    const next = Math.max(min, Math.min(max, round(n)));
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <input
      type="text"
      inputMode={step > 0 && step % 1 !== 0 ? 'decimal' : 'numeric'}
      value={draft}
      onChange={e => handleChange(e.target.value)}
      onFocus={() => { focused.current = true; }}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      style={{ ...INPUT, width, ...style }}
    />
  );
};

export interface SelectInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  ariaLabel?: string;
  disabled?: boolean;
  width?: number;
}

/**
 * Спринт 5/P2: нативный <select> в Telegram/Android WebView неуправляем
 * (крошечный, 系统ный стиль, ломает дизайн и 44px-тач-норму). Поэтому
 * ВСЕ 9 мест кардио-UI идут через один попап-шит: триггер 48px + шит
 * с опциями 52px. Замена точечная: значение/onChange/aria-label — 1-в-1.
 */
export const CardioSelectSheet: React.FC<SelectInputProps> = ({
  label, value, onChange, options, ariaLabel, disabled, width }) => {
  const [open, setOpen] = React.useState(false);
  const current = options.find(o => o.value === value);
  // АПК: системная «назад» закрывает лист выбора, а не уводит с экрана.
  useAndroidBackHandler(open, () => setOpen(false));
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      {label && <span style={LABEL}>{label}</span>}
      <button
        type="button"
        data-cardio="select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ?? label ?? current?.label}
        disabled={disabled}
        onClick={() => setOpen(true)}
        style={{
          ...INPUT,
          minHeight: 48,
          width: width ?? 160,
          textAlign: 'left',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          background: 'var(--surface-2)',
          border: '1px solid var(--border-subtle)',
          color: 'var(--text)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.55 : 1 }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {current?.label ?? value ?? '—'}
        </span>
        <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>▾</span>
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          data-cardio="select-backdrop"
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(6,8,12,0.82)',
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={label ?? ariaLabel ?? 'Выбор'}
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: 520,
              background: 'var(--surface-1)',
              border: '1px solid var(--border-strong)',
              borderTop: '2px solid var(--accent, #00e68a)',
              borderRadius: '20px 20px 0 0',
              padding: '10px 12px calc(14px + env(safe-area-inset-bottom, 0px))',
              maxHeight: '82vh', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
              <span style={{ width: 40, height: 4, borderRadius: 4, background: 'var(--border-strong)' }} />
            </div>
            {label && <div style={{ fontSize: 12.5, fontWeight: 800, padding: '2px 4px 8px', color: 'var(--text)' }}>{label}</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {options.map(opt => {
                const sel = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-cardio="select-option"
                    aria-pressed={sel}
                    onClick={() => { onChange(opt.value); setOpen(false); }}
                    style={{
                      minHeight: 52,
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                      textAlign: 'left', padding: '10px 13px',
                      fontSize: 12.5, fontWeight: sel ? 800 : 600,
                      color: 'var(--text)',
                      background: sel ? ACCENT_SOFT : 'var(--surface-2)',
                      border: sel ? `1px solid ${ACCENT_BORDER}` : '1px solid var(--border-subtle)',
                      borderRadius: 12,
                      cursor: 'pointer' }}
                  >
                    <span>{opt.label}</span>
                    {sel && <span style={{ fontSize: 13, color: 'var(--accent, #00e68a)' }}>✓</span>}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              data-cardio="select-done"
              onClick={() => setOpen(false)}
              style={{
                marginTop: 10, width: '100%', minHeight: 52,
                fontSize: 13, fontWeight: 800, color: 'var(--accent-contrast, #06281c)',
                background: ACCENT_GRAD,
                border: '1px solid transparent', borderRadius: 10, cursor: 'pointer' }}
            >Готово</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

/** Историческое имя (9 мест вызова + тесты) — теперь это попап-шит. */
export const SelectInput: React.FC<SelectInputProps> = props => <CardioSelectSheet {...props} />;

// Улучшенный Stepper с поддержкой клавиатуры и доступностью
export const Stepper: React.FC<{
  label?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (n: number) => void;
  ariaPrefix?: string;
  suffix?: string;
  width?: number;
  disabled?: boolean;
}> = ({ label, value, min, max, step = 1, onChange, ariaPrefix, suffix, width, disabled }) => (
  <div style={ROW}>
    {label && <span style={LABEL}>{label}</span>}
    <button
      className="ck-btn ck-stepbtn"
      style={{ ...BTN_SMALL, minWidth: 44, opacity: disabled || (min !== undefined && value <= min) ? 0.4 : 1 }}
      onClick={() => onChange(Math.max(min ?? -Infinity, value - step))}
      disabled={disabled || (min !== undefined && value <= min)}
      aria-label={`${ariaPrefix ?? ''} уменьшить`}
    >
      −
    </button>
    <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', minWidth: width ?? 30, textAlign: 'center', ...TABULAR }}>{value}</span>
    <button
      className="ck-btn ck-stepbtn"
      style={{ ...BTN_SMALL, minWidth: 44, opacity: disabled || (max !== undefined && value >= max) ? 0.4 : 1 }}
      onClick={() => onChange(Math.min(max ?? Infinity, value + step))}
      disabled={disabled || (max !== undefined && value >= max)}
      aria-label={`${ariaPrefix ?? ''} увеличить`}
    >
      +
    </button>
    {suffix && <span style={{ fontSize: 11, color: 'var(--text-dim)', ...TABULAR }}>{suffix}</span>}
  </div>
);

// ChipToggle с поддержкой disabled
export const ChipToggle: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
}> = ({ active, onClick, children, ariaLabel, disabled }) => (
  <button
    className="ck-chip kit-chiptoggle"
    data-active={active}
    style={{ ...(active ? CHIP_ACTIVE : CHIP), opacity: disabled ? 0.4 : 1 }}
    onClick={onClick}
    disabled={disabled}
    aria-label={ariaLabel}
    aria-pressed={active}
  >
    {children}
  </button>
);

// ─── Новые примитивы v2 ───

export const Badge: React.FC<{ color?: string; bg?: string; border?: string; children: React.ReactNode }> = ({ color = 'var(--text-secondary, rgba(248,250,252,0.82))', bg = 'var(--surface-subtle)', border = 'var(--border-subtle)', children }) => (
  <span style={{ fontSize: 11, fontWeight: 700, color, background: bg, border: `1px solid ${border}`, borderRadius: 999, padding: '3px 9px', whiteSpace: 'nowrap' }}>{children}</span>
);

export const ProgressBar: React.FC<{ value: number; max?: number; color?: string; height?: number }> = ({ value, max = 100, color = ACCENT, height = 7 }) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label="прогресс" className="kit-progress" style={{ height, borderRadius: 999, background: 'var(--surface-2)', overflow: 'hidden' }}>
      <div style={{ height, borderRadius: 999, width: pct + '%', background: color, transition: 'width 0.35s ease' }} />
    </div>
  );
};

export const Divider: React.FC = () => <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />;

export const EmptyState: React.FC<{ icon: string; title: string; desc?: string; action?: React.ReactNode; art?: React.ReactNode }> = ({ icon, title, desc, action, art }) => (
  <div className="kit-empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '22px 14px', textAlign: 'center' }}>
    {art ?? <div style={{ fontSize: 30 }}>{icon}</div>}
    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', letterSpacing: -0.1 }}>{title}</div>
    {desc && <div style={{ fontSize: 12, color: TEXT_3, maxWidth: 360, lineHeight: 1.55 }}>{desc}</div>}
    {action && (
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 8, width: '100%', marginTop: 4 }}>
        {action}
      </div>
    )}
  </div>
);

export const Tabs: React.FC<{ tabs: { id: string; label: string; icon?: string }[]; active: string; onChange: (id: string) => void }> = ({ tabs, active, onChange }) => (
  <div className="kit-tabs" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border-subtle)', overflowX: 'auto', scrollbarWidth: 'none' }}>
    {tabs.map(t => {
      const isActive = active === t.id;
      return (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          aria-pressed={isActive}
          className="kit-tab"
          data-active={isActive}
          style={{
            flex: '1 0 auto', minWidth: 68, minHeight: 44, padding: '8px 12px', borderRadius: 8, fontSize: 12, fontWeight: isActive ? 700 : 600,
            border: isActive ? `1px solid ${ACCENT_BORDER}` : '1px solid transparent',
            background: isActive ? 'var(--surface-3)' : 'transparent',
            color: isActive ? 'var(--text)' : 'var(--text-dim)', cursor: 'pointer', whiteSpace: 'nowrap',
            transition: 'background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease' }}
        >
          {t.icon ? t.icon + ' ' : ''}{t.label}
        </button>
      );
    })}
  </div>
);

export const Accordion: React.FC<{ id?: string; title: React.ReactNode; defaultOpen?: boolean; icon?: string; badge?: React.ReactNode; children: React.ReactNode }> = ({ id, title, defaultOpen = false, icon, badge, children }) => {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div id={id} className="kit-accordion" data-open={open} style={{ ...CARD, padding: 0, overflow: 'hidden', gap: 0, scrollMarginTop: 72, border: `1px solid ${open ? ACCENT_BORDER : GLASS_BORDER}` }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="ck-acc-head"
        style={{
          display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '12px 14px', minHeight: 52,
          background: open ? 'var(--surface-2)' : 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left' }}
        aria-expanded={open}
      >
        <span style={{ width: 26, height: 26, borderRadius: 8, background: open ? ACCENT_SOFT : 'var(--surface-subtle)', border: open ? `1px solid ${ACCENT_BORDER}` : '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: open ? ACCENT : 'var(--text-dim)', transition: 'transform 0.18s ease', transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', flexShrink: 0 }}>▾</span>
        {icon && <span style={{ fontSize: 16 }}>{icon}</span>}
        <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', flex: 1 }}>{title}</span>
        {badge}
      </button>
      {open && <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, borderTop: '1px solid var(--border-subtle)', animation: 'ckFadeIn 0.18s ease' }}>{children}</div>}
    </div>
  );
};

// ─── v3 — Hero, Segmented, Timeline ───

export const HeroCard: React.FC<{ icon?: string; title: string; subtitle?: string; right?: React.ReactNode; children?: React.ReactNode }> = ({ icon, title, subtitle, right, children }) => (
  <div className="kit-hero" style={CARD_HERO}>
    <div style={ROW}>
      {icon && <span style={{ width: 36, height: 36, borderRadius: 10, background: ACCENT_SOFT, border: `1px solid ${ACCENT_BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}>{icon}</span>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: TEXT_1, lineHeight: 1.15, letterSpacing: -0.15 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 11.5, color: TEXT_3, marginTop: 3, lineHeight: 1.45 }}>{subtitle}</div>}
      </div>
      {right}
    </div>
    {children}
  </div>
);

export const Segmented: React.FC<{
  options: { value: string; label: string; desc?: string; icon?: string; disabled?: boolean }[];
  value: string;
  onChange: (v: string) => void;
  columns?: number;
  ariaLabel?: string;
}> = ({ options, value, onChange, columns, ariaLabel }) => (
  <div role="radiogroup" aria-label={ariaLabel} className="kit-segmented" style={{ display: 'grid', gridTemplateColumns: columns ? `repeat(${columns},1fr)` : 'repeat(auto-fill, minmax(150px,1fr))', gap: 7 }}>
    {options.map(o => {
      const active = value === o.value;
      return (
        <button
          key={o.value}
          role="radio"
          aria-checked={active}
          disabled={o.disabled}
          className="kit-segmented-opt"
          data-active={active}
          onClick={() => !o.disabled && onChange(o.value)}
          style={{
            padding: '11px 12px', borderRadius: RADIUS_MD, textAlign: 'left', cursor: o.disabled ? 'not-allowed' : 'pointer',
            border: active ? `1px solid ${ACCENT_BORDER}` : '1px solid var(--border-subtle)',
            background: active ? ACCENT_SOFT : 'var(--surface-2)',
            color: TEXT_1, opacity: o.disabled ? 0.45 : 1,
            transition: 'background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease', minHeight: 48 }}
        >
          <div style={{ fontSize: 12.5, fontWeight: active ? 750 : 600, display: 'flex', alignItems: 'center', gap: 7 }}>
            <span style={{ width: 8, height: 8, borderRadius: 999, background: active ? ACCENT : 'var(--border-strong)', flexShrink: 0 }} />
            {o.icon && <span>{o.icon}</span>}{o.label}
          </div>
          {o.desc && <div style={{ fontSize: 10.5, color: TEXT_3, marginTop: 4, lineHeight: 1.4 }}>{o.desc}</div>}
        </button>
      );
    })}
  </div>
);

export const SegmentedChips: React.FC<{
  options: { value: string; label: string; icon?: string }[];
  value: string;
  onChange: (v: string) => void;
  ariaLabel?: string;
}> = ({ options, value, onChange, ariaLabel }) => (
  <div role="radiogroup" aria-label={ariaLabel} className="kit-chips" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    {options.map(o => {
      const active = value === o.value;
      return (
        <button key={o.value} role="radio" aria-checked={active} onClick={() => onChange(o.value)} className="kit-chip" data-active={active} style={active ? CHIP_ACTIVE : CHIP}>
          {o.icon ? o.icon + ' ' : ''}{o.label}
        </button>
      );
    })}
  </div>
);

/** Универсальный Timeline по фазам/неделям — высота 28-36, сегменты + точки стартов */
export const Timeline: React.FC<{
  segments: { key: string; weeks: number; color: string; label?: string }[];
  markers?: { week: number; color?: string; label?: string }[];
  totalWeeks: number;
  height?: number;
}> = ({ segments, markers, totalWeeks, height = 28 }) => {
  let cursor = 1;
  return (
    <div style={{ display: 'flex', height, borderRadius: 8, overflow: 'hidden', background: 'var(--surface-2)', border: '1px solid var(--border-subtle)', position: 'relative' }}>
      {segments.map(s => {
        const w = s.weeks;
        if (w <= 0) return null;
        const el = <div key={s.key} title={`${s.label ?? s.key}: ${w} нед`} style={{ flex: w, background: s.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, color: 'var(--text)', borderLeft: cursor > 1 ? '1px solid var(--border-subtle)' : 'none', position: 'relative' as const }}>{w >= 6 ? s.label ?? '' : ''}</div>;
        cursor += w;
        return el;
      })}
      {markers?.map((m, i) => {
        const left = ((m.week - 0.5) / totalWeeks) * 100;
        return <div key={i} title={m.label ?? `нед ${m.week}`} style={{ position: 'absolute', left: `calc(${left}% - 5px)`, top: 2, width: 10, height: 10, borderRadius: 5, background: m.color ?? '#ef4444', border: '2px solid var(--surface-1)' }} />;
      })}
    </div>
  );
};

export const Field: React.FC<{ label?: string; hint?: string; error?: string; children: React.ReactNode }> = ({ label, hint, error, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 140px', minWidth: 0 }}>
    {label && <span style={LABEL}>{label}</span>}
    {children}
    {hint && !error && <span style={HINT_SM}>{hint}</span>}
    {error && <span style={{ fontSize: 10, color: 'var(--danger, #ff4757)' }}>⚠ {error}</span>}
  </div>
);
