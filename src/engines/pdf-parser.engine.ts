import { isNativeApp } from '../core/app-platform';
import {
  detectLabProvider,
  detectSectionChange,
  extractLabFormDate,
  isGroupHeaderLine,
  PROVIDER_TABLE_HEADERS,
  stripRfServiceCodes,
  stripValueFlags,
} from '../core/lab-providers';
import { parseContextualReference, type ReferenceContext } from '../core/lab-reference-adapter';
import { adaptiveThresholdGray } from './ocr-preprocess';

export interface ParsedLabValue {
  code: string;
  name: string;
  value: number;
  unit: string;
  unitInferred?: boolean;
  refLow?: number;
  refHigh?: number;
  refUnit?: string;
  isAbnormal?: boolean;
  raw?: string;
  confidence?: number;
  bound?: '<' | '>';
}

export interface ParsedLabResult {
  values: ParsedLabValue[];
  rawText: string;
  originalText?: string;
  source: 'pdf' | 'image' | 'text';
  date?: string;
  warnings?: string[];
}

const LAB_PATTERNS: { code: string; names: string[]; unitPatterns: string[]; refPattern?: RegExp }[] = [
  { code: 'ALT', names: ['АЛТ', 'ALT', 'аланин', 'аланинаминотрансфераза', 'Alanine aminotransferase'], unitPatterns: ['Е/л', 'U/L', 'U/l', 'ед/л', 'ЕД/л'] },
  { code: 'AST', names: ['АСТ', 'AST', 'аспартат', 'аспартатаминотрансфераза', 'Aspartate aminotransferase'], unitPatterns: ['Е/л', 'U/L', 'U/l', 'ед/л', 'ЕД/л'] },
  { code: 'GGT', names: ['ГГТ', 'GGT', 'гамма-глутамилтранспептидаза', 'Gamma-GT', 'гамма-ГТ'], unitPatterns: ['Е/л', 'U/L', 'U/l', 'ед/л'] },
  { code: 'ALP', names: ['щелочная фосфатаза', 'фосфатаза щелочная', 'ЩФ', 'ALP', 'Alkaline Phosphatase', 'щелоч'], unitPatterns: ['Е/л', 'U/L', 'U/l', 'ед/л', 'Ед/л'] },
  { code: 'BIL', names: ['билирубин', 'Bilirubin', 'BIL', 'билирубин общий', 'общий билирубин', 'Bilirubin total'], unitPatterns: ['мкмоль/л', 'umol/L', 'мкм/л'] },
  { code: 'BILD', names: ['билирубин прямой', 'прямой билирубин', 'Bilirubin direct', 'BIL-D'], unitPatterns: ['мкмоль/л', 'umol/L'] },
  { code: 'BIL_INDIRECT', names: ['билирубин непрямой', 'непрямой билирубин', 'indirect bilirubin', 'BIL-IR'], unitPatterns: ['мкмоль/л', 'umol/L'] },
  { code: 'GLU', names: ['глюкоза', 'Glucose', 'GLU', 'сахар крови'], unitPatterns: ['ммоль/л', 'mmol/L', 'mg/dL', 'mM'] },
  { code: 'CREAT', names: ['креатинин', 'Creatinine', 'CREAT', 'CREA', 'креат'], unitPatterns: ['мкмоль/л', 'umol/L', 'мг/дл', 'mg/dL', 'мкМ/л'] },
  { code: 'UREA', names: ['мочевина', 'Urea', 'BUN', 'азот мочевины'], unitPatterns: ['ммоль/л', 'mmol/L', 'mg/dL', 'mM'] },
  { code: 'URIC', names: ['мочевая кислота', 'Uric acid', 'UA', 'моч.кислота'], unitPatterns: ['мкмоль/л', 'umol/L', 'мг/дл', 'mg/dL'] },
  { code: 'TP', names: ['общий белок', 'Total Protein', 'TP', 'белок общий', 'общ белок', 'общ.белок'], unitPatterns: ['г/л', 'g/L'] },
  { code: 'ALB', names: ['альбумин', 'Albumin', 'ALB', 'альб.'], unitPatterns: ['г/л', 'g/L'] },
  { code: 'HGB', names: ['гемоглобин', 'Hemoglobin', 'HGB', 'Hb'], unitPatterns: ['г/л', 'g/L', 'g/dL'] },
  { code: 'WBC', names: ['лейкоциты', 'WBC', 'лейкоцит', 'White blood cells'], unitPatterns: ['10^9/л', '10\\^9/L', '×10⁹/л', '/л', 'тыс/мкл'] },
  { code: 'RBC', names: ['эритроциты', 'RBC', 'эритроцит', 'Red blood cells'], unitPatterns: ['10^12/л', '10\\^12/L', '×10¹²/л', '/л', 'млн/мкл'] },
  { code: 'PLT', names: ['тромбоциты', 'PLT', 'Platelet', 'тромбоцит'], unitPatterns: ['10^9/л', '10\\^9/L', '×10⁹/л', '/л', 'тыс/мкл'] },
  { code: 'HCT', names: ['гематокрит', 'Hematocrit', 'HCT', 'Ht'], unitPatterns: ['%', '%'] },
  { code: 'MCV', names: ['MCV', 'средний объем эритроцита', 'средний объем эритроцитов (MCV)', 'средний объем эритроцитов'], unitPatterns: ['фл', 'fl', 'мкм³'] },
  { code: 'MCH', names: ['MCH', 'МСН', 'среднее содержание Hb в эр', 'среднее содержание Hb в эритроците (MCН)', 'среднее содержание Hb в эритроците (МСН)', 'среднее содержание Hb в эритроците (MCH)'], unitPatterns: ['пг', 'pg'] },
  { code: 'MCHC', names: ['MCHC', 'МСНС', 'средняя конц. Hb в эр', 'средняя концентрация Hb', 'средняя концентрация Hb в эритроцитах (МСНС)', 'средняя концентрация Hb в эритроцитах (MCHC)', 'средняя концентрация гемоглобина', 'ср. конц. Hb'], unitPatterns: ['г/л', 'g/L'] },
  { code: 'RDW_CV', names: ['RDW-CV', 'RDW', 'ширина распределения эритроцитов', 'ширина распр. эритроцитов'], unitPatterns: ['%'] },
  { code: 'COLOR_INDEX', names: ['цветовой показатель'], unitPatterns: [''] },
  { code: 'IMMATURE_GRAN_PCT', names: ['незрелые гранулоциты %', 'незрелые гранулоциты (%)'], unitPatterns: ['%'] },
  { code: 'IMMATURE_GRAN', names: ['незрелые гранулоциты'], unitPatterns: ['10^9/л', 'x10*9/л', '10*9/л'] },
  { code: 'NEUT', names: ['нейтрофилы сегментоядерные %', 'нейтрофилы сегментоядерные', 'нейтрофилы', 'NEUT', 'Neutrophils'], unitPatterns: ['%', '10^9/л', 'x10*9/л'] },
  { code: 'LYMPH', names: ['лимфоциты %', 'лимфоциты', 'LYMPH', 'Lymphocytes'], unitPatterns: ['%', '10^9/л', 'x10*9/л'] },
  { code: 'MONO', names: ['моноциты %', 'моноциты', 'MONO', 'Monocytes'], unitPatterns: ['%', '10^9/л', 'x10*9/л'] },
  { code: 'EO', names: ['эозинофилы %', 'эозинофилы', 'EO', 'Eosinophils'], unitPatterns: ['%', '10^9/л', 'x10*9/л'] },
  { code: 'BASO', names: ['базофилы %', 'базофилы', 'BASO', 'Basophils'], unitPatterns: ['%', '10^9/л', 'x10*9/л'] },
  { code: 'CHOL', names: ['холестерин', 'холестерол', 'Cholesterol', 'CHOL', 'ХС общий', 'холестерин общий'], unitPatterns: ['ммоль/л', 'mmol/L', 'mg/dL', 'mM'] },
  { code: 'HDL', names: ['ЛПВП', 'HDL', 'ЛПВП-ХС', 'холестерин-ЛПВП', 'холестерин ЛПВП', 'холестерин липопротеинов высокой плотности', 'HDL-C'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM'] },
  { code: 'LDL', names: ['ЛПНП', 'LDL', 'ЛПНП-ХС', 'холестерин-ЛПНП', 'холестерин ЛПНП', 'холестерин липопротеинов низкой плотности', 'LDL-C'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM'] },
  { code: 'VLDL', names: ['ЛПОНП', 'VLDL', 'ЛПОНП-ХС', 'холестерин-ЛПОНП'], unitPatterns: ['ммоль/л', 'mmol/L'] },
  { code: 'ATHEROGENIC_INDEX', names: ['индекс атерогенности', 'коэффициент атерогенности'], unitPatterns: [''] },
  { code: 'TG', names: ['триглицериды', 'Triglycerides', 'TG', 'ТГ'], unitPatterns: ['ммоль/л', 'mmol/L', 'mg/dL', 'mM'] },
  { code: 'CRP', names: ['С-реактивный белок', 'СРБ', 'CRP', 'C-Reactive', 'hsCRP', 'hs-СРБ'], unitPatterns: ['мг/л', 'mg/L'] },
  { code: 'ESR', names: ['СОЭ (по Вестергрену)', 'СОЭ', 'ESR', 'скорость оседания', 'РОЭ'], unitPatterns: ['мм/ч', 'мм/час', 'mm/h'] },
  { code: 'FER', names: ['ферритин', 'Ferritin', 'FER'], unitPatterns: ['мкг/л', 'ug/L', 'нг/мл', 'ng/mL', 'мк/л'] },
  { code: 'TSH', names: ['ТТГ', 'TSH', 'тиреотропный', 'тиротропин'], unitPatterns: ['мЕд/л', 'mIU/L', 'мМЕ/л', 'мЕд/мл'] },
  { code: 'FT4', names: ['Т4 свободный', 'Т4 св', 'T4 свободный', 'T4 св', 'FT4', 'Free T4', 'тироксин свободный'], unitPatterns: ['пмоль/л', 'pmol/L'] },
  { code: 'FT3', names: ['Т3 свободный', 'Т3 св', 'T3 свободный', 'T3 св', 'FT3', 'Free T3', 'трийодтиронин свободный'], unitPatterns: ['пмоль/л', 'pmol/L'] },
  { code: 'T4', names: ['Т4 общий', 'тироксин общий', 'Total T4', 'T4 Total', 'T4 total'], unitPatterns: ['нмоль/л', 'nmol/L', 'мкг/дл', 'ug/dL'] },
  { code: 'T3', names: ['Т3 общий', 'трийодтиронин общий', 'Total T3', 'T3 Total', 'T3 total'], unitPatterns: ['нмоль/л', 'nmol/L', 'нг/дл', 'ng/dL'] },
  { code: 'TESTO', names: ['тестостерон', 'Testosterone', 'тестостерон общий', 'общий тестостерон'], unitPatterns: ['нмоль/л', 'nmol/L', 'нг/мл', 'ng/mL', 'нг/дл', 'ng/dL'] },
  { code: 'FTESTO', names: ['тестостерон свободный', 'свободный тестостерон', 'Free Testosterone', 'Free T'], unitPatterns: ['пмоль/л', 'pmol/L', 'пг/мл', 'pg/mL'] },
  { code: 'SHBG', names: ['SHBG', 'ГСПГ', 'глобулин связывающий половые'], unitPatterns: ['нмоль/л', 'nmol/L'] },
  { code: 'DHEA', names: ['DHEA', 'ДГЭА', 'DHEA-S', 'ДГЭА-С', 'дегидроэпиандростерон'], unitPatterns: ['мкг/дл', 'ug/dL', 'мкмоль/л', 'umol/L', 'нг/мл'] },
  { code: 'ANDRO', names: ['андростендион', 'Androstenedione'], unitPatterns: ['нг/мл', 'ng/mL', 'нмоль/л'] },
  { code: 'ESTR', names: ['эстрадиол', 'Estradiol', 'E2', 'EII'], unitPatterns: ['пмоль/л', 'pmol/L', 'pg/mL'] },
  { code: 'OH17P', names: ['17-он-прогестерон', '17-гидроксипрогестерон', 'OH17P'], unitPatterns: ['нмоль/л', 'nmol/L'] },
  { code: 'PROG', names: ['прогестерон', 'Progesterone', 'PROG'], unitPatterns: ['нмоль/л', 'nmol/L', 'нг/мл'] },
  { code: 'PROL', names: ['пролактин', 'Prolactin', 'PRL'], unitPatterns: ['мЕд/л', 'mIU/L', 'нг/мл', 'ng/mL', 'мМЕ/л'] },
  { code: 'LH', names: ['ЛГ', 'LH', 'лютеинизирующий', 'лютропин'], unitPatterns: ['мЕд/л', 'mIU/L', 'мМЕ/мл'] },
  { code: 'FSH', names: ['ФСГ', 'FSH', 'фолликулостимулирующий', 'фоллитропин'], unitPatterns: ['мЕд/л', 'mIU/L', 'мМЕ/мл'] },
  { code: 'CORT', names: ['кортизол', 'Cortisol', 'CORT'], unitPatterns: ['нмоль/л', 'nmol/L', 'мкг/дл', 'ug/dL'] },
  { code: 'PROINSULIN', names: ['проинсулин', 'Proinsulin', 'PROINSULIN'], unitPatterns: ['пмоль/л', 'pmol/L'] },
  { code: 'INSULIN', names: ['инсулин', 'Insulin', 'INS', 'IMMUNOREACTIVE INSULIN'], unitPatterns: ['мкЕд/мл', 'uIU/mL', 'пмоль/л', 'pmol/L'] },
  { code: 'FRUCTOSAMINE', names: ['фруктозамин', 'Fructosamine', 'фруктоз.'], unitPatterns: ['мкмоль/л', 'mcmol/L'] },
  { code: 'HOMOCYSTEINE', names: ['гомоцистеин', 'Homocysteine', 'Hcy'], unitPatterns: ['мкмоль/л', 'umol/L'] },
  { code: 'HBA1C', names: ['HbA1c', 'гликированный гемоглобин', 'HBA1C', 'гликогемоглобин', 'HbA1'], unitPatterns: ['%', '%', 'ммоль/моль'] },
  { code: 'PSA_RATIO', names: ['расчет соотношения пса свободный/пса общий', 'соотношение пса свободный/пса общий', 'пса свободный/пса общий', 'free/total psa'], unitPatterns: ['%'] },
  { code: 'PSA', names: ['общий пса (простатический специфический антиген)', 'общий пса', 'PSA', 'ПСА', 'простатический антиген', 'PSA общий'], unitPatterns: ['нг/мл', 'ng/mL'] },
  { code: 'PSAF', names: ['свободный пса (предстательная железа)', 'свободный пса', 'PSA свободный', 'ПСА свободный', 'Free PSA'], unitPatterns: ['нг/мл', 'ng/mL'] },
  { code: 'CA125', names: ['CA-125', 'СА-125', 'CA125'], unitPatterns: ['Е/мл', 'U/mL'] },
  { code: 'AFP', names: ['AFP', 'АФП', 'альфа-фетопротеин'], unitPatterns: ['МЕ/мл', 'IU/mL'] },
  { code: 'CEA', names: ['CEA', 'РЭА', 'раково-эмбриональный антиген'], unitPatterns: ['нг/мл', 'ng/mL'] },
  { code: 'VITD', names: ['витамин D суммарный (25-OH D2 и D3, общий результат)', 'витамин D суммарный', 'витамин D', '25-OH витамин D', 'Vitamin D', '25(OH)D', '25-гидроксивитамин D', 'кальциферол'], unitPatterns: ['нг/мл', 'ng/mL', 'нмоль/л', 'nmol/L'] },
  { code: 'B12', names: ['витамин B12', 'B12', 'Cobalamin', 'кобаламин', 'цианокобаламин'], unitPatterns: ['пг/мл', 'pg/mL', 'пмоль/л', 'pmol/L'] },
  { code: 'VITAMIN_B6', names: ['витамин B6', 'Vitamin B6', 'B6', 'пиридоксалин'], unitPatterns: ['нмоль/л', 'nmol/L'] },
  { code: 'VITAMIN_E', names: ['витамин E', 'Vitamin E', 'токоферол'], unitPatterns: ['мкмоль/л', 'mcmol/L'] },
  { code: 'VITAMIN_A', names: ['витамин A', 'Vitamin A', 'ретинол'], unitPatterns: ['мкмоль/л', 'mcmol/L'] },
  { code: 'FOLATE', names: ['фолиевая кислота', 'фолат', 'Folate', 'витамин B9', 'B9'], unitPatterns: ['нг/мл', 'ng/mL', 'нмоль/л'] },
  { code: 'IRON', names: ['железо', 'Iron', 'Fe', 'сывороточное железо'], unitPatterns: ['мкмоль/л', 'umol/L', 'мкг/дл', 'ug/dL'] },
  { code: 'TRANSF', names: ['трансферрин', 'Transferrin', 'TRF'], unitPatterns: ['г/л', 'g/L', 'мг/дл', 'mg/dL'] },
  { code: 'TRANSFERRIN_SAT', names: ['коэффициент насыщения трансферрина железом', 'коэффициент насыщения трансферрина', 'насыщение трансферрина', 'НТЖ'], unitPatterns: ['%'] },
  { code: 'TIBC', names: ['ОЖСС', 'TIBC', 'железосвязывающая способность'], unitPatterns: ['мкмоль/л', 'umol/L'] },
  { code: 'K', names: ['калий', 'Potassium', 'K\\+', 'K', 'Kalium'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM'] },
  { code: 'NA', names: ['натрий', 'Sodium', 'Na\\+', 'Na', 'Natrium'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM'] },
  { code: 'CL', names: ['хлор', 'хлориды', 'Chloride', 'Cl\\-', 'Cl'], unitPatterns: ['ммоль/л', 'mmol/L'] },
  { code: 'CALC_ION', names: ['кальций ионизированный', 'ионизированный кальций', 'ionized calcium', 'Ca2+'], unitPatterns: ['ммоль/л', 'mmol/L'] },
  { code: 'CA', names: ['кальций', 'Calcium', 'Ca', 'кальций общий'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM', 'мг/дл'] },
  { code: 'MG', names: ['магний', 'Magnesium', 'Mg'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM'] },
  { code: 'PHOS', names: ['фосфор', 'Phosphorus', 'P', 'фосфат'], unitPatterns: ['ммоль/л', 'mmol/L', 'mM'] },
  { code: 'LDH', names: ['ЛДГ', 'LDH', 'лактатдегидрогеназа'], unitPatterns: ['Е/л', 'U/L'] },
  { code: 'CK', names: ['КФК', 'CK', 'креатинкиназа', 'CPK'], unitPatterns: ['Е/л', 'U/L'] },
  { code: 'CKMB', names: ['КФК-МВ', 'CK-MB', 'креатинкиназа MB', 'КФК-МБ', 'КФК МБ'], unitPatterns: ['Е/л', 'U/L', 'нг/мл'] },
  { code: 'TROP', names: ['тропонин', 'Troponin', 'TnI', 'TnT'], unitPatterns: ['нг/мл', 'ng/mL', 'пг/мл'] },
  { code: 'MYOG', names: ['миоглобин', 'Myoglobin', 'MYO'], unitPatterns: ['нг/мл', 'ng/mL'] },
  { code: 'FIB', names: ['фибриноген', 'Fibrinogen', 'FIB'], unitPatterns: ['г/л', 'g/L', 'мг/дл'] },
  { code: 'DIMER', names: ['D-димер', 'D-dimer', 'DDIMER'], unitPatterns: ['нг/мл', 'ng/mL', 'мкг/л'] },
  { code: 'PT', names: ['протромбиновое время', 'PT', 'Prothrombin time'], unitPatterns: ['сек', 's'] },
  { code: 'INR', names: ['МНО', 'INR', 'международное нормализованное'], unitPatterns: [''] },
  { code: 'APTT', names: ['АЧТВ', 'APTT', 'aPTT', 'Activated partial thromboplastin time'], unitPatterns: ['сек', 's'] },
  { code: 'IGA', names: ['IgA', 'иммуноглобулин A', 'Ig A'], unitPatterns: ['г/л', 'g/L', 'мг/дл'] },
  { code: 'IGG', names: ['IgG', 'иммуноглобулин G', 'Ig G'], unitPatterns: ['г/л', 'g/L', 'мг/дл'] },
  { code: 'IGM', names: ['IgM', 'иммуноглобулин M', 'Ig M'], unitPatterns: ['г/л', 'g/L', 'мг/дл'] },
  { code: 'IGE', names: ['IgE', 'иммуноглобулин E', 'Ig E', 'общий IgE'], unitPatterns: ['МЕ/мл', 'IU/mL'] },
  { code: 'HIV', names: ['ВИЧ', 'HIV', 'антитела к ВИЧ'], unitPatterns: [''] },
  { code: 'HBSAG', names: ['HBsAg', 'австралийский антиген', 'гепатит B'], unitPatterns: [''] },
  { code: 'HCV', names: ['антитела к гепатиту C', 'Anti-HCV', 'HCV'], unitPatterns: [''] },
  { code: 'ABO', names: ['группа крови', 'ABO', 'Blood type'], unitPatterns: [''] },
  { code: 'RH', names: ['резус-фактор', 'Rh', 'RH factor'], unitPatterns: [''] },
  { code: 'SOD', names: ['СОД', 'супероксиддисмутаза', 'SOD'], unitPatterns: ['Е/мл'] },
  { code: 'GLUT', names: ['глутатион', 'Glutathione', 'GSH'], unitPatterns: ['мкмоль/л'] },
  { code: 'GPX', names: ['глутатионпероксидаза', 'GPX', 'Glutathione peroxidase'], unitPatterns: ['Е/г Hb'] },
  { code: 'IGF1', names: ['ИФР-1 (Соматомедин С)', 'ИФР-1', 'IGF-1', 'IGF1', 'соматомедин C', 'инсулиноподобный фактор роста'], unitPatterns: ['нг/мл', 'ng/mL', 'нмоль/л'] },
  { code: 'GH', names: ['ГР', 'GH', 'соматотропный', 'гормон роста'], unitPatterns: ['нг/мл', 'ng/mL', 'мЕд/л'] },
  { code: 'PTH', names: ['ПТГ', 'PTH', 'паратгормон', 'паратиреоидный'], unitPatterns: ['пг/мл', 'pg/mL', 'пмоль/л'] },
  { code: 'CT', names: ['кальцитонин', 'Calcitonin', 'CT'], unitPatterns: ['пг/мл', 'pg/mL'] },
  { code: 'RENIN', names: ['ренин', 'Renin', 'RENIN'], unitPatterns: ['мкМЕ/мл', 'pg/mL'] },
  { code: 'ALD', names: ['альдостерон', 'Aldosterone', 'ALD'], unitPatterns: ['пг/мл', 'pg/mL', 'нмоль/л'] },
  { code: 'METAN', names: ['метанефрин', 'Metanephrine', 'MN'], unitPatterns: ['мкг/сут'] },
  { code: 'NMETAN', names: ['норметанефрин', 'Normetanephrine', 'NMN'], unitPatterns: ['мкг/сут'] },
  { code: 'AMY', names: ['амилаза', 'Amylase', 'AMY', 'альфа-амилаза'], unitPatterns: ['Е/л', 'U/L'] },
  { code: 'LIP', names: ['липаза', 'Lipase', 'LIP', 'LPS'], unitPatterns: ['Е/л', 'U/L'] },
  { code: 'ACTH', names: ['АКТГ', 'ACTH', 'адренокортикотропный гормон'], unitPatterns: ['пг/мл', 'pg/mL'] },
  { code: 'TPO_AB', names: ['АТ к ТПО', 'anti-TPO', 'антитела к тиреопероксидазе'], unitPatterns: ['МЕ/мл', 'IU/mL'] },
  { code: 'TG_AB', names: ['АТ к ТГ', 'АТ к тиреоглобулину', 'anti-TG', 'антитела к тиреоглобулину'], unitPatterns: ['МЕ/мл', 'IU/mL'] },
  { code: 'MPV', names: ['МПВ', 'MPV', 'средний объем тромбоцита'], unitPatterns: ['фл', 'fL'] },
  { code: 'UIBC', names: ['лат. жсс', 'uibc', 'unsaturated iron', 'unsat iron binding', 'лат жсс', 'ЛЖСС', 'НЖСС', 'латентная железосвязывающая способность', 'латентная жсс'], unitPatterns: ['мкмоль/л', 'umol/L', 'мкг/дл', 'ug/dL'] },
  { code: 'GLOB', names: ['глобулины', 'globulin', 'глобулин общий'], unitPatterns: ['г/л', 'g/L'] },
  { code: 'C_PEPTIDE', names: ['с-пептид', 'c-peptide', 'c peptide', 'с пептид'], unitPatterns: ['пмоль/л', 'pmol/L', 'нг/мл'] },
  { code: 'AG_RATIO', names: ['а/г', 'a/g', 'альбумин/глобулин', 'альбумино-глобулиновый'], unitPatterns: ['', ''] },
  { code: 'BILIR', names: ['билирубин непрямой', 'непрямой билирубин', 'indirect bilirubin', 'BIL-IR'], unitPatterns: ['мкмоль/л', 'umol/L'] },
  // ── 24 маркёра из UCUM_MAP, не распознававшиеся парсером ──
  { code: 'AMH', names: ['антимюллеров гормон', 'АМГ', 'AMH', 'Anti-Müllerian hormone'], unitPatterns: ['нг/мл', 'ng/mL'] },
  { code: 'BNP', names: ['BNP', 'натрийуретический пептид', 'B-type natriuretic', 'brain natriuretic'], unitPatterns: ['пг/мл', 'pg/mL'] },
  { code: 'PROTEIN_URINE', names: ['протеинурия', 'белок в моче', 'protein urine', 'общий белок мочи'], unitPatterns: ['мг/л', 'mg/L', 'г/л'] },
  { code: 'ENDOTHELIN1', names: ['эндотелин-1', 'эндотелин 1', 'Endothelin-1', 'ET-1'], unitPatterns: ['пг/мл', 'pg/mL', 'фмоль/л'] },
  { code: 'NO_MARKER', names: ['оксид азота', 'нитраты и нитриты', 'NO', 'nitric oxide', 'нитрит'], unitPatterns: ['мкмоль/л', 'umol/L', 'моль/л'] },
  { code: 'ESTRADIOL_SENS', names: ['эстрадиол чувствительный', 'чувствительный эстрадиол', 'E2 чувств', 'estradiol sensitive'], unitPatterns: ['пмоль/л', 'pmol/L', 'пг/мл', 'pg/mL'] },
  { code: 'PREALBUMIN', names: ['преальбумин', 'транстиретин', 'Prealbumin', 'Transthyretin', 'TBPA'], unitPatterns: ['мг/л', 'mg/L', 'г/л'] },
  { code: 'RETICULOCYTES', names: ['ретикулоциты', 'Retikulocytes', 'ретик', 'Retics'], unitPatterns: ['%', '10^9/л', 'промилле'] },
  { code: 'HAPTOGLOBIN', names: ['гаптоглобин', 'Haptoglobin', 'гаптогл'], unitPatterns: ['г/л', 'g/L', 'мг/дл'] },
  { code: 'NGAL', names: ['NGAL', 'липокалин', 'Lipocalin-2', 'нейтрофильный липокалин'], unitPatterns: ['нг/мл', 'ng/mL', 'мкг/л'] },
  { code: 'TNF_ALPHA', names: ['ФНО-альфа', 'ФНО-a', 'TNF-alpha', 'TNF-α', 'фактор некроза опухоли'], unitPatterns: ['пг/мл', 'pg/mL', 'нг/л'] },
  { code: 'IL6', names: ['ИЛ-6', 'IL-6', 'интерлейкин 6', 'Interleukin-6', 'ИЛ6'], unitPatterns: ['пг/мл', 'pg/mL', 'нг/л'] },
  { code: 'IL1B', names: ['ИЛ-1бета', 'ИЛ-1β', 'IL-1beta', 'IL-1β', 'интерлейкин 1', 'Interleukin-1'], unitPatterns: ['пг/мл', 'pg/mL', 'нг/л'] },
  { code: 'LACTATE', names: ['лактат', 'молочная кислота', 'Lactate', 'Lactic acid'], unitPatterns: ['ммоль/л', 'mmol/L', 'мг/дл'] },
  { code: 'AMMONIA', names: ['аммиак', 'Ammonia', 'NH3', 'азот аммонийный'], unitPatterns: ['мкмоль/л', 'umol/L', 'мг/дл'] },
  { code: 'IGFBP3', names: ['ИФР-СБ3', 'IGFBP-3', 'IGFBP3', 'инсулиноподобный фактор связывающий 3'], unitPatterns: ['мг/л', 'mg/L', 'нг/мл'] },
  { code: 'CHOLINESTERASE', names: ['холинэстераза', 'Cholinesterase', 'ХЭ', 'псевдохолинэстераза'], unitPatterns: ['Е/л', 'U/L', 'МЕ/л'] },
  { code: 'OSMOLALITY', names: ['осмоляльность', 'Osmolality', 'осмолярность'], unitPatterns: ['мОсм/кг', 'mOsm/kg', 'мОсм/л'] },
  { code: 'ANION_GAP', names: ['анионный провал', 'анионная разница', 'Anion gap', 'AnionGap'], unitPatterns: ['ммоль/л', 'mmol/L'] },
  { code: 'URINE_PH', names: ['pH мочи', 'урин pH', 'моча pH', 'urine pH'], unitPatterns: [''] },
  { code: 'URINE_OSM', names: ['осмоляльность мочи', 'моча осмоляльность', 'urine osmolality', 'моча osm'], unitPatterns: ['мОсм/кг', 'mOsm/kg'] },
  { code: 'MAR_TEST', names: ['MAR-тест', 'MAR тест', 'MAR test', 'антиспермальные антитела'], unitPatterns: ['%'] },
  { code: 'DFI', names: ['фрагментация ДНК', 'DFI', 'DNA fragmentation index', 'фрагмент. ДНК'], unitPatterns: ['%'] },
  { code: 'HDS', names: ['HDS', 'незрелый хроматин', 'high DNA stainability'], unitPatterns: ['%'] },
  // ── 12 маркёров из BIOMARKER_DICTIONARY, не распознававшихся PDF-парсером ──
  { code: 'CK_18', names: ['цитокератин-18', 'ЦК-18', 'CK-18', 'CK18', 'Cytokeratin 18', 'KRT18'], unitPatterns: ['Е/л', 'U/L', 'нг/мл'] },
  { code: 'GLDH', names: ['глутаматдегидрогеназа', 'ГЛДГ', 'GLDH', 'Glutamate dehydrogenase'], unitPatterns: ['Е/л', 'U/L'] },
  { code: 'ADMA', names: ['АДМА', 'асимметричный диметиларгинин', 'ADMA', 'Asymmetric dimethylarginine'], unitPatterns: ['мкмоль/л', 'umol/L', 'нмоль/л'] },
  { code: 'OXLDL', names: ['окисленные ЛПНП', 'окс. ЛПНП', 'oxLDL', 'oxidized LDL', 'ОЛПНП'], unitPatterns: ['Е/л', 'U/L', 'мг/дл'] },
  { code: 'CORTISOL_NIGHT', names: ['кортизол ночной', 'кортизол вечер', 'ночной кортизол', 'cortisol night', 'cortisol evening'], unitPatterns: ['нмоль/л', 'nmol/L', 'мкг/дл'] },
  { code: 'HVA', names: ['гомованилиновая кислота', 'ГВК', 'HVA', 'Homovanillic acid'], unitPatterns: ['мг/сут', 'mg/24h', 'ммоль/сут'] },
  { code: 'MANGANESE', names: ['марганец', 'Mn', 'Manganese'], unitPatterns: ['мкмоль/л', 'umol/L', 'мкг/л', 'нмоль/л'] },
  { code: 'IODINE', names: ['йод', 'Iodine', 'I2'], unitPatterns: ['мкг/л', 'ug/L', 'мкг/дл', 'нмоль/л'] },
  { code: 'CHROMIUM', names: ['хром', 'Cr', 'Chromium'], unitPatterns: ['нмоль/л', 'nmol/L', 'мкг/л', 'ug/L'] },
  { code: 'CTX', names: ['C-телопептид', 'CTX', 'CrossLaps', 'b-CrossLaps', 'с-телопептид'], unitPatterns: ['нг/мл', 'ng/mL', 'нмоль/л'] },
  { code: 'COMP', names: ['COMP', 'олигомерный матриксный белок', 'Cartilage oligomeric matrix protein', 'хрящевой матриксный белок'], unitPatterns: ['Е/л', 'U/L', 'нг/мл'] },
  { code: 'P1NP', names: ['P1NP', 'пропептид проколлагена', 'N-терминальный пропептид', 'Procollagen type 1 N-peptide'], unitPatterns: ['нг/мл', 'ng/mL', 'мкг/л'] },
  // ══════════════════════════════════════════════════════════════════════
  //  ОБЩИЙ АНАЛИЗ МОЧИ (ОАМ) — количественные маркёры
  // ══════════════════════════════════════════════════════════════════════
  { code: 'URINE_SG', names: ['относительная плотность мочи', 'удельная плотность мочи', 'SG мочи', 'отн. плотность мочи', 'уд. вес мочи', 'specific gravity', 'отн плотность'], unitPatterns: ['г/см3', 'г/мл', 'кг/л', ''] },
  { code: 'URINE_LEU', names: ['лейкоциты мочи', 'лейкоциты в моче', 'Leu urine', 'urine leukocytes', 'лейк мочи'], unitPatterns: ['кл/мкл', 'cells/uL', 'в п/з', 'клеток/мкл', '10^6/л'] },
  { code: 'URINE_ERY', names: ['эритроциты мочи', 'эритроциты в моче', 'Ery urine', 'urine erythrocytes', 'эритр мочи'], unitPatterns: ['кл/мкл', 'cells/uL', 'в п/з', 'клеток/мкл', '10^6/л'] },
  { code: 'URINE_EPITHELIAL', names: ['эпителий мочи', 'эпителиальные клетки мочи', 'эпителий в моче', 'urine epithelial', 'epithelial cells urine'], unitPatterns: ['кл/мкл', 'cells/uL', 'в п/з', 'клеток/мкл'] },
  { code: 'URINE_CYLINDERS', names: ['цилиндры мочи', 'цилиндры в моче', 'гиалиновые цилиндры', 'urine casts', 'cylinders urine'], unitPatterns: ['кл/мкл', 'cells/uL', 'в п/з'] },
  { code: 'URINE_GLUCOSE_Q', names: ['глюкоза мочи колич', 'глюкоза в моче колич', 'urine glucose quant', 'сахар мочи колич'], unitPatterns: ['ммоль/л', 'mmol/L', 'г/л', 'мг/дл'] },
  { code: 'URINE_KETONES_Q', names: ['кетоны мочи колич', 'кетоновые тела в моче колич', 'urine ketones quant', 'ketone bodies urine'], unitPatterns: ['ммоль/л', 'mmol/L', 'мг/л', 'мг/дл'] },
  { code: 'PROTEIN_24H', names: ['суточная протеинурия', 'белок суточный', 'protein 24h', 'белок за сутки', 'суточный белок мочи'], unitPatterns: ['мг/сут', 'mg/24h', 'г/сут', 'мг/24ч'] },
  { code: 'CREATININE_URINE', names: ['креатинин мочи', 'креатинин в моче', 'urine creatinine', 'креатинин суточный', 'креатинин суточная моча'], unitPatterns: ['ммоль/л', 'mmol/L', 'ммоль/сут', 'мг/дл'] },
  { code: 'URINE_VOLUME_24H', names: ['суточный диурез', 'объём мочи за сутки', 'объем мочи суточный', 'urine volume 24h', 'диурез суточный'], unitPatterns: ['мл/сут', 'mL/24h', 'мл', 'л/сут'] },
  { code: 'UROBILINOGEN', names: ['уробилиноген', 'urobilinogen', 'уробилин', 'уробилиноген мочи'], unitPatterns: ['мг/л', 'mg/L', 'мкмоль/л', 'umol/L', 'Ед/л'] },
  { code: 'URINE_NITRITE_Q', names: ['нитриты мочи колич', 'нитриты в моче колич', 'urine nitrite quant', 'nitrite urine'], unitPatterns: ['мг/л', 'mg/L', 'ммоль/л', 'мкмоль/л'] },
  { code: 'URINE_BILIRUBIN_Q', names: ['билирубин мочи колич', 'билирубин в моче колич', 'urine bilirubin quant'], unitPatterns: ['мкмоль/л', 'umol/L', 'мг/л'] },
  { code: 'NECHIP_LEU', names: ['лейкоциты нечипоренко', 'нечипоренко лейкоциты', 'nechiporenko leukocytes', 'лейк по Нечипоренко', 'Нечипоренко Leu'], unitPatterns: ['кл/мл', 'cells/mL', 'клеток/мл', '10^6/л'] },
  { code: 'NECHIP_ERY', names: ['эритроциты нечипоренко', 'нечипоренко эритроциты', 'nechiporenko erythrocytes', 'эритр по Нечипоренко', 'Нечипоренко Ery'], unitPatterns: ['кл/мл', 'cells/mL', 'клеток/мл', '10^6/л'] },
  { code: 'NECHIP_CYL', names: ['цилиндры нечипоренко', 'нечипоренко цилиндры', 'nechiporenko casts', 'цил по Нечипоренко', 'Нечипоренко Cyl'], unitPatterns: ['кл/мл', 'cells/mL', 'клеток/мл'] },
  { code: 'URINE_CALCIUM', names: ['кальций мочи', 'кальций в моче суточный', 'urine calcium', 'суточный кальций мочи', 'Ca мочи'], unitPatterns: ['ммоль/сут', 'mmol/24h', 'мг/сут', 'ммоль/л'] },
  { code: 'URINE_OXALATE', names: ['оксалаты мочи', 'оксалаты в моче', 'urine oxalate', 'щавелевая кислота мочи', 'оксалат-ионы'], unitPatterns: ['ммоль/сут', 'mmol/24h', 'мг/сут', 'мкмоль/сут'] },
  { code: 'URINE_URATE', names: ['ураты мочи', 'ураты в моче суточные', 'urine urate', 'мочевая кислота мочи', 'урат-ионы мочи'], unitPatterns: ['ммоль/сут', 'mmol/24h', 'мг/сут', 'ммоль/л'] },
  // ══════════════════════════════════════════════════════════════════════
  //  ПОЛУКОЛИЧЕСТВЕННЫЕ МАРКЁРЫ ОАМ (распознаются через качественные знаки)
  // ══════════════════════════════════════════════════════════════════════
  { code: 'URINE_PROTEIN_QR', names: ['белок мочи (кач)', 'белок в моче (кач)', 'белок мочи кач', 'protein urine qual', 'белок мочи тест-полоска'], unitPatterns: ['', 'score'] },
  { code: 'URINE_GLUCOSE_QR', names: ['глюкоза мочи (кач)', 'сахар мочи (кач)', 'глюкоза мочи кач', 'glucose urine qual', 'тест-полоска глюкоза'], unitPatterns: ['', 'score'] },
  { code: 'URINE_KETONES_QR', names: ['кетоны мочи (кач)', 'кетоновые тела мочи (кач)', 'кетоны мочи кач', 'ketones urine qual'], unitPatterns: ['', 'score'] },
  { code: 'URINE_BILIRUBIN_QR', names: ['билирубин мочи (кач)', 'bilirubin urine qual', 'билирубин мочи кач'], unitPatterns: ['', 'score'] },
  { code: 'UROBILINOGEN_QR', names: ['уробилиноген (кач)', 'urobilinogen qual', 'уробилиноген кач'], unitPatterns: ['', 'score'] },
  { code: 'URINE_NITRITE_QR', names: ['нитриты мочи (кач)', 'nitrite urine qual', 'нитриты мочи кач'], unitPatterns: ['', 'score'] },
  { code: 'URINE_LEU_QR', names: ['лейкоциты мочи (кач)', 'leu urine qual', 'лейкоциты мочи кач', 'тест-полоска лейкоциты'], unitPatterns: ['', 'score'] },
  { code: 'URINE_BLOOD_QR', names: ['кровь мочи (кач)', 'blood urine qual', 'кровь в моче (кач)', 'эритроциты кач мочи', 'скрытая кровь мочи'], unitPatterns: ['', 'score'] },
  // ══════════════════════════════════════════════════════════════════════
  //  КРИТИЧЕСКИЕ МАРКЁРЫ ДЛЯ PED-ПОЛЬЗОВАТЕЛЕЙ (аудит Aug 2026)
  // ══════════════════════════════════════════════════════════════════════
  { code: 'APOB', names: ['аполипопротеин B', 'аполипопротеин В', 'Apolipoprotein B', 'АпоВ', 'ApoB', 'апо B', 'аполипопротеин B-100'], unitPatterns: ['г/л', 'g/L', 'мг/дл', 'mg/dL'] },
  { code: 'APOA1', names: ['аполипопротеин A1', 'аполипопротеин А1', 'Apolipoprotein A1', 'АпоА1', 'ApoA1', 'апо A1', 'аполипопротеин A-I'], unitPatterns: ['г/л', 'g/L', 'мг/дл', 'mg/dL'] },
  { code: 'CYSTATIN_C', names: ['цистатин C', 'цистатин С', 'Cystatin C', 'цистатин-C', 'Cystatin-C', 'цистатин'], unitPatterns: ['мг/л', 'mg/L', 'мкг/мл'] },
  { code: 'DHT', names: ['дигидротестостерон', 'DHT', 'Dihydrotestosterone', 'дигидро-тестостерон', 'DHT-testosterone'], unitPatterns: ['пг/мл', 'pg/mL', 'нмоль/л', 'nmol/L', 'нг/мл'] },
  { code: 'KIM1', names: ['KIM-1', 'KIM1', 'Kidney Injury Molecule-1', 'молекула повреждения почек', 'KIM 1'], unitPatterns: ['пг/мл', 'pg/mL', 'нг/мл', 'ng/mL'] },

  // ── Автодобавленные маркеры из UCUM_MAP (покрытие всех маркеров приложения) ──
  { code: "TT", names: ["Тестостерон общий","TT"], unitPatterns: ["ng/dL"] },
  { code: "E2", names: ["Эстрадиол","E2"], unitPatterns: ["pg/mL"] },
  { code: "PRL", names: ["Пролактин","PRL"], unitPatterns: ["ng/mL"] },
  { code: "INS", names: ["Инсулин","INS"], unitPatterns: ["mIU/L"] },
  { code: "HOMA", names: ["HOMA-IR","HOMA"], unitPatterns: [""] },
  { code: "CREATININE", names: ["Креатинин","CREATININE"], unitPatterns: ["umol/L"] },
  { code: "UA", names: ["Мочевая к-та","UA"], unitPatterns: ["umol/L"] },
  { code: "FERRITIN", names: ["Ферритин","FERRITIN"], unitPatterns: ["ug/L"] },
  { code: "CORTISOL", names: ["Кортизол","CORTISOL"], unitPatterns: ["nmol/L"] },
  { code: "INHB", names: ["Ингибин Б","INHB"], unitPatterns: ["pg/mL"] },
  { code: "FT", names: ["Тестостерон свободный","FT"], unitPatterns: ["pg/mL"] },
  { code: "DBIL", names: ["Билирубин прямой","DBIL"], unitPatterns: ["umol/L"] },
  { code: "P", names: ["Фосфор","P"], unitPatterns: ["mmol/L"] },
  { code: "FOL", names: ["Фолат","FOL"], unitPatterns: ["ng/mL"] },
  { code: "DHEA_S", names: ["ДГЭА-С","DHEA_S"], unitPatterns: ["ug/dL"] },
  { code: "D_DIMER", names: ["D-димер","D_DIMER"], unitPatterns: ["ug/mL"] },
  { code: "FIBRINOGEN", names: ["Фибриноген","FIBRINOGEN"], unitPatterns: ["g/L"] },
  { code: "TROPONIN", names: ["Тропонин","TROPONIN"], unitPatterns: ["ng/mL"] },
  { code: "HOMAIR", names: ["HOMA-IR","HOMAIR"], unitPatterns: [""] },
  { code: "EGFR", names: ["СКФ","EGFR"], unitPatterns: ["mL/min"] },
  { code: "UACR", names: ["Альбумин/креатинин мочи","UACR"], unitPatterns: ["mg/g"] },
  { code: "MICROALB", names: ["Микроальбумин","MICROALB"], unitPatterns: ["mg/L"] },
  { code: "ECHO_LV_MASS", names: ["Масса ЛЖ","ECHO_LV_MASS"], unitPatterns: ["g"] },
  { code: "ECHO_EF", names: ["ФУ ЛЖ","ECHO_EF"], unitPatterns: ["%"] },
  { code: "ECHO_LA", names: ["ЛП","ECHO_LA"], unitPatterns: ["mm"] },
  { code: "BP_SYSTOLIC", names: ["АД сист.","BP_SYSTOLIC"], unitPatterns: ["mmHg"] },
  { code: "BP_DIASTOLIC", names: ["АД диаст.","BP_DIASTOLIC"], unitPatterns: ["mmHg"] },
  { code: "HR", names: ["ЧСС","HR"], unitPatterns: ["bpm"] },
  { code: "ANDROSTENEDIONE", names: ["Андростендион","ANDROSTENEDIONE"], unitPatterns: ["nmol/L"] },
  { code: "PROGESTERONE", names: ["Прогестерон","PROGESTERONE"], unitPatterns: ["nmol/L"] },
  { code: "CK_MB", names: ["КФК-МВ","CK_MB"], unitPatterns: ["Ед/л","Е/л","U/L","ng/mL"] },
  { code: "AMYLASE", names: ["Амилаза","AMYLASE"], unitPatterns: ["U/L"] },
  { code: "LIPASE", names: ["Липаза","LIPASE"], unitPatterns: ["U/L"] },
  { code: "TROPONIN_I", names: ["Тропонин I","TROPONIN_I"], unitPatterns: ["ng/mL"] },
  { code: "NT_PROBNP", names: ["NT-proBNP","NT_PROBNP"], unitPatterns: ["pg/mL"] },
  { code: "APO_A1", names: ["АпоA1","APO_A1"], unitPatterns: ["g/L"] },
  { code: "APO_B", names: ["АпоB","APO_B"], unitPatterns: ["g/L"] },
  { code: "LP_A", names: ["Липопротеин(a)","LP_A"], unitPatterns: ["mg/dL"] },
  { code: "TRANSFERRIN", names: ["Трансферрин","TRANSFERRIN"], unitPatterns: ["g/L"] },
  { code: "ERYTHROPOIETIN", names: ["Эритропоэтин","ERYTHROPOIETIN"], unitPatterns: ["mIU/mL"] },
  { code: "URIC_ACID", names: ["Мочевая кислота","URIC_ACID"], unitPatterns: ["umol/L"] },
  { code: "PARATHYROID", names: ["Паратгормон","PARATHYROID"], unitPatterns: ["pg/mL"] },
  { code: "CALCITONIN", names: ["Кальцитонин","CALCITONIN"], unitPatterns: ["pg/mL"] },
  { code: "OSTEOCALCIN", names: ["Остеокальцин","OSTEOCALCIN"], unitPatterns: ["ng/mL"] },
  { code: "INHIBIN_B", names: ["Ингибин B","INHIBIN_B"], unitPatterns: ["pg/mL"] },
  { code: "SODIUM", names: ["Натрий","SODIUM"], unitPatterns: ["mmol/L"] },
  { code: "POTASSIUM", names: ["Калий","POTASSIUM"], unitPatterns: ["mmol/L"] },
  { code: "CHLORIDE", names: ["Хлор","CHLORIDE"], unitPatterns: ["mmol/L"] },
  { code: "CALCIUM", names: ["Кальций","CALCIUM"], unitPatterns: ["mmol/L"] },
  { code: "PHOSPHORUS", names: ["Фосфор","PHOSPHORUS"], unitPatterns: ["mmol/L"] },
  { code: "MAGNESIUM", names: ["Магний","MAGNESIUM"], unitPatterns: ["mmol/L"] },
  { code: "COPPER", names: ["Медь","COPPER"], unitPatterns: ["umol/L"] },
  { code: "ZINC", names: ["Цинк","ZINC"], unitPatterns: ["umol/L"] },
  { code: "SELENIUM", names: ["Селен","SELENIUM"], unitPatterns: ["ug/L"] },
  { code: "BILE_ACIDS", names: ["Желчные кислоты","BILE_ACIDS"], unitPatterns: ["umol/L"] },
  { code: "DIRECT_BIL", names: ["Билирубин прямой","DIRECT_BIL"], unitPatterns: ["umol/L"] },
  { code: "TOTAL_PROTEIN", names: ["Общий белок","TOTAL_PROTEIN"], unitPatterns: ["g/L"] },
  { code: "GLOBULIN", names: ["Глобулин","GLOBULIN"], unitPatterns: ["g/L"] },
  { code: "A_G_RATIO", names: ["А/Г коэффициент","A_G_RATIO"], unitPatterns: [""] },
  { code: "ALDOSTERONE", names: ["Альдостерон","ALDOSTERONE"], unitPatterns: ["pg/mL"] },
  { code: "OH17_PROGESTERONE", names: ["17-ОН-прогестерон","OH17_PROGESTERONE"], unitPatterns: ["nmol/L"] },
  { code: "NEPHRIN", names: ["Нефрин","NEPHRIN"], unitPatterns: ["ng/mL"] },
  { code: "GALECTIN3", names: ["Галектин-3","GALECTIN3"], unitPatterns: ["ng/mL"] },
];


function containsLabName(text: string, name: string): boolean {
  const needle = name.toLowerCase();
  if (needle.length > 3) return text.toLowerCase().includes(needle);
  // Короткие аббревиатуры НЕ должны совпадать с единицей измерения:
  // «Apolipoprotein B 95 ... mg/dL» раньше давал маркер Mg (магний) со
  // значением 95, потому что «mg» в «mg/dL» считалось названием показателя.
  // Аналогично Cl, P, K, Na перед косой чертой — это единицы, а не анализы.
  return new RegExp(`(^|[^a-zа-яё0-9])${needle.replace(/[+]/g, '\\$&')}(?!\\s*\\/)(?=$|[^a-zа-яё0-9])`, 'i').test(text);
}

function normalizeOcrText(text: string): string {
  return text
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[‐‑‒–—]/g, '-')
    .replace(/^[↳└├•▪◦·]\s*/gm, '')
    // Ведущие стрелки отклонения Гемотеста (2026) / КДЛ перед числом
    .replace(/[↑↓⬆⬇]\s*(?=[<>≤≥]?\s*\d)/g, '')
    // Удаляем артефакты зачёркивания ТОЛЬКО у буквенных слов (никогда не у цифр!),
    // иначе `0.39--`, `134.8-`, `0.005--`, `2.74--`, `64.1-`, `13-` теряют дробную часть!
    .replace(/(?<![\d.,])\b[A-Za-zА-Яа-яЁё]+[~\-]+(?=\s|[.,;!?]|$)/g, '')
    // Очищаем флаги отклонения Гемотеста (`+`, `++`, `-`, `--`, `*`) и стрелки ПОСЛЕ числа,
    // не трогая диапазоны (`0.26 - 1.04`, `3.9-5.5`).
    .replace(/(\d(?:[.,]\d+)?)(?:\+{1,3}|-{1,2}|\*)(?=\s|$|[;,)\]])/g, '$1')
    .replace(/(\d(?:[.,]\d+)?)\s*[↑↓⬆⬇](?=\s|$|[;,)\]])/g, '$1')
    .replace(/(\d)[,](\d)/g, '$1.$2')
    // Tesseract occasionally reads zero as Cyrillic O inside numeric cells.
    .replace(/(?<=\d)[ОO](?=\d|[.,])/g, '0')
    .replace(/(?<=\d)[ОO](?=\s|$)/g, '0')
    // Нормализуем РФ-единицы с пробелами и умножением
    .replace(/\b(мкмоль|ммоль|нмоль|пмоль|мг|нг|пг|мкг)\s*\/\s*(л|мл|дл)\b/gi, '$1/$2')
    .replace(/[xх×]\s*10\s*\*\s*(\d+)\s*\/\s*л/gi, '10^$1/л')
    .replace(/\b10\s*\*\s*(\d+)\s*\/\s*л/gi, '10^$1/л')
    // Keep tabs: PDF text extraction uses them as reliable column separators.
    .replace(/ {2,}/g, ' ')
    .trim();
}

function extractNumber(text: string): number | null {
  // Try to find the first standalone number that looks like a lab value (not part of a range)
  const rangeSpans: Array<[number, number]> = [];
  for (const m of text.matchAll(/(\d+[.,]?\d*)\s*[-–]\s*(\d+[.,]?\d*)/g)) {
    rangeSpans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  for (const m of text.matchAll(/\+?[\d]+[.,]?[\d]*/g)) {
    const start = m.index ?? 0;
    // Позиционная проверка: значение, равное границе диапазона («75» при
    // референсе «75 - 250»), раньше отбрасывалось вместе с границей.
    if (rangeSpans.some(([a, b]) => start >= a && start < b)) continue;
    // Skip if it looks like a year, phone number, etc.
    const clean = m[0].replace('+', '').replace(',', '.');
    const val = parseFloat(clean);
    if (isNaN(val) || val < 0) continue;
    return val;
  }
  // All numbers are part of a range — not a value column
  return null;
}

/**
 * Вариант extractNumber, разрешающий 0 как валидное значение.
 * Используется для urine-маркёров, где 0 = норма (отсутствие клеток/вещества):
 * URINE_LEU, URINE_ERY, URINE_EPITHELIAL, URINE_CYLINDERS, URINE_NITRITE_Q, и т.д.
 *
 * В отличие от extractNumber, distinguifies "0" как значение от "0" как part of range:
 * "0   0-2" → первый "0" это значение, второй "0" — начало диапазона.
 */
function extractNumberAllowZero(text: string): number | null {
  // Standalone number: не preceded by "-" и не followed by "-" (не part of range).
  // JS поддерживает variable-length lookbehind в современных движках (Node 16+).
  const standalone = text.match(/(?<![-–]\s?)\b\d+(?:[.,]\d+)?\b(?!\s*[-–])/g);
  if (!standalone) return null;
  for (const n of standalone) {
    const clean = n.replace(',', '.');
    const val = parseFloat(clean);
    if (isNaN(val) || val < 0) continue;
    return val;
  }
  return null;
}

/**
 * Полуколичественный парсинг для качественных тестов мочи (ОАМ).
 * Возвращает числовое значение по шкале 0-4, если распознаёт
 * качественные знаки/слова в строке:
 *   neg / отрицательно / нет / "не обн."  → 0
 *   следы / след / trace / traces        → 0.5
 *   +                                     → 1
 *   ++                                    → 2
 *   +++                                   → 3
 *   ++++ / 4+                              → 4
 * Возвращает null, если качественных знаков нет.
 */
function extractQualitativeScore(text: string): number | null {
  const lower = text.toLowerCase();
  // ВНИМАНИЕ: \b в JS regex не работает для Cyrillic (только ASCII \w).
  // Используем lookbehind/lookahead для Cyrillic-aware word boundary.
  if (/(?<![а-яё])(neg|negative|отрицательно|отр\.?|не обн|необн|не обнаружено|нет|n\/a)(?![а-яё])/i.test(lower)) return 0;
  if (/(?<![а-яё])(следы|след|trace|traces|сл\.?)(?![а-яё])/i.test(lower)) return 0.5;
  const plusMatch = lower.match(/\+{1,4}/g);
  if (plusMatch) {
    const max = Math.max(...plusMatch.map(p => p.length));
    return Math.min(4, max);
  }
  return null;
}

function extractResultNumber(text: string): number | null {
  const cleaned = text.replace(/\b(?:от|до|референс|норма|ref)\b/gi, ' ');
  // Exclude numbers that are INSIDE a reference range by position. Раньше
  // сравнение шло по строке: значение «75» при референсе «75 - 250»
  // отбрасывалось вместе с границей.
  const rangeSpans: Array<[number, number]> = [];
  for (const m of cleaned.matchAll(/(\d+[.,]?\d*)\s*[-–]\s*(\d+[.,]?\d*)/g)) {
    rangeSpans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  for (const m of cleaned.matchAll(/(?<![\d.,])\d+[.,]?\d*/g)) {
    const start = m.index ?? 0;
    if (rangeSpans.some(([a, b]) => start >= a && start < b)) continue;
    const value = Number(m[0].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}

// Gemotest PDF rows contain service/order codes before the actual result:
// "... A09.05.023 ... 5.00 ммоль/л ...". The generic first-number rule
// therefore used to return 09 or 023 instead of 5.00. Prefer the number
// immediately preceding a laboratory unit, including a valid zero.
function extractNumberBeforeUnit(text: string): number | null {
  // нмоль/пмоль — ДО «моль», иначе lookahead не видит «75 нмоль/л»
  // и значение не находится вовсе.
  const unit = '(?:[xх×]?\\s*10\\s*(?:[\\^*]\\s*\\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)\\s*\\/\\s*(?:л|L))|(?:мк\\s*моль|н\\s*моль|п\\s*моль|ммоль|моль|мкг|мг|нг|пг|мкМЕ|м\\s*[ЕEеe]д|мМЕ|МЕ|ЕД|Е|ед|г|мл|л)\\s*\\/\\s*(?:дл|мл|л)|(?:umol|mmol|nmol|pmol|mg|ng|pg|ug|mIU|MIU|IU|U|g)\\s*\\/\\s*(?:dL|mL|L)|%|сек|s\\b|meq\\/l';
  const matches = [...text.matchAll(new RegExp(`(\\d+[.,]?\\d*)\\s*[+*]*\\s*(?=${unit})`, 'gi'))];
  // Формат «значение референс единица»: последнее число перед единицей —
  // верхняя граница референса («1,2 0-5 мг/л» → 5). Границы диапазона
  // отбрасываем и берём настоящее значение.
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    const start = m.index ?? 0;
    const numEnd = start + m[1].length;
    const before = text.slice(Math.max(0, start - 4), start);
    const after = text.slice(numEnd, numEnd + 4);
    if (/[-–]\s*$/.test(before)) continue;
    if (/^\s*[-–]/.test(after)) continue;
    // Проход 167: число после «<»/«>» — граница нормы, а не результат
    // («АЛТ 35 <41 Е/л» давал 41). Само значение в этом формате стоит раньше.
    if (/[<>≤≥]\s*$/.test(before)) continue;
    const value = Number(m[1].replace(',', '.'));
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function extractRefRange(text: string): { low?: number; high?: number } {
  const patterns = [
    /(?:ref|референс|норма|от|до)\s*[:\-]?\s*(\d+[\.,]?\d*)\s*[-–]\s*(\d+[\.,]?\d*)/i,
    /(\d+[\.,]?\d*)\s*[-–]\s*(\d+[\.,]?\d*)\s*(?:единиц|ед\.?|unit|u\/l|mmol|umol|mg|ng|pg|g|мг\/дл|мкмоль|ммоль|нг\/мл|пг\/мл|г\/л|%|сек)/i,
    /(\d+[\.,]?\d*)\s*[-–]\s*(\d+[\.,]?\d*)(?=[^0-9.,]|$)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      if (p === patterns[2]) {
        const rangeMatch = text.match(/(\d+[\.,]?\d*)\s*[-–]\s*(\d+[\.,]?\d*)/);
        if (rangeMatch && rangeMatch[0] === m[0]) {
          const low = parseFloat(m[1].replace(',', '.'));
          const high = parseFloat(m[2].replace(',', '.'));
           if (!isNaN(low) && !isNaN(high) && low < high && low >= 0 && high < 100000) {
            return { low, high };
          }
        }
        continue;
      }
      const low = parseFloat(m[1].replace(',', '.'));
      const high = parseFloat(m[2].replace(',', '.'));
       if (!isNaN(low) && !isNaN(high) && low < high && low >= 0 && high < 100000) {
        return { low, high };
      }
    }
  }

  // Проход 167: «<N» и «>N» — это референс, только если в строке есть другое
  // число: само значение. Раньше «СРБ <0.5 мг/л» получал «норму до 0.5»
  // (результат становился собственной границей), а настоящее отклонение
  // читалось нормой. Настоящий диапазон «30-400» уже отработан выше, поэтому
  // «Ферритин >1000 нг/мл 30-400» больше не берёт «>1000» за нижнюю границу.
  const numbers = text.replace(/[<>≤≥]/g, ' ').match(/\d+[\.,]?\d*/g) ?? [];
  const ltMatch = text.match(/<\s*(\d+[\.,]?\d*)/);
  const gtMatch = text.match(/>\s*(\d+[\.,]?\d*)/);
  if (numbers.length >= 2) {
    if (ltMatch) {
      const high = parseFloat(ltMatch[1].replace(',', '.'));
      if (Number.isFinite(high) && high > 0 && high < 100000) return { high };
    }
    if (gtMatch) {
      const low = parseFloat(gtMatch[1].replace(',', '.'));
      if (Number.isFinite(low) && low >= 0 && low < 100000) return { low };
    }
  }
  // Односторонние границы из реальных бланков Инвитро/КДЛ/Хеликс:
  // «до 21», «не более 6.0» — верхняя граница; «не менее 3.5», «от 0.15» —
  // нижняя. Диапазоны «от N до M» уже отработаны выше, а «от 15.03.2024»
  // (дата) отсекается lookahead'ом: число не может кончаться на точку,
  // за которой идёт цифра.
  const startBoundary = "(?:^|[\\s(\\[«»\"''])";
  const num = '(\\d+(?:[.,]\\d+)?)';
  const highOnly = text.match(new RegExp(`${startBoundary}(?:до|не\\s*более|(?<!не\\s?)менее|≤)\\s*${num}(?=$|[^0-9.,])`, 'i'));
  const lowOnly = text.match(new RegExp(`${startBoundary}(?:не\\s*менее|от|≥)\\s*${num}(?=$|[^0-9.,])`, 'i'));
  const high = highOnly ? parseFloat(highOnly[1].replace(',', '.')) : undefined;
  const low = lowOnly ? parseFloat(lowOnly[1].replace(',', '.')) : undefined;
  if (high !== undefined && Number.isFinite(high) && high >= 0 && high < 100000
    && (low === undefined || low < high)) {
    return { ...(low !== undefined ? { low } : {}), high };
  }
  if (low !== undefined && Number.isFinite(low) && low >= 0 && low < 100000) {
    return { low };
  }
  return {};
}

function extractUnit(text: string): string {
  // Match lab units in both Russian and English forms. Include common OCR
  // variants: spaces inside units (мк моль/л), missing slash (ммоль л),
  // abbreviated prefixes (мЕд, мМЕ), x10*9/л, мккат/л, мм/час, пг, фл, клеток/ПЗ.
  //
  // P0: наномоль/пикомоль ОБЯЗАНЫ стоять в альтернативе ДО «моль».
  const match = text.match(/(?:[xх×]?\s*10\s*(?:[\^*]\s*\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*\/\s*(?:л|L))|(?:мк\s*кат|м\s*кат|н\s*кат|кат)\s*\/\s*(?:л|мл)|(?:ukat|mkat|nkat|kat)\s*\/\s*(?:L|mL)|(?:мк\s*моль|ммоль|н\s*моль|п\s*моль|моль|мкг|мг|нг|пг|мк\s*МЕ|мк\s*Ед|м\s*[ЕEеe]д|мМЕ|МЕ|ЕД|Ед|Е|ед|г|мл|л)\s*\/\s*(?:дл|мл|л|мкл)|(?:umol|mmol|nmol|pmol|mg|ng|pg|ug|uIU|mIU|MIU|IU|U|g)\s*\/\s*(?:dL|mL|L|uL)|(?:мм\s*\/\s*час|мм\s*\/\s*ч|mm\/h(?:r)?)|(?:клеток|ед)\s*\/\s*пз|в\s*п\/з|%|сек|(?<![a-zа-яё0-9-])s\b|\/сут|\/24\s*ч|meq\/l|ммоль\/моль|(?:кл|тыс|млн)\s*\/\s*(?:мкл|мл|л)|(?<![а-яёa-z])(?:фл|fl|пг|pg)(?![а-яёa-z])/i);
  return match?.[0].replace(/\s+/g, '') || '';
}

function isUnitCell(text: string): boolean {
  return /^(?:%|сек|s|(?:мк\s*моль|ммоль|моль|мг|нг|пг|мкг|м\s*[ЕEеe]д|мМЕ|Е|ед|г|мл|л)\s*\/\s*(?:дл|мл|л)|(?:umol|mmol|nmol|pmol|mg|ng|pg|ug|mIU|IU|U|g)\s*\/\s*(?:dL|mL|L))$/i.test(text.trim());
}

function candidateScore(value: ParsedLabValue): number {
  let score = 0;
  if (value.unit) score += 2;
  if (value.refLow !== undefined || value.refHigh !== undefined) score += 4;
  if (value.raw && /[А-Яа-яA-Za-z]/.test(value.raw)) score += 1;
  if (value.raw && /\d/.test(value.raw)) score += 1;
  return Math.max(0, Math.min(1, score / 8));
}

/**
 * Варианты строки-заголовка таблицы у каждого провайдера. Совпадение —
 * «все слова варианта есть в строке». Порядок колонок не важен: заголовок
 * служит только маркером начала таблицы.
 *
 * Реальные бланки пишут единицы по-разному («Единицы», «Ед. изм.»,
 * «Единица измерения»), а референсы — «Референс», «Референсные значения»,
 * «Реф. значения». Раньше строгое «единницы» отсекало Хеликс и часть КДЛ.
 */
export const PROVIDER_HEADERS: Record<string, string[][]> = PROVIDER_TABLE_HEADERS;

export function detectProvider(text: string): string | null {
  const detected = detectLabProvider(text);
  return detected === 'unknown' ? null : detected;
}

function detectProviderFromText(text: string): string | null {
  return detectProvider(text);
}

interface TextItem { str: string; x: number; y: number; width: number; height: number; }

function installWebViewPolyfills(): void {
  const PromiseCtor = Promise as typeof Promise & {
    withResolvers?: <T>() => { promise: Promise<T>; resolve: (value: T | PromiseLike<T>) => void; reject: (reason?: unknown) => void };
  };
  if (!PromiseCtor.withResolvers) {
    PromiseCtor.withResolvers = <T>() => {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    };
  }
}

/**
 * Ограничить ожидание этапа. Без этого любой сбой в WebView (воркер не
 * поднялся, страница не отрисовалась) превращался в вечный спиннер:
 * у PDF-пути не было ни одного таймаута.
 */
function withStageTimeout<T>(promise: Promise<T>, ms: number, stage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`таймаут ${Math.round(ms / 1000)}с на этапе «${stage}»`)),
      ms,
    );
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

/**
 * Подготовить pdfjs к работе.
 *
 * В АПК pdfjs работает на главном потоке БЕЗ Worker: `globalThis.pdfjsWorker`
 * — штатный путь pdfjs без воркера. Это важно, потому что WebView в приложении
 * нередко не поднимает module-worker из blob/ассета, а тогда pdfjs навсегда
 * ждёт сообщение «ready» от воркера и импорт PDF зависает (ровно это и
 * происходило в новом APK). На главном потоке воркер не нужен вообще: ни
 * workerSrc, ни fetch 1.2 МБ скрипта.
 */
async function setupPdfjs(pdfjsLib: any): Promise<void> {
  if (isNativeApp()) {
    // @ts-expect-error — pdfjs не публикует типы для модуля воркера.
    const workerModule = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
    (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = workerModule;
    return;
  }
  const { preparePdfjsWorker } = await import('./ocr-assets');
  await preparePdfjsWorker(pdfjsLib);
}

async function openPdfDocument(pdfjsLib: any, data: ArrayBuffer): Promise<any> {
  // Копия обязательна: pdfjs передаёт буфер воркеру (ArrayBuffer становится
  // detached). Без копии следующий шаг — OCR страниц того же PDF — падал с
  // «Cannot perform Construct on a detached ArrayBuffer».
  const pdfData = new Uint8Array(data.slice(0));
  return withStageTimeout(
    pdfjsLib.getDocument({ data: pdfData }).promise,
    45_000,
    'открытие PDF',
  );
}

function enhanceOcrCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d');
  if (!context) return source;
  context.drawImage(source, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const gray = new Uint8ClampedArray((data.length / 4) | 0);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    gray[j] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  }
  const bw = adaptiveThresholdGray(gray, canvas.width, canvas.height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    const val = bw[j];
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
    data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function enhanceOcrCanvasInPlace(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return canvas;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const gray = new Uint8ClampedArray((data.length / 4) | 0);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    gray[j] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  }
  const bw = adaptiveThresholdGray(gray, canvas.width, canvas.height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    const value = bw[j];
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function detectWatermarkText(text: string): string[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const watermarks: string[] = [];
  for (const line of lines) {
    const ratio = (line.match(/[a-zA-Zа-яА-ЯёЁ]/g) || []).length / Math.max(1, line.length);
    if (line.length < 15 && ratio > 0.8 && /[a-zA-Zа-яА-ЯёЁ]{3,}/.test(line)) {
      watermarks.push(line);
    }
  }
  return watermarks;
}

async function recognizeOcrCanvas(Tesseract: any, canvas: HTMLCanvasElement): Promise<string> {
  const enhanced = enhanceOcrCanvas(canvas);
  const { resolveTesseractOptions, tesseractWorkerOptions } = await import('./ocr-assets');
  const opts = await resolveTesseractOptions();
  try {
    const worker = await Tesseract.createWorker('rus+eng', 1, tesseractWorkerOptions(opts));
    try {
      const { data } = await worker.recognize(enhanced);
      return data.text || '';
    } finally {
      await worker.terminate();
    }
  } catch (firstError: any) {
    console.warn('Russian OCR failed (local assets), retrying in English:', firstError);
    try {
      const worker = await Tesseract.createWorker('eng', 1, tesseractWorkerOptions(opts));
      try {
        const { data } = await worker.recognize(enhanced);
        return data.text || '';
      } finally {
        await worker.terminate();
      }
    } catch (secondError: any) {
      console.warn('English OCR also failed, returning empty text:', secondError);
      return '';
    }
  }
}

async function createRussianOcrWorker(Tesseract: any) {
  const { resolveTesseractOptions, tesseractWorkerOptions } = await import('./ocr-assets');
  const opts = await resolveTesseractOptions();
  return Tesseract.createWorker('rus+eng', 1, tesseractWorkerOptions(opts));
}

function isMobileWebView(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /Android|iPhone|iPad|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1 && window.innerWidth < 900);
}

async function configureLabOcrWorker(worker: any, mobile: boolean): Promise<void> {
  if (typeof worker.setParameters !== 'function') return;
  await worker.setParameters({
    tessedit_pageseg_mode: mobile ? '6' : '3',
    preserve_interword_spaces: '1',
    user_defined_dpi: mobile ? '220' : '300',
  });
}

export function groupByRows(items: TextItem[], yTolerance?: number): TextItem[][] {
  if (items.length === 0) return [];
  // Адаптивная толерантность от медианной высоты шрифта (устойчиво к PDF 7pt и 14pt).
  let tol = yTolerance;
  if (tol === undefined) {
    const heights = items.map(it => Math.abs(it.height)).filter(h => h > 1).sort((a, b) => a - b);
    const medianH = heights.length ? heights[Math.floor(heights.length / 2)] : 10;
    tol = Math.max(3, Math.min(6, medianH * 0.45));
  }
  const sorted = [...items].sort((a, b) => {
    const dy = a.y - b.y;
    if (Math.abs(dy) > tol!) return dy;
    return a.x - b.x;
  });
  const rows: TextItem[][] = [];
  let currentRow: TextItem[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (Math.abs(curr.y - prev.y) <= tol) {
      currentRow.push(curr);
    } else {
      rows.push(currentRow);
      currentRow = [curr];
    }
  }
  if (currentRow.length) rows.push(currentRow);
  return rows;
}

export function rowToString(items: TextItem[]): string {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let result = '';
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    if (i === 0) {
      result += item.str;
    } else {
      const prevEnd = sorted[i - 1].x + sorted[i - 1].width;
      const gap = item.x - prevEnd;
      if (Math.abs(gap) < 3) {
        result += item.str;
      } else if (gap > 5) {
        result += '\t' + item.str;
      } else {
        result += ' ' + item.str;
      }
    }
  }
  return result;
}

/**
 * Column-aware форматирование строк PDF: если найден заголовок таблицы
 * (`Исследование | Значение | Ед. изм. | Нормальные значения`), строит границы
 * колонок по X-координатам заголовка и раскладывает ячейки строк по их реальным
 * колонкам — пустая колонка не сдвигает значения и референсы.
 */
function formatPdfRowsColumnAware(rows: TextItem[][]): string[] {
  const out: string[] = [];
  let colBounds: number[] | null = null;
  for (const row of rows) {
    const text = rowToString(row);
    const lower = text.toLowerCase();
    const isHeader =
      /(?:наименование|исследование|показател|тест)/.test(lower) &&
      /(?:результат|значение)/.test(lower) &&
      /(?:ед\.?|единиц)/.test(lower);
    if (isHeader && row.length >= 3) {
      const sorted = [...row].sort((a, b) => a.x - b.x);
      const starts: number[] = [];
      for (const it of sorted) {
        if (!it.str.trim()) continue;
        if (starts.length === 0 || it.x - starts[starts.length - 1] > 30) {
          starts.push(it.x);
        }
      }
      if (starts.length >= 3) {
        colBounds = starts.map((sx, idx) => (idx === 0 ? -Infinity : (starts[idx - 1] + sx) / 2));
      }
      out.push(text);
      continue;
    }
    if (!colBounds || row.length < 2) {
      out.push(text);
      continue;
    }
    const buckets: string[][] = colBounds.map(() => []);
    for (const it of [...row].sort((a, b) => a.x - b.x)) {
      if (!it.str.trim()) continue;
      let ci = 0;
      for (let k = 1; k < colBounds.length; k++) {
        if (it.x >= colBounds[k]) ci = k;
      }
      buckets[ci].push(it.str.trim());
    }
    const nonEmpty = buckets.map(b => b.join(' ').trim());
    if (nonEmpty.filter(Boolean).length >= 2) {
      out.push(nonEmpty.filter(Boolean).join('\t'));
    } else {
      out.push(text);
    }
  }
  return out;
}

function tryParseTableRows(lines: string[], provider: string | null): ParsedLabValue[] {
  const values: ParsedLabValue[] = [];

  // Try tab → 3+ spaces → single space as fallback
  const hasTab = lines.some(l => l.includes('\t'));
  const hasTripleSpace = lines.some(l => /\s{3,}/.test(l));

  const colDelim: string | RegExp = hasTab ? '\t' : (hasTripleSpace ? /\s{3,}/ : /\s+/);

  for (const line of lines) {
    let cols = typeof colDelim === 'string'
      ? line.split(colDelim).map(c => c.trim()).filter(Boolean)
      : line.split(colDelim).map(c => c.trim()).filter(Boolean);

    // Single-space fallback: if we have 4+ words and at least 2 look numeric, use them
    if (!hasTab && !hasTripleSpace && cols.length < 3) {
      const spaceSplit = line.split(/\s+/).map(c => c.trim()).filter(Boolean);
      const numCount = spaceSplit.filter(s => /^[\d,.]+$/.test(s)).length;
      if (spaceSplit.length >= 3 && numCount >= 1) cols = spaceSplit;
    }

    if (cols.length < 2) continue;

    const combined = cols.join(' ').toLowerCase();

    // Longest-name match: выбираем наиболее специфичный паттерн (длиннейший
    // matching name), чтобы "креатинин мочи" попадал в CREATININE_URINE, а не CREAT.
    let bestLabDef: typeof LAB_PATTERNS[number] | null = null;
    let bestNameLen = 0;
    let bestNameText = '';
    for (const labDef of LAB_PATTERNS) {
      for (const n of labDef.names) {
        if (containsLabName(combined, n) && n.length > bestNameLen) {
          bestNameLen = n.length;
          bestLabDef = labDef;
          bestNameText = n;
        }
      }
    }
    if (!bestLabDef) continue;
    const labDef = bestLabDef;

    {
      let val: number | null = null;
      let unit = '';
      let refLow: number | undefined;
      let refHigh: number | undefined;

      // Референс берём из всей строки: он может стоять до единицы
      // («62 - 106 мкмоль/л») или в отдельной колонке.
      const lineRef = extractRefRange(line);
      refLow = lineRef.low;
      refHigh = lineRef.high;
      unit = extractUnit(line);

      for (let ci = 0; ci < cols.length; ci++) {
        const cell = cols[ci];
        const ref = extractRefRange(cell);
        if ((ref.low !== undefined || ref.high !== undefined) && refLow === undefined && refHigh === undefined) {
          refLow = ref.low;
          refHigh = ref.high;
        }
        const cellUnit = extractUnit(cell) || (isUnitCell(cell) ? cell : '');
        if (cellUnit && !unit) unit = cellUnit;
      }

      // Название маркера вырезаем ДО поиска значения. Имена вида «25-ОН
      // витамин D» и «Т4» содержат цифры: при разбиении по пробелам «25»
      // становилось результатом (25 нмоль/л вместо 75), а «T4» — значением 4.
      const nameRegex = bestNameText
        ? new RegExp(bestNameText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        : null;
      const valueLine = nameRegex ? line.replace(nameRegex, ' ') : line;
      // Табличная строка (табы / 3+ пробела) — это настоящие колонки:
      // значение ищем по ячейкам, пропуская ячейку с названием маркера.
      // Строку из одного пробела (OCR обычного текста) делим по словам уже
      // после вырезания названия — иначе «25-ОН витамин D 75 75 - 250»
      // отдаёт 25 из названия.
      const columnar = hasTab || hasTripleSpace;
      // Для строк из одного пробела название может занимать несколько
      // ячеек, а перед ним стоять его же цифровая часть («25-ОН витамин D»:
      // bestNameText = «витамин D»). Берём только ячейки ПОСЛЕ конца
      // найденного названия, иначе «25-ОН» снова становится результатом.
      let nameEndCell = -1;
      if (bestNameText) {
        const nameStart = combined.indexOf(bestNameText.toLowerCase());
        if (nameStart >= 0) {
          const nameEnd = nameStart + bestNameText.length;
          let cursor = 0;
          for (let i = 0; i < cols.length; i++) {
            cursor += cols[i].length;
            if (cursor >= nameEnd) { nameEndCell = i; break; }
            cursor += 1; // разделитель между ячейками
          }
        }
      }
      const cellsForValue = columnar
        ? cols.filter(cell => !labDef.names.some(n => containsLabName(cell, n)))
        : (nameEndCell >= 0 ? cols.slice(nameEndCell + 1) : valueLine.split(colDelim).map(c => c.trim()).filter(Boolean));

      for (const cell of cellsForValue) {
        // Gemotest rows carry service codes (A09.05.023 / 01-01.001) before
        // the result column: the first numeric cell is then a fragment of
        // the code, not the result. Such cells must never become the value.
        const isServiceCode = /^[a-zа-яё]?\d{2}[.-]\d{2}[.-]\d{2,3}$/i.test(cell.replace(/\(.*$/, ''));
        if (isServiceCode) continue;
        const num = extractResultNumber(cell);
        if (num !== null && num > 0 && cell.length < 80) {
          val = num;
          break;
        }
      }
      // Строка не делилась на ячейки (обычный текст OCR) — берём число
      // перед единицей, но только если оно не является границей диапазона.
      if (val === null) {
        val = extractNumberBeforeUnit(valueLine) ?? extractNumber(valueLine.replace(/[^\d.,\s\-–]/g, ' '));
      }
      // Полуколичественный fallback из всей строки, если ячейки не дали значение
      if (val === null && labDef.code.endsWith('_QR')) {
        const q = extractQualitativeScore(line);
        if (q !== null) val = q;
      }
      // Для urine-маркёров где 0 — норма, разрешаем 0
      if (val === null && /^URINE_(LEU|ERY|EPITHELIAL|CYLINDERS|NITRITE_Q|BILIRUBIN_Q|KETONES_Q|GLUCOSE_Q|OSM)/.test(labDef.code)) {
        const q = extractNumberAllowZero(line);
        if (q !== null) val = q;
      }

      if (val === null) continue;
      if (val > 100000) continue;

      values.push({
        code: labDef.code,
        name: labDef.names[0],
        value: val,
        unit: unit || labDef.unitPatterns[0],
        unitInferred: !unit && Boolean(labDef.unitPatterns[0]),
        refLow,
        refHigh,
        isAbnormal: refHigh !== undefined ? val > refHigh : refLow !== undefined ? val < refLow : undefined,
        raw: line,
        confidence: candidateScore({ code: labDef.code, name: labDef.names[0], value: val, unit: unit || labDef.unitPatterns[0], refLow, refHigh, raw: line }),
      });
    }
  }

  return values;
}

function providerSpecificParse(lines: string[], provider: string): ParsedLabValue[] {
  const headerVariants = PROVIDER_HEADERS[provider];
  if (!headerVariants) return [];

  const matchesHeader = (l: string): boolean => {
    const lower = l.toLowerCase();
    return headerVariants.some(variant => variant.every(h => lower.includes(h)));
  };

  const headerLineIdx = lines.findIndex(matchesHeader);

  const dataLines = headerLineIdx >= 0
    ? lines.slice(headerLineIdx + 1).filter(l => l.trim().length > 0)
    : lines;

  return tryParseTableRows(dataLines, provider);
}

function parseLabLineGeneric(line: string, val: number): { unit: string; refLow?: number; refHigh?: number } {
  // Try to extract unit from the line
  let unit = '';
  unit = extractUnit(line);
  
  const ref = extractRefRange(line);

  // If no explicit ref range at all, try to match a plain `low-high` span
  if (ref.low === undefined && ref.high === undefined) {
    // The ref range might be on the same line after the value
    const refMatch = line.match(/(\d+[\.,]?\d*)\s*[-–]\s*(\d+[\.,]?\d*)/);
    if (refMatch) {
      const rl = parseFloat(refMatch[1].replace(',', '.'));
      const rh = parseFloat(refMatch[2].replace(',', '.'));
      if (!isNaN(rl) && !isNaN(rh) && rl < rh) {
        ref.low = rl;
        ref.high = rh;
      }
    }
  }

  return { unit, refLow: ref.low, refHigh: ref.high };
}

/**
 * «25-ОН витамин D» / «25(OH)D» — это название анализа, а не результат.
 *
 * Если скан потерял столбец значений, строка состоит только из названия, и без
 * очистки 25 из названия становилось результатом (витамин D = 25 вместо 30.048).
 */
function stripAnalyteNameDigits(text: string): string {
  return text
    .replace(/\d+\s*[-–—]?\s*(?:он|oh)(?![а-яёa-z])/gi, ' ')
    .replace(/\d+\s*\(\s*(?:oh|он)\s*\)\s*[a-zа-яё]?/gi, ' ');
}

/** Содержит ли строка название какого-либо анализа (даже без значения). */
function lineHasLabName(line: string): boolean {
  const lower = line.toLowerCase();
  return LAB_PATTERNS.some(def => def.names.some(n => containsLabName(lower, n)));
}

function tryParseLabFromLine(line: string): { code: string; name: string; value: number; unit: string; unitInferred?: boolean; refLow?: number; refHigh?: number; raw?: string; confidence?: number } | null {
  const lowerLine = line.toLowerCase();

  // Выбираем наиболее специфичный паттерн (с самым длинным matching name),
  // чтобы "креатинин мочи" попадал в CREATININE_URINE, а не в общий CREAT.
  let best: { labDef: typeof LAB_PATTERNS[number]; nameMatchText: string; nameLen: number } | null = null;
  for (const labDef of LAB_PATTERNS) {
    for (const n of labDef.names) {
      if (containsLabName(lowerLine, n)) {
        if (!best || n.length > best.nameLen) {
          best = { labDef, nameMatchText: n, nameLen: n.length };
        }
      }
    }
  }
  if (!best) return null;
  const labDef = best.labDef;
  const nameMatchText = best.nameMatchText;

  const valueText = nameMatchText
    ? line.replace(new RegExp(nameMatchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ')
    : line;
    // Начинаем поиск значения ПОСЛЕ названия маркера. Имена вида
    // «25-ОН витамин D» и «Т4» содержат цифры: без этого «25» из названия
    // становилось результатом (25 нмоль/л вместо 75).
    const nameIdx = nameMatchText ? line.toLowerCase().indexOf(nameMatchText.toLowerCase()) : -1;
    const afterName = nameIdx >= 0 ? line.slice(nameIdx + nameMatchText.length) : valueText;
    const searchTexts = /\d/.test(afterName) && afterName !== valueText ? [afterName, valueText] : [valueText];
    let val: number | null = null;
    for (const src of searchTexts) {
      const cleaned = stripAnalyteNameDigits(src);
      val = extractNumberBeforeUnit(cleaned);
      if (val === null) val = extractNumber(cleaned.replace(/[^\d.,\s\-–]/g, ' '));
      if (val === null) val = extractResultNumber(cleaned);
      if (val !== null) break;
    }
    // When the marker name contains digits (e.g. "Витамин D 25-OH"), the
    // generic sanitize→extractNumber path may pick the name-suffix number
    // instead of the actual result column. For tab-separated lines, scan
    // individual cells to find the first non-name numeric value.
    // Also runs when val is null because all numbers were filtered as range
    // bounds (e.g. value == upper bound of reference range).
    if (line.includes('\t')) {
      const cols = line.split('\t').map(c => c.trim()).filter(Boolean);
      let cellVal: number | null = null;
      for (const cell of cols) {
        if (labDef.names.some(n => containsLabName(cell, n))) continue;
        const cellNum = extractResultNumber(stripAnalyteNameDigits(cell));
        if (cellNum !== null && cellNum > 0) { cellVal = cellNum; break; }
      }
      // Prefer cell-based value when the generic path picked a name-suffix number
      if (val === null) { val = cellVal; }
      else if (cellVal !== null && val !== cellVal) { val = cellVal; }
    }
    // Для urine-маркёров где 0 — норма (отсутствие клеток/вещества),
    // разрешаем 0 как валидное значение.
    if (val === null && /^URINE_(LEU|ERY|EPITHELIAL|CYLINDERS|NITRITE_Q|BILIRUBIN_Q|KETONES_Q|GLUCOSE_Q|OSM)/.test(labDef.code)) {
      val = extractNumberAllowZero(valueText.replace(/[^\d.,\s\-–]/g, ' '));
    }
    // Полуколичественный fallback для качественных тестов мочи (ОАМ).
    // Если число не найдено, но маркер в списке QR-кодов и строка содержит
    // качественные знаки (neg/отрицательно/следы/+/++/+++/++++), парсим их.
    if (val === null && labDef.code.endsWith('_QR')) {
      const q = extractQualitativeScore(line);
      if (q !== null) val = q;
    }
    if (val === null || val > 100000) return null;

  const parsed = parseLabLineGeneric(line, val);
  return {
    code: labDef.code,
    name: labDef.names[0],
    value: val,
    unit: parsed.unit || labDef.unitPatterns[0],
    unitInferred: !parsed.unit && Boolean(labDef.unitPatterns[0]),
    refLow: parsed.refLow,
    refHigh: parsed.refHigh,
    raw: line,
    confidence: candidateScore({ code: labDef.code, name: labDef.names[0], value: val, unit: parsed.unit || labDef.unitPatterns[0], refLow: parsed.refLow, refHigh: parsed.refHigh, raw: line }),
  };
}

const URINE_SHORT_MAP_PDF: Record<string, { code: string; name: string; defaultUnit: string }> = {
  'общий белок': { code: 'PROTEIN_URINE', name: 'Белок мочи', defaultUnit: 'г/л' },
  'белок': { code: 'PROTEIN_URINE', name: 'Белок мочи', defaultUnit: 'г/л' },
  'глюкоза': { code: 'URINE_GLUCOSE_Q', name: 'Глюкоза мочи', defaultUnit: 'ммоль/л' },
  'билирубин': { code: 'URINE_BILIRUBIN_QR', name: 'Билирубин мочи', defaultUnit: 'score' },
  'кетоны': { code: 'URINE_KETONES_QR', name: 'Кетоны мочи', defaultUnit: 'score' },
  'нитриты': { code: 'URINE_NITRITE_QR', name: 'Нитриты мочи', defaultUnit: 'score' },
  'эритроциты': { code: 'URINE_ERY', name: 'Эритроциты мочи', defaultUnit: 'клеток/ПЗ' },
  'лейкоциты': { code: 'URINE_LEU', name: 'Лейкоциты мочи', defaultUnit: 'клеток/ПЗ' },
  'удельный вес': { code: 'URINE_SG', name: 'Отн. плотность мочи', defaultUnit: '' },
  'относительная плотность': { code: 'URINE_SG', name: 'Отн. плотность мочи', defaultUnit: '' },
  'ph': { code: 'URINE_PH', name: 'pH мочи', defaultUnit: '' },
  'эпителий плоский': { code: 'URINE_EPITHELIAL', name: 'Эпителий плоский', defaultUnit: 'клеток/ПЗ' },
  'эпителий переходный': { code: 'URINE_EPITHELIAL', name: 'Эпителий переходный', defaultUnit: 'клеток/ПЗ' },
  'эпителий почечный': { code: 'URINE_EPITHELIAL', name: 'Эпителий почечный', defaultUnit: 'клеток/ПЗ' },
  'цилиндры гиалиновые': { code: 'URINE_CYLINDERS', name: 'Цилиндры гиалиновые', defaultUnit: 'ед/ПЗ' },
  'цилиндры зернистые': { code: 'URINE_CYLINDERS', name: 'Цилиндры зернистые', defaultUnit: 'ед/ПЗ' },
  'цилиндры эпителиальные': { code: 'URINE_CYLINDERS', name: 'Цилиндры эпителиальные', defaultUnit: 'ед/ПЗ' },
  'уробилиноген': { code: 'UROBILINOGEN', name: 'Уробилиноген', defaultUnit: 'мкмоль/л' },
};

const LEUKOCYTE_DIFF_ABS_MAP: Record<string, string> = {
  NEUT: 'NEUT_ABS',
  LYMPH: 'LYMPH_ABS',
  MONO: 'MONO_ABS',
  EO: 'EO_ABS',
  BASO: 'BASO_ABS',
};

function isCountUnitString(unit: string): boolean {
  return /(?:10\s*(?:[\^*]\s*\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)|тыс\.?\s*\/|млн\.?\s*\/)/i.test(unit || '');
}

function isPercentUnitString(unit: string): boolean {
  return String(unit || '').trim() === '%';
}

function parseUrineRow(rawLine: string, ctx?: ReferenceContext): ParsedLabValue | null {
  const cleaned = stripValueFlags(stripRfServiceCodes(rawLine)).replace(/(\d),(\d)/g, '$1.$2');
  const lower = cleaned.toLowerCase();
  for (const [label, meta] of Object.entries(URINE_SHORT_MAP_PDF)) {
    if (!lower.startsWith(label)) continue;
    const nextChar = lower[label.length];
    if (nextChar && !/[\s:\t+\-<>≤≥\d]/.test(nextChar)) continue;
    const rest = cleaned.slice(label.length).trim();
    const isNeg = /^(?:не\s+обнаруж[а-яё.]*|отрицат[а-яё.]*|отр\.?|нет|neg)/i.test(rest);
    const numMatch = rest.match(/^(<=|>=|[<>≤≥])?\s*(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?)(?!\s*[-–]\s*\d))?/);
    if (!isNeg && !numMatch) continue;
    // Для диапазона результата микроскопии (`0-1 клеток/ПЗ`, строго low < high и не пустая колонка `-` перед референсом) берём верхнюю границу `1`.
    const isMicroRange = Boolean(
      numMatch?.[3] &&
      Number(numMatch[2]) < Number(numMatch[3]) &&
      /(?:клеток|ед)\s*\/\s*пз|в\s*п\/з/i.test(rest),
    );
    const value = isNeg ? 0 : (isMicroRange ? Number(numMatch![3]) : Number(numMatch![2]));
    if (!Number.isFinite(value) || value < 0) continue;
    const boundRaw = !isNeg && numMatch?.[1] ? numMatch[1] : undefined;
    const bound: '<' | '>' | undefined = boundRaw ? (boundRaw[0] === '<' || boundRaw[0] === '≤' ? '<' : '>') : undefined;
    const consumedLen = isMicroRange ? numMatch![0].length : (numMatch ? (numMatch[0].match(/^(?:<=|>=|[<>≤≥])?\s*\d+(?:\.\d+)?/)?.[0].length ?? numMatch[0].length) : 0);
    const afterVal = isNeg ? rest.replace(/^(?:не\s+обнаруж[а-яё.]*|отрицат[а-яё.]*|отр\.?|нет|neg)/i, '').trim() : rest.slice(consumedLen).trim();
    const unit = extractUnit(afterVal) || meta.defaultUnit;
    const refPart = unit ? afterVal.replace(unit, ' ').trim() : afterVal;
    const ref = parseContextualReference(refPart.replace(/^-\s*/, ''), [], ctx);
    const isAbnormal = bound
      ? (bound === '>' && ref.high !== undefined && value >= ref.high) || (bound === '<' && ref.low !== undefined && value <= ref.low)
        ? true
        : undefined
      : (ref.high !== undefined && value > ref.high) || (ref.low !== undefined && value < ref.low);
    return {
      code: meta.code,
      name: meta.name,
      value,
      unit,
      unitInferred: !extractUnit(afterVal) && Boolean(meta.defaultUnit),
      bound,
      refLow: ref.low,
      refHigh: ref.high,
      isAbnormal: ref.low !== undefined || ref.high !== undefined ? isAbnormal : undefined,
      raw: rawLine,
      confidence: 0.9,
    };
  }
  return null;
}

/** Проверить, является ли строка чисто «цифра + единица + (референс)» (хвост многострочного названия Гемотеста). */
function isValueOnlyTailLine(line: string): boolean {
  const s = stripValueFlags(line.trim());
  return /^(?:<=|>=|[<>≤≥])?\s*\d+(?:[.,]\d+)?\s*(?:ммоль|мкмоль|нмоль|пмоль|мкг|мг|нг|пг|мкме|мкед|мед|ме|ед|е|г|мл|л|%|мм\/ч|мм\/час|фл|сек|x10\*?\d+|10\^?\d+|ng|pg|mg|ug|mmol|umol|nmol|pmol|u\/l|g\/l)/i.test(s);
}

/** Собирает строки комментария под показателем с «Смотри текст» / «См. комм.» до следующего показателя или заголовка. */
function collectCommentLines(lines: string[], startIdx: number): string[] {
  const comments: string[] = [];
  for (let k = startIdx + 1; k < Math.min(lines.length, startIdx + 10); k++) {
    const cl = lines[k].trim();
    if (!cl) continue;
    if (detectSectionChange(cl)) break;
    if (isGroupHeaderLine(cl) && !/^дата\s+исследования/i.test(cl)) break;
    // Стоп, если началась следующая строка результата анализа.
    if (/(?:[AАВB]\d{2}\.\d{2}\.\d{3})/.test(cl) && !/^дата\s+/i.test(cl)) break;
    if (/^[а-яёa-z][^:\n]{2,50}\s+\d+(?:[.,]\d+)?\s*(?:ммоль|мкмоль|нмоль|пмоль|мкг|мг|нг|пг|мкме|мед|ед|е|г)\//i.test(stripValueFlags(cl))
      && !/нормальн|биологическ|риск|уровен|дефицит|недостаточ|токсичн|рекомендован|критерий|концентрац/i.test(cl)) {
      break;
    }
    if (/^дата\s+исследования/i.test(cl)) continue;
    comments.push(cl);
  }
  return comments;
}

export function parseLabText(rawText: string, ctx?: ReferenceContext): ParsedLabResult {
  const originalText = rawText;
  const normalizedText = normalizeOcrText(rawText);
  const provider = detectProviderFromText(normalizedText);

  const lines = normalizedText.split(/\n/).map(l => l.trim()).filter(Boolean);

  let values: ParsedLabValue[] = [];
  const diffSeen = new Map<string, { pct?: ParsedLabValue; abs?: ParsedLabValue }>();

  const pushCandidate = (cand: ParsedLabValue, commentLines: string[] = []) => {
    // Для строк с явными половозрастными/фазовыми подгруппами («Мужчины: … Женщины: …»,
    // «Фолликулярная фаза: … Лютеиновая фаза: …») пересчитываем референс с учётом контекста,
    // даже если общий regex уже захватил первый диапазон в строке.
    if (
      (ctx?.sex || ctx?.cyclePhase) &&
      cand.raw &&
      /(?:мужчин|женщин|муж\.|жен\.|фолликул|овулятор|лютеин|постменопауз|менопауз)/i.test(cand.raw)
    ) {
      const refCtx = parseContextualReference(cand.raw, commentLines, ctx);
      if (refCtx.low !== undefined || refCtx.high !== undefined) {
        const isAbnormal = cand.bound
          ? (cand.bound === '>' && refCtx.high !== undefined && cand.value >= refCtx.high) ||
            (cand.bound === '<' && refCtx.low !== undefined && cand.value <= refCtx.low)
            ? true
            : undefined
          : (refCtx.high !== undefined && cand.value > refCtx.high) ||
            (refCtx.low !== undefined && cand.value < refCtx.low);
        cand = {
          ...cand,
          refLow: refCtx.low,
          refHigh: refCtx.high,
          ...(refCtx.refUnit ? { refUnit: refCtx.refUnit } : {}),
          isAbnormal,
        };
      }
    }
    // Добираем референс из «Смотри текст» / комментариев, если в строке его не было.
    if (cand.refLow === undefined && cand.refHigh === undefined && commentLines.length > 0) {
      const refFromComment = parseContextualReference(cand.raw || '', commentLines, ctx);
      if (refFromComment.low !== undefined || refFromComment.high !== undefined) {
        cand = {
          ...cand,
          refLow: refFromComment.low,
          refHigh: refFromComment.high,
          ...(refFromComment.refUnit ? { refUnit: refFromComment.refUnit } : {}),
          isAbnormal: refFromComment.high !== undefined && cand.value > refFromComment.high
            ? true
            : refFromComment.low !== undefined && cand.value < refFromComment.low
              ? true
              : false,
        };
      }
    }
    // Если маркер — часть лейкоцитарной формулы, запоминаем оба варианта (% и абс.),
    // чтобы при наличии пары в одном бланке разнести их по `NEUT` и `NEUT_ABS`!
    if (cand.code in LEUKOCYTE_DIFF_ABS_MAP) {
      const bucket = diffSeen.get(cand.code) ?? {};
      const looksPercent = isPercentUnitString(cand.unit) || /%\s*\d/.test(cand.raw || '') || /\d+(?:[.,]\d+)?\s*%/.test(cand.raw || '');
      if (isCountUnitString(cand.unit) && !looksPercent) {
        if (!bucket.abs || candidateScore(cand) > candidateScore(bucket.abs)) bucket.abs = cand;
        diffSeen.set(cand.code, bucket);
        return;
      }
      if (looksPercent || !cand.unit) {
        if (!bucket.pct || candidateScore(cand) > candidateScore(bucket.pct)) bucket.pct = { ...cand, unit: '%' };
        diffSeen.set(cand.code, bucket);
        return;
      }
    }
    const existingIdx = values.findIndex(v => v.code === cand.code);
    if (existingIdx >= 0) {
      const existing = values[existingIdx];
      const existingHasRef = existing.refLow !== undefined || existing.refHigh !== undefined;
      const nextHasRef = cand.refLow !== undefined || cand.refHigh !== undefined;
      if (nextHasRef && !existingHasRef) values[existingIdx] = cand;
      return;
    }
    values.push(cand);
  };

  // Watermark detection: filter out short all-alpha lines (common Tesseract watermark artifacts)
  const watermarkLines = detectWatermarkText(normalizedText);

  // Сначала извлекаем строки с учётом секции (кровь / моча) и склейкой многострочных записей Гемотеста.
  let section: 'blood' | 'urine' = 'blood';
  const bloodLines: string[] = [];
  const bloodLineComments = new Map<string, string[]>();

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const secChange = detectSectionChange(rawLine);
    if (secChange) {
      section = secChange;
    }
    if (isGroupHeaderLine(rawLine)) continue;

    if (section === 'urine') {
      const urineParsed = parseUrineRow(rawLine, ctx);
      if (urineParsed) {
        pushCandidate(urineParsed);
        continue;
      }
      // В секции мочи не отдаём короткие строки («Слизь немного», «Цвет соломенный») кровяному парсеру.
      if (!/моч/i.test(rawLine)) continue;
    }

    // Склейка многострочного Гемотеста:
    //   1) «Аланинаминотрансфераза (АЛТ) (венозная кровь) A09.05.042»
    //   2) «(Приказ МЗ РФ № 804н)»
    //   3) «240.6+ Ед/л < 41»
    let effectiveLine = rawLine;
    let consumed = 0;
    if (lineHasLabName(stripRfServiceCodes(rawLine)) && !extractUnit(rawLine) && !/\t/.test(rawLine)) {
      let acc = rawLine;
      for (let j = i + 1; j <= Math.min(lines.length - 1, i + 3); j++) {
        const nxt = lines[j].trim();
        if (!nxt) continue;
        if (detectSectionChange(nxt)) break;
        if (/^\(\s*(?:приказ|венозн|капиллярн|сыворот)/i.test(nxt) || /^мз\s+рф/i.test(nxt) || /^[AАВB]\d{2}\.\d{2}/i.test(nxt)) {
          acc = `${acc} ${nxt}`;
          consumed = j - i;
          continue;
        }
        if (isValueOnlyTailLine(nxt)) {
          acc = `${acc} ${nxt}`;
          consumed = j - i;
          break;
        }
        break;
      }
      effectiveLine = acc;
    }

    const cleanedLine = stripRfServiceCodes(effectiveLine);
    if (!cleanedLine) continue;
    bloodLines.push(cleanedLine);

    if (/смотр[иьте]+\s+текст|см\.?\s*комм/i.test(effectiveLine)) {
      const comments = collectCommentLines(lines, i + consumed);
      if (comments.length > 0) bloodLineComments.set(cleanedLine, comments);
    }

    if (consumed > 0) i += consumed;
  }

  // Провайдерский разбор только по кровяным строкам (без строк ОАМ и заголовков).
  if (provider && values.length === 0) {
    const providerRows = providerSpecificParse(bloodLines, provider);
    for (const r of providerRows) {
      pushCandidate(r, bloodLineComments.get(r.raw || '') || []);
    }
  }

  // Generic-проход по очищенным кровяным строкам.
  for (const line of bloodLines) {
    const result = tryParseLabFromLine(line);
    if (!result) continue;
    const comments = bloodLineComments.get(line) || [];
    // Извлекаем bound (`<`/`>`) только из ПЕРВОЙ числовой колонки (колонки результата),
    // НИКОГДА из колонки референсов (`Холестерин\t5.2\t<5.2\tммоль/л` — это точное 5.2!).
    let bound: '<' | '>' | undefined;
    if (line.includes('\t')) {
      const cols = line.split('\t').map(c => c.trim()).filter(Boolean);
      const firstNumCol = cols.slice(1).find(c => /^(?:<=|>=|[<>≤≥])?\s*\d+(?:\.\d+)?$/.test(c));
      if (firstNumCol) {
        const bm = firstNumCol.match(/^(<=|>=|[<>≤≥])\s*(\d+(?:\.\d+)?)$/);
        if (bm && Math.abs(Number(bm[2]) - result.value) < 1e-9) {
          bound = bm[1][0] === '<' || bm[1][0] === '≤' ? '<' : '>';
        }
      }
    } else {
      // В нетабулированной строке знак границы относится к значению только если
      // самое первое числовое вхождение после имени имеет знак `<`/`>` (а не второе — референс).
      const firstNum = line.match(/(?:^|\s)(<=|>=|[<>≤≥])?\s*(\d+(?:\.\d+)?)(?=\s|$|[а-яёa-z%])/i);
      if (firstNum?.[1] && Math.abs(Number(firstNum[2]) - result.value) < 1e-9) {
        bound = firstNum[1][0] === '<' || firstNum[1][0] === '≤' ? '<' : '>';
      }
    }
    // Если в строке была заглушка «Смотри текст», сбрасываем ошибочно схваченную цифру и берём из comments.
    let refLow = result.refLow;
    let refHigh = result.refHigh;
    let refUnit: string | undefined;
    if ((refLow === undefined && refHigh === undefined) && comments.length > 0) {
      const refFromComment = parseContextualReference(line, comments, ctx);
      refLow = refFromComment.low;
      refHigh = refFromComment.high;
      refUnit = refFromComment.refUnit;
    } else if (/смотр[иьте]+\s+текст|см\.?\s*комм/i.test(line) && comments.length > 0) {
      const refFromComment = parseContextualReference(line, comments, ctx);
      if (refFromComment.low !== undefined || refFromComment.high !== undefined) {
        refLow = refFromComment.low ?? refLow;
        refHigh = refFromComment.high ?? refHigh;
        refUnit = refFromComment.refUnit ?? refUnit;
      }
    }
    const isAbnormal = bound
      ? (bound === '>' && refHigh !== undefined && result.value >= refHigh) || (bound === '<' && refLow !== undefined && result.value <= refLow)
        ? true
        : undefined
      : (refHigh !== undefined && result.value > refHigh) || (refLow !== undefined && result.value < refLow);

    pushCandidate({
      ...result,
      refLow,
      refHigh,
      ...(refUnit ? { refUnit } : {}),
      bound,
      isAbnormal: refLow !== undefined || refHigh !== undefined ? isAbnormal : undefined,
      confidence: candidateScore({ ...result, refLow, refHigh }),
    }, comments);
  }

  // Окно 2..3 строк только внутри кровяных строк для OCR-разрывов «Название\n145 г/л».
  if (bloodLines.length > 1) {
    for (let windowSize = 2; windowSize <= 3; windowSize++) {
      for (let i = 0; i <= bloodLines.length - windowSize; i++) {
        const windowLines = bloodLines.slice(i, i + windowSize);
        if (windowLines.filter(lineHasLabName).length > 1) continue;
        const combined = windowLines.join(' ');
        const result = tryParseLabFromLine(combined);
        if (!result) continue;
        if (values.some(v => v.code === result.code) || diffSeen.has(result.code)) continue;
        pushCandidate({
          ...result,
          isAbnormal: result.refHigh !== undefined ? result.value > result.refHigh : result.refLow !== undefined ? result.value < result.refLow : undefined,
          confidence: candidateScore(result),
        });
      }
    }
  }

  // Разложение лейкоцитарной формулы:
  //  - если на бланке есть ОБЕ строки (`%` и `10^9/л`) → `%` идёт в `NEUT`, `10^9/л` в `NEUT_ABS`;
  //  - если есть только одна строка (например синтетические тесты старого формата) → остаётся базовый код (`NEUT`).
  for (const [baseCode, bucket] of diffSeen.entries()) {
    if (bucket.pct && bucket.abs) {
      values.push(bucket.pct);
      values.push({ ...bucket.abs, code: LEUKOCYTE_DIFF_ABS_MAP[baseCode] });
    } else if (bucket.pct) {
      values.push(bucket.pct);
    } else if (bucket.abs) {
      values.push(bucket.abs);
    }
  }

  // Приоритетная дата исследования (не дата рождения, не лицензия и не дата печати).
  const date = extractLabFormDate(originalText) ?? extractLabFormDate(normalizedText);

  const warnings: string[] = [];
  if (watermarkLines.length > 0) {
    warnings.push(`Обнаружены возможные водяные знаки (${watermarkLines.length} строк). Они исключены из результатов.`);
  }

  return { values, rawText: normalizedText, originalText, source: 'text', date, warnings };
}

/** Select the scan OCR pass with the strongest useful lab-table coverage. */
export function pickBetterLabOcrPass(primaryText: string, sparseText: string): string {
  const primary = primaryText || '';
  const sparse = sparseText || '';
  const primaryCount = parseLabText(primary).values.length;
  const sparseCount = parseLabText(sparse).values.length;
  const merged = [primary, sparse].filter(Boolean).join('\n');
  const mergedCount = parseLabText(merged).values.length;
  if (mergedCount > Math.max(primaryCount, sparseCount)) return merged;
  return sparseCount > primaryCount ? sparse : primary;
}

export async function parsePDF(fileOrBuffer: File | ArrayBuffer): Promise<ParsedLabResult> {
  try {
    installWebViewPolyfills();
    // The modern PDF.js bundle accesses DOMMatrix during module evaluation.
    // That crashes in WebViews/SSR-like runtimes before the fallback can run.
    // The legacy bundle keeps the same browser API and is compatible with
    // environments where those DOM globals are not exposed eagerly.
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    await setupPdfjs(pdfjsLib);
    const arrayBuffer = fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
    const pdf = await openPdfDocument(pdfjsLib, arrayBuffer);
    let fullText = '';
    let allItems: TextItem[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const items: TextItem[] = content.items.map((item: any) => ({
        str: item.str || '',
        x: item.transform?.[4] ?? 0,
        y: item.transform?.[5] ?? 0,
        width: item.width ?? 0,
        height: item.height ?? 0,
      })).filter((it: TextItem) => it.str.trim().length > 0);
      allItems.push(...items);

      const rows = groupByRows(items);
      for (const line of formatPdfRowsColumnAware(rows)) {
        fullText += line + '\n';
      }
    }
    const result = parseLabText(fullText);
    // Row grouping may lose columns in PDFs with unusual coordinate layouts.
    // Always parse the raw item stream and use it only to fill missing markers.
    const rawText = allItems.map(it => it.str).join(' ');
    const rawResult = rawText.length > 20 ? parseLabText(rawText) : null;
    if (rawResult) {
      const valuesByCode = new Map<string, ParsedLabValue>();
      for (const value of [...result.values, ...rawResult.values]) {
        const current = valuesByCode.get(value.code);
        if (!current || candidateScore(value) > candidateScore(current)) {
          valuesByCode.set(value.code, value);
        }
      }
      result.values = [...valuesByCode.values()];
    }
    if (result.values.length === 0 && fullText.length > 50) {
      if (rawResult?.values.length) {
        rawResult.warnings = ['Предупреждение: PDF распознан в сыром режиме (таблица не разобрана).'];
        return rawResult;
      }
      result.warnings = ['Предупреждение: PDF распознан, но показатели не найдены. Попробуйте ввести данные вручную.'];
    }
    return result;
  } catch (err: any) {
    return { values: [], rawText: err?.message || String(err), source: 'pdf', warnings: ['Ошибка PDF parsing. Используйте вручную.'] };
  }
}

/** OCR pages of a scanned PDF that has no usable text layer. */
export async function ocrScannedPdf(fileOrBuffer: File | ArrayBuffer): Promise<string> {
  let pdfjsLib: any;
  let Tesseract: any;
  try {
    installWebViewPolyfills();
    pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    Tesseract = await import('tesseract.js') as any;
  } catch (initError: any) {
    console.error('ocrScannedPdf init failed:', initError);
    throw new Error(`OCR сканированного PDF недоступен: ${initError?.message || String(initError)}`);
  }
  try {
    await setupPdfjs(pdfjsLib);
    const arrayBuffer = fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
    if (arrayBuffer.byteLength > 12 * 1024 * 1024) {
      throw new Error('Сканированный PDF больше 12 МБ. Сожмите файл или загрузите страницы по одной.');
    }
    const pdf = await openPdfDocument(pdfjsLib, arrayBuffer);
    const mobile = isMobileWebView();
    // Разрешение страницы определяет, прочитает ли OCR мелкие цифры в таблице.
    // Раньше на телефоне итог был ~840×1190 px (≈100 dpi) — на таком размере
    // терялись строки и путались значения. Держим паритет с фото-путём
    // (сторона ~1800 px): A4 при 595×842 pt даёт ~2.2 Мпикс и ~144 dpi.
    const MAX_PAGE_PX = mobile ? 2400000 : 4000000;
    const MAX_SCAN_PAGES = 8;
    if (pdf.numPages > MAX_SCAN_PAGES) {
      throw new Error(`В сканированном PDF ${pdf.numPages} страниц. Максимум для Telegram Mini App: ${MAX_SCAN_PAGES}.`);
    }
    const texts: string[] = [];
    // Загрузка моделей на телефоне — десятки секунд; без предела это вечный
    // спиннер, если воркер не поднялся.
    const worker = await withStageTimeout(createRussianOcrWorker(Tesseract), 60_000, 'запуск OCR');
    try {
      await configureLabOcrWorker(worker, mobile);
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const vp = page.getViewport({ scale: 1 });
        const effectiveScale = Math.min(mobile ? 2.1 : 2.5, Math.sqrt(MAX_PAGE_PX / Math.max(1, vp.width * vp.height)));
        const viewport = page.getViewport({ scale: effectiveScale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d');
        if (!context) continue;
        // intent: 'print' — у pdfjs это отключает планирование через
        // requestAnimationFrame, то есть рендер страницы доходит до конца даже
        // когда приложение свернули (иначе rAF в фоне замирает и промис
        // page.render() не резолвится никогда). Для OCR картинка та же.
        await withStageTimeout(
          page.render({ canvas, canvasContext: context, viewport, intent: 'print' }).promise,
          60_000,
          `рендер страницы ${pageNumber}`,
        );
        const enhanced = enhanceOcrCanvasInPlace(canvas);
        try {
          const { data } = await withStageTimeout<any>(
            worker.recognize(enhanced),
            120_000,
            `распознавание страницы ${pageNumber}`,
          );
          let pageText = data.text || '';
          // Второй (разреженный) проход восстанавливает правые колонки
          // (значение/единицы/референс) и возвращает показатели, которые первый
          // проход теряет — проверено: без него пропадают AST и витамин D.
          // Поэтому проход выполняется всегда; ограничение по времени — только
          // через withStageTimeout.
          if (typeof worker.setParameters === 'function') {
            try {
              await worker.setParameters({ tessedit_pageseg_mode: '11' });
              const second = await withStageTimeout<any>(
                worker.recognize(enhanced),
                120_000,
                `распознавание страницы ${pageNumber} (разреженный проход)`,
              );
              const sparseText = second.data.text || '';
              pageText = pickBetterLabOcrPass(pageText, sparseText);
            } catch (sparseOcrError: any) {
              console.warn(`Sparse lab OCR pass skipped: ${sparseOcrError?.message || String(sparseOcrError)}`);
            } finally {
              try { await worker.setParameters({ tessedit_pageseg_mode: mobile ? '6' : '3' }); } catch { /* keep current worker settings */ }
            }
          }
          if (pageText.trim()) texts.push(pageText);
        } finally {
          page.cleanup?.();
          canvas.width = 1;
          canvas.height = 1;
        }
      }
    } finally {
      await worker.terminate();
      await pdf.cleanup?.();
      await pdf.destroy?.();
    }
    return texts.join('\n');
  } catch (err: any) {
    console.warn('ocrScannedPdf failed:', err);
    throw new Error(`Не удалось обработать сканированный PDF: ${err?.message || String(err)}`);
  }
}

/** File.arrayBuffer() есть не во всех старых WebView — FileReader как fallback. */
async function readPdfArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    try {
      return await file.arrayBuffer();
    } catch {
      /* fallback ниже */
    }
  }
  return await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error('Не удалось прочитать PDF в память.'));
    reader.readAsArrayBuffer(file);
  });
}

export interface RenderPdfPagesOptions {
  /** Сколько первых страниц отрисовать. Больше 4 обычно не нужно: AI-проверка не заменяет OCR. */
  maxPages?: number;
  /** Длинная сторона JPEG в пикселях; тот же порядок, что у лаб-фото. */
  maxSide?: number;
  /** JPEG quality для vision-запроса. */
  quality?: number;
}

/**
 * Отрисовать страницы PDF в JPEG для AI-проверки (purpose='lab').
 *
 * Это не OCR и не парсер: функция нужна, чтобы PDF можно было отправить в
 * тот же vision-эндпоинт, что и фото. Текст PDF при этом уже разобран
 * основным путём; AI получает картинку только как второе мнение.
 */
export async function renderPdfPagesForVision(
  file: File,
  opts: RenderPdfPagesOptions = {},
): Promise<File[]> {
  installWebViewPolyfills();
  const pdfjsLib: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  await setupPdfjs(pdfjsLib);
  const arrayBuffer = await readPdfArrayBuffer(file);
  const pdf = await openPdfDocument(pdfjsLib, arrayBuffer);
  const maxPages = Math.min(pdf.numPages, Math.max(1, opts.maxPages ?? 3));
  const maxSide = opts.maxSide ?? 1800;
  const quality = opts.quality ?? 0.9;
  const pages: File[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2.5, maxSide / Math.max(1, base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) continue;
      await withStageTimeout(
        page.render({ canvas, canvasContext: context, viewport, intent: 'print' }).promise,
        60_000,
        `рендер страницы ${pageNumber} для AI`,
      );
      const blob = await withStageTimeout(
        new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality)),
        15_000,
        `кодирование страницы ${pageNumber} для AI`,
      );
      if (blob) {
        pages.push(
          new File([blob], `${(file.name || 'lab').replace(/\.pdf$/i, '')}-p${pageNumber}.jpg`, {
            type: 'image/jpeg',
          }),
        );
      }
      page.cleanup?.();
      canvas.width = 1;
      canvas.height = 1;
    }
  } finally {
    await pdf.cleanup?.();
    await pdf.destroy?.();
  }
  if (pages.length === 0) throw new Error('Не удалось отрисовать страницы PDF для AI-проверки.');
  return pages;
}

export async function parseLabFile(file: File, arrayBuffer?: ArrayBuffer): Promise<ParsedLabResult> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    return parsePDF(arrayBuffer ?? file);
  }
  if (file.type.startsWith('image/') || file.name.match(/\.(png|jpg|jpeg|webp|bmp|gif)$/i)) {
    const text = await ocrImageText(file);
    return parseLabText(text);
  }
  const text = await file.text();
  return parseLabText(text);
}

/**
 * OCR an image without applying the laboratory parser. Consumers such as the
 * nutrition diary need the original OCR layout (food rows and macro columns),
 * not the normalized laboratory text.
 */
export async function ocrImageText(file: File): Promise<string> {
  let Tesseract: any;
  let workerOptions: { workerPath: string; corePath: string; langPath?: string };
  const errors: string[] = [];
  try {
    Tesseract = await import('tesseract.js') as any;
    const { resolveTesseractOptions, tesseractWorkerOptions } = await import('./ocr-assets');
    const opts = await resolveTesseractOptions();
    workerOptions = tesseractWorkerOptions(opts);
  } catch (initError: any) {
    throw new Error(`OCR engine not available: ${initError?.message || String(initError)}. Check internet connection or reinstall the app.`);
  }
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('createImageBitmap not supported in this browser');
    // Telegram WebView may ignore resize options passed to createImageBitmap.
    // Always enforce the limit again from the decoded bitmap dimensions before
    // allocating a canvas; otherwise a 12-48 MP photo can kill the WebView.
    const MAX_DIM = 1400;
    const MAX_PIXELS = 1_800_000;
    const bitmap = await createImageBitmap(file, {
      resizeWidth: MAX_DIM,
      resizeHeight: MAX_DIM,
      resizeQuality: 'high',
    });
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height), Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) { bitmap.close(); errors.push('Canvas 2D context unavailable'); }
    else {
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const enhanced = enhanceOcrCanvas(canvas);
      // Lab forms in this app are predominantly Russian. English-first OCR can
      // turn Cyrillic into Latin-looking garbage, so the old "retry only when
      // Cyrillic was detected" check never retried the correct language pack.
      // Use the bilingual worker first and keep English as a memory-friendly
      // fallback for genuinely English forms.
      let ocrText = '';
      try {
        const ruWorker = await Tesseract.createWorker('rus+eng', 1, workerOptions);
        try {
          const { data } = await ruWorker.recognize(enhanced);
          ocrText = data.text || '';
        } finally {
          await ruWorker.terminate();
        }
      } catch (ruError: any) {
        errors.push(`rus+eng OCR failed: ${ruError?.message || String(ruError)}`);
      }
      if (ocrText.trim()) return ocrText;
      errors.push('OCR completed but produced no text (image may be blank)');
    }
  } catch (imageProcessingError: any) {
    errors.push(`Image preprocessing failed: ${imageProcessingError?.message || String(imageProcessingError)}`);
    // Fallback: try canvas-based resize if createImageBitmap failed
    try {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image failed to load'));
        img.src = objectUrl;
      });
      const MAX_DIM = 1200;
      const MAX_PIXELS = 1_200_000;
      let w = img.width, h = img.height;
      if (w > MAX_DIM || h > MAX_DIM) {
        const ratio = Math.min(MAX_DIM / w, MAX_DIM / h);
        w = Math.ceil(w * ratio);
        h = Math.ceil(h * ratio);
      }
      const pixelScale = Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
      w = Math.max(1, Math.round(w * pixelScale));
      h = Math.max(1, Math.round(h * pixelScale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(objectUrl);
        // Keep the fallback consistent with the primary path: Russian lab
        // forms must not be sent through an English-only worker.
        const engWorker = await Tesseract.createWorker('rus+eng', 1, workerOptions);
        try {
          const { data } = await engWorker.recognize(c);
          return data.text || '';
        } finally {
          await engWorker.terminate();
        }
      }
    } catch (fallbackError: any) {
      errors.push(`Fallback resize OCR also failed: ${fallbackError?.message || String(fallbackError)}`);
    }
  }
  // Telegram WebView/старые мобильные браузеры могут не иметь ни
  // createImageBitmap, ни рабочего canvas Image. Последняя попытка — передать
  // исходный Blob напрямую Tesseract, если Worker уже инициализирован.
  // Direct OCR as last resort
  try {
    const worker = await Tesseract.createWorker('rus+eng', 1, workerOptions);
    try {
      const { data } = await worker.recognize(file);
      if (data.text?.trim()) return data.text;
      errors.push('Direct OCR produced no text');
    } finally {
      await worker.terminate();
    }
  } catch (directOcrError: any) {
    errors.push(`Direct rus+eng OCR failed: ${directOcrError?.message || String(directOcrError)}`);
    try {
      const worker = await Tesseract.createWorker('eng', 1, workerOptions);
      try {
        const { data } = await worker.recognize(file);
        return data.text || '';
      } finally {
        await worker.terminate();
      }
    } catch (finalError: any) {
      errors.push(`All OCR attempts exhausted: ${finalError?.message || String(finalError)}`);
    }
  }
  // If we get here, all 4 tiers failed — report what happened
  throw new Error(`OCR failed after all attempts. Details: ${errors.join('; ')}`);
}
