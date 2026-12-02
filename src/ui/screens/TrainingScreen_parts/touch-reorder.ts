/**
 * touch-reorder.ts — чистые хелперы touch-перетаскивания (long-press) в ручном редакторе.
 *
 * Без React и DOM: компонент передаёт геометрию карточек (`getBoundingClientRect`) как `ReorderRect`,
 * а решения «пора включать перенос» и «куда переносить» принимают эти функции.
 */

export interface ReorderRect {
  /** Верх карточки в координатах viewport. */
  top: number;
  /** Высота карточки. */
  height: number;
}

/** Удержание, после которого включается режим перетаскивания. */
export const TOUCH_LONG_PRESS_MS = 300;

/** Смещение пальца до включения перетаскивания: больше — это скролл, а не удержание. */
export const TOUCH_MOVE_CANCEL_PX = 8;

/** Длительность удержания достигла порога. */
export function isLongPress(elapsedMs: number): boolean {
  return elapsedMs >= TOUCH_LONG_PRESS_MS;
}

/**
 * Индекс карточки, чей центр ближе всего к `y`; `-1` для пустого списка.
 * Края работают как ограничители: палец выше первой карточки — 0, ниже последней — последняя.
 */
export function nearestIndex(rects: readonly ReorderRect[], y: number): number {
  let nearest = -1;
  let nearestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < rects.length; i++) {
    const center = rects[i].top + rects[i].height / 2;
    const dist = Math.abs(center - y);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = i;
    }
  }
  return nearest;
}
