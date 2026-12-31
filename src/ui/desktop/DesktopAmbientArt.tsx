/**
 * DesktopAmbientArt.tsx — декоративная «анатомическая» графика фона Windows-
 * версии (направление «Bioforge Atlas»): топографические контуры мышечных
 * волокон, измерительная сетка-риски, ЭКГ-линия, биометрическое кольцо и
 * доменные группы (векторы силы, молекулярная решётка, капсулы), которые
 * показывает CSS по `html[data-desktop-section]`. Плюс зерно (feTurbulence)
 * и лёгкий параллакс по указателю (только при data-motion != reduced).
 *
 * Слой чисто декоративный (aria-hidden), не перехватывает указатель и живёт
 * только в desktop-чанке оболочки; цвета и прозрачность берутся из CSS-токенов
 * (--g-art-*, --g-domain), поэтому темы dark/light/amoled и fallback-режимы
 * управляют им без дублирования разметки.
 */

import React, { useEffect, useRef } from 'react';

/** Контурные «волокна»: вложенные дуги от фокальной точки (условный торс). */
const FIBER_PATHS: readonly string[] = [
  'M120 620 C 240 470, 420 380, 640 360 C 860 340, 1080 390, 1260 520',
  'M150 690 C 270 560, 440 480, 650 462 C 850 446, 1040 486, 1190 596',
  'M190 770 C 310 660, 470 590, 660 574 C 830 560, 990 590, 1110 676',
  'M250 860 C 360 770, 500 712, 670 698 C 810 686, 940 706, 1030 760',
  'M340 960 C 430 890, 540 846, 690 836 C 790 830, 890 842, 960 872',
  'M960 250 C 1080 280, 1190 340, 1270 430 C 1310 476, 1330 520, 1336 560',
  'M900 190 C 1060 220, 1200 292, 1300 400',
  'M420 290 C 520 236, 640 210, 760 206',
  'M300 220 C 420 160, 560 132, 700 130',
];

/** Мелкие риски-измерения вдоль верхней и правой кромок. */
const TICKS: readonly { x: number; long: boolean }[] = Array.from({ length: 40 }, (_, i) => ({
  x: 80 + i * 38,
  long: i % 5 === 0,
}));

const CROSSHAIRS: readonly [number, number][] = [
  [212, 148],
  [1040, 118],
  [1436, 620],
  [356, 820],
  [1212, 846],
];

/** ЭКГ-линия: спокойный ход с QRS-зубцом. */
const ECG_PATH =
  'M0 842 H360 l18 -8 l14 16 l16 -34 l18 52 l16 -26 l18 8 l22 -8 H790 ' +
  'l16 -8 l14 14 l16 -30 l18 46 l16 -22 l18 6 l20 -6 H1120 ' +
  'l16 -8 l14 14 l16 -32 l18 50 l16 -24 l18 8 H1600';

const RING_TICKS: readonly { angle: number; long: boolean }[] = Array.from({ length: 48 }, (_, i) => ({
  angle: (i * 360) / 48,
  long: i % 4 === 0,
}));

/** Домен «Тренировки»/«Пульт»: короткие векторы силы. */
const VECTOR_LINES: readonly [number, number, number, number][] = [
  [1040, 700, 1220, 590],
  [1090, 760, 1290, 640],
  [980, 640, 1120, 548],
  [1140, 820, 1330, 700],
  [900, 700, 1010, 630],
  [1230, 560, 1360, 470],
];

/** Домен «Фарма»: молекулярная решётка (точки + связи). */
const LATTICE_COLS = 5;
const LATTICE_ROWS = 4;
const LATTICE_POINTS: readonly [number, number][] = Array.from({ length: LATTICE_COLS * LATTICE_ROWS }, (_, i) => {
  const col = i % LATTICE_COLS;
  const row = Math.floor(i / LATTICE_COLS);
  return [1038 + col * 46, 556 + row * 42 + (col % 2 === 0 ? 0 : 9)];
});
const LATTICE_LINES: readonly [number, number, number, number][] = LATTICE_POINTS.flatMap((pt, i) => {
  const col = i % LATTICE_COLS;
  const row = Math.floor(i / LATTICE_COLS);
  const lines: [number, number, number, number][] = [];
  if (col < LATTICE_COLS - 1) {
    const next = LATTICE_POINTS[i + 1];
    lines.push([pt[0], pt[1], next[0], next[1]]);
  }
  if (row < LATTICE_ROWS - 1) {
    const below = LATTICE_POINTS[i + LATTICE_COLS];
    lines.push([pt[0], pt[1], below[0], below[1]]);
  }
  return lines;
});

/** Домен «БАДы»: капсулы-кольца. */
const CAPSULES: readonly { x: number; y: number; rot: number }[] = [
  { x: 520, y: 150, rot: -18 },
  { x: 760, y: 236, rot: 14 },
  { x: 1150, y: 866, rot: -8 },
];

function prefersReducedMotion(): boolean {
  try {
    const root = document.documentElement;
    if (root.getAttribute('data-motion') === 'reduced') return true;
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

/**
 * Лёгкий параллакс арта по указателю: пишет нормализованные координаты
 * (-1…1) в CSS-переменные --art-px/--art-py на самом svg (CSS двигает слой
 * на ±6px). Отключён при reduced-motion и вне окна — нулевые значения.
 */
function useAmbientParallax(ref: React.RefObject<SVGSVGElement | null>): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const svg = ref.current;
    if (!svg) return;
    let raf = 0;
    let nx = 0;
    let ny = 0;
    const apply = () => {
      raf = 0;
      if (prefersReducedMotion()) {
        svg.style.removeProperty('--art-px');
        svg.style.removeProperty('--art-py');
        return;
      }
      svg.style.setProperty('--art-px', nx.toFixed(3));
      svg.style.setProperty('--art-py', ny.toFixed(3));
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(apply);
    };
    const onMove = (event: MouseEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      nx = Math.max(-1, Math.min(1, (event.clientX / w) * 2 - 1));
      ny = Math.max(-1, Math.min(1, (event.clientY / h) * 2 - 1));
      schedule();
    };
    const onReset = () => {
      nx = 0;
      ny = 0;
      schedule();
    };
    window.addEventListener('pointermove', onMove as EventListener, { passive: true });
    window.addEventListener('blur', onReset);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove as EventListener);
      window.removeEventListener('blur', onReset);
    };
  }, [ref]);
}

export const DesktopAmbientArt: React.FC = () => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  useAmbientParallax(svgRef);
  return (
    <svg
      ref={svgRef}
      className="d-ambient-art"
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter id="d-ambient-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>

      {/* Волокна/контуры: тонкие линии, «анатомическая карта» */}
      <g className="d-ambient-fibers">
        {FIBER_PATHS.map((d, index) => (
          <path key={`fiber-${index}`} d={d} pathLength={1} style={{ transitionDelay: `${120 + index * 70}ms` }} />
        ))}
      </g>

      {/* Топографические кольца у левого края */}
      <g className="d-ambient-contours">
        <ellipse cx="120" cy="520" rx="150" ry="230" />
        <ellipse cx="120" cy="520" rx="230" ry="330" />
        <ellipse cx="120" cy="520" rx="320" ry="440" />
        <ellipse cx="120" cy="520" rx="420" ry="560" />
      </g>

      {/* Биометрическое кольцо справа сверху */}
      <g className="d-ambient-ring" transform="translate(1392 210)">
        <circle r="118" className="d-ambient-ring-track" />
        <circle r="86" className="d-ambient-ring-arc" pathLength={1} />
        {RING_TICKS.map((tick, i) => (
          <line
            key={`rt-${i}`}
            x1="0"
            y1={tick.long ? -126 : -122}
            x2="0"
            y2={tick.long ? -138 : -130}
            transform={`rotate(${tick.angle})`}
          />
        ))}
      </g>

      {/* Измерительная линейка сверху */}
      <g className="d-ambient-ruler">
        {TICKS.map((tick, i) => (
          <line key={`t-${i}`} x1={tick.x} y1={0} x2={tick.x} y2={tick.long ? 16 : 8} />
        ))}
      </g>

      {/* Крестики-ориентиры */}
      <g className="d-ambient-cross">
        {CROSSHAIRS.map(([x, y], i) => (
          <g key={`c-${i}`} transform={`translate(${x} ${y})`}>
            <line x1="-7" y1="0" x2="7" y2="0" />
            <line x1="0" y1="-7" x2="0" y2="7" />
          </g>
        ))}
      </g>

      {/* Домен «Тренировки»/«Пульт»: векторы силы (видимость — CSS по разделу) */}
      <g className="d-ambient-vectors">
        {VECTOR_LINES.map(([x1, y1, x2, y2], i) => (
          <line key={`v-${i}`} x1={x1} y1={y1} x2={x2} y2={y2} />
        ))}
      </g>

      {/* Домен «Фарма»: молекулярная решётка */}
      <g className="d-ambient-lattice">
        {LATTICE_LINES.map(([x1, y1, x2, y2], i) => (
          <line key={`ll-${i}`} x1={x1} y1={y1} x2={x2} y2={y2} />
        ))}
        {LATTICE_POINTS.map(([x, y], i) => (
          <circle key={`lp-${i}`} cx={x} cy={y} r="2.6" />
        ))}
      </g>

      {/* Домен «БАДы»: капсулы-кольца */}
      <g className="d-ambient-capsules">
        {CAPSULES.map((cap, i) => (
          <rect
            key={`cap-${i}`}
            x="0"
            y="0"
            width="104"
            height="38"
            rx="19"
            transform={`translate(${cap.x} ${cap.y}) rotate(${cap.rot})`}
          />
        ))}
      </g>

      {/* ЭКГ-линия: рисуется один раз при загрузке (finite, без пульсаций) */}
      <path className="d-ambient-ecg" d={ECG_PATH} pathLength={1} />

      {/* Зерно поверхности (opacity — --g-grain-opacity, скрыто в AMOLED вместе с .d-ambient) */}
      <rect className="d-ambient-grain" x="0" y="0" width="1600" height="1000" filter="url(#d-ambient-grain)" />
    </svg>
  );
};

export default DesktopAmbientArt;
