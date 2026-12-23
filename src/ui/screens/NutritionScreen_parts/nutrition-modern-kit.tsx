import React from 'react';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

/** Витринный акцент питания: единый токен темы (web / APK / TG). */
export const NUT_ACC = 'var(--accent, #00e68a)';

/** Эмодзи витрин → SVG. Неизвестное — как было (совместимость). */
const HERO_ICONS: Record<string, NativeIconName> = {
  '🛒': 'bag',
  '📖': 'bookOpen',
  '📦': 'grid',
  '🍽': 'bowl',
  '🍽️': 'bowl',
  '📊': 'chart',
  ℹ️: 'message',
  '⭐': 'star',
  '🏆': 'award',
  '📈': 'chart',
  '🧮': 'cpu',
  '🥤': 'droplet',
  '🧑‍⚕️': 'cross',
  '🎯': 'target',
  '⚖️': 'activity',
  '📓': 'notebook',
  '📋': 'file',
  '🥗': 'leaf',
};

export const modernCardBg: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
};
export const modernInputStyle: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: 'var(--text, #f8fafc)',
  fontSize: 16,
  boxSizing: 'border-box',
  outline: 'none',
};

export const ModernHero: React.FC<{
  icon: string;
  title: string;
  subtitle: string;
  count?: number;
  stats?: { k: string; v: number | string; sub: string; col: string; bg: string }[];
  action?: React.ReactNode;
}> = ({ icon, title, subtitle, count, stats, action }) => (
  <div
    className="modern-hero"
    style={{
      padding: 16,
      borderRadius: 'var(--ath-radius, 14px)',
      background: 'var(--surface-1, #12161d)',
      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
      position: 'relative',
      overflow: 'hidden',
    }}
  >
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        position: 'relative',
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 17,
            fontWeight: 800,
            color: 'var(--text, #f8fafc)',
            letterSpacing: -0.4,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent, #00e68a)',
            }}
          >
            {HERO_ICONS[icon] ? <NativeIcon name={HERO_ICONS[icon]} size={18} /> : icon}
          </span>
          {title}
          {count !== undefined && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '3px 7px',
                borderRadius: 999,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              }}
            >
              {count}
            </span>
          )}
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-secondary, rgba(248,250,252,0.82))',
            marginTop: 4,
            lineHeight: 1.45,
            maxWidth: 480,
          }}
        >
          {subtitle}
        </div>
      </div>
      {action && <div style={{ flexShrink: 0 }}>{action}</div>}
    </div>
    {stats && stats.length > 0 && (
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${stats.length},1fr)`, gap: 8, marginTop: 12 }}>
        {stats.map((s) => (
          <div
            key={s.k}
            style={{
              background: s.bg,
              border: `1px solid ${s.col}18`,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              padding: '8px 10px',
              textAlign: 'center' as const,
            }}
          >
            <div
              style={{
                fontSize: 10,
                color: 'var(--text-muted, rgba(248,250,252,0.58))',
                letterSpacing: 0.3,
                textTransform: 'uppercase' as const,
                fontWeight: 600,
              }}
            >
              {s.k}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: s.col, marginTop: 2 }}>{s.v}</div>
            <div style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{s.sub}</div>
          </div>
        ))}
      </div>
    )}
  </div>
);

export const ModernPill: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  accent?: string;
}> = ({ active, onClick, children, accent }) => (
  <button
    onClick={onClick}
    className="modern-pill"
    data-active={active}
    style={{
      padding: '8px 12px',
      minHeight: 44,
      borderRadius: 999,
      fontSize: 12,
      cursor: 'pointer',
      fontWeight: active ? 700 : 600,
      whiteSpace: 'nowrap' as const,
      transition: 'border-color 0.15s ease, background 0.15s ease, color 0.15s ease',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      border: active
        ? `1px solid ${accent || 'var(--accent-line, rgba(0,230,138,0.45))'}`
        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      background: active
        ? accent
          ? `${accent}18`
          : 'var(--accent-soft, rgba(0,230,138,0.14))'
        : 'var(--surface-2, #181d26)',
      color: active ? accent || 'var(--accent, #00e68a)' : 'var(--text-secondary, rgba(248,250,252,0.82))',
      boxShadow: 'none',
    }}
  >
    {children}
  </button>
);

export const ModernSearch: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string }> = ({
  value,
  onChange,
  placeholder,
}) => (
  <div className="modern-search" style={{ position: 'relative' }}>
    <span
      style={{
        position: 'absolute',
        left: 12,
        top: '50%',
        transform: 'translateY(-50%)',
        display: 'inline-flex',
        color: 'var(--text-muted, rgba(248,250,252,0.58))',
      }}
    >
      <NativeIcon name="search" size={14} />
    </span>
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{ ...modernInputStyle, minHeight: 44, paddingLeft: 36, paddingRight: value ? 46 : 14 }}
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Очистить поиск"
        style={{
          position: 'absolute',
          right: 2,
          top: '50%',
          transform: 'translateY(-50%)',
          minWidth: 44,
          minHeight: 44,
          borderRadius: 999,
          border: 'none',
          background: 'transparent',
          color: 'var(--text-secondary, rgba(248,250,252,0.82))',
          cursor: 'pointer',
          fontSize: 13,
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        ✕
      </button>
    )}
  </div>
);
