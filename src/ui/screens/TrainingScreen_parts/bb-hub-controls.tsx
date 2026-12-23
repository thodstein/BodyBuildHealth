/**
 * bb-hub-controls.tsx — W6: общие контролы хаба ББ-диагностики (вынесены при разрезе).
 *
 * BbCheckCard / BbNum / BbSheetSelect / bbNum жили внутри BBDiagnosticsHub и
 * требовались вынесенному скрининг-табу. Перенос БЕЗ изменений поведения.
 */
import React, { useState, useEffect } from 'react';

/** Компактная кнопка-карточка вместо галочки (44px, АПК-тап). */
export const BbCheckCard: React.FC<{ active: boolean; title: string; desc?: string; onToggle: () => void; accent?: string }> = ({ active, title, desc, onToggle, accent = 'var(--accent, #00e68a)' }) => (
  <button
    type="button"
    role="switch"
    aria-checked={active}
    aria-pressed={active}
    aria-label={title}
    data-bb="check-card"
    data-on={active ? '1' : '0'}
    onClick={onToggle}
    style={{
      display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)',
      border: `1px solid ${active ? accent : 'var(--border-subtle, rgba(255,255,255,0.08))'}`, cursor: 'pointer', textAlign: 'left',
      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 12, fontWeight: 700,
    }}
  >
    <span aria-hidden style={{ width: 22, height: 22, borderRadius: 7, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: active ? accent : 'var(--surface-3, #202733)', color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-muted, rgba(248,250,252,0.58))', fontSize: 13, fontWeight: 900 }}>{active ? '✓' : ''}</span>
    <span style={{ lineHeight: 1.25 }}>{title}{desc ? <span style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{desc}</span> : null}</span>
  </button>
);

/**
 * Русская десятичная запятая: keyboard inputMode="decimal" на RU-раскладке отдаёт «5,5»,
 * а parseFloat резал её до 5 (КТС 12,5 → 12). Один парсер на все поля хаба.
 */
export const bbNum = (v: string | number | null | undefined): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const posNum = (v: string | number | null | undefined): number | null => {
  const n = bbNum(v);
  return n != null && n > 0 ? n : null;
};

/** Красивое числовое поле: подпись + инпут 44px/16px + степпер. */
export const BbNum: React.FC<{ label: string; value: string; onChange: (v: string) => void; placeholder?: string; width?: number | string; step?: number; testId?: string }> = ({ label, value, onChange, placeholder, width = '100%', step, testId }) => (
  // <span>, а не <label>: внутри есть кнопки −/+, а <button> внутри <label> —
  // невалидная вложенность и двойной клик (тап по «+» фокусировал инпут и поднимал
  // клавиатуру). Имя поля для скринридера задано через aria-label у input.
  <span data-bb="num-field" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'block', minWidth: 0 }}>
    <span style={{ display: 'block', marginBottom: 3, lineHeight: 1.2 }}>{label}</span>
    <span style={{ display: 'flex', gap: 4, alignItems: 'stretch' }}>
      {step ? (
        <button type="button" data-bb="num-minus" aria-label={`Уменьшить ${label}`} onClick={() => { const n = bbNum(value); onChange(n != null ? String(Math.max(0, Math.round((n - step) * 10) / 10)) : ''); }} style={{ minWidth: 44, minHeight: 44, borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>−</button>
      ) : null}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode="decimal"
        data-bb="num-input"
        data-testid={testId}
        aria-label={label}
        style={{ flex: 1, width, minHeight: 48, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '10px 10px', fontSize: 16, fontVariantNumeric: 'tabular-nums', textAlign: 'center' }}
      />
      {step ? (
        <button type="button" data-bb="num-plus" aria-label={`Увеличить ${label}`} onClick={() => { const n = bbNum(value); onChange(n != null ? String(Math.round((n + step) * 10) / 10) : String(step)); }} style={{ minWidth: 44, minHeight: 44, borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))', background: 'var(--accent-soft, rgba(0,230,138,0.14))', color: 'var(--accent, #00e68a)', fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>+</button>
      ) : null}
    </span>
  </span>
);

/** Красивый попап-выбор вместо нативного селекта (кнопка 44px + шит). */
export const BbSheetSelect: React.FC<{ label: string; value: string; options: Array<{ id: string; label: string; hint?: string }>; onChange: (id: string) => void; testId?: string }> = ({ label, value, options, onChange, testId }) => {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.id === value) || null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open ]);
  return (
    <span data-bb="sheet-select" style={{ display: 'block', minWidth: 0 }}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${cur ? cur.label : 'не выбрано'}`}
        data-bb="sheet-trigger"
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 13, fontWeight: 700, cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>{label}</span>
        <span style={{ flex: 1 }}>{cur ? cur.label : '— выбери —'}</span>
        <span aria-hidden style={{ color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>▾</span>
      </button>
      {open && (
        <span data-bb="sheet-backdrop" onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(6,8,12,0.82)', zIndex: 60, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <span role="dialog" aria-modal="true" aria-label={label} data-bb="sheet-card" onClick={(e) => e.stopPropagation()} style={{ width: 'min(560px, 100%)', maxHeight: '70vh', overflowY: 'auto', background: 'var(--surface-1, #12161d)', border: '1px solid var(--border-strong, rgba(255,255,255,0.16))', borderBottom: 'none', borderRadius: 'var(--ath-radius-lg, 18px) var(--ath-radius-lg, 18px) 0 0', boxShadow: 'var(--ath-shadow-elevated, 0 14px 36px rgba(0,0,0,0.42))', padding: '12px 12px calc(16px + env(safe-area-inset-bottom, 0px))' }}>
            <span style={{ display: 'block', width: 40, height: 4, borderRadius: 4, background: 'var(--surface-3, #202733)', margin: '0 auto 10px' }} />
            <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>{label}</span>
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={value === o.id}
                data-bb="sheet-option"
                data-active={value === o.id ? '1' : '0'}
                onClick={() => { onChange(o.id); setOpen(false); }}
                style={{ width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', marginBottom: 6, borderRadius: 'var(--ath-radius-sm, 10px)', border: `1px solid ${value === o.id ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`, background: value === o.id ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 13, fontWeight: 700, cursor: 'pointer', textAlign: 'left' }}
              >
                <span aria-hidden style={{ width: 20, height: 20, borderRadius: 10, border: '1px solid var(--border-strong, rgba(255,255,255,0.16))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--accent, #00e68a)' }}>{value === o.id ? '●' : ''}</span>
                <span style={{ flex: 1 }}>{o.label}{o.hint ? <span style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{o.hint}</span> : null}</span>
              </button>
            ))}
            <button type="button" data-bb="sheet-done" onClick={() => setOpen(false)} style={{ width: '100%', minHeight: 48, borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid transparent', background: 'var(--accent-gradient, linear-gradient(135deg, var(--accent, #00e68a), var(--bb-tint-00c853, #00c853)))', color: 'var(--accent-contrast, #06281c)', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>Готово</button>
          </span>
        </span>
      )}
    </span>
  );
};
