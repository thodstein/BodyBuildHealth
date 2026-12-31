/**
 * exec-styles.ts — инлайн-стили хаба проведения (месяц/неделя/день).
 *
 * Почему константы, а не объекты в JSX: лента чипов и тепловая карта
 * перерисовываются на каждый тап/тик таймера, а новый объект стиля в JSX —
 * это новый `style` у DOM-узла (лишняя работа в WebView). Общие объекты
 * стабильны по identity, поэтому React.memo-компоненты реально пропускают
 * перерисовку.
 *
 * Цвета — токены v2 (Lumen Ledger): --ink/--ink-dim/--ink-faint, --surface-*,
 * --rule, --accent-soft/--accent-line, --heat-0…4 — тема web/APK dark, amoled
 * и light переключается без правок компонентов.
 */
import type { CSSProperties } from 'react';

export const EXEC_TEXT = 'var(--ink)';
export const EXEC_MUTED = 'var(--ink-dim)';
export const EXEC_FAINT = 'var(--ink-faint)';
export const EXEC_LINE = '1px solid var(--rule)';
/** Акцент из темы (зелёный в web, лаймовый в АПК) — через переменную, не хардкодом. */
export const EXEC_ACCENT = 'var(--accent)';

export const EXEC_CARD: CSSProperties = {
  background: 'var(--surface-1)',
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
  background: 'var(--surface-2)',
  border: '1px solid var(--rule)',
  contain: 'layout paint',
};

export const EXEC_CHIP_ACTIVE: CSSProperties = {
  ...EXEC_CHIP,
  background: 'var(--accent-soft)',
  border: '1px solid var(--accent-line)',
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
  background: 'var(--surface-2)',
  border: '1px solid var(--rule)',
};

export const EXEC_SWITCH_ACTIVE: CSSProperties = {
  ...EXEC_SWITCH,
  color: 'var(--accent-contrast)',
  background: 'var(--accent)',
  border: '1px solid var(--accent)',
};

/** Фон ячейки тепловой карты по интенсивности 0..4 (0 — тренировки не было). */
export const EXEC_HEAT_BG: string[] = [
  'var(--heat-0)',
  'var(--heat-1)',
  'var(--heat-2)',
  'var(--heat-3)',
  'var(--heat-4)',
];

export const EXEC_HEAT_BORDER: string[] = [
  '1px solid var(--rule)',
  '1px solid var(--accent-line)',
  '1px solid var(--accent-line)',
  '1px solid var(--accent-line)',
  '1px solid var(--accent-line)',
];

/** Кнопка «прокрутить карту» (‹ / ›) — тап-таргет 44px. */
export const EXEC_NAV_BTN: CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  borderRadius: 10,
  border: '1px solid var(--rule)',
  background: 'var(--surface-2)',
  color: EXEC_TEXT,
  fontSize: 15,
  fontWeight: 800,
  cursor: 'pointer',
};
