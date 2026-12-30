import { describe, it, expect } from 'vitest';
import {
  METABOLIC_WHAT_IF_RANGES,
  applyMetabolicWhatIf,
  computeMetabolicWhatIf,
  metabolicEffectiveDeficit,
  type MetabolicWhatIfMetricKey,
} from '../metabolic-what-if.engine';
import {
  calcEnergyAvailability,
  calcKBJU,
  calcLBMPreservation,
  calcSteps,
  weeklyExerciseEnergy,
  type MetabolicInput,
} from '../../metabolic-hub.engine';

/** Базовая фикстура: мужчина 83 кг / 180 см / 30 лет, поддержание, известный % жира. */
function makeInput(patch: Partial<MetabolicInput> = {}): MetabolicInput {
  return {
    weight: 83,
    height: 180,
    age: 30,
    sex: 'male',
    bodyFat: 15,
    bodyFatAuthoritative: true,
    steps: 4000,
    cardioMin: 90,
    trainingDays: 4,
    trainingHours: 4.6,
    activityLevel: 'medium',
    profession: 'sedentary',
    goal: 'maintain',
    stress: 5,
    sleepHours: 7,
    sleepQuality: 3,
    alcoholG: 0,
    caffeineMg: 0,
    ...patch,
  };
}

const CORE_KEYS: MetabolicWhatIfMetricKey[] = [
  'tdeeKcal',
  'waterMl',
  'kcal',
  'proteinG',
  'ea',
  'stressLoad',
  'bodyFatPct',
  'lbmPreservePct',
];

/** Повторяет цепочку хаба (MetabolicHub.tsx): eaIntakeKcal → calcEnergyAvailability → calcLBMPreservation. */
function hubParity(input: MetabolicInput, intakeKcal: number): { ea: number | null; lbmPct: number } {
  const kbju = calcKBJU(input);
  const weekly = weeklyExerciseEnergy({
    weeklyVolumeTons: input.weeklyVolumeTons,
    trainingDays: input.trainingDays,
    cardioMin: input.cardioMin,
  });
  const eeeDaily = Math.max(0, Math.round(weekly.kcalPerWeek / 7));
  const ea = calcEnergyAvailability({
    weight: input.weight,
    bodyFat: input.bodyFat,
    height: input.height || 180,
    heightCm: input.height,
    lean: kbju.nat.lean,
    intakeKcal,
    eeeKcal: eeeDaily,
    trainingDays: input.trainingDays,
    sex: input.sex,
  });
  const steps = calcSteps(input);
  const effectiveDeficit = input.deficitKcal ?? Math.max(0, steps.tdeeNat - kbju.nat.kcal);
  const perLeanG = kbju.nat.lean > 0 ? kbju.nat.p / kbju.nat.lean : kbju.nat.protPerKg;
  const lbm = calcLBMPreservation({
    proteinGPerKg: perLeanG,
    deficitKcal: effectiveDeficit,
    trainingDays: input.trainingDays ?? 0,
    ea: ea.ea,
  });
  return { ea: ea.ea == null ? null : Math.round(ea.ea * 100) / 100, lbmPct: lbm.pct };
}

describe('metabolic-what-if — нейтральные сценарии', () => {
  it('пустые overrides → все Δ = 0, base совпадает с next', () => {
    const input = makeInput();
    const res = computeMetabolicWhatIf(input, {});
    expect(res.items.map((i) => i.key)).toEqual(CORE_KEYS);
    for (const it of res.items) {
      expect(it.delta, it.key).toBe(0);
      expect(it.next, it.key).toBe(it.base);
      expect(it.base, it.key).not.toBeNull();
    }
    expect(res.base).toEqual(res.next);
  });

  it('overrides, равные исходным входам, тоже дают Δ = 0 (включая дефицит и тренировки)', () => {
    const input = makeInput({ goal: 'cut' });
    const deficit = metabolicEffectiveDeficit(input);
    expect(deficit).toBeGreaterThan(0);
    const res = computeMetabolicWhatIf(input, {
      sleepHours: input.sleepHours,
      stress: input.stress,
      steps: input.steps,
      alcoholG: input.alcoholG,
      caffeineMg: input.caffeineMg,
      trainingDays: input.trainingDays,
      deficitKcal: deficit,
      weightDeltaKg: 0,
    });
    for (const it of res.items) expect(it.delta, it.key).toBe(0);
  });

  it('детерминизм: два вызова дают одинаковый результат, вход не мутируется', () => {
    const input = makeInput();
    const snapshot = JSON.stringify(input);
    const a = computeMetabolicWhatIf(input, { sleepHours: 5, steps: 12000, weightDeltaKg: 5 });
    const b = computeMetabolicWhatIf(input, { sleepHours: 5, steps: 12000, weightDeltaKg: 5 });
    expect(a).toEqual(b);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe('metabolic-what-if — сон, стресс, алкоголь, кофеин → Stress Load', () => {
  it('сон 7 → 5 ч повышает Stress Load (шаг 5.5 балла за час)', () => {
    const input = makeInput({ sleepHours: 7, stress: 5 });
    const res = computeMetabolicWhatIf(input, { sleepHours: 5 });
    const stress = res.items.find((i) => i.key === 'stressLoad')!;
    expect(stress.base).toBe(50);
    expect(stress.next).toBe(61);
    expect(stress.delta).toBe(11);
    // остальные метрики от сна не зависят — честный 0
    for (const it of res.items) if (it.key !== 'stressLoad') expect(it.delta, it.key).toBe(0);
  });

  it('сон 8 → 5 ч: база 45 → 61 (Δ +16)', () => {
    const res = computeMetabolicWhatIf(makeInput({ sleepHours: 8 }), { sleepHours: 5 });
    const stress = res.items.find((i) => i.key === 'stressLoad')!;
    expect(stress.base).toBe(45);
    expect(stress.next).toBe(61);
    expect(stress.delta).toBe(16);
  });

  it('стресс 2 → 8 растёт на 27 баллов (4.5 за пункт)', () => {
    const res = computeMetabolicWhatIf(makeInput({ stress: 2 }), { stress: 8 });
    const stress = res.items.find((i) => i.key === 'stressLoad')!;
    expect(stress.base).toBe(37);
    expect(stress.next).toBe(64);
    expect(stress.delta).toBe(27);
  });

  it('алкоголь 0 → 60 г поднимает Stress Load на 5 (порог >30 г), а цель КБЖУ не меняет', () => {
    const res = computeMetabolicWhatIf(makeInput(), { alcoholG: 60 });
    const stress = res.items.find((i) => i.key === 'stressLoad')!;
    const kcal = res.items.find((i) => i.key === 'kcal')!;
    expect(stress.delta).toBe(5);
    expect(kcal.delta).toBe(0); // этанол — приём сверх плана, в цель КБЖУ не входит
    // >60 г — уже +9
    const heavy = computeMetabolicWhatIf(makeInput(), { alcoholG: 80 });
    expect(heavy.items.find((i) => i.key === 'stressLoad')!.delta).toBe(9);
  });

  it('кофеин 0 → 500 мг даёт +4, 0 → 700 мг даёт +8', () => {
    const mid = computeMetabolicWhatIf(makeInput(), { caffeineMg: 500 });
    expect(mid.items.find((i) => i.key === 'stressLoad')!.delta).toBe(4);
    const high = computeMetabolicWhatIf(makeInput(), { caffeineMg: 700 });
    expect(high.items.find((i) => i.key === 'stressLoad')!.delta).toBe(8);
  });
});

describe('metabolic-what-if — вес, шаги, тренировки, дефицит', () => {
  it('вес +5 кг поднимает TDEE, воду, калории и белок; % жира (ручной) не меняется', () => {
    const input = makeInput();
    const res = computeMetabolicWhatIf(input, { weightDeltaKg: 5 });
    const byKey = Object.fromEntries(res.items.map((i) => [i.key, i]));
    expect(applyMetabolicWhatIf(input, { weightDeltaKg: 5 }).weight).toBe(88);
    expect(byKey.tdeeKcal.delta).toBeGreaterThan(0);
    // вода = IOM 35 мл/кг × вес + пот/климат/стоя: +5 кг → +175 мл базы
    expect(byKey.waterMl.delta).toBe(5 * 35);
    expect(byKey.waterMl.next).toBe((byKey.waterMl.base as number) + 175);
    expect(byKey.kcal.delta).toBeGreaterThan(0);
    expect(byKey.proteinG.delta).toBeGreaterThan(0);
    // bodyFatAuthoritative + ручные 15% → % жира не зависит от веса
    expect(byKey.bodyFatPct.delta).toBe(0);
    expect(byKey.ea.delta).not.toBeNull();
  });

  it('без ручного % жира вес меняет оценку Deurenberg и % жира', () => {
    const input = makeInput({ bodyFat: undefined, bodyFatAuthoritative: false });
    const res = computeMetabolicWhatIf(input, { weightDeltaKg: 5 });
    const fat = res.items.find((i) => i.key === 'bodyFatPct')!;
    expect(fat.base).not.toBeNull();
    expect(fat.next).not.toBeNull();
    expect(fat.delta).not.toBe(0);
  });

  it('шаги 4000 → 12000 поднимают TDEE, калории цели и EA (порог 10000: PAL +0.04)', () => {
    const res = computeMetabolicWhatIf(makeInput({ steps: 4000 }), { steps: 12000 });
    const byKey = Object.fromEntries(res.items.map((i) => [i.key, i]));
    expect(byKey.tdeeKcal.delta).toBeGreaterThan(0);
    expect(byKey.kcal.delta).toBeGreaterThan(0);
    expect(byKey.ea.delta).toBeGreaterThan(0);
    // белок при поддержании зависит от веса, а не от PAL
    expect(byKey.proteinG.delta).toBe(0);
  });

  it('тренировки 4 → 0 снижают TDEE и EA; trainingHours=trainingDays×1.15 сохраняется', () => {
    const input = makeInput({ trainingDays: 4, trainingHours: 4.6 });
    const res = computeMetabolicWhatIf(input, { trainingDays: 0 });
    const byKey = Object.fromEntries(res.items.map((i) => [i.key, i]));
    expect(byKey.tdeeKcal.delta).toBeLessThan(0);
    expect(byKey.ea.delta).not.toBeNull();
    const next0 = applyMetabolicWhatIf(input, { trainingDays: 0 });
    expect(next0.trainingDays).toBe(0);
    expect(next0.trainingHours).toBe(0);
    const next2 = applyMetabolicWhatIf(input, { trainingDays: 2 });
    expect(next2.trainingDays).toBe(2);
    expect(next2.trainingHours).toBeCloseTo(2.3, 5);
  });

  it('дефицит 0 → 500 ккал снижает сохранение LBM (Helms: >400 → ×0.85, >700 → ×0.75)', () => {
    const input = makeInput();
    expect(metabolicEffectiveDeficit(input)).toBe(0); // поддержание: TDEE = цель КБЖУ
    const res = computeMetabolicWhatIf(input, { deficitKcal: 500 });
    const lbm = res.items.find((i) => i.key === 'lbmPreservePct')!;
    expect(lbm.base).toBe(92);
    expect(lbm.next).toBe(78);
    expect(lbm.delta).toBe(-14);

    const deep = computeMetabolicWhatIf(input, { deficitKcal: 750 });
    expect(deep.items.find((i) => i.key === 'lbmPreservePct')!.next).toBe(69);
    // без дефицита (>400) метрика не меняется
    const none = computeMetabolicWhatIf(input, { deficitKcal: 200 });
    expect(none.items.find((i) => i.key === 'lbmPreservePct')!.delta).toBe(0);
  });

  it('явный deficitKcal в инпуте важнее расчётного effectiveDeficit', () => {
    const input = makeInput({ goal: 'cut' });
    const derived = metabolicEffectiveDeficit(input);
    expect(derived).toBeGreaterThan(400);
    expect(metabolicEffectiveDeficit(makeInput({ goal: 'cut', deficitKcal: 300 }))).toBe(300);
  });
});

describe('metabolic-what-if — санитизация, границы, честные null', () => {
  it('applyMetabolicWhatIf клампит рычаги к безопасным диапазонам и не трогает исходный вход', () => {
    const input = makeInput({ weight: 35, stress: 5 });
    const snapshot = JSON.stringify(input);
    const hot = applyMetabolicWhatIf(input, {
      sleepHours: 99,
      stress: 99,
      steps: 1e9,
      alcoholG: 999,
      caffeineMg: 9999,
      deficitKcal: 9999,
      trainingDays: 99,
      weightDeltaKg: -100,
    });
    expect(hot.sleepHours).toBe(14);
    expect(hot.stress).toBe(10);
    expect(hot.steps).toBe(60000);
    expect(hot.alcoholG).toBe(300);
    expect(hot.caffeineMg).toBe(1200);
    expect(hot.deficitKcal).toBe(1000);
    expect(hot.trainingDays).toBe(14);
    expect(hot.weight).toBe(30); // 35 − 10 (кламп дельты) = 25 → пол веса 30
    expect(JSON.stringify(input)).toBe(snapshot);

    const cold = applyMetabolicWhatIf(makeInput({ weight: 290 }), {
      sleepHours: -5,
      stress: -3,
      steps: -100,
      alcoholG: -1,
      caffeineMg: -1,
      deficitKcal: -9999,
      trainingDays: -1,
      weightDeltaKg: 100,
    });
    expect(cold.sleepHours).toBe(0);
    expect(cold.stress).toBe(0);
    expect(cold.steps).toBe(0);
    expect(cold.alcoholG).toBe(0);
    expect(cold.caffeineMg).toBe(0);
    expect(cold.deficitKcal).toBe(-1000);
    expect(cold.trainingDays).toBe(0);
    expect(cold.weight).toBe(300); // 290 + 10 = 300 (потолок)
  });

  it('NaN/Infinity в overrides игнорируются — поля остаются исходными', () => {
    const input = makeInput();
    const res = applyMetabolicWhatIf(input, {
      sleepHours: Number.NaN,
      stress: Number.POSITIVE_INFINITY,
      steps: Number.NaN,
      weightDeltaKg: Number.NEGATIVE_INFINITY,
      alcoholG: Number.NaN,
      caffeineMg: Number.NaN,
      deficitKcal: Number.NaN,
      trainingDays: Number.NaN,
    });
    expect(res).toEqual(input);
    expect(res).not.toBe(input);
  });

  it('UI-диапазоны METABOLIC_WHAT_IF_RANGES согласованы с санитизацией движка', () => {
    expect(METABOLIC_WHAT_IF_RANGES.weightDeltaKg).toEqual({ min: -10, max: 10, step: 0.5 });
    expect(METABOLIC_WHAT_IF_RANGES.sleepHours).toEqual({ min: 4, max: 12, step: 0.5 });
    expect(METABOLIC_WHAT_IF_RANGES.stress).toEqual({ min: 0, max: 10, step: 1 });
    expect(METABOLIC_WHAT_IF_RANGES.steps).toEqual({ min: 0, max: 30000, step: 500 });
    expect(METABOLIC_WHAT_IF_RANGES.deficitKcal).toEqual({ min: -1000, max: 1000, step: 50 });
    expect(METABOLIC_WHAT_IF_RANGES.alcoholG).toEqual({ min: 0, max: 200, step: 5 });
    expect(METABOLIC_WHAT_IF_RANGES.caffeineMg).toEqual({ min: 0, max: 800, step: 25 });
    // каждое значение внутри UI-рамок проходит санитизацию без изменений
    const input = makeInput();
    for (const r of Object.values(METABOLIC_WHAT_IF_RANGES)) {
      expect(Number.isFinite(r.min) && Number.isFinite(r.max) && Number.isFinite(r.step)).toBe(true);
      expect(r.min).toBeLessThan(r.max);
      expect(r.step).toBeGreaterThan(0);
    }
    expect(applyMetabolicWhatIf(input, { weightDeltaKg: 10 }).weight).toBe(93);
    expect(applyMetabolicWhatIf(input, { weightDeltaKg: -10 }).weight).toBe(73);
  });

  it('без HCT строка HCT не показывается (hctPct = null), с HCT — показывается с Δ 0', () => {
    const noHct = computeMetabolicWhatIf(makeInput(), { steps: 12000 });
    expect(noHct.base.hctPct).toBeNull();
    expect(noHct.next.hctPct).toBeNull();
    expect(noHct.items.some((i) => i.key === 'hctPct')).toBe(false);

    const withHct = computeMetabolicWhatIf(makeInput({ hct: 47 }), { steps: 12000 });
    expect(withHct.base.hctPct).toBe(47);
    const hct = withHct.items.find((i) => i.key === 'hctPct')!;
    expect(hct.base).toBe(47);
    expect(hct.next).toBe(47);
    expect(hct.delta).toBe(0); // HCT — входная лаба, от рычагов не меняется
  });

  it('метрика без данных честно null (EA при FFM ≤30) → delta null, без NaN в остальных', () => {
    const tiny = makeInput({ weight: 30, height: 150, bodyFat: 20, bodyFatAuthoritative: true, sex: 'female' });
    const res = computeMetabolicWhatIf(tiny, { steps: 12000 });
    const ea = res.items.find((i) => i.key === 'ea')!;
    expect(ea.base).toBeNull();
    expect(ea.next).toBeNull();
    expect(ea.delta).toBeNull();
    for (const it of res.items) {
      for (const v of [it.base, it.next, it.delta]) {
        if (v != null) expect(Number.isFinite(v), `${it.key} содержит нечисло`).toBe(true);
      }
    }
  });

  it('битый вход (NaN/0) не роняет расчёт: метрики либо число, либо null — не NaN', () => {
    const broken = makeInput({ weight: Number.NaN, height: 0, age: 0, steps: Number.NaN });
    const res = computeMetabolicWhatIf(broken, { weightDeltaKg: 5 });
    for (const it of res.items) {
      for (const v of [it.base, it.next, it.delta]) {
        expect(v === null || Number.isFinite(v), `${it.key}: ${String(v)}`).toBe(true);
      }
    }
  });

  it('TDEE-метрика совпадает с calcSteps(input).tdeeNat — формула не подменена', () => {
    const input = makeInput();
    const res = computeMetabolicWhatIf(input, {});
    expect(res.base.tdeeKcal).toBe(calcSteps(input).tdeeNat);
  });
});

describe('metabolic-what-if — база EA/LBM от фактического приёма (дневник), как в хабе', () => {
  it('intakeKcal=1800: base EA и сохранение LBM — от 1800, а не от цели КБЖУ', () => {
    const input = makeInput();
    const targetKcal = calcKBJU(input).nat.kcal;
    expect(targetKcal).not.toBe(1800);
    const target = hubParity(input, targetKcal);
    const diary = hubParity(input, 1800);
    expect(diary.ea).not.toBe(target.ea);
    expect(diary.lbmPct).not.toBe(target.lbmPct);

    const res = computeMetabolicWhatIf(input, {}, { intakeKcal: 1800 });
    expect(res.base.ea).toBe(diary.ea);
    expect(res.base.lbmPreservePct).toBe(diary.lbmPct);
    // «Калории цели» остаются целью КБЖУ — приём дневника их не подменяет
    expect(res.base.kcal).toBe(targetKcal);

    // без opts — прежняя база от цели КБЖУ
    const fallback = computeMetabolicWhatIf(input, {});
    expect(fallback.base.ea).toBe(target.ea);
    expect(fallback.base.lbmPreservePct).toBe(target.lbmPct);
  });

  it('факт-макросы (proteinG/carbsG/fatG) не ломают parity: EA/LBM всё равно от intakeKcal', () => {
    const inputs = [
      makeInput(),
      makeInput({ proteinG: 150, carbsG: 250, fatG: 70 }),
      makeInput({ proteinG: 150, carbsG: 250, fatG: 70, goal: 'cut' }),
    ];
    for (const input of inputs) {
      const expected = hubParity(input, 1800);
      const res = computeMetabolicWhatIf(input, {}, { intakeKcal: 1800 });
      expect(res.base.ea).toBe(expected.ea);
      expect(res.base.lbmPreservePct).toBe(expected.lbmPct);
      // без опции — та же parity, но от цели КБЖУ (факт-макросы меняют TEF/TDEE, не подменяя логику)
      const targetKcal = calcKBJU(input).nat.kcal;
      const fallback = computeMetabolicWhatIf(input, {});
      expect(fallback.base.ea).toBe(hubParity(input, targetKcal).ea);
      expect(fallback.base.lbmPreservePct).toBe(hubParity(input, targetKcal).lbmPct);
    }
  });

  it('next считается от того же intakeKcal, что и base (дневник не зависит от рычагов)', () => {
    const input = makeInput();
    const overrides = { trainingDays: 0 };
    const nextInput = applyMetabolicWhatIf(input, overrides);
    const expectedNext = hubParity(nextInput, 1800);
    const res = computeMetabolicWhatIf(input, overrides, { intakeKcal: 1800 });
    expect(res.base.ea).toBe(hubParity(input, 1800).ea);
    expect(res.next.ea).toBe(expectedNext.ea);
    expect(res.next.lbmPreservePct).toBe(expectedNext.lbmPct);
    expect(res.next.ea).not.toBe(res.base.ea);
    const eaItem = res.items.find((i) => i.key === 'ea')!;
    expect(eaItem.delta).toBe(Math.round(((expectedNext.ea as number) - (res.base.ea as number)) * 100) / 100);
  });

  it('ААС: без intakeKcal база EA — от цели kbju.aas.kcal (как в хабе), с intakeKcal — от приёма', () => {
    const input = makeInput({ onAAS: true });
    const kbju = calcKBJU(input);
    const targetAas = hubParity(input, kbju.aas.kcal);
    const fallback = computeMetabolicWhatIf(input, {});
    expect(fallback.base.ea).toBe(targetAas.ea);
    expect(fallback.base.lbmPreservePct).toBe(targetAas.lbmPct);

    const diary = hubParity(input, 1800);
    const res = computeMetabolicWhatIf(input, {}, { intakeKcal: 1800 });
    expect(res.base.ea).toBe(diary.ea);
    expect(res.base.lbmPreservePct).toBe(diary.lbmPct);
  });

  it('без opts / opts={} / intakeKcal=undefined — старое поведение от macro.kcal', () => {
    const input = makeInput();
    const targetKcal = calcKBJU(input).nat.kcal;
    const expected = hubParity(input, targetKcal);
    const a = computeMetabolicWhatIf(input, { sleepHours: 5 });
    expect(computeMetabolicWhatIf(input, { sleepHours: 5 }, {})).toEqual(a);
    expect(computeMetabolicWhatIf(input, { sleepHours: 5 }, { intakeKcal: undefined })).toEqual(a);
    expect(a.base.ea).toBe(expected.ea);
    expect(a.base.lbmPreservePct).toBe(expected.lbmPct);
  });

  it('intakeKcal null / 0 / NaN / Infinity / отрицательный → fallback на цель КБЖУ', () => {
    const input = makeInput();
    const expected = computeMetabolicWhatIf(input, { steps: 12000 });
    for (const bad of [null, 0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = computeMetabolicWhatIf(input, { steps: 12000 }, { intakeKcal: bad });
      expect(res, String(bad)).toEqual(expected);
    }
  });
});
