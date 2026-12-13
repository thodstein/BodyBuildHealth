/**
 * exec-styles.ts — инлайн-стили хаба проведения (месяц/неделя/день).
 *
 * Почему константы, а не объекты в JSX: лента чипов и тепловая карта
 * перерисовываются на каждый тап/тик таймера, а новый объект стиля в JSX —
 * это новый `style` у DOM-узла (лишняя работа в WebView). Общие объекты
 * стабильны по identity, поэтому React.memo-компоненты реально пропускают
 * перерисовку.
 *
 * Новых CSS-файлов не заводим: `styles-native.css` — общий и занят другими
 * экранами, локальная правка уехала бы в чужой релиз.
 */
import type { CSSProperties } from 'react';

export const EXEC_TEXT = '#fff';
export const EXEC_MUTED = 'rgba(255,255,255,0.62)';
export const EXEC_FAINT = 'rgba(255,255,255,0.38)';
export const EXEC_LINE = '1px solid rgba(255,255,255,0.08)';
/** Акцент из темы (зелёный в web, лаймовый в АПК) — через переменную, не хардкодом. */
export const EXEC_ACCENT = 'var(--accent)';
const accentRgb = (alpha: number) => `rgba(var(--train-accent-rgb, 0,230,138),${alpha})`;

export const EXEC_CARD: CSSProperties = {
  background: 'rgba(255,255,255,0.03)',
  border: EXEC_LINE,
  borderRadius: 12,
  padding: '10px 12px',
};

/** Неактивный чип дня: без transition/box-shadow — они дороги в Android WebView. */
export const EXEC_CHIP: CSSProperties = {
  flex: '0 0 auto',
  minHeight: 44,
  padding: '7px 10px',
  borderRadius: 11,
  cursor: 'pointer',
  textAlign: 'left',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 2,
  color: EXEC_TEXT,
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.09)',
  contain: 'layout paint',
};

export const EXEC_CHIP_ACTIVE: CSSProperties = {
  ...EXEC_CHIP,
  background: `linear-gradient(135deg, ${accentRgb(0.16)}, rgba(16,185,129,0.08))`,
  border: `1px solid ${accentRgb(0.34)}`,
};

export const EXEC_SWITCH: CSSProperties = {
  flex: 1,
  minHeight: 44,
  padding: '6px 8px',
  borderRadius: 12,
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
  color: EXEC_TEXT,
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.10)',
};

export const EXEC_SWITCH_ACTIVE: CSSProperties = {
  ...EXEC_SWITCH,
  color: EXEC_ACCENT,
  background: accentRgb(0.16),
  border: `1px solid ${accentRgb(0.4)}`,
};

/** Фон ячейки тепловой карты по интенсивности 0..4 (0 — тренировки не было). */
export const EXEC_HEAT_BG: string[] = [
  'rgba(255,255,255,0.05)',
  accentRgb(0.16),
  accentRgb(0.3),
  accentRgb(0.48),
  accentRgb(0.72),
];

export const EXEC_HEAT_BORDER: string[] = [
  '1px solid rgba(255,255,255,0.08)',
  `1px solid ${accentRgb(0.22)}`,
  `1px solid ${accentRgb(0.34)}`,
  `1px solid ${accentRgb(0.48)}`,
  `1px solid ${accentRgb(0.7)}`,
];

/** Кнопка «прокрутить карту» (‹ / ›) — тап-таргет 44px. */
export const EXEC_NAV_BTN: CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.05)',
  color: EXEC_TEXT,
  fontSize: 15,
  fontWeight: 800,
  cursor: 'pointer',
};
