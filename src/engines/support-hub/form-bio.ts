/**
 * form-bio.ts — ключ формы для FORM_BIOAVAIL / BIOKEY_TO_PROFILE без кросс-семейных коллизий.
 *
 * Семейство определяется ТОЛЬКО по substanceId, и уже внутри семейства ищется соль/форма.
 * Поэтому «Хрома пиколинат» не становится zn_picolinate, «Метилфолат» — b12_methyl,
 * а «Метилкобаламин» не улетает в чужой ключ. Неизвестное семейство → fallback вызывающего.
 *
 * Ключи не добавляются: используются только существующие ключи FORM_BIOAVAIL / BIOKEY_TO_PROFILE.
 */

type FormFamily =
  | 'iron'
  | 'zinc'
  | 'magnesium'
  | 'calcium'
  | 'chromium'
  | 'b12'
  | 'folate'
  | 'vitamin_d'
  | 'omega3'
  | 'vitamin_c'
  | 'selenium'
  | 'iodine'
  | 'vitamin_k2'
  | 'creatine'
  | 'nac'
  | 'coq10'
  | 'curcumin';

/** Порядок важен: короткие/общие id (`fe`, `zn`, `mg`, `ca`, `cr`, `se`) не должны перехватывать чужие семейства. */
const FAMILY_PATTERNS: ReadonlyArray<readonly [FormFamily, RegExp]> = [
  ['iron', /iron|^fe($|_)|ферр|желез/],
  ['zinc', /zinc|^zn($|_)|цинк/],
  ['magnesium', /magnesium|^mg($|_)|магн/],
  ['calcium', /calcium|^ca($|_)|кальц/],
  ['chromium', /chromium|^cr($|_)|хром/],
  ['b12', /b12|cobalamin|кобаламин/],
  ['folate', /folate|folic|фолат|фолиев/],
  ['vitamin_d', /vitamin_d|^d3$|d3_|холекальциферол/],
  ['omega3', /omega|омега/],
  ['vitamin_c', /vitamin_c|^vitc|витамин c|аскорбин/],
  ['selenium', /selenium|^se($|_)|селен/],
  ['iodine', /iodine|йод/],
  ['vitamin_k2', /vitamin_k2|^k2$|менахинон/],
  ['creatine', /creatine|креатин/],
  ['nac', /nac|ацетилцистеин/],
  ['coq10', /coq10|ubiquinol|убихинол/],
  ['curcumin', /curcumin|куркумин/],
];

function detectFamily(substanceId: string): FormFamily | null {
  const id = substanceId.toLowerCase();
  for (const [family, pattern] of FAMILY_PATTERNS) {
    if (pattern.test(id)) return family;
  }
  return null;
}

function hasAny(haystack: string, tokens: readonly string[]): boolean {
  return tokens.some((token) => haystack.includes(token));
}

/** Токены соли/формы ищутся только внутри своего семейства. */
function resolveWithinFamily(family: FormFamily, t: string): string {
  switch (family) {
    case 'iron':
      if (hasAny(t, ['bisglycinate', 'бисглицинат'])) return 'fe_bisglycinate';
      if (hasAny(t, ['sulfate', 'сульфат'])) return 'fe_sulfate';
      if (hasAny(t, ['fumarate', 'фумарат'])) return 'fe_fumarate';
      if (hasAny(t, ['glycinate', 'глицинат'])) return 'fe_glycinate';
      return 'standard';

    case 'zinc':
      if (hasAny(t, ['picolinate', 'пиколинат'])) return 'zn_picolinate';
      if (hasAny(t, ['bisglycinate', 'бисглицинат'])) return 'zn_bisglycinate';
      if (hasAny(t, ['citrate', 'цитрат'])) return 'zn_citrate';
      if (hasAny(t, ['oxide', 'оксид'])) return 'zn_oxide';
      if (hasAny(t, ['sulfate', 'сульфат'])) return 'zn_sulfate';
      if (hasAny(t, ['acetate', 'ацетат'])) return 'zn_acetate';
      if (hasAny(t, ['monomethionine', 'монометионин'])) return 'zn_monomethionine';
      if (hasAny(t, ['carnosine', 'карнозин'])) return 'zn_carnosine';
      return 'standard';

    case 'magnesium':
      if (hasAny(t, ['oxide', 'оксид'])) return 'mg_oxide';
      if (hasAny(t, ['citrate', 'цитрат'])) return 'mg_citrate';
      if (hasAny(t, ['bisglycinate', 'бисглицинат'])) return 'mg_bisglycinate';
      if (hasAny(t, ['glycinate', 'глицинат'])) return 'mg_glycinate';
      if (hasAny(t, ['threonate', 'треонат'])) return 'mg_threonate';
      if (hasAny(t, ['malate', 'малат'])) return 'mg_malate';
      if (hasAny(t, ['taurate', 'таурат'])) return 'mg_taurate';
      if (hasAny(t, ['chloride', 'хлорид'])) return 'mg_chloride';
      if (hasAny(t, ['orotate', 'оротат'])) return 'mg_orotate';
      return 'standard';

    case 'calcium':
      if (hasAny(t, ['carbonate', 'карбонат'])) return 'ca_carbonate';
      if (hasAny(t, ['citrate', 'цитрат'])) return 'ca_citrate';
      if (hasAny(t, ['malate', 'малат'])) return 'ca_malate';
      if (hasAny(t, ['lactate', 'лактат'])) return 'ca_lactate';
      if (hasAny(t, ['mcha', 'гидроксиапатит'])) return 'ca_mcha';
      return 'standard';

    case 'chromium':
      if (hasAny(t, ['picolinate', 'пиколинат'])) return 'cr_picolinate';
      if (hasAny(t, ['chloride', 'хлорид'])) return 'cr_chloride';
      if (hasAny(t, ['polynicotinate', 'полиникотинат'])) return 'cr_polynicotinate';
      return 'standard';

    case 'b12':
      if (hasAny(t, ['methyl', 'метил'])) return 'b12_methyl';
      if (hasAny(t, ['cyano', 'циан'])) return 'b12_cyano';
      if (hasAny(t, ['hydroxo', 'гидроксо'])) return 'b12_hydroxo';
      if (hasAny(t, ['adeno', 'адено'])) return 'b12_adeno';
      return 'standard';

    case 'folate':
      if (hasAny(t, ['mthf', 'метилфолат', 'метилтетрагидро'])) return 'folate_mthf';
      if (hasAny(t, ['folinic', 'фолиновая'])) return 'folate_folinic';
      return 'folate_fa';

    case 'vitamin_d':
      if (hasAny(t, ['liposomal', 'липосом'])) return 'd3_liposomal';
      if (hasAny(t, ['oil', 'масл'])) return 'd3_oil';
      return 'd3_regular';

    case 'omega3':
      if (hasAny(t, ['phospholipid', 'krill', 'крил'])) return 'omega3_pl';
      if (hasAny(t, ['rtg'])) return 'omega3_rTG';
      if (hasAny(t, ['tg', 'triglyceride', 'триглицер'])) return 'omega3_tg';
      return 'omega3_ee';

    case 'vitamin_c':
      if (hasAny(t, ['liposomal', 'липосом'])) return 'vitc_liposomal';
      if (hasAny(t, ['buffered'])) return 'vitc_buffered';
      if (hasAny(t, ['ascorbyl'])) return 'vitc_ascorbyl_palmitate';
      return 'vitc_std';

    case 'selenium':
      if (hasAny(t, ['selenomethionine', 'methionine', 'метионин'])) return 'se_selenomethionine';
      if (hasAny(t, ['methylselenocysteine'])) return 'se_methylselenocysteine';
      if (hasAny(t, ['yeast', 'дрожж'])) return 'se_yeast';
      return 'se_selenite';

    case 'iodine':
      if (hasAny(t, ['kelp', 'ламинар'])) return 'iodine_kelp';
      if (hasAny(t, ['molecular', 'молекуляр'])) return 'iodine_molecular';
      return 'iodine_ki';

    case 'vitamin_k2': {
      const mk7 = t.includes('mk7') || t.includes('мк-7');
      if (mk7 && (t.includes('trans') || t.includes('транс'))) return 'k2_mk7_trans';
      if (mk7) return 'k2_mk7';
      if (t.includes('mk4') || t.includes('мк-4')) return 'k2_mk4';
      return 'standard';
    }

    case 'creatine':
      if (hasAny(t, ['monohydrate', 'моногидрат'])) return 'creatine_monohydrate';
      if (hasAny(t, ['hcl'])) return 'creatine_hcl';
      if (hasAny(t, ['ethyl'])) return 'creatine_ethyl';
      return 'standard';

    case 'nac':
      if (hasAny(t, ['effervescent', 'шипуч'])) return 'nac_effervescent';
      return 'nac_std';

    case 'coq10':
      if (hasAny(t, ['ubiquinol', 'убихинол'])) return 'ubiquinol';
      if (hasAny(t, ['mitoq'])) return 'mitoq';
      return 'ubiquinone';

    case 'curcumin':
      if (hasAny(t, ['theracurmin'])) return 'curcumin_theracurmin';
      if (hasAny(t, ['meriva'])) return 'curcumin_meriva';
      if (hasAny(t, ['piperine', 'пиперин'])) return 'curcumin_piperine';
      return 'curcumin_std';
  }
}

/**
 * Канонический ключ формы для био-таблиц.
 *
 * Семейство берётся из `substanceId` (url-подобный id каталога/фармы), соль/форма — из
 * конкатенации `formRu` / `formName` / `notes`. Если семейство неизвестно — отдаём решение
 * вызывающему через `fallback`, чтобы не угадывать чужой ключ по подстроке.
 */
export function resolveFormBioKey(
  substanceId: string,
  formName: string,
  formRu: string,
  notes: string | undefined,
  fallback: (formName: string, formRu: string, notes?: string) => string,
): string {
  const family = detectFamily(substanceId);
  if (!family) return fallback(formName, formRu, notes);

  const haystack = `${formRu} ${formName} ${notes ?? ''}`.toLowerCase();
  return resolveWithinFamily(family, haystack);
}
