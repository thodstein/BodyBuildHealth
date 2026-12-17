/**
 * chart-tooltip-coords.test.tsx — координаты тултипов графиков WeightDiary.
 *
 * Проверяем, что подсказки считаются от правильной системы координат:
 *  • OverlayChart (WeightChart): tooltip position:fixed → клиентские clientX/clientY,
 *    а не координаты относительно SVG (в т.ч. в RAF-ветке при движении по точке);
 *  • RecompScatter / FfmiBmiTrend: tooltip рисуется в viewBox SVG → координаты
 *    берутся от rect самого <svg> и масштабируются в единицы viewBox, а не от
 *    маленького круга-точки.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { OverlayChart } from '../WeightChart';
import { RecompScatter, clientToViewBoxPoint } from '../RecompScatter';
import { FfmiBmiTrend, trendClientToViewBox } from '../FfmiBmiTrend';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Тултип OverlayChart — единственный div с position:fixed (ось дат — это <text> в SVG). */
const findFixedTooltip = (container: HTMLElement): HTMLElement | null =>
  Array.from(container.querySelectorAll('div')).find((d) => d.style.position === 'fixed') ?? null;

const domRect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

describe('clientToViewBoxPoint / trendClientToViewBox', () => {
  it('пересчитывает client-координаты в viewBox с учётом масштаба SVG', () => {
    expect(clientToViewBoxPoint(160, 90, { left: 100, top: 50, width: 300, height: 140 }, 600, 280)).toEqual({
      x: 120,
      y: 80,
    });
    expect(trendClientToViewBox(160, 80, { left: 100, top: 50, width: 200, height: 60 }, 400, 120)).toEqual({
      x: 120,
      y: 60,
    });
  });

  it('без размеров/rect работает как 1:1, не возвращая NaN', () => {
    expect(clientToViewBoxPoint(30, 40, null, 600, 280)).toEqual({ x: 30, y: 40 });
    expect(clientToViewBoxPoint(30, 40, { left: 0, top: 0, width: 0, height: 0 }, 600, 280)).toEqual({
      x: 30,
      y: 40,
    });
    expect(trendClientToViewBox(12, 34, undefined, 400, 120)).toEqual({ x: 12, y: 34 });
  });
});

describe('OverlayChart — tooltip position:fixed в клиентских координатах', () => {
  const series = [
    {
      field: 'weight',
      color: '#22c55e',
      points: [
        { date: '2026-09-01', value: 80 },
        { date: '2026-09-02', value: 81 },
      ],
    },
  ];

  it('смещение SVG (left/top) не съедает позицию тултипа: left = clientX + 12', () => {
    const { container } = render(<OverlayChart series={series} />);
    const svg = container.querySelector('svg[role="img"]') as SVGSVGElement;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(domRect(100, 50, 600, 200));

    fireEvent.mouseMove(svg, { clientX: 142, clientY: 130 });

    const tooltip = findFixedTooltip(container);
    expect(tooltip).not.toBeNull();
    expect(tooltip?.textContent).toContain('2026-09-01');
    expect(tooltip?.style.left).toBe('154px');
    expect(tooltip?.style.top).toBe('50px');
  });

  it('RAF-ветка при движении внутри той же точки тоже использует clientX/clientY', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    const { container } = render(<OverlayChart series={series} />);
    const svg = container.querySelector('svg[role="img"]') as SVGSVGElement;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(domRect(100, 50, 600, 200));

    // Точка 0: relX = 42 → idx 0.
    fireEvent.mouseMove(svg, { clientX: 142, clientY: 130 });
    const tooltip = findFixedTooltip(container);
    expect(tooltip).not.toBeNull();
    expect(tooltip?.style.left).toBe('154px');

    // Тот же день (relX = 45 → idx 0): обновляем позицию через RAF.
    fireEvent.mouseMove(svg, { clientX: 145, clientY: 140 });
    expect(frames).toHaveLength(1);
    act(() => {
      frames[0](0);
    });
    expect(tooltip?.style.left).toBe('157px');
    expect(tooltip?.style.top).toBe('60px');
  });
});

describe('RecompScatter — тултип в координатах viewBox от rect <svg>', () => {
  const points = [
    { x: 80, y: 15, size: 4, date: '2026-09-01', weight: 80, bf: 15, muscle: 35, color: '#22c55e' },
    { x: 81, y: 16, size: 5, date: '2026-09-08', weight: 81, bf: 16, muscle: 35, color: '#3b82f6' },
  ];

  it('наведение на круг считает позицию от SVG и масштабирует в viewBox 600×280', () => {
    const { container } = render(<RecompScatter points={points} />);
    const svg = container.querySelector('svg[role="img"]') as SVGSVGElement;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(domRect(100, 50, 300, 140));

    const circle = container.querySelector('circle') as SVGCircleElement;
    fireEvent.mouseEnter(circle, { clientX: 160, clientY: 90 });

    // client (160,90) при rect (left 100, top 50, 300×140) → viewBox (120, 80).
    const tipRect = container.querySelector('svg rect[width="220"]');
    expect(tipRect).not.toBeNull();
    expect(tipRect?.getAttribute('x')).toBe('132');
    expect(tipRect?.getAttribute('y')).toBe('25');
  });
});

describe('FfmiBmiTrend — тултип в координатах viewBox от rect <svg>', () => {
  it('наведение на точку FFMI масштабирует клиентские координаты в viewBox 400×120', () => {
    const { container } = render(
      <FfmiBmiTrend
        heightCm={180}
        sex="male"
        rows={[
          { date: '2026-09-01', weight: 80, bodyFat: 15 },
          { date: '2026-09-02', weight: 81, bodyFat: 16 },
        ]}
      />,
    );
    const svg = container.querySelector('svg[role="img"]') as SVGSVGElement;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(domRect(100, 50, 200, 60));

    const circle = container.querySelector('circle') as SVGCircleElement;
    fireEvent.mouseEnter(circle, { clientX: 160, clientY: 80 });

    // client (160,80) при rect (left 100, top 50, 200×60) → viewBox (120, 60).
    const tipRect = container.querySelector('svg rect[width="130"]');
    expect(tipRect).not.toBeNull();
    expect(tipRect?.getAttribute('x')).toBe('128');
    expect(tipRect?.getAttribute('y')).toBe('10');
  });
});
