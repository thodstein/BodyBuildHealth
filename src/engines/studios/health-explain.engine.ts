/**
 * health-explain.engine.ts — L8 «Спроси почему» раздела «Анализы» студии
 * «Здоровье» (Training Ledger v2, волна 23 / HS-2).
 *
 * Правила-объяснения БЕЗ LLM. Источники утверждений — только существующие
 * контуры проекта:
 *  - находки: маркеры вне нормы (`resolveLabFlag` — `interpretLabs` / бланк /
 *    `getLabNorm`), панели с 2+ отклонениями (`labs-panels.engine`), скоры
 *    `health-score-cards.engine` (watch/alert) и блоки `clinical-risk-scores`
 *    (attention/high);
 *  - возможные причины: `blood-stack-macro` (`elevatedBy`/`decreasedBy` для
 *    высокого/низкого значения) — с явной пометкой «возможные причины, не
 *    диагноз»; где списка нет — общее правило панели;
 *  - связанные маркеры: панели `labs-panels.engine` (железо: ферритин/HGB/MCV,
 *    печень: ALT/AST/GGT/BIL, липиды: LDL/HDL/TG, почки: креатинин/eGFR/UA/UACR,
 *    HPG: TT/LH/FSH/E2/PRL, HCT: HCT/HGB/RBC);
 *  - срок пересдачи — только существующее правило `prevention-due.engine`
 *    (шаг 4 недели от последнего бланка).
 *
 * Если правила для находки нет — честный общий ответ «данных для правила нет —
 * обсудите с врачом» + дисклеймер. Дозировок и назначений модуль не выдаёт.
 * Чистый модуль без React/localStorage.
 */
import type { LabPoint } from '../../core/types';
import { ucumInfo } from '../../core/constants';
import { interpretLabs, type LabCompositeResult } from '../lab-analysis.engine';
import { getBloodMarkerByCode } from '../blood-stack-macro.engine';
import type { ClinicalRiskResult } from '../clinical-risk-scores';
import { buildHealthScoreCards, type HealthScoreCard, type HealthScoreCardStatus } from './health-score-cards.engine';
import { LAB_PANEL_DEFS, panelForCode, type LabPanelId } from './labs-panels.engine';
import { latestLabPointMap, normalizeLabCode, resolveLabFlag, type ResolvedLabFlag } from './labs-compare.engine';

export type ExplainFindingFlag = 'low' | 'high' | 'critical_high' | 'watch' | 'alert';

export interface ExplainableFinding {
  id: string;
  code: string;
  label: string;
  value: number | string;
  unit: string;
  flag: ExplainFindingFlag;
  date: string;
  question: string;
}

export interface ExplainCtx {
  labs?: LabPoint[] | null;
  sex?: 'male' | 'female';
  /** Готовый разбор `interpretLabs` (иначе считается по labs). */
  labAnalysis?: LabCompositeResult | null;
  age?: number | null;
  weightKg?: number | null;
  heightCm?: number | null;
  /** Готовые карточки L7 (иначе считаются здесь). */
  scoreCards?: HealthScoreCard[] | null;
  /** Готовый результат `evaluateClinicalRiskScores` (блоки attention/high → находки). */
  risk?: ClinicalRiskResult | null;
}

export interface ExplainReason {
  text: string;
  source: string;
}

export interface ExplainRelatedMarker {
  code: string;
  label: string;
  value?: number;
  unit?: string;
  note: string;
}

export interface FindingExplanation {
  title: string;
  summary: string;
  possibleReasons: ExplainReason[];
  relatedMarkers: ExplainRelatedMarker[];
  nextSteps: string[];
  sources: string[];
  disclaimer: string;
}

export const HEALTH_EXPLAIN_DISCLAIMER = 'Это справочная информация по вашим данным, не диагноз и не назначение.';

const GENERIC_STEPS = [
  'Обсудите результат с врачом — интерпретация с учётом анамнеза, осмотра и других анализов.',
  'Не меняйте самостоятельно препараты, дозы и добавки по одному показателю.',
];

const RETEST_STEP =
  'Ориентир пересдачи в приложении — 4 недели от последнего бланка (раздел «Профилактика»); точный срок назовёт врач.';
const RETEST_SOURCE = 'PreventionDue: retest 4 недели';

type RuleId =
  | 'liver'
  | 'iron'
  | 'lipids'
  | 'renal'
  | 'hpg'
  | 'hct'
  | 'thyroid'
  | 'inflammation'
  | 'metabolic'
  | 'vitamins'
  | 'cbc'
  | 'coag'
  | 'urine'
  | 'bmi'
  | 'cvd';

interface RelatedDef {
  code: string;
  label: string;
  aliases: string[];
}

function rel(code: string, label: string, ...aliases: string[]): RelatedDef {
  return { code, label, aliases: [code, ...aliases] };
}

const REL = {
  ALT: rel('ALT', 'АЛТ'),
  AST: rel('AST', 'АСТ', 'ACT'),
  GGT: rel('GGT', 'ГГТ'),
  BIL: rel('BIL', 'Билирубин общий', 'BILIRUBIN', 'TBIL'),
  PLT: rel('PLT', 'Тромбоциты', 'THROMBOCYTES', 'PLATELETS'),
  ALP: rel('ALP', 'Щелочная фосфатаза'),
  FERRITIN: rel('FERRITIN', 'Ферритин'),
  HGB: rel('HGB', 'Гемоглобин', 'HB', 'HEMOGLOBIN'),
  HCT: rel('HCT', 'Гематокрит', 'HEMATOCRIT'),
  RBC: rel('RBC', 'Эритроциты', 'ERYTHROCYTES'),
  MCV: rel('MCV', 'MCV'),
  MCH: rel('MCH', 'MCH'),
  IRON: rel('IRON', 'Железо сывороточное'),
  TRANSFERRIN: rel('TRANSFERRIN', 'Трансферрин'),
  LDL: rel('LDL', 'ЛПНП'),
  HDL: rel('HDL', 'ЛПВП'),
  TG: rel('TG', 'Триглицериды', 'TRIGLYCERIDES'),
  TC: rel('TC', 'Холестерин общий', 'CHOL', 'CHOLESTEROL'),
  APO_B: rel('APO_B', 'АпоB', 'APOB'),
  CREATININE: rel('CREATININE', 'Креатинин', 'CREAT', 'КРЕАТИНИН'),
  EGFR: rel('EGFR', 'eGFR (CKD-EPI)', 'eGFR'),
  UA: rel('UA', 'Мочевая кислота', 'URIC_ACID'),
  UACR: rel('UACR', 'UACR (альбумин/креатинин мочи)'),
  UREA: rel('UREA', 'Мочевина'),
  TT: rel('TT', 'Тестостерон общий', 'TESTOSTERONE', 'TESTOSTERONE_TOTAL', 'TEST'),
  LH: rel('LH', 'ЛГ'),
  FSH: rel('FSH', 'ФСГ'),
  E2: rel('E2', 'Эстрадиол', 'ESTRADIOL'),
  PRL: rel('PRL', 'Пролактин', 'PROLACTIN'),
  TSH: rel('TSH', 'ТТГ'),
  FT4: rel('FT4', 'Т4 свободный', 'FREE_T4', 'T4_FREE'),
  FT3: rel('FT3', 'Т3 свободный', 'FREE_T3', 'T3_FREE'),
  T4: rel('T4', 'Т4 общий'),
  T3: rel('T3', 'Т3 общий'),
  CRP: rel('CRP', 'СРБ'),
  HSCRP: rel('HSCRP', 'hs-СРБ', 'HS_CRP', 'CRP_HS'),
  HOMOCYSTEINE: rel('HOMOCYSTEINE', 'Гомоцистеин'),
  ESR: rel('ESR', 'СОЭ', 'SOE'),
  FIBRINOGEN: rel('FIBRINOGEN', 'Фибриноген'),
  GLU: rel('GLU', 'Глюкоза', 'GLUCOSE'),
  INS: rel('INS', 'Инсулин', 'INSULIN'),
  HOMA: rel('HOMA', 'HOMA-IR', 'HOMA_IR', 'HOMA-IR'),
  HBA1C: rel('HBA1C', 'HbA1c'),
  VITD: rel('VITD', 'Витамин D', 'VIT_D', 'VITAMIN_D'),
  B12: rel('B12', 'Витамин B12', 'VITAMIN_B12'),
  FOLATE: rel('FOLATE', 'Фолат', 'FOL', 'FOLAT'),
  VITA: rel('VITA', 'Витамин A', 'VITAMIN_A'),
  WBC: rel('WBC', 'Лейкоциты', 'LEUKOCYTES'),
  D_DIMER: rel('D_DIMER', 'D-димер', 'DIMER', 'D-DIMER'),
  INR: rel('INR', 'МНО'),
  APTT: rel('APTT', 'АЧТВ'),
  TROPONIN: rel('TROPONIN', 'Тропонин', 'TROPONIN_I'),
  BNP: rel('BNP', 'BNP', 'NT_PROBNP'),
};

interface ExplainRule {
  title: string;
  summary: string;
  sources: string[];
  related: RelatedDef[];
  genericReasons: string[];
  extraSteps?: string[];
}

const RULES: Record<RuleId, ExplainRule> = {
  liver: {
    title: 'Печень: АЛТ, АСТ, ГГТ',
    summary:
      'Печёночные ферменты оценивают в панели «Печень» вместе с АЛТ, АСТ, ГГТ, ЩФ и билирубином; это возможные причины, а не диагноз.',
    sources: ['LabsPanels: liver', 'ClinicalRiskScores: hepatic (FIB-4)', 'HealthScoreCards: FIB-4'],
    related: [REL.ALT, REL.AST, REL.GGT, REL.BIL, REL.ALP],
    genericReasons: [
      'Отклонение печёночного маркера оценивают вместе с АЛТ, АСТ, ГГТ и билирубином; возможные причины называет врач по анамнезу и другим анализам.',
    ],
    extraSteps: ['Сверить печёночные маркеры и FIB-4 в блоках «Панели анализов» и «Скоры и индексы».'],
  },
  iron: {
    title: 'Железо и кроветворение',
    summary:
      'Ферритин, железо и транспорт железа оценивают в связке с гемоглобином и MCV; ферритин — острофазовый белок (LabsIndices: cns2). Это возможные причины, не диагноз.',
    sources: ['LabsPanels: iron', 'LabsIndices: cns2 (ферритин — острофазовый белок)'],
    related: [REL.FERRITIN, REL.HGB, REL.MCV, REL.IRON, REL.TRANSFERRIN],
    genericReasons: [
      'Отклонение маркера железа/кроветворения оценивают вместе с ферритином, гемоглобином и MCV — возможные причины называет врач по анамнезу и другим анализам.',
    ],
    extraSteps: ['Сверить ферритин, гемоглобин и MCV в панелях «Железо и кроветворение» и «Общий анализ крови».'],
  },
  lipids: {
    title: 'Липиды: ЛПНП, ЛПВП, триглицериды',
    summary:
      'Липидный профиль оценивают целиком: ЛПНП, ЛПВП, триглицериды и общий холестерин. Ориентиры флагов — справочник норм приложения (LDL_FLAG_STEPS, TG_FLAG_STEPS, HDL_LOW). Это возможные причины, не диагноз.',
    sources: [
      'LabsPanels: lipids',
      'ClinicalRiskScores: cvd (SCORE2/PREVENT)',
      'LabNorms: LDL_FLAG_STEPS/TG_FLAG_STEPS/HDL_LOW',
    ],
    related: [REL.LDL, REL.HDL, REL.TG, REL.TC, REL.APO_B],
    genericReasons: [
      'Уровень липидов оценивают в панели вместе с ЛПНП, ЛПВП и триглицеридами; возможные причины называет врач по анамнезу и другим анализам.',
    ],
    extraSteps: ['Посмотреть блок «Сердце и сосуды» в «Профилактике» (клинические риск-скоры).'],
  },
  renal: {
    title: 'Почки: креатинин, СКФ, мочевая кислота',
    summary:
      'Функцию почек оценивают вместе: креатинин, eGFR (CKD-EPI 2021), мочевина, мочевая кислота и UACR (KDIGO 2024). Это возможные причины, не диагноз.',
    sources: ['LabsPanels: renal', 'ClinicalRiskScores: renal (KDIGO 2024)', 'HealthScoreCards: eGFR (CKD-EPI 2021)'],
    related: [REL.CREATININE, REL.EGFR, REL.UA, REL.UACR, REL.UREA],
    genericReasons: [
      'Отклонение почечного маркера оценивают вместе с креатинином, eGFR, мочевой кислотой и UACR; возможные причины называет врач по анамнезу и другим анализам.',
    ],
    extraSteps: ['Сверить eGFR и мочевую кислоту в блоках «Скоры и индексы» и «Панели анализов».'],
  },
  hpg: {
    title: 'Гормоны (HPG-ось): тестостерон, ЛГ, ФСГ, эстрадиол',
    summary:
      'Гормоны оси оценивают вместе: общий/свободный тестостерон, ЛГ, ФСГ, эстрадиол и пролактин. Паттерн (первичный/вторичный) разбирает блок HPG-оси; на фоне ААС/ПКТ восстановление может занимать месяцы. Это возможные причины, не диагноз.',
    sources: ['ClinicalRiskScores: HPG', 'LabsPanels: hormones'],
    related: [REL.TT, REL.LH, REL.FSH, REL.E2, REL.PRL],
    genericReasons: [
      'Отклонение гормона оценивают в связке с тестостероном, ЛГ, ФСГ и эстрадиолом; возможные причины называет врач-эндокринолог по анамнезу и другим анализам.',
    ],
    extraSteps: ['Посмотреть блок «Гормоны (HPG-ось)» в «Профилактике» (клинические риск-скоры).'],
  },
  hct: {
    title: 'Гематокрит и эритроцитоз',
    summary:
      'Гематокрит оценивают вместе с гемоглобином и эритроцитами; ступени HCT — HCT_STEPS/HCT_THRESHOLDS (эритроцитоз → коррекция → выраженный). Это возможные причины, не диагноз.',
    sources: [
      'ClinicalRiskScores: hematocrit',
      'LabsPanels: cbc',
      'LabNorms: HCT_STEPS/HCT_THRESHOLDS',
      'HealthScoreCards: HCT_STEPS',
    ],
    related: [REL.HCT, REL.HGB, REL.RBC, REL.FERRITIN],
    genericReasons: [
      'Отклонение гематокрита/гемоглобина оценивают вместе с эритроцитами и ферритином; возможные причины называет врач по анамнезу и другим анализам.',
    ],
    extraSteps: ['Сверить ступени HCT в блоке «Скоры и индексы» и блок «Гематокрит / эритроцитоз» в «Профилактике».'],
  },
  thyroid: {
    title: 'Щитовидная железа: ТТГ, свободные Т3/Т4',
    summary: 'Тиреоидные маркеры оценивают вместе: ТТГ, свободные Т3 и Т4. Это возможные причины, не диагноз.',
    sources: ['LabsPanels: thyroid', 'BloodStackMacro: TSH'],
    related: [REL.TSH, REL.FT4, REL.FT3, REL.T4, REL.T3],
    genericReasons: [
      'Отклонение тиреоидного маркера оценивают вместе с ТТГ и свободными Т3/Т4; возможные причины называет врач-эндокринолог.',
    ],
    extraSteps: ['Сверить ТТГ, свободные Т3/Т4 в панели «Щитовидная железа».'],
  },
  inflammation: {
    title: 'Воспаление: СРБ, гомоцистеин, СОЭ',
    summary:
      'Маркеры воспаления оценивают вместе: СРБ/hs-СРБ, гомоцистеин, СОЭ и фибриноген. Это возможные причины, не диагноз.',
    sources: ['LabsPanels: inflammation', 'BloodStackMacro: hsCRP'],
    related: [REL.CRP, REL.HSCRP, REL.HOMOCYSTEINE, REL.ESR, REL.FIBRINOGEN],
    genericReasons: [
      'Отклонение маркера воспаления оценивают вместе с СРБ, гомоцистеином и СОЭ; возможные причины называет врач по анамнезу и другим анализам.',
    ],
    extraSteps: ['Посмотреть панели «Воспаление» и «Общий анализ крови».'],
  },
  metabolic: {
    title: 'Углеводы и инсулинорезистентность',
    summary:
      'Глюкоза, инсулин и HbA1c оцениваются вместе; HOMA-IR = глюкоза × инсулин / 22.5, пороги карточки приложения — <2.5 норма, 2.5–4.0 внимание, ≥4.0 отклонение. Это возможные причины, не диагноз.',
    sources: ['LabsPanels: metabolic', 'HealthScoreCards: HOMA-IR', 'LabAnalysis: computeHOMA_IR'],
    related: [REL.GLU, REL.INS, REL.HOMA, REL.HBA1C],
    genericReasons: [
      'Углеводный обмен оценивают вместе с глюкозой, инсулином и HbA1c; возможные причины называет врач-эндокринолог.',
    ],
    extraSteps: ['Посмотреть HOMA-IR в блоке «Скоры и индексы».'],
  },
  vitamins: {
    title: 'Витамины и микронутриенты',
    summary: 'Витамин D, B12 и фолат оценивают в панели «Витамины». Это возможные причины, не диагноз.',
    sources: ['LabsPanels: vitamins'],
    related: [REL.VITD, REL.B12, REL.FOLATE, REL.VITA],
    genericReasons: [
      'Отклонение витамина оценивают с учётом приёма БАД и других анализов; возможные причины называет врач.',
    ],
    extraSteps: ['Сверить витамины в панели «Витамины».'],
  },
  cbc: {
    title: 'Общий анализ крови',
    summary:
      'Лейкоциты, тромбоциты и индексы эритроцитов оценивают в общем анализе крови вместе с гемоглобином и гематокритом. Это возможные причины, не диагноз.',
    sources: ['LabsPanels: cbc'],
    related: [REL.HGB, REL.HCT, REL.PLT, REL.WBC, REL.MCV],
    genericReasons: [
      'Отклонение в общем анализе крови оценивают в связке с гемоглобином, гематокритом, лейкоцитами и тромбоцитами; возможные причины называет врач.',
    ],
    extraSteps: ['Посмотреть панель «Общий анализ крови».'],
  },
  coag: {
    title: 'Коагуляция и сердечные маркеры',
    summary:
      'D-димер, МНО, АЧТВ, тропонин и BNP оценивают по показаниям вместе с общим анализом крови. Это возможные причины, не диагноз.',
    sources: ['LabsPanels: coag'],
    related: [REL.D_DIMER, REL.INR, REL.APTT, REL.TROPONIN, REL.BNP],
    genericReasons: [
      'Отклонение маркера коагуляции/сердца оценивает врач по показаниям и другим анализам; возможные причины называет врач.',
    ],
    extraSteps: ['Посмотреть панель «Коагуляция и сердце».'],
  },
  urine: {
    title: 'Общий анализ мочи',
    summary:
      'Показатели мочи оценивают в панели «Моча» вместе с креатинином и eGFR. Это возможные причины, не диагноз.',
    sources: ['LabsPanels: urine'],
    related: [REL.CREATININE, REL.EGFR, REL.UACR],
    genericReasons: [
      'Отклонение в анализе мочи оценивают вместе с почечными маркерами; возможные причины называет врач.',
    ],
    extraSteps: ['Посмотреть панель «Моча» и почечные маркеры.'],
  },
  bmi: {
    title: 'Индекс массы тела (ИМТ)',
    summary:
      'ИМТ = вес / рост² (кг/м²); категории ВОЗ в карточке приложения (18.5–24.9 норма, 25–29.9 избыточная масса, ≥30 ожирение). У атлетов ИМТ не отражает состав тела — это не диагноз.',
    sources: ['HealthScoreCards: ИМТ (ВОЗ)'],
    related: [],
    genericReasons: [
      'ИМТ — скрининговый ориентир: мышцы и вода могут завышать его; оценивайте вместе с составом тела и врачом.',
    ],
    extraSteps: ['Посмотреть карточку ИМТ в блоке «Скоры и индексы».'],
  },
  cvd: {
    title: 'Сердце и сосуды (ССЗ-контекст)',
    summary:
      'Блок ССЗ-контекста использует липиды, АД, курение, диабет и шкалы SCORE2/PREVENT; у пользователей ААС валидированных прогнозных шкал нет. Это не диагноз.',
    sources: [
      'ClinicalRiskScores: cvd',
      'ClinicalRiskScores: sources (Windfeld-Mathiasen 2025; SCORE2 ESC 2021; PREVENT AHA 2023/2024)',
    ],
    related: [REL.TC, REL.LDL, REL.HDL, REL.TG, REL.HSCRP],
    genericReasons: [
      'Контекст ССЗ оценивают по липидам и факторам риска (АД, курение, диабет, семейный анамнез); интерпретацию даёт врач.',
    ],
    extraSteps: ['Посмотреть блок «Сердце и сосуды» в «Профилактике» (клинические риск-скоры).'],
  },
};

/** Коды маркеров (хранение + канонические алиасы) → правило панели. */
const RULE_CODES: Record<Exclude<RuleId, 'bmi' | 'cvd' | 'urine'>, string[]> = {
  liver: [
    'ALT',
    'AST',
    'GGT',
    'ALP',
    'BIL',
    'BILIRUBIN',
    'TBIL',
    'DBIL',
    'DIRECT_BIL',
    'ALB',
    'ALBUMIN',
    'TP',
    'TOTAL_PROTEIN',
  ],
  iron: ['FERRITIN', 'IRON', 'TRANSFERRIN', 'UIBC', 'TIBC', 'TSAT', 'TRANSFERRIN_SAT', 'MCV', 'MCH'],
  lipids: [
    'LDL',
    'HDL',
    'TG',
    'TRIGLYCERIDES',
    'TC',
    'CHOL',
    'CHOLESTEROL',
    'APO_B',
    'APOB',
    'APO_A1',
    'LP_A',
    'LPA',
    'NON_HDL',
  ],
  renal: [
    'CREATININE',
    'CREAT',
    'UREA',
    'UA',
    'URIC_ACID',
    'EGFR',
    'UACR',
    'CYSTATIN_C',
    'CYSTATIN',
    'K',
    'NA',
    'CA',
    'P',
    'MG',
  ],
  hpg: [
    'TT',
    'TESTOSTERONE',
    'TESTOSTERONE_TOTAL',
    'TEST',
    'FT',
    'TESTOSTERONE_FREE',
    'E2',
    'ESTRADIOL',
    'PRL',
    'PROLACTIN',
    'LH',
    'FSH',
    'SHBG',
    'DHT',
    'INHB',
    'INHIBIN_B',
    'AMH',
  ],
  hct: ['HCT', 'HEMATOCRIT', 'HGB', 'HEMOGLOBIN', 'HB', 'RBC', 'ERYTHROCYTES'],
  thyroid: ['TSH', 'FT3', 'FREE_T3', 'FT4', 'FREE_T4', 'T3', 'T4', 'TPO', 'AT_TPO', 'TPO_AB', 'TG_AB'],
  inflammation: ['CRP', 'HSCRP', 'HS_CRP', 'CRP_HS', 'HOMOCYSTEINE', 'ESR', 'SOE', 'FIBRINOGEN'],
  metabolic: ['GLU', 'GLUCOSE', 'INS', 'INSULIN', 'HOMA', 'HOMA_IR', 'HBA1C', 'HOMOGLOB'],
  vitamins: ['VITD', 'VIT_D', 'VITAMIN_D', 'VITA', 'VITAMIN_A', 'B12', 'VITAMIN_B12', 'FOLATE', 'FOL'],
  cbc: ['WBC', 'LEUKOCYTES', 'PLT', 'THROMBOCYTES', 'PLATELETS', 'MCHC', 'RDW', 'NEUT', 'LYMPH', 'EOS'],
  coag: ['D_DIMER', 'DIMER', 'INR', 'PT', 'APTT', 'TROPONIN', 'TROPONIN_I', 'BNP', 'NT_PROBNP'],
};

const CODE_TO_RULE = new Map<string, RuleId>();
for (const [ruleId, codes] of Object.entries(RULE_CODES) as Array<[RuleId, string[]]>) {
  for (const code of codes) CODE_TO_RULE.set(code, ruleId);
}

const PANEL_TO_RULE: Record<LabPanelId, RuleId> = {
  cbc: 'cbc',
  lipids: 'lipids',
  liver: 'liver',
  renal: 'renal',
  thyroid: 'thyroid',
  hormones: 'hpg',
  iron: 'iron',
  inflammation: 'inflammation',
  metabolic: 'metabolic',
  vitamins: 'vitamins',
  urine: 'urine',
  coag: 'coag',
};

const CARD_TO_RULE: Record<HealthScoreCard['id'], RuleId> = {
  homa: 'metabolic',
  fib4: 'liver',
  egfr: 'renal',
  hct: 'hct',
  bmi: 'bmi',
};

const RISK_TO_RULE: Record<string, RuleId> = {
  cvd: 'cvd',
  hepatic: 'liver',
  renal: 'renal',
  hematocrit: 'hct',
  hpg: 'hpg',
};

/** Код маркера → код в `blood-stack-macro` (для списков возможных причин). */
const BLOOD_CODE_BY_MARKER: Record<string, string> = {
  ALT: 'ALT',
  AST: 'AST',
  GGT: 'GGT',
  CREATININE: 'Creatinine',
  CREAT: 'Creatinine',
  CYSTATIN_C: 'Cystatin_C',
  CYSTATIN: 'Cystatin_C',
  HDL: 'HDL',
  LDL: 'LDL',
  TT: 'Testosterone_Total',
  TESTOSTERONE: 'Testosterone_Total',
  TESTOSTERONE_TOTAL: 'Testosterone_Total',
  TEST: 'Testosterone_Total',
  E2: 'Estradiol',
  ESTRADIOL: 'Estradiol',
  PRL: 'Prolactin',
  PROLACTIN: 'Prolactin',
  LH: 'LH',
  FSH: 'FSH',
  PSA: 'PSA',
  TSH: 'TSH',
  HCT: 'Hematocrit',
  HEMATOCRIT: 'Hematocrit',
  CRP: 'hsCRP',
  HSCRP: 'hsCRP',
  HS_CRP: 'hsCRP',
  CRP_HS: 'hsCRP',
};

function normalizedKey(raw: string): string {
  return normalizeLabCode(raw).replace(/[^A-Z0-9_]/g, '_');
}

function ruleIdForCode(code: string): RuleId | null {
  const key = normalizedKey(code);
  if (!key) return null;
  if (key.startsWith('URINE_')) return 'urine';
  return CODE_TO_RULE.get(key) ?? null;
}

function ruleForFinding(finding: ExplainableFinding): RuleId | null {
  if (finding.id.startsWith('panel:')) {
    const panelId = finding.id.slice('panel:'.length) as LabPanelId;
    return PANEL_TO_RULE[panelId] ?? null;
  }
  if (finding.id.startsWith('card:')) {
    const cardId = finding.id.slice('card:'.length) as HealthScoreCard['id'];
    return CARD_TO_RULE[cardId] ?? null;
  }
  if (finding.id.startsWith('risk:')) {
    return RISK_TO_RULE[finding.id.slice('risk:'.length)] ?? null;
  }
  return ruleIdForCode(finding.code);
}

const FLAG_TOKENS: Record<ExplainFindingFlag, number> = {
  critical_high: 0,
  alert: 1,
  high: 2,
  low: 2,
  watch: 3,
};

const KIND_RANK = { marker: 0, panel: 1, card: 2, risk: 3 } as const;

function kindOf(id: string): keyof typeof KIND_RANK {
  if (id.startsWith('panel:')) return 'panel';
  if (id.startsWith('card:')) return 'card';
  if (id.startsWith('risk:')) return 'risk';
  return 'marker';
}

function markerQuestion(label: string, flag: ResolvedLabFlag): string {
  if (flag === 'low') return `Почему ${label} ниже нормы?`;
  if (flag === 'critical_high') return `Почему ${label} критически высоко?`;
  return `Почему ${label} выше нормы?`;
}

function validLabsOf(labs: LabPoint[] | null | undefined): LabPoint[] {
  return (Array.isArray(labs) ? labs : []).filter((p) => {
    if (!p || p.archived === true) return false;
    if (!normalizeLabCode(p.code)) return false;
    return Number.isFinite(Number(p.value));
  });
}

function isoDateOf(raw: unknown): string {
  const s = String(raw ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function flagForCard(status: HealthScoreCardStatus): ExplainFindingFlag | null {
  if (status === 'alert') return 'alert';
  if (status === 'watch') return 'watch';
  return null;
}

/**
 * Находки для блока «Спроси почему»: маркеры вне нормы, панели с 2+ отклонениями,
 * пограничные/высокие скоры L7 и блоки клинических риск-скоров (attention/high).
 * Все пороги — из существующих движков; сортировка: критическое → отклонения →
 * внимание, затем маркер → панель → скор → риск-блок, затем по названию.
 */
export function listExplainableFindings(labs: LabPoint[] | null | undefined, ctx?: ExplainCtx): ExplainableFinding[] {
  const validLabs = validLabsOf(labs);
  const latest = latestLabPointMap(validLabs);
  const sex = ctx?.sex;
  const out: ExplainableFinding[] = [];

  // 1) Маркеры вне нормы (флаг — resolveLabFlag: interpretLabs / бланк / getLabNorm).
  const panelStats = new Map<LabPanelId, { total: number; deviations: number; critical: number; date: string }>();
  for (const [code, point] of latest) {
    const flag = resolveLabFlag(point, sex);
    const panelId = panelForCode(code);
    if (panelId) {
      const stat = panelStats.get(panelId) ?? { total: 0, deviations: 0, critical: 0, date: '' };
      stat.total += 1;
      const d = isoDateOf(point.date);
      if (d && d > stat.date) stat.date = d;
      if (flag === 'low' || flag === 'high' || flag === 'critical_high') stat.deviations += 1;
      if (flag === 'critical_high') stat.critical += 1;
      panelStats.set(panelId, stat);
    }
    if (flag !== 'low' && flag !== 'high' && flag !== 'critical_high') continue;
    const info = ucumInfo(code);
    const label = info?.name || String(point.name || '').trim() || code;
    const unit = String(point.unit || '').trim() || info?.prefUnit || '';
    out.push({
      id: `marker:${code}`,
      code,
      label,
      value: Number(point.value),
      unit,
      flag,
      date: isoDateOf(point.date),
      question: markerQuestion(label, flag),
    });
  }

  // 2) Панели с 2+ отклонениями (подписи — из LAB_PANEL_DEFS, как в L1).
  for (const def of LAB_PANEL_DEFS) {
    const stat = panelStats.get(def.id);
    if (!stat || stat.deviations < 2) continue;
    const value = `${stat.deviations} из ${stat.total}`;
    out.push({
      id: `panel:${def.id}`,
      code: `panel.${def.id}`,
      label: `Панель «${def.label}»`,
      value,
      unit: '',
      flag: stat.critical > 0 ? 'alert' : 'watch',
      date: stat.date,
      question: `Почему в панели «${def.label}» ${value} маркеров вне нормы?`,
    });
  }

  // 3) Скоры и индексы L7: статусы watch/alert (пороги — health-score-cards.engine).
  const cards =
    ctx?.scoreCards ??
    buildHealthScoreCards({
      labs: validLabs,
      labAnalysis: ctx?.labAnalysis ?? interpretLabs(validLabs, sex),
      age: ctx?.age ?? null,
      sex: sex ?? null,
      weightKg: ctx?.weightKg ?? null,
      heightCm: ctx?.heightCm ?? null,
    });
  for (const card of cards) {
    const flag = flagForCard(card.status);
    if (!flag) continue;
    const word = flag === 'alert' ? 'вне нормы' : 'в зоне внимания';
    out.push({
      id: `card:${card.id}`,
      code: `card.${card.id}`,
      label: card.label,
      value: card.value,
      unit: card.unit || '',
      flag,
      date: '',
      question: `Почему ${card.label} ${word}?`,
    });
  }

  // 4) Клинические риск-скоры: блоки attention/high (clinical-risk-scores).
  for (const block of ctx?.risk?.blocks ?? []) {
    if (block.status !== 'attention' && block.status !== 'high') continue;
    const flag: ExplainFindingFlag = block.status === 'high' ? 'alert' : 'watch';
    const word = block.status === 'high' ? 'отклонение' : 'внимание';
    out.push({
      id: `risk:${block.id}`,
      code: `risk.${block.id}`,
      label: block.title,
      value: block.value ?? '',
      unit: '',
      flag,
      date: '',
      question: `Почему блок «${block.title}» — ${word}?`,
    });
  }

  out.sort((a, b) => {
    const byFlag = FLAG_TOKENS[a.flag] - FLAG_TOKENS[b.flag];
    if (byFlag !== 0) return byFlag;
    const byKind = KIND_RANK[kindOf(a.id)] - KIND_RANK[kindOf(b.id)];
    if (byKind !== 0) return byKind;
    return a.label.localeCompare(b.label, 'ru') || a.id.localeCompare(b.id);
  });
  return out;
}

const FLAG_NOTES: Record<ResolvedLabFlag, string> = {
  low: 'ниже нормы',
  normal: 'в норме',
  high: 'выше нормы',
  critical_high: 'критически высоко',
  unknown: 'норма не определена',
};

function findLatestRelated(
  labs: LabPoint[] | null | undefined,
  def: RelatedDef,
  sex?: 'male' | 'female',
): { value: number; unit: string; flag: ResolvedLabFlag } | null {
  const wanted = new Set(def.aliases.map(normalizedKey));
  let best: { point: LabPoint; date: string } | null = null;
  for (const p of labs || []) {
    if (!p || p.archived === true) continue;
    if (!wanted.has(normalizedKey(p.code))) continue;
    if (!Number.isFinite(Number(p.value))) continue;
    const d = isoDateOf(p.date);
    if (!best || d >= best.date) best = { point: p, date: d };
  }
  if (!best) return null;
  return {
    value: Number(best.point.value),
    unit: String(best.point.unit || '').trim() || ucumInfo(best.point.code)?.prefUnit || '',
    flag: resolveLabFlag(best.point, sex),
  };
}

function relatedForFinding(finding: ExplainableFinding, rule: ExplainRule): RelatedDef[] {
  if (finding.id.startsWith('card:')) {
    const cardId = finding.id.slice('card:'.length);
    if (cardId === 'homa') return [REL.GLU, REL.INS];
    if (cardId === 'fib4') return [REL.AST, REL.ALT, REL.PLT];
    if (cardId === 'egfr') return [REL.CREATININE, REL.UACR];
    if (cardId === 'hct') return [REL.HCT, REL.HGB, REL.RBC];
    if (cardId === 'bmi') return [];
  }
  if (finding.id === 'risk:hepatic') return [REL.ALT, REL.AST, REL.GGT, REL.PLT];
  if (finding.id === 'risk:renal') return [REL.CREATININE, REL.EGFR, REL.UACR, REL.UA];
  if (finding.id === 'risk:hematocrit') return [REL.HCT, REL.HGB, REL.RBC];
  if (finding.id === 'risk:cvd') return [REL.TC, REL.LDL, REL.HDL, REL.TG, REL.HSCRP];
  if (finding.id === 'risk:hpg') return [REL.TT, REL.LH, REL.FSH, REL.E2, REL.PRL];
  return rule.related;
}

function macroReasons(finding: ExplainableFinding): ExplainReason[] {
  const macroCode = BLOOD_CODE_BY_MARKER[normalizedKey(finding.code)];
  if (!macroCode) return [];
  const deep = getBloodMarkerByCode(macroCode);
  if (!deep) return [];
  const flag = finding.flag;
  if (flag !== 'high' && flag !== 'low' && flag !== 'critical_high') return [];
  const raw = flag === 'low' ? deep.decreasedBy : deep.elevatedBy;
  const source = `BloodStackMacro: ${macroCode}`;
  const seen = new Set<string>();
  const out: ExplainReason[] = [];
  for (const item of raw || []) {
    const text = String(item ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text, source });
    if (out.length >= 10) break;
  }
  return out;
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const s = String(raw ?? '').trim();
    if (!s) continue;
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/**
 * Объяснение находки по правилам проекта. Для находки без правила — честный
 * общий ответ «данных для правила нет — обсудите с врачом» и дисклеймер.
 * `ctx` даёт значения связанных маркеров (`labs`) и пол для норм.
 */
export function explainFinding(finding: ExplainableFinding, ctx?: ExplainCtx): FindingExplanation {
  const title = finding.question;
  const ruleId = ruleForFinding(finding);
  if (!ruleId) {
    return {
      title,
      summary:
        'Для этой находки данных для правила нет — обсудите с врачом: возможные причины оценивает врач по анамнезу и другим анализам.',
      possibleReasons: [],
      relatedMarkers: [],
      nextSteps: [...GENERIC_STEPS, RETEST_STEP],
      sources: ['нет правила в приложении — нет данных об источнике', RETEST_SOURCE],
      disclaimer: HEALTH_EXPLAIN_DISCLAIMER,
    };
  }
  const rule = RULES[ruleId];

  // Возможные причины: список BloodStackMacro (высокое → elevatedBy, низкое → decreasedBy),
  // иначе — общее правило панели.
  let possibleReasons = macroReasons(finding);
  const usedFallback = possibleReasons.length === 0;
  if (usedFallback) {
    possibleReasons = rule.genericReasons.map((text) => ({ text, source: rule.sources[0] }));
  }

  // Связанные маркеры: последние значения из переданных labs + статус по норме.
  const ownKey = normalizedKey(finding.code);
  const relatedDefs = relatedForFinding(finding, rule).filter(
    (def) => !def.aliases.map(normalizedKey).includes(ownKey),
  );
  const relatedMarkers: ExplainRelatedMarker[] = relatedDefs.map((def) => {
    const found = findLatestRelated(ctx?.labs, def, ctx?.sex);
    if (!found) return { code: def.code, label: def.label, note: 'нет данных' };
    return {
      code: def.code,
      label: def.label,
      value: found.value,
      unit: found.unit,
      note: FLAG_NOTES[found.flag],
    };
  });

  const sources = dedupeStrings([...rule.sources, ...possibleReasons.map((r) => r.source), RETEST_SOURCE]);

  return {
    title,
    summary: rule.summary,
    possibleReasons,
    relatedMarkers,
    nextSteps: [...GENERIC_STEPS, RETEST_STEP, ...(rule.extraSteps ?? [])],
    sources,
    disclaimer: HEALTH_EXPLAIN_DISCLAIMER,
  };
}
