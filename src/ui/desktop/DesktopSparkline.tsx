/**
 * DesktopSparkline.tsx — мини-график кита v3 Windows-оболочки: viewBox
 * 0 0 120 32, `preserveAspectRatio="none"`, базовая линия и путь с
 * `pathLength={1}` (для анимации stroke-dashoffset в CSS). Нечисловые
 * значения отбрасываются; ряд из нулей/константы или < 2 точек рисуется
 * горизонтальной линией. Цвет — `currentColor` / `data-tone` из CSS.
 */

import React from 'react';

export interface DesktopSparklineProps {
  values: number[];
  ariaLabel: string;
  width?: number;
  height?: number;
  tone?: string;
  className?: string;
}

const VIEW_W = 120;
const VIEW_H = 32;
const PAD_X = 2;
const PAD_Y = 4;
const MID_Y = VIEW_H / 2;
const BASE_Y = VIEW_H - 0.5;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function positiveOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function buildSparklinePoints(values: number[]): Array<{ x: number; y: number }> {
  const finite = (Array.isArray(values) ? values : []).filter(
    (value) => typeof value === 'number' && Number.isFinite(value),
  );
  if (finite.length < 2) {
    return [
      { x: PAD_X, y: MID_Y },
      { x: VIEW_W - PAD_X, y: MID_Y },
    ];
  }
  let min = finite[0];
  let max = finite[0];
  for (const value of finite) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const flat = max === min;
  const innerW = VIEW_W - PAD_X * 2;
  const innerH = VIEW_H - PAD_Y * 2;
  return finite.map((value, index) => {
    const x = PAD_X + (innerW * index) / (finite.length - 1);
    const y = flat ? MID_Y : PAD_Y + (1 - (value - min) / (max - min)) * innerH;
    return { x: round2(x), y: round2(y) };
  });
}

function pointsToPath(points: Array<{ x: number; y: number }>): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`).join(' ');
}

export const DesktopSparkline: React.FC<DesktopSparklineProps> = ({
  values,
  ariaLabel,
  width,
  height,
  tone,
  className,
}) => {
  const path = pointsToPath(buildSparklinePoints(values));

  return (
    <svg
      className={'d-sparkline' + (className ? ' ' + className : '')}
      viewBox="0 0 120 32"
      width={positiveOr(width, VIEW_W)}
      height={positiveOr(height, VIEW_H)}
      preserveAspectRatio="none"
      role="img"
      aria-label={ariaLabel}
      data-tone={tone}
    >
      <line
        className="d-sparkline-baseline"
        x1={0}
        y1={BASE_Y}
        x2={VIEW_W}
        y2={BASE_Y}
        stroke="currentColor"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="d-sparkline-path"
        d={path}
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};
