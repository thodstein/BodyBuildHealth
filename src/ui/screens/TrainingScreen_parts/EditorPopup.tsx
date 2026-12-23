/**
 * EditorPopup.tsx — общий попап-выбор для ручного конструктора.
 * Замена нативных <select>: нативный попап рендерится в светлой схеме ОС
 * (белый фон + белый текст тёмной темы → опции невидимы). Попап-карточки:
 * тёмный sheet в portal на body, единый стиль редактора.
 *
 * EditorPopupSelect — выбор из списка опций (label + desc).
 * EditorPopupNumber — выбор числа из диапазона (недели/сессии).
 *
 * Пока диалог открыт, фон изолирован: #app получает inert + aria-hidden,
 * body — overflow:hidden; Android back (popstate) закрывает попап.
 */
import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { ACCENT, IN } from './ManualUI';

/** Фокусируемые элементы диалога. tabindex="-1" — только программный фокус (roving listbox). */
const FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

/** Маркер записи истории, добавленной открытым попапом (Android back → закрыть). */
const HISTORY_MARKER = '__editorPopup';

const hasHistoryMarker = (): boolean => {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as Record<string, unknown> | null;
  return !!state && typeof state === 'object' && state[HISTORY_MARKER] === true;
};

/** Добавляет запись истории на открытие. false — запись уже есть или API недоступно. */
const pushPopupHistoryEntry = (): boolean => {
  if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') return false;
  if (hasHistoryMarker()) return false;
  const current = window.history.state;
  const base = current && typeof current === 'object' ? current : {};
  try {
    window.history.pushState({ ...base, [HISTORY_MARKER]: true }, '');
    return true;
  } catch {
    return false;
  }
};

/** Убирает добавленную попапом запись, чтобы открытия/закрытия не копили историю. */
const rewindPopupHistoryEntry = () => {
  try {
    window.history.back();
  } catch {
    /* history недоступно — откатывать нечего */
  }
};

const findAppRoot = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  return document.getElementById('app') ?? document.getElementById('root');
};

let openEditorPopups = 0;
let isolatedRoot: HTMLElement | null = null;
let rootHadInert = false;
let rootPrevAriaHidden: string | null = null;
let bodyPrevOverflow: string | null = null;

/**
 * Фоновая изоляция открытого попапа: #app (портал рендерится в body, поэтому
 * корень инертится целиком) + scroll lock body. Возвращает идемпотентный release;
 * счётчик открытых попапов не даёт одному закрытию снять чужую блокировку.
 */
const lockEditorPopupBackground = (): (() => void) => {
  if (typeof document === 'undefined') return () => {};
  if (openEditorPopups === 0) {
    const root = findAppRoot();
    if (root) {
      // Chrome не применяет aria-hidden к предку сфокусированного узла — сначала снимаем фокус.
      const active = document.activeElement;
      if (active instanceof HTMLElement && root.contains(active)) active.blur();
      isolatedRoot = root;
      rootHadInert = root.hasAttribute('inert');
      rootPrevAriaHidden = root.getAttribute('aria-hidden');
      root.setAttribute('inert', '');
      root.setAttribute('aria-hidden', 'true');
    }
    if (document.body.style.overflow !== 'hidden') {
      bodyPrevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    } else {
      // Уже заблокировано другим попапом: не перезаписываем сохранённое значение.
      bodyPrevOverflow = null;
    }
  }
  openEditorPopups += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openEditorPopups = Math.max(0, openEditorPopups - 1);
    if (openEditorPopups > 0) return;
    if (isolatedRoot) {
      if (!rootHadInert) isolatedRoot.removeAttribute('inert');
      if (rootPrevAriaHidden === null) isolatedRoot.removeAttribute('aria-hidden');
      else isolatedRoot.setAttribute('aria-hidden', rootPrevAriaHidden);
      isolatedRoot = null;
      rootHadInert = false;
      rootPrevAriaHidden = null;
    }
    if (bodyPrevOverflow !== null) {
      document.body.style.overflow = bodyPrevOverflow;
      bodyPrevOverflow = null;
    }
  };
};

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
      className="train-editoroverlay ath-scope"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 400,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(6, 8, 12, 0.82)',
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
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  boxShadow: 'var(--ath-shadow-elevated, 0 14px 36px rgba(0,0,0,0.42))',
  overflow: 'hidden',
};

const editorSheetCloseBtn: React.CSSProperties = {
  width: '100%',
  marginTop: 12,
  padding: '10px',
  minHeight: 44,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'transparent',
  color: 'var(--text, #f8fafc)',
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
  borderRadius: 'var(--ath-radius-sm, 10px)',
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
 * фокус на кнопку-триггер (Escape, выбор, «Закрыть», клик по подложке, Android back).
 */
function useEditorPopupList(initialIndex: () => number, total: number) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const openRef = React.useRef(false);
  const releaseBackgroundRef = React.useRef<null | (() => void)>(null);
  const pushedHistoryRef = React.useRef(false);
  const poppedHistoryRef = React.useRef(false);

  const releaseBackground = React.useCallback(() => {
    releaseBackgroundRef.current?.();
    releaseBackgroundRef.current = null;
  }, []);

  const openPopup = () => {
    setActiveIndex(clampIndex(initialIndex(), total));
    releaseBackground();
    releaseBackgroundRef.current = lockEditorPopupBackground();
    openRef.current = true;
    poppedHistoryRef.current = false;
    pushedHistoryRef.current = pushPopupHistoryEntry();
    setOpen(true);
  };

  const close = React.useCallback(() => {
    // inert/scroll lock снимаем до возврата фокуса: на inert-триггер фокус не встанет.
    releaseBackground();
    openRef.current = false;
    setOpen(false);
    triggerRef.current?.focus();
    // Запись истории убираем, только если back не был нажат (тогда её уже снял popstate),
    // иначе повторные открытия копили бы записи в истории.
    const rewind = pushedHistoryRef.current && !poppedHistoryRef.current && hasHistoryMarker();
    pushedHistoryRef.current = false;
    poppedHistoryRef.current = false;
    if (rewind) rewindPopupHistoryEntry();
  }, [releaseBackground]);

  React.useEffect(() => {
    const onPopState = () => {
      if (!openRef.current) return;
      poppedHistoryRef.current = true;
      close();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      releaseBackground();
      const wasOpen = openRef.current;
      openRef.current = false;
      // Unmount при открытом попапе: запись истории нельзя оставлять — иначе
      // следующий системный back уводит со страницы, а новый попап не пушит
      // свою запись (глобальный маркер уже стоит).
      if (wasOpen && pushedHistoryRef.current && !poppedHistoryRef.current && hasHistoryMarker()) {
        rewindPopupHistoryEntry();
      }
      pushedHistoryRef.current = false;
      poppedHistoryRef.current = false;
    };
  }, [close, releaseBackground]);

  // APK: системная «назад» — нативное событие backButton, а не popstate (web).
  // Хук no-op на web и в тестах jsdom; оба пути сходятся в close().
  useAndroidBackHandler(open, close);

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
            <div style={{ height: 3, background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))' }} />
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
                        background: isSel ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: isSel ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: isSel ? ACCENT : 'var(--text, #f8fafc)',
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
                            color: isSel ? ACCENT : 'var(--text-muted, rgba(248,250,252,0.58))',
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
            <div style={{ height: 3, background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))' }} />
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
                        background: isSel ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: isSel ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: isSel ? ACCENT : 'var(--text, #f8fafc)',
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
