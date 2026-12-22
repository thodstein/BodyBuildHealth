/**
 * widget-quick-set.test.ts — отложенный «+ Сет» с виджета «Тренировка».
 *
 * Событие-будильник через 700 мс терялось на холодном старте (плеер ещё не
 * смонтирован), поэтому намерение живёт в sessionStorage: его забирает первый
 * потребитель (событие или эффект плеера) и второй раз подход не пишется.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PENDING_QUICK_SET_KEY,
  PENDING_QUICK_SET_TTL_MS,
  clearPendingQuickSet,
  consumePendingQuickSet,
  hasPendingQuickSet,
  markPendingQuickSet,
} from '../widget-quick-set';

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  sessionStorage.clear();
});

describe('widget-quick-set — одноразовое намерение «записать следующий подход»', () => {
  it('без метки намерения нет', () => {
    expect(hasPendingQuickSet()).toBe(false);
    expect(consumePendingQuickSet()).toBe(false);
  });

  it('markPendingQuickSet → has → consume один раз', () => {
    markPendingQuickSet(1_000_000);
    expect(hasPendingQuickSet(1_000_000)).toBe(true);
    // has не удаляет: отложенный эффект плеера должен увидеть то же намерение
    expect(hasPendingQuickSet(1_000_100)).toBe(true);
    expect(consumePendingQuickSet(1_000_100)).toBe(true);
    expect(hasPendingQuickSet(1_000_100)).toBe(false);
    // второй потребитель (событие-будильник после эффекта) ничего не получает
    expect(consumePendingQuickSet(1_000_100)).toBe(false);
  });

  it('протухшее намерение не выстреливает позже и удаляется', () => {
    markPendingQuickSet(1_000_000);
    const later = 1_000_000 + PENDING_QUICK_SET_TTL_MS + 1;
    expect(hasPendingQuickSet(later)).toBe(false);
    expect(sessionStorage.getItem(PENDING_QUICK_SET_KEY)).toBeNull();
    expect(consumePendingQuickSet(later)).toBe(false);
  });

  it('метка из будущего (сбитые часы) не принимается', () => {
    markPendingQuickSet(5_000_000);
    expect(hasPendingQuickSet(1_000_000)).toBe(false);
  });

  it('битое значение не роняет: plain без метки — свежее, нечисловая метка — отсутствие', () => {
    sessionStorage.setItem(PENDING_QUICK_SET_KEY, '{bad json');
    expect(hasPendingQuickSet()).toBe(true); // legacy/plain-значение без метки — свежее
    expect(consumePendingQuickSet()).toBe(true);
    sessionStorage.setItem(PENDING_QUICK_SET_KEY, JSON.stringify({ ts: 'nope' }));
    expect(hasPendingQuickSet(1_000_000)).toBe(false);
  });

  it('clearPendingQuickSet снимает намерение (пользователь записал подход сам)', () => {
    markPendingQuickSet();
    expect(hasPendingQuickSet()).toBe(true);
    clearPendingQuickSet();
    expect(hasPendingQuickSet()).toBe(false);
  });
});
