/**
 * TrainingPopups.tsx — переиспользуемые попап-компоненты для тренировочного блока.
 * Единый стиль: тёмная карточка-кнопка + открывающийся попап с зелёным акцентом.
 * Экспортирует: PopupNumber, PopupSelect, ExpandableCard, MetricCard, SaveButton.
 */
import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { bbCardChrome, bbCardTitle, bbIconTile } from '../TrainingScreen_parts/training-ui';
import { mhAlpha } from '../Shared/metabolic-palette';

const ACCENT = 'var(--mh-accent, var(--accent, #00e68a))';

/** Portal-обёртка для overlay — рендерит в document.body, обходит containing-block bug
 *  (предок с backdrop-filter/transform ломает position:fixed). Поддерживает Escape и a11y dialog. */
const PortalOverlay: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({ onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return ReactDOM.createPortal(
    <div className="pl-popupoverlay" role="dialog" aria-modal="true" style={overlay} onClick={onClose}>
      {children}
    </div>,
    document.body,
  );
};

const overlay: React.CSSProperties = {
  // Выше модалок приложения: ExerciseLabPicker/ConfirmDialog = 10000. При 250
  // попик-селекты (Группа/Регион/Упражнение в «Лаборатории упражнений» внутри
  // модалки выбора упражнения) открывались ПОД модалкой — кликнуть было нельзя.
  position: 'fixed',
  inset: 0,
  zIndex: 12000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--mh-overlay-bg, rgba(0, 0, 0, 0.85))',
  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
};
const sheet = (maxW = 360): React.CSSProperties => ({
  width: '88%',
  maxWidth: maxW,
  maxHeight: '78vh',
  borderRadius: 16,
  background: 'var(--mh-popup, var(--card-bg, #18181b))',
  color: 'var(--mh-text, var(--text, #fff))',
  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
  overflow: 'hidden',
});
const topBar: React.CSSProperties = {
  height: 3,
  background: 'linear-gradient(90deg, var(--mh-accent, #00e68a), var(--mh-accent-deep, #00c853))',
};
const sheetBody: React.CSSProperties = { padding: '14px 16px', maxHeight: 'calc(78vh - 3px)', overflowY: 'auto' };
const titleStyle: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: ACCENT, marginBottom: 10 };

export const cardBtnStyle = (active: boolean): React.CSSProperties => ({
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 700,
  textAlign: 'left' as const,
  boxSizing: 'border-box' as const,
  background: active
    ? 'rgba(var(--mh-accent-rgb, 0, 230, 138), 0.10)'
    : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
  border: active
    ? '1px solid rgba(var(--mh-accent-rgb, 0, 230, 138), 0.35)'
    : '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
  color: active ? ACCENT : 'var(--mh-text, #fff)',
  minWidth: 0,
  maxWidth: '100%',
  overflow: 'hidden',
});

export const PopupNumber: React.FC<{
  /** `undefined` — «не задано» (в отличие от осознанного 0). */
  label: string;
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  hint?: string;
  onChange: (v: number) => void;
  /**
   * 0 — это ответ, а не «пусто» (нет алкоголя/кофеина, 0 минут кардио).
   * По умолчанию 0 = «не задано»: в большинстве полей 0 — это стартовое значение
   * состояния, а не ввод пользователя, и печатать «0 кг» вместо «—» было бы враньём.
   * Чтобы 0 считался ответом, поле должно получать `undefined` для незаполненного.
   */
  zeroIsValue?: boolean;
}> = ({ label, value, min, max, step = 1, suffix = '', hint, onChange, zeroIsValue = false }) => {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(value == null ? '' : String(value));
  // Аудит 2026-11: раньше любой 0 показывался как «—» и озвучивался как «не задано»,
  // даже когда пользователь осознанно ввёл «0 г алкоголя». Теперь это решает поле.
  const hasValue = value != null && Number.isFinite(value);
  const filled = hasValue && (zeroIsValue || value !== 0);
  const display = filled ? `${value}${suffix}` : `—${suffix ? ' ' + suffix : ''}`;
  return (
    <>
      <button
        className="pl-popupnum"
        aria-label={`${label}: ${filled ? `${value}${suffix}` : 'не задано'}`}
        aria-haspopup="dialog"
        onClick={() => {
          setEdit(value == null ? '' : String(value));
          setOpen(true);
        }}
        style={cardBtnStyle(filled)}
      >
        <div
          style={{
            fontSize: 11,
            color: 'var(--mh-text, #fff)',
            fontWeight: 600,
            marginBottom: 2,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontSize: 14,
            color: filled ? ACCENT : 'var(--mh-text, #fff)',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {display}
        </div>
      </button>
      {open && (
        <PortalOverlay onClose={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} style={sheet()}>
            <div style={topBar} />
            <div style={sheetBody}>
              <div style={titleStyle}>{label}</div>
              {hint && (
                <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              <input
                type="number"
                value={edit}
                min={min}
                max={max}
                step={step}
                onChange={(e) => setEdit(e.target.value)}
                autoFocus
                style={{
                  width: '100%',
                  padding: '12px',
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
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
                  onClick={() => setOpen(false)}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                    background: 'transparent',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Отмена
                </button>
                <button
                  onClick={() => {
                    // 26.09.2026 (аудит): min/max были только HTML-подсказкой — OK принимал
                    // любое число (weeks=999, workMax=99999). Клампим к границам.
                    let v = parseFloat(edit);
                    if (isNaN(v)) {
                      setOpen(false);
                      return;
                    }
                    if (min !== undefined) v = Math.max(min, v);
                    if (max !== undefined) v = Math.min(max, v);
                    onChange(v);
                    setOpen(false);
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: 'none',
                    cursor: 'pointer',
                    background: 'linear-gradient(135deg, var(--mh-accent, #00e68a), var(--mh-accent-deep, #00c853))',
                    color: 'var(--mh-on-accent, #000)',
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </PortalOverlay>
      )}
    </>
  );
};

export const PopupSelect: React.FC<{
  label: string;
  value: string;
  options: { id: string; label: string; desc?: string }[];
  hint?: string;
  onChange: (v: string) => void;
}> = ({ label, value, options, hint, onChange }) => {
  const [open, setOpen] = useState(false);
  const sel = options.find((o) => o.id === value);
  return (
    <>
      <button className="pl-popupselect" onClick={() => setOpen(true)} style={cardBtnStyle(!!value)}>
        <div
          style={{
            fontSize: 11,
            color: 'var(--mh-text, #fff)',
            fontWeight: 600,
            marginBottom: 2,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontSize: 12,
            color: value ? ACCENT : 'var(--mh-text, #fff)',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {sel ? sel.label : 'Выбрать…'}
        </div>
      </button>
      {open && (
        <PortalOverlay onClose={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} style={sheet(420)}>
            <div style={topBar} />
            <div style={sheetBody}>
              <div style={titleStyle}>{label}</div>
              {hint && (
                <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {options.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      onChange(o.id);
                      setOpen(false);
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: value === o.id ? 700 : 400,
                      background:
                        value === o.id
                          ? 'rgba(var(--mh-accent-rgb, 0, 230, 138), 0.12)'
                          : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
                      border:
                        value === o.id
                          ? '1px solid rgba(var(--mh-accent-rgb, 0, 230, 138), 0.3)'
                          : '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
                      color: value === o.id ? ACCENT : 'var(--mh-text, #fff)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>{o.label}</span>
                      {value === o.id && <span style={{ fontSize: 10 }}>✓</span>}
                    </div>
                    {o.desc && (
                      <div style={{ fontSize: 9, color: 'var(--mh-text, #fff)', marginTop: 2, lineHeight: 1.4 }}>
                        {o.desc}
                      </div>
                    )}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setOpen(false)}
                style={{
                  width: '100%',
                  marginTop: 12,
                  padding: '10px',
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                  background: 'transparent',
                  color: 'var(--mh-text, #fff)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Закрыть
              </button>
            </div>
          </div>
        </PortalOverlay>
      )}
    </>
  );
};

/**
 * PopupSelectSmart — PopupSelect с подсветкой ★ рекомендованных вариантов.
 * suggestedIds: Set<string> — id рекомендованных вариантов (подсвечиваются ★ и рамкой).
 * suggestionReason: string — почему эти варианты рекомендованы (показывается в шапке попапа).
 */
export const PopupSelectSmart: React.FC<{
  label: string;
  value: string;
  options: { id: string; label: string; desc?: string }[];
  hint?: string;
  suggestedIds?: Set<string>;
  suggestionReason?: string;
  onChange: (v: string) => void;
}> = ({ label, value, options, hint, suggestedIds, suggestionReason, onChange }) => {
  const [open, setOpen] = useState(false);
  const sel = options.find((o) => o.id === value);
  const isSuggested = suggestedIds && suggestedIds.size > 0;
  return (
    <>
      <button onClick={() => setOpen(true)} style={cardBtnStyle(!!value)}>
        <div
          style={{
            fontSize: 11,
            color: 'var(--mh-text, #fff)',
            fontWeight: 600,
            marginBottom: 2,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {label}
          {isSuggested && value && suggestedIds!.has(value) && (
            <span style={{ color: 'var(--mh-warning, #f59e0b)', marginLeft: 4 }}>★</span>
          )}
        </div>
        <div
          style={{
            fontSize: 12,
            color: value ? ACCENT : 'var(--mh-text, #fff)',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {sel ? sel.label : 'Выбрать…'}
        </div>
      </button>
      {open && (
        <PortalOverlay onClose={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} style={sheet(420)}>
            <div style={topBar} />
            <div style={sheetBody}>
              <div style={titleStyle}>{label}</div>
              {hint && (
                <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              {isSuggested && suggestionReason && (
                <div
                  style={{
                    fontSize: 10,
                    color: 'var(--mh-warning, #f59e0b)',
                    marginBottom: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-warning-rgb, 245, 158, 11), 0.06)',
                    border: '1px solid rgba(var(--mh-warning-rgb, 245, 158, 11), 0.15)',
                    lineHeight: 1.4,
                  }}
                >
                  ★ Рекомендовано: {suggestionReason}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {options.map((o) => {
                  const isSelected = value === o.id;
                  const isSug = isSuggested && suggestedIds!.has(o.id);
                  return (
                    <button
                      key={o.id}
                      onClick={() => {
                        onChange(o.id);
                        setOpen(false);
                      }}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: 10,
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 11,
                        fontWeight: isSelected ? 700 : isSug ? 600 : 400,
                        background: isSelected
                          ? 'rgba(var(--mh-accent-rgb, 0, 230, 138), 0.12)'
                          : isSug
                            ? 'rgba(var(--mh-warning-rgb, 245, 158, 11), 0.06)'
                            : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
                        border: isSelected
                          ? '1px solid rgba(var(--mh-accent-rgb, 0, 230, 138), 0.3)'
                          : isSug
                            ? '1px solid rgba(var(--mh-warning-rgb, 245, 158, 11), 0.25)'
                            : '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
                        color: isSelected ? ACCENT : isSug ? 'var(--mh-warning, #f59e0b)' : 'var(--mh-text, #fff)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>
                          {isSug && !isSelected ? '★ ' : ''}
                          {o.label}
                        </span>
                        {isSelected && <span style={{ fontSize: 10 }}>✓</span>}
                      </div>
                      {o.desc && (
                        <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginTop: 2, lineHeight: 1.4 }}>
                          {o.desc}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setOpen(false)}
                style={{
                  width: '100%',
                  marginTop: 12,
                  padding: '10px',
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                  background: 'transparent',
                  color: 'var(--mh-text, #fff)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Закрыть
              </button>
            </div>
          </div>
        </PortalOverlay>
      )}
    </>
  );
};

export const PopupText: React.FC<{
  label: string;
  value: string;
  placeholder?: string;
  hint?: string;
  onChange: (v: string) => void;
  /** Компактный триггер-кнопка (для рядов мелких кнопок вместо prompt(), §4 ПЛ-плана). */
  compact?: boolean;
}> = ({ label, value, placeholder, hint, onChange, compact }) => {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(value);
  return (
    <>
      <button
        onClick={() => {
          setEdit(value);
          setOpen(true);
        }}
        style={
          compact
            ? {
                padding: '5px 10px',
                borderRadius: 7,
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
                border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                background: 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.04)',
                color: 'var(--mh-text, #fff)',
              }
            : cardBtnStyle(!!value)
        }
      >
        {compact ? (
          label
        ) : (
          <>
            <div
              style={{
                fontSize: 11,
                color: 'var(--mh-text, #fff)',
                fontWeight: 600,
                marginBottom: 2,
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {label}
            </div>
            <div
              style={{
                fontSize: 12,
                color: value ? ACCENT : 'var(--mh-text, #fff)',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {value || 'Введите...'}
            </div>
          </>
        )}
      </button>
      {open && (
        <PortalOverlay onClose={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} style={sheet()}>
            <div style={topBar} />
            <div style={sheetBody}>
              <div style={titleStyle}>{label}</div>
              {hint && (
                <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              <input
                type="text"
                value={edit}
                placeholder={placeholder}
                onChange={(e) => setEdit(e.target.value)}
                autoFocus
                style={{
                  width: '100%',
                  padding: '12px',
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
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
                  onClick={() => setOpen(false)}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                    background: 'transparent',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Отмена
                </button>
                <button
                  onClick={() => {
                    onChange(edit);
                    setOpen(false);
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: 'none',
                    cursor: 'pointer',
                    background: 'linear-gradient(135deg, var(--mh-accent, #00e68a), var(--mh-accent-deep, #00c853))',
                    color: 'var(--mh-on-accent, #000)',
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </PortalOverlay>
      )}
    </>
  );
};

export const ExpandableCard: React.FC<{
  title: string;
  short: React.ReactNode;
  full?: React.ReactNode;
  accent?: string;
  icon?: string;
  children?: React.ReactNode;
}> = ({ title, short, full, accent = ACCENT, icon, children }) => {
  const [open, setOpen] = useState(false);
  // Единый fold-стиль кита: обвязка/тайл/заголовок — из training-ui (без копий
  // значений); DOM-структура и тексты раскрытия сохранены.
  const headStyle: React.CSSProperties = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    padding: 0,
    background: 'none',
    border: 'none',
    fontFamily: 'inherit',
    textAlign: 'left',
    cursor: full ? 'pointer' : 'default',
    minHeight: 28,
    minWidth: 0,
  };
  const inner = (
    <>
      {icon && (
        <span aria-hidden style={bbIconTile(accent)}>
          {icon}
        </span>
      )}
      <span
        style={{
          ...bbCardTitle,
          minWidth: 0,
          flex: 1,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </span>
      {full && (
        <span style={{ fontSize: 10, fontWeight: 700, color: accent, flexShrink: 0 }}>
          {open ? '▲ свернуть' : '▼ подробнее'}
        </span>
      )}
    </>
  );
  return (
    <div
      className="pl-expandcard"
      style={{
        ...bbCardChrome(accent),
        padding: 12,
        margin: '6px 0',
        minWidth: 0,
        maxWidth: '100%',
      }}
    >
      {full ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={headStyle}>
          {inner}
        </button>
      ) : (
        <div style={headStyle}>{inner}</div>
      )}
      <div
        style={{
          fontSize: 11,
          color: 'var(--mh-text, #fff)',
          lineHeight: 1.5,
          marginTop: 6,
          overflow: 'hidden',
          wordBreak: 'break-word',
        }}
      >
        {short}
      </div>
      {open && full && (
        <div
          style={{
            fontSize: 11,
            color: 'var(--mh-text, #fff)',
            lineHeight: 1.55,
            marginTop: 8,
            paddingTop: 8,
            borderTop: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}
        >
          {full}
        </div>
      )}
      {children}
    </div>
  );
};

export const MetricCard: React.FC<{
  title: string;
  accent?: string;
  icon?: string;
  children: React.ReactNode;
}> = ({ title, accent = ACCENT, icon, children }) => (
  <div className="pl-metriccard" style={{ ...bbCardChrome(accent), padding: 12, margin: '10px 0 0' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '0 0 8px' }}>
      {icon && (
        <span aria-hidden style={bbIconTile(accent)}>
          {icon}
        </span>
      )}
      <span style={bbCardTitle}>{title}</span>
    </div>
    {children}
  </div>
);

export const SaveButton: React.FC<{
  label?: string;
  savedLabel?: string;
  onSave: () => void;
  disabled?: boolean;
}> = ({ label = '💾 Сохранить', savedLabel = '✓ Сохранено', onSave, disabled }) => {
  const [saved, setSaved] = useState(false);
  return (
    <button
      className="pl-savebtn"
      disabled={disabled}
      onClick={() => {
        onSave();
        setSaved(true);
        setTimeout(() => setSaved(false), 1800);
      }}
      style={{
        flex: 1,
        padding: '12px',
        borderRadius: 10,
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        background: saved
          ? 'linear-gradient(135deg, var(--mh-success, #22c55e), var(--mh-success-deep, #16a34a))'
          : 'linear-gradient(135deg, var(--mh-accent, #00e68a), var(--mh-accent-deep, #00c853))',
        color: 'var(--mh-on-accent, #000)',
        fontWeight: 800,
        fontSize: 12,
        opacity: disabled ? 0.4 : 1,
        transition: 'all 0.2s',
      }}
    >
      {saved ? savedLabel : label}
    </button>
  );
};

// ═══ CalcSection — красивый контейнер-секция для калькуляторов ═══
export const CalcSection: React.FC<{
  icon: string;
  title: string;
  desc?: string;
  accent?: string;
  children: React.ReactNode;
  /** Если true — сетка 2 колонки для содержимого */
  grid2?: boolean;
}> = ({ icon, title, desc, accent = ACCENT, children, grid2 }) => (
  <div
    className="pl-calcsection"
    style={{
      background: 'rgba(var(--mh-card-rgb, 24, 24, 27), 0.35)',
      borderRadius: 14,
      border: `1px solid ${mhAlpha(accent, '18')}`,
      overflow: 'hidden',
      marginBottom: 10,
    }}
  >
    <div
      style={{
        padding: '10px 12px 6px',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <span style={{ fontSize: 16 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: accent }}>{title}</div>
        {desc && (
          <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginTop: 1, lineHeight: 1.3 }}>{desc}</div>
        )}
      </div>
    </div>
    <div
      style={{
        padding: grid2 ? 8 : '6px 10px 10px',
        display: grid2 ? 'grid' : 'flex',
        flexDirection: grid2 ? undefined : 'column',
        gridTemplateColumns: grid2 ? '1fr 1fr' : undefined,
        gap: 8,
      }}
    >
      {children}
    </div>
  </div>
);

// ═══ PopupToggle — переключатель on/off в виде красивой кнопки-карточки ═══
export const PopupToggle: React.FC<{
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  icon?: string;
}> = ({ label, value, onChange, icon }) => (
  <button
    className="pl-popuptoggle"
    onClick={() => onChange(!value)}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '10px 12px',
      borderRadius: 10,
      cursor: 'pointer',
      background: value
        ? 'rgba(var(--mh-accent-rgb, 0, 230, 138), 0.10)'
        : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
      border: value
        ? '1px solid rgba(var(--mh-accent-rgb, 0, 230, 138), 0.35)'
        : '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
      color: value ? ACCENT : 'var(--mh-text, #fff)',
      fontSize: 11,
      fontWeight: 700,
      width: '100%',
      textAlign: 'left' as const,
    }}
  >
    {icon && <span style={{ fontSize: 14 }}>{icon}</span>}
    <span style={{ flex: 1 }}>{label}</span>
    <span
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: value ? ACCENT : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
        color: value ? 'var(--mh-on-accent, #000)' : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.3)',
        fontSize: 9,
        fontWeight: 800,
        transition: 'all 0.15s',
      }}
    >
      {value ? '✓' : '✕'}
    </span>
  </button>
);

// ═══ CalcResult — блок результата расчёта ═══
export const CalcResult: React.FC<{
  label: string;
  value: string;
  accent?: string;
  hint?: string;
}> = ({ label, value, accent = ACCENT, hint }) => (
  <div
    className="pl-calcresult"
    style={{
      padding: '14px 16px',
      borderRadius: 12,
      textAlign: 'center',
      background: `${mhAlpha(accent, '0d')}`,
      border: `1px solid ${mhAlpha(accent, '22')}`,
      marginBottom: 10,
    }}
  >
    <div
      style={{
        fontSize: 10,
        fontWeight: 700,
        color: 'var(--mh-text, #fff)',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 4,
      }}
    >
      {label}
    </div>
    <div style={{ fontSize: 22, fontWeight: 800, color: accent }}>{value}</div>
    {hint && <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginTop: 2, lineHeight: 1.3 }}>{hint}</div>}
  </div>
);

// ═══ PopupExerciseList — управление списком упражнений (карточка-кнопка → попап) ═══
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';

export const PopupExerciseList: React.FC<{
  label: string;
  ids: string[];
  onChange: (ids: string[]) => void;
  accent?: string;
  placeholder?: string;
}> = ({ label, ids, onChange, accent = ACCENT, placeholder = 'Поиск упражнения…' }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const isFilled = ids.length > 0;
  const nameOf = (id: string): string => {
    const idLow = String(id || '').toLowerCase();
    const e = Array.isArray(EXERCISE_CATALOG)
      ? EXERCISE_CATALOG.find(
          (x) => String(x.id || '').toLowerCase() === idLow || String(x.name || '').toLowerCase() === idLow,
        )
      : (EXERCISE_CATALOG as any)[id] || (EXERCISE_CATALOG as any)[id.toUpperCase()];
    return e?.name || id;
  };
  const results = (() => {
    const ql = q.trim().toLowerCase();
    const all = Object.values(EXERCISE_CATALOG as any) as any[];
    return all
      .filter(
        (e) =>
          !ids.includes(e.id) &&
          (!ql || (e.name || '').toLowerCase().includes(ql) || (e.id || '').toLowerCase().includes(ql)),
      )
      .slice(0, 40);
  })();
  const remove = (id: string) => onChange(ids.filter((x) => x !== id));
  const add = (id: string) => {
    if (!ids.includes(id)) onChange([...ids, id]);
    setQ('');
  };
  return (
    <>
      <button
        className="pl-exerciselist"
        onClick={() => {
          setQ('');
          setOpen(true);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          padding: '12px 14px',
          borderRadius: 14,
          cursor: 'pointer',
          textAlign: 'left',
          background: 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.04)',
          border: `1px solid ${mhAlpha(accent, '33')}`,
          borderLeft: `3px solid ${accent}`,
          color: 'var(--mh-text, #fff)',
          transition: 'all 0.15s',
          boxShadow: '0 1px 2px rgba(var(--mh-black-rgb, 0, 0, 0), 0.2)',
        }}
        onMouseDown={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(0.98)';
        }}
        onMouseUp={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
        }}
      >
        <span style={{ fontSize: 18, flexShrink: 0 }}>⭐</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 10,
              color: 'var(--mh-text, #fff)',
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
            }}
          >
            {label}
          </div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: isFilled ? accent : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.35)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {isFilled ? `${ids.length} выбрано` : 'Не выбрано'}
          </div>
        </div>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            flexShrink: 0,
            background: isFilled ? accent : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.15)',
          }}
        />
      </button>
      {open && (
        <div className="pl-popupoverlay" onClick={() => setOpen(false)} style={overlay}>
          <div onClick={(e) => e.stopPropagation()} style={sheet()}>
            <div style={topBar} />
            <div style={sheetBody}>
              <div style={titleStyle}>{label}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10, minHeight: 4 }}>
                {ids.length === 0 && (
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    Список пуст — добавьте упражнения ниже
                  </div>
                )}
                {ids.map((id) => (
                  <span
                    key={id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: `${mhAlpha(accent, '1f')}`,
                      border: `1px solid ${mhAlpha(accent, '4d')}`,
                      fontSize: 11,
                      color: accent,
                      fontWeight: 600,
                    }}
                  >
                    {nameOf(id)}
                    <button
                      onClick={() => remove(id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: accent,
                        cursor: 'pointer',
                        fontSize: 12,
                        lineHeight: 1,
                        padding: 0,
                      }}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
              <input
                type="text"
                value={q}
                placeholder={placeholder}
                onChange={(e) => setQ(e.target.value)}
                autoFocus
                style={{
                  width: '100%',
                  padding: '12px',
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                  background: 'var(--mh-input-bg, rgba(0, 0, 0, 0.3))',
                  color: 'var(--mh-text, #fff)',
                  fontSize: 14,
                  boxSizing: 'border-box',
                  marginBottom: 10,
                }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {results.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => add(e.id)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: 600,
                      background: 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
                      border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
                      color: 'var(--mh-text, #fff)',
                    }}
                  >
                    <span>{e.name}</span>
                    <span style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>+ добавить</span>
                  </button>
                ))}
                {results.length === 0 && q.trim() && (
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', textAlign: 'center' }}>
                    Ничего не найдено
                  </div>
                )}
              </div>
              <button
                onClick={() => setOpen(false)}
                style={{
                  width: '100%',
                  marginTop: 12,
                  padding: '10px',
                  borderRadius: 8,
                  border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                  background: 'transparent',
                  color: 'var(--mh-text, #fff)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * PopupMultiSelect — мульти-выбор с галочками (автор/тип/уровень) в попапе.
 * По умолчанию выбрано «всё» (пустой список selected = все). Кнопка «Все/Сброс».
 */
export const PopupMultiSelect: React.FC<{
  label: string;
  options: { id: string; label: string; count?: number }[];
  selected: string[]; // [] = все
  hint?: string;
  onChange: (sel: string[]) => void;
}> = ({ label, options, selected, hint, onChange }) => {
  const [open, setOpen] = useState(false);
  const allSelected = selected.length === 0 || selected.length === options.length;
  const display = allSelected
    ? 'Все'
    : selected.length === 1
      ? (options.find((o) => o.id === selected[0])?.label ?? 'Все')
      : `Выбрано: ${selected.length}`;
  const toggle = (id: string) => {
    if (selected.includes(id)) {
      const next = selected.filter((x) => x !== id);
      onChange(next.length === 0 ? [] : next);
    } else {
      onChange([...selected, id]);
    }
  };
  const setAll = (v: boolean) => onChange(v ? [] : options.map((o) => o.id));
  return (
    <>
      <button onClick={() => setOpen(true)} style={cardBtnStyle(!allSelected)}>
        <div
          style={{
            fontSize: 11,
            color: 'var(--mh-text, #fff)',
            fontWeight: 600,
            marginBottom: 2,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontSize: 12,
            color: !allSelected ? ACCENT : 'var(--mh-text, #fff)',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {display}
        </div>
      </button>
      {open && (
        <PortalOverlay onClose={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} style={sheet(420)}>
            <div style={topBar} />
            <div style={sheetBody}>
              <div style={titleStyle}>{label}</div>
              {hint && (
                <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <button
                  onClick={() => setAll(true)}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    border: '1px solid rgba(var(--mh-accent-rgb, 0, 230, 138), 0.3)',
                    background: allSelected
                      ? 'rgba(var(--mh-accent-rgb, 0, 230, 138), 0.14)'
                      : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
                    color: ACCENT,
                  }}
                >
                  ✓ Все
                </button>
                <button
                  onClick={() => setAll(false)}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    border: '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.1)',
                    background: 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Сброс
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {options.map((o) => {
                  const isSel = selected.includes(o.id);
                  return (
                    <button
                      key={o.id}
                      onClick={() => toggle(o.id)}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: 10,
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 11,
                        fontWeight: isSel ? 700 : 400,
                        background: isSel
                          ? 'rgba(var(--mh-accent-rgb, 0, 230, 138), 0.12)'
                          : 'rgba(var(--mh-text-rgb, 255, 255, 255), 0.03)',
                        border: isSel
                          ? '1px solid rgba(var(--mh-accent-rgb, 0, 230, 138), 0.3)'
                          : '1px solid rgba(var(--mh-text-rgb, 255, 255, 255), 0.06)',
                        color: isSel ? ACCENT : 'var(--mh-text, #fff)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{o.label}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {o.count != null && (
                            <span style={{ fontSize: 9, color: 'var(--mh-text, #fff)' }}>{o.count}</span>
                          )}
                          {isSel && (
                            <span
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: 8,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: ACCENT,
                                color: 'var(--mh-on-accent, #000)',
                                fontSize: 9,
                                fontWeight: 800,
                              }}
                            >
                              ✓
                            </span>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setOpen(false)}
                style={{
                  width: '100%',
                  marginTop: 12,
                  padding: '10px',
                  borderRadius: 8,
                  border: 'none',
                  cursor: 'pointer',
                  background: 'linear-gradient(135deg, var(--mh-accent, #00e68a), var(--mh-accent-deep, #00c853))',
                  color: 'var(--mh-on-accent, #000)',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                Готово
              </button>
            </div>
          </div>
        </PortalOverlay>
      )}
    </>
  );
};

export default {
  PopupNumber,
  PopupSelect,
  PopupText,
  ExpandableCard,
  MetricCard,
  SaveButton,
  CalcSection,
  PopupToggle,
  CalcResult,
};
