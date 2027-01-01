/**
 * lab-filters.engine.ts — сохранённые фильтры таблицы анализов.
 *
 * Чистый слой: модель фильтра, безопасное хранение в localStorage
 * (`he_lab_filters_v1`) и применение критериев к строкам результатов.
 * Никакого React/DOM кроме localStorage (и тот в try/catch): экран только
 * рисует элементы управления и передаёт сюда значения.
 *
 * Категории маркеров (`LABS_SYSTEM_GROUPS` / `getLabsSystem`) живут здесь,
 * чтобы фильтр по системе не зависел от UI; `LabsUI` реэкспортирует их для
 * прежних импортёров (LabsScreen, LabsOverview, lab-marker-risks, тесты).
 */
import { boundProvesSide, type LabBound } from '../core/lab-bound';
import { isIsoDate } from '../core/local-date';

export const LAB_FILTERS_KEY = 'he_lab_filters_v1';
/** Сколько фильтров можно сохранить одновременно. */
export const LAB_FILTERS_LIMIT = 20;
export const LAB_FILTER_NAME_MAX = 80;

export const LABS_SYSTEM_GROUPS: Record<string, string[]> = {
  hepatic: [
    'ALT',
    'AST',
    'GGT',
    'ALP',
    'BILIRUBIN_TOTAL',
    'BIL',
    'ALB',
    'LDH',
    'BILIRUBIN_DIRECT',
    'BILIRUBIN_INDIRECT',
  ],
  renal: ['CREATININE', 'BUN', 'EGFR', 'PROTEIN_TOTAL', 'TP', 'UA', 'UACR', 'K', 'NA', 'CA', 'P', 'MG'],
  endocrine: [
    'TT',
    'TSH',
    'FT3',
    'FT4',
    'E2',
    'PRL',
    'LH',
    'FSH',
    'SHBG',
    'CORTISOL',
    'INS',
    'HOMA',
    'IGF1',
    'TOTAL_T3',
    'TOTAL_T4',
    'TG_AB',
    'TPO_AB',
    'THYROGLOBULIN',
  ],
  hematologic: [
    'HGB',
    'HCT',
    'PLT',
    'WBC',
    'RBC',
    'MCV',
    'MCH',
    'MCHC',
    'RDW',
    'IRON',
    'TRANSFERRIN',
    'TIBC',
    'TRANSFERRIN_SAT',
    'FERRITIN',
  ],
  cardio: [
    'LDL',
    'HDL',
    'TG',
    'CHOL',
    'APO_B',
    'APOB',
    'APO_A1',
    'APOA1',
    'NON_HDL',
    'LP_A',
    'CRP',
    'hsCRP',
    'FIBRINOGEN',
    'D_DIMER',
  ],
  metabolic: [
    'GLUCOSE',
    'GLU',
    'HBA1C',
    'INSULIN',
    'HOMA_IR',
    'VITD',
    'VITAMIN_D',
    'CALCIDIOL',
    'B12',
    'VITAMIN_B12',
    'FOLATE',
    'FOL',
  ],
  urinalysis: [
    'URINE_SG',
    'URINE_PH',
    'URINE_PROTEIN_QR',
    'URINE_GLUCOSE_QR',
    'URINE_KETONES_QR',
    'URINE_BILIRUBIN_QR',
    'UROBILINOGEN_QR',
    'URINE_NITRITE_QR',
    'URINE_LEU_QR',
    'URINE_BLOOD_QR',
    'URINE_LEU',
    'URINE_ERY',
    'URINE_EPITHELIAL',
    'URINE_CYLINDERS',
  ],
  reproductive: ['PSA', 'DHEA_S', 'AMH', 'INHIBIN_B', 'PROGESTERONE', 'DHT', 'FT', 'TESTOSTERONE', 'ESTRADIOL'],
  neuro: ['HOMOCYSTEINE', 'BDNF', 'SEROTONIN', 'DOPAMINE', 'GABA', 'VITAMIN_B12', 'FOLATE', 'FOL'],
};

export function getLabsSystem(code: string): string {
  const upper = (code || '').toUpperCase();
  for (const [sys, codes] of Object.entries(LABS_SYSTEM_GROUPS)) {
    if (codes.includes(upper)) return sys;
  }
  return 'other';
}

/** Флаг строки результата — тот же словарь, что у `getLabStatus`. */
export type LabFlag = 'normal' | 'high' | 'low' | 'unknown';
export const LAB_FILTER_FLAGS: readonly LabFlag[] = ['high', 'low', 'normal', 'unknown'];

export interface LabFilterCriteria {
  /** Поиск по названию или коду (без учёта регистра). */
  query?: string;
  /** Системы-категории (`getLabsSystem`); пусто — все системы. */
  categories?: string[];
  /** Какие флаги оставить; пусто — любые. */
  flags?: LabFlag[];
  /** Начало периода YYYY-MM-DD включительно. */
  dateFrom?: string;
  /** Конец периода YYYY-MM-DD включительно. */
  dateTo?: string;
  /** Только доказанные отклонения (`high`/`low`). */
  onlyAbnormal?: boolean;
}

export interface LabFilter extends LabFilterCriteria {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface LabFilterInput extends LabFilterCriteria {
  /** Если id совпал с сохранённым — обновить его, иначе создать новый. */
  id?: string;
  name: string;
}

/** Минимальная строка результата, по которой работает фильтр. */
export interface LabFilterRow {
  code: string;
  name?: string;
  date?: string;
  value?: number;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  bound?: LabBound;
  /** Категория строки; если нет — определяется по коду (`getLabsSystem`). */
  category?: string;
  /** Готовый флаг строки, если вызывающий уже посчитал его (пол/фаза/единицы). */
  flag?: LabFlag;
  isAbnormal?: boolean;
}

export interface ApplyLabFilterOptions<T extends LabFilterRow> {
  /** Посчитать флаг строки (например, с учётом пола и фазы цикла). */
  flagOf?: (row: T) => LabFlag | undefined;
  /** Посчитать категорию строки; по умолчанию `getLabsSystem(row.code)`. */
  categoryOf?: (row: T) => string | undefined;
}

let filterIdSeq = 0;

function nextFilterId(existing: LabFilter[]): string {
  const base = `lf_${Date.now().toString(36)}`;
  let id = '';
  do {
    filterIdSeq += 1;
    id = `${base}_${filterIdSeq.toString(36)}`;
  } while (existing.some((f) => f.id === id));
  return id;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function sanitizeCriteria(raw: unknown): LabFilterCriteria {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: LabFilterCriteria = { onlyAbnormal: src.onlyAbnormal === true };
  const query = asString(src.query);
  if (query) out.query = query;
  if (Array.isArray(src.categories)) {
    const categories = [
      ...new Set(
        src.categories
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.trim())
          .filter(Boolean),
      ),
    ];
    if (categories.length > 0) out.categories = categories;
  }
  if (Array.isArray(src.flags)) {
    const allowed = new Set<string>(LAB_FILTER_FLAGS);
    const flags = [...new Set(src.flags.filter((f): f is LabFlag => typeof f === 'string' && allowed.has(f)))];
    if (flags.length > 0) out.flags = flags;
  }
  if (typeof src.dateFrom === 'string' && isIsoDate(src.dateFrom)) out.dateFrom = src.dateFrom;
  if (typeof src.dateTo === 'string' && isIsoDate(src.dateTo)) out.dateTo = src.dateTo;
  return out;
}

function sanitizeStoredFilter(raw: unknown): LabFilter | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const id = asString(src.id);
  const name = asString(src.name);
  if (!id || !name) return null;
  const createdAt = asString(src.createdAt) || asString(src.updatedAt);
  const updatedAt = asString(src.updatedAt) || createdAt;
  return {
    ...sanitizeCriteria(src),
    id,
    name: name.slice(0, LAB_FILTER_NAME_MAX),
    createdAt,
    updatedAt,
  };
}

function readStoredFilters(): unknown[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LAB_FILTERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredFilters(filters: LabFilter[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(LAB_FILTERS_KEY, JSON.stringify(filters));
    return true;
  } catch {
    return false;
  }
}

function compareFilters(a: LabFilter, b: LabFilter): number {
  return (
    b.updatedAt.localeCompare(a.updatedAt) ||
    b.createdAt.localeCompare(a.createdAt) ||
    a.name.localeCompare(b.name, 'ru') ||
    a.id.localeCompare(b.id)
  );
}

/** Сохранённые фильтры: мусор в localStorage игнорируется, порядок детерминирован. */
export function listLabFilters(): LabFilter[] {
  const out: LabFilter[] = [];
  const seen = new Set<string>();
  for (const item of readStoredFilters()) {
    const filter = sanitizeStoredFilter(item);
    if (!filter || seen.has(filter.id)) continue;
    seen.add(filter.id);
    out.push(filter);
  }
  return out.sort(compareFilters);
}

/**
 * Создать или обновить сохранённый фильтр.
 *
 * Валидация: имя обязательно (после trim), не длиннее `LAB_FILTER_NAME_MAX`;
 * при создании нового сверх `LAB_FILTERS_LIMIT` бросается ошибка. Обновление
 * существующего фильтра лимит не расходует.
 */
export function saveLabFilter(input: LabFilterInput): LabFilter {
  const name = asString(input?.name);
  if (!name) throw new Error('Введите название фильтра');
  if (name.length > LAB_FILTER_NAME_MAX) {
    throw new Error(`Название фильтра длиннее ${LAB_FILTER_NAME_MAX} символов`);
  }
  const all = listLabFilters();
  const now = new Date().toISOString();
  const requestedId = asString(input?.id);
  const existingIdx = requestedId ? all.findIndex((f) => f.id === requestedId) : -1;
  let saved: LabFilter;
  if (existingIdx >= 0) {
    const prev = all[existingIdx];
    saved = {
      ...sanitizeCriteria(input),
      id: prev.id,
      name,
      createdAt: prev.createdAt || now,
      updatedAt: now,
    };
    all[existingIdx] = saved;
  } else {
    if (all.length >= LAB_FILTERS_LIMIT) {
      throw new Error(`Достигнут лимит сохранённых фильтров (${LAB_FILTERS_LIMIT})`);
    }
    saved = {
      ...sanitizeCriteria(input),
      id: nextFilterId(all),
      name,
      createdAt: now,
      updatedAt: now,
    };
    all.push(saved);
  }
  if (!writeStoredFilters(all.sort(compareFilters))) {
    throw new Error('Не удалось сохранить фильтр');
  }
  return saved;
}

/** Удалить фильтр по id. `true` — запись была и удалена. */
export function deleteLabFilter(id: string): boolean {
  const clean = asString(id);
  if (!clean) return false;
  const all = listLabFilters();
  const next = all.filter((f) => f.id !== clean);
  if (next.length === all.length) return false;
  return writeStoredFilters(next);
}

function finiteNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * Итоговый флаг строки: готовый флаг вызывающего → поле `flag` → границы
 * референса/знак бланка → `isAbnormal` → `unknown`.
 */
export function resolveLabRowFlag<T extends LabFilterRow>(row: T, opts?: ApplyLabFilterOptions<T>): LabFlag {
  const fromCallback = opts?.flagOf?.(row);
  if (fromCallback) return fromCallback;
  if (row.flag) return row.flag;
  const value = finiteNumber(row.value);
  if (value !== undefined) {
    const low = finiteNumber(row.refLow);
    const high = finiteNumber(row.refHigh);
    if (low !== undefined || high !== undefined) {
      if (row.bound) return boundProvesSide(row.bound, value, low, high) ?? 'unknown';
      if (high !== undefined && value > high) return 'high';
      if (low !== undefined && value < low) return 'low';
      return 'normal';
    }
  }
  if (row.isAbnormal === true) return 'high';
  if (row.isAbnormal === false) return 'normal';
  return 'unknown';
}

export type LabRangeSide = 'within' | 'below' | 'above';
export type LabRangeBounds = 'two-sided' | 'lower-only' | 'upper-only';

export interface LabRangePosition {
  /** Позиция маркера на мини-шкале 0–100 %; ниже/выше диапазона — у края (0 или 100). */
  pct: number;
  /** Сторона относительно референса; `within` — внутри (или удовлетворяет односторонней границе). */
  side: LabRangeSide;
  /** Какие границы заданы. */
  bounds: LabRangeBounds;
  refLow?: number;
  refHigh?: number;
}

/**
 * Позиция значения на мини-шкале референса `[refLow, refHigh]` — чистая функция
 * для отрисовки `data-lab-range` в строке результата.
 *
 * - обе границы: значение внутри — пропорционально 0–100 %, ниже/выше — у края
 *   (0 / 100) с соответствующей стороной; перевёрнутые границы (low > high)
 *   нормализуются; при low === high равенство даёт середину шкалы (50 %);
 * - только `refLow`: ниже границы — 0 % (`below`), иначе 100 % (`within`,
 *   «выше нижней границы»);
 * - только `refHigh`: зеркально — выше границы 100 % (`above`), иначе 0 % (`within`);
 * - нет границ или значение нечисловое → `null` (шкала не рисуется).
 *
 * Никаких медицинских вердиктов: только геометрия относительно референса.
 */
export function rangePosition(value: number, refLow?: number, refHigh?: number): LabRangePosition | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  let low = finiteNumber(refLow);
  let high = finiteNumber(refHigh);
  if (low !== undefined && high !== undefined && low > high) {
    const swap = low;
    low = high;
    high = swap;
  }
  if (low === undefined && high === undefined) return null;

  if (low !== undefined && high !== undefined) {
    if (value < low) return { pct: 0, side: 'below', bounds: 'two-sided', refLow: low, refHigh: high };
    if (value > high) return { pct: 100, side: 'above', bounds: 'two-sided', refLow: low, refHigh: high };
    const span = high - low;
    const pct = span > 0 ? ((value - low) / span) * 100 : 50;
    return {
      pct: Math.max(0, Math.min(100, pct)),
      side: 'within',
      bounds: 'two-sided',
      refLow: low,
      refHigh: high,
    };
  }

  if (low !== undefined) {
    if (value < low) return { pct: 0, side: 'below', bounds: 'lower-only', refLow: low };
    return { pct: 100, side: 'within', bounds: 'lower-only', refLow: low };
  }

  // Только верхняя граница — зеркально нижней.
  const upper = high as number;
  if (value > upper) return { pct: 100, side: 'above', bounds: 'upper-only', refHigh: upper };
  return { pct: 0, side: 'within', bounds: 'upper-only', refHigh: upper };
}

/**
 * Применить критерии фильтра к строкам результатов. Чистая функция: входные
 * массивы не меняются, порядок строк сохраняется. Пустой фильтр возвращает
 * копию всех строк.
 */
export function applyLabFilter<T extends LabFilterRow>(
  rows: readonly T[],
  filter?: LabFilterCriteria | null,
  opts?: ApplyLabFilterOptions<T>,
): T[] {
  if (!Array.isArray(rows)) return [];
  if (!filter) return rows.slice();
  const query = asString(filter.query).toLowerCase();
  const categories = Array.isArray(filter.categories) ? filter.categories.map((c) => asString(c)).filter(Boolean) : [];
  const allowedFlags = new Set<string>(LAB_FILTER_FLAGS);
  const flags = Array.isArray(filter.flags)
    ? filter.flags.filter((f): f is LabFlag => typeof f === 'string' && allowedFlags.has(f))
    : [];
  const dateFrom = typeof filter.dateFrom === 'string' && isIsoDate(filter.dateFrom) ? filter.dateFrom : '';
  const dateTo = typeof filter.dateTo === 'string' && isIsoDate(filter.dateTo) ? filter.dateTo : '';
  const onlyAbnormal = filter.onlyAbnormal === true;

  return rows.filter((row) => {
    if (!row) return false;
    if (query) {
      const haystack = `${row.name ?? ''} ${row.code ?? ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (categories.length > 0) {
      const category = opts?.categoryOf?.(row) ?? row.category ?? getLabsSystem(row.code);
      if (!categories.includes(category)) return false;
    }
    if (onlyAbnormal || flags.length > 0) {
      const flag = resolveLabRowFlag(row, opts);
      if (onlyAbnormal && flag !== 'high' && flag !== 'low') return false;
      if (flags.length > 0 && !flags.includes(flag)) return false;
    }
    if (dateFrom || dateTo) {
      const date = typeof row.date === 'string' ? row.date.slice(0, 10) : '';
      if (!date) return false;
      if (dateFrom && date < dateFrom) return false;
      if (dateTo && date > dateTo) return false;
    }
    return true;
  });
}
