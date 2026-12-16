/**
 * pharma-cart-ids.ts — лёгкий индекс id фармы/пептидов для классификации
 * корзины (supportCart) без статического импорта тяжёлых каталогов
 * PHARMA_DB/PEPTIDE_DB в чанк календаря.
 *
 * Синхронность с каталогами держит тест coach-agenda-cart-ids.test.ts:
 * при добавлении вещества в PHARMA_DB/PEPTIDE_DB он обязан попасть сюда.
 */
export const PHARMA_CART_IDS: readonly string[] = [
  'dhb',
  'dhb_acetate',
  'dhb_propionate',
  'dhb_cyp',
  'bold_undec',
  'drostanolone_prop',
  'drostanolone_enan',
  'mesterolone',
  'semaglutide',
  'tirzepatide',
  'hgh',
  'clenbuterol',
  't3',
  't4',
  'igf1_lr3',
  'igf1_des',
  'mgf',
  'ins_short',
  'ins_long',
  'ins_aspart',
  'ins_detemir',
  'npp',
  'deca',
  'trest_acet',
  'trest_enan',
  'methand',
  'oxan',
  'stan',
  'trena',
  'halo',
  'superdrol',
  'anadrol',
  'cjc1295',
  'ghrp6',
  'ipamorelin',
  'mk677',
  'prim_enan',
  'methenolone_acetate',
  'ostarine',
  'lgd',
  'rad140',
  's23',
  'test_prop',
  'test_enan',
  'test_cyp',
  'test_undec',
  'test_susp',
  'sustanon',
  'tren_acet',
  'tren_enan',
  'tren_hex',
];

export const PEPTIDE_CART_IDS: readonly string[] = [
  'gh',
  'igf1',
  'ghrp2',
  'ghrp6',
  'ipamorelin',
  'cjc1295',
  'bpc157',
  'tb500',
  'mots_c',
  'ss31',
  'selank',
  'semax',
  'dsip',
  'melanotan2',
  'hexarelin',
  'cjc1295_dac',
  'sermorelin',
  'tesamorelin',
  'igf1_lr3',
  'igf1_des',
  'mgf',
  'peg_mgf',
  'bpc157_oral',
  'bpc157_inj',
  'aod9604',
  'fragment_176_191',
  'cerebrolysin',
  'pt141',
  'epitalon',
  'thymalin',
  'ghk_cu',
];

const PHARMA_ID_SET: ReadonlySet<string> = new Set(PHARMA_CART_IDS);
const PEPTIDE_ID_SET: ReadonlySet<string> = new Set(PEPTIDE_CART_IDS);

/** Известный id фармы или пептида (для классификации позиций корзины). */
export function isKnownPharmaOrPeptideId(id: string): boolean {
  return PHARMA_ID_SET.has(id) || PEPTIDE_ID_SET.has(id);
}
