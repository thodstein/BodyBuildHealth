/**
 * widget-deep-link.test.ts — одноразовые ключи «Итоги»/лист упражнения из W2–W4:
 * TTL 2 мин (прерванный deep-link не выстрелит позже), пустое упражнение
 * снимает старый лист, период нормализуется, plain-строка совместима.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EXERCISE_SHEET_KEY,
  SUMMARY_PERIOD_KEY,
  WIDGET_DEEP_LINK_TTL_MS,
  clearExerciseSheetDeepLink,
  clearSummaryPeriodDeepLink,
  peekExerciseSheetDeepLink,
  peekSummaryPeriodDeepLink,
  storeExerciseSheetDeepLink,
  storeSummaryPeriodDeepLink,
} from '../widget-deep-link';

beforeEach(() => {
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('widget-deep-link', () => {
  it('период сохраняется со штампом времени, читается до TTL и протухает после', () => {
    const now = Date.now();
    storeSummaryPeriodDeepLink('month');
    expect(JSON.parse(sessionStorage.getItem(SUMMARY_PERIOD_KEY) || '{}').v).toBe('month');
    expect(peekSummaryPeriodDeepLink(now + 1000)).toBe('month');
    expect(peekSummaryPeriodDeepLink(now + WIDGET_DEEP_LINK_TTL_MS + 5000)).toBeNull();
    expect(sessionStorage.getItem(SUMMARY_PERIOD_KEY)).toBeNull();
  });

  it('неизвестный период нормализуется к неделе; plain-строка (legacy/тесты) читается', () => {
    storeSummaryPeriodDeepLink('bogus');
    expect(peekSummaryPeriodDeepLink()).toBe('week');
    sessionStorage.setItem(SUMMARY_PERIOD_KEY, 'year');
    expect(peekSummaryPeriodDeepLink()).toBe('year');
    expect(clearSummaryPeriodDeepLink()).toBeUndefined();
    expect(sessionStorage.getItem(SUMMARY_PERIOD_KEY)).toBeNull();
  });

  it('упражнение: пустое значение снимает старый лист, соседний период чистится', () => {
    storeSummaryPeriodDeepLink('month');
    storeExerciseSheetDeepLink('  Приседания  ');
    expect(sessionStorage.getItem(SUMMARY_PERIOD_KEY)).toBeNull();
    expect(peekExerciseSheetDeepLink()).toBe('Приседания');
    expect(peekSummaryPeriodDeepLink()).toBeNull();
    storeSummaryPeriodDeepLink('week');
    // Пустое упражнение (pin без выбора) не оставляет старый лист.
    storeExerciseSheetDeepLink('');
    expect(peekExerciseSheetDeepLink()).toBe('');
    expect(sessionStorage.getItem(EXERCISE_SHEET_KEY)).toBeNull();
    clearExerciseSheetDeepLink();
    expect(sessionStorage.getItem(EXERCISE_SHEET_KEY)).toBeNull();
  });

  it('протухшее упражнение не открывает чужой лист и удаляется', () => {
    sessionStorage.setItem(EXERCISE_SHEET_KEY, JSON.stringify({ v: 'Жим', ts: 1 }));
    expect(peekExerciseSheetDeepLink(WIDGET_DEEP_LINK_TTL_MS + 5000)).toBe('');
    expect(sessionStorage.getItem(EXERCISE_SHEET_KEY)).toBeNull();
  });
});
