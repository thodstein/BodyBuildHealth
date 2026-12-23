/**
 * CombatUI.tsx — Athletic Precision UI-слой для единоборств (фиолетовая ветка).
 * Flat token surfaces: var(--surface-1/2/3), var(--border-subtle/strong),
 * var(--text*), var(--accent*), var(--ath-radius*), var(--ath-shadow-card).
 * Семантические purple/pink — var(--accent-purple) / var(--accent-pink) или rgba.
 */
import React from 'react';
import './combat-athletic.css';
import {
  bbIconTile,
  bbCardTitle,
  PlannerNestedCardContext,
  PLANNER_SUBCARD,
  plannerTitleText,
} from '../TrainingScreen_parts/training-ui';

// ─── Semantic combat palette (purple/pink tokens) ───
export const ACCENT = 'var(--accent-purple, #a78bfa)';
export const ACCENT_2 = 'var(--accent-pink, #f472b6)';
export const ACCENT_3 = 'var(--warning, #ffa502)';
export const ACCENT_GRAD = 'var(--accent, #00e68a)';
export const ACCENT_SOFT = 'rgba(167,139,250,0.14)';
export const ACCENT_BORDER = 'rgba(167,139,250,0.38)';
export const ACCENT_HAIRLINE = 'var(--border-subtle, rgba(255,255,255,0.08))';

export const TEXT_1 = 'var(--text, #f8fafc)';
/** C-P2-3: иерархия текста как в BB-auto (primary → secondary → tertiary), без «белого на белом». */
export const TEXT_2 = 'var(--text-secondary, rgba(248,250,252,0.82))';
export const TEXT_3 = 'var(--text-dim, rgba(248,250,252,0.68))';
export const SEPARATOR = 'var(--border-subtle, rgba(255,255,255,0.08))';

export const RADIUS_LG = 14;
export const RADIUS_MD = 10;
export const RADIUS_SM = 8;

const SF =
  'var(--font-main, -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif)';

/** Flat card: surface-1 + hairline + --ath-radius + --ath-shadow-card (без стекла/blur). */
export const CARD: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
  position: 'relative',
  overflow: 'hidden',
  fontFamily: SF,
};

export const CARD_ACCENT: React.CSSProperties = {
  ...CARD,
  background: 'var(--surface-2, #181d26)',
  borderColor: ACCENT_BORDER,
};

export const CARD_HERO: React.CSSProperties = {
  ...CARD,
  background: 'var(--surface-1, #12161d)',
  padding: 12,
  gap: 8,
};

export const ROW: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flexWrap: 'wrap',
  fontFamily: SF,
};
export const COL: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8, fontFamily: SF };

export const LABEL: React.CSSProperties = {
  fontSize: 11,
  color: TEXT_2,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.06 * 11,
  lineHeight: 1.2,
  fontFamily: SF,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
};
export const HINT: React.CSSProperties = {
  fontSize: 13,
  color: TEXT_2,
  lineHeight: 1.45,
  fontFamily: SF,
  fontWeight: 400,
};
export const HINT_SM: React.CSSProperties = { fontSize: 11, color: TEXT_3, lineHeight: 1.4, fontFamily: SF };

// Flat buttons — 44px min, --ath-radius-sm (как в ТА/стронг/AP)
export const BTN: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontSize: 14,
  fontWeight: 700,
  cursor: 'pointer',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: TEXT_1,
  minHeight: 44,
  whiteSpace: 'nowrap',
  fontFamily: SF,
  letterSpacing: -0.01 * 14,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease',
};

export const BTN_PRIMARY: React.CSSProperties = {
  ...BTN,
  background: 'var(--accent, #00e68a)',
  border: '1px solid transparent',
  color: 'var(--accent-contrast, #06281c)',
  fontWeight: 800,
};

export const BTN_GHOST: React.CSSProperties = {
  ...BTN,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  color: TEXT_1,
};

export const BTN_SMALL: React.CSSProperties = {
  ...BTN,
  minHeight: 44,
  padding: '10px 14px',
  fontSize: 13,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontWeight: 700,
};

export const INPUT: React.CSSProperties = {
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  padding: '11px 12px',
  color: TEXT_1,
  fontSize: 16,
  fontWeight: 400,
  fontFamily: SF,
  outline: 'none',
  width: '100%',
  minHeight: 44,
  transition: 'border-color 0.16s ease, background-color 0.16s ease',
};

export const SELECT: React.CSSProperties = {
  ...INPUT,
  appearance: 'none' as any,
  cursor: 'pointer',
  fontSize: 15,
};

export const CHIP: React.CSSProperties = {
  padding: '10px 16px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: TEXT_1,
  whiteSpace: 'nowrap',
  minHeight: 44,
  fontFamily: SF,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease',
};

export const CHIP_ACTIVE: React.CSSProperties = {
  ...CHIP,
  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
  color: 'var(--accent, #00e68a)',
  fontWeight: 800,
};

export const PHASE_COLOR: Record<string, string> = {
  accumulation: '#0A84FF',
  transmutation: '#AF52DE',
  realization: '#FF3B30',
  gpp: '#64D2FF',
  power: '#AF52DE',
  taper: '#FF9F0A',
  deload: '#FF9F0A',
  conjugate: '#FF375F',
  transition: '#8E8E93',
  intensification: '#FF6B22',
  peaking: '#FF3B30',
};
export const DISCIPLINE_COLOR: Record<string, string> = {
  boxing: '#0A84FF',
  mma: '#AF52DE',
  wrestling: '#FF3B30',
  kickboxing: '#FF9F0A',
  general: '#8E8E93',
};
export const EQUIP_RU: Record<string, string> = {
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  machine: 'Тренажёр',
  cable: 'Блоки',
  sled: 'Сани',
  kettlebell: 'Гиря',
  band: 'Резинки',
  other: 'Прочее',
};
export const MOBILITY_RU: Record<string, string> = {
  shoulder: 'Плечо',
  hip: 'Таз',
  knee: 'Колено',
  ankle: 'Голеностоп',
  wrist: 'Запястье',
  neck: 'Шея',
  lower_back: 'Поясница',
};
export const LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
export const PHASE_RU: Record<string, string> = {
  accumulation: 'Накопление',
  transmutation: 'Трансформация',
  realization: 'Реализация',
  gpp: 'ОФП',
  power: 'Сила',
  taper: 'Тапер',
  deload: 'Разгрузка',
  conjugate: 'Сопряжённая',
  transition: 'Переход',
  intensification: 'Интенсификация',
  peaking: 'Пик',
};
export const ZONE_RU: Record<string, string> = {
  optimal: 'Оптимум',
  caution: 'Внимание',
  dangerous: 'Перегруз',
  undertrained: 'Недотрен',
};
export const PERIODIZATION_RU: Record<string, string> = {
  atr_10: 'ATR 5/3/2 · 10 нед',
  linear_12: 'Линейная · 12 нед',
  conjugate: 'Сопряжённая',
};
export const SESSION_TAG_RU: Record<string, string> = {
  upper_power: 'Верх тяж',
  lower_power: 'Низ тяж',
  full_power: 'Фулбоди тяж',
  full_conditioning: 'Фулбоди+конд.',
  neck_grip: 'Шея+хват',
  test: 'Тест',
  snatch_day: 'Рывок',
  clean_day: 'Толчок',
  strength_day: 'Сила',
};
export function ruLabel(map: Record<string, string>, key: string | undefined | null) {
  return key != null ? ((map as any)[key] ?? key) : '';
}

// ─── Apple компоненты ───

export const SectionCard: React.FC<{
  id?: string;
  title?: React.ReactNode;
  subtitle?: string;
  icon?: string;
  right?: React.ReactNode;
  accent?: boolean;
  hint?: string;
  children: React.ReactNode;
}> = ({ id, title, subtitle, icon, right, accent, hint, children }) => {
  /* Тот же кит, что в ББ-авто и ТА/стронг: иконка-тайл, заголовок 12.5/800,
     верхняя кромка акцента. Вложенная карточка (внутри CbSec) не рисует
     второй слой — становится плоским под-блоком, как внутри BB-карточек. */
  const parentTitle = React.useContext(PlannerNestedCardContext);
  const nested = parentTitle !== null;
  const ownTitle = plannerTitleText(title);
  const hideDupTitle = nested && ownTitle !== '' && ownTitle === parentTitle;
  const showTitle = title != null && !hideDupTitle;
  // Вложенная карточка с тем же заголовком, что у родителя (CbSec), — не второй
  // стеклянный слой, а плоский контент: шапку даёт CbSec, здесь только subtitle.
  const containerStyle: React.CSSProperties = nested
    ? hideDupTitle
      ? { display: 'flex', flexDirection: 'column' }
      : {
          ...PLANNER_SUBCARD,
          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          boxShadow: 'none',
          display: 'flex',
          flexDirection: 'column',
        }
    : {
        background: 'var(--surface-1, #12161d)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        borderTop: '2px solid var(--accent-purple, #a78bfa)',
        borderRadius: 'var(--ath-radius, 14px)',
        boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
        padding: '10px 12px',
        marginBottom: 0,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
      };
  const head = showTitle ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', width: '100%' }}>
      {icon && (
        <span
          aria-hidden
          style={{
            ...bbIconTile(ACCENT),
            background: 'rgba(167,139,250,0.14)',
            border: '1px solid var(--accent-purple, #a78bfa)',
            color: 'var(--accent-purple, #a78bfa)',
          }}
        >
          {icon}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...bbCardTitle, display: 'flex', alignItems: 'center', gap: 6 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 10.5, color: TEXT_2, lineHeight: 1.45, marginTop: 2 }}>{subtitle}</div>}
      </div>
      {right}
    </div>
  ) : null;
  return (
    <section id={id} className={nested ? 'kit-section kit-section--nested' : 'kit-section'} style={containerStyle}>
      {head}
      {hideDupTitle && subtitle ? (
        <div style={{ fontSize: 10.5, color: TEXT_2, lineHeight: 1.45, marginBottom: 8 }}>{subtitle}</div>
      ) : null}
      <div style={{ marginTop: head || (hideDupTitle && subtitle) ? 8 : 0 }}>
        <PlannerNestedCardContext.Provider value={ownTitle || parentTitle || ''}>
          {children}
        </PlannerNestedCardContext.Provider>
        {hint && (
          <div
            style={{
              ...HINT,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              padding: '8px 10px',
              fontSize: 10.5,
              lineHeight: 1.45,
              marginTop: 8,
            }}
          >
            {hint}
          </div>
        )}
      </div>
    </section>
  );
};

export const StatTile: React.FC<{ label: string; value: string; color?: string; sub?: string; icon?: string }> = ({
  label,
  value,
  color = ACCENT,
  sub,
  icon,
}) => (
  <div
    className="kit-stat"
    style={{
      flex: '1 1 120px',
      padding: '12px 14px',
      borderRadius: 'var(--ath-radius-sm, 10px)',
      background: 'var(--surface-2, #181d26)',
      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      borderTop: `2px solid ${color}`,
      display: 'flex',
      flexDirection: 'column',
      gap: 4,
      fontFamily: SF,
    }}
  >
    <span
      style={{
        fontSize: 11,
        color: TEXT_2,
        textTransform: 'uppercase',
        letterSpacing: 0.06 * 11,
        fontWeight: 700,
        fontFamily: SF,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
      }}
    >
      {icon && <span style={{ fontSize: 12 }}>{icon}</span>}
      {label}
    </span>
    <span
      style={{
        fontSize: 26,
        fontWeight: 800,
        color,
        lineHeight: 1,
        letterSpacing: -0.02 * 26,
        fontFamily: SF,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {value}
    </span>
    {sub && <span style={{ fontSize: 12, color: TEXT_3, fontFamily: SF }}>{sub}</span>}
  </div>
);

export const Badge: React.FC<{
  color?: string;
  bg?: string;
  border?: string;
  icon?: string;
  children: React.ReactNode;
}> = ({ color = TEXT_1, bg = 'var(--surface-2, #181d26)', border = SEPARATOR, icon, children }) => (
  <span
    style={{
      fontSize: 12.5,
      fontWeight: 600,
      color,
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: 999,
      padding: '5px 10px',
      whiteSpace: 'nowrap',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 5,
      fontFamily: SF,
      letterSpacing: -0.01 * 12.5,
      lineHeight: 1.3,
    }}
  >
    {icon && <span style={{ fontSize: 12 }}>{icon}</span>}
    {children}
  </span>
);

export const InfoBanner: React.FC<{ tone?: 'ok' | 'warn' | 'info' | 'accent'; children: React.ReactNode }> = ({
  tone = 'info',
  children,
}) => {
  const pal =
    tone === 'warn'
      ? {
          color: 'var(--warning, #ffa502)',
          bg: 'var(--warn-soft, rgba(255,165,2,0.14))',
          border: 'rgba(255,165,2,0.38)',
          icon: '⚠️',
        }
      : tone === 'ok'
        ? {
            color: 'var(--success, #2ed573)',
            bg: 'var(--ok-soft, rgba(46,213,115,0.14))',
            border: 'rgba(46,213,115,0.38)',
            icon: '✓',
          }
        : tone === 'accent'
          ? { color: ACCENT, bg: 'rgba(167,139,250,0.12)', border: 'rgba(167,139,250,0.38)', icon: '◆' }
          : {
              color: 'var(--accent-cyan, #38bdf8)',
              bg: 'var(--info-soft, rgba(56,189,248,0.14))',
              border: 'rgba(56,189,248,0.38)',
              icon: 'ℹ︎',
            };
  return (
    <div
      role="status"
      style={{
        fontSize: 13,
        color: pal.color,
        background: pal.bg,
        border: `1px solid ${pal.border}`,
        borderRadius: 'var(--ath-radius-sm, 10px)',
        padding: '11px 12px',
        lineHeight: 1.5,
        fontFamily: SF,
        display: 'flex',
        gap: 10,
        alignItems: 'flex-start',
      }}
    >
      <span style={{ fontSize: 16, marginTop: 0, flexShrink: 0, fontFamily: SF }}>{pal.icon}</span>
      <span style={{ flex: 1, fontWeight: 400 }}>{children}</span>
    </div>
  );
};

export const GroupHeading: React.FC<{ icon: string; text: string; desc?: string }> = ({ icon, text, desc }) => (
  <div
    className="kit-grouphead"
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 2,
      padding: '6px 0 6px 12px',
      borderLeft: `3px solid ${ACCENT}`,
      borderRadius: '0 10px 10px 0',
      background: 'rgba(167,139,250,0.06)',
      margin: '2px 0',
      fontFamily: SF,
    }}
  >
    <span
      style={{
        fontSize: 14,
        fontWeight: 700,
        color: TEXT_1,
        fontFamily: SF,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <span style={{ fontSize: 14 }}>{icon}</span>
      {text}
    </span>
    {desc && <span style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.45, fontFamily: SF }}>{desc}</span>}
  </div>
);

export const SectionNav: React.FC<{
  items: { id: string; label: string }[];
  activeId?: string;
  onSelect?: (id: string) => void;
}> = ({ items, activeId, onSelect }) => {
  const goTo = (id: string) => {
    if (onSelect) {
      onSelect(id);
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div
      className="kit-sectionnav"
      style={{
        display: 'flex',
        gap: 6,
        padding: 4,
        background: 'var(--surface-1, #12161d)',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        border: `1px solid ${SEPARATOR}`,
        alignSelf: 'flex-start',
        maxWidth: '100%',
        overflowX: 'auto',
      }}
    >
      {items.map((n) => {
        const active = activeId ? activeId === n.id : false;
        return (
          <button
            key={n.id}
            onClick={() => goTo(n.id)}
            aria-pressed={active}
            className="kit-sectionnav-opt"
            data-active={active}
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              fontSize: 13,
              fontWeight: active ? 700 : 500,
              cursor: 'pointer',
              fontFamily: SF,
              border: 'none',
              background: active ? 'rgba(167,139,250,0.18)' : 'transparent',
              color: active ? ACCENT : TEXT_2,
              transition: 'background-color 0.14s ease, color 0.14s ease',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {n.label}
          </button>
        );
      })}
    </div>
  );
};

export const ProgressBar: React.FC<{ value: number; max?: number; color?: string; height?: number }> = ({
  value,
  max = 100,
  color = ACCENT,
  height = 8,
}) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label="прогресс"
      className="kit-progress"
      style={{
        height,
        borderRadius: height / 2,
        background: 'var(--surface-2, #181d26)',
        overflow: 'hidden',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      }}
    >
      <div
        style={{
          height: '100%',
          borderRadius: height / 2,
          width: pct + '%',
          background: color,
          transition: 'width 0.30s ease',
        }}
      />
    </div>
  );
};

export const Stepper: React.FC<{
  label?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (n: number) => void;
}> = ({ label, value, min, max, step = 1, onChange }) => (
  <div style={{ ...ROW, gap: 8, fontFamily: SF }}>
    {label && <span style={{ ...LABEL, minWidth: 0 }}>{label}</span>}
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        background: 'var(--surface-2, #181d26)',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        padding: 3,
        border: `1px solid ${SEPARATOR}`,
      }}
    >
      <button
        aria-label="уменьшить"
        style={{
          width: 34,
          height: 34,
          borderRadius: 8,
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          background: 'var(--surface-1, #12161d)',
          color: TEXT_1,
          fontSize: 15,
          fontWeight: 400,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: SF,
          opacity: min !== undefined && value <= min ? 0.32 : 1,
        }}
        onClick={() => onChange(Math.max(min ?? -Infinity, value - step))}
        disabled={min !== undefined && value <= min}
      >
        −
      </button>
      <span
        style={{
          fontSize: 17,
          fontWeight: 590,
          minWidth: 28,
          textAlign: 'center',
          color: TEXT_1,
          fontFamily: SF,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </span>
      <button
        aria-label="увеличить"
        style={{
          width: 34,
          height: 34,
          borderRadius: 8,
          border: 'none',
          background: 'var(--accent, #00e68a)',
          color: 'var(--accent-contrast, #06281c)',
          fontSize: 15,
          fontWeight: 700,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: SF,
          opacity: max !== undefined && value >= max ? 0.32 : 1,
        }}
        onClick={() => onChange(Math.min(max ?? Infinity, value + step))}
        disabled={max !== undefined && value >= max}
      >
        +
      </button>
    </div>
  </div>
);

export const ChipToggle: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  icon?: string;
}> = ({ active, onClick, children, disabled, icon }) => (
  <button
    className="kit-chiptoggle cb-chip"
    data-active={active}
    style={{
      ...(active ? CHIP_ACTIVE : CHIP),
      opacity: disabled ? 0.38 : 1,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      fontFamily: SF,
      minHeight: 44,
    }}
    onClick={onClick}
    disabled={disabled}
    aria-pressed={active}
  >
    {icon && <span style={{ fontSize: 12 }}>{icon}</span>}
    {children}
  </button>
);

export const Field: React.FC<{ label?: string; hint?: string; error?: string; children: React.ReactNode }> = ({
  label,
  hint,
  error,
  children,
}) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 148px', minWidth: 0, fontFamily: SF }}>
    {label && <span style={LABEL}>{label}</span>}
    {children}
    {hint && !error && <span style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.45, fontFamily: SF }}>{hint}</span>}
    {error && (
      <span style={{ fontSize: 12, color: 'var(--danger, #ff4757)', fontWeight: 600, fontFamily: SF }}>⚠ {error}</span>
    )}
  </div>
);

export const Divider: React.FC = () => <div style={{ height: 1, background: SEPARATOR, margin: '8px 0' }} />;

export const GlassButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'ghost' | 'primary' | 'soft' }
> = ({ variant = 'ghost', style, children, ...props }) => {
  const base =
    variant === 'primary'
      ? BTN_PRIMARY
      : variant === 'soft'
        ? { ...BTN, background: 'var(--surface-3, #202733)' }
        : BTN;
  return (
    <button className="kit-glassbtn" data-variant={variant} style={{ ...base, ...style, fontFamily: SF }} {...props}>
      {children}
    </button>
  );
};

export const CardHeader: React.FC<{
  icon: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  accent?: boolean;
}> = ({ icon, title, subtitle, right, accent }) => (
  <div style={ROW}>
    <span
      style={{
        width: 36,
        height: 36,
        borderRadius: 11,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 17,
        flexShrink: 0,
        fontFamily: SF,
        background: accent ? 'rgba(167,139,250,0.14)' : 'var(--surface-2, #181d26)',
        border: `1px solid ${accent ? ACCENT_BORDER : SEPARATOR}`,
        color: accent ? ACCENT : TEXT_1,
      }}
    >
      {icon}
    </span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div
        style={{
          fontSize: 16,
          fontWeight: 700,
          color: TEXT_1,
          letterSpacing: -0.02 * 16,
          fontFamily: SF,
          lineHeight: 1.2,
        }}
      >
        {title}
      </div>
      {subtitle && (
        <div style={{ fontSize: 13, color: TEXT_2, fontFamily: SF, marginTop: 2, lineHeight: 1.4 }}>{subtitle}</div>
      )}
    </div>
    {right}
  </div>
);

// ─── Apple выделения ───
export const Highlight: React.FC<{ color?: string; children: React.ReactNode }> = ({ color = ACCENT, children }) => (
  <span
    style={{
      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
      color,
      padding: '2px 7px',
      borderRadius: 6,
      fontWeight: 600,
      fontSize: '0.94em',
      fontFamily: SF,
      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </span>
);
export const AccentText: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ color: ACCENT, fontWeight: 600, fontFamily: SF }}>{children}</span>
);

// ─── CbSwitch: красивый свитч вместо нативной галочки ───
export const CbSwitch: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  desc?: string;
  tone?: 'violet' | 'red';
}> = ({ checked, onChange, label, desc, tone = 'violet' }) => {
  const on = tone === 'red' ? 'var(--danger, #ff4757)' : ACCENT;
  const onSoft = tone === 'red' ? 'rgba(255,71,87,0.14)' : 'rgba(167,139,250,0.14)';
  const onBorder = tone === 'red' ? 'rgba(255,71,87,0.38)' : 'rgba(167,139,250,0.38)';
  const buzz = () => {
    try {
      (navigator as any)?.vibrate?.(8);
    } catch {
      /* no-op */
    }
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-on={checked ? 'true' : 'false'}
      onClick={() => {
        buzz();
        onChange(!checked);
      }}
      className="cb-switch"
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 12px',
        borderRadius: 12,
        cursor: 'pointer',
        textAlign: 'left' as const,
        fontFamily: SF,
        minHeight: 52,
        background: checked ? onSoft : 'var(--surface-2, #181d26)',
        border: `1px solid ${checked ? onBorder : SEPARATOR}`,
        transition: 'background-color 0.14s ease, border-color 0.14s ease',
      }}
      onMouseDown={(e) => {
        (e.currentTarget as HTMLButtonElement).style.transform = 'scale(0.98)';
      }}
      onMouseUp={(e) => {
        (e.currentTarget as HTMLButtonElement).style.transform = '';
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_1, display: 'block', lineHeight: 1.3 }}>{label}</span>
        {desc && (
          <span style={{ fontSize: 11, color: TEXT_2, display: 'block', marginTop: 2, lineHeight: 1.35 }}>{desc}</span>
        )}
      </span>
      <span
        aria-hidden
        style={{
          width: 52,
          height: 32,
          borderRadius: 999,
          flexShrink: 0,
          position: 'relative',
          background: checked ? on : 'var(--surface-3, #202733)',
          transition: 'background-color 0.16s ease',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 4,
            left: checked ? 24 : 4,
            width: 24,
            height: 24,
            borderRadius: '50%',
            background: 'var(--text, #f8fafc)',
            transition: 'left 0.16s ease',
          }}
        />
      </span>
    </button>
  );
};

// ─── Попапы в стиле ББ-авто: центральный диалог, тёмная карточка ───
const CB_POP_ANIM = `@keyframes cbPopFadeW{from{opacity:0}to{opacity:1}}@keyframes cbPopSheetUpW{from{opacity:0;transform:translateY(8px) scale(0.98)}to{opacity:1;transform:none}}`;
const POP_OVERLAY: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 500,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(6,8,12,0.82)',
  padding: 12,
  animation: 'cbPopFadeW 0.16s ease',
};
const POP_SHEET: React.CSSProperties = {
  width: '88%',
  maxWidth: 420,
  maxHeight: '78vh',
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  animation: 'cbPopSheetUpW 0.18s ease',
};
const POP_BAR = (accent: string): React.CSSProperties => ({
  height: 3,
  flexShrink: 0,
  background: accent,
});
const POP_BODY: React.CSSProperties = { padding: '14px 16px', overflowY: 'auto', maxHeight: 'calc(78vh - 3px)' };
const popLabelStyle: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--text-dim, rgba(248,250,252,0.68))',
  fontWeight: 600,
  marginBottom: 2,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};
const popCardBtn = (active: boolean): React.CSSProperties => ({
  width: '100%',
  padding: '10px 12px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 700,
  textAlign: 'left' as const,
  boxSizing: 'border-box' as const,
  minWidth: 0,
  maxWidth: '100%',
  overflow: 'hidden',
  background: active ? 'rgba(167,139,250,0.14)' : 'var(--surface-2, #181d26)',
  border: active ? '1px solid var(--accent-purple, #a78bfa)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: active ? 'var(--text, #f8fafc)' : 'var(--text-secondary, rgba(248,250,252,0.82))',
});

export const CombatPopupSelect: React.FC<{
  label: string;
  value: string | undefined;
  options: { id: string; label: string; desc?: string }[];
  onChange: (v: string) => void;
}> = ({ label, value, options, onChange }) => {
  const [open, setOpen] = React.useState(false);
  const sel = options.find((o) => o.id === (value ?? ''));
  const accent = ACCENT;
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="cb-pop-trig"
        style={popCardBtn(!!value)}
        aria-haspopup="dialog"
        aria-label={label}
      >
        <div style={popLabelStyle}>{label}</div>
        <div
          style={{
            fontSize: 12,
            color: value ? accent : 'var(--text, #f8fafc)',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {sel ? sel.label : 'Выбрать…'}
        </div>
      </button>
      {open && (
        <div className="cb-pop-backdrop" style={POP_OVERLAY} onClick={() => setOpen(false)} role="presentation">
          <style>{CB_POP_ANIM}</style>
          <div
            onClick={(e) => e.stopPropagation()}
            className="cb-pop-sheet"
            style={POP_SHEET}
            role="dialog"
            aria-modal="true"
            aria-label={label}
          >
            <div style={POP_BAR(accent)} />
            <div style={POP_BODY}>
              <div className="cb-pop-title" style={{ fontSize: 14, fontWeight: 700, color: accent, marginBottom: 10 }}>
                {label}
              </div>
              <div className="cb-pop-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {options.map((o) => {
                  const active = value === o.id;
                  return (
                    <button
                      key={o.id}
                      onClick={() => {
                        onChange(o.id);
                        setOpen(false);
                      }}
                      className="cb-pop-opt"
                      data-active={active ? 'true' : 'false'}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        cursor: 'pointer',
                        textAlign: 'left' as const,
                        fontSize: 11,
                        fontWeight: active ? 700 : 400,
                        background: active ? 'rgba(167,139,250,0.14)' : 'var(--surface-2, #181d26)',
                        border: active
                          ? '1px solid var(--accent-purple, #a78bfa)'
                          : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: active ? accent : TEXT_1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="cb-pop-optlabel">{o.label}</span>
                        {active && <span style={{ fontSize: 10 }}>✓</span>}
                      </div>
                      {o.desc && (
                        <div
                          className="cb-pop-optdesc"
                          style={{
                            fontSize: 9.5,
                            color: 'var(--text-dim, rgba(248,250,252,0.68))',
                            marginTop: 2,
                            lineHeight: 1.4,
                          }}
                        >
                          {o.desc}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setOpen(false)}
                className="cb-pop-done"
                style={{
                  width: '100%',
                  marginTop: 12,
                  padding: '10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: TEXT_1,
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

export const CombatPopupNumber: React.FC<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  /** PRO-7: текст вместо нуля (например «кг» у ещё не указанного веса). */
  placeholder?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, suffix = '', placeholder, onChange }) => {
  const [open, setOpen] = React.useState(false);
  const [edit, setEdit] = React.useState(String(value));
  const accent = ACCENT;
  React.useEffect(() => {
    if (!open) setEdit(String(value));
  }, [value, open]);
  return (
    <>
      <button
        onClick={() => {
          setEdit(String(value));
          setOpen(true);
        }}
        className="cb-pop-trig"
        style={popCardBtn(true)}
        aria-haspopup="dialog"
        aria-label={`${label}: ${value}${suffix ? ' ' + suffix : ''}`}
      >
        <div style={popLabelStyle}>{label}</div>
        <div
          style={{
            fontSize: 14,
            color: accent,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {value > 0 || !placeholder ? `${value}${suffix ? ` ${suffix}` : ''}` : placeholder}
        </div>
      </button>
      {open && (
        <div className="cb-pop-backdrop" style={POP_OVERLAY} onClick={() => setOpen(false)} role="presentation">
          <style>{CB_POP_ANIM}</style>
          <div
            onClick={(e) => e.stopPropagation()}
            className="cb-pop-sheet"
            style={{ ...POP_SHEET, maxWidth: 360 }}
            role="dialog"
            aria-modal="true"
            aria-label={label}
          >
            <div style={POP_BAR(accent)} />
            <div style={POP_BODY}>
              <div
                className="cb-pop-numtitle"
                style={{ fontSize: 14, fontWeight: 700, color: accent, marginBottom: 10 }}
              >
                {label}
              </div>
              <input
                className="cb-pop-input"
                type="number"
                value={edit}
                min={min}
                max={max}
                step={step}
                onChange={(e) => setEdit(e.target.value)}
                autoFocus
                style={{
                  width: '100%',
                  padding: '11px 12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: TEXT_1,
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
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-2, #181d26)',
                    color: TEXT_1,
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Отмена
                </button>
                <button
                  onClick={() => {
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
                  className="cb-pop-ok"
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: 'none',
                    cursor: 'pointer',
                    background: 'var(--accent, #00e68a)',
                    color: 'var(--accent-contrast, #06281c)',
                    fontWeight: 800,
                    fontSize: 12,
                  }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
