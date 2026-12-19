/**
 * arm-engine-fixes-2026-12.test.ts — wave 14: P2/P3-логика ARM-движков.
 *
 * Покрывает:
 *  - competition-prep: нет даты старта → null/0/no_data, без фейковой «1 нед (peak)»;
 *  - pro-integration: сгонка/фаза только по реальной дате, честная пометка без даты;
 *  - weekly-checkin: null/'' не превращаются в 0, мусор не сохраняется;
 *  - bilateral: mrvSets — общий кап суммы, withinMrv честный;
 *  - mobility: consent-гейт и честный статус OK/FAIL/NO_CONSENT;
 *  - waf: нормализация веса в карточке + возраст по календарному году WAF 1.5.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { planWeightCut, weeksUntilStart, buildArmMeetDayPlan } from '../arm-competition-prep.engine';
import { applyArmPro, buildArmProSummary } from '../arm-pro-integration.engine';
import { ARM_CHECKIN_KEY, saveArmCheckin, loadArmCheckins, armCheckinTrend } from '../arm-weekly-checkin.engine';
import { planBilateralVolume, isBilateralBalanced } from '../arm-bilateral.engine';
import { applyArmMobilityToProfile, applyArmMobilityToProfileSafe } from '../arm-mobility.engine';
import { assessHumerusDanger } from '../arm-humerus-checklist.engine';
import {
  buildWafStartCard,
  wafAgeFromBirthYear,
  wafAgeGroupForBirthYear,
  wafNormalizeBodyWeightKg,
  wafClassFor,
  wafCutTargetFor,
} from '../arm-waf.engine';
import type { ArmWeeklyCheckin } from '../arm-types';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';

const PRO_BASE: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
};

const mkCheckin = (over: Partial<ArmWeeklyCheckin>): ArmWeeklyCheckin => ({
  id: `ci-${over.week}-${Math.random().toString(36).slice(2, 6)}`,
  week: 1,
  dateIso: '2026-09-01',
  ...over,
});

describe('wave 14 · competition-prep: нет даты старта — нет фейковой недели', () => {
  it('weeksUntilStart без даты старта/битой даты → null; валидные даты по-прежнему считаются', () => {
    expect(weeksUntilStart()).toBeNull();
    expect(weeksUntilStart(undefined, undefined)).toBeNull();
    expect(weeksUntilStart(undefined, '')).toBeNull();
    expect(weeksUntilStart(undefined, 'not-a-date')).toBeNull();
    expect(weeksUntilStart(undefined, '2026-02-31')).toBeNull();
    expect(weeksUntilStart('2026-02-31', '2026-03-01')).toBeNull();
    expect(weeksUntilStart('2026-01-01', '2026-01-15')).toBe(2);
    // P3 #19: прошедшая/сегодняшняя дата → 0 (было: кламп к 1).
    expect(weeksUntilStart('2026-01-15', '2026-01-01')).toBe(0);
    expect(weeksUntilStart('2026-01-15', '2026-01-15')).toBe(0);
  });

  it('planWeightCut без weeksOut/null/0/отрицательного → no_data с честной пометкой', () => {
    const noWeeks = planWeightCut({ startKg: 90, targetKg: 85 });
    expect(noWeeks.status).toBe('no_data');
    expect(noWeeks.weeksOut).toBe(0);
    expect(noWeeks.note).toMatch(/дата старта не задана/);
    expect(noWeeks.note).toMatch(/срока сгонки/);
    expect(planWeightCut({ startKg: 90, targetKg: 85, weeksOut: null }).status).toBe('no_data');
    expect(planWeightCut({ startKg: 90, targetKg: 85, weeksOut: 0 }).weeksOut).toBe(0);
    expect(planWeightCut({ startKg: 90, targetKg: 85, weeksOut: -3 }).weeksOut).toBe(0);
    expect(planWeightCut({ startKg: 90, targetKg: 85, weeksOut: Number.NaN }).status).toBe('no_data');
  });

  it('planWeightCut: валидный срок работает, вес в категории — no_data про вес, не про дату', () => {
    const ok = planWeightCut({ startKg: 86, targetKg: 85, weeksOut: 4, sex: 'male' });
    expect(ok.status).toBe('on_track');
    expect(ok.weeksOut).toBe(4);
    const inCat = planWeightCut({ startKg: 84, targetKg: 85, weeksOut: 4 });
    expect(inCat.status).toBe('no_data');
    expect(inCat.weeksOut).toBe(4);
    expect(inCat.note).not.toMatch(/дата старта не задана/);
  });

  it('buildArmMeetDayPlan не затронут: пустой вход безопасен', () => {
    const r = buildArmMeetDayPlan({});
    expect(r.steps.length).toBe(5);
    expect(r.warnings).toEqual([]);
  });
});

describe('wave 14 · pro-integration: сгонка/фаза только по реальной дате', () => {
  it('только targetWeightKg без даты → честная строка, без «До старта 1 нед (peak)» и too_fast', () => {
    const pro = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      sex: 'male',
    } as any);
    expect(pro.cutLine).toMatch(/дата старта не задана/);
    expect(pro.cutLine).toMatch(/фаза не рассчитана/);
    expect(pro.cutLine).not.toMatch(/До старта/);
    expect(pro.rationale.join(' ')).not.toMatch(/До старта \d+ нед/);
    expect(pro.rationale.join(' ')).not.toMatch(/peak|taper/);
    expect(pro.warnings.join(' ')).not.toMatch(/Сгонка:/);

    const sum = buildArmProSummary({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      sex: 'male',
    } as any);
    expect(sum.cut).not.toBeNull();
    expect(sum.cut?.weeksOut).toBe(0);
    expect(sum.cut?.status).toBe('no_data');
    expect(sum.cut?.note).toMatch(/дата старта не задана/);
  });

  it('битая дата старта → честная пометка, а не фейковый пик', () => {
    const pro = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: 'not-a-date',
      sex: 'male',
    } as any);
    expect(pro.cutLine).toMatch(/дата старта некорректна/);
    expect(pro.cutLine).not.toMatch(/До старта/);
    expect(pro.warnings.join(' ')).not.toMatch(/Сгонка:/);
  });

  it('реальная дата старта → недели/фаза/сгонка считаются как раньше', () => {
    const dateIso = shiftIsoDate(localIsoDate(), 120);
    const weeks = weeksUntilStart(undefined, dateIso);
    expect(weeks).not.toBeNull();
    expect(weeks!).toBeGreaterThan(0);
    const pro = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: dateIso,
      sex: 'male',
    } as any);
    expect(pro.cutLine).toContain(`До старта ${weeks} нед (`);
    expect(pro.cutLine).toMatch(/\(base\)/);
    const sum = buildArmProSummary({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: dateIso,
      sex: 'male',
    } as any);
    expect(sum.cut?.weeksOut).toBe(weeks);
    expect(sum.cut?.phase).toBe('base');
    expect(sum.cut?.status).not.toBe('no_data');
  });

  it('прошедшая/сегодняшняя дата старта → «уже прошла или сегодня», а не «До старта 1 нед (peak)»', () => {
    const past = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: '2020-01-01',
      sex: 'male',
    } as any);
    expect(past.cutLine).toMatch(/уже прошла или сегодня/);
    expect(past.cutLine).not.toMatch(/До старта/);
    expect(past.cutLine).not.toMatch(/peak|taper/);
    expect(past.warnings.join(' ')).not.toMatch(/Сгонка:/);
    const today = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: localIsoDate(),
      sex: 'male',
    } as any);
    expect(today.cutLine).toMatch(/уже прошла или сегодня/);
    expect(today.cutLine).not.toMatch(/До старта/);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 0, 0);
    const tsToday = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: endOfToday.toISOString(),
      sex: 'male',
    } as any);
    expect(tsToday.cutLine).toMatch(/уже прошла или сегодня/);
    expect(tsToday.cutLine).not.toMatch(/До старта/);
    const badTs = applyArmPro({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: '2026-02-31T10:00:00',
      sex: 'male',
    } as any);
    expect(badTs.cutLine).toMatch(/некорректна/);
    const sum = buildArmProSummary({
      ...PRO_BASE,
      bodyWeightKg: 90,
      targetWeightKg: 85,
      competitionDateIso: '2020-01-01',
      sex: 'male',
    } as any);
    expect(sum.cut?.weeksOut).toBe(0);
    expect(sum.cut?.status).toBe('no_data');
    expect(sum.cut?.note).toMatch(/уже прошла или сегодня/);
  });

  it('WAF weightNote (вес вне 25–250) доезжает до wafLine/rationale/сводки, а не теряется', () => {
    const pro = applyArmPro({ ...PRO_BASE, bodyWeightKg: 300, ageYears: 30, sex: 'male' } as any);
    expect(pro.wafLine).toMatch(/вне допустимого диапазона/);
    expect(pro.wafLine).toMatch(/80/);
    expect(pro.rationale.join(' ')).toMatch(/вне допустимого диапазона/);
    const sum = buildArmProSummary({ ...PRO_BASE, bodyWeightKg: 300, ageYears: 30, sex: 'male' } as any);
    expect(sum.waf?.weightClass).toBe('80');
    expect(sum.waf?.weightNote).toMatch(/вне допустимого диапазона/);
  });

  it('normalizeSparringIntensity: только 70/90/100 (число/строка), массивы/булевы → null', async () => {
    const { normalizeSparringIntensity } = await import('../arm-sparring.engine');
    expect(normalizeSparringIntensity(70)).toBe(70);
    expect(normalizeSparringIntensity(90)).toBe(90);
    expect(normalizeSparringIntensity(100)).toBe(100);
    expect(normalizeSparringIntensity('90')).toBe(90);
    expect(normalizeSparringIntensity(85)).toBeNull();
    expect(normalizeSparringIntensity([70])).toBeNull();
    expect(normalizeSparringIntensity(true)).toBeNull();
    expect(normalizeSparringIntensity(null)).toBeNull();
    expect(normalizeSparringIntensity('')).toBeNull();
  });

  it('мусорный intensityPct спарринга не попадает в сводку и строки', () => {
    const hostile = '<img src=x onerror=alert(1)>';
    const pro = applyArmPro({
      ...PRO_BASE,
      sparring: { intensityPct: hostile, partnerDeltaKg: 0 },
    } as any);
    expect(pro.sparringLine).toBeNull();
    const sum = buildArmProSummary({
      ...PRO_BASE,
      sparring: { intensityPct: hostile, partnerDeltaKg: 0 },
    } as any);
    expect(sum.sparring).toBeNull();
  });
});

describe('wave 14 · weekly-checkin: null/«» — отсутствие, а не ноль', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
  });

  it('saveArmCheckin отклоняет невалидную запись и не пишет сырой мусор', () => {
    const badId = { id: '', week: 1, dateIso: '2026-09-01', weightKg: 80 } as any;
    expect(saveArmCheckin(badId)).toEqual([]);
    const badWeek = { id: 'w0', week: 0, dateIso: '2026-09-01' } as any;
    expect(saveArmCheckin(badWeek)).toEqual([]);
    const badDate = { id: 'd1', week: 1, dateIso: 'not-date' } as any;
    expect(saveArmCheckin(badDate)).toEqual([]);
    const impossibleDate = { id: 'd2', week: 1, dateIso: '2026-02-31' } as any;
    expect(saveArmCheckin(impossibleDate)).toEqual([]);
    const fractionalWeek = { id: 'd3', week: 1.5, dateIso: '2026-09-01' } as any;
    expect(saveArmCheckin(fractionalWeek)).toEqual([]);
    expect(localStorage.getItem(ARM_CHECKIN_KEY)).toBeNull();
    expect(loadArmCheckins()).toEqual([]);
  });

  it('null/«» поля не превращаются в 0 при сохранении и чтении', () => {
    const saved = saveArmCheckin({
      id: 'c-null',
      week: 1,
      dateIso: '2026-09-01',
      weightKg: null as any,
      sleepHours: '' as any,
      energy010: null as any,
      elbowPain010: '' as any,
    });
    expect(saved.length).toBe(1);
    const stored = loadArmCheckins()[0];
    expect(stored).not.toHaveProperty('weightKg');
    expect(stored).not.toHaveProperty('sleepHours');
    expect(stored).not.toHaveProperty('energy010');
    expect(stored).not.toHaveProperty('elbowPain010');
  });

  it('armCheckinTrend игнорирует null/«» и не даёт ложный energyWarn/painAvg', () => {
    const raw = [
      { id: 'a', week: 1, dateIso: '2026-09-01', energy010: null, elbowPain010: '' },
      { id: 'b', week: 2, dateIso: '2026-09-08', energy010: 7 },
    ] as any;
    const t = armCheckinTrend(raw);
    expect(t.energyAvg).toBe(7);
    expect(t.energyWarn).toBe(false);
    expect(t.painAvgLast2).toBeNull();
    expect(t.painWarn).toBe(false);
    expect(t.notes.join(' ')).not.toMatch(/Энергия/);
  });

  it('явный 0 энергии/боли остаётся нулём (не путается с отсутствием)', () => {
    const t = armCheckinTrend([{ id: 'z', week: 1, dateIso: '2026-09-01', energy010: 0, elbowPain010: 0 }] as any);
    expect(t.energyAvg).toBe(0);
    expect(t.energyWarn).toBe(true);
    expect(t.painAvgLast2).toBe(0);
    expect(t.painWarn).toBe(false);
  });
});

describe('wave 14 · bilateral: mrvSets — общий кап суммы', () => {
  it('base 10 / mrv 18 / asym ≥12% → сумма ≤18, слабая ≥ сильной, withinMrv', () => {
    const p = planBilateralVolume({ leftKg: 80, rightKg: 100, baseSets: 10, mrvSets: 18 });
    expect(p.asymmetryPct).toBe(20);
    expect(p.weakArm).toBe('left');
    expect(p.totalSets).toBeLessThanOrEqual(18);
    expect(p.weakSets).toBeGreaterThanOrEqual(p.strongSets);
    expect(p.strongSets).toBeGreaterThanOrEqual(2);
    expect(p.withinMrv).toBe(true);
    expect(p.note).toMatch(/Общий MRV 18/);
    expect(isBilateralBalanced(p)).toBe(true);
  });

  it('нечётный mrv 17 без L/R → половины вниз, 2*half ≤ 17, withinMrv=true', () => {
    const p = planBilateralVolume({ baseSets: 10, mrvSets: 17 });
    expect(p.asymmetryPct).toBeNull();
    expect(p.weakSets).toBe(p.strongSets);
    expect(p.weakSets).toBe(8);
    expect(p.totalSets).toBe(16);
    expect(p.totalSets).toBeLessThanOrEqual(17);
    expect(p.withinMrv).toBe(true);
  });

  it('без L/R и MRV меньше минимума 2+2 → total>mrv и withinMrv=false', () => {
    const p = planBilateralVolume({ baseSets: 2, mrvSets: 2 });
    expect(p.asymmetryPct).toBeNull();
    expect(p.weakSets).toBe(2);
    expect(p.strongSets).toBe(2);
    expect(p.totalSets).toBe(4);
    expect(p.withinMrv).toBe(false);
    expect(isBilateralBalanced(p)).toBe(false);
  });

  it('асимметрия и mrv меньше 4 → минимум 2+2, withinMrv=false честно', () => {
    const p = planBilateralVolume({ leftKg: 60, rightKg: 100, baseSets: 10, mrvSets: 3 });
    expect(p.weakSets).toBe(2);
    expect(p.strongSets).toBe(2);
    expect(p.totalSets).toBe(4);
    expect(p.withinMrv).toBe(false);
    expect(p.note).toMatch(/превышает MRV/);
  });

  it('сетка L/R: сумма ≤ mrv, weak ≥ strong, balanced', () => {
    for (const mrv of [14, 17, 18, 24]) {
      for (const [l, r] of [
        [50, 120],
        [80, 100],
        [100, 101],
        [120, 50],
      ]) {
        const p = planBilateralVolume({ leftKg: l, rightKg: r, baseSets: 10, mrvSets: mrv });
        expect(p.totalSets, `${l}/${r} mrv=${mrv}`).toBeLessThanOrEqual(mrv);
        expect(p.weakSets).toBeGreaterThanOrEqual(p.strongSets);
        expect(p.strongSets).toBeGreaterThanOrEqual(2);
        expect(p.withinMrv).toBe(true);
        expect(isBilateralBalanced(p)).toBe(true);
      }
    }
  });
});

describe('wave 14 · mobility: consent-гейт и честный статус', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('без согласия не пишет профиль и возвращает NO_CONSENT', () => {
    const res = applyArmMobilityToProfileSafe(['wrist']);
    expect(res).toEqual({ ok: false, status: 'no_consent', restrictions: ['wrist'] });
    expect(applyArmMobilityToProfile(['wrist'])).toBe('NO_CONSENT');
    expect(localStorage.getItem('he_profile_v2')).toBeNull();
  });

  it('с согласием пишет профиль и возвращает OK', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { health: { mobilityRestrictions: ['shoulder'] }, training: {} } }),
    );
    const res = applyArmMobilityToProfileSafe(['wrist']);
    expect(res).toEqual({ ok: true, status: 'ok', restrictions: ['wrist'] });
    expect(applyArmMobilityToProfile(['forearm'])).toBe('OK');
    const stored = JSON.parse(localStorage.getItem('he_profile_v2')!);
    expect(stored.settings.health.mobilityRestrictions).toEqual(['shoulder', 'wrist', 'forearm']);
  });

  it('ошибка storage → FAIL, а не OK', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('storage failed');
    });
    const res = applyArmMobilityToProfileSafe(['wrist']);
    expect(res.ok).toBe(false);
    expect(res.status).toBe('fail');
    expect(applyArmMobilityToProfile(['wrist'])).toBe('FAIL');
  });
});

describe('wave 14 · humerus danger: пустой угол локтя — не 0°', () => {
  it('null/undefined/«» не дают стоп «локоть ~0°», явный 0/80 — дают', () => {
    expect(assessHumerusDanger({ elbowDeg: null }).stop).toBe(false);
    expect(assessHumerusDanger({ elbowDeg: undefined }).stop).toBe(false);
    expect(assessHumerusDanger({ elbowDeg: '' as any }).stop).toBe(false);
    expect(assessHumerusDanger({ elbowDeg: '   ' as any }).stop).toBe(false);
    expect(assessHumerusDanger({}).stop).toBe(false);
    expect(assessHumerusDanger({ elbowDeg: 0 }).stop).toBe(true);
    expect(assessHumerusDanger({ elbowDeg: 80 }).stop).toBe(true);
    expect(assessHumerusDanger({ elbowDeg: 110 }).stop).toBe(false);
    expect(assessHumerusDanger({ elbowDeg: null, axisOk: false }).stop).toBe(true);
    expect(assessHumerusDanger({ elbowDeg: null, pressAttempt: true, axisOk: false }).note).toMatch(/разбитой оси/);
  });
});

describe('wave 14 · WAF: нормализация веса и возраст по календарному году', () => {
  it('wafNormalizeBodyWeightKg: 25–250 как есть, иначе 80', () => {
    expect(wafNormalizeBodyWeightKg(84)).toBe(84);
    expect(wafNormalizeBodyWeightKg('84')).toBe(84);
    expect(wafNormalizeBodyWeightKg(300)).toBe(80);
    expect(wafNormalizeBodyWeightKg(0)).toBe(80);
    expect(wafNormalizeBodyWeightKg(-5)).toBe(80);
    expect(wafNormalizeBodyWeightKg(25)).toBe(25);
    expect(wafNormalizeBodyWeightKg(250)).toBe(250);
    expect(wafNormalizeBodyWeightKg(24.9)).toBe(80);
    expect(wafNormalizeBodyWeightKg(250.1)).toBe(80);
    expect(wafNormalizeBodyWeightKg(Number.NaN)).toBe(80);
    expect(wafNormalizeBodyWeightKg(undefined)).toBe(80);
    expect(wafNormalizeBodyWeightKg(null)).toBe(80);
    expect(wafNormalizeBodyWeightKg('')).toBe(80);
  });

  it('карточка старта: вес 300 → нормализованный 80, класс/сгонка согласованы + weightNote', () => {
    const card = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 300 });
    expect(card.bodyWeightKg).toBe(80);
    expect(card.weightClass.label).toBe('80');
    expect(card.cutTarget?.label).toBe('75');
    expect(card.weightNote).toMatch(/вне допустимого диапазона/);
    expect(card.weightNote).toMatch(/80/);
    expect(wafClassFor(300, 'male', 'senior').label).toBe('80');
    expect(wafCutTargetFor(300, 'male', 'senior')?.label).toBe('75');
  });

  it('карточка старта: валидный вес — без weightNote', () => {
    const card = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84 });
    expect(card.bodyWeightKg).toBe(84);
    expect(card.weightNote).toBeNull();
    const noWeight = buildWafStartCard({ sex: 'male', ageYears: 30 });
    expect(noWeight.bodyWeightKg).toBe(80);
    expect(noWeight.weightNote).toBeNull();
  });

  it('wafAgeFromBirthYear / wafAgeGroupForBirthYear: WAF 1.5 по календарному году', () => {
    expect(wafAgeFromBirthYear(2010, 2026)).toBe(16);
    expect(wafAgeFromBirthYear(2011, 2026)).toBe(15);
    expect(wafAgeGroupForBirthYear(2010, 2026)).toBe('junior'); // 16–18
    expect(wafAgeGroupForBirthYear(2011, 2026)).toBe('subjunior'); // 14–15
    expect(wafAgeGroupForBirthYear(2006, 2026)).toBe('youth23');
    expect(wafAgeGroupForBirthYear(1986, 2026)).toBe('master40');
  });

  it('wafAgeFromBirthYear / wafAgeGroupForBirthYear: invalid → null / fallback senior (30)', () => {
    expect(wafAgeFromBirthYear(Number.NaN, 2026)).toBeNull();
    expect(wafAgeFromBirthYear(2010, Number.POSITIVE_INFINITY)).toBeNull();
    expect(wafAgeGroupForBirthYear(Number.NaN, 2026)).toBe('senior');
    expect(wafAgeGroupForBirthYear(2010, Number.NaN)).toBe('senior');
  });
});
