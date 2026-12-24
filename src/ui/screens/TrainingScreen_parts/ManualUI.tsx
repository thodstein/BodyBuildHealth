/**
 * ManualUI.tsx — единый UI-слой ручного конструктора (Athletic Precision, плоские поверхности).
 * Все вкладки конструктора используют эти токены/компоненты для единого оформления.
 */
import React, { useState } from 'react';

// ─── Токены Athletic Precision (CSS vars с фолбэками; без стекла/blur/neon) ───
export const ACCENT = 'var(--accent, #00e68a)';
export const ACCENT_SOFT = 'var(--accent-soft, rgba(0,230,138,0.14))';
export const ACCENT_BORDER = 'var(--accent-line, rgba(0,230,138,0.45))';
export const ACCENT_LINE = ACCENT_BORDER;
export const DIM = 'var(--text-dim, rgba(248,250,252,0.68))';
export const DIM_STRONG = 'var(--text, #f8fafc)';
export const SMALL: React.CSSProperties = { color: DIM, fontSize: 12, lineHeight: 1.45 };
export const GLASS_BG = 'var(--surface-1, #12161d)';
export const GLASS_BORDER = 'var(--border-subtle, rgba(255,255,255,0.08))';

const SURFACE_1 = 'var(--surface-1, #12161d)';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const SURFACE_3 = 'var(--surface-3, #202733)';
const SURFACE_SUBTLE = 'var(--surface-subtle, rgba(255,255,255,0.045))';
const BORDER_SUBTLE = 'var(--border-subtle, rgba(255,255,255,0.08))';
const BORDER_STRONG = 'var(--border-strong, rgba(255,255,255,0.16))';
const TEXT = 'var(--text, #f8fafc)';
const TEXT_DIM = 'var(--text-dim, rgba(248,250,252,0.68))';
const TEXT_MUTED = 'var(--text-muted, rgba(248,250,252,0.58))';
const RADIUS = 'var(--ath-radius, 14px)';
const RADIUS_SM = 'var(--ath-radius-sm, 10px)';
const SHADOW_CARD = 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))';

export const CARD: React.CSSProperties = {
  background: SURFACE_1,
  border: `1px solid ${BORDER_SUBTLE}`,
  borderRadius: RADIUS,
  padding: 14,
  margin: '8px 0',
  boxShadow: SHADOW_CARD,
  backdropFilter: 'none',
  WebkitBackdropFilter: 'none',
};

// ── Иерархия: неделя > день > упражнение — 3 уровня для конструктивности
export const WEEK_CARD: React.CSSProperties = {
  background: SURFACE_1,
  border: `1px solid ${BORDER_SUBTLE}`,
  borderRadius: RADIUS,
  padding: 14,
  margin: '8px 0',
  boxShadow: SHADOW_CARD,
  backdropFilter: 'none',
  WebkitBackdropFilter: 'none',
};
export const DAY_CARD: React.CSSProperties = {
  background: SURFACE_2,
  border: `1px solid ${BORDER_SUBTLE}`,
  borderRadius: RADIUS_SM,
  boxShadow: 'none',
};
export const EXERCISE_ROW: React.CSSProperties = {
  background: SURFACE_2,
  border: `1px solid ${BORDER_SUBTLE}`,
  borderRadius: RADIUS_SM,
};

export const CARD_ACCENT: React.CSSProperties = {
  ...CARD,
  borderColor: ACCENT_BORDER,
  borderLeft: `3px solid ${ACCENT}`,
  background: SURFACE_1,
  boxShadow: SHADOW_CARD,
};

export const CARD_SOFT: React.CSSProperties = {
  ...CARD,
  background: SURFACE_2,
  boxShadow: 'none',
};

export const CARD_INFO: React.CSSProperties = {
  ...CARD,
  borderLeft: '3px solid var(--info, #38bdf8)',
  background: SURFACE_1,
};

export const ROW: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
export const ROW_TIGHT: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' };
export const LABEL: React.CSSProperties = {
  fontSize: 11,
  color: TEXT_MUTED,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  lineHeight: 1.25,
};
export const LABEL_SM: React.CSSProperties = {
  fontSize: 11,
  color: TEXT_MUTED,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  lineHeight: 1.25,
};
export const HINT: React.CSSProperties = {
  fontSize: 12,
  color: TEXT_DIM,
  lineHeight: 1.5,
  maxWidth: '100%',
  overflowWrap: 'anywhere',
};
export const HINT_SM: React.CSSProperties = {
  fontSize: 11,
  color: TEXT_MUTED,
  lineHeight: 1.45,
  maxWidth: '100%',
  overflowWrap: 'anywhere',
};

/** Одна строка с обрезкой: длинный заголовок не превращается в «стену текста» на 411px.
 *  Полный текст остаётся в title/aria-label — ничего не теряется. */
export const ONE_LINE: React.CSSProperties = {
  minWidth: 0,
  maxWidth: '100%',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};

/** Многострочная обрезка через -webkit-line-clamp (WebView её рисует, jsdom — нет). */
export function clampLines(lines: number): React.CSSProperties {
  return {
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    maxWidth: '100%',
    overflowWrap: 'anywhere',
  };
}

const CTRL_RADIUS = RADIUS_SM;
export const BTN: React.CSSProperties = {
  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
  color: 'var(--accent-contrast, #06281c)',
  border: '1px solid transparent',
  borderRadius: CTRL_RADIUS,
  padding: '10px 14px',
  fontWeight: 800,
  fontSize: 13,
  minHeight: 44,
  cursor: 'pointer',
  boxShadow: 'none',
};
export const BTN_GHOST: React.CSSProperties = {
  ...BTN,
  background: 'transparent',
  color: ACCENT,
  border: `1px solid ${ACCENT_BORDER}`,
  boxShadow: 'none',
};
export const BTN_PRIMARY: React.CSSProperties = { ...BTN };
export const BTN_DANGER: React.CSSProperties = {
  ...BTN,
  background: 'var(--danger-soft, rgba(255,71,87,0.14))',
  border: '1px solid rgba(255,71,87,0.4)',
  color: 'var(--danger, #ff4757)',
};
export const BTN_SMALL: React.CSSProperties = {
  ...BTN,
  minHeight: 44,
  padding: '8px 12px',
  fontSize: 12,
  borderRadius: RADIUS_SM,
};
export const BTN_XS: React.CSSProperties = {
  ...BTN,
  minHeight: 44,
  padding: '6px 10px',
  fontSize: 11,
  borderRadius: RADIUS_SM,
};
export const IN: React.CSSProperties = {
  background: SURFACE_2,
  color: TEXT,
  border: `1px solid ${BORDER_SUBTLE}`,
  borderRadius: RADIUS_SM,
  padding: '12px 12px',
  fontSize: 14,
  outline: 'none',
  boxSizing: 'border-box',
  minHeight: 48,
};
export const STEP_PILL = (active: boolean): React.CSSProperties => ({
  padding: '8px 12px',
  borderRadius: RADIUS_SM,
  fontSize: 12,
  minHeight: 44,
  fontWeight: active ? 800 : 600,
  cursor: 'pointer',
  border: active ? `1px solid ${ACCENT_BORDER}` : `1px solid ${BORDER_SUBTLE}`,
  background: active ? ACCENT_SOFT : SURFACE_2,
  color: active ? ACCENT : TEXT_DIM,
  flexShrink: 0,
  boxShadow: 'none',
  backdropFilter: 'none',
  WebkitBackdropFilter: 'none',
  transition: 'background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease',
});

export const CHIP: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: RADIUS_SM,
  fontSize: 12,
  fontWeight: 650,
  cursor: 'pointer',
  border: `1px solid ${BORDER_SUBTLE}`,
  background: SURFACE_2,
  color: TEXT_DIM,
  whiteSpace: 'nowrap',
  minHeight: 44,
  transition: 'background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease',
};
export const CHIP_ACTIVE: React.CSSProperties = {
  ...CHIP,
  border: `1px solid ${ACCENT_BORDER}`,
  background: ACCENT_SOFT,
  color: ACCENT,
  boxShadow: 'none',
};

export const DIR_COLOR: Record<string, string> = { bb: '#00e68a', pl: '#a78bfa', hybrid: '#3b82f6' };
export const DIR_BG: Record<string, string> = {
  bb: 'var(--accent-soft, rgba(0,230,138,0.14))',
  pl: 'rgba(167,139,250,0.14)',
  hybrid: 'var(--info-soft, rgba(59,130,246,0.14))',
};

export const PHASE_COLOR: Record<string, string> = {
  accumulation: 'var(--success, #22c55e)',
  intensification: 'var(--warning, #f59e0b)',
  deload: 'var(--danger, #ef4444)',
  peaking: 'var(--accent-purple, #a78bfa)',
};
export const PHASE_BG: Record<string, string> = {
  accumulation: 'var(--ok-soft, rgba(34,197,94,0.14))',
  intensification: 'var(--warn-soft, rgba(245,158,11,0.14))',
  deload: 'var(--danger-soft, rgba(239,68,68,0.14))',
  peaking: 'rgba(167,139,250,0.14)',
};

/** Плоская панель-уведомление с цветной левой кромкой (совместима с training-ui panelStyle). */
export function panelStyle(color: string, bgAlpha = 0.06, borderAlpha = 0.22): React.CSSProperties {
  const hex = color.startsWith('#') ? color.slice(1) : '00e68a';
  const bg = `${hex}${Math.round(bgAlpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
  const bd = `${hex}${Math.round(borderAlpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
  return {
    marginTop: 10,
    padding: 14,
    borderRadius: RADIUS,
    background: SURFACE_1,
    border: `1px solid ${BORDER_SUBTLE}`,
    borderLeft: `3px solid ${color}`,
    boxShadow: 'none',
    transition: 'border-color 0.16s ease, background-color 0.16s ease',
  };
}

// ─── Компоненты ───

export const Badge: React.FC<{ color?: string; bg?: string; border?: string; children: React.ReactNode }> = ({
  color = TEXT,
  bg = SURFACE_SUBTLE,
  border = BORDER_SUBTLE,
  children,
}) => (
  <span
    style={{
      fontSize: 11,
      fontWeight: 750,
      color,
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: 20,
      padding: '3px 10px',
      whiteSpace: 'nowrap',
      maxWidth: '100%',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      fontVariantNumeric: 'tabular-nums',
    }}
  >
    {children}
  </span>
);

export const ProgressBar: React.FC<{ value: number; max?: number; color?: string; height?: number }> = ({
  value,
  max = 100,
  color = ACCENT,
  height = 6,
}) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div style={{ height, borderRadius: height / 2, background: SURFACE_3, overflow: 'hidden' }}>
      <div
        style={{
          height,
          borderRadius: height / 2,
          width: pct + '%',
          background: color,
          transition: 'width 0.35s ease',
          boxShadow: 'none',
        }}
      />
    </div>
  );
};

export const Divider: React.FC = () => <div style={{ height: 1, background: BORDER_SUBTLE, margin: '2px 0' }} />;

export const InfoBanner: React.FC<{ tone?: 'ok' | 'warn' | 'info' | 'accent'; children: React.ReactNode }> = ({
  tone = 'info',
  children,
}) => {
  const palette =
    tone === 'warn'
      ? {
          color: 'var(--warning, #ffa502)',
          bg: 'var(--warn-soft, rgba(255,165,2,0.14))',
          border: 'rgba(255,165,2,0.4)',
        }
      : tone === 'ok'
        ? {
            color: 'var(--success, #22c55e)',
            bg: 'var(--ok-soft, rgba(46,213,115,0.14))',
            border: 'rgba(46,213,115,0.4)',
          }
        : tone === 'accent'
          ? { color: ACCENT, bg: ACCENT_SOFT, border: ACCENT_BORDER }
          : {
              color: 'var(--info, #38bdf8)',
              bg: 'var(--info-soft, rgba(56,189,248,0.14))',
              border: 'rgba(56,189,248,0.4)',
            };
  return (
    <div
      role="status"
      style={{
        fontSize: 11,
        color: palette.color,
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        borderRadius: RADIUS_SM,
        padding: '8px 10px',
        lineHeight: 1.5,
        maxWidth: '100%',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </div>
  );
};

export const SectionCard: React.FC<{
  id?: string;
  title?: React.ReactNode;
  right?: React.ReactNode;
  accent?: boolean;
  hint?: string;
  children: React.ReactNode;
}> = ({ id, title, right, accent, hint, children }) => (
  <div style={{ ...(accent ? CARD_ACCENT : CARD), minWidth: 0, maxWidth: '100%' }} id={id}>
    {title != null && (
      <div style={ROW}>
        <span
          style={{
            fontSize: 13,
            fontWeight: 850,
            color: TEXT,
            letterSpacing: 0.1,
            minWidth: 0,
            maxWidth: '100%',
            overflowWrap: 'anywhere',
          }}
        >
          {title}
        </span>
        <span style={{ flex: 1 }} />
        {right}
      </div>
    )}
    {children}
    {hint && <div style={HINT}>{hint}</div>}
  </div>
);

export const GroupHeading: React.FC<{ icon: string; text: string; desc?: string }> = ({ icon, text, desc }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 3,
      paddingTop: 6,
      borderLeft: `3px solid ${ACCENT}`,
      paddingLeft: 10,
      borderRadius: 4,
      background: 'transparent',
    }}
  >
    <span style={{ fontSize: 13, fontWeight: 850, color: ACCENT, letterSpacing: 0.1 }}>
      {icon} {text}
    </span>
    {desc && <span style={HINT_SM}>{desc}</span>}
  </div>
);

export const EmptyState: React.FC<{ icon: string; title: string; desc?: string; action?: React.ReactNode }> = ({
  icon,
  title,
  desc,
  action,
}) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 8,
      padding: '20px 12px',
      textAlign: 'center',
    }}
  >
    <div style={{ fontSize: 28 }}>{icon}</div>
    <div style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>{title}</div>
    {desc && (
      <div
        style={{
          fontSize: 11,
          color: TEXT_DIM,
          maxWidth: '100%',
          lineHeight: 1.5,
          overflowWrap: 'anywhere',
          ...clampLines(4),
        }}
      >
        {desc}
      </div>
    )}
    {action}
  </div>
);

export const StatTile: React.FC<{ label: string; value: string; color?: string; sub?: string }> = ({
  label,
  value,
  color = TEXT,
  sub,
}) => (
  <div
    style={{
      flex: '1 1 96px',
      padding: '10px 12px',
      borderRadius: RADIUS_SM,
      background: SURFACE_2,
      border: `1px solid ${BORDER_SUBTLE}`,
      display: 'flex',
      flexDirection: 'column',
      gap: 3,
      boxShadow: 'none',
    }}
  >
    <span
      style={{
        fontSize: 11,
        color: TEXT_MUTED,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        fontWeight: 700,
        ...ONE_LINE,
      }}
    >
      {label}
    </span>
    <span
      style={{ fontSize: 18, fontWeight: 800, color, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', ...ONE_LINE }}
    >
      {value}
    </span>
    {sub && (
      <span title={sub} style={{ fontSize: 11, color: TEXT_MUTED, ...clampLines(2) }}>
        {sub}
      </span>
    )}
  </div>
);

/** Чип шапки: бейдж или кнопка («✋ Единый конструктор» раскрывает текст по клику). */
export type ManualHeaderChip = {
  label: string;
  color?: string;
  /** Полный текст для обрезанной подписи на узком экране. */
  title?: string;
  onClick?: () => void;
  ariaLabel?: string;
  /** Раскрыто ли то, чем управляет чип (aria-expanded). */
  active?: boolean;
};

/** Шапка конструктора — акцент-карточка: заголовок одной строкой с обрезкой,
 *  subtitle одной строкой (line-clamp), «?» раскрывает полный текст.
 *  Раньше на 411px шапка занимала ~200px: заголовок в 2 строки + subtitle в 3. */
export const ManualHeader: React.FC<{
  title: string;
  subtitle?: string;
  chips?: ManualHeaderChip[];
  progress?: { current: number; total: number; label?: string };
  /** Полное пояснение, которое не должно висеть на экране: открывается по «?». */
  info?: string;
}> = ({ title, subtitle, chips, progress, info }) => {
  const [infoOpen, setInfoOpen] = useState(false);
  const pct = progress ? Math.round((progress.current / Math.max(1, progress.total)) * 100) : 0;
  const expandable = Boolean(info) || Boolean(subtitle && subtitle.length > 64);
  const chipBase: React.CSSProperties = {
    fontSize: 11,
    fontWeight: 700,
    color: TEXT_DIM,
    background: SURFACE_SUBTLE,
    border: `1px solid ${BORDER_SUBTLE}`,
    borderRadius: 20,
    padding: '3px 8px',
    whiteSpace: 'nowrap',
    flexShrink: 0,
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  };
  return (
    <div
      className="manual-head"
      style={{ ...CARD_ACCENT, padding: '10px 12px', gap: 6, display: 'flex', flexDirection: 'column', minWidth: 0 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span
          className="manual-head-title"
          data-manual-head-title
          title={title}
          style={{
            fontSize: 15,
            fontWeight: 800,
            color: TEXT,
            letterSpacing: -0.3,
            lineHeight: 1.2,
            flex: '1 1 auto',
            ...ONE_LINE,
          }}
        >
          {title}
        </span>
        {expandable && (
          <button
            type="button"
            className="manual-head-more"
            aria-expanded={infoOpen}
            aria-label={infoOpen ? 'Скрыть пояснение' : 'Показать пояснение'}
            title={infoOpen ? 'Скрыть пояснение' : 'Полное описание экрана'}
            onClick={() => setInfoOpen((v) => !v)}
            style={{
              flexShrink: 0,
              width: 32,
              height: 32,
              minWidth: 32,
              minHeight: 32,
              padding: 0,
              borderRadius: 999,
              border: `1px solid ${ACCENT_BORDER}`,
              background: ACCENT_SOFT,
              color: ACCENT,
              fontWeight: 800,
              fontSize: 13,
              lineHeight: 1,
              cursor: 'pointer',
            }}
          >
            {infoOpen ? '×' : '?'}
          </button>
        )}
      </div>
      {subtitle && (
        <div
          className="manual-head-sub"
          data-manual-head-sub
          title={subtitle}
          style={{
            fontSize: 11,
            color: TEXT_DIM,
            lineHeight: 1.45,
            maxWidth: '100%',
            overflowWrap: 'anywhere',
            ...(infoOpen ? { display: 'block', WebkitLineClamp: 'unset' } : clampLines(1)),
          }}
        >
          {subtitle}
        </div>
      )}
      {infoOpen && info && (
        <div
          className="manual-head-info"
          data-manual-head-info
          style={{
            fontSize: 11,
            color: TEXT_DIM,
            lineHeight: 1.5,
            padding: '7px 10px',
            borderRadius: RADIUS_SM,
            background: ACCENT_SOFT,
            border: `1px solid ${ACCENT_BORDER}`,
            overflowWrap: 'anywhere',
          }}
        >
          {info}
        </div>
      )}
      {(progress || (chips && chips.length > 0)) && (
        <div
          className="manual-head-chips"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minWidth: 0,
            maxWidth: '100%',
            flexWrap: 'nowrap',
            overflowX: 'auto',
            scrollbarWidth: 'none',
            paddingBottom: 1,
          }}
        >
          {progress && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: ACCENT,
                background: ACCENT_SOFT,
                border: `1px solid ${ACCENT_BORDER}`,
                borderRadius: 20,
                padding: '3px 9px',
                letterSpacing: 0.1,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {'Шаг ' + progress.current + ' из ' + progress.total + (progress.label ? ' · ' + progress.label : '')}
            </span>
          )}
          {chips?.map((c, i) =>
            c.onClick ? (
              <button
                key={i}
                type="button"
                className="manual-head-chip"
                data-manual-head-chip={c.label}
                title={c.title ?? c.label}
                aria-label={c.ariaLabel ?? c.label}
                aria-expanded={c.active}
                onClick={c.onClick}
                style={{
                  ...chipBase,
                  cursor: 'pointer',
                  ...(c.active
                    ? { border: `1px solid ${ACCENT_BORDER}`, background: ACCENT_SOFT, color: ACCENT }
                    : null),
                }}
              >
                {c.label}
              </button>
            ) : (
              <span
                key={i}
                className="manual-head-chip"
                title={c.title}
                style={{ ...chipBase, color: c.color ?? TEXT_DIM }}
              >
                {c.label}
              </span>
            ),
          )}
        </div>
      )}
      {progress && (
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          style={{ height: 6, borderRadius: 3, background: SURFACE_3, overflow: 'hidden', marginTop: 2 }}
        >
          <div
            style={{
              height: 6,
              borderRadius: 3,
              width: pct + '%',
              background: 'var(--accent-gradient, linear-gradient(90deg, #00e68a, #00b864))',
              transition: 'width 0.40s cubic-bezier(0.25,0.46,0.45,0.94)',
              boxShadow: 'none',
            }}
          />
        </div>
      )}
    </div>
  );
};

/** Степпер шагов — 3 пилюли выбора. */
export const ManualStepper: React.FC<{
  steps: Array<{ id: string; label: string }>;
  active: string;
  onChange: (id: string) => void;
  disabledIds?: Set<string>;
}> = ({ steps, active, onChange, disabledIds }) => {
  const activeIdx = steps.findIndex((s) => s.id === active);
  const rowRef = React.useRef<HTMLDivElement | null>(null);
  // Активная пилюля — в видимую зону ленты (как usePlannerStepScroll у конструкторов).
  React.useEffect(() => {
    try {
      const row = rowRef.current;
      const btn = row?.querySelector('button[aria-pressed="true"]') as HTMLElement | null;
      if (!row || !btn) return;
      const b = btn.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      if (b.left < r.left - 1 || b.right > r.right + 1) {
        btn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'auto' });
      }
    } catch {
      /* нет DOM (SSR/jsdom) — не критично */
    }
  }, [active]);
  return (
    <div
      ref={rowRef}
      className="manual-stepper"
      style={{
        display: 'flex',
        gap: 6,
        flexWrap: 'nowrap',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        WebkitOverflowScrolling: 'touch' as any,
        minWidth: 0,
      }}
    >
      {steps.map((s, idx) => {
        const isActive = s.id === active;
        const disabled = disabledIds?.has(s.id);
        const isDone = activeIdx >= 0 && idx < activeIdx && !disabled;
        return (
          <button
            key={s.id}
            disabled={!!disabled}
            onClick={() => !disabled && onChange(s.id)}
            aria-pressed={isActive}
            aria-disabled={!!disabled}
            style={{
              ...CHIP,
              flex: '1 0 auto',
              minWidth: 96,
              whiteSpace: 'nowrap',
              justifyContent: 'center',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '8px 12px',
              fontSize: 11,
              ...(isActive
                ? {
                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                    color: 'var(--accent-contrast, #06281c)',
                    border: `1px solid ${ACCENT}`,
                    boxShadow: 'none',
                    fontWeight: 800,
                  }
                : isDone
                  ? { background: ACCENT_SOFT, color: ACCENT, border: `1px solid ${ACCENT_BORDER}`, fontWeight: 700 }
                  : {}),
              ...(disabled ? { opacity: 0.4, cursor: 'not-allowed' } : {}),
            }}
          >
            {isDone ? '✓ ' : isActive ? '● ' : ''}
            {s.label}
          </button>
        );
      })}
    </div>
  );
};

/** Мини полоска объёма MEV/MAV/MRV — для сессии/недели. */
export const VolumeMiniBar: React.FC<{ cur: number; mrv: number; mev: number; label?: string; compact?: boolean }> = ({
  cur,
  mrv,
  mev,
  label,
  compact,
}) => {
  const pct = mrv > 0 ? Math.round((cur / mrv) * 100) : 0;
  const color =
    pct > 100
      ? 'var(--danger, #ef4444)'
      : pct >= 80
        ? 'var(--warning, #f59e0b)'
        : cur < mev
          ? 'var(--info, #3b82f6)'
          : 'var(--success, #22c55e)';
  const status = pct > 100 ? 'перегруз' : cur < mev ? 'недобор' : pct >= 80 ? 'зона' : 'ок';
  if (compact) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
        {label && <span style={{ fontSize: 11, color: TEXT_MUTED, minWidth: 54, fontWeight: 600 }}>{label}</span>}
        <div style={{ flex: 1, height: 6, borderRadius: 3, background: SURFACE_3, overflow: 'hidden', minWidth: 40 }}>
          <div
            style={{
              height: 6,
              width: Math.min(100, pct) + '%',
              background: color,
              borderRadius: 3,
              transition: 'width 0.3s ease',
            }}
          />
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color,
            minWidth: 32,
            textAlign: 'right',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {cur}/{mrv}
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            color,
            background: SURFACE_SUBTLE,
            border: `1px solid ${BORDER_SUBTLE}`,
            borderRadius: 6,
            padding: '1px 5px',
          }}
        >
          {status}
        </span>
      </div>
    );
  }
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 8px',
        borderRadius: RADIUS_SM,
        background: SURFACE_2,
        border: `1px solid ${BORDER_SUBTLE}`,
      }}
    >
      {label && <span style={{ fontSize: 11, color: TEXT, fontWeight: 700, minWidth: 64 }}>{label}</span>}
      <div style={{ flex: 1, height: 7, borderRadius: 4, background: SURFACE_3, overflow: 'hidden' }}>
        <div style={{ height: 7, width: Math.min(100, pct) + '%', background: color, transition: 'width 0.3s ease' }} />
      </div>
      <span style={{ fontSize: 11, fontWeight: 700, color, fontVariantNumeric: 'tabular-nums' }}>
        {cur}/{mrv}с
      </span>
      <span style={{ fontSize: 10, fontWeight: 700, color }}>{status}</span>
    </div>
  );
};

export const ScoreBadge: React.FC<{ score: number; grade: string }> = ({ score, grade }) => {
  const color =
    score >= 75 ? 'var(--success, #22c55e)' : score >= 50 ? 'var(--warning, #f59e0b)' : 'var(--danger, #ef4444)';
  return (
    <span
      style={{
        fontSize: 12,
        fontWeight: 800,
        color,
        background: SURFACE_SUBTLE,
        border: `1px solid ${BORDER_SUBTLE}`,
        borderRadius: 20,
        padding: '3px 10px',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {score}/100 {grade}
    </span>
  );
};

// ─── Карточные кнопки (замена всем мелким BTN_GHOST) ───
// Карточка-кнопка: иконка + заголовок + подсказка, плоская поверхность, tactile-состояния.
export const CARD_BTN: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 3,
  padding: '10px 11px',
  borderRadius: RADIUS_SM,
  cursor: 'pointer',
  textAlign: 'left',
  background: SURFACE_2,
  border: `1px solid ${BORDER_SUBTLE}`,
  color: TEXT,
  boxShadow: 'none',
  transition: 'border-color 0.14s ease, background-color 0.14s ease',
  minHeight: 56,
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  wordBreak: 'normal',
} as const;
export const CARD_BTN_ACTIVE: React.CSSProperties = {
  ...CARD_BTN,
  background: ACCENT_SOFT,
  border: `1px solid ${ACCENT_BORDER}`,
  boxShadow: 'none',
} as const;
export const CARD_BTN_GRID: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))',
  gap: 8,
} as const;
export const CARD_ACTION: React.CSSProperties = {
  ...CARD_BTN,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'flex-start',
  gap: 8,
  minHeight: 48,
  padding: '10px 12px',
} as const;

// Маленькая иконка-кнопка в карточке (⧉/🔄/📋/✕/▲/▼) — тоже карточка, но компактная
export const ICON_CARD_BTN: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  borderRadius: RADIUS_SM,
  cursor: 'pointer',
  background: SURFACE_2,
  border: `1px solid ${BORDER_SUBTLE}`,
  color: TEXT,
  fontSize: 13,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease',
} as const;

// Глобальные hover/transition для конструктора — плоские tactile-состояния без подъёма/неона
export const MANUAL_STYLE_TAG = `
.manual-constructor button { transition: transform 0.1s ease, border-color 0.14s ease, background-color 0.14s ease, opacity 0.14s ease; }
.manual-constructor button:hover:not(:disabled) { filter: brightness(1.05); }
.manual-constructor button:active:not(:disabled) { transform: scale(0.98); }
.manual-constructor button:focus-visible, .manual-constructor input:focus-visible, .manual-constructor select:focus-visible, .manual-constructor textarea:focus-visible { outline: 2px solid var(--accent, #00e68a); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .manual-constructor button { transition: none; } }
@media (max-width: 480px) {
  .manual-constructor { gap: 8px !important; }
  .manual-constructor .editor-card-grid { grid-template-columns: repeat(2, 1fr) !important; }
}`;

export const MethodHint: React.FC<{ icon?: string; title: string; text: string; color?: string }> = ({
  icon = '💡',
  title,
  text,
  color = 'var(--info, #60a5fa)',
}) => (
  <div
    style={{
      display: 'flex',
      gap: 8,
      padding: '8px 10px',
      borderRadius: RADIUS_SM,
      background: SURFACE_2,
      border: `1px solid ${BORDER_SUBTLE}`,
      borderLeft: `3px solid ${color}`,
      lineHeight: 1.45,
    }}
  >
    <span style={{ fontSize: 14, flexShrink: 0 }}>{icon}</span>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
      <span style={{ fontSize: 11, fontWeight: 800, color }}>{title}</span>
      <span style={{ fontSize: 11, color: TEXT_DIM, overflowWrap: 'anywhere', wordBreak: 'normal' }}>{text}</span>
    </div>
  </div>
);
