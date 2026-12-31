/**
 * DesktopAmbientArt.tsx — декоративная «анатомическая» графика фона Windows-
 * версии (направление «Bioforge Glass»): топографические контуры мышечных
 * волокон, измерительная сетка-риски, ЭКГ-линия и биометрическое кольцо.
 *
 * Слой чисто декоративный (aria-hidden), не перехватывает указатель и живёт
 * только в desktop-чанке оболочки; цвета и прозрачность берутся из CSS-токенов
 * (--g-art-*), поэтому темы dark/light/amoled и fallback-режимы управляют им
 * без дублирования разметки.
 */

import React from 'react';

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

export const DesktopAmbientArt: React.FC = () => (
  <svg
    className="d-ambient-art"
    viewBox="0 0 1600 1000"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
  >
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

    {/* ЭКГ-линия: рисуется один раз при загрузке (finite, без пульсаций) */}
    <path className="d-ambient-ecg" d={ECG_PATH} pathLength={1} />
  </svg>
);

export default DesktopAmbientArt;
