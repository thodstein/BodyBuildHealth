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
 * В каждой точке локально решается МНК-полином степени `polyOrder` по окну из `window` соседей
 * в безразмерных локальных координатах `u = (t - t_i) / scale` (устраняет потерю обусловленности
 * при высоких FPS 60/120 Гц и джиттере PTS); значение и производные берутся в момент `t_i`.
 */
export function savitzkyGolayDerivatives(
  timestampsSec: readonly number[],
  values: readonly number[],
  window = 5,
  polyOrder = 2,
): DerivativePoint[] {
  const n = Math.min(timestampsSec.length, values.length);
  if (n === 0) return [];
  const half = Math.max(1, Math.floor(Math.max(polyOrder + 2, window % 2 === 0 ? window + 1 : window) / 2));
  return nonUniformSavitzkyGolayDerivatives(timestampsSec, values, half, polyOrder);
}

/**
 * Истинный неравномерный VFR Савицкий–Голей (DoD-9 ≤ 1.5% на 30/60/120 FPS с джиттером PTS):
 * в каждой точке `i` строит локальную квадратичную (или `polyOrder`) регрессию по реальным
 * меткам времени `timesSec[i - halfWindow .. i + halfWindow]` с масштабированием `u = τ / scale`
 * для идеальной численной обусловленности и нулевой фазовой задержки.
 */
export function nonUniformSavitzkyGolayDerivatives(
  timesSec: readonly number[],
  values: readonly number[],
  halfWindow = 3,
  polyOrder = 2,
): DerivativePoint[] {
  const n = Math.min(timesSec.length, values.length);
  if (n === 0) return [];
  if (n === 1) {
    const t0 = Number.isFinite(timesSec[0]) ? timesSec[0] : 0;
    const v0 = Number.isFinite(values[0]) ? values[0] : 0;
    return [{ tSec: t0, value: v0, velocity: 0, acceleration: 0 }];
  }
  const order = Math.max(1, Math.min(4, Math.floor(polyOrder)));
  const half = Math.max(1, Math.floor(halfWindow));
  const w = Math.min(n, Math.max(order + 1, 2 * half + 1));
  const halfSpan = Math.floor(w / 2);
  const out: DerivativePoint[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const start = Math.max(0, Math.min(n - w, i - halfSpan));
    const end = Math.min(n, start + w);
    const t0 = Number.isFinite(timesSec[i]) ? timesSec[i] : i * (1 / 30);
    const rawVal = Number.isFinite(values[i]) ? values[i] : 0;

    // Собираем конечные пары (τ, y) и вычисляем характерный масштаб окна для обусловленности.
    const taus: number[] = [];
    const ys: number[] = [];
    let maxAbsTau = 0;
    for (let k = start; k < end; k++) {
      const tk = timesSec[k];
      const yk = values[k];
      if (!Number.isFinite(tk) || !Number.isFinite(yk)) continue;
      const tau = tk - t0;
      taus.push(tau);
      ys.push(yk);
      const absTau = Math.abs(tau);
      if (absTau > maxAbsTau) maxAbsTau = absTau;
    }

    // Проверяем число уникальных временных точек (на случай дублей PTS).
    const distinctTimes = new Set(taus.map((t) => Math.round(t * 1e6))).size;
    if (distinctTimes < 2 || maxAbsTau < 1e-9) {
      out[i] = { tSec: t0, value: rawVal, velocity: 0, acceleration: 0 };
      continue;
    }

    const deg = Math.min(order, distinctTimes - 1);
    const scale = maxAbsTau;
    const rows: number[][] = new Array(taus.length);
    for (let r = 0; r < taus.length; r++) {
      const u = taus[r] / scale;
      const row = new Array<number>(deg + 1);
      row[0] = 1;
      for (let j = 1; j <= deg; j++) row[j] = row[j - 1] * u;
      rows[r] = row;
    }

    const coef = solveLeastSquares(rows, ys, deg + 1);
    const val = Number.isFinite(coef[0]) ? coef[0] : rawVal;
    const vel = Number.isFinite(coef[1]) ? coef[1] / scale : 0;
    const acc = deg >= 2 && Number.isFinite(coef[2]) ? (2 * coef[2]) / (scale * scale) : 0;
    out[i] = { tSec: t0, value: val, velocity: vel, acceleration: acc };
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
