import React from "react";
import { getProfile } from "../../../../core/profile-manager";
import type { UserProfile } from "../../../../core/types";

// ─── Helpers ───
export const getProfileSafe = () => { try { return getProfile(); } catch { return null; } };

export const getDefaultKcal = (profile: UserProfile | null) => {
  if (!profile) return 2200;
  const s = profile.settings;
  return s.personal?.weight ? Math.round(s.personal.weight * 30) : 2200;
};

export const GlassCard: React.FC<{ title?: string; icon?: string; color?: string; style?: React.CSSProperties; children: React.ReactNode }> = ({ title, icon, color, style, children }) => (
  <div className="plan-glass" data-color={color || 'none'} style={{
    borderRadius: 'var(--ath-radius, 14px)', overflow: 'hidden',
    background: 'var(--surface-1, #12161d)',
    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
    boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
    position: 'relative',
    ...style,
  }}>
    {color && <div style={{ height: 3, background: color }} />}
    {title && <div style={{ position: 'relative', zIndex: 1, padding: '12px 14px 0', fontSize: 13, color: color || 'var(--text, #f8fafc)', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, letterSpacing: '-0.35px', lineHeight: 1.1 }}>
      {icon && <span style={{
        width: 26, height: 26, borderRadius: 8, display:'flex', alignItems:'center', justifyContent:'center',
        background: color ? `${color}18` : 'var(--surface-2, #181d26)', border: `1px solid ${color ? `${color}28` : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
        fontSize: 14, flexShrink: 0,
      }}>{icon}</span>}{title}
    </div>}
    <div style={{ position: 'relative', zIndex: 1, padding: title ? '10px 14px 14px' : 14 }}>
      {children}
    </div>
  </div>
);

export const PillBtn: React.FC<{ active?: boolean; onClick: () => void; color?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ active, onClick, color, children, style }) => (
  <button onClick={onClick} className="plan-pill" data-active={active || false} style={{
    minHeight: 44, padding: '8px 16px', borderRadius: 999, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '-0.15px', transition: 'background 0.15s ease, color 0.15s ease, border-color 0.15s ease',
    fontWeight: active ? 800 : 600,
    background: active ? (color ? `${color}1f` : 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))') : 'var(--surface-2, #181d26)',
    border: active ? `1px solid ${color ? `${color}66` : 'var(--accent-line, rgba(0,230,138,0.45))'}` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
    color: active ? (color ? color : 'var(--accent-contrast, #06281c)') : 'var(--text-secondary, rgba(248,250,252,0.82))',
    boxShadow: 'none',
    ...style,
  }}>{children}</button>
);

export const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', borderRadius: 'var(--ath-radius-sm, 10px)',
  background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: 'var(--text, #f8fafc)', fontSize: 16, boxSizing: 'border-box' as const, outline: 'none',
};

export const selectStyle: React.CSSProperties = {
  ...inputStyle, appearance: 'none' as const,
};

export const greenBtn: React.CSSProperties = {
  width: '100%', padding: 13, borderRadius: 'var(--ath-radius, 14px)', border: 'none', cursor: 'pointer',
  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))', color: 'var(--accent-contrast, #06281c)',
  fontWeight: 800, fontSize: 13, letterSpacing: '-0.25px',
  boxShadow: 'none',
  transition: 'opacity 0.15s ease',
};

export const reportPillStyle = (color: string, active: boolean): React.CSSProperties => ({
  padding: '5px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', fontSize: 10, cursor: 'pointer', fontWeight: 600,
  background: active ? `${color}18` : 'var(--surface-2, #181d26)',
  border: active ? `1px solid ${color}` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: active ? color : 'var(--text, #f8fafc)',
  transition: 'background 0.15s ease, color 0.15s ease',
});
