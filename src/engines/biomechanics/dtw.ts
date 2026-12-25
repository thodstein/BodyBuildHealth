/**
 * dtw.ts — Dynamic Time Warping для синхронизации временных рядов суставных углов
 * и фаз выполнения (0% старт → 50% нижняя точка → 100% финиш).
 */

export interface DtwResult {
  /** Нормированная стоимость выравнивания (среднее расстояние по пути). */
  distance: number;
  /** Путь сопоставления пар индексов [i из A, j из B]. */
  path: Array<[number, number]>;
  /** Для каждого индекса A — соответствующий индекс B (монотонно не убывает). */
  mapAtoB: number[];
  /** Для каждого индекса B — соответствующий индекс A. */
  mapBtoA: number[];
}

export type DistanceFn = (a: number | number[], b: number | number[]) => number;

function defaultDistance(a: number | number[], b: number | number[]): number {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b);
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.min(a.length, b.length);
    let s = 0;
    for (let i = 0; i < n; i++) s += (a[i] - b[i]) ** 2;
    return Math.sqrt(s);
  }
  return 0;
}

/**
 * Классический DTW с опциональным окном Сако–Чибы.
 * Сложность O(n·m), память O(n·m) — для рядов видео (десятки тысяч кадров) вызывающая сторона
 * может предварительно ресемплировать до 300–600 точек фазы.
 */
export function dtw(
  seriesA: Array<number | number[]>,
  seriesB: Array<number | number[]>,
  opts?: { window?: number; distance?: DistanceFn },
): DtwResult {
  const n = seriesA.length;
  const m = seriesB.length;
  if (n === 0 || m === 0) {
    return { distance: Infinity, path: [], mapAtoB: [], mapBtoA: [] };
  }
  const dist = opts?.distance ?? defaultDistance;
  const win = opts?.window ?? Math.max(n, m);
  const inf = Number.POSITIVE_INFINITY;
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(inf));
  const prev: Array<Array<0 | 1 | 2 | 3>> = Array.from({ length: n + 1 }, () =>
    new Array<0 | 1 | 2 | 3>(m + 1).fill(0),
  );
  cost[0][0] = 0;

  const band = Math.max(win, Math.abs(n - m));
  for (let i = 1; i <= n; i++) {
    const center = Math.round((i * m) / n);
    const jStart = Math.max(1, center - band);
    const jEnd = Math.min(m, center + band);
    for (let j = jStart; j <= jEnd; j++) {
      const d = dist(seriesA[i - 1], seriesB[j - 1]);
      let best = cost[i - 1][j - 1];
      let dir: 1 | 2 | 3 = 1; // diagonal
      if (cost[i - 1][j] < best) {
        best = cost[i - 1][j];
        dir = 2; // up (A progresses)
      }
      if (cost[i][j - 1] < best) {
        best = cost[i][j - 1];
        dir = 3; // left (B progresses)
      }
      cost[i][j] = d + best;
      prev[i][j] = dir;
    }
  }

  const path: Array<[number, number]> = [];
  let i = n;
  let j = m;
  let guard = 0;
  while ((i > 0 || j > 0) && guard++ < n + m + 10) {
    path.push([Math.max(0, i - 1), Math.max(0, j - 1)]);
    if (i === 0) {
      j -= 1;
      continue;
    }
    if (j === 0) {
      i -= 1;
      continue;
    }
    const dir = prev[i][j];
    if (dir === 1) {
      i -= 1;
      j -= 1;
    } else if (dir === 2) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  path.reverse();

  const mapAtoB = new Array<number>(n).fill(-1);
  const mapBtoA = new Array<number>(m).fill(-1);
  let sum = 0;
  for (const [a, b] of path) {
    if (mapAtoB[a] < 0) mapAtoB[a] = b;
    if (mapBtoA[b] < 0) mapBtoA[b] = a;
    sum += dist(seriesA[a], seriesB[b]);
  }
  // Заполняем пропуски (края/непокрытые окном индексы) ближайшими известными соседями.
  for (let k = 0, prevV = 0; k < n; k++) {
    if (mapAtoB[k] < 0) mapAtoB[k] = prevV;
    prevV = mapAtoB[k];
  }
  for (let k = n - 1, nextV = m - 1; k >= 0; k--) {
    if (mapAtoB[k] < 0) mapAtoB[k] = nextV;
    nextV = mapAtoB[k];
  }
  for (let k = 0, prevV = 0; k < m; k++) {
    if (mapBtoA[k] < 0) mapBtoA[k] = prevV;
    prevV = mapBtoA[k];
  }
  for (let k = m - 1, nextV = n - 1; k >= 0; k--) {
    if (mapBtoA[k] < 0) mapBtoA[k] = nextV;
    nextV = mapBtoA[k];
  }
  return {
    distance: path.length ? sum / path.length : cost[n][m] / Math.max(1, n + m),
    path,
    mapAtoB,
    mapBtoA,
  };
}

/** Линейная интерполяция значения B в моменте, соответствующем индексу A (по пути DTW). */
export function warpSeriesBToA(valuesB: number[], alignment: DtwResult): number[] {
  return alignment.mapAtoB.map((j) => valuesB[Math.max(0, Math.min(valuesB.length - 1, j))] ?? 0);
}

/** Синхронизация фаз 0..1 по нормализованному времени (для сравнения «До/После»). */
export function resampleToPhase(values: number[], count = 100): number[] {
  if (!values.length) return new Array<number>(count).fill(0);
  if (values.length === 1) return new Array<number>(count).fill(values[0]);
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    const pos = (k / (count - 1)) * (values.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(values.length - 1, i0 + 1);
    const f = pos - i0;
    out.push(values[i0] * (1 - f) + values[i1] * f);
  }
  return out;
}
