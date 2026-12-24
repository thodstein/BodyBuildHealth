import { describe, expect, it } from 'vitest';
import { calculateSupportTZ } from '../engine';
import { runSupportUnified } from '../index';
import { buildScheduleFromPlan, resolvePlanDose } from '../substances';
import { buildMapperCtx } from '../mapper-ctx';
import { resolvePlan, isDoctorControlled } from '../../tz-mapper-engine';
import { findSeparationRules } from '../../../data/separation-timing-db';
import { PREANALYTIC_EFFECTS_DB, ASSAY_INTERFERENCE_DB } from '../../../data/assay-interference-db';
import { addonsFor } from '../../support-phase-labs.engine';
import { canonId } from '../shared-constants';
import { DEFAULT_STATE } from '../../../ui/screens/Calculator/Calc.types';
import type { CalculatorState } from '../types';

function stateWithAas(ids: string[]): CalculatorState {
  return {
    ...DEFAULT_STATE,
    pharma: {
      ...DEFAULT_STATE.pharma,
      phase: 'course' as const,
      aas: ids.map((id) => ({ id, doseMgWeek: 250, weeks: 12 })),
    },
  };
}

describe('course pharmacology mandatory rules', () => {
  it('adds hCG for any AAS course and does not auto-assign cabergoline', () => {
    const result = calculateSupportTZ(stateWithAas(['test_enan', 'tren_enan']));

    expect(result.selectedSubstances).toContain('hcg');
    expect(result.selectedSubstances).toContain('hydration');
    expect(result.selectedSubstances).toContain('cardio_aerobic');
    expect(result.selectedSubstances).toContain('electrolyte_balance');
    expect(result.selectedSubstances).not.toContain('cabergoline');
  });

  it('adds agmatine for nandrolone and keeps cabergoline lab-gated', () => {
    const result = calculateSupportTZ(stateWithAas(['test_enan', 'nandrolone_decanoate']));

    expect(result.selectedSubstances).toContain('agmatine');
    expect(result.selectedSubstances).not.toContain('cabergoline');
    expect(result.phaseAssignedDrugs?.some((d) => d.id === 'agmatine')).toBe(true);
  });

  it('keeps foundation support out of pill burden', () => {
    const result = runSupportUnified(stateWithAas(['test_enan']));
    const foundation = result.substances.filter((s) =>
      ['hydration', 'cardio_aerobic', 'electrolyte_balance'].includes(s.id),
    );

    expect(foundation).toHaveLength(3);
    expect(foundation.every((s) => s.kind === 'lifestyle' || s.kind === 'mineral')).toBe(true);
    expect(result.pillBurden?.totalSubstances).toBeLessThan(result.substances.length);
  });

  it('builds the combined test + tren + DHB course profile (gates Rx without triggers, enables on vitals/symptoms)', () => {
    const result = calculateSupportTZ(stateWithAas(['test_enan', 'tren_enan', 'dhb']));
    const ids = new Set(result.selectedSubstances);

    const expected = [
      'hcg',
      'hydration',
      'cardio_aerobic',
      'electrolyte_balance',
      'nac',
      'astragalus',
      'cordyceps',
      'magnesium_l_threonate',
      'phosphatidylserine',
      'vitamin_b12',
      'nattokinase',
      'serrapeptase',
      'hesperidin',
      'pycnogenol',
      'citrulline',
      'bergamot',
      'tmg',
      'astaxanthin',
      'alpha_lipoic',
      'curcumin',
      'berberine',
    ];
    for (const id of expected) expect(ids.has(id)).toBe(true);
    // Без АД>=140 / ЧСС>=85 / симптомов рецептурные Rx не назначаются вслепую
    expect(ids.has('telmisartan')).toBe(false);
    expect(ids.has('nebivolol')).toBe(false);
    expect(ids.has('tadalafil')).toBe(false);
    expect(ids.has('cabergoline')).toBe(false);
    // На тренболоне калийсберегающий/почечный одуванчик пропускается
    expect(ids.has('dandelion')).toBe(false);
    expect(result.protocolWarnings?.some((w) => w.includes('КАБЕРГОЛИН'))).toBe(true);
    expect(result.selectedSubstances.length).toBeLessThanOrEqual(40);
    expect(
      ['warfarin', 'enoxaparin', 'sulodexide', 'lumbrokinase', 'dipyridamole', 'pentoxifylline'].some((id) =>
        ids.has(id),
      ),
    ).toBe(false);

    // С подтверждёнными триггерами (гипертензия II, ЧСС 92, снижение либидо) Rx включаются
    const withVitals = stateWithAas(['test_enan', 'tren_enan', 'dhb']);
    withVitals.cardio = {
      ...withVitals.cardio,
      bpStage: 'hypertension2',
      heartRate: 92,
    };
    withVitals.symptoms = ['low_libido'];
    const withVitalsRec = resolvePlan(buildMapperCtx(withVitals, 'medium'));
    const vIds = new Set(withVitalsRec.subs.map((s) => canonId(s.substanceId)));
    expect(vIds.has('telmisartan')).toBe(true);
    expect(vIds.has('nebivolol')).toBe(true);
    expect(vIds.has('tadalafil')).toBe(true);
  });

  it('calculateSupportTZ и resolvePlan дают один и тот же план (единый источник)', () => {
    const state = stateWithAas(['test_enan', 'tren_enan', 'dhb']);
    const engineIds = new Set(calculateSupportTZ(state).selectedSubstances.map((id: string) => canonId(id)));
    const rec = resolvePlan(buildMapperCtx(state, 'medium'));
    const recIds = new Set(rec.subs.map((s) => canonId(s.substanceId)));

    for (const id of recIds) expect(engineIds.has(id)).toBe(true);
    for (const id of engineIds) expect(recIds.has(id)).toBe(true);
  });

  it('phaseAssignedDrugs несут Rx-статус из медицинского мета без изменения причины/триггера', () => {
    const result = calculateSupportTZ(stateWithAas(['test_enan', 'nandrolone_decanoate']));
    const drugs = result.phaseAssignedDrugs || [];
    expect(drugs.length).toBeGreaterThan(0);
    expect(drugs.every((d) => typeof d.rx === 'boolean' && typeof d.prescriptionOnly === 'boolean')).toBe(true);
    const agmatine = drugs.find((d) => d.id === 'agmatine');
    expect(agmatine).toBeTruthy();
    expect(agmatine!.reason.length).toBeGreaterThan(0);
    expect(agmatine!.rx).toBe(false);
    expect(agmatine!.prescriptionOnly).toBe(false);
    const hcg = drugs.find((d) => d.id === 'hcg');
    if (hcg) {
      expect(hcg.rx).toBe(true);
      expect(hcg.prescriptionOnly).toBe(true);
    }
  });

  it('каберголин появляется ТОЛЬКО при подтверждённом PRL', () => {
    const labs = (panelSex: Record<string, string>) => ({
      ...DEFAULT_STATE.labs,
      fullPanel: { date: '2026-01-01', panelSex } as any,
    });

    const highPrl = stateWithAas(['test_enan', 'tren_enan']);
    highPrl.labs = labs({ Prolactin: '45' });
    const recHigh = resolvePlan(buildMapperCtx(highPrl, 'medium'));
    expect(recHigh.subs.some((s) => canonId(s.substanceId) === 'cabergoline')).toBe(true);
    expect(recHigh.protocolWarnings?.some((w) => w.includes('КАБЕРГОЛИН НЕ НАЗНАЧЕН'))).toBe(false);

    const normalPrl = stateWithAas(['test_enan', 'tren_enan']);
    normalPrl.labs = labs({ Prolactin: '12' });
    const recNormal = resolvePlan(buildMapperCtx(normalPrl, 'medium'));
    expect(recNormal.subs.some((s) => canonId(s.substanceId) === 'cabergoline')).toBe(false);
    expect(recNormal.protocolWarnings?.some((w) => w.includes('КАБЕРГОЛИН НЕ НАЗНАЧЕН'))).toBe(true);
  });

  it('popup добавления/удаления проходят через движок (manualChoices на любом уровне)', () => {
    const state = stateWithAas(['test_enan']);
    const baseRec = resolvePlan(buildMapperCtx(state, 'medium'));
    expect(baseRec.subs.some((s) => canonId(s.substanceId) === 'hcg')).toBe(true);

    const addedRec = resolvePlan(buildMapperCtx(state, 'medium', { addSubs: ['hydration'] }));
    expect(addedRec.subs.some((s) => canonId(s.substanceId) === 'hydration')).toBe(true);

    const removedRec = resolvePlan(buildMapperCtx(state, 'medium', { removeSubs: ['hcg'] }));
    expect(removedRec.subs.some((s) => canonId(s.substanceId) === 'hcg')).toBe(false);
    expect(removedRec.suppression?.some((s) => s.substanceId === 'hcg')).toBe(true);
  });

  it('образ жизни: шаги/курение/алкоголь входят в базу любого курса', () => {
    const result = calculateSupportTZ(stateWithAas(['test_enan']));
    for (const id of [
      'hydration',
      'cardio_aerobic',
      'electrolyte_balance',
      'daily_steps',
      'no_smoking',
      'no_alcohol',
    ]) {
      expect(result.selectedSubstances).toContain(id);
    }
  });

  it('образ жизни не считается таблетками и участвует в расчёте риска', () => {
    const result = runSupportUnified(stateWithAas(['test_enan']));
    const lifestyleIds = [
      'daily_steps',
      'no_smoking',
      'no_alcohol',
      'hydration',
      'cardio_aerobic',
      'electrolyte_balance',
    ];
    const lifestyle = result.substances.filter((s) => lifestyleIds.includes(s.id));
    expect(lifestyle).toHaveLength(6);
    expect(lifestyle.every((s) => s.kind === 'lifestyle' || s.kind === 'mineral')).toBe(true);
    expect(result.pillBurden?.totalSubstances).toBeLessThan(result.substances.length);
  });

  it('структурированный мониторинг: периоды по курсу и фазе', () => {
    const state = stateWithAas(['test_enan', 'tren_enan']);
    const rec = resolvePlan(buildMapperCtx(state, 'medium'));
    const sched = rec.monitoringSchedule || [];
    const ids = sched.map((s) => s.id);
    expect(ids).toContain('baseline');
    expect(ids).toContain('daily');
    expect(ids).toContain('week2');
    expect(ids).toContain('week4');
    expect(ids).toContain('week8');
    expect(ids).toContain('urgent');
    const week4 = sched.find((s) => s.id === 'week4')!;
    expect(week4.items.some((i) => i.marker.includes('PRL'))).toBe(true);
    const daily = sched.find((s) => s.id === 'daily')!;
    expect(daily.items.some((i) => i.marker.includes('АД'))).toBe(true);
    const baseline = sched.find((s) => s.id === 'baseline')!;
    const allBaseline = baseline.items.map((i) => i.marker).join(' | ');
    expect(allBaseline).toContain('ОАК с СОЭ');
    expect(allBaseline).toContain('ОАМ');
    expect(allBaseline).toContain('ИФР-1');
    expect(allBaseline).toContain('Почечный блок');
    expect(allBaseline).toContain('Системные панели');

    const pctState = stateWithAas(['test_enan']);
    pctState.pharma.phase = 'pct';
    const pctRec = resolvePlan(buildMapperCtx(pctState, 'medium'));
    const pctIds = (pctRec.monitoringSchedule || []).map((s) => s.id);
    expect(pctIds).toContain('post');
    expect(pctIds).not.toContain('week4');
    expect(pctRec.monitoringSchedule?.find((s) => s.id === 'post')?.items.some((i) => i.marker.includes('LH'))).toBe(
      true,
    );
  });

  it('bleeding-риск: 2+ фибринолитиков → предупреждение', () => {
    const tren = resolvePlan(buildMapperCtx(stateWithAas(['test_enan', 'tren_enan']), 'medium'));
    const fib = tren.subs.filter((s) =>
      ['nattokinase', 'serrapeptase', 'bromelain', 'aspirin', 'ginkgo', 'garlic', 'lumbrokinase'].includes(
        canonId(s.substanceId),
      ),
    );
    expect(fib.length).toBeGreaterThanOrEqual(2);
    expect(tren.protocolWarnings?.some((w) => w.includes('Фибринолитическая'))).toBe(true);

    const plain = resolvePlan(buildMapperCtx(stateWithAas(['test_enan']), 'medium'));
    expect(plain.protocolWarnings?.some((w) => w.includes('Фибринолитическая'))).toBe(false);
  });

  it('риски поддержки: гипотония при тройке АД-препаратов, K⁺-комбинации', () => {
    const state = stateWithAas(['test_enan', 'tren_enan']);
    const ctx = buildMapperCtx(state, 'medium', { addSubs: ['tadalafil', 'telmisartan', 'nebivolol'] });
    const rec = resolvePlan(ctx);
    expect(rec.supportRisks?.some((r) => r.id === 'hypotension' && r.level === 'high')).toBe(true);

    const kCtx = buildMapperCtx(state, 'medium', { addSubs: ['potassium', 'telmisartan'] });
    const kRec = resolvePlan(kCtx);
    expect(kRec.supportRisks?.some((r) => r.id === 'hyperkalemia')).toBe(true);

    const bpState = stateWithAas(['test_enan', 'tren_enan']);
    bpState.cardio = { ...bpState.cardio, bpStage: 'hypertension2' };
    const blockedCtx = buildMapperCtx(bpState, 'medium', { addSubs: ['spironolactone'] });
    const blockedRec = resolvePlan(blockedCtx);
    expect(blockedRec.subs.some((s) => s.substanceId === 'spironolactone')).toBe(true);
    expect(blockedRec.subs.some((s) => s.substanceId === 'telmisartan')).toBe(false);
    expect(blockedRec.protocolWarnings?.some((w) => w.includes('Блок-конфликт'))).toBe(true);
  });

  it('рецептурные препараты помечены как под контролем врача', () => {
    const rec = resolvePlan(buildMapperCtx(stateWithAas(['test_enan', 'tren_enan']), 'medium'));
    const doctorSubs = rec.subs.filter((s) => isDoctorControlled(s.substanceId));
    expect(doctorSubs.length).toBeGreaterThan(0);
    expect(doctorSubs.every((s) => isDoctorControlled(s.substanceId))).toBe(true);
    expect(isDoctorControlled('cabergoline')).toBe(true);
    expect(isDoctorControlled('memantine')).toBe(true);
    expect(isDoctorControlled('hydration')).toBe(false);
  });

  it('разнесение приёма: конфликтующие пары в плане находят правила', () => {
    const rules = findSeparationRules(['tadalafil', 'milk_thistle', 'iron', 'calcium', 'levothyroxine']);
    const keys = rules.map((r) => `${r.a}|${r.b}`);
    expect(keys).toContain('tadalafil|milk_thistle');
    expect(keys).toContain('iron|levothyroxine');
    expect(rules.some((r) => r.gap === '≥4 ч')).toBe(true);
  });

  it('преаналитика: полный список факторов и интерференции плана', () => {
    expect(PREANALYTIC_EFFECTS_DB.map((f) => f.factor).sort()).toEqual([
      'fasting',
      'hydration',
      'sleep',
      'stress',
      'time_of_day',
      'training',
    ]);
    expect(ASSAY_INTERFERENCE_DB.some((e) => e.substanceId === 'biotin')).toBe(true);
    expect(ASSAY_INTERFERENCE_DB.some((e) => e.substanceId === 'creatine')).toBe(true);
  });

  it('процедурная эскалация по HCT', () => {
    const labs = (hct: string) => ({
      ...DEFAULT_STATE.labs,
      fullPanel: { date: '2026-01-01', panelHematology: { HCT: hct } } as any,
    });

    // Проход 74: пороги — из HCT_THRESHOLDS/HGB_THRESHOLDS, а не литералами.
    // Было 52/185 и 48/175: 52 — женский «блок», 175 не было ни в одной шкале,
    // поэтому мужчина с нормальным HCT 50 получал «оценку гематолога».
    const hct55 = stateWithAas(['test_enan', 'tren_enan']);
    hct55.labs = labs('55');
    const rec55 = resolvePlan(buildMapperCtx(hct55, 'medium'));
    expect(rec55.procedures?.some((p) => p.id === 'erythrocytapheresis')).toBe(true);

    const hct53 = stateWithAas(['test_enan', 'tren_enan']);
    hct53.labs = labs('53');
    const rec53 = resolvePlan(buildMapperCtx(hct53, 'medium'));
    expect(rec53.procedures?.some((p) => p.id === 'erythrocytapheresis')).toBe(false);
    expect(rec53.procedures?.some((p) => p.id === 'hematology_review')).toBe(true);

    const hct50 = stateWithAas(['test_enan', 'tren_enan']);
    hct50.labs = labs('50');
    const rec50 = resolvePlan(buildMapperCtx(hct50, 'medium'));
    expect(rec50.procedures?.some((p) => p.id === 'hematology_review')).toBe(false);

    const hct45 = stateWithAas(['test_enan', 'tren_enan']);
    hct45.labs = labs('45');
    const rec45 = resolvePlan(buildMapperCtx(hct45, 'medium'));
    expect(rec45.procedures || []).toHaveLength(0);

    // Женщина: её шкала ниже (блок 52, эритроцитоз 48), и раньше HCT 49–51%
    // не давал ей ничего — фиксируем, что теперь даёт.
    const female = stateWithAas(['test_enan', 'tren_enan']);
    female.profile = { ...female.profile, sex: 'female' } as any;
    female.labs = labs('53');
    const recF53 = resolvePlan(buildMapperCtx(female, 'medium'));
    expect(recF53.procedures?.some((p) => p.id === 'erythrocytapheresis')).toBe(true);

    const female49 = stateWithAas(['test_enan', 'tren_enan']);
    female49.profile = { ...female49.profile, sex: 'female' } as any;
    female49.labs = labs('49');
    const recF49 = resolvePlan(buildMapperCtx(female49, 'medium'));
    expect(recF49.procedures?.some((p) => p.id === 'hematology_review')).toBe(true);
  });
});

function naturalState(labsOverride?: Record<string, Record<string, string>>, sex: 'male' | 'female' = 'male'): CalculatorState {
  return {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, sex },
    pharma: { ...DEFAULT_STATE.pharma, aas: [] },
    labs: labsOverride
      ? { ...DEFAULT_STATE.labs, fullPanel: { date: '2026-01-01', ...labsOverride } as any }
      : DEFAULT_STATE.labs,
  };
}

function idsOf(rec: ReturnType<typeof resolvePlan>) {
  return new Set(rec.subs.map((s) => canonId(s.substanceId)));
}

describe('comprehensive clinical & pharmacology matrix (post-audit invariants)', () => {
  it('1. натурал без ААС/рисков: нет слепых Rx и омега-3 без гипертриглицеридемии', () => {
    const rec = resolvePlan(buildMapperCtx(naturalState(), 'medium'));
    const ids = idsOf(rec);
    for (const rx of [
      'hcg',
      'telmisartan',
      'nebivolol',
      'tadalafil',
      'anastrozole',
      'cabergoline',
      'ezetimibe',
      'metformin',
      'spironolactone',
    ]) {
      expect(ids.has(rx)).toBe(false);
    }
    expect(ids.has('omega3')).toBe(false);
  });

  it('2. TRT (test_enan 125 мг/нед): нет слепого tadalafil/nebivolol/anastrozole без показаний', () => {
    const state = {
      ...DEFAULT_STATE,
      pharma: {
        ...DEFAULT_STATE.pharma,
        phase: 'trt' as const,
        aas: [{ id: 'test_enan', doseMgWeek: 125, weeks: 24 }],
      },
    };
    const rec = resolvePlan(buildMapperCtx(state, 'medium'));
    const ids = idsOf(rec);
    expect(ids.has('tadalafil')).toBe(false);
    expect(ids.has('nebivolol')).toBe(false);
    expect(ids.has('telmisartan')).toBe(false);
    expect(ids.has('anastrozole')).toBe(false);
    expect(ids.has('omega3')).toBe(false);
  });

  it('3. Test + Masteron: ИА только при подтверждённом высоком E2, без слепой омега-3', () => {
    const base = stateWithAas(['test_enan', 'drostanolone_propionate']);
    const recNoLabs = resolvePlan(buildMapperCtx(base, 'medium'));
    const idsNoLabs = idsOf(recNoLabs);
    expect(idsNoLabs.has('anastrozole')).toBe(false);
    expect(idsNoLabs.has('omega3')).toBe(false);

    const highE2 = stateWithAas(['test_enan', 'drostanolone_propionate']);
    highE2.labs = { ...DEFAULT_STATE.labs, fullPanel: { date: '2026-01-01', panelSex: { Estradiol: '110' } } as any };
    const recHighE2 = resolvePlan(buildMapperCtx(highE2, 'medium'));
    expect(idsOf(recHighE2).has('anastrozole')).toBe(true);
  });

  it('4. Болденон: предупреждение о супрессии E2, не 19-nor, ИА не назначается без высокого E2 + есть лаб-аддон', () => {
    const bold = stateWithAas(['bold_undec']);
    const rec = resolvePlan(buildMapperCtx(bold, 'medium'));
    const ids = idsOf(rec);
    expect(ids.has('anastrozole')).toBe(false);
    expect(ids.has('cabergoline')).toBe(false);
    const warnings = (rec.protocolWarnings || []).join('\n');
    expect(warnings).toMatch(/болденон|E2|эстрадиол/i);
    expect(warnings).not.toContain('КАБЕРГОЛИН НЕ НАЗНАЧЕН (19-nor)');

    const addons = addonsFor(['boldenone']);
    expect(addons.some((a) => a.items.some((it) => /эстрадиол|E2/i.test(`${it.marker} ${it.why || ''}`)))).toBe(true);
  });

  it('5. Тренболон соло: нет ИА, нет dandelion, каберголин строго по PRL', () => {
    const tren = stateWithAas(['tren_acet']);
    const rec = resolvePlan(buildMapperCtx(tren, 'medium'));
    const ids = idsOf(rec);
    expect(ids.has('anastrozole')).toBe(false);
    expect(ids.has('dandelion')).toBe(false);
    expect(ids.has('cabergoline')).toBe(false);

    tren.labs = { ...DEFAULT_STATE.labs, fullPanel: { date: '2026-01-01', panelSex: { Prolactin: '55' } } as any };
    const recHighPrl = resolvePlan(buildMapperCtx(tren, 'medium'));
    expect(idsOf(recHighPrl).has('cabergoline')).toBe(true);
  });

  it('6. Test + Clenbuterol: таурин и электролиты есть, небиволол только при высокой ЧСС', () => {
    const clenState = stateWithAas(['test_enan', 'clenbuterol']);
    const rec = resolvePlan(buildMapperCtx(clenState, 'medium'));
    const ids = idsOf(rec);
    expect(ids.has('taurine')).toBe(true);
    expect(ids.has('electrolyte_balance')).toBe(true);
    expect(ids.has('nebivolol')).toBe(false);

    clenState.cardio = { ...clenState.cardio, heartRate: 102 };
    const recHighHr = resolvePlan(buildMapperCtx(clenState, 'medium'));
    expect(idsOf(recHighHr).has('nebivolol')).toBe(true);
  });

  it('7. Stanozolol + Oxymetholone: нет ниацина/слепой омега-3, гепатопротекция предлагает выбор TUDCA ИЛИ УДХК', () => {
    const winnyOxy = stateWithAas(['stanozolol', 'oxymetholone']);
    winnyOxy.labs = {
      ...DEFAULT_STATE.labs,
      fullPanel: { date: '2026-01-01', panelLiver: { ALT: '120', AST: '110', Bilirubin: '34' } } as any,
    };
    const rec = resolvePlan(buildMapperCtx(winnyOxy, 'medium'));
    const ids = idsOf(rec);
    expect(ids.has('niacin')).toBe(false);
    expect(ids.has('omega3')).toBe(false);
    const tudca = rec.subs.find((s) => canonId(s.substanceId) === 'tudca');
    expect(tudca).toBeDefined();
    expect(`${(tudca as { dose?: string } | undefined)?.dose || ''} ${tudca?.reason || ''}`).toMatch(/УДХК|UDCA/i);
  });

  it('8. IGF-1 / Инсулин + низкая глюкоза (2.9): гипогликемики (берберин/АЛК/хром) сняты, риск гипогликемии показан', () => {
    const hypo = stateWithAas(['test_enan', 'igf1']);
    hypo.labs = { ...DEFAULT_STATE.labs, fullPanel: { date: '2026-01-01', panelBiochem: { Glucose: '2.9' } } as any };
    const rec = resolvePlan(buildMapperCtx(hypo, 'max'));
    const ids = idsOf(rec);
    expect(ids.has('berberine')).toBe(false);
    expect(ids.has('alpha_lipoic')).toBe(false);
    expect(ids.has('chromium')).toBe(false);
    expect(ids.has('metformin')).toBe(false);
    expect(rec.supportRisks?.some((r) => r.id === 'hypoglycemia')).toBe(true);
  });

  it('9. Гиперкалиемия (K = 6.1): калий и спиронолактон/телмисартан исключены', () => {
    const hyperK = naturalState({ panelMineral: { Potassium: '6.1' } });
    const rec = resolvePlan(buildMapperCtx(hyperK, 'max', { addSubs: ['potassium', 'spironolactone', 'telmisartan'] }));
    const ids = idsOf(rec);
    expect(ids.has('potassium')).toBe(false);
    expect(ids.has('spironolactone')).toBe(false);
    expect(ids.has('telmisartan')).toBe(false);
  });

  it('10. Полицитемия (HCT 55, HGB 190) + низкий ферритин (15): железо строго заблокировано', () => {
    const poly = stateWithAas(['test_enan']);
    poly.labs = {
      ...DEFAULT_STATE.labs,
      fullPanel: {
        date: '2026-01-01',
        panelHematology: { HCT: '55', Hemoglobin: '190', Ferritin: '15' },
      } as any,
    };
    const rec = resolvePlan(buildMapperCtx(poly, 'max', { addSubs: ['iron', 'iron_bisglycinate'] }));
    const ids = idsOf(rec);
    expect(ids.has('iron')).toBe(false);
    expect(ids.has('iron_bisglycinate')).toBe(false);
  });

  it('11. Липиды: высокий LDL (4.8) без высоких ТГ -> бергамот/клетчатка БЕЗ омега-3; высокие ТГ (3.5) -> очищенная EPA/омега-3', () => {
    const highLdlOnly = naturalState({ panelLipid: { LDL: '4.8', Triglycerides: '1.1' } });
    const recLdl = resolvePlan(buildMapperCtx(highLdlOnly, 'medium'));
    const ldlIds = idsOf(recLdl);
    expect(ldlIds.has('omega3')).toBe(false);
    expect(ldlIds.has('bergamot') || ldlIds.has('fiber')).toBe(true);

    const highTg = naturalState({ panelLipid: { Triglycerides: '3.5' } });
    const recTg = resolvePlan(buildMapperCtx(highTg, 'medium'));
    expect(idsOf(recTg).has('omega3')).toBe(true);
  });

  it('12. Женщина на оксандролоне (курс + мост): нет hCG/ИА/тадалафила/со пальметто, железо при дробном HCT 0.49 заблокировано', () => {
    for (const phase of ['course', 'bridge'] as const) {
      const fState = {
        ...DEFAULT_STATE,
        profile: { ...DEFAULT_STATE.profile, sex: 'female' as const },
        pharma: {
          ...DEFAULT_STATE.pharma,
          phase,
          aas: [{ id: 'oxandrolone', doseMgWeek: 70, weeks: 8 }],
        },
        labs: {
          ...DEFAULT_STATE.labs,
          fullPanel: { date: '2026-01-01', panelHematology: { HCT: '0.49', Ferritin: '18' } } as any,
        },
      };
      const rec = resolvePlan(
        buildMapperCtx(fState, 'medium', { addSubs: ['hcg', 'anastrozole', 'tadalafil', 'saw_palmetto', 'iron'] }),
      );
      const ids = idsOf(rec);
      expect(ids.has('hcg')).toBe(false);
      expect(ids.has('anastrozole')).toBe(false);
      expect(ids.has('tadalafil')).toBe(false);
      expect(ids.has('saw_palmetto')).toBe(false);
      expect(ids.has('iron')).toBe(false);
    }
  });

  it('13. Приоритет блок-конфликтов (P1 vs P3 без manual choice) и корректное время суток (мелатонин вечером, тирозин утром)', () => {
    const conflictState = stateWithAas(['test_enan']);
    conflictState.cardio = { ...conflictState.cardio, bpStage: 'hypertension2' };
    const rec = resolvePlan(buildMapperCtx(conflictState, 'medium'));
    expect(rec.subs.some((s) => canonId(s.substanceId) === 'telmisartan')).toBe(true);

    const schedRec = resolvePlan(buildMapperCtx(naturalState(), 'max', { addSubs: ['melatonin', 'tyrosine'] }));
    const schedule = buildScheduleFromPlan(
      schedRec.subs.map((s) => ({ id: s.substanceId, name: s.substanceId, doseDisplay: '1' }) as any),
    );
    const morningIds = schedule.find((b) => b.timeBlock === 'morning')?.substances.map((x) => canonId(x.id)) || [];
    const eveningIds = schedule.find((b) => b.timeBlock === 'evening')?.substances.map((x) => canonId(x.id)) || [];
    expect(eveningIds).toContain('melatonin');
    expect(morningIds).toContain('tyrosine');
  });

  it('14. УДХК дозируется по весу (10–15 мг/кг, шаг 250 мг), не затрагивая TUDCA 1000 мг', () => {
    expect(resolvePlanDose('udca', 60)).toBe(750);
    expect(resolvePlanDose('udca', 80)).toBe(1000);
    expect(resolvePlanDose('udca', 100)).toBe(1250);
    expect(resolvePlanDose('tudca', 80)).toBe(1000);
  });
});
