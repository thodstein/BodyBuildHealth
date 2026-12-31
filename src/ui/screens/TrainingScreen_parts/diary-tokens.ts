/** diary-tokens.ts — общие визуальные токены тренировочного дневника.
 *  Единый источник для GRP_RU/GROUP_COLORS и базовых стилей хаба дневника.
 *  Цвета — токены v2 (Lumen Ledger): тема web/APK dark/amoled/light
 *  переключается через --ink, --surface-*, --rule, --accent и палитру --chart-N. */
import React from 'react';

export const ACCENT = 'var(--accent)';
export const DIM = 'var(--ink)';

export const GRP_RU: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  legs: 'Ноги',
  shoulders: 'Плечи',
  arms: 'Руки',
  core: 'Кор',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  triceps: 'Трицепс',
  biceps: 'Бицепс',
  quads: 'Квадрицепсы',
};

export const GROUP_COLORS: Record<string, string> = {
  chest: 'var(--chart-1)',
  back: 'var(--chart-7)',
  legs: 'var(--chart-3)',
  shoulders: 'var(--chart-4)',
  arms: 'var(--chart-5)',
  core: 'var(--chart-6)',
  hamstrings: 'var(--chart-2)',
  glutes: 'var(--chart-8)',
  calves: 'var(--chart-9)',
  triceps: 'var(--chart-10)',
  biceps: 'var(--chart-8)',
  quads: 'var(--chart-9)',
};

export const diaryCard: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  background: 'var(--surface-1)',
  border: '1px solid var(--rule)',
  marginBottom: 8,
};

export const diaryLabel: React.CSSProperties = {
  fontSize: 10,
  color: 'var(--ink-dim)',
  fontWeight: 500,
  letterSpacing: '0.3px',
  textTransform: 'uppercase',
  marginBottom: 8,
};

export const diaryInput: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  background: 'var(--surface-2)',
  border: '1px solid var(--rule)',
  color: 'var(--ink)',
  fontSize: 12,
  boxSizing: 'border-box' as any,
  outline: 'none',
};

export const diaryBtn: React.CSSProperties = {
  width: '100%',
  padding: 9,
  borderRadius: 10,
  border: 'none',
  cursor: 'pointer',
  background: 'var(--accent)',
  color: 'var(--accent-contrast)',
  fontWeight: 700,
  fontSize: 12,
};

/** Общий объект стилей карточек дневника (канон для вынесенных компонентов). */
export const diaryStyles: Record<string, React.CSSProperties> = {
  card: {
    padding: 12,
    borderRadius: 14,
    background: 'var(--surface-1)',
    border: '1px solid var(--rule)',
    marginBottom: 8,
  },
  label: {
    fontSize: 10,
    color: 'var(--ink-dim)',
    fontWeight: 500,
    letterSpacing: '0.3px',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  input: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 10,
    background: 'var(--surface-2)',
    border: '1px solid var(--rule)',
    color: 'var(--ink)',
    fontSize: 12,
    boxSizing: 'border-box' as any,
    outline: 'none',
    transition: 'border-color .15s, box-shadow .15s',
  },
  btn: {
    width: '100%',
    padding: 9,
    borderRadius: 10,
    border: 'none',
    cursor: 'pointer',
    background: 'var(--accent)',
    color: 'var(--accent-contrast)',
    fontWeight: 700,
    fontSize: 12,
  },
};
