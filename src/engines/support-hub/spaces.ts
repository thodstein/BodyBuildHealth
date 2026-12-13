/**
 * spaces.ts — пространство вещества для хаба точечной поддержки (supplement point-assistant).
 *
 * Чистая классификация существующих id/классов: ни доз, ни порогов, ни новых медицинских фактов.
 * Инвариант: точечная доза БАД (`isPointDoseAllowed`) и подбор БАД-аналога
 * (`canUseAsSupplementAnalog`) разрешены ТОЛЬКО для пространства 'supplement'.
 *
 * Категории каталога неоднородны: тег `pharma` стоит и на рецептурных препаратах, и на обычных
 * БАДах (витамин D3, цинк, DAA), а `hormonal` — почти на всей гормональной поддержке
 * (мелатонин, трибулус, DIM). Поэтому `pharma` = Rx только без «пищевой» категории,
 * а `hormonal` без `pharma` — слабый маркер и сам по себе Rx не делает.
 */

export type SubstanceSpace = 'supplement' | 'aas' | 'rx' | 'peptide';

export interface SpaceInput {
  id: string;
  source?: 'catalog' | 'pharma' | 'peptide';
  categories?: string[];
  nameRu?: string;
  nameEn?: string;
  pharmaClass?: string;
}

/** Классы PHARMA_DB, которые относятся к ААС. */
const AAS_PHARMA_CLASSES: ReadonlySet<string> = new Set([
  'testosterone',
  'trenbolone',
  'nandrolone',
  'boldenone',
  'primobolan',
  'oral_17aa',
  'drostanolone',
  'dht_inject',
  'dht_derivative',
  'sarm',
  'sarm_s23',
  'sarms',
  'aas_derivative',
]);

/** Классы PHARMA_DB, которые относятся к рецептурным препаратам (не ААС и не пептиды). */
const RX_PHARMA_CLASSES: ReadonlySet<string> = new Set(['insulin', 'gh', 'glp1', 'clenbuterol', 'thyroid']);

/**
 * «Пищевые» категории каталога: если у записи с тегом `pharma` есть хоть одна из них,
 * это БАД, а не препарат. Goal-теги (`joint`, `gut`, `sleep`, `cardio`) сюда намеренно
 * не входят — они есть и у лекарств (Вольтарен гель, омепразол, тизанидин).
 */
const SUPPLEMENT_CATEGORIES: ReadonlySet<string> = new Set([
  'vitamin',
  'vitamin_like',
  'vitamin_der',
  'vitamin_a_d',
  'mineral',
  'electrolyte',
  'amino',
  'amino_acid',
  'protein',
  'fatty_acid',
  'omega3',
  'herb',
  'herbal',
  'probiotic',
  'prebiotic',
  'enzyme',
  'fiber',
  'food',
  'mushroom',
  'algae',
  'polyphenol',
  'flavonoid',
  'phyto',
  'adaptogen',
  'antioxidant',
  'sports',
  'supplement',
]);

/** Токены имени/id, по которым каталожная запись распознаётся как ААС. */
const AAS_NAME_TOKENS: readonly string[] = [
  'тестостерон',
  'testosterone',
  'тренболон',
  'trenbolone',
  'нандролон',
  'nandrolone',
  'болденон',
  'boldenone',
  'примоболан',
  'primobolan',
  'дростанолон',
  'drostanolone',
  'местеролон',
  'mesterolone',
  'оксандролон',
  'oxandrolone',
  'станозолол',
  'stanozolol',
  'метандиенон',
  'methandienone',
  'оксиметолон',
  'oxymetholone',
  'туринабол',
  'turinabol',
  'трестолон',
  'trestolone',
  'дигидроболденон',
  'dhb',
];

/** Токены имени/id рецептурных препаратов: ПКТ, метаболика, тиреоиды, ГР, инсулин. */
const RX_NAME_TOKENS: readonly string[] = [
  'хгч',
  'hcg',
  'анастрозол',
  'anastrozole',
  'тамоксифен',
  'tamoxifen',
  'кломифен',
  'clomiphene',
  'энкломифен',
  'enclomiphene',
  'летрозол',
  'letrozole',
  'каберголин',
  'cabergoline',
  'метформин',
  'metformin',
  'левотироксин',
  'levothyroxine',
  'варфарин',
  'warfarin',
  'семаглутид',
  'semaglutide',
  'инсулин',
  'insulin',
  'соматропин',
  'hgh',
  'кленбутерол',
  'clenbuterol',
  'лиотиронин',
  't3',
  't4',
  // Гормоны/препараты без тега pharma в каталоге — чтобы не получить точечную дозу БАД.
  'окситоцин',
  'oxytocin',
  'вазопрессин',
  'vasopressin',
  'l_dopa',
  'l-dopa',
  'levodopa',
  'фенибут',
  'phenibut',
];

/** Токены имени/id пептидов (препараты, а не БАД). */
const PEPTIDE_NAME_TOKENS: readonly string[] = [
  'mk677',
  'cjc1295',
  'ipamorelin',
  'ghrp6',
  'mgf',
  'bpc157',
  'tb500',
  'semax',
  'selank',
];

/** Агрегатные id вида `*_drugs` и `PHARMA_*` — всегда препараты, даже с «пищевой» категорией. */
const DRUG_ID_PATTERN = /^(?:pharma_)|(?:^|_)drugs?$/i;

const SPACE_LABELS_RU: Record<SubstanceSpace, string> = {
  supplement: 'БАД',
  aas: 'ААС',
  rx: 'Рецептурный',
  peptide: 'Пептид',
};

function lower(value: string | undefined): string {
  return (value ?? '').toLowerCase();
}

function hasAnyToken(haystack: string, tokens: readonly string[]): boolean {
  return tokens.some((token) => haystack.includes(token));
}

/**
 * Пространство вещества. Порядок правил важен:
 * peptide-источник → класс PHARMA_DB → токены имени/id → защита по id → категории каталога.
 *
 * Обычные БАДы остаются БАД'ами даже с категориями `anabolic` / `steroidal`:
 * эти категории сами по себе не признак ААС (ложноположительный кейс whey/leucine/ecdysterone).
 */
export function spaceOf(input: SpaceInput): SubstanceSpace {
  if (input.source === 'peptide') return 'peptide';

  if (input.source === 'pharma') {
    const pharmaClass = lower(input.pharmaClass);
    if (AAS_PHARMA_CLASSES.has(pharmaClass)) return 'aas';
    if (RX_PHARMA_CLASSES.has(pharmaClass)) return 'rx';
    if (pharmaClass.startsWith('peptide')) return 'peptide';
    return 'rx';
  }

  const haystack = [input.id, input.nameRu, input.nameEn].map(lower).join(' ');
  if (hasAnyToken(haystack, AAS_NAME_TOKENS)) return 'aas';
  if (hasAnyToken(haystack, RX_NAME_TOKENS)) return 'rx';
  if (hasAnyToken(haystack, PEPTIDE_NAME_TOKENS)) return 'peptide';

  if (DRUG_ID_PATTERN.test(input.id)) return 'rx';

  const categories = (input.categories ?? []).map(lower);
  if (categories.includes('aas_derivative') || categories.includes('androgen')) return 'aas';
  if (categories.includes('peptide')) return 'peptide';

  const hasSupplementCategory = categories.some((category) => SUPPLEMENT_CATEGORIES.has(category));
  if (categories.includes('pharma') && !hasSupplementCategory) return 'rx';

  return 'supplement';
}

/** Русская подпись пространства для бейджа/чипа. */
export function spaceLabelRu(space: SubstanceSpace): string {
  return SPACE_LABELS_RU[space];
}

/** Точечная доза допустима только для БАД. */
export function isPointDoseAllowed(space: SubstanceSpace): boolean {
  return space === 'supplement';
}

/** Подбирать БАД-аналог можно только внутри БАД-пространства. */
export function canUseAsSupplementAnalog(space: SubstanceSpace): boolean {
  return space === 'supplement';
}
