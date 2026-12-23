import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';

const ACCENT = 'var(--accent, #00e68a)';

const topBar: React.ReactNode = (
  <div
    style={{
      height: 3,
      background: 'var(--accent-gradient, linear-gradient(90deg,#00e68a,#00b864))',
    }}
  />
);

const sheetPad: React.CSSProperties = { padding: '14px 16px' };
const sheetTitle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 800,
  color: 'var(--text, #f8fafc)',
  marginBottom: 2,
  letterSpacing: '-0.2px',
};
const sheetSub: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--text-dim, rgba(248,250,252,0.68))',
  marginBottom: 12,
};

const fieldInput: React.CSSProperties = {
  flex: 1,
  minHeight: 44,
  padding: '9px 12px',
  borderRadius: 10,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, rgba(24,29,38,0.95))',
  color: 'var(--text, #f8fafc)',
  fontSize: 16,
  fontWeight: 700,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
  outline: 'none',
  boxSizing: 'border-box',
};

const renderPortal = (node: React.ReactElement) =>
  typeof document !== 'undefined' ? createPortal(node, document.body) : node;

function useEscapeClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);
}

export const PopupBool: React.FC<{ label: string; value: boolean; onChange: (v: boolean) => void }> = ({
  label,
  value,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  useEscapeClose(open, () => setOpen(false));
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`ath-popup-btn${value ? ' ath-popup-btn--active' : ''}`}
      >
        <span className="ath-popup-label">{label}</span>
        <span className={`ath-popup-val${value ? ' ath-popup-val--accent' : ''}`}>{value ? 'Да' : 'Нет'}</span>
      </button>
      {open &&
        renderPortal(
          <div className="ath-popup-overlay ath-scope" onClick={() => setOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} className="ath-popup-sheet">
              {topBar}
              <div style={sheetPad}>
                <div style={sheetTitle}>{label}</div>
                <div style={sheetSub}>Выберите значение</div>
                <button
                  type="button"
                  onClick={() => {
                    onChange(true);
                    setOpen(false);
                  }}
                  className={`ath-popup-option${value ? ' ath-popup-option--selected' : ''}`}
                >
                  Да{value ? ' · текущее' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChange(false);
                    setOpen(false);
                  }}
                  className={`ath-popup-option${!value ? ' ath-popup-option--selected' : ''}`}
                  style={
                    !value
                      ? {
                          borderColor: 'rgba(255,71,87,0.45)',
                          background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                          color: 'var(--danger, #ff4757)',
                        }
                      : undefined
                  }
                >
                  Нет{!value ? ' · текущее' : ''}
                </button>
              </div>
            </div>
          </div>,
        )}
    </>
  );
};

export const PopupNumber: React.FC<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
  suffix?: string;
}> = ({ label, value, min, max, step = 1, onChange, suffix = '' }) => {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(String(value));
  useEscapeClose(open, () => setOpen(false));
  const display = value + (suffix ? ' ' + suffix.trim() : '');
  useEffect(() => {
    if (!open) setEdit(String(value));
  }, [value, open]);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setEdit(String(value));
          setOpen(true);
        }}
        className="ath-popup-btn"
      >
        <span className="ath-popup-label">{label}</span>
        <span className="ath-popup-val ath-popup-val--accent">{display}</span>
      </button>
      {open &&
        renderPortal(
          <div className="ath-popup-overlay ath-scope" onClick={() => setOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} className="ath-popup-sheet">
              {topBar}
              <div style={sheetPad}>
                <div style={sheetTitle}>{label}</div>
                <div style={sheetSub}>Ползунок или ввод числа</div>
                <input
                  type="range"
                  min={min ?? 0}
                  max={max ?? 300}
                  step={step}
                  value={parseFloat(edit) || 0}
                  onChange={(e) => setEdit(e.target.value)}
                  style={{ width: '100%', height: 44, accentColor: ACCENT, cursor: 'pointer', marginBottom: 10 }}
                />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="number" value={edit} onChange={(e) => setEdit(e.target.value)} style={fieldInput} />
                  <button
                    type="button"
                    className="ath-btn ath-btn--primary"
                    onClick={() => {
                      let v = parseFloat(edit);
                      if (!Number.isFinite(v)) {
                        setOpen(false);
                        return;
                      }
                      if (min !== undefined) v = Math.max(min, v);
                      if (max !== undefined) v = Math.min(max, v);
                      onChange(v);
                      setOpen(false);
                    }}
                    style={{ minWidth: 76 }}
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          </div>,
        )}
    </>
  );
};

export const PopupSelect: React.FC<{
  label: string;
  value: string;
  options: { id: string; label: string; desc?: string }[];
  onChange: (v: string) => void;
}> = ({ label, value, options, onChange }) => {
  const [open, setOpen] = useState(false);
  useEscapeClose(open, () => setOpen(false));
  const sel = options.find((o) => o.id === value);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className="ath-popup-btn">
        <span className="ath-popup-label">{label}</span>
        <span className="ath-popup-val ath-popup-val--accent" style={{ fontSize: 13.5 }}>
          {sel ? sel.label : 'Выбрать…'}
        </span>
      </button>
      {open &&
        renderPortal(
          <div className="ath-popup-overlay ath-scope" onClick={() => setOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} className="ath-popup-sheet">
              {topBar}
              <div style={sheetPad}>
                <div style={sheetTitle}>{label}</div>
                {sel?.desc && <div style={{ ...sheetSub, marginBottom: 8 }}>{sel.desc}</div>}
                {options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      onChange(o.id);
                      setOpen(false);
                    }}
                    className={`ath-popup-option${value === o.id ? ' ath-popup-option--selected' : ''}`}
                  >
                    <div>
                      {o.label}
                      {value === o.id ? ' · ✓' : ''}
                    </div>
                    {o.desc && (
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-dim, rgba(248,250,252,0.68))',
                          marginTop: 2,
                          lineHeight: 1.4,
                          fontWeight: 400,
                        }}
                      >
                        {o.desc}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>,
        )}
    </>
  );
};

export const PopupText: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}> = ({ label, value, onChange, placeholder = '' }) => {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(value);
  useEscapeClose(open, () => setOpen(false));
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setEdit(value);
          setOpen(true);
        }}
        className="ath-popup-btn"
      >
        <span className="ath-popup-label">{label}</span>
        <span
          className={`ath-popup-val${value ? ' ath-popup-val--accent' : ''}`}
          style={{ fontSize: 13.5, color: value ? undefined : 'var(--text-muted, rgba(248,250,252,0.58))' }}
        >
          {value || 'Не указано'}
        </span>
      </button>
      {open &&
        renderPortal(
          <div className="ath-popup-overlay ath-scope" onClick={() => setOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} className="ath-popup-sheet">
              {topBar}
              <div style={sheetPad}>
                <div style={sheetTitle}>{label}</div>
                <textarea
                  value={edit}
                  onChange={(e) => setEdit(e.target.value)}
                  placeholder={placeholder}
                  style={{
                    width: '100%',
                    minHeight: 72,
                    padding: '9px 11px',
                    borderRadius: 10,
                    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    background: 'var(--surface-2, rgba(24,29,38,0.95))',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 13,
                    resize: 'vertical',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  className="ath-btn ath-btn--primary"
                  onClick={() => {
                    onChange(edit);
                    setOpen(false);
                  }}
                  style={{ width: '100%', marginTop: 8 }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>,
        )}
    </>
  );
};
