/**
 * virtual-window.ts — окно виртуализации длинных списков desktop-экранов
 * (W5-40…W5-44): для списков длиннее порога рендерится только видимая часть
 * + запас строк сверху/снизу, а не весь массив.
 *
 * Чистая функция `computeVirtualWindow` считает границы окна и отступы-
 * распорки, хук `useVirtualWindow` держит состояние прокрутки контейнера.
 * Строки должны иметь фиксированную высоту `rowHeight` (px) — дизайн-строки
 * desktop-списков (заметки, статьи, журнал) рассчитаны на неё.
 */
import { useCallback, useRef, useState } from 'react';
import type React from 'react';

export interface VirtualWindowOptions {
  /** Текущий scrollTop контейнера (px). */
  scrollTop: number;
  /** Высота видимой области контейнера (px). */
  viewportHeight: number;
  /** Всего строк. */
  count: number;
  /** Высота одной строки (px). */
  rowHeight: number;
  /** Сколько строк рендерить за пределами видимой области. */
  overscan?: number;
}

export interface VirtualWindowRange {
  /** Индекс первой отрисованной строки (включительно). */
  start: number;
  /** Индекс последней отрисованной строки (не включительно). */
  end: number;
  /** Высота распорки сверху окна (px). */
  padTop: number;
  /** Высота распорки снизу окна (px). */
  padBottom: number;
  /** Полная высота списка (px). */
  totalHeight: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Считает окно виртуализации. Безопасна к нулевым/отрицательным входам. */
export function computeVirtualWindow(opts: VirtualWindowOptions): VirtualWindowRange {
  const rowHeight = Number.isFinite(opts.rowHeight) && opts.rowHeight > 0 ? opts.rowHeight : 1;
  const count = Number.isFinite(opts.count) && opts.count > 0 ? Math.floor(opts.count) : 0;
  const overscan =
    Number.isFinite(opts.overscan) && (opts.overscan as number) > 0 ? Math.floor(opts.overscan as number) : 0;
  const viewportHeight = Number.isFinite(opts.viewportHeight) && opts.viewportHeight > 0 ? opts.viewportHeight : 0;
  const totalHeight = count * rowHeight;
  if (count === 0) {
    return { start: 0, end: 0, padTop: 0, padBottom: 0, totalHeight: 0 };
  }
  const scrollTop = Number.isFinite(opts.scrollTop) && opts.scrollTop > 0 ? opts.scrollTop : 0;
  const firstVisible = Math.floor(scrollTop / rowHeight);
  const visibleRows = Math.max(1, Math.ceil(viewportHeight / rowHeight));
  const start = clamp(firstVisible - overscan, 0, Math.max(0, count - 1));
  const end = clamp(firstVisible + visibleRows + overscan, start + 1, count);
  const padTop = start * rowHeight;
  const padBottom = Math.max(0, totalHeight - end * rowHeight);
  return { start, end, padTop, padBottom, totalHeight };
}

export interface UseVirtualWindowOptions {
  count: number;
  rowHeight: number;
  overscan?: number;
  /** Виртуализация включается только при count > threshold (по умолчанию 120). */
  threshold?: number;
  /** Высота видимой области, если у контейнера ещё нет размеров (jsdom). */
  fallbackViewport?: number;
}

export type VirtualScrollEvent = { currentTarget?: HTMLDivElement | null };

export interface UseVirtualWindowResult {
  /** Ref на прокручиваемый контейнер списка. */
  scrollRef: React.RefObject<HTMLDivElement>;
  /** Обработчик onScroll контейнера. */
  onScroll: (event?: VirtualScrollEvent) => void;
  /** Текущее окно (при выключенной виртуализации — весь список). */
  range: VirtualWindowRange;
  /** Активна ли виртуализация (count > threshold). */
  active: boolean;
}

/** Хук окна виртуализации для прокручиваемого списка фиксированной высоты строк. */
export function useVirtualWindow(options: UseVirtualWindowOptions): UseVirtualWindowResult {
  const { count, rowHeight, overscan = 6, threshold = 120, fallbackViewport = 600 } = options;
  const active = count > threshold;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(fallbackViewport);

  const onScroll = useCallback(
    (event?: VirtualScrollEvent) => {
      const el = event?.currentTarget ?? scrollRef.current;
      if (!el) return;
      const nextTop = Math.max(0, el.scrollTop || 0);
      const nextViewport = el.clientHeight > 0 ? el.clientHeight : fallbackViewport;
      setScrollTop((prev) => (prev === nextTop ? prev : nextTop));
      setViewport((prev) => (prev === nextViewport ? prev : nextViewport));
    },
    [fallbackViewport],
  );

  const range: VirtualWindowRange = active
    ? computeVirtualWindow({ scrollTop, viewportHeight: viewport, count, rowHeight, overscan })
    : { start: 0, end: Math.max(0, count), padTop: 0, padBottom: 0, totalHeight: Math.max(0, count) * rowHeight };

  return { scrollRef, onScroll, range, active };
}
