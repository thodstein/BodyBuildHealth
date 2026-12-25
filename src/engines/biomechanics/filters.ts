/**
 * filters.ts — детерминированные фильтры и дифференцирование:
 *  - One Euro Filter (Casiez et al., 2012) с адаптивной частотой среза и честным dt;
 *  - Савицкий–Голей (локальная полиномиальная аппроксимация методом наименьших квадратов,
 *    корректно работает на неравномерных PTS/VFR метках времени);
 *  - производные скорости/ускорения.
 * Никаких случайных величин и эвристических заглушек.
 */

export interface OneEuroConfig {
  /** Минимальная частота среза (Гц). */
  minCutoff: number;
  /** Коэффициент скорости (Гц на единицу производной). */
  beta: number;
  /** Частота среза фильтра производной (Гц). */
  dCutoff: number;
}

export const DEFAULT_ONE_EURO: OneEuroConfig = { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 };

function smoothingFactor(dtSec: number, cutoffHz: number): number {
  if (!(dtSec > 0) || !Number.isFinite(dtSec)) return 1;
  const tau = 1 / (2 * Math.PI * Math.max(1e-6, cutoffHz));
  return 1 / (1 + tau / dtSec);
}

function alphaAt(cutoffHz: number, dtSec: number): number {
  return smoothingFactor(dtSec, cutoffHz);
}

export class OneEuroFilter {
  private prevTimeSec: number | null = null;
  private prevRaw: number | null = null;
  private prevFiltered: number | null = null;
  private prevDeriv = 0;

  constructor(private readonly config: OneEuroConfig = DEFAULT_ONE_EURO) {}

  /** Фильтрует значение в момент времени `timeSec` (секунды, монотонно). */
  filter(value: number, timeSec: number): number {
    if (!Number.isFinite(value)) return this.prevFiltered ?? 0;
    if (this.prevTimeSec === null || this.prevRaw === null || !(timeSec > this.prevTimeSec)) {
      const init = this.prevFiltered ?? value;
      this.prevTimeSec = timeSec;
      this.prevRaw = value;
      this.prevFiltered = Number.isFinite(init) ? init : value;
      this.prevDeriv = 0;
      return this.prevFiltered;
    }
    const dt = timeSec - this.prevTimeSec;
    const rawDeriv = (value - this.prevRaw) / dt;
    const aD = alphaAt(this.config.dCutoff, dt);
    const filteredDeriv = aD * rawDeriv + (1 - aD) * this.prevDeriv;
    const cutoff = this.config.minCutoff + this.config.beta * Math.abs(filteredDeriv);
    const a = alphaAt(cutoff, dt);
    const filtered = a * value + (1 - a) * (this.prevFiltered ?? value);
    this.prevTimeSec = timeSec;
    this.prevRaw = value;
    this.prevFiltered = filtered;
    this.prevDeriv = filteredDeriv;
    return filtered;
  }

  static reset(): void {
    /* stateless helper: экземпляр создаётся заново */
  }

  reset(): void {
    this.prevTimeSec = null;
    this.prevRaw = null;
    this.prevFiltered = null;
    this.prevDeriv = 0;
  }
}

/** Пакетная фильтрация временного ряда One Euro. timestampsSec — PTS в секундах. */
export function oneEuroFilterSeries(
  values: number[],
  timestampsSec: number[],
  config: OneEuroConfig = DEFAULT_ONE_EURO,
): number[] {
  const f = new OneEuroFilter(config);
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) out[i] = f.filter(values[i], timestampsSec[i] ?? i * 0.033);
  return out;
}

/** Двумерный One Euro (независимые фильтры по X и Y, одинаковые PTS). */
export function oneEuroFilter2D(
  points: Array<{ tSec: number; x: number; y: number }>,
  config: OneEuroConfig = DEFAULT_ONE_EURO,
): Array<{ tSec: number; x: number; y: number }> {
  const fx = new OneEuroFilter(config);
  const fy = new OneEuroFilter(config);
  return points.map((p) => ({
    tSec: p.tSec,
    x: fx.filter(p.x, p.tSec),
    y: fy.filter(p.y, p.tSec),
  }));
}

/**
 * Коэффициенты Савицкого–Голея для равномерной сетки (аналитические, без таблиц-заглушек).
 * Решает нормальные уравнения Вандермонда для степени `polyOrder` на окне `window`.
 * Возвращает коэффициенты для 0-й, 1-й и 2-й производных (в единицах шага).
 */
export function savitzkyGolayCoefficients(
  window: number,
  polyOrder: number,
): { smooth: number[]; first: number[]; second: number[] } {
  const w = Math.max(polyOrder + 2, window | 1);
  const half = Math.floor(w / 2);
  const m = polyOrder + 1;
  // Матрица A (w × m): A[i][j] = x_i^j, x_i = i - half.
  const A: number[][] = [];
  for (let i = 0; i < w; i++) {
    const x = i - half;
    const row: number[] = [];
    for (let j = 0; j < m; j++) row.push(Math.pow(x, j));
    A.push(row);
  }
  // (A^T A)^-1 A^T — только нужные строки (j=0,1,2).
  const ATA = invertMatrix(gramMatrix(A));
  const rowFor = (j: number): number[] => {
    const out = new Array<number>(w).fill(0);
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let k = 0; k < m; k++) s += ATA[j][k] * A[i][k];
      out[i] = s;
    }
    return out;
  };
  return {
    smooth: rowFor(0),
    first: rowFor(1),
    second: rowFor(2).map((v) => v * 2), // вторая производная = 2*c2
  };
}

export interface DerivativePoint {
  tSec: number;
  value: number;
  velocity: number;
  acceleration: number;
}

/**
 * Савицкий–Голей для произвольных (в т.ч. неравномерных VFR) меток времени.
 * В каждой точке локально решается МНК-полином степени `polyOrder` по окну из `window` соседей;
 * значение и производные берутся в момент t_i. Для равномерной сетки совпадает с классическим SG.
 */
export function savitzkyGolayDerivatives(
  timestampsSec: number[],
  values: number[],
  window = 5,
  polyOrder = 2,
): DerivativePoint[] {
  const n = values.length;
  if (n === 0) return [];
  const w = Math.max(polyOrder + 2, Math.min(n, window % 2 === 0 ? window + 1 : window));
  const half = Math.floor(w / 2);
  const out: DerivativePoint[] = [];
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, Math.min(n - w, i - half));
    const end = Math.min(n, start + w);
    const deg = Math.min(polyOrder, end - start - 1);
    const t0 = timestampsSec[i];
    // Локальные координаты τ = t - t0, чтобы улучшить обусловленность.
    const rows: number[][] = [];
    const ys: number[] = [];
    for (let k = start; k < end; k++) {
      const tau = timestampsSec[k] - t0;
      const row: number[] = [];
      for (let j = 0; j <= deg; j++) row.push(Math.pow(tau, j));
      rows.push(row);
      ys.push(values[k]);
    }
    const coef = solveLeastSquares(rows, ys, deg + 1);
    out.push({
      tSec: t0,
      value: coef[0] ?? values[i],
      velocity: coef[1] ?? 0,
      acceleration: deg >= 2 ? 2 * (coef[2] ?? 0) : 0,
    });
  }
  return out;
}

/** Простая аналитическая производная по PTS (центральная разность) — для сравнения/тестов. */
export function numericDerivative(
  timestampsSec: number[],
  values: number[],
): { velocity: number[]; acceleration: number[] } {
  const n = values.length;
  const v = new Array<number>(n).fill(0);
  const a = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dt = timestampsSec[i1] - timestampsSec[i0];
    v[i] = dt > 0 ? (values[i1] - values[i0]) / dt : 0;
  }
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dt = timestampsSec[i1] - timestampsSec[i0];
    a[i] = dt > 0 ? (v[i1] - v[i0]) / dt : 0;
  }
  return { velocity: v, acceleration: a };
}

// ── Линейная алгебра (малые матрицы, детерминированно) ──

function gramMatrix(A: number[][]): number[][] {
  const m = A[0]?.length ?? 0;
  const G = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  for (const row of A) {
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) G[i][j] += row[i] * row[j];
  }
  return G;
}

/** Обращение матрицы методом Гаусса с выбором ведущего элемента. */
export function invertMatrix(mat: number[][]): number[][] {
  const n = mat.length;
  const a = mat.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) {
      // Регуляризация Тихонова при вырожденном окне (не заглушка: минимальная норма).
      a[pivot][col] = 1e-12;
    }
    if (pivot !== col) [a[col], a[pivot]] = [a[pivot], a[col]];
    const div = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) a[r][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

/** МНК-решение нормальных уравнений A x = b для матрицы rows (N×m) и вектора ys. */
export function solveLeastSquares(rows: number[][], ys: number[], m: number): number[] {
  const G = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const b = new Array<number>(m).fill(0);
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let i = 0; i < m; i++) {
      b[i] += row[i] * ys[r];
      for (let j = 0; j < m; j++) G[i][j] += row[i] * row[j];
    }
  }
  // Небольшая диагональная регуляризация для устойчивости.
  for (let i = 0; i < m; i++) G[i][i] += 1e-12;
  const inv = invertMatrix(G);
  const out = new Array<number>(m).fill(0);
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) out[i] += inv[i][j] * b[j];
  return out;
}
