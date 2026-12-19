/**
 * arm-waf.engine.ts — WAF-комплаенс 2026 (официальные весовые категории/возраст/взвешивание).
 *
 * Источник: WAF Rules & Regulations (version 2026), waf-armwrestling.com:
 * https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf
 * Разделы 1.3 (весовые классы), 1.4 (взвешивание и мульти-зачёт), 1.5 (возрастные группы),
 * 2.1–2.3 (оборудование). Сетка классов — официальная, включая Para (PID/PIU/PIDH/PIUH/VI/HI/CPD/CPU)
 * и Junior 23. Честно помеченные допущения в карточке старта (simplified/approxNote):
 * женские 60+/70+, а также женские PIDH/CPD (в правилах не выделены), и fallback взрослой
 * сетки для не указанных в правилах Junior 23 Para-категорий. Левая и правая руки — отдельные зачёты.
 *
 * Чистый модуль без импортов (изолирован). Все веса в кг.
 */

export type WafSex = 'male' | 'female';
export type WafArm = 'left' | 'right' | 'both';
export type WafAgeGroup =
  | 'subjunior' // 14-15
  | 'junior' // 16-18
  | 'youth23' // 19-23
  | 'senior'
  | 'master40' // 40-49
  | 'grandmaster50' // 50-59
  | 'sgrandmaster60' // 60-69
  | 'ssgrandmaster70'; // 70+

export type WafParaClass = 'none' | 'PID' | 'PIU' | 'PIDH' | 'PIUH' | 'VI' | 'HI' | 'CPD' | 'CPU';

/** Человекочитаемые названия возрастных групп WAF (официальные имена категорий). */
export const WAF_AGE_GROUP_RU: Record<WafAgeGroup, string> = {
  subjunior: 'Sub-Junior (14–15)',
  junior: 'Junior (16–18)',
  youth23: 'Youth 23 (19–23)',
  senior: 'Senior',
  master40: 'Master 40+',
  grandmaster50: 'Grand Master 50+',
  sgrandmaster60: 'Senior Grand Master 60+',
  ssgrandmaster70: 'Super Senior Grand Master 70+',
};

export interface WafClassInfo {
  label: string; // '85' | '+110' | '70+' | 'Open'
  ceilingKg: number; // верхняя граница (Infinity для открытой)
  deltaKg: number; // ceiling - bw (может быть отрицательным = перевес)
  fits: boolean; // deltaKg >= 0
}

export const WAF_RULES_2026_SOURCE = {
  id: 'waf-2026',
  title: 'WAF Rules & Regulations (version 2026)',
  url: 'https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf',
  sections: ['1.2', '1.3', '1.4', '1.5', '2.1-2.3', '2.13', '4.1.4', '4.1.4.1', '5.3.2', '5.3.4', '5.3.6'],
  verifiedAt: '2026-12-19',
} as const;

/** 1.4.2: взвешивание не ранее чем за 24–30 часов до первого дня соревнований. */
export const WAF_WEIGH_IN_WINDOW_HOURS = { min: 24, max: 30 };

export const WAF_DEFAULT_BODY_WEIGHT_KG = 80;

/** Валидный ли вес для WAF-сетки: конечное число в диапазоне 25–250 кг (включительно). */
function isWafBodyWeightInRange(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 25 && value <= 250;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) && n >= 25 && n <= 250;
  }
  return false;
}

/** Нормализация веса для WAF-расчётов: валидный 25–250 кг как есть, иначе честный дефолт 80 кг. */
export function wafNormalizeBodyWeightKg(value: unknown): number {
  return isWafBodyWeightInRange(value) ? Number(value) : WAF_DEFAULT_BODY_WEIGHT_KG;
}

const OPEN = Number.POSITIVE_INFINITY;

interface WafClassGrid {
  classes: Array<number | 'open'>;
  /** Официальная подпись последней (открытой/плюсовой) категории. */
  lastLabel: string;
  simplified: boolean;
  approxNote: string | null;
}

const WOMEN_60_70_NOTE =
  'Женские категории 60+/70+ в правилах WAF 2026 не выделены (указаны только мужские) — показана открытая; уточните у организаторов';

const WOMEN_PIDH_CPD_NOTE =
  'Женские PIDH/CPD в правилах WAF 2026 не выделены (указаны только мужские) — показана открытая; уточните у организаторов';

const WAF_PARA_CLASS_SET = new Set<string>(['none', 'PID', 'PIU', 'PIDH', 'PIUH', 'VI', 'HI', 'CPD', 'CPU']);

/** Неизвестная/неподдерживаемая строка Para → 'none' (никогда не роняем сетку). */
function normalizePara(para: unknown): WafParaClass {
  return typeof para === 'string' && WAF_PARA_CLASS_SET.has(para) ? (para as WafParaClass) : 'none';
}

function junior23FallbackNote(para: WafParaClass): string {
  return `Junior 23 ${para}: отдельная сетка в правилах WAF 2026 не указана — показана взрослая сетка; уточните у организаторов`;
}

function standardGrid(sex: WafSex, ageGroup: WafAgeGroup): WafClassGrid {
  const m = sex === 'male';
  switch (ageGroup) {
    case 'subjunior':
      return {
        classes: m ? [45, 50, 55, 60, 65, 70, 'open'] : [40, 45, 50, 55, 60, 70, 'open'],
        lastLabel: '70+',
        simplified: false,
        approxNote: null,
      };
    case 'junior':
      return {
        classes: m ? [50, 55, 60, 65, 70, 75, 80, 90, 'open'] : [45, 50, 55, 60, 65, 70, 'open'],
        lastLabel: m ? '+90' : '+70',
        simplified: false,
        approxNote: null,
      };
    case 'youth23':
    case 'senior':
      return {
        classes: m ? [55, 60, 65, 70, 75, 80, 85, 90, 100, 110, 'open'] : [50, 55, 60, 65, 70, 80, 90, 'open'],
        lastLabel: m ? '+110' : '+90',
        simplified: false,
        approxNote: null,
      };
    case 'master40':
      return {
        classes: m ? [60, 70, 80, 90, 100, 110, 'open'] : [60, 70, 80, 'open'],
        lastLabel: m ? '+110' : '+80',
        simplified: false,
        approxNote: null,
      };
    case 'grandmaster50':
      return {
        classes: m ? [70, 80, 90, 100, 'open'] : [60, 70, 80, 'open'],
        lastLabel: m ? '+100' : '+80',
        simplified: false,
        approxNote: null,
      };
    case 'sgrandmaster60':
      // Senior Grand Master 60+: в правилах WAF 2026 указаны только мужские категории.
      if (!m) return { classes: ['open'], lastLabel: 'Open', simplified: true, approxNote: WOMEN_60_70_NOTE };
      return { classes: [70, 80, 90, 100, 'open'], lastLabel: '+100', simplified: false, approxNote: null };
    case 'ssgrandmaster70':
      // Senior Super Grand Master 70+ — официально Open (1.3, только мужчины).
      if (!m) return { classes: ['open'], lastLabel: 'Open', simplified: true, approxNote: WOMEN_60_70_NOTE };
      return { classes: ['open'], lastLabel: 'Open', simplified: false, approxNote: null };
  }
}

function paraAdultGrid(sex: WafSex, para: Exclude<WafParaClass, 'none'>): WafClassGrid {
  const m = sex === 'male';
  switch (para) {
    case 'PID':
      return {
        classes: m ? [55, 65, 75, 100, 'open'] : [55, 65, 'open'],
        lastLabel: m ? '+100' : '+65',
        simplified: false,
        approxNote: null,
      };
    case 'PIU':
      return {
        classes: m ? [60, 70, 80, 90, 'open'] : [55, 65, 'open'],
        lastLabel: m ? '+90' : '+65',
        simplified: false,
        approxNote: null,
      };
    case 'PIDH':
      // Женская сетка PIDH в правилах WAF 2026 не выделена (указана только M 80, +80).
      if (!m) return { classes: ['open'], lastLabel: 'Open', simplified: true, approxNote: WOMEN_PIDH_CPD_NOTE };
      return { classes: [80, 'open'], lastLabel: '+80', simplified: false, approxNote: null };
    case 'PIUH':
      return {
        classes: m ? [85, 'open'] : [65, 'open'],
        lastLabel: m ? '+85' : '+65',
        simplified: false,
        approxNote: null,
      };
    case 'VI':
    case 'HI':
      return {
        classes: m ? [60, 70, 80, 90, 100, 'open'] : [60, 70, 'open'],
        lastLabel: m ? '+100' : '+70',
        simplified: false,
        approxNote: null,
      };
    case 'CPD':
      // В правилах WAF 2026 CPD M напечатано «4» категории, но перечислены 3 границы: 55, 65, +65;
      // женская сетка CPD не выделена (указана только мужская).
      if (!m) return { classes: ['open'], lastLabel: 'Open', simplified: true, approxNote: WOMEN_PIDH_CPD_NOTE };
      return { classes: [55, 65, 'open'], lastLabel: '+65', simplified: false, approxNote: null };
    case 'CPU':
      return {
        classes: m ? [60, 70, 80, 'open'] : ['open'],
        lastLabel: m ? '+80' : 'Open',
        simplified: false,
        approxNote: null,
      };
  }
}

function paraJunior23Fallback(sex: WafSex, para: Exclude<WafParaClass, 'none'>): WafClassGrid {
  const adult = paraAdultGrid(sex, para);
  const notes = [junior23FallbackNote(para)];
  if (adult.approxNote) notes.push(adult.approxNote);
  return { classes: adult.classes, lastLabel: adult.lastLabel, simplified: true, approxNote: notes.join('; ') };
}

function paraJunior23Grid(sex: WafSex, para: Exclude<WafParaClass, 'none'>): WafClassGrid {
  const m = sex === 'male';
  switch (para) {
    case 'PID':
      // Junior 23 Boys/Girls — официально Open.
      return { classes: ['open'], lastLabel: 'Open', simplified: false, approxNote: null };
    case 'PIU':
    case 'VI':
    case 'HI':
      return {
        classes: m ? [55, 65, 'open'] : [50, 'open'],
        lastLabel: m ? '+65' : '+50',
        simplified: false,
        approxNote: null,
      };
    case 'PIUH':
      if (m) return { classes: [60, 'open'], lastLabel: '+60', simplified: false, approxNote: null };
      return paraJunior23Fallback(sex, para);
    case 'PIDH':
    case 'CPD':
    case 'CPU':
      return paraJunior23Fallback(sex, para);
  }
}

function gridFor(sex: WafSex, ageGroup: WafAgeGroup, para: WafParaClass = 'none'): WafClassGrid {
  if (para === 'none') return standardGrid(sex, ageGroup);
  if (ageGroup === 'youth23') return paraJunior23Grid(sex, para);
  return paraAdultGrid(sex, para);
}

function classesToInfos(classes: Array<number | 'open'>, bwKg: number, lastLabel = 'Open'): WafClassInfo[] {
  return classes.map((c, index) => {
    if (c === 'open') {
      const label = index === classes.length - 1 ? lastLabel : 'Open';
      return { label, ceilingKg: OPEN, deltaKg: OPEN, fits: true };
    }
    const label = `${c}`;
    const delta = Math.round((c - bwKg) * 10) / 10;
    return { label, ceilingKg: c, deltaKg: delta, fits: delta >= 0 };
  });
}

/**
 * Возрастной зачёт по полным лет (границы WAF).
 * 26.10.2026: <14 честно НЕ зачётная группа (WAF Sub-Junior = 14–15): раньше
 * 12-летнему атлету строилась валидная карточка старта с категорией.
 *
 * Приближение: принимает «полные/календарные годы» как число. Для правила WAF 1.5
 * (возраст по календарному году старта) при известном годе рождения используйте
 * `wafAgeGroupForBirthYear(birthYear, competitionYear)` — она считает age = compYear − birthYear.
 */
export function wafAgeGroupFor(ageYears: number): WafAgeGroup {
  const a = Number.isFinite(ageYears) ? ageYears : 30;
  if (a < 14) return 'subjunior';
  if (a <= 15) return 'subjunior';
  if (a <= 18) return 'junior';
  if (a <= 23) return 'youth23';
  if (a <= 39) return 'senior';
  if (a <= 49) return 'master40';
  if (a <= 59) return 'grandmaster50';
  if (a <= 69) return 'sgrandmaster60';
  return 'ssgrandmaster70';
}

/**
 * Возраст по календарному году WAF 1.5: competitionYear − birthYear
 * (календарный возраст года соревнований; день рождения внутри года не учитывается).
 * Некорректные входы (NaN/Infinity) → null.
 */
export function wafAgeFromBirthYear(birthYear: number, competitionYear: number): number | null {
  if (!Number.isFinite(birthYear) || !Number.isFinite(competitionYear)) return null;
  const age = competitionYear - birthYear;
  return Number.isFinite(age) ? age : null;
}

/**
 * Возрастная группа по календарному году WAF 1.5 (год рождения + год старта).
 * Некорректные входы → безопасный fallback: группа для 30 лет (senior).
 */
export function wafAgeGroupForBirthYear(birthYear: number, competitionYear: number): WafAgeGroup {
  const age = wafAgeFromBirthYear(birthYear, competitionYear);
  return wafAgeGroupFor(age == null ? 30 : age);
}

/** Все весовые категории зачёта (верхние границы; 'open' — последняя открытая/плюсовая). */
export function wafClassesFor(sex: WafSex, ageGroup: WafAgeGroup, para: WafParaClass = 'none'): Array<number | 'open'> {
  return gridFor(sex, ageGroup, normalizePara(para)).classes;
}

/** Текущая весовая для фактического веса (первая подходящая сверху). */
export function wafClassFor(
  bwKg: number,
  sex: WafSex,
  ageGroup: WafAgeGroup,
  para: WafParaClass = 'none',
): WafClassInfo {
  const bw = wafNormalizeBodyWeightKg(bwKg);
  const grid = gridFor(sex, ageGroup, normalizePara(para));
  const infos = classesToInfos(grid.classes, bw, grid.lastLabel);
  return infos.find((i) => i.fits) || infos[infos.length - 1];
}

/** Следующая (более лёгкая) цель при сгонке: ближайший потолок строго ниже текущего веса. */
export function wafCutTargetFor(
  bwKg: number,
  sex: WafSex,
  ageGroup: WafAgeGroup,
  para: WafParaClass = 'none',
): WafClassInfo | null {
  const bw = wafNormalizeBodyWeightKg(bwKg);
  const ceilings = (wafClassesFor(sex, ageGroup, normalizePara(para)).filter((c) => c !== 'open') as number[])
    .slice()
    .sort((a, b) => a - b);
  const below = ceilings.filter((c) => c < bw - 1e-9);
  if (below.length === 0) return null;
  const target = below[below.length - 1];
  return { label: `${target}`, ceilingKg: target, deltaKg: Math.round((target - bw) * 10) / 10, fits: false };
}

/**
 * Правило мульти-зачёта WAF 2026 (1.4.7):
 * Sub-Junior 15 — только свой зачёт; Junior 18 — без Youth 23, Seniors можно;
 * Youth 23 — Seniors можно; Masters 40+/Grand 50+/Senior Grand 60+/Super Senior 70+ —
 * только свой возрастной зачёт или Seniors; Para-атлет — только Para-классы.
 */
export function wafMultiEntryNote(ageGroup: WafAgeGroup, para: WafParaClass = 'none'): string | null {
  if (para !== 'none') return 'Para-атлет: только Para-классы, в able-bodied нельзя.';
  switch (ageGroup) {
    case 'subjunior':
      return 'Sub-Junior 15: только свой зачёт, другие классы недоступны.';
    case 'junior':
      return 'Junior 18: Youth 23 недоступен, Seniors — можно.';
    case 'youth23':
      return 'Youth 23: можно в Seniors.';
    case 'master40':
    case 'grandmaster50':
    case 'sgrandmaster60':
    case 'ssgrandmaster70':
      return 'Masters/Grand Masters/Senior Grand Masters/Super Senior Grand Masters: только свой возрастной зачёт или Seniors.';
    case 'senior':
      return null;
  }
}

export interface WafStartCard {
  sex: WafSex;
  ageYears: number;
  ageGroup: WafAgeGroup;
  bodyWeightKg: number;
  weightClass: WafClassInfo;
  cutTarget: WafClassInfo | null;
  arms: WafArm[];
  entriesCount: number; // 1 или 2 (both = левая+правая отдельно)
  strapNote: string;
  weighInNote: string;
  /** Честная пометка, если исходный вес вне 25–250 кг и нормализован к 80 кг; иначе null. */
  weightNote?: string | null;
  /** 26.10.2026: непусто, если возраст вне зачётных групп WAF (<14). */
  eligibilityNote?: string | null;
  /** Честный флаг: сетка для этого зачёта не выделена в правилах WAF 2026 (женские 60+/70+, PIDH/CPD, fallback Junior 23 Para). */
  simplified?: boolean;
  /** Пометка об упрощении/допущении; null, если официальная сетка применена напрямую. */
  approxNote?: string | null;
  /** 1.4.7: правило мульти-зачёта (в какие ещё классы можно заявиться); null для Senior. */
  multiEntryNote?: string | null;
}

/**
 * Карточка старта: категория + сгонка + руки-зачёты + ремень/взвешивание.
 * strapExpected — ожидается ли борьба в ремнях (судейский ремень при срыве хвата).
 */
export function buildWafStartCard(input: {
  sex?: string;
  ageYears?: number;
  bodyWeightKg?: number;
  arm?: WafArm;
  para?: WafParaClass;
  strapExpected?: boolean;
}): WafStartCard {
  const sex: WafSex = input.sex === 'female' ? 'female' : 'male';
  const ageYears = Number.isFinite(Number(input.ageYears)) ? Number(input.ageYears) : 30;
  const bw = wafNormalizeBodyWeightKg(input.bodyWeightKg);
  // inputSnapshot/импорт может принести строку/мусор вместо number — проверяем
  // фактическое значение, а не только тип интерфейса (TS сужал до never).
  const rawWeight: unknown = input.bodyWeightKg;
  const rawWeightProvided =
    rawWeight !== undefined && rawWeight !== null && !(typeof rawWeight === 'string' && rawWeight.trim() === '');
  const weightNote =
    rawWeightProvided && !isWafBodyWeightInRange(rawWeight)
      ? `Вес ${String(rawWeight)} кг вне допустимого диапазона 25–250 кг — категория рассчитана для ${WAF_DEFAULT_BODY_WEIGHT_KG} кг; укажите фактический вес.`
      : null;
  const arm: WafArm = input.arm === 'left' || input.arm === 'right' ? input.arm : 'both';
  const para: WafParaClass = normalizePara(input.para);
  const ageGroup = wafAgeGroupFor(ageYears);
  const grid = gridFor(sex, ageGroup, para);
  const weightClass = wafClassFor(bw, sex, ageGroup, para);
  const cutTarget = wafCutTargetFor(bw, sex, ageGroup, para);
  const arms: WafArm[] = arm === 'both' ? ['left', 'right'] : [arm];
  const strapNote =
    input.strapExpected === false
      ? 'Ремень не ожидается — хват-упор на containment.'
      : 'Судейский ремень при срыве хвата — добавить strap-сессии (эпик D).';
  // 26.10.2026 было→стало: ветка «Перевес … (план H)» была недостижима — wafClassFor
  // ВСЕГДА возвращает первый подходящий класс (fits=true), поэтому текст про сгонку
  // не показывался никогда. Теперь сгонка считается от ближайшей категории НИЖЕ веса
  // (wafCutTargetFor) и попадает в ту же строку.
  const weighInNote = !Number.isFinite(weightClass.ceilingKg)
    ? `Взвешивание в открытой категории${weightClass.label === 'Open' ? '' : ` (${weightClass.label})`}, без потолка.`
    : weightClass.fits
      ? `Вес до ${weightClass.label} кг, запас ${weightClass.deltaKg.toFixed(1)} кг.${cutTarget ? ` До категории ${cutTarget.label} — сгонка ${Math.abs(cutTarget.deltaKg).toFixed(1)} кг (план H).` : ''}`
      : `Перевес ${Math.abs(weightClass.deltaKg).toFixed(1)} кг до целой категории (план H).`;
  // 26.10.2026: честный флаг «не зачётный возраст» (WAF Sub-Junior = 14–15 лет)
  const eligibilityNote =
    ageYears < 14
      ? '⚠ WAF Sub-Junior — 14–15 лет: до 14 лет зачётной категории нет (тренировка/локальные старры).'
      : null;
  // Честность сетки: официальные классы WAF 2026 (включая Para) применяются напрямую;
  // пометка остаётся только для не выделенных в правилах веток (женские 60+/70+, PIDH/CPD,
  // fallback взрослой сетки для Junior 23 Para, которых нет в правилах).
  const simplified = grid.simplified;
  const approxNote = grid.approxNote;
  const multiEntryNote = wafMultiEntryNote(ageGroup, para);
  return {
    sex,
    ageYears,
    ageGroup,
    bodyWeightKg: bw,
    weightClass,
    cutTarget,
    arms,
    entriesCount: arms.length,
    strapNote,
    weighInNote,
    weightNote,
    eligibilityNote,
    simplified,
    approxNote,
    multiEntryNote,
  };
}

/** Сколько зачётов (рук) у атлета на турнире. */
export function wafEntriesCount(arm: WafArm): number {
  return arm === 'both' ? 2 : 1;
}
