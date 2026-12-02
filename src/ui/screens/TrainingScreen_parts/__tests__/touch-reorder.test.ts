/**
 * touch-reorder.test.ts — чистые хелперы touch-перетаскивания (long-press).
 *
 * Тесты без RTL: проверяют только порог удержания и выбор ближайшей карточки по геометрии.
 */
import { describe, it, expect } from 'vitest';
import { TOUCH_LONG_PRESS_MS, TOUCH_MOVE_CANCEL_PX, isLongPress, nearestIndex } from '../touch-reorder';

describe('touch-reorder: long-press', () => {
  it('до порога удержание не срабатывает', () => {
    expect(isLongPress(0)).toBe(false);
    expect(isLongPress(TOUCH_LONG_PRESS_MS - 1)).toBe(false);
  });

  it('на границе порога и позже — срабатывает', () => {
    expect(isLongPress(TOUCH_LONG_PRESS_MS)).toBe(true);
    expect(isLongPress(TOUCH_LONG_PRESS_MS + 1)).toBe(true);
  });

  it('пороги стабильны: 300 мс на удержание, 8 px на отмену скроллом', () => {
    expect(TOUCH_LONG_PRESS_MS).toBe(300);
    expect(TOUCH_MOVE_CANCEL_PX).toBe(8);
  });
});

describe('touch-reorder: nearestIndex', () => {
  // Центры карточек: 130, 190, 250.
  const rects = [
    { top: 100, height: 60 },
    { top: 160, height: 60 },
    { top: 220, height: 60 },
  ];

  it('середина карточки выбирает её саму', () => {
    expect(nearestIndex(rects, 130)).toBe(0);
    expect(nearestIndex(rects, 190)).toBe(1);
    expect(nearestIndex(rects, 250)).toBe(2);
  });

  it('между карточками выбирает ближайший центр', () => {
    expect(nearestIndex(rects, 155)).toBe(0); // 25 против 35
    expect(nearestIndex(rects, 215)).toBe(1); // 25 против 35
    expect(nearestIndex(rects, 245)).toBe(2); // 5 против 55
  });

  it('края списка ограничивают первой и последней карточкой', () => {
    expect(nearestIndex(rects, -500)).toBe(0);
    expect(nearestIndex(rects, 0)).toBe(0);
    expect(nearestIndex(rects, 9999)).toBe(2);
  });

  it('пустой список → -1', () => {
    expect(nearestIndex([], 100)).toBe(-1);
  });
});
