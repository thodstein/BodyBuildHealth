export type RulebookSchemaVersion = 1;
export type RulebookAuthority = 'WAF' | 'Armlifting USA';
export type RulebookScope = 'waf_championships' | 'event_specific_examples';
export type ArmSex = 'male' | 'female';
export type ArmSide = 'left' | 'right';
export type WafAgeGroup =
  | 'sub_junior_15'
  | 'junior_18'
  | 'youth_23'
  | 'senior'
  | 'masters_40_49'
  | 'grand_masters_50_59'
  | 'senior_grand_masters_60_69'
  | 'super_senior_grand_masters_70'
  | 'para_adult'
  | 'para_junior_23';
/**
 * Wave-1 Э1.5: тип ПЕРЕИСПОЛЬЗУЕТСЯ из канона `arm-waf.engine.ts` (type-only, без рантайм-связи),
 * раньше был продублирован тут дословно. Причина: два объявления одного union — это два
 * места, где список Para-классов может разъехаться, а он задаёт и категории 2025, и билдер.
 * Свой экспорт сохранён: `index.ts` реэкспортит его как `RulebookWafParaClass`.
 */
export type { WafParaClass } from './arm-waf.engine';
import type { WafParaClass } from './arm-waf.engine';
export type WafCategoryAgeBand = 'standard' | 'para_adult' | 'para_junior_23';
export type WafParaStyle = 'sit_down' | 'stand_up';

export interface WafWeightClass {
  readonly id: string;
  readonly label: string;
  readonly limitKg: number | null;
  readonly open: boolean;
}

export interface WafAgeRule {
  readonly minYears: number | null;
  readonly maxYears: number | null;
  readonly basis: 'calendar_year' | 'category_label';
}

export interface WafCategoryRule {
  readonly id: string;
  readonly label: string;
  readonly ageGroup: WafAgeGroup;
  readonly ageBand: WafCategoryAgeBand;
  readonly ageRule: WafAgeRule;
  readonly paraClass: WafParaClass;
  readonly style: WafParaStyle | null;
  readonly sexes: readonly ArmSex[];
  readonly weightClassesBySex: Readonly<Record<ArmSex, readonly WafWeightClass[]>>;
  readonly registrationRules: readonly string[];
}

export interface WafWeighInRules {
  readonly clothingAllowanceKg: 0;
  readonly approvedScaleRequired: true;
  readonly windowHoursBeforeCompetition: { readonly min: number; readonly max: number };
  readonly artificialLimbsIncludedRequired: true;
  readonly weightMustRegisterToZero: true;
  /** 1.4.6: атлет взвешивается в своей категории или переходит максимум на одну категорию выше. */
  readonly maxWeightClassJump?: 1;
}

export interface WafBracketRules {
  readonly format: 'double_elimination';
  readonly lossesToEliminate: 2;
  readonly seeding: 'none';
  readonly draw: 'luck_of_draw';
  readonly firstRoundSameCountry: 'avoid_if_possible';
  readonly rematch: 'avoid_except_place_standing';
  readonly callToTableSeconds: 60;
  readonly boutTimeLimit: 'none';
}

/** §5.4 Para-Armwrestling (WAF 2026): группа правил. */
export type Waf2026ParaRuleGroup = 'sit_down_pi' | 'hearing' | 'visual' | 'general';

/** §5.4 Para-Armwrestling (WAF 2026): блок правил с источником. */
export interface Waf2026ParaRule {
  readonly id: string;
  readonly group: Waf2026ParaRuleGroup;
  readonly title: string;
  readonly lines: readonly string[];
  readonly source: string;
}

/** §8 Fouls (WAF 2026): подраздел 8.1–8.5 с источником. */
export interface Waf2026FoulRule {
  readonly id: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly source: string;
}

/** §1.2, §2.13, §4.1.4–4.1.4.1, §5.3.2–5.3.6 (WAF 2026): группы общих правил соревнований. */
export type Waf2026GeneralRuleGroup = 'team' | 'straps' | 'equipment' | 'match' | 'injury';

/** §1.2, §2.13, §4.1.4–4.1.4.1, §5.3.2–5.3.6 (WAF 2026): общее правило с источником. */
export interface Waf2026GeneralRule {
  readonly id: string;
  readonly group: Waf2026GeneralRuleGroup;
  readonly title: string;
  readonly lines: readonly string[];
  readonly source: string;
  /** Пометка безопасности приложения (не правило WAF): не поощряет продолжать с травмой. */
  readonly safetyNote?: string;
}

/** §1.2, §2.13, §4.1.4–4.1.4.1, §5.3.2–5.3.6, §5.4, §6–8 WAF Rules & Regulations (version 2026). */
export interface Waf2026RulesSections {
  readonly version: '2026';
  readonly generalRules: readonly Waf2026GeneralRule[];
  readonly paraRules: readonly Waf2026ParaRule[];
  readonly universalWords: readonly string[];
  readonly warnings: readonly string[];
  readonly fouls: readonly Waf2026FoulRule[];
}

export interface WafRuleset {
  readonly kind: 'waf';
  readonly version: '2025' | '2026';
  readonly categories: readonly WafCategoryRule[];
  readonly leftAndRightSeparateDays: true;
  readonly weighIn: WafWeighInRules;
  readonly bracket: WafBracketRules;
  /** 1.4.7: правила мульти-зачёта (токены); отсутствует в 2025-снапшоте. */
  readonly multiEntryRules?: readonly string[];
  /** §1.2, §2.13, §4.1.4–4.1.4.1, §5.3.2–5.3.6 (2026): общие правила соревнований. */
  readonly generalRules?: readonly Waf2026GeneralRule[];
  /** §5.4, §6–8 (2026): Para-правила, универсальные слова, предупреждения и фолы. */
  readonly paraRules?: readonly Waf2026ParaRule[];
  readonly universalWords?: readonly string[];
  readonly warnings?: readonly string[];
  readonly fouls?: readonly Waf2026FoulRule[];
  readonly sourceSections: readonly string[];
}

export type ArmliftingUsaImplement = 'apollon_axle' | 'saxon_bar' | 'grandfather_clock';
export type ArmliftingAttemptMode = 'unlimited' | 'three_increasing_weights';
export type ArmliftingMissConsequence = 'eliminate_from_event' | 'not_specified';
export type ArmliftingWeightOrder = 'increasing' | 'not_specified';

export interface ArmliftingAttemptPolicy {
  readonly mode: ArmliftingAttemptMode;
  readonly maxAttempts: number | 'unlimited';
  readonly timeLimitSeconds: 60;
  readonly missConsequence: ArmliftingMissConsequence;
  readonly weightOrder: ArmliftingWeightOrder;
}

export interface ImplementProtocol {
  readonly id: string;
  readonly implement: ArmliftingUsaImplement;
  readonly name: string;
  readonly eventExampleId: string;
  readonly scope: 'event_specific';
  readonly attemptPolicy: ArmliftingAttemptPolicy;
  readonly sourceSections: readonly string[];
  readonly verified: true;
}

export interface ArmliftingUsaRuleset {
  readonly kind: 'armlifting_usa';
  readonly version: '2026';
  readonly protocols: readonly ImplementProtocol[];
  readonly globalRulesDefined: false;
  readonly sourceSections: readonly string[];
}

export type RulebookRules = WafRuleset | ArmliftingUsaRuleset;

export interface RulebookSource {
  readonly authority: RulebookAuthority;
  readonly title: string;
  readonly url: string;
  readonly verifiedAt: string;
  readonly sections: readonly string[];
}

export interface RulebookSnapshot {
  readonly schemaVersion: RulebookSchemaVersion;
  readonly id: string;
  readonly authority: RulebookAuthority;
  readonly version: string;
  readonly title: string;
  readonly scope: RulebookScope;
  readonly verifiedAt: string;
  readonly sources: readonly RulebookSource[];
  readonly limitations: readonly string[];
  readonly rules: RulebookRules;
}

export interface RulebookRegistry {
  readonly schemaVersion: RulebookSchemaVersion;
  readonly snapshots: readonly RulebookSnapshot[];
}

function makeWeightClasses(
  limits: readonly number[],
  openLimit: number | null,
  openLabel?: string,
): readonly WafWeightClass[] {
  const capped = limits.map((limit) => ({ id: String(limit), label: String(limit), limitKg: limit, open: false }));
  if (openLimit === null) {
    const label = openLabel ?? 'Open';
    return [...capped, { id: openLabel ? label : 'open', label, limitKg: null, open: true }];
  }
  const label = openLabel ?? `+${openLimit}`;
  return [...capped, { id: label, label, limitKg: null, open: true }];
}

function makeCategory(input: {
  id: string;
  label: string;
  ageGroup: WafAgeGroup;
  ageBand?: WafCategoryAgeBand;
  ageRule?: WafAgeRule;
  paraClass?: WafParaClass;
  style?: WafParaStyle;
  sexes: readonly ArmSex[];
  maleLimits: readonly number[];
  maleOpenLimit: number | null;
  maleOpenLabel?: string;
  femaleLimits?: readonly number[];
  femaleOpenLimit?: number | null;
  femaleOpenLabel?: string;
  registrationRules?: readonly string[];
}): WafCategoryRule {
  const femaleOpenLimit = input.femaleOpenLimit === undefined ? input.maleOpenLimit : input.femaleOpenLimit;
  const femaleOpenLabel =
    input.femaleOpenLabel ?? (input.femaleOpenLimit === undefined ? input.maleOpenLabel : undefined);
  return {
    id: input.id,
    label: input.label,
    ageGroup: input.ageGroup,
    ageBand: input.ageBand ?? 'standard',
    ageRule: input.ageRule ?? { minYears: null, maxYears: null, basis: 'calendar_year' },
    paraClass: input.paraClass ?? 'none',
    style: input.style ?? null,
    sexes: input.sexes,
    weightClassesBySex: {
      male: input.sexes.includes('male')
        ? makeWeightClasses(input.maleLimits, input.maleOpenLimit, input.maleOpenLabel)
        : [],
      female: input.sexes.includes('female')
        ? makeWeightClasses(input.femaleLimits ?? input.maleLimits, femaleOpenLimit, femaleOpenLabel)
        : [],
    },
    registrationRules: input.registrationRules ?? [],
  };
}

const WAF_2025_CATEGORIES: readonly WafCategoryRule[] = [
  makeCategory({
    id: 'senior-male',
    label: 'Senior Men',
    ageGroup: 'senior',
    sexes: ['male'],
    maleLimits: [55, 60, 65, 70, 75, 80, 85, 90, 100, 110],
    maleOpenLimit: 110,
  }),
  makeCategory({
    id: 'senior-female',
    label: 'Senior Women',
    ageGroup: 'senior',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 90,
    femaleLimits: [50, 55, 60, 65, 70, 80, 90],
    femaleOpenLimit: 90,
  }),
  makeCategory({
    id: 'masters-40-49-male',
    label: 'Masters 40-49 Men',
    ageGroup: 'masters_40_49',
    ageRule: { minYears: 40, maxYears: 49, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90, 100, 110],
    maleOpenLimit: 110,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'masters-40-49-female',
    label: 'Masters 40-49 Women',
    ageGroup: 'masters_40_49',
    ageRule: { minYears: 40, maxYears: 49, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 80,
    femaleLimits: [60, 70, 80],
    femaleOpenLimit: 80,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'grand-masters-50-59-male',
    label: 'Grand Masters 50-59 Men',
    ageGroup: 'grand_masters_50_59',
    ageRule: { minYears: 50, maxYears: 59, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [70, 80, 90, 100],
    maleOpenLimit: 100,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'grand-masters-50-59-female',
    label: 'Grand Masters 50-59 Women',
    ageGroup: 'grand_masters_50_59',
    ageRule: { minYears: 50, maxYears: 59, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 80,
    femaleLimits: [60, 70, 80],
    femaleOpenLimit: 80,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'senior-grand-masters-60-69-male',
    label: 'Senior Grand Masters 60-69 Men',
    ageGroup: 'senior_grand_masters_60_69',
    ageRule: { minYears: 60, maxYears: 69, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [70, 80, 90, 100],
    maleOpenLimit: 100,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'super-senior-grand-masters-70-male',
    label: 'Super Senior Grand Masters 70+ Men',
    ageGroup: 'super_senior_grand_masters_70',
    ageRule: { minYears: 70, maxYears: null, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [],
    maleOpenLimit: 100,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'sub-junior-15-male',
    label: 'Sub-Junior 15 Boys',
    ageGroup: 'sub_junior_15',
    ageRule: { minYears: 14, maxYears: 15, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [45, 50, 55, 60, 65, 70],
    maleOpenLimit: 70,
    registrationRules: ['sub_junior_cannot_register_in_other_class'],
  }),
  makeCategory({
    id: 'sub-junior-15-female',
    label: 'Sub-Junior 15 Girls',
    ageGroup: 'sub_junior_15',
    ageRule: { minYears: 14, maxYears: 15, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 70,
    femaleLimits: [40, 45, 50, 55, 60, 70],
    femaleOpenLimit: 70,
    registrationRules: ['sub_junior_cannot_register_in_other_class'],
  }),
  makeCategory({
    id: 'junior-18-male',
    label: 'Junior 18 Boys',
    ageGroup: 'junior_18',
    ageRule: { minYears: 16, maxYears: 18, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [50, 55, 60, 65, 70, 75, 80, 90],
    maleOpenLimit: 90,
    registrationRules: ['junior_cannot_register_in_youth', 'junior_may_register_in_senior'],
  }),
  makeCategory({
    id: 'junior-18-female',
    label: 'Junior 18 Girls',
    ageGroup: 'junior_18',
    ageRule: { minYears: 16, maxYears: 18, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 70,
    femaleLimits: [45, 50, 55, 60, 65, 70],
    femaleOpenLimit: 70,
    registrationRules: ['junior_cannot_register_in_youth', 'junior_may_register_in_senior'],
  }),
  makeCategory({
    id: 'youth-23-male',
    label: 'Youth 23 Men',
    ageGroup: 'youth_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [55, 60, 65, 70, 75, 80, 85, 90, 100, 110],
    maleOpenLimit: 110,
    registrationRules: ['youth_may_register_in_senior'],
  }),
  makeCategory({
    id: 'youth-23-female',
    label: 'Youth 23 Women',
    ageGroup: 'youth_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 90,
    femaleLimits: [50, 55, 60, 65, 70, 80, 90],
    femaleOpenLimit: 90,
    registrationRules: ['youth_may_register_in_senior'],
  }),
  makeCategory({
    id: 'para-pid-adult-male',
    label: 'Para PID Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PID',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [55, 65, 75, 100],
    maleOpenLimit: 100,
  }),
  makeCategory({
    id: 'para-pid-adult-female',
    label: 'Para PID Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PID',
    style: 'sit_down',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 65,
    femaleLimits: [55, 65],
    femaleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-piu-adult-male',
    label: 'Para PIU Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90],
    maleOpenLimit: 90,
  }),
  makeCategory({
    id: 'para-piu-adult-female',
    label: 'Para PIU Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 65,
    femaleLimits: [55, 65],
    femaleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-piu-junior-23-male',
    label: 'Para PIU Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-piu-junior-23-female',
    label: 'Para PIU Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 50,
    femaleLimits: [50],
    femaleOpenLimit: 50,
  }),
  makeCategory({
    id: 'para-pidh-adult-male',
    label: 'Para PIDH Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIDH',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [80],
    maleOpenLimit: 80,
  }),
  makeCategory({
    id: 'para-piuh-adult-male',
    label: 'Para PIUH Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIUH',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [85],
    maleOpenLimit: 85,
  }),
  makeCategory({
    id: 'para-piuh-adult-female',
    label: 'Para PIUH Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIUH',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 65,
    femaleLimits: [65],
    femaleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-piuh-junior-23-male',
    label: 'Para PIUH Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PIUH',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60],
    maleOpenLimit: 60,
  }),
  makeCategory({
    id: 'para-vi-adult-male',
    label: 'Para VI Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90, 100],
    maleOpenLimit: 100,
  }),
  makeCategory({
    id: 'para-vi-adult-female',
    label: 'Para VI Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 70,
    femaleLimits: [60, 70],
    femaleOpenLimit: 70,
  }),
  makeCategory({
    id: 'para-vi-junior-23-male',
    label: 'Para VI Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-vi-junior-23-female',
    label: 'Para VI Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 50,
    femaleLimits: [50],
    femaleOpenLimit: 50,
  }),
  makeCategory({
    id: 'para-hi-adult-male',
    label: 'Para HI Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90, 100],
    maleOpenLimit: 100,
  }),
  makeCategory({
    id: 'para-hi-adult-female',
    label: 'Para HI Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 70,
    femaleLimits: [60, 70],
    femaleOpenLimit: 70,
  }),
  makeCategory({
    id: 'para-hi-junior-23-male',
    label: 'Para HI Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-hi-junior-23-female',
    label: 'Para HI Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: 50,
    femaleLimits: [50],
    femaleOpenLimit: 50,
  }),
  makeCategory({
    id: 'para-cpd-adult-male',
    label: 'Para CPD Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'CPD',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
  }),
  makeCategory({
    id: 'para-cpu-adult-male',
    label: 'Para CPU Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'CPU',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80],
    maleOpenLimit: 80,
  }),
];

const WAF_2026_CATEGORIES: readonly WafCategoryRule[] = [
  makeCategory({
    id: 'senior-male',
    label: 'Senior Men',
    ageGroup: 'senior',
    sexes: ['male'],
    maleLimits: [55, 60, 65, 70, 75, 80, 85, 90, 100, 110],
    maleOpenLimit: 110,
  }),
  makeCategory({
    id: 'senior-female',
    label: 'Senior Women',
    ageGroup: 'senior',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [50, 55, 60, 65, 70, 80, 90],
    femaleOpenLimit: 90,
  }),
  makeCategory({
    id: 'masters-40-49-male',
    label: 'Masters 40-49 Men',
    ageGroup: 'masters_40_49',
    ageRule: { minYears: 40, maxYears: 49, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90, 100, 110],
    maleOpenLimit: 110,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'masters-40-49-female',
    label: 'Masters 40-49 Women',
    ageGroup: 'masters_40_49',
    ageRule: { minYears: 40, maxYears: 49, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [60, 70, 80],
    femaleOpenLimit: 80,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'grand-masters-50-59-male',
    label: 'Grand Masters 50-59 Men',
    ageGroup: 'grand_masters_50_59',
    ageRule: { minYears: 50, maxYears: 59, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [70, 80, 90, 100],
    maleOpenLimit: 100,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'grand-masters-50-59-female',
    label: 'Grand Masters 50-59 Women',
    ageGroup: 'grand_masters_50_59',
    ageRule: { minYears: 50, maxYears: 59, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [60, 70, 80],
    femaleOpenLimit: 80,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'senior-grand-masters-60-69-male',
    label: 'Senior Grand Masters 60-69 Men',
    ageGroup: 'senior_grand_masters_60_69',
    ageRule: { minYears: 60, maxYears: 69, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [70, 80, 90, 100],
    maleOpenLimit: 100,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'super-senior-grand-masters-70-male',
    label: 'Super Senior Grand Masters 70+ Men',
    ageGroup: 'super_senior_grand_masters_70',
    ageRule: { minYears: 70, maxYears: null, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [],
    maleOpenLimit: null,
    registrationRules: ['masters_may_register_in_senior'],
  }),
  makeCategory({
    id: 'sub-junior-15-male',
    label: 'Sub-Junior 15 Boys',
    ageGroup: 'sub_junior_15',
    ageRule: { minYears: 14, maxYears: 15, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [45, 50, 55, 60, 65, 70],
    maleOpenLimit: 70,
    maleOpenLabel: '70+',
    registrationRules: ['sub_junior_cannot_register_in_other_class'],
  }),
  makeCategory({
    id: 'sub-junior-15-female',
    label: 'Sub-Junior 15 Girls',
    ageGroup: 'sub_junior_15',
    ageRule: { minYears: 14, maxYears: 15, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [40, 45, 50, 55, 60, 70],
    femaleOpenLimit: 70,
    femaleOpenLabel: '70+',
    registrationRules: ['sub_junior_cannot_register_in_other_class'],
  }),
  makeCategory({
    id: 'junior-18-male',
    label: 'Junior 18 Boys',
    ageGroup: 'junior_18',
    ageRule: { minYears: 16, maxYears: 18, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [50, 55, 60, 65, 70, 75, 80, 90],
    maleOpenLimit: 90,
    registrationRules: ['junior_cannot_register_in_youth', 'junior_may_register_in_senior'],
  }),
  makeCategory({
    id: 'junior-18-female',
    label: 'Junior 18 Girls',
    ageGroup: 'junior_18',
    ageRule: { minYears: 16, maxYears: 18, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [45, 50, 55, 60, 65, 70],
    femaleOpenLimit: 70,
    registrationRules: ['junior_cannot_register_in_youth', 'junior_may_register_in_senior'],
  }),
  makeCategory({
    id: 'youth-23-male',
    label: 'Youth 23 Men',
    ageGroup: 'youth_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    sexes: ['male'],
    maleLimits: [55, 60, 65, 70, 75, 80, 85, 90, 100, 110],
    maleOpenLimit: 110,
    registrationRules: ['youth_may_register_in_senior'],
  }),
  makeCategory({
    id: 'youth-23-female',
    label: 'Youth 23 Women',
    ageGroup: 'youth_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [50, 55, 60, 65, 70, 80, 90],
    femaleOpenLimit: 90,
    registrationRules: ['youth_may_register_in_senior'],
  }),
  makeCategory({
    id: 'para-pid-adult-male',
    label: 'Para PID Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PID',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [55, 65, 75, 100],
    maleOpenLimit: 100,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-pid-adult-female',
    label: 'Para PID Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PID',
    style: 'sit_down',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [55, 65],
    femaleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-pid-junior-23-male',
    label: 'Para PID Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PID',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [],
    maleOpenLimit: null,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-pid-junior-23-female',
    label: 'Para PID Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PID',
    style: 'sit_down',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [],
    femaleOpenLimit: null,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piu-adult-male',
    label: 'Para PIU Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90],
    maleOpenLimit: 90,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piu-adult-female',
    label: 'Para PIU Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [55, 65],
    femaleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piu-junior-23-male',
    label: 'Para PIU Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piu-junior-23-female',
    label: 'Para PIU Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PIU',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [50],
    femaleOpenLimit: 50,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-pidh-adult-male',
    label: 'Para PIDH Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIDH',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [80],
    maleOpenLimit: 80,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piuh-adult-male',
    label: 'Para PIUH Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIUH',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [85],
    maleOpenLimit: 85,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piuh-adult-female',
    label: 'Para PIUH Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'PIUH',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [65],
    femaleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-piuh-junior-23-male',
    label: 'Para PIUH Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'PIUH',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60],
    maleOpenLimit: 60,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-vi-adult-male',
    label: 'Para VI Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90, 100],
    maleOpenLimit: 100,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-vi-adult-female',
    label: 'Para VI Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [60, 70],
    femaleOpenLimit: 70,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-vi-junior-23-male',
    label: 'Para VI Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-vi-junior-23-female',
    label: 'Para VI Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'VI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [50],
    femaleOpenLimit: 50,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-hi-adult-male',
    label: 'Para HI Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80, 90, 100],
    maleOpenLimit: 100,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-hi-adult-female',
    label: 'Para HI Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [60, 70],
    femaleOpenLimit: 70,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-hi-junior-23-male',
    label: 'Para HI Junior 23 Boys',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-hi-junior-23-female',
    label: 'Para HI Junior 23 Girls',
    ageGroup: 'para_junior_23',
    ageBand: 'para_junior_23',
    ageRule: { minYears: 19, maxYears: 23, basis: 'calendar_year' },
    paraClass: 'HI',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [50],
    femaleOpenLimit: 50,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-cpd-adult-male',
    label: 'Para CPD Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'CPD',
    style: 'sit_down',
    sexes: ['male'],
    maleLimits: [55, 65],
    maleOpenLimit: 65,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-cpu-adult-male',
    label: 'Para CPU Adult Men',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'CPU',
    style: 'stand_up',
    sexes: ['male'],
    maleLimits: [60, 70, 80],
    maleOpenLimit: 80,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
  makeCategory({
    id: 'para-cpu-adult-female',
    label: 'Para CPU Adult Women',
    ageGroup: 'para_adult',
    ageBand: 'para_adult',
    paraClass: 'CPU',
    style: 'stand_up',
    sexes: ['female'],
    maleLimits: [],
    maleOpenLimit: null,
    femaleLimits: [],
    femaleOpenLimit: null,
    registrationRules: ['para_cannot_register_in_able_athletes_classes'],
  }),
];

export const WAF_2026_RULES_SOURCE_VERSION = '2026' as const;

/** §5.3.4 (WAF 2026): правило о травме — спортивное, а не медицинское; приоритет здоровья. */
export const WAF_2026_INJURY_SAFETY_NOTE =
  'Безопасность важнее спортивного правила: при травме приложение не рекомендует продолжать соревнование. Остановись и обратись к врачу — здоровье важнее результата и правила WAF о двух поражениях.';

/** §1.2, §2.13, §4.1.4, §4.1.4.1, §5.3.2, §5.3.4, §5.3.6 (WAF Rules & Regulations, version 2026). */
export const WAF_2026_GENERAL_RULES: readonly Waf2026GeneralRule[] = [
  {
    id: 'general-1-2',
    group: 'team',
    title: '1.2 Число в команде (Number in a Team)',
    lines: [
      '§1.2 До двух спортсменов на страну (up to two competitors per Country) в каждой категории правой и левой руки (right and left arm categories). Это включает Senior, Masters, Grand Masters, Disabled и Youth Divisions.',
    ],
    source: 'WAF Rules & Regulations (version 2026) §1.2',
  },
  {
    id: 'general-2-13',
    group: 'straps',
    title: '2.13 Ремни (Straps)',
    lines: [
      '§2.13 При использовании ремни должны быть стандартного стиля 2,5 см (1") с пластиковой или металлической пряжкой (plastic or metal buckle) и не из велкро (not of velcro). Ремни, используемые WAF, будут шириной 2,5 см (1").',
    ],
    source: 'WAF Rules & Regulations (version 2026) §2.13',
  },
  {
    id: 'general-4-1-4',
    group: 'equipment',
    title: '4.1.4 Снаряжение на руках (не допускается)',
    lines: [
      '§4.1.4 Кистевые обмотки (wrist wraps), ремни (straps), бинты/фиксаторы для локтя (elbow bandages/supports) или cups, защитные обмотки (protective wraps), кольца (rings) или браслеты (bangles) не допускаются на руках (not permitted on arms).',
      '§4.1.4 Рука (arm) определяется как часть тела, начинающаяся от плеча (shoulder) и продолжающаяся до кончиков пальцев (fingertips).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §4.1.4',
  },
  {
    id: 'general-4-1-4-1',
    group: 'equipment',
    title: '4.1.4.1 Религиозные правила: эластичный рукав на локте',
    lines: [
      '§4.1.4.1 Там, где применяются религиозные правила (where religious rules apply), локоть может быть покрыт эластичным рукавом (stretch sleeve), предпочтительно противоположного цвета, чем накладка (elbow-pad), чтобы он был виден (visible). Снаряжение должно быть одобрено Исполнительным советом (Executive Board) до соревнования (before competition).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §4.1.4.1',
  },
  {
    id: 'general-5-3-2',
    group: 'match',
    title: '5.3.2 Давление назад через центр стола (Back pressure)',
    lines: [
      '§5.3.2 Давление назад (back pressure) в степени, при которой оно тянет руку соперника через отмеченный центр стола (marked centre of the table), не допускается. Это нарушение считается таким же, как фальстарт (false start).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §5.3.2',
  },
  {
    id: 'general-5-3-4',
    group: 'injury',
    title: '5.3.4 Травма во время соревнования',
    lines: [
      '§5.3.4 В случае травмы во время соревнования (injury during competition) имя спортсмена продолжает выноситься вперёд (continue to be brought forward), пока он/она не выполнит обязательство двух поражений (two-loss commitment). Матч, в котором спортсмен получил травму, считается поражением (regarded as a loss).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §5.3.4',
    safetyNote: WAF_2026_INJURY_SAFETY_NOTE,
  },
  {
    id: 'general-5-3-6',
    group: 'match',
    title: '5.3.6 Старт матча в ремне или в хвате рефери',
    lines: [
      "§5.3.6 Спортсмены могут начать матч в ремне (in strap), или в хвате рефери (referee's grip), или в хвате рефери в ремне (referee's grip in the strap), если оба согласны на это (if both agree to do this).",
    ],
    source: 'WAF Rules & Regulations (version 2026) §5.3.6',
  },
];

/** §5.4 Rules for Para-Armwrestling (WAF Rules & Regulations, version 2026). */
export const WAF_2026_PARA_RULES: readonly Waf2026ParaRule[] = [
  {
    id: 'para-sit-down',
    group: 'sit_down_pi',
    title: 'Para PI: sit-down классы (5.4.1–5.4.6)',
    lines: [
      '§5.4.1 Sit-down классы — для тех, кто не может стоять или прикован к инвалидной коляске (wheelchair bound).',
      '§5.4.2 Все участники используют инвалидные коляски или стандартные стулья (wheelchairs or standard chairs).',
      '§5.4.3 Ограничения по высоте коляски или коляски с подушкой нет, если она помещается под стол и не даёт преимущества (no advantage).',
      '§5.4.4 Часть ягодицы должна всё время касаться стула или подушки; потеря контакта — фол (foul).',
      '§5.4.5 Тренер или помощник (coach/helper) может помочь выйти на сцену и сесть за стол, но обязан сразу покинуть сцену и не возвращаться, пока рефери не позовёт или матч не будет объявлен завершённым.',
      '§5.4.6 В seated-матчах должны быть 4 рефери (4 referees): 2 за столом (tabletop) и 2 держат стулья и следят за seated fouls.',
    ],
    source: 'WAF Rules & Regulations (version 2026) §5.4.1–5.4.6',
  },
  {
    id: 'para-hearing',
    group: 'hearing',
    title: 'Para HI: Hearing Impaired (5.4.7–5.4.11)',
    lines: [
      '§5.4.7 Для участия в Deaf-чемпионате нужно быть зарегистрированным как Deaf (registered Deaf).',
      '§5.4.8 Deaf-чемпионат идёт по обычным правилам WAF, кроме двух исключений: процедура setup-start и предупреждение об опасной позиции (dangerous position warning).',
      '§5.4.9 На setup рефери только подают ручные сигналы (hand signals) и не говорят вербально.',
      '§5.4.10 Старт: рефери снимает одну руку с хвата, даёт сигнал «большой палец вверх» (thumbs up) примерно на 1–2 секунды (one or two seconds), затем снимает другую руку с хвата одновременно с убиранием thumbs up — это заменяет слова «ready go» и выполняется в тишине (in silence).',
      '§5.4.11 Предупреждение об опасной позиции: рефери может не давать warning, а сразу остановить матч (may just stop the match).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §5.4.7–5.4.11',
  },
  {
    id: 'para-visual',
    group: 'visual',
    title: 'Para VI: Visually Impaired (5.4.12–5.4.14)',
    lines: [
      '§5.4.12 Для участия в Blind-чемпионате нужно быть зарегистрированным как blind (registered blind); спортсмены с нарушением зрения обязаны носить маску на глаза или повязку (eye mask or blindfold).',
      '§5.4.13 Blind-чемпионат идёт по обычным правилам WAF, кроме одного исключения — предупреждения об опасной позиции (dangerous position warning).',
      '§5.4.14 Предупреждение об опасной позиции: рефери может не давать warning, а сразу остановить матч (may just stop the match).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §5.4.12–5.4.14',
  },
];

/** §6 Universal Words (WAF Rules & Regulations, version 2026). */
export const WAF_2026_UNIVERSAL_WORDS: readonly string[] = [
  'Ready',
  'Go',
  'Knuckles',
  'Elbow down',
  'Wrist',
  'Shoulders',
  'Stop',
  'Warning',
  'Winner',
  'Up',
  'Referee Grip',
  'Back',
  'Thumb Down',
  "Don't move",
  'Centre',
  'Coincidental',
  'Grip',
  'Foul',
  'Down',
  'Strap',
  'Dangerous Position',
];

/** §6: слово SHOULDER используется для описания опасной позиции (dangerous position). */
export const WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE =
  'Слово SHOULDER используется для описания опасной позиции (dangerous position) — §6.';

/** §7 Warnings + §8 Note (WAF Rules & Regulations, version 2026). */
export const WAF_2026_WARNINGS: readonly string[] = [
  '§7.1 Любое раннее движение (early movement) плечами, рукой, кистью или пальцами — предупреждение (warning), пока соперники не в хвате рефери (referee grip); в referee grip это уже фол (foul).',
  '§7.2 Если один из соперников затягивает сцепление (delay «locking up»), рефери выносит нарушителю предупреждение (warning).',
  '§7.3 Отпустить пег (letting go of the peg) — предупреждение (warning) нарушителю без остановки матча; если до повторного захвата пега (re-gripping the peg) получено преимущество (advantage), матч останавливается и нарушителю даётся фол (foul). Касание пега должно быть выше стола (above the table). Одноруким или людям с одной кистью (one-armed or one-hand persons) не обязательно держать пег.',
  '§8 (Note) Два предупреждения (two warnings) равны одному фолу (one foul). Два фола (two fouls) — поражение в этом поединке (loss of that particular match).',
];

/** §8.1–8.5 Fouls, Referee Grip, Elbow Fouls, Slip Outs, Straps (WAF Rules & Regulations, version 2026). */
export const WAF_2026_FOULS: readonly Waf2026FoulRule[] = [
  {
    id: 'fouls-8-1',
    title: '8.1 Фолы (Fouls)',
    lines: [
      '§8.1.1 Неявка к столу в отведённые 60 секунд (60 seconds) — поражение (loss): имя опускается в надлежащий слот (proper slot), как за поражение в реальном поединке; если поражение уже есть — выбывание из турнира в этой весовой категории.',
      '§8.1.2 Плечо спортсмена не должно пересекать центральную линию (centreline) между пегами во время поединка — это FOUL.',
      '§8.1.3 Нельзя касаться какой-либо части своего тела — подбородка, плеча или головы (chin, shoulder, head) — foul.',
      '§8.1.4 Умышленно толкать свою руку в плечо соперника (pushing own hand into opponent shoulder) — FOUL.',
      '§8.1.5 Если спортсмен начинает уходить в опасную позицию (dangerous position), рефери громко предупреждает его и требует повернуться к рабочей руке (face competitive arm), чтобы держать кисть, руку и плечо в одной прямой линии; нельзя выносить плечо внутрь, вперёд руки или кисти, к столу.',
      '§8.1.6 Нельзя опускать рабочее плечо ниже уровня локтевой подкладки (elbow pad) в нейтральной или проигрышной позиции — это dangerous position; нейтральная позиция (neutral position) — от стартовой позиции до 2/3 пути вниз к проигрышной стороне стола.',
      '§8.1.7 Заведомо умышленное действие, вызывающее фол у соперника, оставляет соперника без фола, а фол получает тот, кто спровоцировал (например, умышленно столкнул соперника с задней части локтевой подкладки).',
      '§8.1.8 После фола (FOUL) разрешён отдых 30 секунд (30 second rest).',
      '§8.1.9 Нецензурная лексика, плохое спортивное поведение или оскорбление официального лица (foul language, poor sportsmanship, abuse towards an official) — FOUL; при продолжении — недопуск к турниру для спортсмена или официального лица.',
      '§8.1.10 Фол, зафиксированный, когда спортсмен более чем на 2/3 пути вниз к подкладке (more than 2/3 of the way down to the pad), засчитывается как поражение (loss).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §8.1.1–8.1.10',
  },
  {
    id: 'fouls-8-2',
    title: '8.2 Хват рефери (Referee Grip)',
    lines: [
      '§8.2.1 На то, чтобы сцепиться (Grip Up), спортсменам даётся 30 секунд (30 seconds); если за это время хват не взят — назначается хват рефери (referee grip).',
      '§8.2.2 Перед referee grip рефери спрашивает каждого спортсмена, хочет ли он большой палец сверху или снизу, показывая своим большим пальцем и говоря «up?» или «down?». Если у одного из соперников уже есть фол, рефери показывает один палец (one finger) спортсмену и зрителям — «у тебя один фол». Старт процедуры: открытая ладонь рефери к центру стола (open hand to the centre of the table) и слова «open hands table centre». Затем руки кладутся ладонь к ладони (palm to palm) рефери, большие пальцы расставляет рефери, он говорит «this hand first» (на усмотрение рефери), затем пальцы оборачиваются рефери — сначала у одного, потом у другого. Костяшки больших пальцев видны (thumb knuckles showing), указательные пальцы на одном уровне (forefingers level), кисти прямые (wrists straight), руки по центру стола (arms centred). Спортсмены не двигаются из этого сетапа; когда руки полностью сжаты, рефери использует стандартную стартовую позицию из §5.2.4.',
      '§8.2.3 Примеры движения (movement): перехват пальцев (fingers re-gripping), давление назад (back pressure), сгибание кистей (bending wrists), ранний старт (early start) или отрыв локтя от подкладки (elbow lifting off the pad).',
      '§8.2.4 Любое движение любого спортсмена — фол против того, кто двинулся (foul against the one that moves).',
    ],
    source: 'WAF Rules & Regulations (version 2026) §8.2.1–8.2.4',
  },
  {
    id: 'fouls-8-3',
    title: '8.3 Фолы локтя (Elbow Fouls)',
    lines: [
      '§8.3.1 Фол даётся, когда локоть спортсмена теряет контакт с локтевой подкладкой (elbow pad).',
      '§8.3.2 Локоть считается потерявшим контакт, если он поднялся вертикально над подкладкой (lifts vertically off the pad) сколь угодно незначительно, но с зазором (clearance) между подкладкой и локтем. Это не elbow foul, если локоть оторван, но контакт с подкладкой сохраняется трицепсом или предплечьем (triceps or forearm).',
      '§8.3.3 Elbow foul объявляется, если спортсмен едет на трицепсе или предплечье (riding on triceps or forearms), а локоть выходит за любую сторону локтевой подкладки (extends beyond any side of the elbow pad).',
      '§8.3.4 Фол, произошедший одновременно с фолом соперника, считается совпадающим (coincidental): матч останавливается и перезапускается, фол никому не даётся.',
    ],
    source: 'WAF Rules & Regulations (version 2026) §8.3.1–8.3.4',
  },
  {
    id: 'fouls-8-4',
    title: '8.4 Срывы (Slip Outs)',
    lines: [
      "§8.4.1 Рефери даёт один фол за «causing a slip out», если спортсмен приподнял пальцы над рукой соперника до срыва (lift fingers off opponent's hand prior to a slippage).",
      "§8.4.2 Сжал пальцы так, что получился кулак внутри руки соперника (close fingers as to make a fist inside opponent's hand).",
      "§8.4.3 Находится в позиции break wrist и тянет пальцы внутрь руки соперника, из-за чего не может удержать хват (pull fingers inside opponent's hand).",
    ],
    source: 'WAF Rules & Regulations (version 2026) §8.4.1–8.4.3',
  },
  {
    id: 'fouls-8-5',
    title: '8.5 Ремень (Straps)',
    lines: [
      '§8.5.1 Ремень (straps) используется, когда матч заканчивается срывом (slip-out), не повлёкшим фол. Slip-out — оба спортсмена полностью потеряли контакт друг с другом (both lost complete contact). Официальный рефери должен быть уверен в обстоятельствах, предшествовавших срыву, прежде чем объявлять фол. Если рефери не уверен, кто вызвал срыв, или срыв вызван действиями обоих спортсменов, используются ремни (straps) и фол не даётся.',
      '§8.5.2 При установке ремня официальные лица просят спортсменов поставить локти в центр своих локтевых подкладок (center of respective elbow pads), руки ладонь к ладони (palm to palm), пальцы выпрямлены (fingers extended), большие пальцы вверх (thumbs up); противоположная рука держит пег (opposite hand grips hand peg) — в этой позиции ремень устанавливается быстро. Только официальный рефери может регулировать ремень (only the official can adjust the strap). Спортсмены могут попросить ослабить или сдвинуть ремень, если неудобно. Ремень не может быть ниже 2,5 см (1") от естественной линии запястья (natural wrist line). Используется новая, более честная обмотка (new fairer wrap): рефери всегда обматывает сначала запястье со стороны пряжки (buckle side wrist first), а на последнем запястье продевает ремень над ремнём на этом запястье (threaded above the strap on that wrist).',
      '§8.5.3 После установки ремня спортсмены могут взять свой хват и поставить локоть в выбранное положение (elbow to their choice of position).',
      '§8.5.4 Если спортсмен умышленно срывается в проигрышной позиции (losing position — более 2/3 пути вниз к подкладке прижатия, pin pad), он проигрывает этот матч; любой умышленный срыв (intentional slip) — автоматический FOUL.',
    ],
    source: 'WAF Rules & Regulations (version 2026) §8.5.1–8.5.4',
  },
];

/** §1.2, §2.13, §4.1.4–4.1.4.1, §5.3.2–5.3.6, §5.4, §6–8 WAF Rules & Regulations (version 2026): сгруппированные разделы. */
export const WAF_2026_RULES_SECTIONS: Waf2026RulesSections = {
  version: WAF_2026_RULES_SOURCE_VERSION,
  generalRules: WAF_2026_GENERAL_RULES,
  paraRules: WAF_2026_PARA_RULES,
  universalWords: WAF_2026_UNIVERSAL_WORDS,
  warnings: WAF_2026_WARNINGS,
  fouls: WAF_2026_FOULS,
};

const WAF_SOURCE: RulebookSource = {
  authority: 'WAF',
  title: 'WAF Rules & Regulations (version 2025)',
  url: 'https://www.waf-armwrestling.com/wp-content/uploads/2025/05/2025-WAF-Rules.pdf',
  verifiedAt: '2026-09-25',
  sections: ['1.3', '1.4', '1.5', '4.1.2', '5.1', '5.2.2'],
};

const WAF_2026_SOURCE: RulebookSource = {
  authority: 'WAF',
  title: 'WAF Rules & Regulations (version 2026)',
  url: 'https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf',
  verifiedAt: '2026-12-19',
  sections: [
    '1.2',
    '1.3',
    '1.4',
    '1.5',
    '2.1-2.3',
    '2.13',
    '4.1.4',
    '4.1.4.1',
    '5.3.2',
    '5.3.4',
    '5.3.6',
    '5.4',
    '6',
    '7',
    '8',
  ],
};

const ARMLIFTING_USA_SOURCE: RulebookSource = {
  authority: 'Armlifting USA',
  title: '2026 World Super Series Rules',
  url: 'https://armliftingusa.com/world-super-series-rules-1',
  verifiedAt: '2026-09-25',
  sections: ['Axle/Saxon unlimited attempts', 'Grandfather Clock'],
};

const ARMLIFTING_USA_WORLDS_SOURCE: RulebookSource = {
  authority: 'Armlifting USA',
  title: '2026 World Championships event information',
  url: 'https://armliftingusa.com/2026-world-championships',
  verifiedAt: '2026-09-25',
  sections: ['Axle/Saxon unlimited attempts', 'Grandfather Clock'],
};

const WAF_RULES: WafRuleset = {
  kind: 'waf',
  version: '2025',
  categories: WAF_2025_CATEGORIES,
  leftAndRightSeparateDays: true,
  weighIn: {
    clothingAllowanceKg: 0,
    approvedScaleRequired: true,
    windowHoursBeforeCompetition: { min: 24, max: 30 },
    artificialLimbsIncludedRequired: true,
    weightMustRegisterToZero: true,
  },
  bracket: {
    format: 'double_elimination',
    lossesToEliminate: 2,
    seeding: 'none',
    draw: 'luck_of_draw',
    firstRoundSameCountry: 'avoid_if_possible',
    rematch: 'avoid_except_place_standing',
    callToTableSeconds: 60,
    boutTimeLimit: 'none',
  },
  sourceSections: ['1.1', '1.3', '1.4', '1.5', '4.1.2', '5.1', '5.2.2', '5.2.6'],
};

const WAF_2026_RULES: WafRuleset = {
  kind: 'waf',
  version: '2026',
  categories: WAF_2026_CATEGORIES,
  leftAndRightSeparateDays: true,
  weighIn: {
    clothingAllowanceKg: 0,
    approvedScaleRequired: true,
    windowHoursBeforeCompetition: { min: 24, max: 30 },
    artificialLimbsIncludedRequired: true,
    weightMustRegisterToZero: true,
    maxWeightClassJump: 1,
  },
  bracket: {
    format: 'double_elimination',
    lossesToEliminate: 2,
    seeding: 'none',
    draw: 'luck_of_draw',
    firstRoundSameCountry: 'avoid_if_possible',
    rematch: 'avoid_except_place_standing',
    callToTableSeconds: 60,
    boutTimeLimit: 'none',
  },
  multiEntryRules: [
    'sub_junior_15_cannot_register_in_other_classes',
    'junior_18_cannot_register_in_youth_23_may_register_in_senior',
    'youth_23_may_register_in_senior',
    'masters_40_plus_only_own_age_group_or_senior',
    'para_only_para_classes_not_able_athletes',
  ],
  generalRules: WAF_2026_GENERAL_RULES,
  paraRules: WAF_2026_PARA_RULES,
  universalWords: WAF_2026_UNIVERSAL_WORDS,
  warnings: WAF_2026_WARNINGS,
  fouls: WAF_2026_FOULS,
  sourceSections: [
    '1.2',
    '1.3',
    '1.4',
    '1.5',
    '2.1-2.3',
    '2.13',
    '4.1.4',
    '4.1.4.1',
    '5.3.2',
    '5.3.4',
    '5.3.6',
    '5.4',
    '6',
    '7',
    '8',
  ],
};

const ARMLIFTING_USA_PROTOCOLS: readonly ImplementProtocol[] = [
  {
    id: 'axle-unlimited-2026',
    implement: 'apollon_axle',
    name: 'Axle 2026 event-specific unlimited attempts',
    eventExampleId: 'axle-saxon-unlimited-2026',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'not_specified',
    },
    sourceSections: ['Axle/Saxon unlimited attempts'],
    verified: true,
  },
  {
    id: 'saxon-unlimited-2026',
    implement: 'saxon_bar',
    name: 'Saxon 2026 event-specific unlimited attempts',
    eventExampleId: 'axle-saxon-unlimited-2026',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'not_specified',
    },
    sourceSections: ['Axle/Saxon unlimited attempts'],
    verified: true,
  },
  {
    id: 'grandfather-clock-three-2026',
    implement: 'grandfather_clock',
    name: 'Grandfather Clock 2026 event-specific three increasing weights',
    eventExampleId: 'grandfather-clock-2026',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'three_increasing_weights',
      maxAttempts: 3,
      timeLimitSeconds: 60,
      missConsequence: 'not_specified',
      weightOrder: 'increasing',
    },
    sourceSections: ['Grandfather Clock'],
    verified: true,
  },
];

const ARMLIFTING_USA_RULES: ArmliftingUsaRuleset = {
  kind: 'armlifting_usa',
  version: '2026',
  protocols: ARMLIFTING_USA_PROTOCOLS,
  globalRulesDefined: false,
  sourceSections: ['2026 World Super Series Rules', '2026 event examples'],
};

export const WAF_2025_SNAPSHOT: RulebookSnapshot = {
  schemaVersion: 1,
  id: 'waf-2025',
  authority: 'WAF',
  version: '2025',
  title: 'WAF Rules & Regulations snapshot 2025',
  scope: 'waf_championships',
  verifiedAt: '2026-09-25',
  sources: [WAF_SOURCE],
  limitations: [
    'The snapshot is limited to the cited WAF 2025 sections and does not replace event-specific instructions.',
    'A missing or unlisted category is not treated as an inferred global category.',
  ],
  rules: WAF_RULES,
};

export const WAF_2026_SNAPSHOT: RulebookSnapshot = {
  schemaVersion: 1,
  id: 'waf-2026',
  authority: 'WAF',
  version: '2026',
  title: 'WAF Rules & Regulations (version 2026) snapshot',
  scope: 'waf_championships',
  verifiedAt: '2026-12-19',
  sources: [WAF_2026_SOURCE],
  limitations: [
    'Snapshot ограничен разделами 1.2–1.5, 2.1–2.3, 2.13, 4.1.4–4.1.4.1, 5.3.2, 5.3.4, 5.3.6; разделы 1.2, 2.13, 4.1.4–4.1.4.1, 5.3.2, 5.3.4, 5.3.6, 5.4, 6–8 перенесены в правила/подсказки (общие правила, Para-правила, универсальные слова, предупреждения, фолы, ремень). Разделы 5.1–5.2, 5.3.1, 5.3.3, 5.3.5, 9, а также правила сетки и ведения поединков 2026 не перепроверялись.',
    'В PDF WAF 2026 нумерация §5.3 содержит опечатки (внутри §5.3 повторяются 5.2.3, 5.2.4 и 5.3.1, а номер 5.3.2 встречается дважды — у back pressure и у pin); перенесённые пункты сопоставлены по тексту и порядку.',
    'Поправок (amendments) к WAF 2026 на официальной странице правил и в поиске по сайту WAF на 2026-12-19 не найдено; старая ссылка на PDF за май 2026 (…/2026/05/2026-WAF-Rules.pdf) на странице правил возвращает 404, актуальный файл — …/2026/10/2026-WAF-Rules.pdf (Last-Modified 2026-10-23, 457056 байт, 19 PDF-страниц).',
    'Женские категории 60+/70+, PIDH и CPD в правилах WAF 2026 не перечислены (указаны только мужские); Junior 23 для PIDH/CPD/CPU в правилах не перечислены.',
    '§5.3.4 описывает спортивное последствие травмы, а не медицинскую рекомендацию: приложение не поощряет продолжать соревнование с травмой (см. WAF_2026_INJURY_SAFETY_NOTE).',
    'Snapshot не заменяет event-specific инструкции организаторов; отсутствующая в правилах категория не выводится как глобальная.',
  ],
  rules: WAF_2026_RULES,
};

export const ARMLIFTING_USA_2026_SNAPSHOT: RulebookSnapshot = {
  schemaVersion: 1,
  id: 'armlifting-usa-2026-examples',
  authority: 'Armlifting USA',
  version: '2026',
  title: 'Armlifting USA 2026 event-specific examples',
  scope: 'event_specific_examples',
  verifiedAt: '2026-09-25',
  sources: [ARMLIFTING_USA_SOURCE, ARMLIFTING_USA_WORLDS_SOURCE],
  limitations: [
    'These are event-specific examples, not a global Armlifting USA rulebook.',
    'No global weight classes, attempt order, or miss consequences are inferred for other events.',
    'Grandfather Clock miss consequence is not encoded because it is not specified in the source snapshot.',
  ],
  rules: ARMLIFTING_USA_RULES,
};

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (value === null || typeof value !== 'object') return value;
  const objectValue = value as object;
  if (seen.has(objectValue)) return value;
  seen.add(objectValue);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key], seen);
  }
  return Object.freeze(value);
}

export function createRulebookRegistry(snapshots: readonly RulebookSnapshot[]): RulebookRegistry {
  const unique = new Map<string, RulebookSnapshot>();
  for (const snapshot of snapshots) {
    if (!unique.has(snapshot.id)) unique.set(snapshot.id, snapshot);
  }
  return deepFreeze({ schemaVersion: 1 as const, snapshots: [...unique.values()] });
}

export const ARM_RULEBOOK_REGISTRY: RulebookRegistry = createRulebookRegistry([
  WAF_2026_SNAPSHOT,
  WAF_2025_SNAPSHOT,
  ARMLIFTING_USA_2026_SNAPSHOT,
]);

export function getRulebookSnapshot(
  id: string,
  registry: RulebookRegistry = ARM_RULEBOOK_REGISTRY,
): RulebookSnapshot | null {
  return registry.snapshots.find((snapshot) => snapshot.id === id) ?? null;
}

export function getRulebookSnapshotFor(
  authority: RulebookAuthority,
  version: string,
  registry: RulebookRegistry = ARM_RULEBOOK_REGISTRY,
): RulebookSnapshot | null {
  return (
    registry.snapshots.find((snapshot) => snapshot.authority === authority && snapshot.version === version) ?? null
  );
}

export function getImplementProtocol(snapshot: RulebookSnapshot, protocolId: string): ImplementProtocol | null {
  if (snapshot.rules.kind !== 'armlifting_usa') return null;
  return snapshot.rules.protocols.find((protocol) => protocol.id === protocolId) ?? null;
}

export function getImplementProtocolFor(
  snapshot: RulebookSnapshot,
  implement: ArmliftingUsaImplement,
): ImplementProtocol | null {
  if (snapshot.rules.kind !== 'armlifting_usa') return null;
  return snapshot.rules.protocols.find((protocol) => protocol.implement === implement) ?? null;
}
