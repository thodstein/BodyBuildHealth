// ── ПОЛНЫЙ ДВИЖОК РАСЧЁТА РИСКА (ТЗ разделы 5-19) ──
// R = Σ(w × m × E × U × Π(1−k*))
import { DRUG_DB, STACK_DB, TZ_MECH_LABELS, TZ_SYSTEM_LABELS, TZ_SYSTEM_ICONS, TzDrugEntry } from '../data/support-db';
import { getSupportMechIndex, getSupportMechs, canonSupportId, isSupportSubstanceId, DERIVED_SOURCE } from '../data/support-db/mech-map';
import { resolvePedAlias } from '../data/ped-alias-map';
import { HCT_THRESHOLDS, HCT_STEPS, HGB_STEPS, RBC_STEPS, LFT_ULN, LFT_STAGE_ULN, GGT_ULN, GGT_STAGE_ULN, UA_STAGE_ULN,
  BILIRUBIN_FLAG_STEPS, CREATININE_STEPS, FERRITIN_STEPS, FT_STEPS, PRL_STEPS, PROTEINURIA_STEPS, E2_MALE_BAND, NT_PROBNP_STEPS,
  FEMALE_E2_STEPS, FEMALE_HORMONE_ULN_READ, MG_DEFICIT_STEPS } from './lab-norms.engine';
import { canonicalLabValues } from './lab-code-bridge';

const Q_MAP: Record<string, number> = { A: 1.0, B: 0.7, C: 0.4 };

// ── 6 систем с механизмами и maxRaw ──
// ТЗ п.10: каждый механизм имеет свою формулу с D/T/F/C
// rep5 — особый: только T (без D) — ТЗ п.10.5
// `defaultM` больше НЕТ: поле было мёртвым и расходилось с расчётом по 10 из 28
// механизмов (см. M_I_BASE_DEFAULTS выше — это единственный источник m_i).
interface MechDef { id: string; weight: number; requiresD: boolean; requiresF: boolean; requiresC: boolean; }
interface SysDef { id: string; name: string; icon: string; mechanisms: MechDef[]; maxRaw: number; }
// maxRaw recalculated for extreme 2-drug course: test 1000 + tren 500, 16wk, 2 drugs, no labs
// Formula: Σ(mech.weight × (drugMechWeight/4) × m_i × D × T × [F] × [C]) × U for each drug, summed
// drugMechWeight/4 scales: weight=4 → 1.0 (full), weight=2 → 0.5 (half), weight=1 → 0.25 (weak)
// ── m_i: БАЗОВЫЕ значения (гарантированные эффекты + эффекты, не требующие анализов) ──
//
// 26 сен 2026 (E1.9 / B9). БЫЛО: у каждого механизма в `SYSTEMS` было поле `defaultM`,
// которое **не читалось нигде** (таблица приватная, поле — нет потребителей), и рядом
// жил отдельный `baseDefaults` внутри `getMiFromLab` — единственный живой источник.
// Расхождение было по **10 из 28** механизмов: cv2, cv4, liv1, cns1, cns2, rep1, rep2,
// rep3, rep5, hem1. То есть мёртвое поле врало: починить его = не изменить НИЧЕГО, а
// прочитать как документацию — попасть в ловушку (напр. rep1: в SYSTEMS 2, в расчёте 3).
//
// СТАЛО: одно место — здесь. `defaultM` удалён из `MechDef` и из всех 28 записей;
// компилятор не даст reintroduce'нуть его молча, пока значение читается только отсюда.
const M_I_BASE_DEFAULTS: Record<string, number> = {
  cv1: 1, cv2: 2, cv3: 1, cv4: 2, cv5: 1,
  liv1: 2, liv2: 1, liv3: 0,
  ren1: 1, ren2: 1, ren3: 0, ren4: 1,
  cns1: 2, cns2: 2, cns3: 0, cns4: 1, cns5: 0, cns6: 0,
  rep1: 3, rep2: 3, rep3: 2, rep4: 1, rep5: 2,
  hem1: 2, hem2: 0, hem3: 0, hem4: 0, hem5: 0,
};

const SYSTEMS: SysDef[] = [
  { id:'cardio', name:'Сердечно-сосудистая', icon:'❤️',
    mechanisms:[
      { id:'cv1', weight:4, requiresD:true, requiresF:false, requiresC:true },
      { id:'cv2', weight:4, requiresD:true, requiresF:true, requiresC:false },
      { id:'cv3', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'cv4', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'cv5', weight:4, requiresD:true, requiresF:false, requiresC:true },
    ], maxRaw: 200 },
  { id:'hepatic', name:'Печень', icon:'🫁',
    mechanisms:[
      { id:'liv1', weight:4, requiresD:true, requiresF:true, requiresC:false },
      { id:'liv2', weight:2, requiresD:true, requiresF:true, requiresC:false },
      { id:'liv3', weight:2, requiresD:true, requiresF:false, requiresC:false },
    ], maxRaw: 60 },
  { id:'renal', name:'Почки', icon:'🫘',
    mechanisms:[
      { id:'ren1', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'ren2', weight:2, requiresD:true, requiresF:false, requiresC:true },
      { id:'ren3', weight:3, requiresD:true, requiresF:false, requiresC:false },
      { id:'ren4', weight:2, requiresD:true, requiresF:false, requiresC:false },
    ], maxRaw: 25 },
  { id:'cns', name:'ЦНС', icon:'🧠',
    mechanisms:[
      { id:'cns1', weight:3, requiresD:true, requiresF:false, requiresC:true },
      { id:'cns2', weight:3, requiresD:true, requiresF:false, requiresC:false },
      { id:'cns3', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'cns4', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'cns5', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'cns6', weight:2, requiresD:true, requiresF:false, requiresC:false },
    ], maxRaw: 100 },
  { id:'reproductive', name:'Репродуктивная / HPG-ось', icon:'🧬',
    mechanisms:[
      { id:'rep1', weight:4, requiresD:true, requiresF:false, requiresC:false },
      { id:'rep2', weight:4, requiresD:true, requiresF:false, requiresC:false },
      { id:'rep3', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'rep4', weight:2, requiresD:true, requiresF:true, requiresC:false },
      { id:'rep5', weight:2, requiresD:false, requiresF:false, requiresC:false },
    ], maxRaw: 165 },
  { id:'hematologic', name:'Гематолого-метаболический', icon:'🩸',
    mechanisms:[
      { id:'hem1', weight:3, requiresD:true, requiresF:false, requiresC:false },
      { id:'hem2', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'hem3', weight:3, requiresD:true, requiresF:false, requiresC:false },
      { id:'hem4', weight:2, requiresD:true, requiresF:false, requiresC:false },
      { id:'hem5', weight:2, requiresD:true, requiresF:false, requiresC:false },
    ], maxRaw: 45 },
];

// ── Типы ──
export type TzDrugClass = 'aas'|'gh'|'insulin'|'thermo'|'thyroid'|'glp1'|'sarm'|'pct';

export interface DrugInput {
  drugClass: TzDrugClass; drugName: string;
  dose: number; form: 'inject'|'oral';
  startWeek?: number;  // неделя начала (по умолчанию 1)
  endWeek?: number;    // неделя окончания (по умолчанию = duration)
  concFactor?: number; // 0..1 — масштабирование вклада препарата (для timeline: распад ↓)
  effDuration?: number; // эффективная длительность для этого препарата (для timeline)
}
export interface TzSpecInput {
  drugClass: TzDrugClass; drugName: string;
  dose: number; duration: number; form: 'inject'|'oral';
  combinations: number; labCoverage: number;
  labValues: Record<string, number>; supportSubstances: string[];
  drugs?: DrugInput[];
  genetics?: { cyp19a1?: string; srd5a2?: string; mthfr?: string; ar?: string; esr1?: string; comt?: string; agtr1?: string; nos3?: string; };
  nutrition?: { proteinPerKg: number; fiberG: number; omega3G: number; sodiumG: number; potassiumG: number; waterL: number; calories: number; };
  training?: { hasHIIT: boolean; weeklyMinutes: number; volumeTonnes: number; lissMinutesPerWeek: number; };
  courseWeek?: number;
  phaseDoseMultiplier?: number;
  /** Женский слой (опционально): female включает женские лабораторные пороги. Отсутствие = мужской путь байт-в-байт. */
  sex?: 'male' | 'female';
}
export interface TzSpecMechanismResult {
  id: string; name: string; weight: number; m_i: number;
  E_i: number; raw: number; afterSupport: number; k_used: number; q_label: string;
  /** Доля механизма в системе, шкала 0-100 (как и у системы) — сумма долей = rawPercent системы */
  rawPercent: number; afterPercent: number;
}
export interface TzSpecOrganResult {
  id: string; name: string; icon: string;
  rawScore: number; rawPercent: number; afterScore: number; afterPercent: number;
  maxRaw: number;
  category: 'low'|'moderate'|'high'|'very_high';
  mechanisms: TzSpecMechanismResult[]; k_protect: number;
  /** Верификация системы анализами: доля механизмов с релевантными маркерами (0..1) */
  verification: number;
  /** Сработавшие якорные floors (лабораторные пороги из руководств) */
  floors: ClinicalFloor[];
}
export interface TzSpecResult {
  organs: TzSpecOrganResult[]; overallRaw: number; overallAfter: number;
  overallCategory: string; k_protect_overall: number;
  d_cov: number; u_i: number; supportCount: number; explanation: string;
  /** Доля систем, верифицированных анализами (0..1) */
  overallVerification: number;
  /**
   * Честность расчёта:
   *  - 'ok'      — все препараты курса найдены в механизм-БД;
   *  - 'partial' — часть препаратов не смоделирована (вклад 0!);
   *  - 'no_data' — ни один препарат не смоделирован → цифры НЕ валидны.
   */
  riskStatus: 'ok' | 'partial' | 'no_data';
  /** Препараты курса без механизм-профиля (их вклад в риск = 0). */
  unmodeledDrugs: string[];
  /** Вещества поддержки без механизмов ТЗ (в покрытии не участвуют). */
  unmappedSupport: string[];
  /**
   * Вещества поддержки, чей вклад посчитан ОЦЕНОЧНО: у них нет кураторской
   * записи, механизмы выведены из токенов каталога (`mech-map.deriveFromCatalog`,
   * q='C', k ≤ 0.12). Покрытие по ним правдоподобно, но не доказано —
   * UI обязан отделить их от кураторских, иначе слабая оценка выглядит как ТЗ.
   */
  derivedSupport: string[];
}

// ── DRUG_CLASSES ──
export const DRUG_CLASSES: Record<string,{name:string;doseLabel:string;doseMin:number;doseMax:number;defaultDose:number;defaultDuration:number;icon:string}> = {
  aas:{name:'ААС',doseLabel:'мг/нед',doseMin:100,doseMax:3000,defaultDose:500,defaultDuration:12,icon:'💉'},
  gh:{name:'GH',doseLabel:'МЕ/сут',doseMin:1,doseMax:20,defaultDose:4,defaultDuration:16,icon:'📈'},
  insulin:{name:'Инсулин',doseLabel:'Ед/сут',doseMin:1,doseMax:50,defaultDose:10,defaultDuration:8,icon:'🍬'},
  thermo:{name:'Кленбутерол',doseLabel:'мкг/сут',doseMin:20,doseMax:200,defaultDose:80,defaultDuration:8,icon:'🔥'},
  thyroid:{name:'Тиреоиды',doseLabel:'мкг/сут',doseMin:12.5,doseMax:200,defaultDose:50,defaultDuration:8,icon:'🦋'},
  glp1:{name:'GLP-1',doseLabel:'мг/нед',doseMin:0.25,doseMax:15,defaultDose:1,defaultDuration:12,icon:'⚖️'},
  sarm:{name:'SARMs',doseLabel:'мг/сут',doseMin:5,doseMax:50,defaultDose:10,defaultDuration:8,icon:'🧪'},
  pct:{name:'ПКТ',doseLabel:'мг/сут',doseMin:10,doseMax:100,defaultDose:20,defaultDuration:4,icon:'♻️'},
};

export function getCategoryLabel(cat:string):string {
  switch(cat) {
    case 'low': return 'Низкий'; case 'moderate': return 'Умеренный';
    case 'high': return 'Высокий'; case 'very_high': return 'Очень высокий';
    default: return '—';
  }
}

// ── Коэффициенты ──
// Кленбутерол и тиреоиды дозируются в мкг/сут — для них отдельные шкалы,
// иначе 80 мкг клена читались бы как «80 мг тестостерона» (0 риск).
function getDoseFactor(dose:number,drugClass:string):number {
  if(drugClass==='aas'){if(dose<=200)return 1.0;if(dose<=500)return 1.25;if(dose<=1000)return 1.5;return 2.0}
  // SARMs дозируются в мг/сут (DRUG_CLASSES.sarm 5–50): раньше шли по шкале AAS
  // (мг/нед, порог 200) и любая доза давала 1.0 — эскалация дозы не работала.
  if(drugClass==='sarm'){if(dose<=10)return 1.0;if(dose<=20)return 1.25;if(dose<=35)return 1.5;return 2.0}
  if(drugClass==='gh'){if(dose<=4)return 1.0;if(dose<=8)return 1.25;if(dose<=12)return 1.5;return 2.0}
  if(drugClass==='thermo'){if(dose<=40)return 1.0;if(dose<=80)return 1.25;if(dose<=120)return 1.5;return 2.0}
  if(drugClass==='thyroid'){if(dose<=50)return 1.0;if(dose<=100)return 1.25;if(dose<=150)return 1.5;return 2.0}
  if(drugClass==='glp1'){if(dose<=0.5)return 1.0;if(dose<=2)return 1.25;if(dose<=7)return 1.5;return 2.0}
  if(dose<=10)return 1.0;if(dose<=20)return 1.25;if(dose<=30)return 1.5;return 2.0;
}
function getDurationFactor(weeks:number):number{if(weeks<=4)return 1.0;if(weeks<=8)return 1.2;if(weeks<=16)return 1.4;return 1.6}
function getFormFactor(form:string,organId:string):number{if(form==='inject')return 1.0;if(form==='oral'&&organId==='hepatic')return 1.5;if(form==='oral')return 1.3;return 1.0}
function getCombinationFactor(count:number):number{if(count<=1)return 1.0;if(count===2)return 1.2;return 1.5}
function getPenaltyFactor(d_cov:number):number{return 1+0.25*(1-d_cov)}

// ── Субаддитивная агрегация: евклидова норма (RSS) ──
// Проценты механизмов — баллы тяжести (mechRaw/maxRaw), НЕ вероятности,
// и механизмы коррелированы (один препарат). Вероятностная арифметика
// (union = 1−Π(1−pᵢ)) к ним неприменима. Клинические шкалы (Framingham,
// SCORE2, FIB-4, MELD) агрегируют факторы суммой с насыщением, но их
// факторы откалиброваны под суммирование; наши — per-механизм против
// maxRaw. Медицински корректная субаддитивная форма, сохраняющая
// доминирующий механизм: система = √(Σpᵢ²) — длина вектора повреждения.
// 7+7+7 → 12.1 (не 21), 60 → 60 (доминанта), 50+50 → 70.7, 30+30+30 → 52.
export function rssPct(pcts:number[]):number{
  const valid=pcts.filter(p=>Number.isFinite(p)&&p>0);
  if(valid.length===0)return 0;
  const sumSq=valid.reduce((s,p)=>s+Math.min(100,p)*Math.min(100,p),0);
  return Math.min(100,Math.round(Math.sqrt(sumSq)*10)/10);
}

// ── Документированные парные синергии механизмов ──
// Литературные взаимодействия: пара путей ускоряет повреждение сильнее,
// чем по отдельности (KDIGO: СКФ×альбуминурия; атеротромбоз: липиды×тромбоз).
const SYNERGY_PAIRS:Array<{a:string;b:string;s:number;label:string}>=[
  {a:'cv2',b:'cv4',s:0.25,label:'дислипидемия × протромботическое состояние (атеротромбоз)'},
  {a:'cv3',b:'cv1',s:0.25,label:'задержка Na/H₂O × ремоделирование (гипертензивное сердце)'},
  {a:'hem1',b:'cv4',s:0.25,label:'эритроцитоз × тромбоз (гипервязкость)'},
  {a:'liv1',b:'liv2',s:0.2,label:'гепатоцеллюлярное × холестаз'},
  {a:'ren1',b:'ren3',s:0.25,label:'СКФ × альбуминурия (KDIGO)'},
  {a:'cns1',b:'cns2',s:0.2,label:'нейромедиаторный × окислительный стресс'},
];

/** Применяет парные синергии к процентам механизмов (мутация, кап 100). */
export function applyMechanismSynergies(mechs:Array<{id:string;rawPercent:number;afterPercent:number}>):void{
  for(const pair of SYNERGY_PAIRS){
    const a=mechs.find(m=>m.id===pair.a);
    const b=mechs.find(m=>m.id===pair.b);
    if(!a||!b||a.rawPercent<=0||b.rawPercent<=0)continue;
    const pa=a.rawPercent,pb=b.rawPercent;
    a.rawPercent=Math.min(100,Math.round(pa*(1+pair.s*pb/100)*10)/10);
    b.rawPercent=Math.min(100,Math.round(pb*(1+pair.s*pa/100)*10)/10);
    const paA=a.afterPercent,pbA=b.afterPercent;
    a.afterPercent=Math.min(100,Math.round(paA*(1+pair.s*pbA/100)*10)/10);
    b.afterPercent=Math.min(100,Math.round(pbA*(1+pair.s*paA/100)*10)/10);
  }
}

// ── Релевантные лабораторные маркеры механизмов (для per-system верификации) ──
// Проход 169: коды — канон склада, а не прежние имена модели. Значение склада
// приходит под `CHOL`/`CREATININE`/`UA`/`EGFR`/`DHEA_S`/`TNF_ALPHA`; старые имена
// (`TC`, `CREAT`, `URIC`, `eGFR`, `DHEAS`, `TNFA`) приводит мост `canonicalLabValues`.
// `T3`/`T4` — общие гормоны (nmol/L), здесь стоят `FT3`/`FT4`: пороги cns4 свободные.
// Проход 194: таблица экспортируется — по ней же индексы здоровья (`lab-index-model`)
// решают, есть ли у механизма измеренный маркер, прежде чем читать ступень.
// Проход 207: ступени дефицита магния — одна константа на модель, домен «Электролиты»
// и каталог верификации. Определение — в листовом резолвере норм (`lab-norms.engine`),
// чтобы каталог «Анализы» не тянул весь `DRUG_DB`/`STACK_DB` ради трёх чисел.
export { MG_DEFICIT_STEPS };

export const MECH_LAB_MARKERS:Record<string,string[]>={
  cv1:['NT_PROBNP','CK'],cv2:['LDL','HDL','TG','CHOL'],cv3:['NA'],cv4:['HCT','D_DIMER','FIBRINOGEN','PLT'],cv5:['K','HCT'],
  liv1:['ALT','AST'],liv2:['GGT','BIL'],liv3:['ALT','AST','GGT'],
  ren1:['EGFR','CREATININE','UREA','UA'],ren2:['EGFR'],ren3:['UACR','PROTEIN_URINE'],ren4:['K','NA','MG','CA'],
  cns1:['PRL'],cns2:['CRP','HOMOCYSTEINE','IL6','TNF_ALPHA','FERRITIN'],cns3:['HOMOCYSTEINE'],cns4:['TSH','CORTISOL','FT3','FT4','DHEA_S'],cns5:['GLU'],cns6:[],
  rep1:['LH','FSH'],rep2:['TT','FT','SHBG'],rep3:['FSH'],rep4:['E2'],rep5:['LH','TT'],
  hem1:['HCT','HGB','RBC','WBC'],hem2:['GLU','HOMA'],hem3:['GLU'],hem4:['K'],hem5:['K','NA','MG','CA'],
};

/**
 * Маркеры, которые модель риска действительно читает (проход 206).
 *
 * `labCoverage` задаёт штраф за неопределённость (`U_i = 1 + 0.25·(1−d_cov)`),
 * то есть обязан считать анализы, доступные МОДЕЛИ, а не записи бланка. Пока
 * бланк разбирал отдельный читатель, счётчик невольно это и делал: поле,
 * которого модель не знает, до карты не доходило. Общий читатель (206)
 * пропускает всё введённое, и счётчик рос бы от ЦЕА, нейтрофилов или
 * 3α-андростендиол-глюкуронида — «покрытие анализами» врало бы в сторону
 * занижения штрафа за неопределённость. Поэтому покрытие считается по таблице
 * механизмов, а не по числу строк бланка, и один раз на приложение.
 */
export const RISK_LAB_MARKERS: readonly string[] = Array.from(
  new Set(Object.values(MECH_LAB_MARKERS).flat()),
);

/** Базовая доля покрытия и шаг за маркер: `d_cov = min(1, BASE + STEP × n)`. */
export const LAB_COVERAGE_BASE = 0.3;
export const LAB_COVERAGE_STEP = 0.04;

/** Доля маркеров модели, которые есть в карте: `0.3 + 0.04 × n` — как было. */
export function riskLabCoverage(flat: Record<string, number>): number {
  let present = 0;
  for (const marker of RISK_LAB_MARKERS) if (flat[marker] !== undefined) present++;
  return Math.min(1, LAB_COVERAGE_BASE + present * LAB_COVERAGE_STEP);
}

// ── Покрытие механизмов (честная метрика) ──
// Доля механизмов, которые ДАЮТ риск в этом расчёте (raw > 0) и закрыты
// поддержкой (k_used > 0). Не то же самое, что «100 − остаточный риск»:
// эту величину можно называть «покрытием», первый — нет.
export function mechanismCoverageOf(tz: TzSpecResult | null | undefined): { covered: number; total: number; percent: number } {
  const riskMechs = (tz?.organs || []).flatMap(o => (o.mechanisms || []).filter(m => m.raw > 0));
  const covered = riskMechs.filter(m => m.k_used > 0).length;
  return {
    covered,
    total: riskMechs.length,
    percent: riskMechs.length > 0 ? Math.round((covered / riskMechs.length) * 100) : 0,
  };
}

// ── Якорные floors из клинических руководств ──
// Доказанная лабораторная патология задаёт нижнюю границу риска системы
// НЕЗАВИСИМО от таргетов препарата (eGFR 25 опасен и без ренального таргета).
export interface ClinicalFloor{organId:string;label:string;level:number}

/**
 * Пороги гематокрита — из единого резолвера норм (`lab-norms.engine`,
 * `HCT_THRESHOLDS`): `block` — порог флеботомии/отмены (Endocrine Society:
 * ♂ >54%, ♀ >52%), `erythrocytosis` — начало эритроцитоза (♂ 51, ♀ 48).
 * Реэкспорт сохранён: первичная модель объявляет шкалу, а живёт она там, где
 * её могут взять уведомления и PDF без поддержко-каталога.
 */
export { HCT_THRESHOLDS } from './lab-norms.engine';

/**
 * Пороги гемоглобина — та же пара, что у гематокрита: `upper` (верх нормы
 * ♂ 170 / ♀ 150) и `block` (вмешательство ♂ 185 / ♀ 165). Таблицы мониторинга
 * берут числа отсюда, чтобы «<170 г/л» не выдавалось за общий порог.
 */
export { HGB_THRESHOLDS } from './lab-norms.engine';

/**
 * ВГН печёночных трансаминаз — третья пара к HCT/HGB: ♂ 40/40, ♀ 31/31.
 * Таблицы мониторинга, системные панели и тексты протоколов берут числа и
 * формулировку («♂ <40 / ♀ <31») отсюда, чтобы «<40 Ед/л» не выдавалось за
 * общий порог.
 */
export { LFT_ULN, lftUlnText, LFT_STAGES, LFT_STAGE_ULN } from './lab-norms.engine';

/**
 * ♀ гормональные зоны (E2/PRL) и общий форматтер ВГН «♂ <… / ♀ <…» — из того же
 * резолвера: таблицы мониторинга и печать не держат собственных копий порогов.
 */
export { FEMALE_HORMONE_BANDS, labUlnText } from './lab-norms.engine';


export function clinicalFloorsForLabs(rawLabValues:Record<string,number>, sex?:'male'|'female'):ClinicalFloor[]{
  const floors:ClinicalFloor[]=[];
  const fem = sex === 'female';
  // Проход 169: лабораторные имена приводятся к канону склада один раз на входе
  // (`canonicalLabValues`): старый `eGFR` из снапшота находит `EGFR`.
  const labValues = canonicalLabValues(rawLabValues || {});
  const v=(k:string)=>labValues[k];
  const push=(cond:boolean,organId:string,label:string,level:number)=>{if(cond)floors.push({organId,label,level});};
  // HCT: женские зоны 48/52 (мужские 51/54) — из `HCT_THRESHOLDS`
  const hctCut = fem ? HCT_THRESHOLDS.female : HCT_THRESHOLDS.male;
  push(v('HCT')!==undefined&&v('HCT')>=hctCut.block,'hematologic',fem?`HCT ≥ ${hctCut.block}% — эритроцитоз (женский порог флеботомии)`:`HCT ≥ ${hctCut.block}% — эритроцитоз (порог флеботомии)`,50);
  push(v('HCT')!==undefined&&v('HCT')>=hctCut.erythrocytosis,'hematologic',fem?`HCT ≥ ${hctCut.erythrocytosis}% — эритроцитоз (женский порог)`:`HCT ≥ ${hctCut.erythrocytosis}% — эритроцитоз`,25);
  push(v('LDL')!==undefined&&v('LDL')!>=4.9,'cardio','LDL ≥ 4.9 ммоль/л (ESC/EAS: очень высокий риск)',50);
  push(v('LDL')!==undefined&&v('LDL')!>=3.4,'cardio','LDL ≥ 3.4 ммоль/л',25);
  push(v('EGFR')!==undefined&&v('EGFR')!<30,'renal','eGFR < 30 — ХБП G4',75);
  push(v('EGFR')!==undefined&&v('EGFR')!<60,'renal','eGFR < 60 — ХБП G3',50);
  // Проход 207 (ревью P2/P3): ярлык якоря называет категорию KDIGO, поэтому границы
  // разные: A2 начинается с 30 включительно, A3 — строго выше 300 (таблица CGA,
  // PMID 38490803). Прежние `>30`/`>300` давали на ровно 30 «плато» без флага;
  // теперь на 30 срабатывает A2, а на ровно 300 — A2-ярлык (молчания нет), тогда
  // как шкала ступеней (`labMi(uacr,[30,300,1000])`) уже считает 300 ступенью 2.
  push(v('UACR')!==undefined&&v('UACR')!>300,'renal','UACR > 300 — альбуминурия A3 (KDIGO)',50);
  // Верхняя граница ярлыка названа: на 1000 мг/г пациент уже A3, и печатать
  // рядом «A2» значило бы два ответа на одном числе (ревью P3).
  push(v('UACR')!==undefined&&v('UACR')!>=30&&v('UACR')!<=300,'renal','UACR 30–300 — альбуминурия A2',25);
  // ALT/AST: три ступени `LFT_STAGE_ULN` (2× — снизить/пересмотреть орал, 3× — отмена
  // оралов, 5× — отмена всего). Раньше у мужчины были ступени 2×/5×, у женщины
  // 2×/3× — один и тот же симптом оценивался по разным шкалам (проход 57).
  const lftCut = (stage: 'reduce' | 'stopOral' | 'stopAll') => (fem ? LFT_STAGE_ULN[stage].female : LFT_STAGE_ULN[stage].male);
  const lftOver = (t: number) => (v('ALT') !== undefined && v('ALT')! > t) || (v('AST') !== undefined && v('AST')! > t);
  const lftSex = fem ? '♀' : '♂';
  push(lftOver(lftCut('stopAll')), 'hepatic', `АЛТ/АСТ > 5×ВГН (${lftSex} >${lftCut('stopAll')} Ед/л) — отмена всего + гепатолог`, 50);
  push(lftOver(lftCut('stopOral')), 'hepatic', `АЛТ/АСТ > 3×ВГН (${lftSex} >${lftCut('stopOral')} Ед/л) — отмена оралов (17α)`, 40);
  push(lftOver(lftCut('reduce')), 'hepatic', `АЛТ/АСТ > 2×ВГН (${lftSex} >${lftCut('reduce')} Ед/л) — снизить/пересмотреть орал`, 25);
  push(v('K')!==undefined&&v('K')!<3.0,'cardio','K < 3.0 ммоль/л — аритмогенный риск',50);
  push(v('LH')!==undefined&&v('FSH')!==undefined&&v('LH')!<0.5&&v('FSH')!<0.5,'reproductive','LH/FSH < 0.5 — полная супрессия HPTA',50);
  // Тестостерон: женский порог вирилизации >6 нмоль/л (мужского floor нет — у мужчин низкий TT)
  push(fem&&v('TT')!==undefined&&v('TT')!>6,'reproductive','Тестостерон > 6 нмоль/л — вирилизация (женский порог), отмена',50);
  // Женские пороги PRL — канон FEMALE_HORMONE_ULN_READ (37.7 / 70.8 нг/мл):
  // PRL 30 у женщины норма, а не якорь 25 (мужские 25/50 для ♂ без изменений).
  const prlCrit = fem ? FEMALE_HORMONE_ULN_READ.PRL.criticalHigh : 50;
  const prlHigh = fem ? FEMALE_HORMONE_ULN_READ.PRL.high : 25;
  push(v('PRL')!==undefined&&v('PRL')!>prlCrit,'cns',fem?`Пролактин > ${prlCrit} нг/мл — критический (♀)`:'Пролактин > 50 нг/мл',50);
  push(v('PRL')!==undefined&&v('PRL')!>prlHigh,'cns',fem?`Пролактин > ${prlHigh} нг/мл (♀ верх нормы)`:'Пролактин > 25 нг/мл',25);
  push(v('GLU')!==undefined&&v('GLU')!<2.8,'cns','Глюкоза < 2.8 ммоль/л — нейроглюкопения',50);
  push(v('HOMA')!==undefined&&v('HOMA')!>5,'hematologic','HOMA-IR > 5 — выраженная инсулинорезистентность',25);
  return floors;
}

// ── Медицинские процедуры как k-записи ──
// Клинические вмешательства (не вещества) со своим вкладом в снижение
// механизмов. Эритроцитаферез/флеботомия — прямое удаление RBC-массы:
// единственное вмешательство, реально меняющее hem1 (а не только вязкость).
// Назначаются в tz-mapper (procedures) с порога `HCT_THRESHOLDS`: ♂ 54 / ♀ 52 — doctorOnly.
export const PROCEDURE_DB: Record<string, Array<{organId:string;mechId:string;k:number;q:'A'|'B'|'C';source:string}>> = {
  erythrocytapheresis: [
    {organId:'hematologic',mechId:'hem1',k:0.45,q:'A',source:'Эритроцитаферез — прямое удаление RBC-массы (1-я линия при HCT ≥54%, ♀ ≥52%)'},
  ],
  phlebotomy: [
    {organId:'hematologic',mechId:'hem1',k:0.30,q:'A',source:'Флеботомия 450 мл → ↓HCT на 3-5%'},
  ],
};

// ── m_i из лабораторных значений (таблица T4) + коррекция по дозе ──
/**
 * Ступень механизма «по бланку» — без базовой ступени препарата (проход 194).
 *
 * `getMiFromLab` отвечает на вопрос «какой риск у механизма на курсе»: он
 * поднимает ступень до базовой (`M_I_BASE_DEFAULTS`: liv1=2, cns2=2) и до
 * минимума 1 у целевого механизма — это риск препарата, а не показание бланка.
 * Индексам здоровья нужен именно бланк: при нормальном АЛТ 30 «стресс печени»
 * обязан быть 0, а не 33 % из-за базовой ступени. Поэтому лестницы живут в одном
 * месте (`getMiLabStep`), а поверх них — два ответа: «по анализу» и «с курсом».
 *
 * Возвращает ступень 0..3 или `undefined`, если ни один маркер механизма не
 * измерен (`MECH_LAB_MARKERS` называет, какие бывают).
 */
export function getMiLabStep(mechId:string,rawLabValues:Record<string,number>,sex?:'male'|'female'):number|undefined{
  // Все доступные лабораторные маркеры.
  // Проход 169: имена приводятся к коду склада один раз на границе (`canonicalLabValues`),
  // дальше читаем только канон — `CHOL`, `CREATININE`, `UA`, `EGFR`, `DHEA_S`, `P`, `FOL`,
  // `TPO_AB`, `TNF_ALPHA`. Свободные гормоны — `FT3`/`FT4`: `T3`/`T4` в складе значат
  // ОБЩИЕ (nmol/L), а пороги cns4 — свободные (pmol/L), подставлять одно вместо другого нельзя.
  const lv = canonicalLabValues(rawLabValues || {});
  const ldl=lv['LDL'];const hdl=lv['HDL'];const tg=lv['TG'];const tc=lv['CHOL'];
  const hct=lv['HCT'];const hgb=lv['HGB'];const plt=lv['PLT'];
  const alt=lv['ALT'];const ast=lv['AST'];const ggt=lv['GGT'];const bil=lv['BIL'];
  const k=lv['K'];const na=lv['NA'];const egfr=lv['EGFR'];const creat=lv['CREATININE'];const uacr=lv['UACR'];
  // Проход 130: белок мочи — отдельный маркер (г/л), а не «UACR». См. `ren3`.
  const proteinUrine=lv['PROTEIN_URINE'];
  const lh=lv['LH'];const fsh=lv['FSH'];const tt=lv['TT'];const e2=lv['E2'];const prl=lv['PRL'];const shbg=lv['SHBG'];
  const glu=lv['GLU'];const homa=lv['HOMA'];const crp=lv['CRP'];const homoc=lv['HOMOCYSTEINE'];
  const tsh=lv['TSH'];const ntProbnp=lv['NT_PROBNP'];const dDimer=lv['D_DIMER'];const fib=lv['FIBRINOGEN'];
  const cortisol=lv['CORTISOL'];
  const ferritin=lv['FERRITIN'];
  const dheas=lv['DHEA_S'];const mg=lv['MG'];const ca=lv['CA'];
  const ck=lv['CK'];const il6=lv['IL6'];const tnfa=lv['TNF_ALPHA'];
  const urea=lv['UREA'];const uric=lv['UA'];const wbc=lv['WBC'];const rbcVal=lv['RBC'];
  const ft=lv['FT'];
  const t3=lv['FT3'];const t4=lv['FT4'];
  // Проход 169: мёртвых чтений нет. Витамин D, B12, фолат, фосфор, АТ-ТПО,
  // альдостерон, ПТГ, ПСА (общий/свободный), ДГТ и прогестерон механизм-моделью
  // не судятся — ступеней для них нет. Раньше они читались «на всякий случай»
  // под именами модели (`FOLATE`, `PHOS`, `ANTI_TPO`…), и код выглядел так, будто
  // анализ учтён. Появятся клинические пороги — появится и чтение канона
  // (`VITD`, `B12`, `FOL`, `P`, `TPO_AB`, `ALDOSTERONE`, `PARATHYROID`, `PSA`,
  // `PSA_FREE`, `DHT`, `PROG`).
  //
  // Проход 195: ретикулоцитов здесь нет намеренно. У них есть каталог, ступени и
  // советы (`RETIC_BAND`, `LAB_TIERS`/`TIER_RULES.RETICULOCYTES`), но лестницы
  // механизма нет: `hem1` — эритроцитоз по HCT/HGB/RBC (`HCT_STEPS`/`HGB_STEPS`/
  // `RBC_STEPS`), а высокие ретикулоциты означают усиленный эритропоэз (ответ на
  // кровопотерю, гемолиз или лечение), то есть другое состояние, а не
  // повышенную массу эритроцитов.
  // Добавить `RETICULOCYTES` в `MECH_LAB_MARKERS` без ветки в `switch` нельзя:
  // `labMechanismIndex` назвал бы маркер измеренным, а ступень осталась бы `null`.
  // Свойство «выше нормы = хуже» для лестницы тоже не годится — сторона зависит
  // от причины. Гард `reticulocyte-scale.test.ts` это держит.

  // Хелпер: лабораторный m_i → max(default, labValue)
  const labMi = (val:number|undefined, thresholds:[number,number,number]):number|undefined => {
    if (val === undefined) return undefined;
    if (val < thresholds[0]) return 0;
    if (val < thresholds[1]) return 1;
    if (val < thresholds[2]) return 2;
    return 3;
  };
  // Для обратных маркеров (ниже нормы = хуже)
  const labMiInv = (val:number|undefined, thresholds:[number,number,number]):number|undefined => {
    if (val === undefined) return undefined;
    if (val > thresholds[0]) return 0;
    if (val > thresholds[1]) return 1;
    if (val > thresholds[2]) return 2;
    return 3;
  };

  let labResult: number | undefined;
  // Женский слой: только при sex='female' — женские лабораторные пороги (HCT/HGB/RBC, ALT/AST/GGT,
  // TT/FT/SHBG/E2, креатинин). Отсутствие sex = мужской путь байт-в-байт.
  const fem = sex === 'female';

  switch(mechId){
    // ── ССС ──
    case'cv1': { // ремоделирование: NT-proBNP (high = worse), CK (мышечное повреждение)
      // Проход 168: ключ — `NT_PROBNP`, как в складе и каталоге. `BNP` — другой
      // анализ со своей нормой (100 пг/мл) и без лестницы ступеней; судить его
      // порогами NT-proBNP нельзя.
      const ntProbnpMi = labMi(ntProbnp, NT_PROBNP_STEPS);
      const ckMi = labMi(ck,[200,500,1000]);
      const vals = [ntProbnpMi,ckMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'cv2': { // дислипидемия: LDL, HDL(inv), TG, TC
      const ldlMi = labMi(ldl,[2.6,3.4,4.9]);
      const hdlMi = labMiInv(hdl,[1.5,1.0,0.8]);
      const tgMi = labMi(tg,[1.7,2.3,5.6]);
      const tcMi = labMi(tc,[5.0,6.2,7.5]);
      // Берём худший
      const vals = [ldlMi,hdlMi,tgMi,tcMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'cv3': { // задержка Na/H₂O: натрий
      const naMi = labMi(na,[145,148,155]);
      if (naMi !== undefined) labResult = naMi;
      break;
    }
    case'cv4': { // протромботический: HCT, D-dimer, Fibrinogen, Platelets
      // Ступени HCT — из `HCT_STEPS` (проход 126): здесь стояли литералы
      // [48,51,54] / [44,48,52], то есть третья копия ряда в том же файле.
      const hctMi = labMi(hct, HCT_STEPS[fem ? 'female' : 'male']);
      const dMi = labMi(dDimer,[0.5,1.0,2.0]);
      const fibMi = labMi(fib,[4.0,5.0,6.0]);
      const pltMi = labMi(plt,[400,500,600]);
      const vals = [hctMi,dMi,fibMi,pltMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'cv5': { // аритмогенный: K (low), HCT (high = hyperviscosity)
      const kMi = labMiInv(k,[3.5,3.0,2.5]);
      // Ступени HCT — из `HCT_STEPS` (♂ 51/54/58, ♀ 48/52/56): раньше здесь жили
      // литералы [50,54,58] / [46,50,54], на 1–2 п.п. ниже клинического порога.
      const hctMi = labMi(hct, HCT_STEPS[fem ? 'female' : 'male']);
      const vals = [kMi,hctMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    // ── Печень ──
    case'liv1': { // гепатоцеллюлярная: ALT, AST — ВГН + ступени 2×/3× (`LFT_STAGE_ULN`)
      // Мужская третья ступень была 200 (5×ВГН), женская — 93 (3×ВГН): у одного и
      // того же симптома две шкалы (проход 57 свёл их в `LFT_STAGE_ULN`; здесь
      // оставался литерал). Теперь у обоих полов 1×/2×/3× своей ВГН.
      const lftSex = fem ? 'female' : 'male';
      const altMi = labMi(alt,[LFT_ULN.ALT[lftSex], LFT_STAGE_ULN.reduce[lftSex], LFT_STAGE_ULN.stopOral[lftSex]]);
      const astMi = labMi(ast,[LFT_ULN.AST[lftSex], LFT_STAGE_ULN.reduce[lftSex], LFT_STAGE_ULN.stopOral[lftSex]]);
      const vals = [altMi,astMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'liv2': { // холестаз: GGT, Bilirubin — ВГН + 2×/3× (`GGT_STAGE_ULN`)
      // Было ♂ [55,110,220] (1×/2×/4×ВГН) и ♀ [32,48,96] (1.03×/1.5×/3×) — одна
      // «печёночная» шкала считалась двумя способами, женская ВГН — 32 вместо 31.
      const ggtCut = fem ? GGT_ULN.female : GGT_ULN.male;
      const ggtMi = labMi(ggt,[ggtCut, GGT_STAGE_ULN.double[fem ? 'female' : 'male'], GGT_STAGE_ULN.triple[fem ? 'female' : 'male']]);
      const bilMi = labMi(bil,[BILIRUBIN_FLAG_STEPS.mild, BILIRUBIN_FLAG_STEPS.moderate, BILIRUBIN_FLAG_STEPS.severe]);
      const vals = [ggtMi,bilMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'liv3': { // пренеопластический: соотношение АСТ/АЛТ (ГГТ в балл не входит)
      if (alt !== undefined && ast !== undefined) {
        const ratio = ast / alt;
        if (ratio > 2) labResult = 3;
        else if (ratio > 1.5) labResult = 2;
        else if (ratio > 1) labResult = 1;
        else labResult = 0;
      }
      break;
    }
    // ── Почки ──
    case'ren1': { // гемодинамическое: eGFR, creatinine, urea, uric acid
      // ВГН креатинина — из резолвера (♂ 110 / ♀ 97); мужская первая ступень
      // стояла на 90 (ниже своей ВГН) — норма читалась как отклонение.
      const egfrMi = labMiInv(egfr,[90,60,30]);
      const crMi = labMi(creat, fem ? CREATININE_STEPS.female : CREATININE_STEPS.male);
      const ureaMi = labMi(urea,[8,12,20]);
      // ВГН мочевой кислоты — из резолвера (♂ 420 / ♀ 350), ступени `UA_STAGE_ULN`
      // (♀ 350/400/450): 380 у женщины — ступень внимания, а не норма (проход 77).
      const uricMi = labMi(uric,fem?UA_STAGE_ULN.female:UA_STAGE_ULN.male);
      const vals = [egfrMi,crMi,ureaMi,uricMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'ren2': { // гиперфильтрация: eGFR > 120 (early hyperfiltration)
      if (egfr !== undefined) {
        if (egfr > 130) labResult = 2;
        else if (egfr > 120) labResult = 1;
        else labResult = 0;
      }
      break;
    }
    case'ren3': { // протеинурия: UACR (мг/г) и белок мочи (г/л)
      // Проход 130: белок мочи раньше приезжал сюда как UACR — 3 г/л
      // (нефротический ряд) читались как «3 мг/г» и не давали вклада.
      // Ступени белка — `PROTEINURIA_STEPS` (ВГН 0.15 · 0.5 · 1.0 г/л).
      const uacrMi = labMi(uacr,[30,300,1000]);
      const proteinMi = labMi(proteinUrine,PROTEINURIA_STEPS);
      const vals = [uacrMi,proteinMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'ren4': { // водно-электролитный: K, Na, Mg, Ca
      const kMi = labMiInv(k,[3.5,3.0,2.5]);
      const naMi = labMiInv(na,[135,130,125]);
      const mgMi = labMiInv(mg,MG_DEFICIT_STEPS);
      const caMi = labMiInv(ca,[2.2,2.0,1.75]);
      const vals = [kMi,naMi,mgMi,caMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    // ── ЦНС ──
    case'cns1': { // нейромедиаторная: Prolactin (↑ = дофамин ↓)
      // Женский ряд — `PRL_STEPS.female` (800/1500 мМЕ/л = 37.7/70.8 нг/мл, проход 126).
      const prlMi = labMi(prl, fem ? PRL_STEPS.female : PRL_STEPS.male);
      if (prlMi !== undefined) labResult = prlMi;
      break;
    }
    case'cns2': { // окислительный стресс: CRP, Homocysteine, IL-6, TNF-alpha, Ferritin
      const crpMi = labMi(crp,[5,10,20]);
      const homocMi = labMi(homoc,[15,20,30]);
      const il6Mi = labMi(il6,[2,5,10]);
      const tnfaMi = labMi(tnfa,[3,5,10]);
      const ferMi = labMi(ferritin, fem ? FERRITIN_STEPS.female : FERRITIN_STEPS.male);
      const vals = [crpMi,homocMi,il6Mi,tnfaMi,ferMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'cns3': { // апоптоз: нет прямого маркера, используем Homocysteine как суррогат
      const homocMi = labMi(homoc,[15,20,30]);
      if (homocMi !== undefined) labResult = homocMi;
      break;
    }
    case'cns4': { // нейроэндокринная: TSH (high=hypothyroid), Cortisol (high=stress), T3(low), T4(low), DHEA-S(low)
      const tshMi = labMi(tsh,[4.0,6.0,10.0]);
      const cortMi = labMi(cortisol,[690,900,1380]);
      const t3Mi = labMiInv(t3,[4.5,3.5,2.5]);
      const t4Mi = labMiInv(t4,[12,9,6]);
      const dheasMi = labMiInv(dheas,[100,50,20]);
      const vals = [tshMi,cortMi,t3Mi,t4Mi,dheasMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'cns5': { // нейроглюкопения: Glucose
      const gluMi = labMiInv(glu,[3.9,3.3,2.8]);
      if (gluMi !== undefined) labResult = gluMi;
      break;
    }
    case'cns6': { // внутричерепная гипертензия: нет прямого маркера
      break;
    }
    // ── Репродуктивная ──
    case'rep1': { // супрессия GnRH/LH/FSH: LH, FSH
      const lhMi = labMiInv(lh,[2.0,1.0,0.5]);
      const fshMi = labMiInv(fsh,[2.0,1.0,0.5]);
      const vals = [lhMi,fshMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'rep2': { // ↓ интратестикулярного T: TT (низкий=плохо), FT (низкий=плохо), SHBG (высокий=↓free T)
      // Женщины: TT ВЫСОКИЙ = вирилизация (прямая шкала 2.5/4/6), FT высокая = вирилизация (10/15/25),
      // SHBG высокие физиологичны до 100 (пороги выше).
      const ttMi = fem ? labMi(tt,[2.5,4,6]) : labMiInv(tt,[12,8,4]);
      // FT — в пг/мл (проход 125): ряд [250,150,50] был в пмоль/л, и нормальные
      // 15 пг/мл получали m=3. Канон и ряд — `FT_STEPS` в резолвере норм.
      const ftMi = fem ? labMi(ft, FT_STEPS.female) : labMiInv(ft, FT_STEPS.male);
      const shbgMi = labMi(shbg,fem?[100,150,200]:[60,80,100]);
      const vals = [ttMi,ftMi,shbgMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'rep3': { // сперматогенез: FSH (low=suppressed), Inhibin B (не измеряем)
      const fshMi = labMiInv(fsh,[2.0,1.0,0.5]);
      if (fshMi !== undefined) labResult = fshMi;
      break;
    }
    case'rep4': { // эстрогенный сдвиг: E2 (нормализовано в pg/mL)
      // Женский ряд — из канона FEMALE_HORMONE_ULN.E2 (`FEMALE_E2_STEPS` 400/800):
      // нормальная лютеиновая E2 300 pg/mL больше не даёт m2. Мужская тройка — из
      // резолвера норм (`E2_MALE_BAND.steps`, проход 187), а не второй ряд 55/80.
      const e2Mi = fem ? labMi(e2, FEMALE_E2_STEPS) : labMi(e2, E2_MALE_BAND.steps);
      if (e2Mi !== undefined) labResult = e2Mi;
      break;
    }
    case'rep5': { // постцикловая супрессия: LH+TT combined
      const lhMi = labMiInv(lh,[2.0,1.0,0.5]);
      const ttMi = fem ? labMi(tt,[2.5,4,6]) : labMiInv(tt,[12,8,4]);
      const vals = [lhMi,ttMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    // ── Гематолого-метаболический ──
    case'hem1': { // эритроцитоз: HCT, Hemoglobin, RBC, WBC
      // Ступени — из резолвера (проход 126): литералы [170,180,190] и [5.5,6.0,6.5]
      // держали «эритроцитоз» ниже ВГН (RBC 5.5 при норме 5.8) и расходились с
      // каталогом «Анализы» (там уже 5.8/6.2/6.6).
      // Проход 195: ретикулоцитов в этой лестнице нет — усиленный эритропоэз не
      // эритроцитоз (см. блок «мёртвых чтений» в начале функции).
      const hemSex = fem ? 'female' : 'male';
      const hctMi = labMi(hct, HCT_STEPS[hemSex]);
      const hgbMi = labMi(hgb, HGB_STEPS[hemSex]);
      const rbcMi = labMi(rbcVal, RBC_STEPS[hemSex]);
      const wbcMi = labMi(wbc,[11,13,15]);
      const vals = [hctMi,hgbMi,rbcMi,wbcMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'hem2': { // инсулинорезистентность: Glucose, HOMA
      const gluMi = labMi(glu,[5.6,6.1,7.0]);
      const homaMi = labMi(homa,[2.0,3.0,5.0]);
      const vals = [gluMi,homaMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
    case'hem3': { // гипогликемия: Glucose (low = bad)
      const gluMi = labMiInv(glu,[3.9,3.3,2.8]);
      if (gluMi !== undefined) labResult = gluMi;
      break;
    }
    case'hem4': { // гипокалиемия: K (low = bad)
      const kMi = labMiInv(k,[3.5,3.0,2.5]);
      if (kMi !== undefined) labResult = kMi;
      break;
    }
    case'hem5': { // водно-электролитный сдвиг: K, Na, Mg, Ca
      const kMi = labMiInv(k,[3.5,3.0,2.5]);
      const naMi = labMiInv(na,[135,130,125]);
      const mgMi = labMiInv(mg,MG_DEFICIT_STEPS);
      const caMi = labMiInv(ca,[2.2,2.0,1.75]);
      const vals = [kMi,naMi,mgMi,caMi].filter(v=>v!==undefined) as number[];
      if (vals.length > 0) labResult = Math.max(...vals);
      break;
    }
  }

  return labResult;
}

/** Экспортируется для гардов: вклад анализа проверяется напрямую, а не через весь расчёт. */
export function getMiFromLab(mechId:string,rawLabValues:Record<string,number>,doseFactor?:number,mechWeight?:number,rawDose?:number,sex?:'male'|'female'):number{
  // Базовые defaults — единый источник M_I_BASE_DEFAULTS (модуль-левел, см. выше)
  const mult = doseFactor && doseFactor > 1.0 ? Math.min(1.5, doseFactor) : 1.0;
  const raw = M_I_BASE_DEFAULTS[mechId] ?? 0;
  // Дозозависимость эритроцитоза: при дозе ≤200 мг/нед (TRT-диапазон)
  // клинически значимая полицитемия редка (Endocrine Society 2018:
  // HCT>52% в основном при супрафизиологических дозах) — гарантированный
  // минимум m_i=1 вместо 2; без анализов индекс не «страшный».
  const hem1Base = mechId==='hem1' && rawDose !== undefined && rawDose <= 200 ? 1 : raw;
  const defaults = Math.min(3, Math.round(hem1Base * mult));

  // Лестницы ступеней — `getMiLabStep` (одно место, проход 194).
  const labResult = getMiLabStep(mechId, rawLabValues, sex);

  // Лабораторное значение имеет приоритет, но не ниже минимума от doseFactor
  if (labResult !== undefined) {
    return Math.max(labResult, defaults > 0 ? 1 : 0);
  }

  // Если механизм целевой для препарата (weight>0) — минимум m_i=1
  const result = Math.max(defaults, (mechWeight && mechWeight > 0) ? 1 : 0);
  return Math.min(3, result);
}

// ── PK-модель: накопление и распад препарата ──
// halfLifeWeeks — период полувыведения в неделях (из DRUG_DB или эвристика)
// Накопление: A(t) = 1 - e^(-k_acc × t) — стационар за ~5半life
// Распад:     A(t) = e^(-k_dec × (t - endWeek)) — затухание после отмены
// k = ln(2) / halfLife  ≈ 0.693 / halfLife
function getHalfLifeWeeks(drugName: string, form: string): number {
  const entry = DRUG_DB[drugName.toLowerCase()] || DRUG_DB[drugName];
  if (entry?.pk?.halfLifeHours) {
    return Math.max(0.5, entry.pk.halfLifeHours / 168); // 168ч = 1 неделя
  }
  // Эвристика по форме/классу
  if (form === 'oral') return 0.5;   // оралы — быстрые
  if (entry?.class === 'gh') return 1.0;
  if (entry?.class === 'insulin') return 0.3;
  // Инъекционные ААС: по эфиру
  const n = drugName.toLowerCase();
  if (n.includes('prop') || n.includes('acet')) return 1.0;
  if (n.includes('phen')) return 1.5;
  if (n.includes('enan') || n.includes('cyp')) return 2.0;
  if (n.includes('deca') || n.includes('nand')) return 2.5;
  if (n.includes('undec')) return 3.0;
  return 2.0; // дефолт для инъекций
}

// Концентрация препарата на неделе W (0..1)
// startWeek, endWeek — 1-indexed недели действия
// weeksAfter — сколько недель прошло после endWeek (для распада)
function getDrugConcentration(week: number, startWeek: number, endWeek: number, halfLifeWeeks: number): number {
  if (week < startWeek) return 0; // ещё не начал
  const k = 0.693 / halfLifeWeeks;
  if (week <= endWeek) {
    // Накопление: A = 1 - e^(-k×(week-startWeek+1))
    return 1 - Math.exp(-k * (week - startWeek + 1));
  }
  // Распад идёт от концентрации, реально достигнутой к концу приёма, а не от 1.0:
  // иначе после отмены короткого курса концентрация/риск скакали вверх.
  const activeWeeks = Math.max(1, endWeek - startWeek + 1);
  const endConc = 1 - Math.exp(-k * activeWeeks);
  return endConc * Math.exp(-k * (week - endWeek));
}

// ── Понедельная динамика риска ──
export interface TimelineWeekResult {
  week: number;
  activeDrugs: string[];     // имена активных препаратов
  drugConcentrations: Record<string, number>; // имя → 0..1
  organPercents: Record<string, number>;      // sysId → rawPercent
  organAfterPercents: Record<string, number>; // sysId → afterPercent
  overallRaw: number;
  overallAfter: number;
}

export function calculateTzSpecRiskTimeline(input: TzSpecInput, totalWeeks?: number): TimelineWeekResult[] {
  const drugEntries = input.drugs && input.drugs.length > 0 ? input.drugs
    : [{ drugClass: input.drugClass, drugName: input.drugName, dose: input.dose, form: input.form }];

  // Определяем общую длительность курса
  let maxEnd = input.duration || 12;
  for (const d of drugEntries) {
    const sw = d.startWeek || 1;
    const ew = d.endWeek || input.duration || 12;
    // Добавляем 3 полувыведения для распада (до ~12% остатка)
    const hl = getHalfLifeWeeks(d.drugName, d.form);
    const decayWeeks = Math.ceil(hl * 3);
    maxEnd = Math.max(maxEnd, ew + decayWeeks);
  }
  if (totalWeeks) maxEnd = Math.max(maxEnd, totalWeeks);

  const results: TimelineWeekResult[] = [];
  for (let w = 1; w <= maxEnd; w++) {
    // Фильтруем активные препараты (концентрация > 0.02)
    const activeDrugs: DrugInput[] = [];
    const concentrations: Record<string, number> = {};
    for (const d of drugEntries) {
      const sw = d.startWeek || 1;
      const ew = d.endWeek || input.duration || 12;
      const hl = getHalfLifeWeeks(d.drugName, d.form);
      const conc = getDrugConcentration(w, sw, ew, hl);
      if (conc > 0.02) {
        activeDrugs.push(d);
        concentrations[d.drugName] = Math.round(conc * 100) / 100;
      }
    }

    // Считаем риск для этой недели с активными препаратами
    if (activeDrugs.length === 0) {
      // Даже без активных препаратов неделя не обязана быть нулевой: якорные
      // lab-floors (eGFR, АЛТ, HCT…) действуют независимо от таргетов препаратов.
      const baseline = calculateTzSpecRisk({
        ...input,
        duration: 1,
        combinations: 1,
        drugs: [{ drugClass: input.drugClass, drugName: '__no_active_drug__', dose: 0, form: input.form }],
      });
      const organPercents: Record<string, number> = {};
      const organAfterPercents: Record<string, number> = {};
      for (const o of baseline.organs) {
        organPercents[o.id] = o.rawPercent;
        organAfterPercents[o.id] = o.afterPercent;
      }
      const beforeVals = Object.values(organPercents);
      const afterVals = Object.values(organAfterPercents);
      results.push({
        week: w,
        activeDrugs: [],
        drugConcentrations: {},
        organPercents,
        organAfterPercents,
        overallRaw: beforeVals.length ? Math.round(beforeVals.reduce((a, b) => a + b, 0) / beforeVals.length) : 0,
        overallAfter: afterVals.length ? Math.round(afterVals.reduce((a, b) => a + b, 0) / afterVals.length) : 0,
      });
      continue;
    }

    // Длительность для этой недели = сколько недель препарат уже принимается
    const effectiveDuration = Math.min(input.duration, w);
    // Комбинация: только препараты с conc > 0.5 (полноценные партнёры)
    const fullComboCount = activeDrugs.filter(d => (concentrations[d.drugName] || 1) > 0.5).length;
    // Передаём concFactor и effDuration per-drug
    const weekInput: TzSpecInput = {
      ...input,
      duration: effectiveDuration,
      combinations: Math.max(1, fullComboCount),
      drugs: activeDrugs.map(d => {
        const sw = d.startWeek || 1;
        const ew = d.endWeek || input.duration || 12;
        // В хвосте распада экспозиция не растёт: число недель приёма — длина
        // курса препарата. Раньше `w - start + 1` рос и после отмены, и
        // T поднимал риск вместо того, чтобы дать ему спадать.
        const activeWeeks = Math.max(1, ew - sw + 1);
        const weeksOn = Math.min(activeWeeks, Math.max(1, w - sw + 1));
        return {
          ...d,
          concFactor: concentrations[d.drugName] || 1,
          effDuration: weeksOn,
        };
      }),
    };

    const weekResult = calculateTzSpecRisk(weekInput);

    // Риск уже отмасштабирован per-drug через concFactor — не усредняем
    const organPercents: Record<string, number> = {};
    const organAfterPercents: Record<string, number> = {};
    for (const o of weekResult.organs) {
      organPercents[o.id] = o.rawPercent;
      organAfterPercents[o.id] = o.afterPercent;
    }

    const overallRaw = Object.keys(organPercents).length > 0
      ? Math.round(Object.values(organPercents).reduce((a, b) => a + b, 0) / Object.keys(organPercents).length)
      : 0;
    const overallAfter = Object.keys(organAfterPercents).length > 0
      ? Math.round(Object.values(organAfterPercents).reduce((a, b) => a + b, 0) / Object.keys(organAfterPercents).length)
      : 0;

    results.push({
      week: w,
      activeDrugs: activeDrugs.map(d => d.drugName),
      drugConcentrations: concentrations,
      organPercents,
      organAfterPercents,
      overallRaw,
      overallAfter,
    });
  }
  return results;
}

// ── ГЛАВНАЯ ФУНКЦИЯ РАСЧЁТА ──
export function calculateTzSpecRisk(input: TzSpecInput): TzSpecResult {
  const{duration,combinations,labCoverage,supportSubstances}=input;
  // Проход 169: канон склада один раз на входе — по нему считаются механизмы,
  // floors и «есть ли маркер» (`MECH_LAB_MARKERS`). Старые снапшоты калькулятора
  // с `TC`/`CREAT`/`URIC`/`eGFR` находят свои значения через `canonicalLabValues`.
  const labValues = canonicalLabValues(input.labValues || {});
  const C_i=getCombinationFactor(combinations);
  const U_i=getPenaltyFactor(labCoverage);
  const genetics=input.genetics||{};
  const nutrition=input.nutrition;
  const training=input.training;
  const phaseDoseMultiplier = Number.isFinite(input.phaseDoseMultiplier)
    ? Math.max(0, Math.min(1.25, input.phaseDoseMultiplier as number))
    : 1;

  // Генетические множители: повышают m_i для конкретных механизмов
  const geneticBoost: Record<string, number> = {};
  if (genetics.mthfr === 'c677t') { geneticBoost['cns2'] = 1.3; geneticBoost['cns3'] = 1.2; } // гомоцистеин ↑ → окислительный стресс + апоптоз
  if (genetics.cyp19a1 === 'high') { geneticBoost['rep4'] = 1.3; } // ароматиза ↑ → эстрогенный сдвиг
  if (genetics.srd5a2 === 'hypersensitive') { geneticBoost['rep2'] = 1.15; } // 5α-редуктаза ↑ → DHT сдвиг (связан с репродуктивной)
  if (genetics.ar === 'high') { geneticBoost['rep1'] = 1.2; } // AR чувствительность → супрессия HPTA
  if (genetics.comt === 'slow') { geneticBoost['cns1'] = 1.2; } // COMT медленный → дофамин/катехоламины ↑
  if (genetics.agtr1 === 'high') { geneticBoost['cv3'] = 1.2; } // AGTR1 → задержка Na/H₂O
  if (genetics.nos3 === 'low') { geneticBoost['cv1'] = 1.2; geneticBoost['cv5'] = 1.15; } // NO ↓ → ремоделирование + аритмия
  if (genetics.esr1 === 'high') { geneticBoost['rep4'] = (geneticBoost['rep4']||1)*1.15; } // ESR1 ↑ → эстрогенный

  // Питание: плохое питание → выше риск (множитель 1.0-1.2)
  const nutritionMult = nutrition ? (() => {
    let m = 1.0;
    if (nutrition.proteinPerKg < 1.5) m += 0.05; // мало белка
    if (nutrition.fiberG < 20) m += 0.05;
    if (nutrition.omega3G < 1.0) m += 0.05;
    if (nutrition.sodiumG > 4) m += 0.03; // много соли → ССС
    if (nutrition.potassiumG < 2.5) m += 0.03;
    if (nutrition.waterL < 1.5) m += 0.04;
    return Math.min(1.25, m);
  })() : 1.0;

  // Тренировки: высокий объём → выше риск (множитель 1.0-1.15)
  const trainingMult = training ? (() => {
    let m = 1.0;
    const totalMin = training.weeklyMinutes || 0;
    if (totalMin > 360) m += 0.05;
    if (totalMin > 480) m += 0.05;
    if (training.hasHIIT) m += 0.03;
    if (training.volumeTonnes > 10000) m += 0.02;
    return Math.min(1.20, m);
  })() : 1.0;

  // Определяем список препаратов
  const drugEntries=input.drugs&&input.drugs.length>0?input.drugs
    :[{drugClass:input.drugClass,drugName:input.drugName,dose:input.dose,form:input.form}];

  // Собираем поддержку через ЕДИНЫЙ резолвер (кураторские k/q → явные доработки →
  // производная оценка из каталога). Раньше точный ключ не находился для 67 веществ
  // каталога (NAC/TUDCA/zinc_sup/PHARMA_ANASTROZOLE…) — они молча не покрывали риск.
  const supportLookup=new Map<string,Array<{organId:string;mechId:string;k:number;q:'A'|'B'|'C'}>>();
  const unmappedSupport:string[]=[];
  // Вещества, покрытие которых выведено из каталога (не кураторская запись):
  // k/q оттуда правдоподобны, но не доказаны — отдаём наружу для UI.
  const derivedSupport:string[]=[];
  for(const subId of supportSubstances){
    // ВАЖНО: getSupportMechs возвращает [] (пустой массив — ИСТИНА в JS), поэтому
    // `getSupportMechs(x) || PROCEDURE_DB[x]` никогда не доходил до процедур
    // (плазмаферез/эритроцитаферез теряли мех-покрытие). Проверяем длину.
    const mechs=getSupportMechs(subId);
    const proc=PROCEDURE_DB[canonSupportId(subId)]||PROCEDURE_DB[subId];
    const entries=mechs.length>0?mechs:(proc||[]);
    if(entries&&entries.length>0)supportLookup.set(subId,entries);
    else if(!proc)unmappedSupport.push(subId);
    if(mechs.some(e=>e.source===DERIVED_SOURCE))derivedSupport.push(subId);
  }

  // Препараты без записи в DRUG_DB дают 0 вклада во ВСЕ механизмы.
  // Это нельзя показывать как «риск 0 / покрытие 100%» — собираем список
  // и отдаём наружу для честного статуса («не рассчитано»).
  const unmodeledDrugs:string[]=[];
  for(const drug of drugEntries){
    const key=resolvePedAlias(drug.drugName);
    const entry=DRUG_DB[key]||DRUG_DB[String(drug.drugName||'').toLowerCase()];
    if(!entry||!entry.mechanismWeights||Object.keys(entry.mechanismWeights).length===0){
      unmodeledDrugs.push(drug.drugName);
    }
  }


  const organResults:TzSpecOrganResult[]=[];

  for(const sys of SYSTEMS){
    const mechResults:TzSpecMechanismResult[]=[];
    let totalBefore=0,totalAfter=0;

    for(const mech of sys.mechanisms){
      let mechRaw=0,mechAfter=0;let bestQ='';
      // Реальные m_i и E механизма (а не обратная развёртка из суммы баллов):
      // показываем значения препарата с максимальным вкладом в механизм.
      let bestContrib=-1,bestMi=0,bestE=0;
      const C_mech=mech.requiresC?C_i:1.0;

      // Суммируем вклад КАЖДОГО препарата в этот механизм
      for(const drug of drugEntries){
        const drugKey=resolvePedAlias(drug.drugName);
        const drugEntry=DRUG_DB[drugKey]||DRUG_DB[drug.drugName.toLowerCase()]||DRUG_DB[drug.drugName];
        const mechWeight=drugEntry?.mechanismWeights?.[mech.id]||0;
        if(mechWeight===0) continue; // Drug doesn't target this mechanism — skip
        const D_i=getDoseFactor(drug.dose,drug.drugClass)*(drugEntry?.doseModifier||1.0)*phaseDoseMultiplier;
        // Per-drug duration (timeline: drug B started week 6, now week 8 → 2 weeks, not 8).
        // Хвост без endWeek идёт до конца курса (`input.duration`), а не до 12 нед.
        // из `drugActiveWeeks`; явный endWeek обрезается длительностью курса — как
        // `Math.min(input.duration, w)` в таймлайне на последней неделе курса.
        const courseWeeks = duration || 12;
        const sw = Number.isFinite(Number(drug.startWeek)) && Number(drug.startWeek) >= 1
          ? Math.floor(Number(drug.startWeek)) : 1;
        const ewRaw = Number.isFinite(Number(drug.endWeek)) && Number(drug.endWeek) > 0
          ? Math.floor(Number(drug.endWeek)) : courseWeeks;
        const ew = Math.min(ewRaw, courseWeeks);
        const drugDuration =
          drug.effDuration ??
          (drug.startWeek !== undefined || drug.endWeek !== undefined
            ? Math.max(1, ew - sw + 1)
            : duration);
        const T_drug=getDurationFactor(drugDuration);
        const m_i=getMiFromLab(mech.id,labValues,D_i,mechWeight,drug.dose,input.sex);
        // Генетический множитель для этого механизма
        const gMult = geneticBoost[mech.id] || 1.0;
        const m_i_adj = m_i * gMult * nutritionMult * trainingMult;
        const F_mech=mech.requiresF?getFormFactor(drug.form,sys.id):1.0;
        // ТЗ п.10.5: rep5 = w × m × T (без D)
        const D_eff=mech.requiresD?D_i:1.0;
        const E_i=D_eff*T_drug*F_mech*C_mech;
        // mechWeight/4 scales drug contribution: weight=4→1.0, weight=2→0.5, weight=1→0.25
        // concFactor scales per-drug contribution (timeline: drug decaying → lower risk)
        const concMult = drug.concFactor ?? 1.0;
        const contrib = mech.weight*(mechWeight/4)*m_i_adj*E_i*concMult;
        mechRaw += contrib;
        if(contrib>bestContrib){bestContrib=contrib;bestMi=m_i;bestE=E_i*concMult;}
      }

      // Штраф за отсутствие анализов
      mechRaw*=U_i;

      // Π(1 - k*_ij) — поддержка применяется к сумме
      // Кап: минимум 0.30 (не более 70% снижения риска) — ТЗ правило
      let productK=1.0;let maxK=0;
      for(const[,entries]of supportLookup){
        for(const entry of entries){
          if(entry.organId===sys.id&&entry.mechId===mech.id){
            const qVal=Q_MAP[entry.q]||0.7;
            productK*=(1-entry.k*qVal);
            if(entry.k>maxK){maxK=entry.k;bestQ=entry.q;}
          }
        }
      }
      // ── Синергии поддержки (калиброванные групповые эффекты) ──
      // База курса: гидратация + кардио + электролиты → плазменная/реологическая
      // синергия (гемодилюция + эндотелий работают вместе сильнее, чем по отдельности).
      const hasPlasmaTrio=['hydration','cardio_aerobic','electrolyte_balance'].every(s=>supportLookup.has(s));
      if(hasPlasmaTrio&&(mech.id==='hem1'||mech.id==='cv4'||mech.id==='cv3')) productK*=0.90;
      // Фибринолитическое трио: натто+серра+бромелайн → 3 пути фибринолиза,
      // дополнительное снижение тромботического/реологического риска.
      // hem1 (эритроцитоз) включён: гипервязкость — ключевое последствие
      // эритроцитоза, фибринолитики снижают вязкость/фибриноген плазмы
      // (паритет с tz-bridge-boosters: «2 меха ТЗ: эритроцитоз + тромбоз»).
      const hasFibrinoTrio=['nattokinase','serrapeptase','bromelain'].every(s=>supportLookup.has(s));
      if(hasFibrinoTrio&&(mech.id==='hem2'||mech.id==='cv4'||mech.id==='hem1')) productK*=0.90;
      productK=Math.max(0.30,productK);
      mechAfter=mechRaw*productK;

      totalBefore+=mechRaw;totalAfter+=mechAfter;
      const mechId=mech.id;
      mechResults.push({
        id:mechId,name:TZ_MECH_LABELS[mechId]||mechId,weight:mech.weight,
        m_i:Math.max(0,Math.min(3,Math.round(bestMi))),
        E_i:Math.round(bestE*100)/100,raw:Math.round(mechRaw*10)/10,
        afterSupport:Math.round(mechAfter*10)/10,
        k_used:Math.round((1-productK)*100),q_label:bestQ,
        rawPercent:sys.maxRaw>0?Math.min(100,Math.round((mechRaw/sys.maxRaw)*100)):0,
        afterPercent:sys.maxRaw>0?Math.min(100,Math.round((mechAfter/sys.maxRaw)*100)):0,
      });
    }

    // ── Агрегация системы: евклидова норма (RSS), НЕ сумма ──
    // Механизмы — компоненты повреждения одного органа (баллы тяжести,
    // не вероятности). 7%+7%+7% → 12.1%, а не 21%; 50%+50% → 70.7%.
    applyMechanismSynergies(mechResults);
    const rawPercent=rssPct(mechResults.map(m=>m.rawPercent));
    const afterPercent=rssPct(mechResults.map(m=>m.afterPercent));
    const k_protect=rawPercent>0?Math.round(((rawPercent-afterPercent)/rawPercent)*100):0;

    // Per-system верификация: доля механизмов с релевантными маркерами
    const verification=mechResults.length>0
      ? mechResults.reduce((s,m)=>s+(MECH_LAB_MARKERS[m.id]?.some(mk=>labValues[mk]!==undefined)?1:0),0)/mechResults.length
      : 0;

    organResults.push({
      id:sys.id,name:sys.name,icon:sys.icon,
      rawScore:Math.round(totalBefore*10)/10,rawPercent,
      afterScore:Math.round(totalAfter*10)/10,afterPercent,
      maxRaw:sys.maxRaw,
      category:afterPercent<25?'low':afterPercent<50?'moderate':afterPercent<75?'high':'very_high',
      mechanisms:mechResults,k_protect,
      verification,floors:[],
    });
  }

  // ── Якорные floors: лабораторные пороги из руководств ──
  // Поднимают риск системы до нижней границы категории независимо от таргетов.
  // Процедуры (эритроцитаферез/флеботомия) МЕНЯЮТ состояние (HCT падает),
  // поэтому для hematologic они пробивают якорь на afterPercent:
  // «до процедуры — high, после — ниже».
  const floors=clinicalFloorsForLabs(labValues,input.sex);
  const hasBloodProcedure=supportLookup.has('erythrocytapheresis')||supportLookup.has('phlebotomy');
  for(const f of floors){
    const organ=organResults.find(o=>o.id===f.organId);
    if(!organ)continue;
    organ.floors.push(f);
    if(organ.rawPercent<f.level)organ.rawPercent=f.level;
    const floorAfter=(f.organId==='hematologic'&&hasBloodProcedure)?0:f.level;
    if(organ.afterPercent<floorAfter)organ.afterPercent=floorAfter;
    organ.category=organ.afterPercent<25?'low':organ.afterPercent<50?'moderate':organ.afterPercent<75?'high':'very_high';
    organ.k_protect=organ.rawPercent>0?Math.round(((organ.rawPercent-organ.afterPercent)/organ.rawPercent)*100):0;
  }

  // ── Общий индекс = среднее по системам ──
  // Внутри системы — RSS механизмов (баллы тяжести, не вероятности);
  // между системами — усреднение (как было изначально). Max/union по органам
  // не используются: органы коррелированы одним препаратом.
  const n=organResults.length||1;
  const overallRaw=Math.round(organResults.reduce((s,o)=>s+o.rawPercent,0)/n);
  const overallAfter=Math.round(organResults.reduce((s,o)=>s+o.afterPercent,0)/n);
  const overallK=overallRaw>0?Math.round(((overallRaw-overallAfter)/overallRaw)*100):0;
  const overallVerification=organResults.length>0
    ? organResults.reduce((s,o)=>s+o.verification,0)/organResults.length
    : 0;

  const overallCatKey=overallAfter<25?'low':overallAfter<50?'moderate':overallAfter<75?'high':'very_high';
  const highOrgans=organResults.filter(o=>o.afterPercent>=50);
  const topOrgan=organResults.reduce((best,o)=>o.afterPercent>best.afterPercent?o:best,organResults[0]);
  const systemsNormal=overallCatKey==='low' && (topOrgan?.afterPercent ?? 0) < 25;
  const suppIDs=[...supportLookup.keys()];
  const drugNames=drugEntries.map(d=>`${d.drugName} ${d.dose}${d.drugClass==='aas'?'мг':''}`).join(' + ');
  const riskStatus: 'ok'|'partial'|'no_data' =
    unmodeledDrugs.length === 0 ? 'ok'
      : unmodeledDrugs.length >= drugEntries.length ? 'no_data'
      : 'partial';
  const explanation=[
    'Модель: механизм-ориентированный интегральный индекс риска (ТЗ).',
    `Курс: ${drugNames}, ${duration} нед.`,
    'Формула механизма: R = w × m × E × U × Π(1−k*) — вклад каждого ПРЕПАРАТА суммируется (Σ).',
    'Агрегация: RSS (евклидова норма) — механизмы комбинируются НЕ суммой (√ΣR²), системы усредняются арифметически.',
    suppIDs.length>0?`Поддержка (${suppIDs.length}): ${suppIDs.join(', ')}.`:'Поддержка не выбрана.',
    systemsNormal
      ?(riskStatus==='no_data'?'Нет данных для оценки систем: препараты не смоделированы.':'Все системы в норме.')
      :highOrgans.length>0
        ?`Наибольший риск: ${highOrgans.map(o=>`${o.icon} ${o.name} (${o.afterPercent}%)`).join(', ')}.`
        :`Наибольший риск: ${topOrgan.icon} ${topOrgan.name} (${topOrgan.afterPercent}%) — умеренная зона.`,
    floors.length>0?`Якорные пороги анализов: ${floors.map(f=>f.label).join('; ')}.`:'',
    riskStatus!=='ok'?`ВНИМАНИЕ: не смоделированы препараты — ${unmodeledDrugs.join(', ')}. Их вклад в риск принят за 0, цифры занижены.`:'',
    unmappedSupport.length>0
      ?`Не учтено в покрытии — поддержка без механизмов ТЗ: ${unmappedSupport.filter(id=>isSupportSubstanceId(id)).join(', ')||'—'}.`
      :'',
    // Сопутствующие препараты (НПВС/ГКС/иммунодепрессанты) отдельной строкой:
    // у них механизмов поддержки нет по определению — это не пробел данных.
    unmappedSupport.some(id=>!isSupportSubstanceId(id))
      ?`Сопутствующие препараты (не поддержка, в покрытии не участвуют): ${unmappedSupport.filter(id=>!isSupportSubstanceId(id)).join(', ')}.`
      :'',
    // Оценочные механизмы (выведены из токенов каталога, q='C', k ≤ 0.12) —
    // называем явно, чтобы процент покрытия не читался как доказанный.
    derivedSupport.length>0?`Оценочно (по механизмам каталога, q='C', k≤0.12 — не доказательная база): ${derivedSupport.join(', ')}.`:'',
    // 26 сен 2026 (E0.7): надбавка за неопределённость РАНЬШЕ применялась к числу
    // (U_i = 1 + 0.25·(1−d_cov)) и была видна только в отладке — пользователь получал
    // завышенный процент без единого слова почему. Теперь она названа своим именем.
    // Это НЕ «наказание за отсутствие анализов»: анализы, наоборот, СНИЖАЮт надбавку,
    // потому что верифицируют механизм. Формулировка именно поэтому говорит про
    // неопределённость оценки, а не про риск.
    labCoverage<1
      ?`Лабораторное покрытие ${Math.round(labCoverage*100)}% → надбавка неопределённости оценки +${Math.round((U_i-1)*100)}% (U=${U_i.toFixed(2)}). Чем меньше подтверждено анализами, тем выше оценка; сдайте анализы — надбавка снизится.`
      :'Лабораторное покрытие 100% — надбавка неопределённости не применяется.',
  ].filter(Boolean).join('\n');

  return{
    organs:organResults,
    overallRaw,overallAfter,
    overallCategory:getCategoryLabel(overallCatKey),
    k_protect_overall:overallK,d_cov:labCoverage,u_i:U_i,
    supportCount:suppIDs.length,explanation,
    overallVerification,
    riskStatus,unmodeledDrugs,unmappedSupport,derivedSupport,
  };
}

// ── ПОДБОР ПОДДЕРЖКИ ПО РИСКУ ──
export function pickSupport(riskResult: TzSpecResult, drugClass: string, form: string, level: string): string[] {
  const ids = new Set<string>();

  // 1. Обязательные
  if (drugClass === 'aas') {
    ids.add('hcg');
    if (form === 'oral') ids.add('anastrozole');
  }

  // 2. Broad coverage — препараты, покрывающие >1 механизма с риском
  const activeMechs = new Set<string>();
  for (const o of riskResult.organs)
    for (const m of o.mechanisms)
      if (m.afterSupport >= (level === 'boost' ? 0 : level === 'max' ? 15 : level === 'medium' ? 30 : 50))
        activeMechs.add(m.id);

  const allDb: Record<string, any[]> = getSupportMechIndex();
  const scored: [string, number][] = [];
  for (const [id, entries] of Object.entries(allDb)) {
    if (ids.has(id)) continue;
    if (!entries.length) continue;
    let count = 0;
    for (const m of riskResult.organs)
      for (const me of m.mechanisms)
        if (activeMechs.has(me.id) && entries.some((e: any) => e.organId === m.id && e.mechId === me.id && e.k > 0))
          count++;
    if (count > 0) scored.push([id, count]);
  }

  // Топ широких
  scored.sort((a, b) => b[1] - a[1]);
  for (const [id] of scored.slice(0, level === 'boost' ? 10 : level === 'max' ? 8 : level === 'medium' ? 5 : 3))
    ids.add(id);

  // 3. Точечное усиление — для самых критических механизмов добавляем best k
  const used = new Set(ids);
  for (const o of riskResult.organs)
    for (const m of o.mechanisms)
      if (activeMechs.has(m.id) && m.afterSupport >= 50) {
        let best: string | null = null;
        let bestK = 0;
        for (const [id, entries] of Object.entries(allDb))
          if (!used.has(id))
            for (const e of entries)
              if (e.organId === o.id && e.mechId === m.id && e.k > bestK) { best = id; bestK = e.k; }
        if (best) { ids.add(best); used.add(best); }
      }

  return [...ids];
}
