/**
 * strength-sport-sparkline.engine.ts — SVG-геометрия спарклайнов e1RM/веса (волна 21, F-11).
 *
 * Чистый детерминированный движок без DOM и внешних библиотек: строит polyline-путь `d`
 * и точки по ряду значений. Правила:
 * - Берутся только конечные положительные числа (`typeof v === 'number'`, finite, > 0);
 *   null/undefined/NaN/Infinity/≤0/нечисловые отбрасываются. Исходные индексы сохраняются:
 *   x пропорционален index / (n - 1), где n — длина исходного массива (null-пропуски
 *   оставляют «дырку» в x-шкале, крайние null не обрезаются движком — это делает UI-ряд).
 * - Менее двух валидных точек → null (пустой SVG не рисуем).
 * - y: линейная шкала между min и max (большее значение — выше, т.е. меньше y); при
 *   min === max — горизонтальная линия ровно по середине высоты (без деления на 0).
 * - Все координаты округлены до 2 знаков; `d` — детерминированная строка
 *   `M x y L x y ...` с фиксированной точностью 2 знака.
 * - pad ограничивается половиной width/height, чтобы координаты оставались в границах.
 */

export interface SparklinePoint {
  x: number;
  y: number;
  value: number;
  index: number;
}

export interface SparklineResult {
  d: string;
  points: SparklinePoint[];
  min: number;
  max: number;
}

export interface SparklineOptions {
  width?: number;
  height?: number;
  pad?: number;
}

export const SPARKLINE_DEFAULT_WIDTH = 64;
export const SPARKLINE_DEFAULT_HEIGHT = 20;
export const SPARKLINE_DEFAULT_PAD = 2;

function positiveFiniteOr(v: unknown, fallback: number): number {
  if (v === null || v === undefined || typeof v === 'boolean') return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function nonNegativeFiniteOr(v: unknown, fallback: number): number {
  if (v === null || v === undefined || typeof v === 'boolean') return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const v = Math.round(n * 100) / 100;
  return v === 0 ? 0 : v;
}

function fmt2(n: number): string {
  return round2(n).toFixed(2);
}

/**
 * Построить геометрию спарклайна. values — плотный ряд (null/undefined — пропуски),
 * opts — размеры в user units (дефолты 64×20, pad 2). Менее 2 валидных точек → null.
 */
export function buildSparkline(
  values: Array<number | null | undefined>,
  opts: SparklineOptions = {},
): SparklineResult | null {
  if (!Array.isArray(values) || values.length === 0) return null;
  const width = positiveFiniteOr(opts?.width, SPARKLINE_DEFAULT_WIDTH);
  const height = positiveFiniteOr(opts?.height, SPARKLINE_DEFAULT_HEIGHT);
  const rawPad = nonNegativeFiniteOr(opts?.pad, SPARKLINE_DEFAULT_PAD);
  const pad = Math.min(rawPad, width / 2, height / 2);

  const valid: Array<{ index: number; value: number }> = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    valid.push({ index: i, value: v });
  }
  if (valid.length < 2) return null;

  let min = valid[0].value;
  let max = valid[0].value;
  for (const p of valid) {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  }
  const flat = min === max;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const n = values.length;
  const points: SparklinePoint[] = valid.map((p) => {
    const x = round2(pad + (n > 1 ? (p.index / (n - 1)) * innerW : 0));
    const y = flat ? round2(height / 2) : round2(pad + (1 - (p.value - min) / (max - min)) * innerH);
    return { x, y, value: p.value, index: p.index };
  });
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt2(p.x)} ${fmt2(p.y)}`).join(' ');
  return { d, points, min, max };
}

/**
 * Доступная подпись спарклайна: «Динамика {имя}: {from} → {to} кг за {n} нед.»
 * (n — число точек ряда). Менее 2 точек/нечисловые значения → null.
 */
export function sparklineAriaLabel(exerciseName: string, points: ReadonlyArray<{ value: number }>): string | null {
  if (!Array.isArray(points) || points.length < 2) return null;
  const first = Number(points[0]?.value);
  const last = Number(points[points.length - 1]?.value);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  const name = String(exerciseName ?? '').trim() || 'лифт';
  return `Динамика ${name}: ${first} → ${last} кг за ${points.length} нед.`;
}
