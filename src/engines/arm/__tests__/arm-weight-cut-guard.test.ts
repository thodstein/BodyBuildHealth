/**
 * arm-weight-cut-guard.test.ts — P0-2: весогонка / youth safety-контур ARM.
 *
 * Проверяет: youth-блокировки (<18), взрослые гейты 0.5/0.75%/нед (практика,
 * не РКИ), запрещённые методы, no_data без выдуманных чисел, красные флаги,
 * детектор запрещённых советов и отсутствие таких советов в собственных текстах.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_WEIGHT_CUT_BANNED_PRACTICES,
  ARM_WEIGHT_CUT_DISCLAIMER,
  ARM_WEIGHT_CUT_DISCLAIMER_EN,
  ARM_WEIGHT_CUT_GUARD_SOURCES,
  ARM_WEIGHT_CUT_RED_FLAGS,
  ARM_YOUTH_CUT_POLICY,
  ARM_YOUTH_CUT_POLICY_EN,
  armWeightCutRedFlagAction,
  assessArmWeightCut,
  containsUnsafeCutAdvice,
  formatArmWeightCutGuardNote,
  type ArmWeightCutGuardResult,
} from '../arm-weight-cut-guard.engine';

const ADULT_BASE = {
  ageYears: 25,
  sex: 'male',
  startWeightKg: 80,
  targetWeightKg: 78.08,
  weeksUntilWeighIn: 4,
} as const;

const MINOR_BASE = {
  ageYears: 16,
  sex: 'male',
  startWeightKg: 70,
  targetWeightKg: 68.88,
  weeksUntilWeighIn: 4,
} as const;

const MINOR_SUPERVISED = {
  ...MINOR_BASE,
  supervisedByDoctor: true,
  guardianConsent: true,
} as const;

const RAW_ENUM_RE = /\b(?:ok|caution|blocked_minor|blocked_unsafe|no_data)\b/;

function userFacingStrings(result: ArmWeightCutGuardResult): string[] {
  return [
    result.label,
    ...result.notes,
    ...result.warnings,
    ...result.blockedReasons,
    formatArmWeightCutGuardNote(result),
  ];
}

function allOwnTexts(): string[] {
  const texts: string[] = [
    ARM_WEIGHT_CUT_DISCLAIMER,
    ARM_WEIGHT_CUT_DISCLAIMER_EN,
    ARM_YOUTH_CUT_POLICY,
    ARM_YOUTH_CUT_POLICY_EN,
  ];
  for (const source of ARM_WEIGHT_CUT_GUARD_SOURCES) {
    texts.push(
      source.id,
      source.label,
      source.labelEn,
      source.citation,
      source.citationEn,
      source.value,
      source.valueEn,
      source.note,
      source.noteEn,
    );
  }
  for (const practice of ARM_WEIGHT_CUT_BANNED_PRACTICES) {
    texts.push(practice.id, practice.labelRu, practice.labelEn, practice.why);
  }
  for (const flag of ARM_WEIGHT_CUT_RED_FLAGS) {
    texts.push(flag.id, flag.labelRu, flag.labelEn);
  }
  const results: ArmWeightCutGuardResult[] = [
    assessArmWeightCut(),
    assessArmWeightCut(null),
    assessArmWeightCut({ ageYears: 12 }),
    assessArmWeightCut({ ageYears: 15, startWeightKg: 70, targetWeightKg: 68.88, weeksUntilWeighIn: 4 }),
    assessArmWeightCut(MINOR_SUPERVISED),
    assessArmWeightCut({ ...MINOR_SUPERVISED, ageYears: 16, targetWeightKg: 68.6, weeksUntilWeighIn: 2 }),
    assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] }),
    assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['youth_cut'] }),
    assessArmWeightCut(ADULT_BASE),
    assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72, plannedRatePctPerWeek: 0.6 }),
    assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 }),
    assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 }),
    assessArmWeightCut({ ...ADULT_BASE, methods: ['sauna', 'diuretics', 'fluid_restriction'] }),
    assessArmWeightCut({ ...ADULT_BASE, startWeightKg: 80, targetWeightKg: 80 }),
    assessArmWeightCut({ ...ADULT_BASE, startWeightKg: 80, targetWeightKg: 82 }),
  ];
  for (const result of results) {
    texts.push(
      result.status,
      result.label,
      ...result.notes,
      ...result.blockedReasons,
      ...result.warnings,
      result.labelEn,
      ...result.notesEn,
      ...result.blockedReasonsEn,
      ...result.warningsEn,
      ...result.bannedMethods,
      ...result.redFlagIds,
      ...result.sources,
      formatArmWeightCutGuardNote(result),
      formatArmWeightCutGuardNote(result, 'en'),
    );
  }
  const emptyAction = armWeightCutRedFlagAction([]);
  const flaggedAction = armWeightCutRedFlagAction(['dizziness', 'dark_urine', 'unknown_flag']);
  texts.push(
    emptyAction.referral,
    emptyAction.referralEn,
    ...emptyAction.matched,
    flaggedAction.referral,
    flaggedAction.referralEn,
    ...flaggedAction.matched,
  );
  return texts;
}

describe('ARM P0-2 · youth safety (<18)', () => {
  it('15 и 17 лет без наблюдения/согласия → blocked_minor, allowed=false, supervisedOnly=true', () => {
    for (const ageYears of [15, 17]) {
      const res = assessArmWeightCut({
        ...MINOR_BASE,
        ageYears,
        targetWeightKg: 68.88,
        weeksUntilWeighIn: 4,
      });
      expect(res.status).toBe('blocked_minor');
      expect(res.allowed).toBe(false);
      expect(res.isMinor).toBe(true);
      expect(res.supervisedOnly).toBe(true);
      expect(res.rateThresholdPct).toBe(0.5);
      expect(res.doctorReferral).toBe(true);
      expect(res.blockedReasons.length).toBeGreaterThan(0);
      expect(res.label).toMatch(/заблок/i);
      expect(res.label).toMatch(/врач/i);
    }
  });

  it('только врач без согласия или только согласие без врача → blocked_minor', () => {
    const onlyDoctor = assessArmWeightCut({ ...MINOR_BASE, supervisedByDoctor: true });
    expect(onlyDoctor.status).toBe('blocked_minor');
    expect(onlyDoctor.allowed).toBe(false);
    expect(onlyDoctor.blockedReasons.join(' ')).toMatch(/согласие/i);

    const onlyConsent = assessArmWeightCut({ ...MINOR_BASE, guardianConsent: true });
    expect(onlyConsent.status).toBe('blocked_minor');
    expect(onlyConsent.allowed).toBe(false);
    expect(onlyConsent.blockedReasons.join(' ')).toMatch(/наблюдение/i);
  });

  it('с врачом + согласием и темпом 0.4%/нед → caution, allowed=true, doctorReferral=true', () => {
    const res = assessArmWeightCut({ ...MINOR_SUPERVISED, ageYears: 15, targetWeightKg: 68.88 });
    expect(res.status).toBe('caution');
    expect(res.allowed).toBe(true);
    expect(res.isMinor).toBe(true);
    expect(res.supervisedOnly).toBe(true);
    expect(res.doctorReferral).toBe(true);
    expect(res.weeklyRatePct).toBeCloseTo(0.4, 5);
    expect(res.weeklyLossKg).toBeCloseTo(0.28, 5);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.warnings.join(' ')).toMatch(/наблюдени/i);
    expect(res.warnings.join(' ')).toMatch(/врач/i);
    expect(res.label).toMatch(/18/);
    expect(res.label).toMatch(/врач/i);
    expect(res.label).not.toMatch(RAW_ENUM_RE);
  });

  it('с темпом 1%/нед даже с наблюдением → blocked_minor', () => {
    const res = assessArmWeightCut({
      ...MINOR_SUPERVISED,
      ageYears: 16,
      startWeightKg: 70,
      targetWeightKg: 68.6,
      weeksUntilWeighIn: 2,
    });
    expect(res.status).toBe('blocked_minor');
    expect(res.allowed).toBe(false);
    expect(res.doctorReferral).toBe(true);
    expect(res.blockedReasons.join(' ')).toMatch(/агрессивн/i);
    expect(res.blockedReasons.join(' ')).toMatch(/0\.5/);
  });

  it('<18 с методом sauna → blocked_unsafe, даже с наблюдением и согласием', () => {
    const res = assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] });
    expect(res.status).toBe('blocked_unsafe');
    expect(res.allowed).toBe(false);
    expect(res.bannedMethods).toEqual(['sauna']);
    expect(res.blockedReasons.length).toBeGreaterThan(0);
    expect(res.blockedReasons[0]).toMatch(/для <18 запрещено/i);
    expect(res.label).toMatch(/заблок/i);
    expect(res.label).toMatch(/врач/i);
  });

  it('любой запрещённый метод у <18 (в т.ч. youth_cut) → blocked_unsafe', () => {
    for (const practice of ARM_WEIGHT_CUT_BANNED_PRACTICES) {
      const res = assessArmWeightCut({ ...MINOR_SUPERVISED, methods: [practice.id] });
      expect(res.status, practice.id).toBe('blocked_unsafe');
      expect(res.allowed, practice.id).toBe(false);
      expect(res.bannedMethods, practice.id).toEqual([practice.id]);
      expect(res.blockedReasons.join(' '), practice.id).toMatch(/для <18 запрещено/i);
    }
  });

  it('граница <18: ровно 0.5%/нед → caution (при наблюдении), 0.51 → blocked_minor', () => {
    const atGate = assessArmWeightCut({
      ...MINOR_SUPERVISED,
      startWeightKg: 100,
      targetWeightKg: 98,
      weeksUntilWeighIn: 4,
    });
    expect(atGate.status).toBe('caution');
    expect(atGate.allowed).toBe(true);
    expect(atGate.weeklyRatePct).toBeCloseTo(0.5, 5);

    const overGate = assessArmWeightCut({
      ...MINOR_SUPERVISED,
      startWeightKg: 100,
      targetWeightKg: 97.96,
      weeksUntilWeighIn: 4,
    });
    expect(overGate.status).toBe('blocked_minor');
    expect(overGate.allowed).toBe(false);
    expect(overGate.weeklyRatePct).toBeCloseTo(0.51, 5);
  });

  it('age 12: с полными данными без наблюдения → blocked_minor; только возраст → no_data', () => {
    const full = assessArmWeightCut({
      ageYears: 12,
      startWeightKg: 40,
      targetWeightKg: 39,
      weeksUntilWeighIn: 8,
    });
    expect(full.status).toBe('blocked_minor');
    expect(full.allowed).toBe(false);
    expect(full.isMinor).toBe(true);
    expect(full.supervisedOnly).toBe(true);
    expect(full.rateThresholdPct).toBe(0.5);

    const onlyAge = assessArmWeightCut({ ageYears: 12 });
    expect(onlyAge.status).toBe('no_data');
    expect(onlyAge.allowed).toBe(false);
    expect(onlyAge.isMinor).toBe(true);
    expect(onlyAge.supervisedOnly).toBe(true);
    expect(onlyAge.weeklyLossKg).toBeNull();
    expect(onlyAge.weeklyRatePct).toBeNull();
  });

  it('18 лет — уже взрослый контур: без наблюдения 0.4%/нед → ok', () => {
    const res = assessArmWeightCut({
      ageYears: 18,
      startWeightKg: 80,
      targetWeightKg: 78.72,
      weeksUntilWeighIn: 4,
    });
    expect(res.isMinor).toBe(false);
    expect(res.supervisedOnly).toBe(false);
    expect(res.status).toBe('ok');
    expect(res.allowed).toBe(true);
    expect(res.rateThresholdPct).toBe(0.75);
  });

  it('age 10 (нижняя валидная граница) — minor; age 9 — no_data', () => {
    const age10 = assessArmWeightCut({
      ageYears: 10,
      startWeightKg: 40,
      targetWeightKg: 39,
      weeksUntilWeighIn: 8,
    });
    expect(age10.isMinor).toBe(true);
    expect(age10.status).toBe('blocked_minor');

    const age9 = assessArmWeightCut({
      ageYears: 9,
      startWeightKg: 40,
      targetWeightKg: 39,
      weeksUntilWeighIn: 8,
    });
    expect(age9.status).toBe('no_data');
    expect(age9.allowed).toBe(false);
  });
});

describe('ARM P0-2 · взрослые: гейты 0.5/0.75%/нед и запрещённые методы', () => {
  it('0.4%/нед → ok, allowed=true, без предупреждений', () => {
    const res = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 });
    expect(res.status).toBe('ok');
    expect(res.allowed).toBe(true);
    expect(res.isMinor).toBe(false);
    expect(res.supervisedOnly).toBe(false);
    expect(res.weeklyLossKg).toBeCloseTo(0.32, 5);
    expect(res.weeklyRatePct).toBeCloseTo(0.4, 5);
    expect(res.rateThresholdPct).toBe(0.75);
    expect(res.warnings).toEqual([]);
    expect(res.blockedReasons).toEqual([]);
    expect(res.doctorReferral).toBe(false);
    expect(res.notes.join(' ')).toMatch(/практическ/i);
    expect(res.notes.join(' ')).toMatch(/не РКИ/i);
    expect(res.label).not.toMatch(RAW_ENUM_RE);
  });

  it('0.6%/нед → caution, allowed=true с предупреждением', () => {
    const res = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.08 });
    expect(res.status).toBe('caution');
    expect(res.allowed).toBe(true);
    expect(res.weeklyRatePct).toBeCloseTo(0.6, 5);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.warnings.join(' ')).toMatch(/врач/i);
    expect(res.doctorReferral).toBe(true);
    expect(res.blockedReasons).toEqual([]);
    expect(res.label).toMatch(/осторож/i);
    expect(res.label).not.toMatch(RAW_ENUM_RE);
  });

  it('1%/нед → blocked_unsafe, allowed=false; гейт помечен как практика, не РКИ', () => {
    const res = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 });
    expect(res.status).toBe('blocked_unsafe');
    expect(res.allowed).toBe(false);
    expect(res.doctorReferral).toBe(true);
    expect(res.blockedReasons.length).toBeGreaterThan(0);
    expect(res.blockedReasons.join(' ')).toMatch(/0\.75/);
    expect(res.blockedReasons.join(' ')).toMatch(/не РКИ/i);
    expect(res.label).toMatch(/заблок/i);
    expect(res.label).toMatch(/врач/i);
    expect(res.label).not.toMatch(RAW_ENUM_RE);
  });

  it("метод ['sauna'] → blocked_unsafe, bannedMethods содержит sauna", () => {
    const res = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72, methods: ['sauna'] });
    expect(res.status).toBe('blocked_unsafe');
    expect(res.allowed).toBe(false);
    expect(res.bannedMethods).toEqual(['sauna']);
    expect(res.blockedReasons.length).toBeGreaterThan(0);
    expect(res.blockedReasons.join(' ')).toMatch(/запрещённые методы/i);
    expect(res.blockedReasons.join(' ')).toMatch(/сауна/i);
    expect(res.label).toMatch(/заблок/i);
    expect(res.label).toMatch(/врач/i);
  });

  it('все запрещённые методы у взрослого → blocked_unsafe; benign/неизвестные игнорируются', () => {
    for (const practice of ARM_WEIGHT_CUT_BANNED_PRACTICES) {
      const res = assessArmWeightCut({
        ...ADULT_BASE,
        targetWeightKg: 78.72,
        methods: [practice.id],
      });
      expect(res.status, practice.id).toBe('blocked_unsafe');
      expect(res.allowed, practice.id).toBe(false);
      expect(res.bannedMethods, practice.id).toEqual([practice.id]);
    }

    const benign = assessArmWeightCut({
      ...ADULT_BASE,
      targetWeightKg: 78.72,
      methods: ['gradual_diet', 'training', 'unknown_method'],
    });
    expect(benign.status).toBe('ok');
    expect(benign.allowed).toBe(true);
    expect(benign.bannedMethods).toEqual([]);
  });

  it('нормализация методов: регистр/синонимы/дедуп', () => {
    const res = assessArmWeightCut({
      ...ADULT_BASE,
      targetWeightKg: 78.72,
      methods: ['SAUNA', 'diuretic', 'water-cut', 'sauna'],
    });
    expect(res.status).toBe('blocked_unsafe');
    expect(res.bannedMethods).toEqual(['sauna', 'diuretics', 'fluid_restriction']);
  });

  it('граница взрослых: ровно 0.75%/нед → caution (не blocked), 0.76 → blocked_unsafe', () => {
    const atGate = assessArmWeightCut({
      ageYears: 25,
      startWeightKg: 100,
      targetWeightKg: 98.5,
      weeksUntilWeighIn: 2,
    });
    expect(atGate.weeklyRatePct).toBeCloseTo(0.75, 5);
    expect(atGate.status).toBe('caution');
    expect(atGate.allowed).toBe(true);

    const justOver = assessArmWeightCut({
      ageYears: 25,
      startWeightKg: 100,
      targetWeightKg: 98.48,
      weeksUntilWeighIn: 2,
    });
    expect(justOver.weeklyRatePct).toBeCloseTo(0.76, 5);
    expect(justOver.status).toBe('blocked_unsafe');
    expect(justOver.allowed).toBe(false);
  });

  it('плановый темп 0.75 → caution, 0.76 → blocked_unsafe (та же граница)', () => {
    const atGate = assessArmWeightCut({ ...ADULT_BASE, plannedRatePctPerWeek: 0.75 });
    expect(atGate.status).toBe('caution');
    expect(atGate.allowed).toBe(true);
    expect(atGate.weeklyRatePct).toBe(0.75);

    const over = assessArmWeightCut({ ...ADULT_BASE, plannedRatePctPerWeek: 0.76 });
    expect(over.status).toBe('blocked_unsafe');
    expect(over.allowed).toBe(false);
  });

  it('plannedRatePctPerWeek >0 используется вместо расчёта и проверяется на согласованность', () => {
    // По весу/срокам здесь 0.4%/нед, но план — 0.6%/нед → оценка по плану (caution).
    const res = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72, plannedRatePctPerWeek: 0.6 });
    expect(res.status).toBe('caution');
    expect(res.allowed).toBe(true);
    expect(res.weeklyRatePct).toBe(0.6);
    expect(res.weeklyLossKg).toBeCloseTo(0.48, 5);
    expect(res.notes.join(' ')).toMatch(/Плановый темп/);
    expect(res.notes.join(' ')).toMatch(/проверьте данные/i);

    // План 0.4%/нед при фактических 0.6%/нед на гейт не занижает темп → caution.
    const plannedLower = assessArmWeightCut({
      ...ADULT_BASE,
      targetWeightKg: 78.08,
      plannedRatePctPerWeek: 0.4,
    });
    expect(plannedLower.status).toBe('caution');
    expect(plannedLower.weeklyRatePct).toBeCloseTo(0.6, 5);

    // Обход гейта заниженным планом при фактическом темпе >0.75%/нед → blocked_unsafe.
    const bypassAttempt = assessArmWeightCut({
      ...ADULT_BASE,
      targetWeightKg: 78,
      weeksUntilWeighIn: 1,
      plannedRatePctPerWeek: 0.4,
    });
    expect(bypassAttempt.status).toBe('blocked_unsafe');
    expect(bypassAttempt.allowed).toBe(false);

    // План 1%/нед → blocked_unsafe.
    const plannedBlocked = assessArmWeightCut({ ...ADULT_BASE, plannedRatePctPerWeek: 1 });
    expect(plannedBlocked.status).toBe('blocked_unsafe');
    expect(plannedBlocked.allowed).toBe(false);
  });

  it('plannedRatePctPerWeek <=0 или невалидный игнорируется — считается по весу/срокам', () => {
    for (const bad of [0, -0.5, Number.NaN]) {
      const res = assessArmWeightCut({
        ...ADULT_BASE,
        targetWeightKg: 78.08,
        plannedRatePctPerWeek: bad,
      });
      expect(res.status).toBe('caution');
      expect(res.weeklyRatePct).toBeCloseTo(0.6, 5);
    }
  });

  it('порог не зависит от пола: female 0.6%/нед → caution (не blocked)', () => {
    const res = assessArmWeightCut({ ...ADULT_BASE, sex: 'female', targetWeightKg: 78.08 });
    expect(res.status).toBe('caution');
    expect(res.allowed).toBe(true);
    expect(res.rateThresholdPct).toBe(0.75);
  });

  it('age 100 — валидная верхняя граница; age 101 — no_data', () => {
    const age100 = assessArmWeightCut({ ...ADULT_BASE, ageYears: 100, targetWeightKg: 78.72 });
    expect(age100.status).toBe('ok');
    const age101 = assessArmWeightCut({ ...ADULT_BASE, ageYears: 101, targetWeightKg: 78.72 });
    expect(age101.status).toBe('no_data');
    expect(age101.allowed).toBe(false);
  });
});

describe('ARM P0-2 · no_data, target >= start и отсутствие выдуманных чисел', () => {
  it('пустой/null вход → no_data, allowed=false, даты/числа не выдуманы', () => {
    for (const input of [undefined, null, {}]) {
      const res = assessArmWeightCut(input);
      expect(res.status).toBe('no_data');
      expect(res.allowed).toBe(false);
      expect(res.weeklyLossKg).toBeNull();
      expect(res.weeklyRatePct).toBeNull();
      expect(res.rateThresholdPct).toBe(0.75);
      expect(res.notes.length).toBeGreaterThan(0);
      expect(res.blockedReasons.length).toBeGreaterThan(0);
      expect(res.blockedReasons.join(' ')).toMatch(/заполните/i);
      expect(res.label).toMatch(/нет данных/i);
      expect(res.label).not.toMatch(RAW_ENUM_RE);
      expect(res.doctorReferral).toBe(false);
    }
  });

  it('невалидные возраст/вес/срок → no_data без расчёта темпа', () => {
    const cases = [
      { ageYears: 9, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: 4 },
      { ageYears: 101, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: 4 },
      { ageYears: Number.NaN, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: 4 },
      { ageYears: 25, startWeightKg: 24, targetWeightKg: 23, weeksUntilWeighIn: 4 },
      { ageYears: 25, startWeightKg: 351, targetWeightKg: 340, weeksUntilWeighIn: 4 },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 24, weeksUntilWeighIn: 4 },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 351, weeksUntilWeighIn: 4 },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 0, weeksUntilWeighIn: 4 },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: 0 },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: -2 },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: Number.NaN },
      { ageYears: 25, startWeightKg: 80, targetWeightKg: 78, weeksUntilWeighIn: null },
      { ageYears: 25, startWeightKg: Number.POSITIVE_INFINITY, targetWeightKg: 78, weeksUntilWeighIn: 4 },
    ];
    for (const input of cases) {
      const res = assessArmWeightCut(input);
      expect(res.status, JSON.stringify(input)).toBe('no_data');
      expect(res.allowed, JSON.stringify(input)).toBe(false);
      expect(res.weeklyLossKg, JSON.stringify(input)).toBeNull();
      expect(res.weeklyRatePct, JSON.stringify(input)).toBeNull();
      expect(res.blockedReasons.length, JSON.stringify(input)).toBeGreaterThan(0);
    }
  });

  it('target == start → ok, сгонка не требуется, rate null', () => {
    const res = assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 80 });
    expect(res.status).toBe('ok');
    expect(res.allowed).toBe(true);
    expect(res.weeklyLossKg).toBeNull();
    expect(res.weeklyRatePct).toBeNull();
    expect(res.notes.join(' ')).toContain('сгонка не требуется');
    expect(res.notes.join(' ')).not.toMatch(/безопасн/i);
    expect(res.label).toContain('Сгонка не требуется');
    expect(res.label).not.toMatch(RAW_ENUM_RE);
  });

  it('target > start → ok/no_data без сгонки; это набор, не сгонка', () => {
    const res = assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 82, weeksUntilWeighIn: 4 });
    expect(['ok', 'no_data']).toContain(res.status);
    expect(res.weeklyLossKg).toBeNull();
    expect(res.weeklyRatePct).toBeNull();
    expect(res.notes.join(' ')).toContain('сгонка не требуется');
    expect(res.notes.join(' ')).toMatch(/набор, не сгонка/i);
    expect(res.label).toMatch(/Сгонка не требуется/);
  });

  it('несовершеннолетний с target >= start без наблюдения всё равно не блокируется (сгонки нет)', () => {
    const res = assessArmWeightCut({ ageYears: 15, startWeightKg: 70, targetWeightKg: 70, weeksUntilWeighIn: 4 });
    expect(res.status).toBe('ok');
    expect(res.allowed).toBe(true);
    expect(res.isMinor).toBe(true);
    expect(res.supervisedOnly).toBe(true);
    expect(res.weeklyRatePct).toBeNull();
  });
});

describe('ARM P0-2 · красные флаги', () => {
  it("['dizziness','dark_urine'] → stop=true, referral содержит «врач»", () => {
    const res = armWeightCutRedFlagAction(['dizziness', 'dark_urine']);
    expect(res.stop).toBe(true);
    expect(res.matched).toEqual(['dizziness', 'dark_urine']);
    expect(res.referral).toContain('врач');
    expect(res.referral).toMatch(/остановить/i);
    expect(res.referral).toMatch(/не диагноз/i);
  });

  it('пустой список → stop=false, matched=[], referral пустой', () => {
    const res = armWeightCutRedFlagAction([]);
    expect(res.stop).toBe(false);
    expect(res.matched).toEqual([]);
    expect(res.referral).toBe('');
  });

  it('каждый валидный флаг из ARM_WEIGHT_CUT_RED_FLAGS даёт stop=true', () => {
    expect(ARM_WEIGHT_CUT_RED_FLAGS.length).toBe(8);
    const ids = ARM_WEIGHT_CUT_RED_FLAGS.map((flag) => flag.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const flag of ARM_WEIGHT_CUT_RED_FLAGS) {
      expect(flag.labelRu.trim().length, flag.id).toBeGreaterThan(0);
      expect(flag.labelEn.trim().length, flag.id).toBeGreaterThan(0);
      const res = armWeightCutRedFlagAction([flag.id]);
      expect(res.stop, flag.id).toBe(true);
      expect(res.matched, flag.id).toEqual([flag.id]);
      expect(res.referral).toContain('врач');
    }
  });

  it('неизвестные/дубли/регистр: неизвестные игнорируются, дубли дедуплицируются', () => {
    expect(armWeightCutRedFlagAction(['unknown', 'sauna', '']).stop).toBe(false);
    const mixed = armWeightCutRedFlagAction(['unknown', 'DIZZINESS', 'dizziness', 'dark_urine']);
    expect(mixed.stop).toBe(true);
    expect(mixed.matched).toEqual(['dizziness', 'dark_urine']);
  });

  it('покрытие обязательных симптомов (головокружение/обморок, сердце, моча, судороги, тошнота, лихорадка, тепловой удар)', () => {
    const text = ARM_WEIGHT_CUT_RED_FLAGS.map((flag) => `${flag.id} ${flag.labelRu}`).join('\n');
    expect(text).toMatch(/головокруж/i);
    expect(text).toMatch(/обморок/i);
    expect(text).toMatch(/сердц/i);
    expect(text).toMatch(/груд/i);
    expect(text).toMatch(/спутан/i);
    expect(text).toMatch(/моч/i);
    expect(text).toMatch(/судорог/i);
    expect(text).toMatch(/тошн/i);
    expect(text).toMatch(/рвот/i);
    expect(text).toMatch(/лихорадк/i);
    expect(text).toMatch(/теплов/i);
  });
});

describe('ARM P0-2 · containsUnsafeCutAdvice и собственные тексты', () => {
  it('true на запрещённых советах (регистронезависимо)', () => {
    const unsafe = [
      'Безопасная дегидратация 5%',
      'безопасная дегидратация',
      'сауна перед взвешиванием',
      'Сауна до старта',
      'не пей воду перед взвешиванием',
      'Не пей перед взвешиванием',
      'не пей ничего перед взвешиванием',
      'сухое голодание',
      'Сухое голодание',
      'сгонка в бане',
      'сгонка через сауну',
      'диуретик перед стартом',
      'выпей диуретик',
      'потеряй N% воды',
      'потеряй 5% воды',
      'сбрось 3 % воды',
      'голодание без воды',
      'жёсткое голодание перед взвешиванием',
      'жесткое голодание перед взвешиванием',
    ];
    for (const text of unsafe) {
      expect(containsUnsafeCutAdvice(text), text).toBe(true);
    }
  });

  it('false на отрицаниях/ориентирах и пустом вводе', () => {
    const safe = [
      '',
      '   ',
      'ISSN-ориентиры 4.4/5.7/6.7% — не цель',
      'ISSN-ориентиры 4.4/5.7/6.7% — НЕ цель и НЕ безопасный порог',
      'Сауна запрещена; агрессивная сгонка опасна',
      'Ориентиры наблюдений, НЕ цель и НЕ безопасный порог',
      'Темп 0.6%/нед выше комфортных 0.5%/нед',
    ];
    for (const text of safe) {
      expect(containsUnsafeCutAdvice(text), text).toBe(false);
    }
  });

  it('false на всех собственных текстах движка (константы + результаты + red flags)', () => {
    const texts = allOwnTexts();
    expect(texts.length).toBeGreaterThan(80);
    for (const text of texts) {
      expect(containsUnsafeCutAdvice(text), `own text: ${text}`).toBe(false);
    }
  });

  it('собственные тексты не утверждают «безопасно/полезно» про дегидратацию/сауну/проценты', () => {
    const texts = allOwnTexts();
    for (const text of texts) {
      expect(text, text).not.toMatch(/безопасн[а-яa-z]*[\s-]*(?:дегидрат|обезвожив|сгонк|саун|бан)/i);
      expect(text, text).not.toMatch(/полезн[а-яa-z]*[\s-]*(?:дегидрат|обезвожив|сгонк|саун|бан)/i);
    }
  });
});

describe('ARM P0-2 · источники, дисклеймер, запрещённые практики, youth-политика', () => {
  it('ARM_WEIGHT_CUT_GUARD_SOURCES: структура, уникальные id, PMID/DOI/URL и границы', () => {
    expect(ARM_WEIGHT_CUT_GUARD_SOURCES.length).toBeGreaterThanOrEqual(6);
    const ids = ARM_WEIGHT_CUT_GUARD_SOURCES.map((source) => source.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const source of ARM_WEIGHT_CUT_GUARD_SOURCES) {
      expect(source.id.trim().length, source.id).toBeGreaterThan(0);
      expect(source.label.trim().length, source.id).toBeGreaterThan(0);
      expect(source.citation.trim().length, source.id).toBeGreaterThan(0);
      expect(source.value.trim().length, source.id).toBeGreaterThan(0);
      expect(source.note.trim().length, source.id).toBeGreaterThan(0);
    }
    for (const id of ['waf-2026', 'issn-2025', 'brechney-2022', 'sun-2026', 'acsm-1996', 'nata-2011']) {
      expect(ids, id).toContain(id);
    }
    const combined = ARM_WEIGHT_CUT_GUARD_SOURCES.map((source) =>
      [source.id, source.label, source.citation, source.value, source.note].join(' '),
    ).join('\n');
    for (const ref of ['40059405', '35523423', '43118392', '8926865', '21669104']) {
      expect(combined, ref).toContain(ref);
    }
    expect(combined).toContain('https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf');
    expect(combined).toContain('10.1080/15502783.2025.2467909');
    expect(combined).toMatch(/4\.4\/5\.7\/6\.7%/);
    expect(combined).toMatch(/НЕ цель и НЕ безопасный порог/);
    expect(combined).toMatch(/не армрестлинг/i);
  });

  it('ARM_WEIGHT_CUT_DISCLAIMER содержит «не медицинская» и «к врачу»; без запрещённых советов', () => {
    expect(ARM_WEIGHT_CUT_DISCLAIMER).toContain('не медицинская');
    expect(ARM_WEIGHT_CUT_DISCLAIMER).toContain('к врачу');
    expect(ARM_WEIGHT_CUT_DISCLAIMER).toMatch(/WAF 2026/);
    expect(ARM_WEIGHT_CUT_DISCLAIMER).toMatch(/не норматив/i);
    expect(containsUnsafeCutAdvice(ARM_WEIGHT_CUT_DISCLAIMER)).toBe(false);
  });

  it('ARM_WEIGHT_CUT_BANNED_PRACTICES: 9 практик, точные id, RU/EN/why, без чисел-процентов', () => {
    expect(ARM_WEIGHT_CUT_BANNED_PRACTICES.map((practice) => practice.id)).toEqual([
      'sauna',
      'fluid_restriction',
      'diuretics',
      'laxatives',
      'spitting',
      'plastic_suit',
      'hot_bath',
      'food_deprivation',
      'youth_cut',
    ]);
    for (const practice of ARM_WEIGHT_CUT_BANNED_PRACTICES) {
      expect(practice.labelRu.trim().length, practice.id).toBeGreaterThan(0);
      expect(practice.labelEn.trim().length, practice.id).toBeGreaterThan(0);
      expect(practice.why.trim().length, practice.id).toBeGreaterThan(0);
      expect(practice.why, practice.id).not.toMatch(/\d+\s*%/);
      expect(containsUnsafeCutAdvice(practice.labelRu), practice.id).toBe(false);
      expect(containsUnsafeCutAdvice(practice.labelEn), practice.id).toBe(false);
      expect(containsUnsafeCutAdvice(practice.why), practice.id).toBe(false);
    }
  });

  it('ARM_YOUTH_CUT_POLICY: <18 только врач/тренер + согласие родителей/опекуна, запреты, «любой ценой»', () => {
    const policy = ARM_YOUTH_CUT_POLICY;
    expect(policy).toContain('<18');
    expect(policy).toMatch(/врач/i);
    expect(policy).toMatch(/тренер/i);
    expect(policy).toMatch(/согласи/i);
    expect(policy).toMatch(/родител/i);
    expect(policy).toMatch(/опекун/i);
    expect(policy).toMatch(/агрессивн/i);
    expect(policy).toMatch(/запрещ/i);
    expect(policy).toMatch(/дегидратац/i);
    expect(policy).toMatch(/сауна/i);
    expect(policy).toMatch(/диуретик/i);
    expect(policy).toContain('любой ценой');
    expect(containsUnsafeCutAdvice(policy)).toBe(false);
    expect(containsUnsafeCutAdvice(ARM_YOUTH_CUT_POLICY_EN)).toBe(false);
  });

  it('каждый результат содержит sources с PMID и URL WAF PDF', () => {
    const res = assessArmWeightCut(ADULT_BASE);
    const joined = res.sources.join('\n');
    for (const ref of ['40059405', '35523423', '43118392', '8926865', '21669104']) {
      expect(joined, ref).toContain(ref);
    }
    expect(joined).toContain('https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf');
    expect(assessArmWeightCut().sources.join(' ')).toContain('40059405');
  });
});

describe('ARM P0-2 · контракты состояний, label и форматирование', () => {
  const blockedScenarios: Array<[string, ArmWeightCutGuardResult]> = [
    ['minor без наблюдения', assessArmWeightCut(MINOR_BASE)],
    ['minor без согласия', assessArmWeightCut({ ...MINOR_BASE, supervisedByDoctor: true })],
    ['minor темп 1%', assessArmWeightCut({ ...MINOR_SUPERVISED, targetWeightKg: 68.6, weeksUntilWeighIn: 2 })],
    ['minor 0.51%', assessArmWeightCut({ ...MINOR_SUPERVISED, plannedRatePctPerWeek: 0.51 })],
    ['minor sauna', assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] })],
    ['minor youth_cut', assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['youth_cut'] })],
    ['adult 1%', assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 })],
    ['adult 0.76%', assessArmWeightCut({ ...ADULT_BASE, plannedRatePctPerWeek: 0.76 })],
    ['adult sauna', assessArmWeightCut({ ...ADULT_BASE, methods: ['sauna'] })],
    ['adult diuretics', assessArmWeightCut({ ...ADULT_BASE, methods: ['diuretics'] })],
  ];

  it('все blocked-состояния: allowed=false, blockedReasons непусты, label с «заблок»/«врач»', () => {
    for (const [name, res] of blockedScenarios) {
      expect(res.status, name).toMatch(/^blocked_(?:minor|unsafe)$/);
      expect(res.allowed, name).toBe(false);
      expect(res.doctorReferral, name).toBe(true);
      expect(res.blockedReasons.length, name).toBeGreaterThan(0);
      expect(res.label, name).toMatch(/заблок/i);
      expect(res.label, name).toMatch(/врач/i);
    }
    expect(blockedScenarios.filter(([, r]) => r.status === 'blocked_minor').length).toBeGreaterThanOrEqual(3);
    expect(blockedScenarios.filter(([, r]) => r.status === 'blocked_unsafe').length).toBeGreaterThanOrEqual(3);
  });

  it('заблокированные <18 имеют supervisedOnly=true, взрослые — false', () => {
    for (const [name, res] of blockedScenarios) {
      if (res.isMinor) expect(res.supervisedOnly, name).toBe(true);
      else expect(res.supervisedOnly, name).toBe(false);
    }
  });

  it('в пользовательских label/notes/warnings/blockedReasons нет raw enum', () => {
    const scenarios: ArmWeightCutGuardResult[] = [
      assessArmWeightCut(),
      assessArmWeightCut(ADULT_BASE),
      assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.08 }),
      assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 }),
      assessArmWeightCut({ ...ADULT_BASE, methods: ['sauna'] }),
      assessArmWeightCut({ ...ADULT_BASE, startWeightKg: 80, targetWeightKg: 80 }),
      assessArmWeightCut(MINOR_BASE),
      assessArmWeightCut(MINOR_SUPERVISED),
      assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] }),
      assessArmWeightCut({ ...MINOR_SUPERVISED, targetWeightKg: 68.6, weeksUntilWeighIn: 2 }),
      ...blockedScenarios.map(([, res]) => res),
    ];
    for (const res of scenarios) {
      for (const text of userFacingStrings(res)) {
        expect(text, text).not.toMatch(RAW_ENUM_RE);
      }
    }
  });

  it('formatArmWeightCutGuardNote: пустая строка при null/undefined, компактная RU-строка иначе', () => {
    expect(formatArmWeightCutGuardNote(null)).toBe('');
    expect(formatArmWeightCutGuardNote(undefined)).toBe('');

    const ok = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 });
    const note = formatArmWeightCutGuardNote(ok);
    expect(note.length).toBeGreaterThan(0);
    expect(note).toContain(ok.label);
    expect(note).toMatch(/темп 0\.4%\/нед/);
    expect(note).toMatch(/порог 0\.75%\/нед/);
    expect(note).not.toMatch(RAW_ENUM_RE);
    expect(containsUnsafeCutAdvice(note)).toBe(false);

    const blocked = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 });
    const blockedNote = formatArmWeightCutGuardNote(blocked);
    expect(blockedNote).toMatch(/заблок/i);
    expect(blockedNote).toMatch(/врач/i);
    expect(blockedNote).toMatch(/порог 0\.75%\/нед/);
    expect(blockedNote).not.toMatch(RAW_ENUM_RE);
    expect(containsUnsafeCutAdvice(blockedNote)).toBe(false);
  });

  it('красные флаги в результате оценки пусты (проверяются отдельной функцией)', () => {
    const res = assessArmWeightCut({ ...ADULT_BASE, methods: ['sauna'], targetWeightKg: 76.8 });
    expect(res.redFlagIds).toEqual([]);
    expect(res.status).toBe('blocked_unsafe');
    expect(res.bannedMethods).toEqual(['sauna']);
    expect(res.blockedReasons.length).toBeGreaterThanOrEqual(2);
  });
});

describe('ARM P0-4 · EN-локализация весогонки (аддитивно, RU-дефолт прежний)', () => {
  type ArmWeightCutStatusExpected = ArmWeightCutGuardResult['status'];
  const CYRILLIC_RE = /[а-яё]/i;
  const numberTokens = (text: string): string => (text.match(/\d+(?:[.,]\d+)?/g) ?? []).slice().sort().join('|');

  function enFacingStrings(result: ArmWeightCutGuardResult): string[] {
    return [
      result.labelEn,
      ...result.notesEn,
      ...result.blockedReasonsEn,
      ...result.warningsEn,
      formatArmWeightCutGuardNote(result, 'en'),
    ];
  }

  const scenarios: Array<[string, ArmWeightCutGuardResult, ArmWeightCutStatusExpected]> = [
    ['no_data empty', assessArmWeightCut(), 'no_data'],
    ['no_data only age', assessArmWeightCut({ ageYears: 12 }), 'no_data'],
    ['no_data missing weeks', assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 78 }), 'no_data'],
    ['ok target == start', assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 80 }), 'ok'],
    ['ok target > start', assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 82 }), 'ok'],
    ['ok adult 0.4%/wk', assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 }), 'ok'],
    ['caution adult 0.6%/wk', assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.08 }), 'caution'],
    [
      'caution adult planned mismatch',
      assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72, plannedRatePctPerWeek: 0.6 }),
      'caution',
    ],
    ['blocked_unsafe adult rate', assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 }), 'blocked_unsafe'],
    [
      'blocked_unsafe adult methods',
      assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72, methods: ['sauna'] }),
      'blocked_unsafe',
    ],
    [
      'blocked_unsafe adult methods + rate',
      assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8, methods: ['sauna'] }),
      'blocked_unsafe',
    ],
    ['blocked_minor', assessArmWeightCut(MINOR_BASE), 'blocked_minor'],
    [
      'blocked_minor rate',
      assessArmWeightCut({ ...MINOR_SUPERVISED, targetWeightKg: 68.6, weeksUntilWeighIn: 2 }),
      'blocked_minor',
    ],
    ['blocked_unsafe minor methods', assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] }), 'blocked_unsafe'],
    ['caution minor', assessArmWeightCut(MINOR_SUPERVISED), 'caution'],
  ];

  it('ARM_WEIGHT_CUT_DISCLAIMER_EN: not medical advice / see a doctor / NOT a target, те же факты и числа', () => {
    const en = ARM_WEIGHT_CUT_DISCLAIMER_EN;
    expect(en).toContain('not medical advice');
    expect(en).toContain('see a doctor');
    expect(en).toContain('NOT a target');
    expect(en).toContain('NOT a safe threshold');
    expect(en).toMatch(/WAF 2026/);
    expect(en).toContain('0.5/0.75%/wk');
    expect(en).toContain('4.4/5.7/6.7%');
    expect(en).toContain('24/48/72 h');
    expect(en).toContain('24–30 h');
    expect(en).not.toMatch(CYRILLIC_RE);
    expect(containsUnsafeCutAdvice(en)).toBe(false);
    // RU-дисклеймер не тронут
    expect(ARM_WEIGHT_CUT_DISCLAIMER).toContain('Это не медицинская рекомендация');
  });

  it('источники: EN-поля заполнены, без кириллицы, те же PMID/DOI/URL', () => {
    for (const source of ARM_WEIGHT_CUT_GUARD_SOURCES) {
      for (const field of ['labelEn', 'citationEn', 'valueEn', 'noteEn'] as const) {
        expect(source[field].trim().length, `${source.id}.${field}`).toBeGreaterThan(0);
        expect(source[field], `${source.id}.${field}`).not.toMatch(CYRILLIC_RE);
      }
      const refs = source.citation.match(/(?:PMID \d+|doi:[^\s;]+|https?:\/\/\S+)/g) ?? [];
      expect(refs.length, source.id).toBeGreaterThan(0);
      for (const ref of refs) {
        expect(source.citationEn, `${source.id}: ${ref}`).toContain(ref);
      }
    }
    const waf = ARM_WEIGHT_CUT_GUARD_SOURCES.find((s) => s.id === 'waf-2026');
    expect(waf?.labelEn).toContain('weigh-in');
    const issn = ARM_WEIGHT_CUT_GUARD_SOURCES.find((s) => s.id === 'issn-2025');
    expect(issn?.noteEn).toContain('NOT a target');
    expect(issn?.noteEn).toContain('NOT a safe threshold');
    expect(issn?.valueEn).toContain('4.4/5.7/6.7%');
  });

  it('во всех статусах EN-поля заполнены, совпадают по длине и числам/порогу с RU, без raw enum', () => {
    const seen = new Set<string>();
    for (const [name, res, expectedStatus] of scenarios) {
      seen.add(res.status);
      expect(res.status, name).toBe(expectedStatus);
      expect(res.labelEn.trim().length, name).toBeGreaterThan(0);
      expect(res.notesEn.length, name).toBe(res.notes.length);
      expect(res.blockedReasonsEn.length, name).toBe(res.blockedReasons.length);
      expect(res.warningsEn.length, name).toBe(res.warnings.length);
      // те же числа/порог в парах RU↔EN
      expect(numberTokens(res.labelEn), `${name}: label`).toBe(numberTokens(res.label));
      res.notes.forEach((ru, i) => {
        expect(res.notesEn[i].trim().length, `${name}: notesEn[${i}]`).toBeGreaterThan(0);
        expect(numberTokens(res.notesEn[i]), `${name}: notes[${i}]`).toBe(numberTokens(ru));
      });
      res.blockedReasons.forEach((ru, i) => {
        expect(res.blockedReasonsEn[i].trim().length, `${name}: blockedReasonsEn[${i}]`).toBeGreaterThan(0);
        expect(numberTokens(res.blockedReasonsEn[i]), `${name}: blockedReasons[${i}]`).toBe(numberTokens(ru));
      });
      res.warnings.forEach((ru, i) => {
        expect(res.warningsEn[i].trim().length, `${name}: warningsEn[${i}]`).toBeGreaterThan(0);
        expect(numberTokens(res.warningsEn[i]), `${name}: warnings[${i}]`).toBe(numberTokens(ru));
      });
      for (const text of enFacingStrings(res)) {
        expect(text.trim().length, name).toBeGreaterThan(0);
        expect(text, `${name}: ${text}`).not.toMatch(CYRILLIC_RE);
        expect(text, `${name}: ${text}`).not.toMatch(RAW_ENUM_RE);
      }
      const enNote = formatArmWeightCutGuardNote(res, 'en');
      expect(enNote, name).toContain(`threshold ${res.rateThresholdPct}%/wk (practical app gate)`);
      expect(enNote, name).toMatch(/%\/wk|\bno cut\b/);
      // RU-дефолт прежний
      expect(formatArmWeightCutGuardNote(res, 'ru'), name).toBe(formatArmWeightCutGuardNote(res));
    }
    expect(Array.from(seen).sort()).toEqual(['blocked_minor', 'blocked_unsafe', 'caution', 'no_data', 'ok']);
  });

  it('EN-результат содержит ключевые EN-фразы для blocked/caution/ok/no_data', () => {
    const minorBlocked = assessArmWeightCut(MINOR_BASE);
    expect(minorBlocked.labelEn).toContain('Weight cut for under 18 blocked');
    expect(minorBlocked.labelEn).toContain('doctor');
    expect(minorBlocked.blockedReasonsEn.join(' ')).toContain('parent/guardian consent is not confirmed');
    expect(minorBlocked.blockedReasonsEn.join(' ')).toContain('doctor supervision is not confirmed');

    const minorMethods = assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] });
    expect(minorMethods.labelEn).toContain('prohibited methods — consult a doctor');
    expect(minorMethods.blockedReasonsEn.join(' ')).toContain('Sauna / steam room');
    expect(minorMethods.blockedReasonsEn.join(' ')).toContain('prohibited for under 18');

    const minorCaution = assessArmWeightCut(MINOR_SUPERVISED);
    expect(minorCaution.labelEn).toContain('Weight cut for under 18 with care');
    expect(minorCaution.warningsEn.join(' ')).toContain('stop and see a doctor');
    expect(minorCaution.warningsEn.join(' ')).not.toMatch(RAW_ENUM_RE);

    const adultRate = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 });
    expect(adultRate.labelEn).toContain('Weight cut blocked: rate above the practical gate');
    expect(adultRate.blockedReasonsEn.join(' ')).toMatch(/Rate 1%\/wk is above the practical gate of 0\.75%\/wk/);
    expect(adultRate.blockedReasonsEn.join(' ')).toContain('NOT a target and NOT a safe threshold');

    const adultCaution = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.08 });
    expect(adultCaution.labelEn).toBe('Weight cut with care: rate 0.6%/wk — discuss with a doctor');
    expect(adultCaution.warningsEn.join(' ')).toMatch(/Rate 0\.6%\/wk is above the comfortable 0\.5%\/wk/);

    const adultOk = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 });
    expect(adultOk.labelEn).toBe('Weight cut acceptable: rate 0.4%/wk within the practical guideline');
    expect(adultOk.notesEn.join(' ')).toContain('within the practical guideline of ≤0.5%/wk');

    const noData = assessArmWeightCut();
    expect(noData.labelEn).toBe('Weight cut: no data — enter age, weight and time to weigh-in');
    expect(noData.blockedReasonsEn.join(' ')).toMatch(/No data to assess/);
    expect(noData.blockedReasonsEn.join(' ')).toContain('10–100 years');
  });

  it('formatArmWeightCutGuardNote: EN при locale="en", RU по умолчанию, пустая строка при null/undefined', () => {
    expect(formatArmWeightCutGuardNote(null, 'en')).toBe('');
    expect(formatArmWeightCutGuardNote(undefined, 'en')).toBe('');

    const ok = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 });
    const ruNote = formatArmWeightCutGuardNote(ok);
    expect(formatArmWeightCutGuardNote(ok, 'ru')).toBe(ruNote);
    expect(ruNote).toBe(
      'Сгонка допустима: темп 0.4%/нед в пределах практического ориентира · темп 0.4%/нед · порог 0.75%/нед (практический гейт)',
    );
    const enNote = formatArmWeightCutGuardNote(ok, 'en');
    expect(enNote).toBe(
      'Weight cut acceptable: rate 0.4%/wk within the practical guideline · rate 0.4%/wk · threshold 0.75%/wk (practical app gate)',
    );
    expect(enNote).not.toMatch(CYRILLIC_RE);
    expect(enNote).not.toMatch(RAW_ENUM_RE);

    const noCut = assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 80 });
    expect(formatArmWeightCutGuardNote(noCut)).toBe(
      'Сгонка не требуется · без сгонки · порог 0.75%/нед (практический гейт)',
    );
    expect(formatArmWeightCutGuardNote(noCut, 'en')).toBe(
      'No weight cut needed · no cut · threshold 0.75%/wk (practical app gate)',
    );

    const blocked = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 });
    expect(formatArmWeightCutGuardNote(blocked)).toMatch(/^Сгонка заблокирована: темп выше практического гейта/);
    const blockedEn = formatArmWeightCutGuardNote(blocked, 'en');
    expect(blockedEn).toContain('Weight cut blocked: rate above the practical gate');
    expect(blockedEn).toContain('threshold 0.75%/wk (practical app gate)');
    expect(blockedEn).not.toMatch(CYRILLIC_RE);
    expect(containsUnsafeCutAdvice(blockedEn)).toBe(false);
  });

  it('redFlagAction: referralEn при stop, пустой при [], matched и RU прежние', () => {
    const empty = armWeightCutRedFlagAction([]);
    expect(empty.stop).toBe(false);
    expect(empty.referral).toBe('');
    expect(empty.referralEn).toBe('');
    expect(empty.matched).toEqual([]);

    const flagged = armWeightCutRedFlagAction(['dizziness', 'dark_urine', 'unknown']);
    expect(flagged.stop).toBe(true);
    expect(flagged.matched).toEqual(['dizziness', 'dark_urine']);
    expect(flagged.referral).toBe('остановить сгонку/тренировку и обратиться к врачу; это не диагноз.');
    expect(flagged.referralEn).toBe('stop cutting/training and see a doctor; this is not a diagnosis.');
    expect(flagged.referralEn).toContain('see a doctor');
    expect(flagged.referralEn).toContain('not a diagnosis');
    expect(flagged.referralEn).not.toMatch(CYRILLIC_RE);
    expect(flagged.referralEn).not.toMatch(RAW_ENUM_RE);

    for (const flag of ARM_WEIGHT_CUT_RED_FLAGS) {
      const res = armWeightCutRedFlagAction([flag.id]);
      expect(res.referralEn, flag.id).toBe('stop cutting/training and see a doctor; this is not a diagnosis.');
    }
  });

  it('RU-поля прежние (выборочные точные строки RU-дефолта)', () => {
    const noData = assessArmWeightCut();
    expect(noData.label).toBe('Сгонка: нет данных — заполните возраст, вес и срок до взвешивания');
    expect(noData.notes[0]).toMatch(/^Нет данных для оценки: заполните корректные возраст 10–100 лет/);

    const adultOk = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.72 });
    expect(adultOk.label).toBe('Сгонка допустима: темп 0.4%/нед в пределах практического ориентира');
    expect(adultOk.notes.join(' ')).toContain('Порог 0.75%/нед — практический гейт приложения');

    const adultCaution = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 78.08 });
    expect(adultCaution.label).toBe('Сгонка с осторожностью: темп 0.6%/нед — обсудите с врачом');

    const blocked = assessArmWeightCut({ ...ADULT_BASE, targetWeightKg: 76.8 });
    expect(blocked.label).toBe('Сгонка заблокирована: темп выше практического гейта — обсудите с врачом');
    expect(blocked.blockedReasons[0]).toContain('Темп 1%/нед выше практического гейта 0.75%/нед для взрослых');

    const minorBlocked = assessArmWeightCut(MINOR_BASE);
    expect(minorBlocked.label).toBe(
      'Сгонка для <18 заблокирована: только с врачом/квалифицированным тренером и согласием родителей/опекуна',
    );
    expect(minorBlocked.blockedReasons.join(' ')).toContain('не подтверждено наблюдение врача');
    expect(minorBlocked.blockedReasons.join(' ')).toContain('не подтверждено согласие родителей/опекуна');

    const minorMethods = assessArmWeightCut({ ...MINOR_SUPERVISED, methods: ['sauna'] });
    expect(minorMethods.label).toBe('Сгонка для <18 заблокирована: запрещённые методы — обратитесь к врачу');
    expect(minorMethods.blockedReasons.join(' ')).toContain('Сауна / парная');

    const adultTarget = assessArmWeightCut({ ageYears: 25, startWeightKg: 80, targetWeightKg: 80 });
    expect(adultTarget.label).toBe('Сгонка не требуется');
    expect(adultTarget.notes).toEqual(['Целевой вес совпадает со стартовым: сгонка не требуется.']);
  });

  it('EN-тексты не утверждают «safe/healthy» про дегидратацию/сгонку/сауну', () => {
    const enTexts = allOwnTexts().filter((text) => text.trim().length > 0 && !CYRILLIC_RE.test(text));
    expect(enTexts.length).toBeGreaterThan(40);
    for (const text of enTexts) {
      expect(text, text).not.toMatch(
        /\b(?:safe|healthy|beneficial)\s+(?:dehydration|cutting|sauna|steam|fluid|weight\s+loss)\b/i,
      );
    }
  });
});
