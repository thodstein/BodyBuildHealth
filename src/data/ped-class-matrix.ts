// ════════════════════════════════════════════════════════════════════
//  ped-class-matrix.ts — фарм-матрица 10 КЛАССОВ PED (B9):
//  фармкласс → механизмы (ТОЛЬКО существующие мех-коды 28) → анализы →
//  фаза → обязательная/условная поддержка → doctor-only → взаимодействия →
//  assay-warnings. Используется в калькуляторе (карточка «Фарм-матрица курса»).
// ════════════════════════════════════════════════════════════════════

import {
  appendMedicalFrame,
  isRxProtocolText,
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_INDIVIDUAL,
  MEDICAL_NO_DATA,
  MEDICAL_SOURCE_NONE,
  type MedicalFrame,
} from './medical-protocol-meta';

/**
 * Медицинское обрамление строки фарм-матрицы (интервалы/пороги/Rx, 2026-12-23):
 * ядро строки (интервал/порог) сохраняется дословно, добавляются показание, статус
 * (Rx — только по назначению врача для препаратов), противопоказания, мониторинг,
 * доказательность, источник и дисклеймер. Новых фактов/источников не вносит.
 */
function mf(core: string, opts: MedicalFrame = {}): string {
  return appendMedicalFrame(core, {
    indication: opts.indication,
    rx: opts.rx ?? isRxProtocolText(core),
    contraindications: opts.contraindications ?? MEDICAL_INDIVIDUAL,
    monitoring: opts.monitoring ?? MEDICAL_INDIVIDUAL,
    evidence: opts.evidence ?? MEDICAL_NO_DATA,
    source: opts.source ?? MEDICAL_SOURCE_NONE,
    disclaimer: opts.disclaimer ?? MEDICAL_DISCLAIMER_RU,
  });
}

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
    freq: mf('E2/HCT/липиды каждые 4 нед; LH/FSH после курса'),
    mandatory: ['hcg', 'omega3', 'bergamot'],
    conditional: [
      mf('anastrozole (E2 >60), lab-gated', { rx: true }),
      mf('telmisartan (АД)', { rx: true }),
      mf('tadalafil (эндотелий)', { rx: true }),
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
    freq: mf('PRL/E2 каждые 4 нед; ЧСС/АД ежедневно; ренальный 2-4 нед'),
    mandatory: [
      'nebivolol',
      'astragalus',
      'magnesium_l_threonate',
      'phosphatidylserine',
      'vitamin_b12',
      'theanine',
      'glycine',
    ],
    conditional: [mf('cabergoline (PRL >25, lab-gated)', { rx: true }), 'tudca (при ↑АЛТ)'],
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
    freq: mf('PRL/E2/HPTA каждые 4 нед; HCT каждые 4 нед'),
    mandatory: ['agmatine', 'hesperidin', 'dandelion', 'hcg'],
    conditional: [mf('cabergoline (PRL >25, lab-gated)', { rx: true }), mf('anastrozole (E2)', { rx: true })],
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
    freq: mf('ОАК каждые 2-4 нед; ферритин каждые 4 нед'),
    mandatory: ['nattokinase', 'serrapeptase', 'bromelain', 'hesperidin'],
    conditional: [
      mf('эритроцитаферез/флеботомия (HCT >54%, ♀ >52%, врач)', { rx: true }),
      mf('telmisartan (АД)', { rx: true }),
    ],
    doctorOnly: ['эритроцитаферез', 'флеботомия'],
    interactions: ['фибринолитики + антикоагулянты — кровотечение', 'высокие дозы → эритроцитоз'],
    assayWarnings: [
      'HCT/ферритин — контроль эритропоэза',
      mf('TSAT <20% при ферритине ↑ → обсудите с врачом возможную перегрузку железом'),
    ],
    phase: 'course',
  },
  {
    id: 'oral17',
    name: 'Оралы 17α (винстрол/анавар/дианабол/анаdrol)',
    icon: '💊',
    mechs: ['liv1', 'liv2', 'liv3', 'cv2'],
    labs: ['АЛТ/АСТ/ГГТ/билирубин', 'липиды (HDL↓)', 'ЩФ'],
    freq: mf('LFT каждые 2 нед; не дольше 6-8 нед'),
    mandatory: ['tudca', 'nac', 'milk_thistle', 'omega3'],
    conditional: [mf('ниацин (HDL)'), mf('coq10')],
    doctorOnly: [],
    interactions: ['2+ орала — СТОП-комбо', 'орал + GH — синергичная гепатотоксичность'],
    assayWarnings: [
      mf('HDL ↓ до 50% — контроль липидов'),
      mf('АЛТ/АСТ >2×ВГН (♂ >80 / ♀ >62) → обсудите с врачом снижение дозы/пересмотр курса'),
    ],
    phase: 'course',
  },
  {
    id: 'gh',
    name: 'GH',
    icon: '📈',
    mechs: ['hem2', 'cns5', 'cv2'],
    labs: ['глюкоза натощак', 'HbA1c', 'IGF-1', 'K/Mg'],
    freq: mf('глюкоза/HbA1c каждые 4 нед; IGF-1 каждые 6-8 нед'),
    mandatory: ['berberine', 'alpha_lipoic', 'taurine'],
    conditional: ['chromium', mf('metformin (HbA1c >6, врач)', { rx: true })],
    doctorOnly: ['metformin'],
    interactions: ['GH + инсулин — риск гипогликемии', 'GH + оралы — гепатотоксичность'],
    assayWarnings: ['IGF-1 — верхняя граница возрастной нормы', mf('глюкоза при дозе >4 МЕ')],
    phase: 'course',
  },
  {
    id: 'igf',
    name: 'IGF-1',
    icon: '🧬',
    mechs: ['hem3', 'cns5'],
    labs: ['глюкоза — контроль по назначению врача', 'глюкоза натощак'],
    freq: mf('3р/сут первую неделю, далее натощак еженедельно'),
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
    freq: mf('ежедневно первую неделю; K⁺ каждые 4 нед'),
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
    freq: mf('электролиты каждые 2 нед; ЧСС/АД ежедневно'),
    mandatory: ['taurine', 'magnesium', 'potassium (по анализам)'],
    conditional: [mf('небиволол (ЧСС >90, осторожно: β-антагонизм)', { rx: true })],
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
    freq: mf('ТТГ/T3/T4 каждые 4 нед; костный контроль'),
    mandatory: ['vitamin_d3', 'calcium', 'vitamin_k2'],
    conditional: ['K/Mg (ЧСС)'],
    doctorOnly: ['T3 — только по назначению врача'],
    interactions: ['T3 + клен — синергичная кардио-нагрузка', 'T3 + GH — тиреоидный контроль'],
    assayWarnings: [mf('ТТГ <0.1 — возможен гипертиреоз, обсудите с врачом'), 'костная резорбция — D3/кальций/K2'],
    phase: 'course',
  },
  {
    id: 'sarm',
    name: 'SARMs (RAD-140/LGD/ostarine)',
    icon: '🧪',
    mechs: ['liv1', 'cv2', 'cns1', 'rep1'],
    labs: ['АЛТ/АСТ/ГГТ', 'HDL/LDL', 'LH/FSH', 'TT'],
    freq: mf('LFT каждые 4 нед; липиды каждые 4 нед; HPTA после курса'),
    mandatory: ['tudca', 'nac', 'omega3'],
    conditional: ['berberine (глюкоза)', 'magnesium (нейро)'],
    doctorOnly: [],
    interactions: ['SARM + оралы — гепатотоксичность', 'SARM + GH — глюкозный контроль'],
    assayWarnings: ['HDL ↓ — контроль липидов', mf('ALT ↑ — обсудите с врачом снижение дозы/отмену')],
    phase: 'course',
  },
  {
    id: 'dht_inject',
    name: 'DHT-инъекционные (мастерон/DHB/примоболан)',
    icon: '🩹',
    mechs: ['cv2', 'hem1', 'rep1', 'hem2'],
    labs: ['HCT/HGB/RBC', 'HDL/LDL', 'LH/FSH', 'PSA'],
    freq: mf('ОАК каждые 4 нед; липиды каждые 4 нед'),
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
    freq: mf('глюкоза/HbA1c каждые 4 нед'),
    mandatory: ['berberine', 'alpha_lipoic'],
    conditional: [mf('метформин (HbA1c, врач)', { rx: true })],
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
