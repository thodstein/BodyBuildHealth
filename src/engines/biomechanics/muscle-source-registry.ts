/**
 * muscle-source-registry.ts — honest-справочник проверенных мышечных параметров для 73 `proposed`-пучков
 * полного тела (`full-body-muscles.json`, `engine === 'proposed'`).
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ:
 * - Это ТОЛЬКО справочник данных с provenance (sourceId + muscleName); движок активации/силы
 *   (`full-body.ts`, `muscles.ts`, `simulator.ts`) его ПОКА НЕ использует. Наличие записи здесь не
 *   означает, что пучок реализован в физическом ядре или в `MUSCLE_CATALOG`.
 * - Каждое значение имеет `sourceId` (запись в `sources`); значения разных моделей/источников не
 *   смешиваются и не усредняются. Расхождения (например, Rajagopal2023 vs Ruggiero2016, DSEM vs Zhang2024,
 *   MoBL-ARMS vs wrist.osim) остаются отдельными значениями или фиксируются в `notes`.
 * - OpenSim `.osim` распарсены как XML без OpenSim runtime: из них взяты `max_isometric_force` (FMAX_N),
 *   `optimal_fiber_length` (OPTIMAL_FIBER_LENGTH_M) и `pennation_angle_at_optimal` (PENNATION_RAD).
 *   Моментные плечи в `.osim` числами не хранятся (вычисляются runtime по геометрии), поэтому
 *   `MOMENT_ARM_MM` есть только из статей (Zhang 2024, Synek 2019, Lee 2015).
 * - `NOT_FOUND` означает «в проверенных источниках нет проверяемых числовых данных», а не отсутствие
 *   данных в литературе вообще. Нулевая pennation модели не сохраняется (в реестре только положительные
 *   значения).
 * - Единицы: PCSA_CM2 → cm2, FMAX_N → N, OPTIMAL_FIBER_LENGTH_M / FASCICLE_LENGTH_M → m,
 *   PENNATION_RAD → rad, MOMENT_ARM_MM → mm, VOLUME_CM3 → cm3 (поле `unit` дублирует metric).
 * - Модуль детерминирован: без `Date.now`/`Math.random`; экспортируемые константы заморожены, функции
 *   возвращают копии и не мутируют внутренние данные.
 */
import rawRegistry from '../../data/biomechanics/full-body-muscle-sources.json';

export type MuscleSourceMetric =
  | 'PCSA_CM2'
  | 'FMAX_N'
  | 'OPTIMAL_FIBER_LENGTH_M'
  | 'PENNATION_RAD'
  | 'MOMENT_ARM_MM'
  | 'VOLUME_CM3'
  | 'FASCICLE_LENGTH_M';

export type MuscleSourceStatus = 'SOURCED' | 'NOT_FOUND';

export const MUSCLE_SOURCE_METRICS: readonly MuscleSourceMetric[] = [
  'PCSA_CM2',
  'FMAX_N',
  'OPTIMAL_FIBER_LENGTH_M',
  'PENNATION_RAD',
  'MOMENT_ARM_MM',
  'VOLUME_CM3',
  'FASCICLE_LENGTH_M',
];

export const MUSCLE_SOURCE_METRIC_UNIT: Readonly<Record<MuscleSourceMetric, string>> = {
  PCSA_CM2: 'cm2',
  FMAX_N: 'N',
  OPTIMAL_FIBER_LENGTH_M: 'm',
  PENNATION_RAD: 'rad',
  MOMENT_ARM_MM: 'mm',
  VOLUME_CM3: 'cm3',
  FASCICLE_LENGTH_M: 'm',
};

export interface MuscleSourceValue {
  metric: MuscleSourceMetric;
  /** Среднее (или единственное значение) в единицах metric; смотри `unit`. */
  value: number;
  unit: string;
  sourceId: string;
  /** Имя элемента/мышцы в источнике (например, `piri_r`, `glmin1_r`, `SUPSP`). */
  muscleName?: string;
  /** Стандартное отклонение (SD) в тех же единицах, если источник его даёт; `value` — среднее. */
  sd?: number;
  /** Сустав для MOMENT_ARM_MM (например, `MCP`, `PIP`, `DIP`, `SHOULDER`). */
  joint?: string;
  /** Контекст: конверсия единиц, n, сторона/компартмент, конфликт источников. */
  note?: string;
}

export interface MuscleSourceEntry {
  bundleId: string;
  status: MuscleSourceStatus;
  values: MuscleSourceValue[];
  notes: string;
}

export interface MuscleSourceCitation {
  label: string;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  url?: string;
  model?: string;
  sample?: string;
  licenseNote?: string;
  note?: string;
}

export interface MuscleSourceRegistry {
  schemaVersion: 1;
  note: string;
  sources: Record<string, MuscleSourceCitation>;
  bundles: MuscleSourceEntry[];
}

export interface MuscleSourceCoverage {
  readonly proposedTotal: number;
  readonly sourcedBundles: number;
  readonly notFoundBundles: number;
  readonly valuesTotal: number;
  readonly byMetric: Readonly<Record<MuscleSourceMetric, number>>;
  readonly notFoundBundleIds: readonly string[];
}

const registryData = rawRegistry as unknown as MuscleSourceRegistry;

function cloneValue(value: MuscleSourceValue): MuscleSourceValue {
  return { ...value };
}

function cloneEntry(entry: MuscleSourceEntry): MuscleSourceEntry {
  return { ...entry, values: entry.values.map(cloneValue) };
}

function freezeValue(value: MuscleSourceValue): MuscleSourceValue {
  return Object.freeze({ ...value });
}

function freezeEntry(entry: MuscleSourceEntry): MuscleSourceEntry {
  const values = Object.freeze(entry.values.map(freezeValue)) as unknown as MuscleSourceValue[];
  return Object.freeze({ ...entry, values });
}

/** Источники (модели `.osim` / DSEM / статьи) по sourceId; объекты заморожены. */
export const MUSCLE_SOURCE_SOURCES: Readonly<Record<string, MuscleSourceCitation>> = Object.freeze(
  Object.fromEntries(
    Object.entries(registryData.sources).map(([sourceId, citation]) => [sourceId, Object.freeze({ ...citation })]),
  ),
);

/** 73 записи в порядке proposed-пучков `full-body-muscles.json`; значения заморожены. */
export const MUSCLE_SOURCE_BUNDLES: readonly MuscleSourceEntry[] = Object.freeze(
  registryData.bundles.map((entry) => freezeEntry(entry)),
);

const byBundle = new Map<string, MuscleSourceEntry>(MUSCLE_SOURCE_BUNDLES.map((entry) => [entry.bundleId, entry]));

const bySource = new Map<string, MuscleSourceCitation>(
  Object.entries(MUSCLE_SOURCE_SOURCES).map(([sourceId, citation]) => [sourceId, citation]),
);

/** Индекс `bundleId → запись` (замороженные записи; для изменения используйте `muscleSourceForBundle`). */
export const MUSCLE_SOURCE_BY_BUNDLE: Readonly<Record<string, MuscleSourceEntry>> = Object.freeze(
  Object.fromEntries(MUSCLE_SOURCE_BUNDLES.map((entry) => [entry.bundleId, entry])),
);

function computeByMetric(): Record<MuscleSourceMetric, number> {
  const counts: Record<MuscleSourceMetric, number> = {
    PCSA_CM2: 0,
    FMAX_N: 0,
    OPTIMAL_FIBER_LENGTH_M: 0,
    PENNATION_RAD: 0,
    MOMENT_ARM_MM: 0,
    VOLUME_CM3: 0,
    FASCICLE_LENGTH_M: 0,
  };
  for (const entry of MUSCLE_SOURCE_BUNDLES) {
    for (const value of entry.values) {
      counts[value.metric] += 1;
    }
  }
  return counts;
}

const coveredIds = MUSCLE_SOURCE_BUNDLES.filter((entry) => entry.status === 'SOURCED').map((entry) => entry.bundleId);
const missingIds = MUSCLE_SOURCE_BUNDLES.filter((entry) => entry.status === 'NOT_FOUND')
  .map((entry) => entry.bundleId)
  .sort();
const valuesTotal = MUSCLE_SOURCE_BUNDLES.reduce((sum, entry) => sum + entry.values.length, 0);

/** Сводка покрытия 73 proposed-пучков: сколько SOURCED/NOT_FOUND и сколько значений по метрикам. */
export const MUSCLE_SOURCE_COVERAGE: MuscleSourceCoverage = Object.freeze({
  proposedTotal: MUSCLE_SOURCE_BUNDLES.length,
  sourcedBundles: coveredIds.length,
  notFoundBundles: missingIds.length,
  valuesTotal,
  byMetric: Object.freeze(computeByMetric()),
  notFoundBundleIds: Object.freeze(missingIds),
});

/** Копия записи по `bundleId` или `null`, если пучка нет в реестре; мутация копии не меняет реестр. */
export function muscleSourceForBundle(bundleId: string): MuscleSourceEntry | null {
  const entry = byBundle.get(bundleId);
  return entry ? cloneEntry(entry) : null;
}

/** Копии значений пучка по метрике (пустой массив, если пучка/метрики нет); мутация не меняет реестр. */
export function muscleSourceValues(bundleId: string, metric: MuscleSourceMetric): MuscleSourceValue[] {
  const entry = byBundle.get(bundleId);
  if (!entry) return [];
  return entry.values.filter((value) => value.metric === metric).map(cloneValue);
}

/** Копия цитаты источника по `sourceId` или `null`; мутация копии не меняет реестр. */
export function muscleSourceCitation(sourceId: string): MuscleSourceCitation | null {
  const citation = bySource.get(sourceId);
  return citation ? { ...citation } : null;
}
