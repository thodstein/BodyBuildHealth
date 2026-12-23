/**
 * diary-page-styles.ts — премиальный дизайн-слой для ПОЛНЫХ страниц дневников
 * (открываются по кнопке «Открыть» в Профиле). Единый язык: тёмное стекло,
 * iOS Health-инспирированная типографика, акцентный градиент, микро-анимации.
 *
 * Каждый дневник передаёт свой ACCENT; всё остальное — токены отсюда.
 * Обратная совместимость сохранена: старые имена (btnBase/chip/statCard…)
 * остаются, но получили апгрейд.
 */
import React from 'react';
import { colors, PROFILE_ACCENT_RGB_VAR } from '../ui';

export const FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Segoe UI', Roboto, sans-serif";

/**
 * Тёмная палитра Athletic Precision для полноэкранных дневников: дневники —
 * тёмные fixed-окна (внутренний текст исторически белый), поэтому локально
 * фиксируем surface/text токены, чтобы светлая тема приложения не превращала
 * их карточки в белые. Спредьте в style корневого окна дневника.
 */
export const diaryDarkTokens = {
  '--surface-canvas': '#090b0f',
  '--surface-1': '#12161d',
  '--surface-2': '#181d26',
  '--surface-3': '#202733',
  '--border-subtle': 'rgba(255, 255, 255, 0.08)',
  '--border-strong': 'rgba(255, 255, 255, 0.16)',
  '--text': '#f8fafc',
  '--text-secondary': 'rgba(248, 250, 252, 0.82)',
  '--text-dim': 'rgba(248, 250, 252, 0.68)',
  '--text-muted': 'rgba(248, 250, 252, 0.58)',
  '--text-faint': 'rgba(248, 250, 252, 0.48)',
  '--ath-shadow-card': '0 1px 0 rgba(255, 255, 255, 0.04) inset, 0 8px 24px rgba(0, 0, 0, 0.28)',
  '--pf-bg': 'rgba(18, 22, 29, 0.92)',
  '--pf-bg-solid': '#12161d',
  '--pf-border': 'rgba(255, 255, 255, 0.08)',
  '--pf-border-hover': 'rgba(255, 255, 255, 0.16)',
  '--pf-text': '#f8fafc',
  '--pf-text-muted': 'rgba(248, 250, 252, 0.68)',
  '--pf-text-subtle': 'rgba(248, 250, 252, 0.52)',
} as React.CSSProperties;

// ── helpers ────────────────────────────────────────────────────────────

const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const n = parseInt(
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h,
    16,
  );
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (accent: string, a: number) => {
  // Тематический акцент — var(--profile-accent): считаем альфу через rgb-триплет,
  // иначе сохраняем прежний hex-путь (1-в-1).
  if (accent === colors.primary) return `rgba(${PROFILE_ACCENT_RGB_VAR}, ${a})`;
  const [r, g, b] = hexToRgb(accent);
  return `rgba(${r},${g},${b},${a})`;
};

// ── Кнопки ─────────────────────────────────────────────────────────────

export const btnBase = (accent: string): React.CSSProperties => ({
  minHeight: 44,
  padding: '10px 17px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  cursor: 'pointer',
  fontSize: 13.5,
  fontWeight: 700,
  fontFamily: FONT,
  transition: 'background-color 0.14s ease, border-color 0.14s ease',
  whiteSpace: 'nowrap',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  letterSpacing: '-0.1px',
});

export const btnPrimary = (accent: string): React.CSSProperties => ({
  ...btnBase(accent),
  background: `linear-gradient(135deg, ${accent}, ${rgba(accent, 0.72)})`,
  border: `1px solid ${rgba(accent, 0.65)}`,
  color: 'var(--accent-contrast, #0a0a0f)',
  fontWeight: 800,
});

export const btnGhost = (accent: string): React.CSSProperties => ({
  ...btnBase(accent),
  background: 'transparent',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
});

export const btnDanger: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 17px',
  borderRadius: 14,
  border: '1px solid rgba(239,68,68,0.35)',
  background: 'linear-gradient(135deg, rgba(239,68,68,0.16), rgba(239,68,68,0.06))',
  color: '#fca5a5',
  cursor: 'pointer',
  fontSize: 13.5,
  fontWeight: 700,
  fontFamily: FONT,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  boxShadow: '0 4px 14px rgba(239,68,68,0.16), inset 0 1px 0 rgba(255,255,255,0.05)',
};

export const menuItem = (accent: string): React.CSSProperties => ({
  ...btnGhost(accent),
  justifyContent: 'flex-start',
  width: '100%',
  minHeight: 44,
  padding: '10px 13px',
  border: 'none',
  borderRadius: 12,
  fontSize: 13.5,
  fontWeight: 600,
  background: 'transparent',
  boxShadow: 'none',
});

// ── Чипы ───────────────────────────────────────────────────────────────

export const chip = (accent: string): React.CSSProperties => ({
  minHeight: 44,
  padding: '10px 15px',
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 700,
  cursor: 'pointer',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text-dim, rgba(248,250,252,0.68))',
  fontFamily: FONT,
  transition: 'background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease',
  letterSpacing: '-0.1px',
  whiteSpace: 'nowrap',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
});

export const chipActive = (accent: string): React.CSSProperties => ({
  ...chip(accent),
  borderColor: rgba(accent, 0.6),
  background: rgba(accent, 0.2),
  color: 'var(--text, #f8fafc)',
  fontWeight: 800,
});

// сегмент-контрол (табы внутри дневника)
export const segWrap: React.CSSProperties = {
  display: 'inline-flex',
  gap: 4,
  padding: 4,
  background: 'var(--surface-2, #181d26)',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  maxWidth: '100%',
  overflowX: 'auto',
  scrollbarWidth: 'none',
};
export const segBtn = (active: boolean, accent: string): React.CSSProperties => ({
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 8,
  cursor: 'pointer',
  border: '1px solid transparent',
  fontSize: 12.5,
  fontWeight: active ? 800 : 600,
  fontFamily: FONT,
  whiteSpace: 'nowrap',
  color: active ? 'var(--text, #f8fafc)' : 'var(--text-dim, rgba(248,250,252,0.68))',
  background: active ? rgba(accent, 0.22) : 'transparent',
  transition: 'background-color 0.14s ease, color 0.14s ease',
});

// ── Заголовки секций ───────────────────────────────────────────────────

export const sectionTitle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: '#fff',
  textTransform: 'uppercase',
  letterSpacing: '0.9px',
  marginBottom: 12,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
};

export const sectionTitleAccent = (accent: string): React.CSSProperties => ({
  ...sectionTitle,
  color: accent,
});

// ── Карточки ───────────────────────────────────────────────────────────

export const statCard: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card)',
  padding: 15,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  minWidth: 0,
  position: 'relative',
  overflow: 'hidden',
  contain: 'layout paint',
};

// карточка с акцентной левой полосой
export const statCardAccent = (accent: string): React.CSSProperties => ({
  ...statCard,
  borderLeft: `2px solid ${rgba(accent, 0.62)}`,
});

export const glassSection: React.CSSProperties = {
  ...statCard,
  padding: 16,
  marginBottom: 14,
};

// премиум «герой» — блок Сегодня
export const heroCard = (accent: string): React.CSSProperties => ({
  ...statCard,
  padding: 17,
  marginBottom: 14,
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: `1px solid ${rgba(accent, 0.36)}`,
  boxShadow: 'var(--ath-shadow-card)',
});

// ── Шапка / контейнер ──────────────────────────────────────────────────

export const header: React.CSSProperties = {
  position: 'static',
  padding: '10px 14px',
  display: 'flex',
  gap: 8,
  flexWrap: 'wrap',
  alignItems: 'center',
  background: 'var(--surface-1, #12161d)',
  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

export const main: React.CSSProperties = {
  padding: '16px 16px 80px',
  maxWidth: 1100,
  margin: '0 auto',
};

// оболочка страницы (фон) — используйте как style={diaryShell(accent)}
export const diaryShell = (accent: string): React.CSSProperties => {
  return {
    ...diaryDarkTokens,
    position: 'fixed',
    inset: 0,
    // Явные края — фолбэк для WebView без поддержки inset (иначе оверлей схлопывается).
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    background: 'var(--surface-canvas, #090b0f)',
    color: colors.text,
    overflowY: 'auto',
    overflowX: 'hidden',
    WebkitOverflowScrolling: 'touch',
    overscrollBehavior: 'contain',
  };
};

// ── Таблицы ────────────────────────────────────────────────────────────

export const tableTh: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 10px',
  cursor: 'pointer',
  borderBottom: '1px solid rgba(255,255,255,0.10)',
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.7px',
  color: 'rgba(255,255,255,0.55)',
  whiteSpace: 'nowrap',
  fontWeight: 800,
  fontFamily: FONT,
  background: 'rgba(255,255,255,0.02)',
  fontVariantNumeric: 'tabular-nums',
};

export const tableTd: React.CSSProperties = {
  padding: '10px 10px',
  borderBottom: '1px solid rgba(255,255,255,0.05)',
  fontSize: 13,
  fontFamily: FONT,
  color: 'rgba(255,255,255,0.88)',
  fontVariantNumeric: 'tabular-nums',
};

// ── Пилюли/бейджи ──────────────────────────────────────────────────────

export const accentBadge = (accent: string): React.CSSProperties => ({
  fontSize: 11.5,
  fontWeight: 800,
  color: '#fff',
  background: `linear-gradient(135deg, ${rgba(accent, 0.3)}, ${rgba(accent, 0.12)})`,
  border: `1px solid ${rgba(accent, 0.4)}`,
  borderRadius: 999,
  padding: '4px 11px',
  letterSpacing: '0.2px',
  whiteSpace: 'nowrap',
  boxShadow: `0 2px 10px ${rgba(accent, 0.22)}`,
  fontVariantNumeric: 'tabular-nums',
});

export const subtleBadge: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  color: colors.textMuted,
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 999,
  padding: '3px 9px',
  whiteSpace: 'nowrap',
};

// ── Пустое состояние ───────────────────────────────────────────────────

export const emptyCard: React.CSSProperties = {
  ...statCard,
  padding: 30,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  textAlign: 'center',
  gap: 9,
  background: 'rgba(255,255,255,0.03)',
  border: '1px dashed rgba(255,255,255,0.14)',
  boxShadow: 'none',
};

// ── Разделитель ────────────────────────────────────────────────────────

export const hairline: React.CSSProperties = {
  height: 1,
  background: 'rgba(255,255,255,0.07)',
  margin: '10px 0',
};

// ── Инпуты (единый стиль для дневников) ────────────────────────────────

export const diaryInput: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  minHeight: 48,
  padding: '12px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: colors.text,
  fontSize: 16,
  fontFamily: FONT,
  outline: 'none',
  transition: 'border-color 0.15s, background 0.15s, box-shadow 0.15s',
};

export const diarySelect: React.CSSProperties = {
  ...({
    width: '100%',
    boxSizing: 'border-box',
    minHeight: 48,
    padding: '12px 14px',
    borderRadius: 'var(--ath-radius-sm, 10px)',
    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
    background: 'var(--surface-2, #181d26)',
    color: colors.text,
    fontSize: 16,
    fontFamily: FONT,
    outline: 'none',
    transition: 'border-color 0.15s, background 0.15s, box-shadow 0.15s',
  } as React.CSSProperties),
  cursor: 'pointer',
};

// ── Анимации / скроллбары (вставьте строкой в <style>) ─────────────────

export const diaryScrollbarCss = (accent: string) => `
  .diary-scrollbar::-webkit-scrollbar { width: 10px; height: 10px; }
  .diary-scrollbar::-webkit-scrollbar-track { background: transparent; }
  .diary-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
  .diary-scrollbar::-webkit-scrollbar-thumb:hover { background: ${rgba(accent, 0.4)}; background-clip: content-box; }
  .diary-card { transition: border-color 0.14s ease; contain: layout paint; }
  .diary-card:hover { border-color: var(--border-strong, rgba(255, 255, 255, 0.16)); }
  @media (max-width: 768px) {
    .diary-card, .diary-scrollbar, [style*="backdrop-filter"] { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
  }
  @media (hover: none) and (pointer: coarse) {
    .diary-header-btn { min-height: 44px; }
    .diary-input, .diary-select { font-size: 16px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .diary-card, .diary-card:hover { transition: none !important; transform: none !important; }
  }
`;
