/**
 * desktop-virtual-window.test.ts — юнит-тесты окна виртуализации
 * (W5-61: длинные списки заметок/статей/журнала).
 */
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { computeVirtualWindow, useVirtualWindow } from '../desktop/virtual-window';

describe('computeVirtualWindow', () => {
  it('пустой список — нулевое окно', () => {
    expect(computeVirtualWindow({ scrollTop: 100, viewportHeight: 600, count: 0, rowHeight: 80 })).toEqual({
      start: 0,
      end: 0,
      padTop: 0,
      padBottom: 0,
      totalHeight: 0,
    });
  });

  it('видимая часть + overscan, распорки сходятся к полной высоте', () => {
    const r = computeVirtualWindow({ scrollTop: 800, viewportHeight: 400, count: 200, rowHeight: 80, overscan: 2 });
    // первая видимая строка = 10, окно [8, 17) → 10..16 + 2 сверху + 2 снизу
    expect(r.start).toBe(8);
    expect(r.end).toBe(17);
    expect(r.padTop).toBe(640);
    expect(r.padBottom).toBe((200 - 17) * 80);
    expect(r.padTop + (r.end - r.start) * 80 + r.padBottom).toBe(r.totalHeight);
    expect(r.totalHeight).toBe(200 * 80);
  });

  it('начало и конец списка не выходят за границы', () => {
    const head = computeVirtualWindow({ scrollTop: 0, viewportHeight: 500, count: 50, rowHeight: 70, overscan: 5 });
    expect(head.start).toBe(0);
    expect(head.end).toBe(13); // ceil(500/70)=8 + 5
    expect(head.padTop).toBe(0);

    const tail = computeVirtualWindow({
      scrollTop: 999999,
      viewportHeight: 500,
      count: 50,
      rowHeight: 70,
      overscan: 5,
    });
    expect(tail.end).toBe(50);
    expect(tail.start).toBe(49);
    expect(tail.padBottom).toBe(0);
  });

  it('некорректные входы не ломают расчёт', () => {
    const r = computeVirtualWindow({ scrollTop: -50, viewportHeight: -1, count: 5, rowHeight: 0, overscan: -3 });
    expect(r.start).toBe(0);
    expect(r.end).toBe(1);
    expect(r.totalHeight).toBe(5);
    expect(Number.isFinite(r.padTop) && Number.isFinite(r.padBottom)).toBe(true);
  });
});

describe('useVirtualWindow', () => {
  it('короткий список — виртуализация выключена, окно на весь массив', () => {
    const { result } = renderHook(() => useVirtualWindow({ count: 40, rowHeight: 80 }));
    expect(result.current.active).toBe(false);
    expect(result.current.range).toEqual({ start: 0, end: 40, padTop: 0, padBottom: 0, totalHeight: 3200 });
  });

  it('длинный список — окно сужается и следует за прокруткой', () => {
    const { result } = renderHook(() =>
      useVirtualWindow({ count: 300, rowHeight: 80, overscan: 4, fallbackViewport: 480 }),
    );
    expect(result.current.active).toBe(true);
    expect(result.current.range.start).toBe(0);
    expect(result.current.range.end).toBe(10); // ceil(480/80)=6 + 4

    act(() => {
      result.current.onScroll({ currentTarget: { scrollTop: 8000, clientHeight: 480 } as HTMLDivElement });
    });
    // первая видимая = 100 → окно [96, 110)
    expect(result.current.range.start).toBe(96);
    expect(result.current.range.end).toBe(110);
    expect(result.current.range.padTop).toBe(96 * 80);
  });

  it('порог настраивается', () => {
    const { result } = renderHook(() => useVirtualWindow({ count: 51, rowHeight: 80, threshold: 50 }));
    expect(result.current.active).toBe(true);
    expect(result.current.range.end).toBeGreaterThan(6);
  });
});
