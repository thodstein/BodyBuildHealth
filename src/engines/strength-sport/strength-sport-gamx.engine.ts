/**
 * strength-sport-gamx.engine.ts — GAMX, официальная система очков IWF (с 22.04.2026).
 *
 * GAMX = qnorm(pBCCG(total)) * 100 + 1000, где pBCCG — усечённая и нормированная CDF
 * Box-Cox Cole and Green (R gamlss.dist::pBCCG). Параметры (mu, sigma, nu) берутся из
 * таблиц OWLCMS GAMX2 (senior total) и линейно интерполируются по массе тела, шаг 0.1 кг.
 *
 * Варианты GAMX: senior — статический импорт src/data/gamx; GAMX-A (13–40 лет),
 * GAMX-U (7–20) и GAMX-M (30–95 муж / 30–90 жен) — таблицы public/gamx, грузятся
 * лениво через fetch и кэшируются по variant+sex. В age-таблицах масса тела
 * округляется как R round(x, 1), затем берётся строка точного возраста (clamp к
 * границам), как в OWLCMS GAMX2.java при INTERPOLATE_AGE_TABLES=false.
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

function isFemale(sex?: string): boolean {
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

// ─── Возрастные варианты GAMX (GAMX-A / GAMX-U / GAMX-M) ───

export type GAMXVariantId = 'senior' | 'age_adjusted' | 'u17' | 'masters';

export interface GAMXVariantInfo {
  id: GAMXVariantId;
  label: string;
  short: string;
  table: 'sen' | 'age' | 'u17' | 'mas';
  ages: [number, number] | null;
  note: string;
}

export const GAMX_VARIANTS: GAMXVariantInfo[] = [
  {
    id: 'senior',
    label: 'GAMX senior',
    short: 'senior',
    table: 'sen',
    ages: null,
    note: 'Senior total без возрастной поправки; таблица встроена в приложение (offline).',
  },
  {
    id: 'age_adjusted',
    label: 'GAMX-A',
    short: 'A',
    table: 'age',
    ages: [13, 40],
    note: 'GAMX-A: возрастная поправка 13–40 лет; таблица public/gamx.',
  },
  {
    id: 'u17',
    label: 'GAMX-U',
    short: 'U17',
    table: 'u17',
    ages: [7, 20],
    note: 'GAMX-U: U17, 7–20 лет; таблица public/gamx.',
  },
  {
    id: 'masters',
    label: 'GAMX-M',
    short: 'M',
    table: 'mas',
    ages: [30, 95],
    note: 'GAMX-M: masters 30–95 лет у мужчин, 30–90 у женщин; таблица public/gamx.',
  },
];

/** Границы массы тела таблицы варианта (для UI-предупреждения о clamp). */
export function gamxBodyweightRange(variant: GAMXVariantId, _sex: string): [number, number] {
  if (variant === 'u17') return [25, 180];
  if (variant === 'age_adjusted') return [30, 190];
  return [40, 190];
}

/** Официальные возрастные границы варианта; female masters — 30–90. */
export function gamxVariantAges(variant: GAMXVariantId, sex?: string): [number, number] | null {
  const info = GAMX_VARIANTS.find((v) => v.id === variant);
  if (!info?.ages) return null;
  if (variant === 'masters' && isFemale(sex)) return [30, 90];
  return info.ages;
}

/** Происхождение возрастных таблиц: IWF + OWLCMS GAMX2 + reference-калькулятор huebner. */
export const GAMX_AGE_GROUP_SOURCE =
  'IWF GAMX: GAMX-A (age-adjusted 13–40), GAMX-U (U17 7–20), GAMX-M (masters 30–95 men / 30–90 women) — ' +
  'BCCG formula and age-group total parameter tables from OWLCMS GAMX2 (NPOSL-3.0, ' +
  'Copyright © 2009-present Jean-François Lamy), matching huebner.shinyapps.io GAMX/GAMX_teams calculators; ' +
  'see src/data/gamx/README.md';

/** Строка возрастной таблицы OWLCMS: [age, bodyMassKg, mu, sigma, nu]. */
export interface GamxAgeRow {
  age: number;
  bw: number;
  mu: number;
  sigma: number;
  nu: number;
}

/**
 * R round(x, 1) из OWLCMS GAMX2.roundToTenthLikeR: ближайшая десятая, при ровно
 * половине — чётная десятая. Наивный Math.round(x*10)/10 здесь неверен (60.35 → 60.4,
 * 85.35 → 85.3), и reference-кейсы это проверяют.
 */
function roundBodyMassLikeR(x: number): number {
  const lowTenths = Math.floor(x * 10);
  const low = lowTenths / 10;
  const high = Math.ceil(x * 10) / 10;
  const toLow = x - low;
  const toHigh = high - x;
  if (toLow < toHigh) return low;
  if (toHigh < toLow) return high;
  return lowTenths % 2 === 0 ? low : high;
}

/**
 * Параметры BCCG возрастной таблицы: clamp возраста к границам, масса тела как
 * R round(x, 1), clamp к диапазону строк этого возраста, затем точная строка или
 * линейная интерполяция между соседними массами (OWLCMS GAMX2.interpolateParams).
 */
export function lookupGamxAgeParams(
  rows: GamxAgeRow[],
  age: number,
  bodyweightKg: number,
): { mu: number; sigma: number; nu: number } | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  if (!Number.isFinite(age) || !Number.isFinite(bodyweightKg) || bodyweightKg <= 0) return null;

  const minAge = rows[0].age;
  const maxAge = rows[rows.length - 1].age;
  const clampedAge = Math.min(Math.max(age, minAge), maxAge);
  const roundedBw = roundBodyMassLikeR(bodyweightKg);

  let first = -1;
  let last = -1;
  for (let i = 0; i < rows.length; i++) {
    const rowAge = rows[i].age;
    if (Math.abs(rowAge - clampedAge) < 0.01) {
      if (first < 0) first = i;
      last = i;
    } else if (first >= 0 && rowAge > clampedAge) {
      break;
    }
  }
  if (first < 0 || last < first) return null;

  const minBw = rows[first].bw;
  const maxBw = rows[last].bw;
  const bw = Math.min(Math.max(roundedBw, minBw), maxBw);

  let low = rows[first];
  let high = rows[first];
  for (let i = first; i <= last; i++) {
    const row = rows[i];
    if (row.bw <= bw) low = row;
    if (row.bw >= bw) {
      high = row;
      break;
    }
  }

  if (Math.abs(high.bw - low.bw) < 1e-10) {
    return { mu: low.mu, sigma: low.sigma, nu: low.nu };
  }

  const lowRatio = bw - low.bw;
  const highRatio = high.bw - bw;
  const denom = lowRatio + highRatio;
  if (!(denom > 0)) return { mu: low.mu, sigma: low.sigma, nu: low.nu };

  return {
    mu: (highRatio * low.mu + lowRatio * high.mu) / denom,
    sigma: (highRatio * low.sigma + lowRatio * high.sigma) / denom,
    nu: (highRatio * low.nu + lowRatio * high.nu) / denom,
  };
}

/** GAMX по возрастной таблице: та же формула и округление, что у senior calcGAMX. */
export function calcGAMXFromRows(
  rows: GamxAgeRow[],
  totalKg: number,
  bodyweightKg: number,
  age: number,
): number | null {
  if (!Number.isFinite(totalKg) || totalKg <= 0) return null;
  if (!Number.isFinite(bodyweightKg) || bodyweightKg <= 0) return null;
  if (!Number.isFinite(age)) return null;

  const params = lookupGamxAgeParams(rows, age, bodyweightKg);
  if (!params) return null;
  const { mu, sigma, nu } = params;
  if (!(mu > 0) || !(sigma > 0)) return null;

  const p = pBCCG(totalKg, mu, sigma, nu);
  if (p == null || p <= 0 || p >= 1) return null;

  const z = qnorm(p);
  if (!Number.isFinite(z)) return null;
  return Math.round((z * 100 + 1000) * 100) / 100;
}

const GAMX_TABLE_CACHE = new Map<string, Promise<GamxAgeRow[]>>();

function gamxTableFile(variant: GAMXVariantId, sex: string): string | null {
  const suffix = isFemale(sex) ? 'wom' : 'men';
  switch (variant) {
    case 'age_adjusted':
      return `params-total-age-${suffix}.json`;
    case 'u17':
      return `params-total-u17-${suffix}.json`;
    case 'masters':
      return `params-total-mas-${suffix}.json`;
    default:
      return null;
  }
}

function parseGamxAgeRows(raw: unknown, file: string): GamxAgeRow[] {
  if (!Array.isArray(raw)) throw new Error(`GAMX: таблица ${file} повреждена — ожидается JSON-массив строк`);
  if (raw.length === 0) throw new Error(`GAMX: таблица ${file} пуста`);
  return raw.map((row, i) => {
    if (!Array.isArray(row) || row.length < 5) {
      throw new Error(`GAMX: таблица ${file}, строка ${i + 1}: ожидается [age, bodyMass, mu, sigma, nu]`);
    }
    const values = row.slice(0, 5).map(Number);
    if (!values.every((v) => Number.isFinite(v))) {
      throw new Error(`GAMX: таблица ${file}, строка ${i + 1}: нечисловые параметры`);
    }
    return {
      age: values[0],
      bw: values[1],
      mu: values[2],
      sigma: values[3],
      nu: values[4],
    };
  });
}

/**
 * Ленивая загрузка возрастной таблицы из public/gamx (fetch по document.baseURI).
 * Кэш — Map по variant+sex; ошибка сети/HTTP не кэшируется, чтобы можно было повторить.
 * Senior не грузится: он статически импортирован в calcGAMX.
 */
export async function loadGAMXTable(
  variant: GAMXVariantId,
  sex: string,
  fetchImpl?: typeof fetch,
): Promise<GamxAgeRow[]> {
  const file = gamxTableFile(variant, sex);
  if (!file) {
    throw new Error('GAMX senior: таблица встроена статически, используйте calcGAMX()');
  }

  const key = `${variant}:${isFemale(sex) ? 'wom' : 'men'}`;
  const cached = GAMX_TABLE_CACHE.get(key);
  if (cached) return cached;

  const load = (async () => {
    // Версия сборки в query: после обновления приложения SW не отдаст старую таблицу.
    const version = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev';
    const base = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/';
    const url = new URL(`gamx/${file}?v=${version}`, base).href;
    const res = fetchImpl ? await fetchImpl(url) : await globalThis.fetch(url);
    if (!res.ok) {
      throw new Error(`GAMX: таблица ${file} недоступна (HTTP ${res.status}); файл должен лежать в public/gamx`);
    }
    return parseGamxAgeRows(await res.json(), file);
  })();

  // Держим не больше 4 таблиц: одна masters-таблица — ~100k строк,
  // шесть распарсенных таблиц на слабом WebView дают десятки МБ.
  if (GAMX_TABLE_CACHE.size >= 4) {
    const oldest = GAMX_TABLE_CACHE.keys().next().value;
    if (oldest) GAMX_TABLE_CACHE.delete(oldest);
  }
  GAMX_TABLE_CACHE.set(key, load);
  try {
    return await load;
  } catch (e) {
    // Не удаляем чужой (более новый) promise, если этот ключ уже перезаписан.
    if (GAMX_TABLE_CACHE.get(key) === load) GAMX_TABLE_CACHE.delete(key);
    throw e;
  }
}

/**
 * GAMX любого варианта. Senior считается синхронно через calcGAMX (без fetch);
 * для A/U17/M возраст обязателен, иначе null. Сеть — только при первом выборе варианта.
 */
export async function calcGAMXVariant(
  totalKg: number,
  bodyweightKg: number,
  sex: string,
  variant: GAMXVariantId,
  age?: number | null,
  fetchImpl?: typeof fetch,
): Promise<number | null> {
  if (variant === 'senior') return calcGAMX(totalKg, bodyweightKg, sex);
  if (typeof age !== 'number' || !Number.isFinite(age) || age <= 0) return null;
  const rows = await loadGAMXTable(variant, sex, fetchImpl);
  return calcGAMXFromRows(rows, totalKg, bodyweightKg, age);
}
