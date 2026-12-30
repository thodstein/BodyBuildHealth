/**
 * TrainingPopups.tsx — переиспользуемые попап-компоненты для тренировочного блока.
 * Единый стиль: тёмная карточка-кнопка + открывающийся попап с зелёным акцентом.
 * Экспортирует: PopupNumber, PopupSelect, ExpandableCard, MetricCard, SaveButton.
 */
import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { bbCardChrome, bbCardTitle, bbIconTile } from '../TrainingScreen_parts/training-ui';
import { mhAlpha } from '../Shared/metabolic-palette';

const ACCENT = 'var(--accent, #00e68a)';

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
  background: 'var(--overlay-bg, rgba(6, 8, 12, 0.82))',
  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
};
const sheet = (maxW = 360): React.CSSProperties => ({
  width: '88%',
  maxWidth: maxW,
  maxHeight: '78vh',
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  color: 'var(--text, #f8fafc)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  overflow: 'hidden',
});
const topBar: React.CSSProperties = {
  height: 3,
  background: 'var(--accent, #00e68a)',
};
const sheetBody: React.CSSProperties = { padding: '14px 16px', maxHeight: 'calc(78vh - 3px)', overflowY: 'auto' };
const titleStyle: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: ACCENT, marginBottom: 10 };

export const cardBtnStyle = (active: boolean): React.CSSProperties => ({
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 700,
  textAlign: 'left' as const,
  boxSizing: 'border-box' as const,
  background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
  border: active
    ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: active ? ACCENT : 'var(--text, #f8fafc)',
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
        style={{ ...cardBtnStyle(filled), minHeight: 44 }}
      >
        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted, rgba(248,250,252,0.58))',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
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
            color: filled ? ACCENT : 'var(--text, #f8fafc)',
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
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.4 }}>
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
                  minHeight: 48,
                  padding: '12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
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
                    minHeight: 44,
                    padding: '10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'transparent',
                    color: 'var(--text, #f8fafc)',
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
                    minHeight: 44,
                    padding: '10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: 'none',
                    cursor: 'pointer',
                    background: 'var(--accent, #00e68a)',
                    color: 'var(--accent-contrast, #06281c)',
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
      <button
        className="pl-popupselect"
        onClick={() => setOpen(true)}
        style={{ ...cardBtnStyle(!!value), minHeight: 44 }}
      >
        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted, rgba(248,250,252,0.58))',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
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
            color: value ? ACCENT : 'var(--text, #f8fafc)',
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
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.4 }}>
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
                      minHeight: 44,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: value === o.id ? 700 : 400,
                      background:
                        value === o.id ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      border:
                        value === o.id
                          ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                          : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: value === o.id ? ACCENT : 'var(--text, #f8fafc)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>{o.label}</span>
                      {value === o.id && <span style={{ fontSize: 10 }}>✓</span>}
                    </div>
                    {o.desc && (
                      <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 2, lineHeight: 1.4 }}>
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
                  minHeight: 44,
                  padding: '10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'transparent',
                  color: 'var(--text, #f8fafc)',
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
      <button onClick={() => setOpen(true)} style={{ ...cardBtnStyle(!!value), minHeight: 44 }}>
        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted, rgba(248,250,252,0.58))',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
            marginBottom: 2,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {label}
          {isSuggested && value && suggestedIds!.has(value) && (
            <span style={{ color: 'var(--warning, #ffa502)', marginLeft: 4 }}>★</span>
          )}
        </div>
        <div
          style={{
            fontSize: 12,
            color: value ? ACCENT : 'var(--text, #f8fafc)',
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
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              {isSuggested && suggestionReason && (
                <div
                  style={{
                    fontSize: 10,
                    color: 'var(--warning, #ffa502)',
                    marginBottom: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                    border: '1px solid var(--warning, #ffa502)',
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
                        minHeight: 44,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 11,
                        fontWeight: isSelected ? 700 : isSug ? 600 : 400,
                        background: isSelected
                          ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                          : isSug
                            ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                            : 'var(--text-faint, rgba(248,250,252,0.48))',
                        border: isSelected
                          ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                          : isSug
                            ? '1px solid var(--warning, #ffa502)'
                            : '1px solid var(--text-faint, rgba(248,250,252,0.48))',
                        color: isSelected ? ACCENT : isSug ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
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
                        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2, lineHeight: 1.4 }}>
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
                  minHeight: 44,
                  padding: '10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'transparent',
                  color: 'var(--text, #f8fafc)',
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
        style={{
          ...(compact
            ? {
                padding: '5px 10px',
                borderRadius: 7,
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
              }
            : cardBtnStyle(!!value)),
          minHeight: 44,
        }}
      >
        {compact ? (
          label
        ) : (
          <>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-muted, rgba(248,250,252,0.58))',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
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
                color: value ? ACCENT : 'var(--text, #f8fafc)',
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
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.4 }}>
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
                  minHeight: 48,
                  padding: '12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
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
                    minHeight: 44,
                    padding: '10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'transparent',
                    color: 'var(--text, #f8fafc)',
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
                    minHeight: 44,
                    padding: '10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: 'none',
                    cursor: 'pointer',
                    background: 'var(--accent, #00e68a)',
                    color: 'var(--accent-contrast, #06281c)',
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
    minHeight: 44,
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
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          style={{ ...headStyle, minHeight: 44 }}
        >
          {inner}
        </button>
      ) : (
        <div style={headStyle}>{inner}</div>
      )}
      <div
        style={{
          fontSize: 11,
          color: 'var(--text, #f8fafc)',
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
            color: 'var(--text, #f8fafc)',
            lineHeight: 1.55,
            marginTop: 8,
            paddingTop: 8,
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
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
        minHeight: 44,
        flex: 1,
        padding: '12px',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        background: saved
          ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
          : 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
        color: 'var(--accent-contrast, #06281c)',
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
      background: 'var(--surface-2, #181d26)',
      borderRadius: 'var(--ath-radius, 14px)',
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
          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 1, lineHeight: 1.3 }}>{desc}</div>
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
      minHeight: 44,
      borderRadius: 'var(--ath-radius-sm, 10px)',
      cursor: 'pointer',
      background: value ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
      border: value
        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      color: value ? ACCENT : 'var(--text, #f8fafc)',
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
        borderRadius: 'var(--ath-radius-sm, 10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: value ? ACCENT : 'var(--text-faint, rgba(248,250,252,0.48))',
        color: value ? 'var(--accent-contrast, #06281c)' : 'var(--text-faint, rgba(248,250,252,0.48))',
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
      borderRadius: 'var(--ath-radius, 14px)',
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
        color: 'var(--text, #f8fafc)',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 4,
      }}
    >
      {label}
    </div>
    <div style={{ fontSize: 22, fontWeight: 800, color: accent }}>{value}</div>
    {hint && <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2, lineHeight: 1.3 }}>{hint}</div>}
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
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          padding: '12px 14px',
          borderRadius: 'var(--ath-radius, 14px)',
          cursor: 'pointer',
          textAlign: 'left',
          background: 'var(--surface-2, #181d26)',
          border: `1px solid ${mhAlpha(accent, '33')}`,
          borderLeft: `3px solid ${accent}`,
          color: 'var(--text, #f8fafc)',
          transition: 'all 0.15s',
          boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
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
              color: 'var(--text, #f8fafc)',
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
              color: isFilled ? accent : 'var(--text-faint, rgba(248,250,252,0.48))',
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
            background: isFilled ? accent : 'var(--text-faint, rgba(248,250,252,0.48))',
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
                  <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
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
                        minHeight: 44,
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
                  minHeight: 48,
                  padding: '12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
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
                      minHeight: 44,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: 600,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    <span>{e.name}</span>
                    <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>+ добавить</span>
                  </button>
                ))}
                {results.length === 0 && q.trim() && (
                  <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', textAlign: 'center' }}>
                    Ничего не найдено
                  </div>
                )}
              </div>
              <button
                onClick={() => setOpen(false)}
                style={{
                  width: '100%',
                  marginTop: 12,
                  minHeight: 44,
                  padding: '10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'transparent',
                  color: 'var(--text, #f8fafc)',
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
      <button onClick={() => setOpen(true)} style={{ ...cardBtnStyle(!allSelected), minHeight: 44 }}>
        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted, rgba(248,250,252,0.58))',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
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
            color: !allSelected ? ACCENT : 'var(--text, #f8fafc)',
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
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.4 }}>
                  {hint}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <button
                  onClick={() => setAll(true)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '8px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                    background: allSelected ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    color: ACCENT,
                  }}
                >
                  ✓ Все
                </button>
                <button
                  onClick={() => setAll(false)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '8px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--text, #f8fafc)',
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
                        minHeight: 44,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 11,
                        fontWeight: isSel ? 700 : 400,
                        background: isSel ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                        border: isSel
                          ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                          : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: isSel ? ACCENT : 'var(--text, #f8fafc)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{o.label}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {o.count != null && (
                            <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>{o.count}</span>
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
                                color: 'var(--accent-contrast, #06281c)',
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
                  minHeight: 44,
                  padding: '10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: 'none',
                  cursor: 'pointer',
                  background: 'var(--accent, #00e68a)',
                  color: 'var(--accent-contrast, #06281c)',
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
