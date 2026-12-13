/**
 * element-salt.ts — «элемент ↔ соль» для точечного ассистента БАДов.
 *
 * Только химия: формула, молярная масса и число атомов элемента в молекуле.
 * Источник записей — PubChem (CID указан у каждой соли). Ни доз, ни порогов,
 * ни рекомендаций: конверсия мг соли ↔ мг элемента.
 *
 * Доля элемента = atomsPerMolecule * atomicMass(element) / molarMass.
 * Массы атомов — IUPAC. Гидраты учтены в молярной массе (сульфат железа —
 * гептагидрат), но упаковка может отличаться, поэтому ELEMENT_SALT_ASSUMPTION.
 */

export type ElementSymbol = 'Mg' | 'Zn' | 'Fe' | 'Ca' | 'Cr' | 'Se';

export interface SaltRecord {
  key: string;
  element: ElementSymbol;
  formula: string;
  molarMass: number;
  atomsPerMolecule: number;
  pubchemCid: number;
}

/** Текст для UI: расчёт по формуле, а не по конкретной упаковке. */
export const ELEMENT_SALT_ASSUMPTION = 'расчёт по формуле; соль может быть гидратом — сверьтесь с упаковкой';

/** Атомные массы элементов, IUPAC (г/моль). */
const ATOMIC_MASS: Record<ElementSymbol, number> = {
  Mg: 24.305,
  Zn: 65.38,
  Fe: 55.845,
  Ca: 40.078,
  Cr: 51.996,
  Se: 78.971,
};

/** Проверенный реестр солей PubChem. Ключи — существующие ключи FORM_BIOAVAIL. */
export const ELEMENT_SALT_RECORDS: Record<string, SaltRecord> = {
  mg_citrate: {
    key: 'mg_citrate',
    element: 'Mg',
    formula: 'C12H10Mg3O14',
    molarMass: 451.12,
    atomsPerMolecule: 3,
    pubchemCid: 6099959,
  },
  mg_oxide: {
    key: 'mg_oxide',
    element: 'Mg',
    formula: 'MgO',
    molarMass: 40.305,
    atomsPerMolecule: 1,
    pubchemCid: 14792,
  },
  mg_glycinate: {
    key: 'mg_glycinate',
    element: 'Mg',
    formula: 'C4H8MgN2O4',
    molarMass: 172.42,
    atomsPerMolecule: 1,
    pubchemCid: 84645,
  },
  mg_taurate: {
    key: 'mg_taurate',
    element: 'Mg',
    formula: 'C4H12MgN2O6S2',
    molarMass: 272.6,
    atomsPerMolecule: 1,
    pubchemCid: 13343447,
  },
  zn_picolinate: {
    key: 'zn_picolinate',
    element: 'Zn',
    formula: 'C12H8N2O4Zn',
    molarMass: 309.6,
    atomsPerMolecule: 1,
    pubchemCid: 9904746,
  },
  zn_bisglycinate: {
    key: 'zn_bisglycinate',
    element: 'Zn',
    formula: 'C4H8N2O4Zn',
    molarMass: 213.5,
    atomsPerMolecule: 1,
    pubchemCid: 151910,
  },
  zn_citrate: {
    key: 'zn_citrate',
    element: 'Zn',
    formula: 'C12H10O14Zn3',
    molarMass: 574.3,
    atomsPerMolecule: 3,
    pubchemCid: 11023,
  },
  zn_oxide: {
    key: 'zn_oxide',
    element: 'Zn',
    formula: 'ZnO',
    molarMass: 81.4,
    atomsPerMolecule: 1,
    pubchemCid: 3007857,
  },
  fe_bisglycinate: {
    key: 'fe_bisglycinate',
    element: 'Fe',
    formula: 'C4H8FeN2O4',
    molarMass: 203.96,
    atomsPerMolecule: 1,
    pubchemCid: 9837124,
  },
  fe_sulfate: {
    key: 'fe_sulfate',
    element: 'Fe',
    formula: 'FeH14O11S',
    molarMass: 278.02,
    atomsPerMolecule: 1,
    pubchemCid: 62662,
  },
  fe_fumarate: {
    key: 'fe_fumarate',
    element: 'Fe',
    formula: 'C4H2FeO4',
    molarMass: 169.9,
    atomsPerMolecule: 1,
    pubchemCid: 6433164,
  },
  ca_carbonate: {
    key: 'ca_carbonate',
    element: 'Ca',
    formula: 'CCaO3',
    molarMass: 100.09,
    atomsPerMolecule: 1,
    pubchemCid: 10112,
  },
  ca_citrate: {
    key: 'ca_citrate',
    element: 'Ca',
    formula: 'C12H10Ca3O14',
    molarMass: 498.4,
    atomsPerMolecule: 3,
    pubchemCid: 13136,
  },
  cr_picolinate: {
    key: 'cr_picolinate',
    element: 'Cr',
    formula: 'C18H12CrN3O6',
    molarMass: 418.3,
    atomsPerMolecule: 1,
    pubchemCid: 151932,
  },
  se_selenomethionine: {
    key: 'se_selenomethionine',
    element: 'Se',
    formula: 'C5H11NO2Se',
    molarMass: 196.12,
    atomsPerMolecule: 1,
    pubchemCid: 15103,
  },
};

function lookupRecord(key: string): SaltRecord | null {
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(ELEMENT_SALT_RECORDS, key)) return null;
  return ELEMENT_SALT_RECORDS[key] ?? null;
}

/**
 * Доля элемента в соли, 0..1; неизвестный ключ → null.
 * Для `mg_bisglycinate` (нет отдельной записи) используется `mg_glycinate` — та же формула.
 */
export function elementFraction(key: string): number | null {
  const record = key === 'mg_bisglycinate' ? lookupRecord('mg_glycinate') : lookupRecord(key);
  if (!record) return null;

  const atomicMass = ATOMIC_MASS[record.element];
  if (!Number.isFinite(atomicMass) || atomicMass <= 0) return null;
  if (!Number.isFinite(record.molarMass) || record.molarMass <= 0) return null;

  const fraction = (record.atomsPerMolecule * atomicMass) / record.molarMass;
  if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1) return null;
  return fraction;
}

/** мг элемента из мг соли. Невалидное количество или неизвестная соль → null. */
export function elementMgFromSalt(saltMg: number, key: string): number | null {
  if (!Number.isFinite(saltMg) || saltMg <= 0) return null;
  const fraction = elementFraction(key);
  if (fraction === null) return null;
  return saltMg * fraction;
}

/** мг соли из мг элемента. Невалидное количество или неизвестная соль → null. */
export function saltMgFromElement(elementMg: number, key: string): number | null {
  if (!Number.isFinite(elementMg) || elementMg <= 0) return null;
  const fraction = elementFraction(key);
  if (fraction === null) return null;
  return elementMg / fraction;
}

/** Ключи солей элемента в порядке реестра. */
export function saltKeysForElement(element: ElementSymbol): string[] {
  return Object.keys(ELEMENT_SALT_RECORDS).filter((key) => ELEMENT_SALT_RECORDS[key].element === element);
}

/** Элемент по ключу соли; неизвестный ключ → null. */
export function elementSymbolForSalt(key: string): ElementSymbol | null {
  return lookupRecord(key)?.element ?? null;
}
