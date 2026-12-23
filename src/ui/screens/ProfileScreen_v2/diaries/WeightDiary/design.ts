/**
 * design.ts — Apple-style design tokens для дневника веса и замеров.
 * iOS-типографика, системные цвета, карточки/группы/кнопки/сегменты.
 * Enhanced with glassmorphism, gradients, animations.
 */
import type React from 'react';
import { colors, withAlpha } from '../../ui';

export const FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Segoe UI', Roboto, sans-serif";

/**
 * Тёмный ink для текста на акцентной заливке (WCAG AA во всех темах):
 * связка с --accent-contrast (styles.css / styles-native.css: light-тема
 * переводит акцент в тёмный #3a7300 и ink в #ffffff, тёмные акценты —
 * в #0a1a08/#05281b/...). Фолбэк — #04222a как в кнопках тренера.
 */
export const ACCENT_INK = 'var(--accent-contrast, #04222a)';

/** Системные цвета iOS (dark) */
export const c = {
  bg: '#0a0a0a',
  card: '#1c1c1e',
  cardBorder: 'rgba(255,255,255,0.08)',
  cardHighlight: 'inset 0 0.5px 0 rgba(255,255,255,0.07)',
  hairline: 'rgba(255,255,255,0.07)',
  row: 'rgba(255,255,255,0.04)',
  text: '#f5f5f7',
  text2: '#ffffff',
  text3: '#ffffff',
  green: colors.primary,
  red: '#ff453a',
  orange: '#ff9f0a',
  yellow: '#ffd60a',
  blue: '#0a84ff',
  purple: '#bf5af2',
  teal: '#64d2ff',
  pink: '#ff375f',
  gray: '#ffffff',
  // Glassmorphism
  glass: 'rgba(28,28,30,0.72)',
  glassBorder: 'rgba(255,255,255,0.12)',
  glassHighlight: 'rgba(255,255,255,0.08)',
  // Gradients
  gradGreen: `linear-gradient(135deg, ${colors.primary} 0%, ${withAlpha(colors.primary, 'cc')} 100%)`,
  gradBlue: 'linear-gradient(135deg, #0a84ff 0%, #0071e3 100%)',
  gradPurple: 'linear-gradient(135deg, #bf5af2 0%, #a855f7 100%)',
  gradOrange: 'linear-gradient(135deg, #ff9f0a 0%, #f97316 100%)',
  gradRed: 'linear-gradient(135deg, #ff453a 0%, #ff6b5a 100%)',
  gradTeal: 'linear-gradient(135deg, #64d2ff 0%, #06b6d4 100%)',
  gradPink: 'linear-gradient(135deg, #ff375f 0%, #f43f5e 100%)',
  gradSunset: 'linear-gradient(135deg, #ff9f0a 0%, #f97316 50%, #ef4444 100%)',
  gradOcean: `linear-gradient(135deg, #0a84ff 0%, #06b6d4 50%, ${colors.primary} 100%)`,
  gradCosmic: 'linear-gradient(135deg, #bf5af2 0%, #a855f7 50%, #0a84ff 100%)',
} as const;

/** Числа таблиц — tabular-nums, чтобы колонки не «дрожали». */
export const tnum: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/* ── Animations ─────────────────────────────────────────────────────── */

export const keyframes = {
  fadeIn:
    '@keyframes wd-fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }',
  slideUp:
    '@keyframes wd-slideUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }',
  slideRight:
    '@keyframes wd-slideRight { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: translateX(0); } }',
  scaleIn:
    '@keyframes wd-scaleIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }',
  shimmer: '@keyframes wd-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }',
  pulse: '@keyframes wd-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }',
  float: '@keyframes wd-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }',
};

export const animations = {
  fadeIn: 'wd-fadeIn 0.4s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards',
  slideUp: 'wd-slideUp 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards',
  slideRight: 'wd-slideRight 0.4s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards',
  scaleIn: 'wd-scaleIn 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards',
  shimmer: 'wd-shimmer 2s infinite linear',
  pulse: 'wd-pulse 2s infinite ease-in-out',
  float: 'wd-float 3s infinite ease-in-out',
};

export const staggerDelay = (index: number, base = 0.08): React.CSSProperties => ({
  animationDelay: `${index * base}s`,
});

/* ── Glassmorphism Cards ────────────────────────────────────────────── */

/** Flat card (Athletic Precision): surface-1, тонкая рамка, радиус 14, shadow-токен. */
export const glassCard: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card)',
  padding: 20,
  marginBottom: 14,
  animation: animations.slideUp,
  contain: 'layout paint',
};

/** Flat tile for metrics grid. */
export const glassTile: React.CSSProperties = {
  background: 'var(--surface-2, #181d26)',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card)',
  padding: '14px 16px',
  transition: 'border-color 0.14s ease',
  contain: 'layout paint',
} as React.CSSProperties & { ':hover'?: React.CSSProperties };

/** Elevated card with stronger border. */
export const glassCardElevated: React.CSSProperties = {
  ...glassCard,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
};

/* ── Classic Cards (backward compat) ────────────────────────────────── */

/** iOS-карточка: скругление 16, тонкая рамка + верхний highlight. */
export const card: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card)',
  padding: 16,
  marginBottom: 12,
};

/** Карточка-«плитка» (компактные метрики внутри grid). */
export const tile: React.CSSProperties = {
  background: 'var(--surface-2, #181d26)',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  padding: '10px 12px',
};

/** Заголовок секции вне карточки (как iOS grouped headers). */
export const sectionHeader: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.5px',
  textTransform: 'uppercase',
  color: c.text3,
  padding: '12px 4px 6px',
  margin: 0,
  fontFamily: FONT,
};

/** Заголовок внутри карточки-визуала. */
export const visualTitle: React.CSSProperties = {
  display: 'block',
  fontSize: 13,
  fontWeight: 600,
  letterSpacing: '-0.1px',
  color: c.text,
  marginBottom: 10,
  fontFamily: FONT,
};

/** iOS grouped list: обёртка, строки разделены hairline. */
export const group: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card)',
  overflow: 'hidden',
  marginBottom: 12,
};

export const groupRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '10px 14px',
  borderBottom: `0.5px solid ${c.hairline}`,
  fontSize: 13,
  color: c.text,
  fontFamily: FONT,
};

/* ── Кнопки ───────────────────────────────────────────────────────── */

export const btn: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 16px',
  borderRadius: 14,
  cursor: 'pointer',
  background: 'rgba(255,255,255,0.07)',
  border: '1px solid rgba(255,255,255,0.11)',
  color: c.text,
  fontSize: 13.5,
  fontWeight: 600,
  fontFamily: FONT,
  transition: 'background 0.15s, transform 0.1s',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
};

export const btnPrimary: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 18px',
  borderRadius: 14,
  cursor: 'pointer',
  background: c.gradGreen,
  border: `1px solid ${withAlpha(colors.primary, '73')}`,
  color: ACCENT_INK,
  fontSize: 13.5,
  fontWeight: 700,
  fontFamily: FONT,
  boxShadow: `0 6px 20px ${withAlpha(colors.primary, '52')}, inset 0 1px 0 rgba(255,255,255,0.18)`,
  transition: 'filter 0.15s, transform 0.1s, box-shadow 0.15s',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
};

export const btnSecondary: React.CSSProperties = {
  ...btnPrimary,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'none',
  color: c.text,
};

export const btnGlass: (color?: string) => React.CSSProperties = (color = c.blue) => ({
  minHeight: 44,
  padding: '10px 18px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  cursor: 'pointer',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: c.text,
  fontSize: 13.5,
  fontWeight: 700,
  fontFamily: FONT,
  transition: 'background-color 0.14s ease, border-color 0.14s ease',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
});

export const btnGradient: (grad?: string) => React.CSSProperties = (grad = c.gradGreen) => ({
  ...btnPrimary,
  background: grad,
  boxShadow: `0 2px 10px ${grad.includes('green') ? withAlpha(colors.primary, '59') : grad.includes('blue') ? 'rgba(10,132,255,0.35)' : grad.includes('purple') ? 'rgba(191,90,242,0.35)' : grad.includes('orange') ? 'rgba(249,115,22,0.35)' : 'rgba(255,69,58,0.35)'}, inset 0 1px 0 rgba(255,255,255,0.15)`,
});

export const iconBtn: React.CSSProperties = {
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  borderRadius: 14,
  cursor: 'pointer',
  background: 'rgba(255,255,255,0.07)',
  border: '1px solid rgba(255,255,255,0.11)',
  color: c.text2,
  fontSize: 16,
  fontFamily: FONT,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'background 0.15s, transform 0.1s',
};

export const iconBtnGlass: React.CSSProperties = {
  ...iconBtn,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

/* ── Сегмент-контрол (iOS) ────────────────────────────────────────── */

export const segWrap: React.CSSProperties = {
  display: 'inline-flex',
  gap: 4,
  padding: 4,
  background: 'rgba(255,255,255,0.06)',
  borderRadius: 15,
  border: '1px solid rgba(255,255,255,0.08)',
  maxWidth: '100%',
  overflowX: 'auto',
  scrollbarWidth: 'none',
};

export const segWrapGlass: React.CSSProperties = {
  ...segWrap,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

export const segBtn = (active: boolean): React.CSSProperties => ({
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 8,
  cursor: 'pointer',
  border: '1px solid transparent',
  fontSize: 12.5,
  fontWeight: active ? 800 : 600,
  fontFamily: FONT,
  whiteSpace: 'nowrap',
  color: active ? ACCENT_INK : c.text3,
  background: active ? `linear-gradient(135deg, ${colors.primary}, ${withAlpha(colors.primary, 'cc')})` : 'transparent',
  transition: 'background-color 0.14s ease, color 0.14s ease',
});

export const segBtnGlass = (active: boolean): React.CSSProperties => ({
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 8,
  cursor: 'pointer',
  border: 'none',
  fontSize: 12.5,
  fontWeight: active ? 800 : 600,
  fontFamily: FONT,
  whiteSpace: 'nowrap',
  color: active ? '#fff' : c.text2,
  background: active ? c.gradBlue : 'transparent',
  transition: 'background-color 0.14s ease, color 0.14s ease',
});

/* ── Чипы ─────────────────────────────────────────────────────────── */

export const chip = (active: boolean, color: string): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 15px',
  borderRadius: 999,
  cursor: 'pointer',
  border: `1px solid ${active ? withAlpha(color, '60') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
  background: active ? withAlpha(color, '24') : 'var(--surface-2, #181d26)',
  color: active ? '#fff' : c.text3,
  fontSize: 12.5,
  fontWeight: active ? 800 : 600,
  fontFamily: FONT,
  whiteSpace: 'nowrap',
  display: 'inline-flex',
  alignItems: 'center',
  transition: 'background-color 0.14s ease, color 0.14s ease',
});

export const chipGlass = (active: boolean, color: string): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 15px',
  borderRadius: 999,
  cursor: 'pointer',
  border: `1px solid ${active ? withAlpha(color, '66') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
  background: active ? withAlpha(color, '24') : 'var(--surface-2, #181d26)',
  color: active ? '#fff' : c.text2,
  fontSize: 12.5,
  fontWeight: active ? 800 : 600,
  fontFamily: FONT,
  whiteSpace: 'nowrap',
  display: 'inline-flex',
  alignItems: 'center',
  transition: 'background-color 0.14s ease, color 0.14s ease',
});

/* ── Инпуты ───────────────────────────────────────────────────────── */

export const input: React.CSSProperties = {
  minHeight: 48,
  padding: '12px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: c.text,
  fontSize: 16,
  outline: 'none',
  fontFamily: FONT,
  boxSizing: 'border-box',
  transition: 'border-color 0.15s, box-shadow 0.15s',
};

/* ── Метрика: лейбл + значение (iOS Health-стиль) ────────────────── */

export const metricLabel: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '0.7px',
  textTransform: 'uppercase',
  color: 'rgba(255,255,255,0.6)',
  marginBottom: 3,
  fontFamily: FONT,
};

export const metricLabelGradient: (grad: string) => React.CSSProperties = (grad) => ({
  ...metricLabel,
  background: grad,
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  backgroundClip: 'text',
});

export const metricValue: React.CSSProperties = {
  ...tnum,
  display: 'block',
  fontSize: 17,
  fontWeight: 700,
  letterSpacing: '-0.3px',
  color: c.text,
  fontFamily: FONT,
};

export const metricValueGradient: (grad: string) => React.CSSProperties = (grad) => ({
  ...metricValue,
  background: grad,
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  backgroundClip: 'text',
});

export const metricValueLarge: React.CSSProperties = {
  ...metricValue,
  fontSize: 28,
  fontWeight: 800,
  letterSpacing: '-0.8px',
};

export const metricValueLargeGradient: (grad: string) => React.CSSProperties = (grad) => ({
  ...metricValueLarge,
  background: grad,
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  backgroundClip: 'text',
});

export const metricDelta: React.CSSProperties = {
  ...tnum,
  display: 'block',
  fontSize: 11,
  fontWeight: 500,
  color: c.text2,
  marginTop: 2,
  fontFamily: FONT,
};

export const metricDeltaGradient: (grad: string) => React.CSSProperties = (grad) => ({
  ...metricDelta,
  background: grad,
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  backgroundClip: 'text',
});

/* ── Progress Bars ────────────────────────────────────────────────── */

export const progressBar = (grad: string, height = 8): React.CSSProperties => ({
  height,
  borderRadius: 999,
  background: `rgba(255,255,255,0.08)`,
  overflow: 'hidden',
});

export const progressFill = (grad: string, pct: number): React.CSSProperties => ({
  height: '100%',
  width: `${Math.max(0, Math.min(100, pct))}%`,
  borderRadius: 999,
  background: grad,
  transition: 'width 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
});

/* ── SVG Chart Styles ─────────────────────────────────────────────── */

export const chartLine = (color: string, width = 2, dash?: string): React.CSSProperties => ({
  stroke: color,
  strokeWidth: width,
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  strokeDasharray: dash,
  filter: `drop-shadow(0 2px 4px ${withAlpha(color, '44')})`,
});

export const chartArea = (color: string, opacity = 0.15): React.CSSProperties => ({
  fill: color,
  fillOpacity: opacity,
  filter: `drop-shadow(0 4px 12px ${withAlpha(color, '33')})`,
});

/* ── Decorative Elements ──────────────────────────────────────────── */

export const glowRing = (color: string, size = 8): React.CSSProperties => ({
  width: size,
  height: size,
  borderRadius: '50%',
  background: `radial-gradient(circle at 30% 30%, ${withAlpha(color, 'cc')}, ${withAlpha(color, '33')} 60%, transparent 100%)`,
  boxShadow: `0 0 ${size * 2}px ${withAlpha(color, '66')}, inset 0 0 ${size}px ${withAlpha(color, '44')}`,
});

export const badgeGlow: (color: string) => React.CSSProperties = (color) => ({
  position: 'relative',
  overflow: 'visible',
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: '-4px',
    borderRadius: 'inherit',
    background: `radial-gradient(ellipse at center, ${withAlpha(color, '33')}, transparent 70%)`,
    zIndex: -1,
    filter: 'blur(8px)',
  },
});

/* ── Layout Helpers ───────────────────────────────────────────────── */

export const flexCenter: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export const flexBetween: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};

export const gridAutoFit = (minWidth = '160px'): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}, 1fr))`,
  gap: 12,
});

export const grid3: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 12,
};

export const grid2: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, 1fr)',
  gap: 12,
};
