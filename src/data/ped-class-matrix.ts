// ════════════════════════════════════════════════════════════════════
//  ped-class-matrix.ts — фарм-матрица 10 КЛАССОВ PED (B9):
//  фармкласс → механизмы (ТОЛЬКО существующие мех-коды 28) → анализы →
//  фаза → обязательная/условная поддержка → doctor-only → взаимодействия →
//  assay-warnings. Используется в калькуляторе (карточка «Фарм-матрица курса»).
// ════════════════════════════════════════════════════════════════════

export interface PedClassMatrixEntry {
  id: string;
  name: string;
  icon: string;
  mechs: string[];
  labs: string[];
  freq: string;
  mandatory: string[];
  conditional: string[];
  doctorOnly: string[];
  interactions: string[];
  assayWarnings: string[];
  phase: string;
}

export const PED_CLASS_MATRIX: PedClassMatrixEntry[] = [
  {
    id: 'testosterone',
    name: 'Тестостерон',
    icon: '💉',
    mechs: ['cv1', 'cv2', 'cv4', 'hem1', 'rep1', 'rep2', 'rep4'],
    labs: ['E2', 'TT/FT', 'LH/FSH', 'HCT', 'липиды', 'PRL'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['hcg', 'omega3', 'bergamot'],
    conditional: [
      'anastrozole (только по назначению врача при подтверждённом E2; lab-gated)',
      'telmisartan (АД)',
      'tadalafil (эндотелий)',
    ],
    doctorOnly: ['anastrozole', 'hcg', 'telmisartan', 'tadalafil'],
    interactions: ['AI + спирт → гепато', 'tadalafil + нитраты — блок'],
    assayWarnings: [
      'TT/FT/E2/PRL — на фоне PED, указывать препараты',
      'HCT ↑ на курсе — норма для AAS, сравнивать с baseline',
    ],
    phase: 'course / trt',
  },
  {
    id: 'trenbolone',
    name: 'Тренболон',
    icon: '🧠',
    mechs: ['cns1', 'cns2', 'cns4', 'liv1', 'ren1', 'hem2', 'rep1'],
    labs: ['PRL', 'E2', 'креатинин/eGFR/UACR', 'K/Na/Mg', 'ЧСС/АД', 'сон/тревога'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: [
      'nebivolol',
      'astragalus',
      'magnesium_l_threonate',
      'phosphatidylserine',
      'vitamin_b12',
      'theanine',
      'glycine',
    ],
    conditional: ['cabergoline (только по назначению врача при подтверждённом PRL; lab-gated)', 'tudca (при ↑АЛТ)'],
    doctorOnly: ['cabergoline', 'nebivolol'],
    interactions: ['кленбутерол + небиволол — β-антагонизм', '18+ 19-nor → PRL контроль'],
    assayWarnings: ['PRL ↑ — характерно для 19-nor, повторное подтверждение', 'сон/тревога — дневник самонаблюдения'],
    phase: 'course',
  },
  {
    id: 'nandrolone',
    name: 'Нандролон',
    icon: '💧',
    mechs: ['rep1', 'rep2', 'hem1', 'cv3', 'rep4'],
    labs: ['PRL', 'E2', 'LH/FSH', 'HCT', 'либидо/ЭД (дневник)'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['agmatine', 'hesperidin', 'dandelion', 'hcg'],
    conditional: ['cabergoline (только по назначению врача при подтверждённом PRL; lab-gated)', 'anastrozole (E2)'],
    doctorOnly: ['cabergoline', 'anastrozole', 'hcg'],
    interactions: ['объём + ARB — контроль АД', 'PRL + AI — не смешивать без анализов'],
    assayWarnings: ['PRL повторное подтверждение при отклонении', 'либидо/гино — дневник'],
    phase: 'course',
  },
  {
    id: 'boldenone',
    name: 'Болденон/DHB',
    icon: '🩸',
    mechs: ['hem1', 'rep1', 'cv4'],
    labs: ['HCT/HGB/RBC/PLT', 'ферритин/железо/TSAT', 'D-димер'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['nattokinase', 'serrapeptase', 'bromelain', 'hesperidin'],
    conditional: ['эритроцитаферез/флеботомия (по назначению врача)', 'telmisartan (АД)'],
    doctorOnly: ['эритроцитаферез', 'флеботомия'],
    interactions: ['фибринолитики + антикоагулянты — кровотечение', 'высокие дозы → эритроцитоз'],
    assayWarnings: [
      'HCT/ферритин — контроль эритропоэза',
      'Низкий TSAT при повышенном ферритине → обсудите с врачом возможную перегрузку железом',
    ],
    phase: 'course',
  },
  {
    id: 'oral17',
    name: 'Оралы 17α (винстрол/анавар/дианабол/анаdrol)',
    icon: '💊',
    mechs: ['liv1', 'liv2', 'liv3', 'cv2'],
    labs: ['АЛТ/АСТ/ГГТ/билирубин', 'липиды (HDL↓)', 'ЩФ'],
    freq: 'частота мониторинга и длительность — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['tudca', 'nac', 'milk_thistle', 'omega3'],
    conditional: ['ниацин (HDL)', 'coq10'],
    doctorOnly: [],
    interactions: ['2+ орала — СТОП-комбо', 'орал + GH — синергичная гепатотоксичность'],
    assayWarnings: ['HDL ↓ — контроль липидов', 'Выраженное повышение АЛТ/АСТ → обсудить с врачом'],
    phase: 'course',
  },
  {
    id: 'gh',
    name: 'GH',
    icon: '📈',
    mechs: ['hem2', 'cns5', 'cv2'],
    labs: ['глюкоза натощак', 'HbA1c', 'IGF-1', 'K/Mg'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['berberine', 'alpha_lipoic', 'taurine'],
    conditional: ['chromium', 'metformin (повышенный HbA1c, только по назначению врача)'],
    doctorOnly: ['metformin'],
    interactions: ['GH + инсулин — риск гипогликемии', 'GH + оралы — гепатотоксичность'],
    assayWarnings: ['IGF-1 — верхняя граница возрастной нормы', 'глюкоза — контроль на фоне GH по назначению врача'],
    phase: 'course',
  },
  {
    id: 'igf',
    name: 'IGF-1',
    icon: '🧬',
    mechs: ['hem3', 'cns5'],
    labs: ['глюкоза — контроль по назначению врача', 'глюкоза натощак'],
    freq: 'частота мониторинга глюкозы — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['glycine', 'taurine', 'alpha_lipoic'],
    conditional: ['глюкометр обязателен'],
    doctorOnly: [],
    interactions: ['+ инсулин/GH — аддитивная гипогликемия'],
    assayWarnings: ['гипогликемия — глюкоза под рукой'],
    phase: 'course',
  },
  {
    id: 'insulin',
    name: 'Инсулин',
    icon: '🍬',
    mechs: ['hem3', 'hem4'],
    labs: ['глюкоза натощак + через 2 ч', 'K⁺'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['берберин', 'alpha_lipoic', 'chromium'],
    conditional: ['K⁺ (при дефиците)'],
    doctorOnly: ['инсулин — только по назначению'],
    interactions: ['+ берберин/ALA — риск гипогликемии', '+ сульфонилмочевина — СТОП'],
    assayWarnings: ['гипогликемия — глюкоза всегда под рукой'],
    phase: 'course',
  },
  {
    id: 'clenbuterol',
    name: 'Кленбутерол',
    icon: '🔥',
    mechs: ['cv5', 'cv1', 'hem4', 'cns1'],
    labs: ['K/Na/Mg', 'креатинин', 'ЧСС/АД'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['taurine', 'magnesium', 'potassium (по анализам)'],
    conditional: ['небиволол (ЧСС; осторожно: β-антагонизм; только по назначению врача)'],
    doctorOnly: [],
    interactions: ['клен + β-блокаторы — антагонизм', 'клен + T3 — кардио-нагрузка'],
    assayWarnings: ['K⁺ ↓ — аритмии, контроль электролитов'],
    phase: 'course',
  },
  {
    id: 't3',
    name: 'T3',
    icon: '🦋',
    mechs: ['cv5', 'hem2'],
    labs: ['ТТГ', 'своб. T3/T4', 'кальций/PTH/вит D'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['vitamin_d3', 'calcium', 'vitamin_k2'],
    conditional: ['K/Mg (ЧСС)'],
    doctorOnly: ['T3 — только по назначению врача'],
    interactions: ['T3 + клен — синергичная кардио-нагрузка', 'T3 + GH — тиреоидный контроль'],
    assayWarnings: ['ТТГ снижен — возможен гипертиреоз, обсудите с врачом', 'костная резорбция — D3/кальций/K2'],
    phase: 'course',
  },
  {
    id: 'sarm',
    name: 'SARMs (RAD-140/LGD/ostarine)',
    icon: '🧪',
    mechs: ['liv1', 'cv2', 'cns1', 'rep1'],
    labs: ['АЛТ/АСТ/ГГТ', 'HDL/LDL', 'LH/FSH', 'TT'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['tudca', 'nac', 'omega3'],
    conditional: ['berberine (глюкоза)', 'magnesium (нейро)'],
    doctorOnly: [],
    interactions: ['SARM + оралы — гепатотоксичность', 'SARM + GH — глюкозный контроль'],
    assayWarnings: ['HDL ↓ — контроль липидов', 'ALT ↑ — снизить/отменить'],
    phase: 'course',
  },
  {
    id: 'dht_inject',
    name: 'DHT-инъекционные (мастерон/DHB/примоболан)',
    icon: '🩹',
    mechs: ['cv2', 'hem1', 'rep1', 'hem2'],
    labs: ['HCT/HGB/RBC', 'HDL/LDL', 'LH/FSH', 'PSA'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['hesperidin', 'dandelion', 'omega3'],
    conditional: ['nattokinase/serrapeptase/bromelain (DHB/болденон-класс, HCT)', 'tudca (DHB)'],
    doctorOnly: [],
    interactions: ['DHB + эритроцитоз — контроль HCT', 'мастерон + AI — снижение E2'],
    assayWarnings: ['HCT ↑ (DHB) — контроль эритропоэза', 'PSA — контроль'],
    phase: 'course',
  },
  {
    id: 'glp1',
    name: 'GLP-1 (семаглутид/тирзепатид)',
    icon: '🍽️',
    mechs: ['hem2', 'ren1'],
    labs: ['глюкоза натощак', 'HbA1c', 'HOMA-IR', 'триглицериды'],
    freq: 'частота мониторинга — по назначению врача (доказанные интервалы не установлены)',
    mandatory: ['berberine', 'alpha_lipoic'],
    conditional: ['метформин (HbA1c, врач)'],
    doctorOnly: ['метформин'],
    interactions: ['GLP-1 + инсулин — гипогликемия', 'GLP-1 + GH — глюкозный контроль'],
    assayWarnings: ['тошнота/аппетит — дневник', 'глюкоза — контроль'],
    phase: 'course',
  },
];

/** Определить активные классы PED по состоянию фармы. */
export function detectActivePedClasses(state: any): PedClassMatrixEntry[] {
  const out: PedClassMatrixEntry[] = [];
  const ids = (state?.pharma?.aas || []).map((a: { id?: string }) => String(a.id || '').toLowerCase());
  const has = (rx: RegExp) => ids.some((id: string) => rx.test(id));
  // порядок важен: 19-нор проверяем ДО тестостерона (nandrolone_propionate содержит 'prop')
  if (has(/nand|deca|npp|trest|ment/)) out.push(PED_CLASS_MATRIX[2]);
  if (has(/test_|sust|omnadren/)) out.push(PED_CLASS_MATRIX[0]);
  if (has(/tren/)) out.push(PED_CLASS_MATRIX[1]);
  if (has(/bold|equipoise|dhb/)) out.push(PED_CLASS_MATRIX[3]);
  // полные имена оралов: без голых 'stan'/'meth' (sustanon содержит 'stan')
  if (
    has(
      /oxand|anavar|stanozolol|winstrol|methand|methandienone|dianabol|oxymetholone|anadrol|turinabol|trena|superdrol|halotestin|methyltest|cheque_drops/,
    )
  )
    out.push(PED_CLASS_MATRIX[4]);
  // SARMs
  if (has(/ostarine|lgd|rad140|s23|yk11|mk2866|andarine|sr9009|cardarine|testolone/)) out.push(PED_CLASS_MATRIX[10]);
  // GH-секретагоги по id (mk677 — грелин-миметик, канон pharma-db = class 'gh';
  // раньше ошибочно падал в SARM-класс и получал чужие дозовые тиры/мониторинг).
  if (has(/mk677|mk_677|ibutamoren|ghrp|cjc|sermorelin|ipamorelin|hexarelin|tesamorelin/))
    out.push(PED_CLASS_MATRIX[5]);
  // DHT-inject (мастерон/DHB/примоболан)
  if (has(/masteron|drostanolone|dhb|primobolan|methenolone|mesterolone/)) out.push(PED_CLASS_MATRIX[11]);
  // GLP-1
  if (has(/semaglutide|tirzepatide|liraglutide|dulaglutide|glp/)) out.push(PED_CLASS_MATRIX[12]);
  if (state?.pharma?.ghIU > 0 || state?.pharma?.hasGH) out.push(PED_CLASS_MATRIX[5]);
  if (state?.pharma?.igfMcg > 0 || state?.pharma?.hasIGF) out.push(PED_CLASS_MATRIX[6]);
  if (state?.pharma?.insulinIU > 0 || state?.pharma?.hasInsulin) out.push(PED_CLASS_MATRIX[7]);
  if (state?.pharma?.clenMcg > 0) out.push(PED_CLASS_MATRIX[8]);
  if (state?.pharma?.t3Mcg > 0) out.push(PED_CLASS_MATRIX[9]);
  return out;
}
