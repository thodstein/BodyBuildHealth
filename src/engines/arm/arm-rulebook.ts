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

export type ArmliftingUsaImplement =
  | 'axle_60mm'
  | 'sse_anvil'
  | 'saxon_bar_2x5'
  | 'saxon_bar_3x4'
  | 'grandfather_clock'
  | 'raptor_175'
  | 'country_crush_2'
  | 'blue_fat_gripz'
  | 'hub_freestyle';
export type ArmliftingAttemptMode = 'unlimited' | 'three_increasing_weights' | 'one_minute_max' | 'medley_60s';
export type ArmliftingMissConsequence = 'eliminate_from_event' | 'no_elimination' | 'not_specified';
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

export interface ArmliftingCompensatoryTimeRule {
  readonly groupSize: 3 | 4 | 5;
  readonly minutes: number;
}

/** Структурированные правила FLIGHTS AND ROUNDS (Armlifting USA General Rules, edited 12/7/25). */
export interface ArmliftingFlightsAndRoundsRules {
  readonly rounds: 3;
  readonly maxFlightSize: 14;
  readonly flightsByWeightClassIfPossible: true;
  readonly groupFormation: {
    readonly mayFormAtSessionLifters: 10;
    readonly requiredAtSessionLifters: 15;
    readonly approximatelyEqualSize: true;
  };
  readonly openingAttemptAtWeighIn: true;
  readonly attemptSubmissionSeconds: 60;
  readonly submissionClockStarts: 'lights_activated';
  readonly missedSubmission: {
    readonly incrementKg: 2.5;
    readonly incrementLb: 5;
    readonly afterFailedAttempt: 'failed_weight';
  };
  readonly secondRoundChangeAllowed: false;
  readonly firstAttemptChangesAllowed: 1;
  readonly firstAttemptChange: {
    readonly direction: 'higher_or_lower';
    readonly firstGroupDeadlineMinutesBeforeRound: 3;
    readonly followingGroupsDeadlineAttemptsBeforePreviousGroupEnd: 3;
    readonly afterLateAnnouncementSeconds: 60;
  };
  readonly thirdRoundDeadliftChangesAllowed: 2;
  readonly thirdRoundChangeCondition: 'not_called_to_bar';
  readonly weightOrder: 'chosen_weight_rising_bar';
  readonly tieBreak: 'lowest_lot_number_drawn_at_weigh_in';
  readonly lowerWithinRound: false;
  readonly compensatoryTime: {
    readonly appliesBelowGroupSize: 6;
    readonly byGroupSize: readonly ArmliftingCompensatoryTimeRule[];
    readonly maxMinutesAtRoundEnd: 3;
    readonly selfFollowingMaxMinutes: 3;
    readonly reloadAfterCompensatoryThenOneMinuteToBegin: true;
  };
  readonly followingSelfClockMinutes: {
    readonly self: 4;
    readonly lastButOne: 3;
    readonly lastButTwo: 2;
    readonly others: 1;
  };
  readonly incorrectLoadOrEquipmentFailure: {
    readonly furtherAttemptAtCorrectWeight: true;
    readonly extraAttemptAtEndOfRound: true;
    readonly lastLifterRestMinutes: 3;
  };
  readonly notSpecified: readonly string[];
}

export interface ArmliftingUsaRuleset {
  readonly kind: 'armlifting_usa';
  readonly version: '2026';
  readonly protocols: readonly ImplementProtocol[];
  readonly globalRulesDefined: boolean;
  /** Concise verified summary of the Armlifting USA General Rules (Google Doc, edited 12/7/25). */
  readonly generalRules: readonly string[];
  /** Структурированные детали формата FLIGHTS AND ROUNDS из General Rules. */
  readonly flightsAndRounds: ArmliftingFlightsAndRoundsRules;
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

const ARMLIFTING_USA_GENERAL_RULES_SOURCE: RulebookSource = {
  authority: 'Armlifting USA',
  title: 'Armlifting USA - General Rules (Google Doc, edited 12/7/25)',
  url: 'https://docs.google.com/document/d/e/2PACX-1vRRbEAHqoNH_JR9np5guU59drJMsCKMisxeEC2wlqVkI6hJNqj4zMyRCUxItpfgSueqFR844SB5iarH/pub',
  verifiedAt: '2026-12-19',
  sections: [
    'age/divisions (Open 13+, Teen 13–19, Master I–IV 50–80+)',
    'weight classes (men 60–125/125+, women 55–100/100+)',
    'formats (LAST MAN STANDING, RISING BAR, FLIGHTS AND ROUNDS)',
    'FLIGHTS AND ROUNDS (3 rounds, flights <= 14, groups at 10+/15+, 1-minute attempt submission, +2.5 kg (5 lb) on missed submission, remaining-failed-attempt weight, rising-bar order + lowest lot number, first-attempt change, third-round deadlift changes, compensatory time <6 lifters, following-self clock, faulty-load extra attempt)',
    'equipment/technique (wrist wraps not allowed; chalk only; no body support/hitching)',
    'records (0.25 kg / 0.1 lb increment; calibrated or weighed plates)',
    'no video protest or challenge of a referee decision',
  ],
};

const ARMLIFTING_USA_SOURCE: RulebookSource = {
  authority: 'Armlifting USA',
  title: '2026 World Super Series Rules',
  url: 'https://armliftingusa.com/world-super-series-rules-1',
  verifiedAt: '2026-12-19',
  sections: [
    'Stage 1 events',
    'Stage 2 events',
    'attempts (host may limit)',
    'weight increases (no minimum; host may disclose)',
    'miss = done / no lower weight',
  ],
};

const ARMLIFTING_USA_WORLDS_SOURCE: RulebookSource = {
  authority: 'Armlifting USA',
  title: '2026 World Championships event information',
  url: 'https://armliftingusa.com/2026-world-championships',
  verifiedAt: '2026-12-19',
  sections: ['60mm Axle max', 'SSE Anvil max', '2"x5" Saxon Bar DL Medley'],
};

const ARMLIFTING_USA_IMPLEMENT_DOCS_SOURCE: RulebookSource = {
  authority: 'Armlifting USA',
  title: 'Armlifting USA rules page and per-implement rule documents (Google Docs / Drive PDFs)',
  url: 'https://armliftingusa.com/rules',
  verifiedAt: '2026-12-19',
  sections: [
    'General Rules Google Doc (edited 12/7/25)',
    '1.75" Raptor rules',
    'Rolling Thunder rules',
    'Saxon Bar 3"x4" rules (PDF + Google Doc)',
    'Hub and Freestyle Hub rules',
    'GFC/Hilt rules',
    'Country Crush rules',
    'Blue Fat Gripz DOH rules',
    '2026 Worlds 60mm Axle, SSE Anvil and 2"x5" Saxon Bar DL Medley PDFs/Doc',
  ],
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
    id: 'worlds-axle-60mm-2026',
    implement: 'axle_60mm',
    name: '2026 Worlds 60mm Axle max',
    eventExampleId: 'armlifting-usa-2026-worlds',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'one_minute_max',
      maxAttempts: 1,
      timeLimitSeconds: 60,
      missConsequence: 'not_specified',
      weightOrder: 'not_specified',
    },
    sourceSections: [
      '2026 World Championships event information: 60mm (2 3/8") Axle for max',
      '2026 Worlds 60mm Axle PDF: full-size IWF/IPF 450mm plates; time starts when the athlete is called, athletes have 60 seconds to complete the lift; DOH knuckles forward; thumbless and hook grips prohibited; no knee rebending at lockout; no video appeal',
      '2026 Worlds 60mm Axle PDF: 60 seconds to complete the lift after the athlete is called; the document states no multiple-attempts procedure and no miss consequence, so neither is inferred',
    ],
    verified: true,
  },
  {
    id: 'worlds-sse-anvil-2026',
    implement: 'sse_anvil',
    name: '2026 Worlds SSE (Staniewicz) Anvil max',
    eventExampleId: 'armlifting-usa-2026-worlds',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'not_specified',
    },
    sourceSections: [
      '2026 World Championships event information: Staniewicz (SSE) Anvil for max',
      '2026 Worlds SSE (Staniewicz) Anvil PDF: official SSE Anvil, Olympic loading pin <= 15", carabiner; thumbless not permitted; extremely wide sumo stance not permitted; off hand may not contact body; weight may spin but no down signal if spinning at lockout; incidental leg/plate contact allowed but supporting weight on legs prohibited; blocks under feet allowed; no video appeal',
      '2026 Worlds SSE (Staniewicz) Anvil PDF: "The lifter is given 1 minute to complete the lift after his/her name is called; during that minute, there is no limit to how many times the lifter may try to complete the lift. If a lifter fails to complete a lift, the lifter has no further attempts."',
    ],
    verified: true,
  },
  {
    id: 'worlds-saxon-medley-2x5-2026',
    implement: 'saxon_bar_2x5',
    name: '2026 Worlds 2"x5" Saxon Bar DL Medley',
    eventExampleId: 'armlifting-usa-2026-worlds',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'medley_60s',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'no_elimination',
      weightOrder: 'not_specified',
    },
    sourceSections: [
      '2026 World Championships event information: 2"x5" Saxon Bar DL Medley',
      '2026 Worlds 2"x5" Saxon Bar DL Medley (Google Doc): 2"x5" Saxon Bar, IWF/IPF 450mm plates calibrated/weighed; time starts when the athlete is called, athletes have 60 seconds to complete the lift; DOH knuckles forward; hands/fingers may not go underneath the bar (violation = disqualified from event); head up, hips/knees locked, shoulders back, wait for down signal',
      'Medley (Google Doc): usually 3 loading pins/bars; on GO attempt the 1st pin/bar; athletes that cannot do the 2nd pin/bar may go back to the 1st and perform reps; 1 rep on the second pin beats 100 reps on the first pin/bar; usually 60-second time limit; a missed higher pin does not eliminate and the athlete may return to the prior pin',
      'Medley scoring (Google Doc): more implements always scores ahead; completing all three allows reps on the final implement to increase score up to max 100 points; 50/70/80 points for the 1st/2nd/3rd implement completed; group-best gets 100',
    ],
    verified: true,
  },
  {
    id: 'super-series-raptor-175-2026',
    implement: 'raptor_175',
    name: '2026 World Super Series Stage 1: One Hand 1.75" Raptor DL',
    eventExampleId: 'armlifting-usa-2026-super-series-stage-1',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    },
    sourceSections: [
      '2026 World Super Series Rules: Stage 1 event — One Hand 1.75" Raptor DL; all for max weight in one minute; "When you miss, you are done and may not go to a lower weight."; "An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited to a certain number."; "There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited to a certain number."',
      '1.75" Raptor rules: authentic current implement; 10–15" loading pin; center grab, handle approx parallel; thumbless NOT permitted; hook grip NOT permitted; off hand clear; contact with non-revolving portion disqualifies; dragging hand/handle up leg = no lift; "The athlete has 60 seconds to complete the lift once their name is called."',
    ],
    verified: true,
  },
  {
    id: 'super-series-saxon-3x4-2026',
    implement: 'saxon_bar_3x4',
    name: '2026 World Super Series Stage 1: 3"x4" Saxon Bar DL',
    eventExampleId: 'armlifting-usa-2026-super-series-stage-1',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    },
    sourceSections: [
      '2026 World Super Series Rules: Stage 1 event — 3"x4" Saxon Bar DL; all for max weight in one minute; "When you miss, you are done and may not go to a lower weight."; "An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited to a certain number."; "There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited to a certain number."',
      'Saxon Bar 3"x4" rules (PDF + Google Doc): DOH knuckles forward; hands/fingers may not go underneath the bar; rebending knees prohibited; PDF says 60 seconds to begin the lift after the bar is loaded, Google Doc says 60 seconds to complete the lift after the athlete is called',
    ],
    verified: true,
  },
  {
    id: 'super-series-grandfather-clock-2026',
    implement: 'grandfather_clock',
    name: '2026 World Super Series Stage 1: Rogue Grandfather Clock DL',
    eventExampleId: 'armlifting-usa-2026-super-series-stage-1',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    },
    sourceSections: [
      '2026 World Super Series Rules: Stage 1 event — Rogue Grandfather Clock DL; all for max weight in one minute; "When you miss, you are done and may not go to a lower weight."; "An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited to a certain number."; "There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited to a certain number."',
      'GFC/Hilt rules (Google Doc): authentic Rogue Grandfather Clock or Grip Genie Hilt; loading pin <= 15"; thumbless not permitted; fingers may not go under the bottom; off hand may not contact body; weight may spin, no down signal if spinning at lockout; incidental leg/plate contact allowed but supporting weight on legs prohibited; blocks under feet allowed; no video appeal',
      'GFC/Hilt rules (Google Doc): "1 minute after his/her name is called; during that minute, there is no limit to how many times the lifter may try to complete the lift. If a lifter fails to complete a lift, the lifter has no further attempts."',
    ],
    verified: true,
  },
  {
    id: 'super-series-country-crush-2026',
    implement: 'country_crush_2',
    name: '2026 World Super Series Stage 2: 2" Country Crush DL',
    eventExampleId: 'armlifting-usa-2026-super-series-stage-2',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    },
    sourceSections: [
      '2026 World Super Series Rules: Stage 2 event — 2" Country Crush DL; all for max weight in one minute; "When you miss, you are done and may not go to a lower weight."; "An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited to a certain number."; "There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited to a certain number."',
      'Country Crush rules: authentic current handle; 15" loading pin; center grab, handle approx parallel; thumbless not permitted; body contact prohibited except incidental; dragging up leg = no lift; 1 minute after name called with no limit on tries in that minute; fail = no further attempts',
    ],
    verified: true,
  },
  {
    id: 'super-series-blue-fat-gripz-2026',
    implement: 'blue_fat_gripz',
    name: '2026 World Super Series Stage 2: Two Hand DOH Blue Fat Gripz DL',
    eventExampleId: 'armlifting-usa-2026-super-series-stage-2',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    },
    sourceSections: [
      '2026 World Super Series Rules: Stage 2 event — Two Hand DOH Blue Fat Gripz DL; all for max weight in one minute; "When you miss, you are done and may not go to a lower weight."; "An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited to a certain number."; "There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited to a certain number."',
      'Blue Fat Gripz DOH rules: genuine Blue Fat Gripz; bar 20 kg or 45 lb, diameter >= 27 mm; DOH knuckles forward; thumbless and hook grips prohibited; resting on thighs or downward movement disqualify; sumo allowed',
    ],
    verified: true,
  },
  {
    id: 'super-series-freestyle-hub-2026',
    implement: 'hub_freestyle',
    name: '2026 World Super Series Stage 2: Freestyle Hub DL (Grip Genie / IronMind)',
    eventExampleId: 'armlifting-usa-2026-super-series-stage-2',
    scope: 'event_specific',
    attemptPolicy: {
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    },
    sourceSections: [
      '2026 World Super Series Rules: Stage 2 event — Grip Genie/IronMind Hub (Freestyle) DL; all for max weight in one minute; "When you miss, you are done and may not go to a lower weight."; "An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited to a certain number."; "There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited to a certain number."',
      'Freestyle Hub rules (Google Doc): Grip Genie or IronMind Hub; fingers in any combination above the flange/around the perimeter (not inside the circle); not all fingers must touch at start; 10–15" loading pin; 1 minute after name called with no limit on tries in that minute',
    ],
    verified: true,
  },
];

/**
 * Armlifting USA - General Rules (Google Doc, edited 12/7/25), FLIGHTS AND
 * ROUNDS section: структурированная выжимка проверенных пунктов (live 2026-12-19).
 * Нотацию источника «2.5kg (5#)» кодируем как 2.5 кг (5 lb).
 */
export const ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS: ArmliftingFlightsAndRoundsRules = {
  rounds: 3,
  maxFlightSize: 14,
  flightsByWeightClassIfPossible: true,
  groupFormation: {
    mayFormAtSessionLifters: 10,
    requiredAtSessionLifters: 15,
    approximatelyEqualSize: true,
  },
  openingAttemptAtWeighIn: true,
  attemptSubmissionSeconds: 60,
  submissionClockStarts: 'lights_activated',
  missedSubmission: {
    incrementKg: 2.5,
    incrementLb: 5,
    afterFailedAttempt: 'failed_weight',
  },
  secondRoundChangeAllowed: false,
  firstAttemptChangesAllowed: 1,
  firstAttemptChange: {
    direction: 'higher_or_lower',
    firstGroupDeadlineMinutesBeforeRound: 3,
    followingGroupsDeadlineAttemptsBeforePreviousGroupEnd: 3,
    afterLateAnnouncementSeconds: 60,
  },
  thirdRoundDeadliftChangesAllowed: 2,
  thirdRoundChangeCondition: 'not_called_to_bar',
  weightOrder: 'chosen_weight_rising_bar',
  tieBreak: 'lowest_lot_number_drawn_at_weigh_in',
  lowerWithinRound: false,
  compensatoryTime: {
    appliesBelowGroupSize: 6,
    byGroupSize: [
      { groupSize: 5, minutes: 1 },
      { groupSize: 4, minutes: 2 },
      { groupSize: 3, minutes: 3 },
    ],
    maxMinutesAtRoundEnd: 3,
    selfFollowingMaxMinutes: 3,
    reloadAfterCompensatoryThenOneMinuteToBegin: true,
  },
  followingSelfClockMinutes: {
    self: 4,
    lastButOne: 3,
    lastButTwo: 2,
    others: 1,
  },
  incorrectLoadOrEquipmentFailure: {
    furtherAttemptAtCorrectWeight: true,
    extraAttemptAtEndOfRound: true,
    lastLifterRestMinutes: 3,
  },
  notSpecified: [
    'Компенсационное время для групп из 1–2 атлетов: в документе перечислены только группы 5/4/3 (+1/+2/+3 мин) и общий максимум 3 мин в конце раунда — нет данных, не выводим.',
    'Точные окна/порядок объявлений спикера после дедлайнов смены первого веса сверх указанных 3 мин / 3 попыток / 1 мин — нет данных, детали на усмотрение организаторов.',
  ],
};

/**
 * Компенсационное время FLIGHTS AND ROUNDS по размеру группы (Armlifting USA
 * General Rules, edited 12/7/25): групп <6 — 5→1 мин, 4→2 мин, 3→3 мин;
 * 6+ → 0. Для 1–2 атлетов документ значение не задаёт → null (нет данных;
 * общий максимум в конце раунда — 3 мин, но конкретное число не выдумываем).
 */
export function armliftingFlightsRoundsCompensatoryMinutes(groupSize: number): number | null {
  const n = Math.floor(Number(groupSize));
  if (!Number.isFinite(n) || n < 1) return null;
  if (n >= 6) return 0;
  if (n === 5) return 1;
  if (n === 4) return 2;
  if (n === 3) return 3;
  return null;
}

/**
 * Порядок подъёма в раунде FLIGHTS AND ROUNDS: по заявленному весу (по
 * возрастанию, rising bar); при равном весе — меньший номер жребия (lot number),
 * вытянутый на взвешивании, поднимает первым. Чистая детерминированная функция.
 */
export function compareArmliftingFlightsRoundsOrder(
  a: { weightKg: number; lotNumber: number },
  b: { weightKg: number; lotNumber: number },
): number {
  const wa = Number.isFinite(Number(a?.weightKg)) ? Number(a.weightKg) : Number.POSITIVE_INFINITY;
  const wb = Number.isFinite(Number(b?.weightKg)) ? Number(b.weightKg) : Number.POSITIVE_INFINITY;
  if (wa !== wb) return wa < wb ? -1 : 1;
  const la = Number.isFinite(Number(a?.lotNumber)) ? Number(a.lotNumber) : Number.POSITIVE_INFINITY;
  const lb = Number.isFinite(Number(b?.lotNumber)) ? Number(b.lotNumber) : Number.POSITIVE_INFINITY;
  if (la === lb) return 0;
  return la < lb ? -1 : 1;
}

/**
 * Вес следующей попытки FLIGHTS AND ROUNDS при минутном лимите заявки
 * (Armlifting USA General Rules, edited 12/7/25):
 *  - заявка передана → берётся заявленный вес;
 *  - заявки нет после успешной (или с неизвестным исходом) предыдущей попытки →
 *    +2.5 кг (5 lb) к предыдущему весу;
 *  - заявки нет после неудачной попытки (атлет не выбыл) → снаряд грузится на
 *    прежний (неудачный) вес.
 * Без веса заявки и без предыдущего веса → null + «нет данных».
 */
export function armliftingFlightsRoundsNextAttemptWeight(input: {
  submittedKg?: number | null;
  previousAttemptKg?: number | null;
  previousAttemptSuccess?: boolean | null;
}): {
  nextWeightKg: number | null;
  appliedRule: 'submitted' | 'increment_2_5kg' | 'repeat_failed_weight' | 'none';
  note: string;
} {
  const submitted = Number(input?.submittedKg);
  if (Number.isFinite(submitted) && submitted > 0) {
    return {
      nextWeightKg: Math.round(submitted * 100) / 100,
      appliedRule: 'submitted',
      note: 'Заявленный вес передан в течение 1 минуты — грузится он.',
    };
  }
  const prev = Number(input?.previousAttemptKg);
  if (Number.isFinite(prev) && prev > 0) {
    if (input?.previousAttemptSuccess === false) {
      return {
        nextWeightKg: Math.round(prev * 100) / 100,
        appliedRule: 'repeat_failed_weight',
        note: 'Заявки нет после неудачной попытки (не выбыл) — снаряд грузится на прежний (неудачный) вес (General Rules, Flights and Rounds).',
      };
    }
    return {
      nextWeightKg: Math.round((prev + 2.5) * 100) / 100,
      appliedRule: 'increment_2_5kg',
      note: 'Заявки нет в течение 1 минуты — +2.5 кг (5 lb) к следующей попытке (General Rules, Flights and Rounds).',
    };
  }
  return {
    nextWeightKg: null,
    appliedRule: 'none',
    note: 'Нет данных: нужен заявленный вес или предыдущая попытка.',
  };
}

/** Armlifting USA - General Rules (Google Doc, edited 12/7/25): concise verified summary. */
export const ARMLIFTING_USA_2026_GENERAL_RULES: readonly string[] = [
  'Age divisions (calendar years): Open from the day the athlete turns 13; Teen from 13 through the full calendar year of age 19; Master I 50–59, Master II 60–69, Master III 70–79, Master IV 80+. "Novice" is mentioned but not defined.',
  'Weight classes: Men 60, 70, 80, 90, 100, 110, 125, 125+ kg; Women 55, 60, 70, 80, 90, 100, 100+ kg; organizers may combine classes.',
  'Formats: LAST MAN STANDING (opening weight mandatory; 1 minute after name called with no limit to tries within that minute; fail = no further attempts), RISING BAR (opening weight then subsequent attempts on success; 4 attempts max if successful; fail = no further attempts), FLIGHTS AND ROUNDS (3 rounds in flights by weight class if possible, flights <= 14 athletes; groups of approximately equal size may be formed at 10+ lifters in a session and must be formed at 15+; opening attempt for all three lifts declared at weigh-in; 2nd/3rd attempts submitted within 1 minute of completing the preceding attempt — clock starts when lights activate; no submission = +2.5 kg (5 lb) increase on the next attempt, or the failed weight if the previous attempt failed and the lifter is not eliminated; 2nd-round weights cannot be changed; one change of the first attempt per lift is allowed (higher or lower), and up to two changes of the third-round deadlift attempt before the lifter is called to the loaded bar; lifting order within a round by chosen weight on a rising bar, equal weights broken by the lowest lot number drawn at weigh-in; no lowering the bar within a round except corrected loading errors at round end; compensatory time for groups under 6 lifters: 5 = +1 min, 4 = +2 min, 3 = +3 min, max 3 min at the end of a round, then reload and 1 minute to begin; lifters following themselves have 4 minutes on the clock, last-but-one 3 min, last-but-two 2 min, others 1 min; faulty loading/spotter/equipment failure grants a further attempt at the correct weight at the end of the round, with 3 min rest for the last lifter).',
  'Wrist wraps are NOT allowed in all disciplines; ordinary chalk (magnesium carbonate) may be used on hands; no implement may be supported by the body; no hitching to lockout; downward movement requires a restart if time permits.',
  'World records: minimum increment 0.25 kg or 0.1 lb; calibrated or weighed plates required for records. No video protest or challenge of a referee decision is allowed in any discipline.',
  'Traditional disciplines: Round = DOH Axle DL/rolling handle or similar; Rectangle = Saxon Bar/pinch block; Vertical = Rogue Grandfather Clock/Anvil; Hub, Silver Bullet, or a medley may be added.',
  'Overall scoring: percentage-based — the event winner’s winning weight/time is 100 points and other results scale from it; highest total wins. Overall tie: lower body weight at weigh-in places higher (the document also states lighter places above heavier and exact ties go to the athlete who lifted first). Leaderboard results and American/World records must be set on Official Equipment.',
  'Silver Bullet inclusion scoring: any of 11 CoC grippers (Guide→#4), poundage/difficulty proportion vs #4, boundary scores #4 94, #3.5 83, #3 71, #2.5 59, #2 50, #1.5 42, #1 36, #0.5 30, Trainer 25, Sport 19, Guide 8; best time in a gripper range anchors that range and other times scale relative to it and the overall best to 100 points.',
  'Technique nuance: an implement may incidentally contact the body at lockout if the stance/anatomy create that circumstance, but the legs may never re-bend to support the implement; ordinary chalk is allowed, liquid chalk and tacky are disallowed; in one-arm lifts the non-lifting arm may not brace or support.',
];

const ARMLIFTING_USA_RULES: ArmliftingUsaRuleset = {
  kind: 'armlifting_usa',
  version: '2026',
  protocols: ARMLIFTING_USA_PROTOCOLS,
  globalRulesDefined: true,
  generalRules: ARMLIFTING_USA_2026_GENERAL_RULES,
  flightsAndRounds: ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS,
  sourceSections: [
    'Armlifting USA - General Rules (edited 12/7/25)',
    '2026 World Championships event information',
    '2026 World Super Series Rules',
    'per-implement rule documents (Google Docs / Drive PDFs)',
  ],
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
  title: 'Armlifting USA 2026 rules snapshot (General Rules, Worlds, World Super Series)',
  scope: 'event_specific_examples',
  verifiedAt: '2026-12-19',
  sources: [
    ARMLIFTING_USA_GENERAL_RULES_SOURCE,
    ARMLIFTING_USA_WORLDS_SOURCE,
    ARMLIFTING_USA_SOURCE,
    ARMLIFTING_USA_IMPLEMENT_DOCS_SOURCE,
  ],
  limitations: [
    'Scope: only the cited verified rules are encoded (concise General Rules summary + the listed 2026 Worlds / 2026 World Super Series event protocols); rules, divisions, formats or events not covered by these cited documents are not inferred.',
    'Retrieval: live armliftingusa.com/rules stalled on 2026-12-19; official pages were read from Wayback snapshots archived 2026-09-05 (rules page, 2026 World Championships, 2026 World Super Series Rules), and the linked official Google Docs/Drive PDFs (General Rules Google Doc edited 12/7/25 and per-implement rules) were fetched live on 2026-12-19.',
    'Organizers may combine weight classes; Super Series hosts must disclose if the number of attempts is limited, and weight increases have no minimum unless the host discloses a limit.',
    'Not encoded: contest-running details outside the cited General Rules clauses (e.g. referee mechanics, Strongman LMS exception, bench-press single-lift notes), overall Silver Bullet table mechanics beyond the summary, Armlifting USA eligibility/registration categories, records leaderboards or host-specific substitutions. "Novice" is mentioned in the General Rules but is not defined.',
    'FLIGHTS AND ROUNDS (General Rules, edited 12/7/25, live 2026-12-19): structured rules encode 3 rounds, flights <= 14, group formation at 10+ (may) / 15+ (must), 1-minute 2nd/3rd attempt submission, +2.5 kg (5 lb) on a missed submission (or the failed weight after an unsuccessful attempt when not eliminated), one first-attempt change (higher or lower), two third-round deadlift changes before being called to the loaded bar, order by chosen weight on a rising bar with ties by lowest lot number drawn at weigh-in, and compensatory time for groups of 5 (+1 min), 4 (+2 min), 3 (+3 min) with a 3-minute maximum at the end of a round. Compensatory time for groups of 1–2 lifters is not specified in the document (нет данных) and is not inferred. The source writes the increment as "2.5kg (5#)" and mixes powerlifting-style bar/bench-press clauses; these are encoded as written without assuming applicability beyond organizers’ instructions.',
    'Master (division/world) vs individual leaderboard conflicts are not rulebook data and are not encoded; no records-page leaderboard was found for the Blue Fat Gripz DOH event.',
    'Archived 2026-09-05 snapshots may lag later edits and each protocol lists its own sourceSections; event-specific formats are not merged across documents (e.g. Worlds 2"x5" Saxon Medley vs Super Series 3"x4" Saxon Bar DL; the Worlds 60mm Axle document states no multiple-attempts clause and no miss consequence, so no consequence is inferred).',
    'The app models Worlds 60mm Axle as one max lift within 60 s (mode one_minute_max, maxAttempts 1); that single-attempt shape is an app model — the source only specifies 60 seconds to complete the lift after the athlete is called and gives no multiple-attempts procedure.',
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
