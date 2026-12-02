/**
 * EditorPopup.tsx — общий попап-выбор для ручного конструктора.
 * Замена нативных <select>: нативный попап рендерится в светлой схеме ОС
 * (белый фон + белый текст тёмной темы → опции невидимы). Попап-карточки:
 * тёмный sheet в portal на body, единый стиль редактора.
 *
 * EditorPopupSelect — выбор из списка опций (label + desc).
 * EditorPopupNumber — выбор числа из диапазона (недели/сессии).
 */
import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { ACCENT, IN } from './training-ui';

/** Фокусируемые элементы диалога. tabindex="-1" — только программный фокус (roving listbox). */
const FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

export const EditorOverlay: React.FC<{ onClose: () => void; children: React.ReactNode; label?: string }> = ({
  onClose,
  children,
  label = 'Выбор',
}) => {
  const overlayRef = React.useRef<HTMLDivElement>(null);
  // Escape закрывает; Tab/Shift+Tab циклически ходят только внутри диалога.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const overlay = overlayRef.current;
      if (!overlay) return;
      const focusable = focusableIn(overlay);
      if (focusable.length === 0) {
        event.preventDefault();
        overlay.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && overlay.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Начальный фокус: выбранная (или первая) опция списка, иначе первый фокусируемый элемент.
  React.useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const initial =
      overlay.querySelector<HTMLElement>('[role="option"][tabindex="0"]') ??
      overlay.querySelector<HTMLElement>('[role="option"]') ??
      focusableIn(overlay)[0] ??
      overlay;
    initial.focus();
  }, []);
  if (typeof document === 'undefined') return null;
  return ReactDOM.createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      data-testid="editor-popup-overlay"
      className="train-editoroverlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.85)',
        outline: 'none',
      }}
    >
      {children}
    </div>,
    document.body,
  );
};

const editorSheet: React.CSSProperties = {
  width: '92%',
  maxWidth: 340,
  maxHeight: '78vh',
  borderRadius: 16,
  background: '#18181b',
  border: '1px solid rgba(255,255,255,0.1)',
  overflow: 'hidden',
};

const editorSheetCloseBtn: React.CSSProperties = {
  width: '100%',
  marginTop: 12,
  padding: '10px',
  minHeight: 44,
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.1)',
  background: 'transparent',
  color: '#fff',
  fontWeight: 700,
  fontSize: 12,
  cursor: 'pointer',
  touchAction: 'manipulation',
  WebkitTapHighlightColor: 'transparent',
};

const editorOptionBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 10,
  cursor: 'pointer',
  textAlign: 'left',
  fontSize: 11,
  position: 'relative',
  touchAction: 'manipulation',
  WebkitTapHighlightColor: 'transparent',
};

export interface EditorPopupOption {
  id: string;
  label: string;
  desc?: string;
}

const clampIndex = (index: number, total: number) => (total > 0 ? Math.min(Math.max(index, 0), total - 1) : 0);

/**
 * Общее состояние попапа-списка: roving tabindex (один tab-stop на список),
 * ArrowUp/ArrowDown/Home/End водят фокус по [role="option"], закрытие возвращает
 * фокус на кнопку-триггер (Escape, выбор, «Закрыть», клик по подложке).
 */
function useEditorPopupList(initialIndex: () => number, total: number) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const openPopup = () => {
    setActiveIndex(clampIndex(initialIndex(), total));
    setOpen(true);
  };

  const close = React.useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const focusOption = (index: number) => {
    if (total <= 0) return;
    const next = ((index % total) + total) % total;
    setActiveIndex(next);
    optionRefs.current[next]?.focus();
  };

  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = optionRefs.current.findIndex((node) => node === document.activeElement);
    const from = current >= 0 ? current : clampIndex(activeIndex, total);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOption(from + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(from - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOption(total - 1);
    }
  };

  return { open, openPopup, close, activeIndex, triggerRef, optionRefs, onListKeyDown };
}

/** Попап-выбор опции (замена нативного select). */
export const EditorPopupSelect: React.FC<{
  value: string;
  options: Array<EditorPopupOption>;
  onChange: (v: string) => void;
  title?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  buttonStyle?: React.CSSProperties;
}> = ({ value, options, onChange, title = 'Выберите', ariaLabel, placeholder = '—', disabled, buttonStyle }) => {
  const listId = React.useId();
  const titleId = React.useId();
  const { open, openPopup, close, activeIndex, triggerRef, optionRefs, onListKeyDown } = useEditorPopupList(
    () => options.findIndex((o) => o.id === value),
    options.length,
  );
  const sel = options.find((o) => o.id === value);
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={openPopup}
        disabled={disabled}
        style={{
          ...IN,
          padding: '6px 8px',
          fontSize: 11,
          minHeight: 44,
          flex: '0 0 auto',
          cursor: 'pointer',
          fontWeight: 700,
          textAlign: 'center',
          opacity: disabled ? 0.4 : 1,
          touchAction: 'manipulation',
          WebkitTapHighlightColor: 'transparent',
          ...buttonStyle,
        }}
      >
        {sel?.label ?? placeholder}
      </button>
      {open && (
        <EditorOverlay onClose={close} label={title}>
          <div onClick={(e) => e.stopPropagation()} style={editorSheet}>
            <div style={{ height: 3, background: 'linear-gradient(90deg,#00e68a,#00c853)' }} />
            <div
              style={{
                padding: '14px 16px',
                maxHeight: 'calc(78vh - 3px)',
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                scrollbarWidth: 'thin',
                scrollbarColor: 'rgba(255,255,255,0.2) transparent',
              }}
            >
              <div id={titleId} style={{ fontSize: 14, fontWeight: 700, color: ACCENT, marginBottom: 10 }}>
                {title}
              </div>
              <div
                id={listId}
                role="listbox"
                aria-labelledby={titleId}
                onKeyDown={onListKeyDown}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                {options.map((o, index) => {
                  const isSel = o.id === value;
                  return (
                    <button
                      key={o.id}
                      ref={(node) => {
                        optionRefs.current[index] = node;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      tabIndex={index === activeIndex ? 0 : -1}
                      onClick={() => {
                        onChange(o.id);
                        close();
                      }}
                      style={{
                        ...editorOptionBtn,
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        background: isSel ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.03)',
                        border: isSel ? '1px solid rgba(0,230,138,0.3)' : '1px solid rgba(255,255,255,0.06)',
                        color: isSel ? ACCENT : '#fff',
                        fontWeight: isSel ? 700 : 400,
                      }}
                    >
                      <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ minWidth: 0 }}>{o.label}</span>
                        {isSel && <span style={{ fontSize: 10 }}>✓</span>}
                      </span>
                      {o.desc && (
                        <span
                          style={{
                            fontSize: 10,
                            color: isSel ? 'rgba(0,230,138,0.75)' : '#fff',
                            fontWeight: 400,
                            marginTop: 2,
                          }}
                        >
                          {o.desc}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={close} style={editorSheetCloseBtn}>
                Закрыть
              </button>
            </div>
          </div>
        </EditorOverlay>
      )}
    </>
  );
};

/** Попап-выбор числа из диапазона (недели/сессии). */
export const EditorPopupNumber: React.FC<{
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  title?: string;
  ariaLabel?: string;
  format?: (v: number) => string;
  buttonStyle?: React.CSSProperties;
}> = ({ value, min, max, onChange, title = 'Выберите', ariaLabel, format = (v) => String(v), buttonStyle }) => {
  const listId = React.useId();
  const titleId = React.useId();
  const numbers = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
  const { open, openPopup, close, activeIndex, triggerRef, optionRefs, onListKeyDown } = useEditorPopupList(
    () => numbers.indexOf(value),
    numbers.length,
  );
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={openPopup}
        style={{
          ...IN,
          padding: '6px 8px',
          fontSize: 11,
          minHeight: 44,
          flex: '0 0 auto',
          cursor: 'pointer',
          fontWeight: 700,
          textAlign: 'center',
          touchAction: 'manipulation',
          WebkitTapHighlightColor: 'transparent',
          ...buttonStyle,
        }}
      >
        {format(value)}
      </button>
      {open && (
        <EditorOverlay onClose={close} label={title}>
          <div onClick={(e) => e.stopPropagation()} style={editorSheet}>
            <div style={{ height: 3, background: 'linear-gradient(90deg,#00e68a,#00c853)' }} />
            <div
              style={{
                padding: '14px 16px',
                maxHeight: 'calc(78vh - 3px)',
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                scrollbarWidth: 'thin',
                scrollbarColor: 'rgba(255,255,255,0.2) transparent',
              }}
            >
              <div id={titleId} style={{ fontSize: 14, fontWeight: 700, color: ACCENT, marginBottom: 10 }}>
                {title}
              </div>
              <div
                id={listId}
                role="listbox"
                aria-labelledby={titleId}
                onKeyDown={onListKeyDown}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                {numbers.map((v, index) => {
                  const isSel = v === value;
                  return (
                    <button
                      key={v}
                      ref={(node) => {
                        optionRefs.current[index] = node;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      tabIndex={index === activeIndex ? 0 : -1}
                      onClick={() => {
                        onChange(v);
                        close();
                      }}
                      style={{
                        ...editorOptionBtn,
                        background: isSel ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.03)',
                        border: isSel ? '1px solid rgba(0,230,138,0.3)' : '1px solid rgba(255,255,255,0.06)',
                        color: isSel ? ACCENT : '#fff',
                        fontWeight: isSel ? 700 : 400,
                      }}
                    >
                      <span>{format(v)}</span>
                      {isSel && <span style={{ fontSize: 10 }}>✓</span>}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={close} style={editorSheetCloseBtn}>
                Закрыть
              </button>
            </div>
          </div>
        </EditorOverlay>
      )}
    </>
  );
};
