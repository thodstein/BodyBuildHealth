/**
 * biomechanics-muscle-source.ts — чистый UI-хелпер справочного блока реестра
 * `muscle-source-registry.ts` (PCSA / Fmax / Lopt / pennation / moment arm / volume / fascicle length)
 * для карточки выбранного пучка Motion Studio.
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ:
 * - Это только отображение проверенных значений реестра с provenance (sourceId + DOI/PMID);
 *   движок активации/скоринга эти значения НЕ использует — блок помечен «справочно».
 * - `SOURCED` — есть значения; `NOT_FOUND` — пучок в реестре, но проверенных значений нет;
 *   `NOT_IN_REGISTRY` — пучка нет среди 73 proposed (existing-пучки движка) или ID неизвестен.
 * - Числа не переокругляются (`String(value)`), `sd` выводится как `± sd`, единицы — из `unit`
 *   (fallback `MUSCLE_SOURCE_METRIC_UNIT`) с символами `cm²`/`cm³`; URL не выводятся.
 * - Модуль детерминирован, без React и без мутаций реестра; возвращает новые объекты.
 */
import {
  MUSCLE_SOURCE_COVERAGE,
  MUSCLE_SOURCE_METRIC_UNIT,
  MUSCLE_SOURCE_SOURCES,
  muscleSourceCitation,
  muscleSourceForBundle,
  type MuscleSourceEntry,
  type MuscleSourceMetric,
} from '../../../engines/biomechanics/muscle-source-registry';

export type MuscleSourceLocale = 'ru' | 'en';
export type MuscleSourceBlockKind = 'SOURCED' | 'NOT_FOUND' | 'NOT_IN_REGISTRY';

export interface MuscleSourceBlockRow {
  metric: MuscleSourceMetric;
  metricLabel: string;
  valueText: string;
  sourceText: string;
}

export interface MuscleSourceBlock {
  kind: MuscleSourceBlockKind;
  title: string;
  coverageLine: string;
  disclaimer: string;
  rows: MuscleSourceBlockRow[];
  notFoundText?: string;
}

/** Порядок вывода метрик: основные PCSA/Fmax/Lopt, затем моментное плечо/объём/длина пучка/пеннация. */
const METRIC_ORDER: readonly MuscleSourceMetric[] = [
  'PCSA_CM2',
  'FMAX_N',
  'OPTIMAL_FIBER_LENGTH_M',
  'MOMENT_ARM_MM',
  'VOLUME_CM3',
  'FASCICLE_LENGTH_M',
  'PENNATION_RAD',
];

const METRIC_LABELS: Readonly<Record<MuscleSourceMetric, Readonly<Record<MuscleSourceLocale, string>>>> = {
  PCSA_CM2: { ru: 'PCSA', en: 'PCSA' },
  FMAX_N: { ru: 'Fmax', en: 'Fmax' },
  OPTIMAL_FIBER_LENGTH_M: { ru: 'Lopt', en: 'Lopt' },
  MOMENT_ARM_MM: { ru: 'Моментное плечо', en: 'Moment arm' },
  VOLUME_CM3: { ru: 'Объём', en: 'Volume' },
  FASCICLE_LENGTH_M: { ru: 'Длина фасцикулы', en: 'Fascicle length' },
  PENNATION_RAD: { ru: 'Угол перистости', en: 'Pennation' },
};

const TITLE: Readonly<Record<MuscleSourceLocale, string>> = {
  ru: 'Источник: PCSA / Fmax / Lopt (справочно)',
  en: 'Source: PCSA / Fmax / Lopt (reference only)',
};

const NOT_FOUND_TEXT: Readonly<Record<MuscleSourceLocale, string>> = {
  ru: 'Нет данных: пучок не найден в проверенных источниках реестра (OpenSim/DSEM/статьи)',
  en: 'No data: bundle not found in the reviewed registry sources (OpenSim/DSEM/articles)',
};

const DISCLAIMER: Readonly<Record<MuscleSourceLocale, string>> = {
  ru: 'Справочные данные реестра с указанием источников; не диагноз и не медицинская рекомендация.',
  en: 'Registry reference data with cited sources; not a diagnosis and not medical advice.',
};

const SOURCE_COUNT = Object.keys(MUSCLE_SOURCE_SOURCES).length;

function notInRegistryText(locale: MuscleSourceLocale): string {
  const total = MUSCLE_SOURCE_COVERAGE.proposedTotal;
  return locale === 'en'
    ? `The registry covers proposed bundles only (${total}); for existing bundles, parameters are in the engine catalog`
    : `Реестр покрывает только proposed-пучки (${total}); для existing-пучков параметры — в каталоге движка`;
}

function coverageLine(locale: MuscleSourceLocale): string {
  const c = MUSCLE_SOURCE_COVERAGE;
  return locale === 'en'
    ? `Registry: ${c.sourcedBundles} of ${c.proposedTotal} proposed bundles, ${c.valuesTotal} values, ${SOURCE_COUNT} sources; reference only — not used in activation or scoring`
    : `Реестр: ${c.sourcedBundles} из ${c.proposedTotal} proposed-пучков, ${c.valuesTotal} значений, ${SOURCE_COUNT} источников; справочно — не используется в активации и скоринге`;
}

function displayUnit(unit: string): string {
  if (unit === 'cm2') return 'cm²';
  if (unit === 'cm3') return 'cm³';
  return unit;
}

function formatValueText(value: { metric: MuscleSourceMetric; value: number; unit: string; sd?: number }): string {
  const unit = displayUnit(value.unit || MUSCLE_SOURCE_METRIC_UNIT[value.metric]);
  const sd = typeof value.sd === 'number' && Number.isFinite(value.sd) ? ` ± ${String(value.sd)}` : '';
  return `${String(value.value)}${sd} ${unit}`;
}

/**
 * Короткая подпись источника без длинного описания после « — » (автор/год/журнал остаются как в реестре).
 * Для моделей OpenSim/DSEM (без « — ») label остаётся целиком.
 */
function compactCitationLabel(label: string): string {
  const dash = label.indexOf(' — ');
  const head = dash > 0 ? label.slice(0, dash) : label;
  return head.trim();
}

/**
 * Короткая оговорка выборки источника (голова `sample` до « — » и «;», ≤ 90 символов):
 * не даёт отрезанной подписи скрыть `n=1`/кадавер/модельные параметры (например, Ruggiero 2016: n=1, 104 года).
 */
function compactSample(sample: string | undefined): string {
  if (!sample) return '';
  const head = sample.split(' — ')[0].split(';')[0].trim();
  if (!head) return '';
  return head.length > 90 ? `${head.slice(0, 87).trimEnd()}…` : head;
}

function buildSourceText(sourceId: string, muscleName?: string): string {
  const citation = muscleSourceCitation(sourceId);
  const parts: string[] = [];
  if (citation) {
    parts.push(compactCitationLabel(citation.label) || sourceId);
    if (citation.doi) parts.push(`DOI ${citation.doi}`);
    if (citation.pmid) parts.push(`PMID ${citation.pmid}`);
    const sample = compactSample(citation.sample);
    if (sample) parts.push(sample);
  } else {
    parts.push(sourceId);
  }
  if (muscleName) parts.push(muscleName);
  return parts.join(' · ');
}

function buildRows(entry: MuscleSourceEntry, locale: MuscleSourceLocale): MuscleSourceBlockRow[] {
  const rows: MuscleSourceBlockRow[] = [];
  for (const metric of METRIC_ORDER) {
    for (const value of entry.values) {
      if (value.metric !== metric) continue;
      const baseLabel = METRIC_LABELS[metric][locale];
      rows.push({
        metric,
        metricLabel: value.joint ? `${baseLabel} · ${value.joint}` : baseLabel,
        valueText: formatValueText(value),
        sourceText: buildSourceText(value.sourceId, value.muscleName),
      });
    }
  }
  return rows;
}

/**
 * Структура справочного блока реестра для выбранного пучка (RU/EN).
 * `null` от `muscleSourceForBundle` (existing-пучок или неизвестный ID) → `NOT_IN_REGISTRY`.
 */
export function formatMuscleSourceBlock(bundleId: string, locale: MuscleSourceLocale): MuscleSourceBlock {
  const entry = muscleSourceForBundle(bundleId);
  const base = {
    title: TITLE[locale],
    coverageLine: coverageLine(locale),
    disclaimer: DISCLAIMER[locale],
  };
  if (!entry) {
    return {
      kind: 'NOT_IN_REGISTRY',
      ...base,
      rows: [],
      notFoundText: notInRegistryText(locale),
    };
  }
  if (entry.status === 'NOT_FOUND') {
    return {
      kind: 'NOT_FOUND',
      ...base,
      rows: [],
      notFoundText: NOT_FOUND_TEXT[locale],
    };
  }
  return {
    kind: 'SOURCED',
    ...base,
    rows: buildRows(entry, locale),
  };
}
