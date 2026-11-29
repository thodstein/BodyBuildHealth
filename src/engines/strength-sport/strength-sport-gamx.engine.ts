/**
 * strength-sport-gamx.engine.ts — GAMX, официальная система очков IWF (с 22.04.2026).
 *
 * GAMX = qnorm(pBCCG(total)) * 100 + 1000, где pBCCG — усечённая и нормированная CDF
 * Box-Cox Cole and Green (R gamlss.dist::pBCCG). Параметры (mu, sigma, nu) берутся из
 * таблиц OWLCMS GAMX2 (senior total) и линейно интерполируются по массе тела, шаг 0.1 кг.
 * Движок автономный: ничего не импортирует из finalize/attempts, без UI и storage.
 *
 * Источник: https://iwf.sport/2026/04/22/iwf-introduces-gamx-as-a-new-official-points-system/
 * Эталон формулы и таблиц: OWLCMS GAMX2.java / GAMX2_SPEC.md (NPOSL-3.0), см. src/data/gamx/README.md.
 */
import menTable from '../../data/gamx/params-total-sen-men.json';
import womTable from '../../data/gamx/params-total-sen-wom.json';

/** Строка таблицы OWLCMS: [bodyMassKg, mu, sigma, nu]. */
type GamxRow = [number, number, number, number];

const MEN = menTable as GamxRow[];
const WOMEN = womTable as GamxRow[];

/** Шаг массы тела в таблицах OWLCMS — ровно 0.1 кг. */
const BM_STEP = 0.1;

export const GAMX_SOURCE =
  'IWF GAMX official points system (announced 2026-04-22): ' +
  'https://iwf.sport/2026/04/22/iwf-introduces-gamx-as-a-new-official-points-system/ — ' +
  'BCCG formula and SENIOR total parameter tables from OWLCMS GAMX2 (NPOSL-3.0), see src/data/gamx/README.md';

/**
 * GAMX-очки по официальной системе IWF (BCCG, таблицы senior total).
 *
 * @param totalKg      сумма рывка и толчка, кг
 * @param bodyweightKg масса тела, кг (clamp 40..190 по границам таблицы)
 * @param sex          'female'/'жен' → женская таблица, иначе мужская
 * @returns очки с округлением до 2 знаков; null на невалидных входах
 */
export function calcGAMX(totalKg: number, bodyweightKg: number, sex: string): number | null {
  if (!Number.isFinite(totalKg) || totalKg <= 0) return null;
  if (!Number.isFinite(bodyweightKg) || bodyweightKg <= 0) return null;

  const table = isFemale(sex) ? WOMEN : MEN;
  const { mu, sigma, nu } = paramsAtBodyweight(table, bodyweightKg);
  if (!(mu > 0) || !(sigma > 0)) return null;

  const p = pBCCG(totalKg, mu, sigma, nu);
  // Официальная реализация принимает только p внутри (0, 1): край → null, а не 0.
  if (p == null || p <= 0 || p >= 1) return null;

  const z = qnorm(p);
  if (!Number.isFinite(z)) return null;
  return Math.round((z * 100 + 1000) * 100) / 100;
}

function isFemale(sex: string): boolean {
  const s = String(sex ?? '')
    .trim()
    .toLowerCase();
  return s === 'female' || s.startsWith('жен');
}

/**
 * Параметры BCCG на массе тела: clamp к диапазону таблицы и линейная интерполяция
 * между соседними строками (формула OWLCMS GAMX2 §1).
 */
function paramsAtBodyweight(table: GamxRow[], bodyweightKg: number): { mu: number; sigma: number; nu: number } {
  const n = table.length;
  const minBm = table[0][0];
  const maxBm = table[n - 1][0];
  const bw = Math.min(Math.max(bodyweightKg, minBm), maxBm);

  let i = Math.floor((bw - minBm) / BM_STEP + 1e-9);
  if (i < 0) i = 0;
  if (i > n - 2) i = n - 2;

  const lo = table[i];
  const hi = table[i + 1];
  const lowRatio = bw - lo[0];
  const highRatio = hi[0] - bw;
  const denom = lowRatio + highRatio;
  if (!(denom > 0)) return { mu: lo[1], sigma: lo[2], nu: lo[3] };

  return {
    mu: (highRatio * lo[1] + lowRatio * hi[1]) / denom,
    sigma: (highRatio * lo[2] + lowRatio * hi[2]) / denom,
    nu: (highRatio * lo[3] + lowRatio * hi[3]) / denom,
  };
}

/**
 * Усечённая/нормированная CDF BCCG (R gamlss.dist::pBCCG):
 * z = ((y/mu)^nu − 1)/(nu·sigma), при |nu| < 1e-10 — log(y/mu)/sigma;
 * p = (Φ(z) − Φ(−1/(sigma·|nu|))·[nu>0]) / Φ(1/(sigma·|nu|)).
 */
function pBCCG(totalKg: number, mu: number, sigma: number, nu: number): number | null {
  if (!Number.isFinite(totalKg) || totalKg <= 0) return null;

  const z = Math.abs(nu) < 1e-10 ? Math.log(totalKg / mu) / sigma : (Math.pow(totalKg / mu, nu) - 1) / (nu * sigma);

  const fy1 = normalCdf(z);
  const fy2 = nu > 0 ? normalCdf(-1 / (sigma * Math.abs(nu))) : 0;
  const fy3 = normalCdf(1 / (sigma * Math.abs(nu)));
  if (!(fy3 > 0)) return null;

  const p = (fy1 - fy2) / fy3;
  return Number.isFinite(p) ? p : null;
}

/** Стандартная нормальная CDF: Φ(x) = 0.5 · erfc(−x/√2). */
function normalCdf(x: number): number {
  return 0.5 * erfc(-x / Math.SQRT2);
}

/**
 * Дополнительная функция ошибок erfc(x) — приближение Чебышёва из Numerical Recipes
 * 3rd ed. (erfccheb). Относительная погрешность ~1e-15 в рабочем диапазоне |z| ≤ 5,
 * то есть заметно точнее требуемых 1e-7; без внешних зависимостей.
 */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 2 / (2 + z);
  const ty = 4 * t - 2;
  const cof = [
    -1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2, -9.561514786808631e-3, -9.46595344482036e-4,
    3.66839497852761e-4, 4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.30365583558e-6, 1.5626441722e-8,
    -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9, -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12,
    -6.886027e-12, 8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15, -9.4e-17, 1.21e-16,
    -2.8e-17,
  ];
  let d = 0;
  let dd = 0;
  for (let j = cof.length - 1; j > 0; j--) {
    const tmp = d;
    d = ty * d - dd + cof[j];
    dd = tmp;
  }
  const ans = t * Math.exp(-z * z + 0.5 * (cof[0] + ty * d) - dd);
  return x >= 0 ? ans : 2 - ans;
}

/**
 * Обратная стандартная нормальная CDF (P. J. Acklam). Относительная погрешность
 * ≤ 1.15e-9 — точнее, чем нужно для допуска 0.02 очка; без итераций.
 */
function qnorm(p: number): number {
  if (!(p > 0) || !(p < 1)) return NaN;

  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1,
    2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968,
    2.938163982698783,
  ];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p > 1 - pLow) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return (
      -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}
