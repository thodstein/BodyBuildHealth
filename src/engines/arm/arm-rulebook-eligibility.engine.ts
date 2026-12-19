import {
  WAF_2026_SNAPSHOT,
  type ArmSex,
  type ArmSide,
  type RulebookSnapshot,
  type WafCategoryRule,
  type WafParaClass,
  type WafWeightClass,
  type WafAgeGroup,
} from './arm-rulebook';

export type WafEligibilityStatus = 'eligible' | 'ineligible' | 'needs_review';
export type WafEligibilityCheckStatus = 'pass' | 'fail' | 'review';

export interface WafTournamentEntry {
  readonly id: string;
  readonly name?: string;
  readonly sex: ArmSex;
  readonly ageYears: number;
  readonly bodyWeightKg: number;
  readonly arm: ArmSide;
  readonly paraClass?: WafParaClass;
  readonly requestedCategoryId?: string;
  readonly country?: string;
}

export interface WafWeighInRecord {
  readonly atIso: string;
  readonly bodyWeightKg: number;
  readonly approvedScale?: boolean;
  readonly clothingKg?: number;
  readonly artificialLimbsIncluded?: boolean;
}

export interface WafEligibilityContext {
  readonly competitionAtIso: string;
  readonly weighIn?: WafWeighInRecord;
}

export interface WafEligibilityCheck {
  readonly id: string;
  readonly status: WafEligibilityCheckStatus;
  readonly detail: string;
}

export interface WafEligibilityResult {
  readonly entryId: string;
  readonly status: WafEligibilityStatus;
  readonly selectedCategory: WafCategoryRule | null;
  readonly eligibleCategories: readonly WafCategoryRule[];
  readonly weightClass: WafWeightClass | null;
  readonly weighInHoursBefore: number | null;
  readonly checks: readonly WafEligibilityCheck[];
  readonly reasons: readonly string[];
}

const HOUR_MS = 60 * 60 * 1000;

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function parseIso(value: string): number | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function ageGroupFor(ageYears: number): WafAgeGroup | null {
  if (!Number.isFinite(ageYears) || ageYears < 14) return null;
  if (ageYears <= 15) return 'sub_junior_15';
  if (ageYears <= 18) return 'junior_18';
  if (ageYears <= 23) return 'youth_23';
  if (ageYears <= 39) return 'senior';
  if (ageYears <= 49) return 'masters_40_49';
  if (ageYears <= 59) return 'grand_masters_50_59';
  if (ageYears <= 69) return 'senior_grand_masters_60_69';
  return 'super_senior_grand_masters_70';
}

function ageMatchesCategory(ageYears: number, ageGroup: WafAgeGroup | null, category: WafCategoryRule): boolean {
  if (ageGroup === null) return false;
  const { minYears, maxYears } = category.ageRule;
  if (minYears !== null && ageYears < minYears) return false;
  if (maxYears !== null && ageYears > maxYears) return false;
  if (category.ageBand === 'para_adult') return ageYears >= 19;
  if (category.ageBand === 'para_junior_23') return ageYears >= 19 && ageYears <= 23;
  if (category.ageGroup === 'senior') return ageYears >= 16;
  return category.ageGroup === ageGroup;
}

function categoryMatchesEntry(
  entry: WafTournamentEntry,
  ageGroup: WafAgeGroup | null,
  category: WafCategoryRule,
): boolean {
  const paraClass = entry.paraClass ?? 'none';
  if (!category.sexes.includes(entry.sex)) return false;
  if (category.paraClass !== paraClass) return false;
  if (paraClass === 'none' && category.ageBand !== 'standard') return false;
  if (paraClass !== 'none' && category.ageBand === 'standard') return false;
  return ageMatchesCategory(entry.ageYears, ageGroup, category);
}

function preferredCategory(
  candidates: readonly WafCategoryRule[],
  ageGroup: WafAgeGroup | null,
  paraClass: WafParaClass,
): WafCategoryRule | null {
  if (candidates.length === 0) return null;
  if (paraClass !== 'none') {
    const paraBand = ageGroup === 'youth_23' ? 'para_junior_23' : 'para_adult';
    return candidates.find((category) => category.ageBand === paraBand) ?? candidates[0];
  }
  return candidates.find((category) => category.ageGroup === ageGroup) ?? candidates[0];
}

/**
 * 1.4.7: Sub-Junior 15 — только свой зачёт; Junior 18 — свой зачёт или Seniors
 * (Youth 23 нельзя); Youth 23 — свой зачёт или Seniors; Masters/Grand/Senior Grand/
 * Super Senior Grand — только свой возрастной зачёт или Seniors; Para — только Para-классы.
 */
function multiEntryAllowed(
  entry: WafTournamentEntry,
  ageGroup: WafAgeGroup | null,
  category: WafCategoryRule,
): boolean {
  const paraClass = entry.paraClass ?? 'none';
  if (paraClass !== 'none') return category.paraClass === paraClass;
  if (ageGroup === null) return false;
  if (ageGroup === 'sub_junior_15') return category.ageGroup === ageGroup;
  if (ageGroup === 'junior_18' || ageGroup === 'youth_23') {
    return category.ageGroup === ageGroup || category.ageGroup === 'senior';
  }
  if (ageGroup === 'senior') return category.ageGroup === 'senior';
  return category.ageGroup === ageGroup || category.ageGroup === 'senior';
}

function weightClassFor(category: WafCategoryRule, sex: ArmSex, weightKg: number): WafWeightClass | null {
  const classes = category.weightClassesBySex[sex] ?? [];
  return (
    classes.find((weightClass) => !weightClass.open && weightKg <= (weightClass.limitKg ?? Number.POSITIVE_INFINITY)) ??
    classes.find((weightClass) => weightClass.open) ??
    null
  );
}

function addCheck(checks: WafEligibilityCheck[], id: string, status: WafEligibilityCheckStatus, detail: string): void {
  checks.push({ id, status, detail });
}

function resultFor(
  entry: WafTournamentEntry,
  selectedCategory: WafCategoryRule | null,
  eligibleCategories: readonly WafCategoryRule[],
  weightClass: WafWeightClass | null,
  weighInHoursBefore: number | null,
  checks: readonly WafEligibilityCheck[],
): WafEligibilityResult {
  const hasFailure = checks.some((check) => check.status === 'fail');
  const hasReview = checks.some((check) => check.status === 'review');
  const status: WafEligibilityStatus = hasFailure ? 'ineligible' : hasReview ? 'needs_review' : 'eligible';
  return {
    entryId: entry.id,
    status,
    selectedCategory,
    eligibleCategories,
    weightClass,
    weighInHoursBefore,
    checks,
    reasons: checks.filter((check) => check.status !== 'pass').map((check) => check.detail),
  };
}

export function evaluateWafEligibility(
  entry: WafTournamentEntry,
  context: WafEligibilityContext,
  snapshot: RulebookSnapshot = WAF_2026_SNAPSHOT,
): WafEligibilityResult {
  const checks: WafEligibilityCheck[] = [];
  if (snapshot.rules.kind !== 'waf') {
    addCheck(checks, 'rulebook', 'fail', 'Переданный снапшот правил не относится к WAF.');
    return resultFor(entry, null, [], null, null, checks);
  }

  if (entry.id.trim().length === 0) addCheck(checks, 'entry_id', 'fail', 'Нужен непустой ID заявки.');
  if (!isPositiveFinite(entry.bodyWeightKg))
    addCheck(checks, 'entry_body_weight', 'fail', 'Вес тела должен быть положительным конечным числом.');
  if (!['left', 'right'].includes(entry.arm))
    addCheck(checks, 'entry_arm', 'fail', 'В заявке нужно указать левую или правую руку.');

  const ageGroup = ageGroupFor(entry.ageYears);
  if (ageGroup === null)
    addCheck(checks, 'entry_age', 'fail', 'Возраст участника вне представленных возрастных категорий WAF.');

  const candidates =
    ageGroup === null
      ? []
      : snapshot.rules.categories.filter((category) => categoryMatchesEntry(entry, ageGroup, category));
  let selectedCategory: WafCategoryRule | null = null;
  if (entry.requestedCategoryId) {
    selectedCategory = snapshot.rules.categories.find((category) => category.id === entry.requestedCategoryId) ?? null;
    if (!selectedCategory) {
      addCheck(
        checks,
        'requested_category',
        'fail',
        `Запрошенной категории ${entry.requestedCategoryId} нет в снапшоте.`,
      );
    } else if (!categoryMatchesEntry(entry, ageGroup, selectedCategory)) {
      addCheck(
        checks,
        'requested_category',
        'fail',
        `Запрошенная категория ${selectedCategory.id} не соответствует полу, возрасту или Para-классу.`,
      );
    }
  } else {
    selectedCategory = preferredCategory(candidates, ageGroup, entry.paraClass ?? 'none');
    if (!selectedCategory) addCheck(checks, 'category', 'fail', 'Подходящая категория WAF в снапшоте не представлена.');
  }

  const eligibleCategories =
    entry.requestedCategoryId && selectedCategory && categoryMatchesEntry(entry, ageGroup, selectedCategory)
      ? [selectedCategory]
      : candidates;

  if (selectedCategory && snapshot.rules.multiEntryRules) {
    const allowed = multiEntryAllowed(entry, ageGroup, selectedCategory);
    addCheck(
      checks,
      'multi_entry',
      allowed ? 'pass' : 'fail',
      allowed
        ? 'Правило мульти-зачёта 1.4.7 разрешает выбранную категорию.'
        : 'Правило мульти-зачёта 1.4.7 не разрешает выбранную категорию.',
    );
  }

  const competitionAt = parseIso(context.competitionAtIso);
  if (competitionAt === null)
    addCheck(checks, 'competition_time', 'fail', 'Время старта должно быть корректной ISO-датой.');

  let weighInHoursBefore: number | null = null;
  let measuredWeightKg = entry.bodyWeightKg;
  if (!context.weighIn) {
    addCheck(checks, 'weigh_in', 'review', 'Записи взвешивания нет; для допуска нужно зафиксированное взвешивание.');
    addCheck(checks, 'approved_scale', 'review', 'Статус одобренных весов неизвестен.');
    addCheck(checks, 'clothing_allowance', 'review', 'Статус поправки на одежду неизвестен.');
    addCheck(checks, 'artificial_limbs', 'review', 'Статус учёта искусственных конечностей неизвестен.');
  } else {
    const weighInAt = parseIso(context.weighIn.atIso);
    if (weighInAt === null) {
      addCheck(checks, 'weigh_in_time', 'fail', 'Время взвешивания должно быть корректной ISO-датой.');
    } else if (competitionAt === null) {
      addCheck(checks, 'weigh_in_window', 'fail', 'Окно взвешивания нельзя проверить без корректного времени старта.');
    } else {
      weighInHoursBefore = (competitionAt - weighInAt) / HOUR_MS;
      const min = snapshot.rules.weighIn.windowHoursBeforeCompetition.min;
      const max = snapshot.rules.weighIn.windowHoursBeforeCompetition.max;
      if (weighInHoursBefore < min || weighInHoursBefore > max) {
        addCheck(checks, 'weigh_in_window', 'fail', `Взвешивание должно быть за ${min}–${max} ч до старта.`);
      } else {
        addCheck(checks, 'weigh_in_window', 'pass', `Взвешивание за ${weighInHoursBefore.toFixed(2)} ч до старта.`);
      }
    }
    if (isPositiveFinite(context.weighIn.bodyWeightKg)) {
      measuredWeightKg = context.weighIn.bodyWeightKg;
    } else {
      addCheck(checks, 'weigh_in_body_weight', 'fail', 'Вес на взвешивании должен быть положительным конечным числом.');
    }
    if (context.weighIn.approvedScale === true)
      addCheck(checks, 'approved_scale', 'pass', 'Весы на взвешивании отмечены как одобренные.');
    else if (context.weighIn.approvedScale === false)
      addCheck(checks, 'approved_scale', 'fail', 'WAF требует одобренные весы.');
    else addCheck(checks, 'approved_scale', 'review', 'Статус одобренных весов неизвестен.');
    if (context.weighIn.clothingKg === snapshot.rules.weighIn.clothingAllowanceKg) {
      addCheck(checks, 'clothing_allowance', 'pass', 'Поправка на одежду нулевая, как требуется.');
    } else if (context.weighIn.clothingKg === undefined) {
      addCheck(checks, 'clothing_allowance', 'review', 'Поправка на одежду неизвестна.');
    } else {
      addCheck(checks, 'clothing_allowance', 'fail', `WAF ${snapshot.version} не допускает поправку на одежду.`);
    }
    if (context.weighIn.artificialLimbsIncluded === snapshot.rules.weighIn.artificialLimbsIncludedRequired) {
      addCheck(checks, 'artificial_limbs', 'pass', 'Учёт искусственных конечностей зафиксирован.');
    } else if (context.weighIn.artificialLimbsIncluded === undefined) {
      addCheck(checks, 'artificial_limbs', 'review', 'Учёт искусственных конечностей неизвестен.');
    } else {
      addCheck(checks, 'artificial_limbs', 'fail', 'Искусственные конечности должны быть отмечены как включённые.');
    }
  }

  let weightClass: WafWeightClass | null = null;
  if (selectedCategory) {
    weightClass = weightClassFor(selectedCategory, entry.sex, measuredWeightKg);
    if (weightClass && (weightClass.open || measuredWeightKg <= (weightClass.limitKg ?? Number.POSITIVE_INFINITY))) {
      addCheck(checks, 'weight_class', 'pass', `Измеренный вес попадает в категорию ${weightClass.label}.`);
    } else {
      addCheck(checks, 'weight_class', 'fail', `Измеренный вес не попадает в категорию ${selectedCategory.label}.`);
    }
  } else {
    addCheck(checks, 'weight_class', 'fail', 'Весовую категорию нельзя выбрать без корректной категории.');
  }

  return resultFor(entry, selectedCategory, eligibleCategories, weightClass, weighInHoursBefore, checks);
}

export function evaluateWafEntries(
  entries: readonly WafTournamentEntry[],
  context: WafEligibilityContext,
  snapshot: RulebookSnapshot = WAF_2026_SNAPSHOT,
): WafEligibilityResult[] {
  return entries.map((entry) => evaluateWafEligibility(entry, context, snapshot));
}
