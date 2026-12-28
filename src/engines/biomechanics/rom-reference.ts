/**
 * Справочные ориентиры диапазонов движений (ROM) для DOF каталога полного тела.
 *
 * ВАЖНО: это справочные ориентиры, не норматив и не порог скоринга; методики и выборки
 * источников различаются (см. `ROM_REFERENCE_SOURCES` и `noteRu`/`noteEn`). Движок
 * активации/скоринга эти значения не использует. Где проверенных OA-данных нет,
 * DOF честно отсутствует в `DOF_ROM_REFERENCES` (см. `ROM_REFERENCE_COVERAGE`).
 */
import rawReference from '../../data/biomechanics/full-body-rom-reference.json';
import { FULL_BODY_JOINTS } from './full-body';

export type DofRomMode = 'ACTIVE' | 'PASSIVE' | 'MIXED' | 'UNSPECIFIED';

/** Одно направление движения внутри DOF (например, flexion или extension). */
export interface DofRomDirection {
  id: string;
  labelRu: string;
  labelEn: string;
  mode: DofRomMode;
  sourceId: string;
  /** Среднее/медиана/единичное значение, градусы. */
  valueDeg?: number;
  /** Стандартное отклонение для `valueDeg`, градусы. */
  sdDeg?: number;
  /** Интерквартильный размах [lo, hi] для `valueDeg`, градусы. */
  iqrDeg?: [number, number];
  /** Диапазон [lo, hi] (размах выборки/возрастной диапазон), градусы. */
  degRangeDeg?: [number, number];
  /** Активное значение (если источник различает активное/пассивное), градусы. */
  activeDeg?: number;
  /** Пассивное значение (если источник различает активное/пассивное), градусы. */
  passiveDeg?: number;
  noteRu?: string;
  noteEn?: string;
}

/** Справочный ориентир ROM для одного DOF (`${jointId}.${dofId}`). */
export interface DofRomReference {
  jointId: string;
  dofId: string;
  sourceIds: string[];
  noteRu: string;
  noteEn: string;
  directions: DofRomDirection[];
}

/** Библиографическая запись источника (DOI/PMID/PMCID — как в публикации). */
export interface RomReferenceSource {
  authors?: string;
  year?: number;
  title?: string;
  journal?: string;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  url?: string;
  sample?: string;
  mode?: DofRomMode;
  note?: string;
}

/** Покрытие справочника относительно каталога DOF полного тела. */
export interface RomReferenceCoverage {
  totalDof: number;
  coveredDof: number;
  uncoveredDof: number;
  coveredJointIds: readonly string[];
  directionsTotal: number;
  sourcesTotal: number;
  uncoveredDofKeys: readonly string[];
}

export type RomReferenceLocale = 'ru' | 'en';

interface RawRomReferenceFile {
  schemaVersion: number;
  note: string;
  disclaimerRu: string;
  disclaimerEn: string;
  sources: Record<string, RomReferenceSource>;
  references: DofRomReference[];
}

const raw = rawReference as unknown as RawRomReferenceFile;

function cloneDirection(direction: DofRomDirection): DofRomDirection {
  const copy: DofRomDirection = {
    id: direction.id,
    labelRu: direction.labelRu,
    labelEn: direction.labelEn,
    mode: direction.mode,
    sourceId: direction.sourceId,
  };
  if (direction.valueDeg !== undefined) copy.valueDeg = direction.valueDeg;
  if (direction.sdDeg !== undefined) copy.sdDeg = direction.sdDeg;
  if (direction.iqrDeg !== undefined) copy.iqrDeg = [direction.iqrDeg[0], direction.iqrDeg[1]];
  if (direction.degRangeDeg !== undefined) copy.degRangeDeg = [direction.degRangeDeg[0], direction.degRangeDeg[1]];
  if (direction.activeDeg !== undefined) copy.activeDeg = direction.activeDeg;
  if (direction.passiveDeg !== undefined) copy.passiveDeg = direction.passiveDeg;
  if (direction.noteRu !== undefined) copy.noteRu = direction.noteRu;
  if (direction.noteEn !== undefined) copy.noteEn = direction.noteEn;
  return copy;
}

function cloneReference(reference: DofRomReference): DofRomReference {
  return {
    jointId: reference.jointId,
    dofId: reference.dofId,
    sourceIds: [...reference.sourceIds],
    noteRu: reference.noteRu,
    noteEn: reference.noteEn,
    directions: reference.directions.map(cloneDirection),
  };
}

function freezeDirection(direction: DofRomDirection): void {
  if (direction.iqrDeg !== undefined) Object.freeze(direction.iqrDeg);
  if (direction.degRangeDeg !== undefined) Object.freeze(direction.degRangeDeg);
  Object.freeze(direction);
}

function freezeReference(reference: DofRomReference): void {
  for (const direction of reference.directions) freezeDirection(direction);
  Object.freeze(reference.directions);
  Object.freeze(reference.sourceIds);
  Object.freeze(reference);
}

const FROZEN_REFERENCES: readonly DofRomReference[] = Object.freeze(
  raw.references.map((reference) => {
    const copy = cloneReference(reference);
    copy.sourceIds = Array.from(new Set(copy.sourceIds)).sort();
    freezeReference(copy);
    return copy;
  }),
);

const SOURCE_IDS: readonly string[] = Object.keys(raw.sources).sort();

const FROZEN_SOURCES: Readonly<Record<string, RomReferenceSource>> = (() => {
  const sources: Record<string, RomReferenceSource> = {};
  for (const sourceId of SOURCE_IDS) {
    sources[sourceId] = Object.freeze({ ...raw.sources[sourceId] });
  }
  return Object.freeze(sources);
})();

export const ROM_REFERENCE_SOURCES: Readonly<Record<string, RomReferenceSource>> = FROZEN_SOURCES;

export const DOF_ROM_REFERENCES: readonly DofRomReference[] = FROZEN_REFERENCES;

export const DOF_ROM_REFERENCE_BY_KEY: Readonly<Record<string, DofRomReference>> = Object.freeze(
  FROZEN_REFERENCES.reduce<Record<string, DofRomReference>>((byKey, reference) => {
    byKey[`${reference.jointId}.${reference.dofId}`] = reference;
    return byKey;
  }, {}),
);

export const ROM_REFERENCE_DISCLAIMER_RU: string = raw.disclaimerRu;
export const ROM_REFERENCE_DISCLAIMER_EN: string = raw.disclaimerEn;

const ALL_DOF_KEYS: readonly string[] = FULL_BODY_JOINTS.flatMap((joint) =>
  joint.dof.map((dof) => `${joint.id}.${dof.id}`),
);

const COVERED_DOF_KEYS: ReadonlySet<string> = new Set(Object.keys(DOF_ROM_REFERENCE_BY_KEY));

const UNCOVERED_DOF_KEYS: readonly string[] = ALL_DOF_KEYS.filter((key) => !COVERED_DOF_KEYS.has(key));

export const ROM_REFERENCE_COVERAGE: RomReferenceCoverage = Object.freeze({
  totalDof: ALL_DOF_KEYS.length,
  coveredDof: FROZEN_REFERENCES.length,
  uncoveredDof: UNCOVERED_DOF_KEYS.length,
  coveredJointIds: Object.freeze(Array.from(new Set(FROZEN_REFERENCES.map((reference) => reference.jointId))).sort()),
  directionsTotal: FROZEN_REFERENCES.reduce((total, reference) => total + reference.directions.length, 0),
  sourcesTotal: SOURCE_IDS.length,
  uncoveredDofKeys: Object.freeze([...UNCOVERED_DOF_KEYS]),
});

/**
 * Возвращает глубокую копию справочного ориентира ROM для пары `jointId`/`dofId`.
 * Справочные ориентиры, не норматив/не порог; методики различаются; см. источники.
 * Неизвестный или невалидный ключ → `null`.
 */
export function getDofRomReference(jointId: string, dofId: string): DofRomReference | null {
  if (typeof jointId !== 'string' || typeof dofId !== 'string' || jointId.length === 0 || dofId.length === 0) {
    return null;
  }
  const key = `${jointId}.${dofId}`;
  if (!Object.prototype.hasOwnProperty.call(DOF_ROM_REFERENCE_BY_KEY, key)) return null;
  return cloneReference(DOF_ROM_REFERENCE_BY_KEY[key]);
}

/**
 * Возвращает копию библиографической записи источника по `sourceId` или `null`.
 * Справочные ориентиры, не норматив/не порог; методики различаются; см. источники.
 */
export function romReferenceSource(sourceId: string): RomReferenceSource | null {
  if (typeof sourceId !== 'string' || sourceId.length === 0) return null;
  if (!Object.prototype.hasOwnProperty.call(FROZEN_SOURCES, sourceId)) return null;
  return { ...FROZEN_SOURCES[sourceId] };
}

function formatDirectionNumbers(direction: DofRomDirection): string {
  const parts: string[] = [];
  const value = direction.valueDeg;
  const iqr = direction.iqrDeg;
  const range = direction.degRangeDeg;
  if (value !== undefined && iqr !== undefined) {
    parts.push(`${value}° (IQR ${iqr[0]}–${iqr[1]})`);
  } else if (value !== undefined && range !== undefined) {
    parts.push(`${value}° (${range[0]}–${range[1]}°)`);
  } else if (value !== undefined) {
    parts.push(direction.sdDeg !== undefined ? `${value}±${direction.sdDeg}°` : `${value}°`);
  } else if (range !== undefined) {
    parts.push(range[0] === range[1] ? `~${range[0]}°` : `${range[0]}–${range[1]}°`);
  } else if (iqr !== undefined) {
    parts.push(`IQR ${iqr[0]}–${iqr[1]}°`);
  } else if (direction.activeDeg !== undefined && direction.passiveDeg !== undefined) {
    parts.push(`${direction.activeDeg}/${direction.passiveDeg}°`);
  } else if (direction.activeDeg !== undefined) {
    parts.push(`${direction.activeDeg}°`);
  } else if (direction.passiveDeg !== undefined) {
    parts.push(`${direction.passiveDeg}°`);
  }
  return parts.join(' ');
}

/**
 * Детерминированная строка-сводка справочного ориентира ROM для UI (RU/EN).
 * Справочные ориентиры, не норматив/не порог; методики различаются; см. источники.
 * `null`/пустой ориентир → `—`.
 */
export function formatDofRomReference(
  reference: DofRomReference | null | undefined,
  locale: RomReferenceLocale,
): string {
  if (!reference || !Array.isArray(reference.directions) || reference.directions.length === 0) return '—';
  const useEn = locale === 'en';
  return reference.directions
    .map((direction) => {
      const label = (useEn ? direction.labelEn : direction.labelRu).trim();
      const numbers = formatDirectionNumbers(direction);
      if (label.length === 0) return numbers;
      return numbers.length === 0 ? label : `${label} ${numbers}`;
    })
    .join('; ');
}
