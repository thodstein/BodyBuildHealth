/**
 * apple-ui.ts — shared UI tokens (CombatUI + StrengthUI + CardioUI).
 * Переведено на Athletic Precision: плоские поверхности, токены, без glass/blur.
 */
import React from 'react';

export const GLASS_BG = 'var(--surface-1, #12161d)';
export const GLASS_BORDER = 'var(--border-subtle, rgba(255,255,255,0.08))';
export const GLASS_SHADOW = 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))';
export const VIBRANCY = 'none';
export const SEPARATOR = 'var(--border-subtle, rgba(255,255,255,0.08))';
export const TEXT_1 = 'var(--text, #f8fafc)';
export const TEXT_2 = 'var(--text-secondary, rgba(248,250,252,0.82))';
export const TEXT_3 = 'var(--text-dim, rgba(248,250,252,0.68))';
export const RADIUS_LG = 14;
export const RADIUS_MD = 10;

const SF = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif';

export const CARD: React.CSSProperties = {
  background: GLASS_BG,
  border: `1px solid ${GLASS_BORDER}`,
  borderRadius: RADIUS_LG,
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  boxShadow: GLASS_SHADOW,
  position: 'relative',
  overflow: 'hidden',
  fontFamily: SF,
};
export const ROW: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontFamily: SF };
export const BTN: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: RADIUS_MD,
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: TEXT_1,
  minHeight: 44,
  whiteSpace: 'nowrap',
  fontFamily: SF,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease',
};
export const CHIP: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: RADIUS_MD,
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: TEXT_2,
  whiteSpace: 'nowrap',
  minHeight: 44,
  fontFamily: SF,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease',
};
