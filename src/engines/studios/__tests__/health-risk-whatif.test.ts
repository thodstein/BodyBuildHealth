/**
 * health-risk-whatif.test.ts — Pr6 «Что если: риск ССЗ» студии «Здоровье»
 * (HS-волна 23): baseline из профиля/анализов, what-if поверх существующих
 * уравнений PREVENT/SCORE2 (без собственных коэффициентов), честные null/missing
 * при отсутствии входов, дисклеймер.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { computePrevent } from '../../prevent-equations';
import { computeScore2 } from '../../clinical-risk-scores';
import { ckdEpi2021 } from '../../protein-kidney-tolerance.engine';
import {
  RISK_WHATIF_DISCLAIMER,
  RISK_WHATIF_PREFS_KEY,
  buildRiskWhatIfBaseline,
  computeRiskWhatIf,
  formatDeltaPp,
  readRiskWhatIfPrefs,
  type RiskWhatIfBaseline,
  type RiskWhatIfProfileLike,
} from '../health-risk-whatif';

const PROFILE: RiskWhatIfProfileLike = {
  settings: {
    personal: { age: 55, sex: 'male', height: 180, weight: 90 },
    lifestyle: { smoke: true },
    health: { contraindications: { diabetes: false, cvd: false }, previousCVD: false },
  },
};

function lab(code: string, value: number, unit = '', date = '2027-01-10') {
  return { code, value, unit, date };
}

const FULL_LABS = [
  lab('CHOL', 6.0, 'mmol/L'),
  lab('HDL', 1.2, 'mmol/L'),
  lab('LDL', 4.0, 'mmol/L'),
  lab('HBA1C', 5.8, '%'),
  lab('CREATININE', 90, 'umol/L'),
];

const PREFS = { region: 'moderate' as const, smoker: true, bpTx: false, statin: false };

const FULL_BASELINE: RiskWhatIfBaseline = {
  age: 55,
  sex: 'male',
  sbp: 140,
  totalCholMmol: 6.0,
  hdlMmol: 1.2,
  ldlMmol: 4.0,
  hba1cPct: 5.8,
  egfr: 90,
  bmi: 27.8,
  weightKg: 90,
  heightCm: 180,
  smoking: true,
  diabetes: false,
  establishedCvd: false,
  bpTreat: false,
  statin: false,
  score2Region: 'moderate',
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('дисклеймер и формат дельты', () => {
  it('текст дисклеймера — точная формулировка «модель, не прогноз»', () => {
    expect(RISK_WHATIF_DISCLAIMER).toBe(
      'Модель, не прогноз: оценка по популяционным уравнениям, не индивидуальный прогноз и не назначение.',
    );
  });

  it('formatDeltaPp: прочерк/ноль/знак и запятая', () => {
    expect(formatDeltaPp(null)).toBe('—');
    expect(formatDeltaPp(Number.NaN)).toBe('—');
    expect(formatDeltaPp(0)).toBe('0 п.п.');
    expect(formatDeltaPp(-1.2)).toBe('-1,2 п.п.');
    expect(formatDeltaPp(0.5)).toBe('+0,5 п.п.');
  });
});

describe('buildRiskWhatIfBaseline — сбор из профиля и анализов', () => {
  it('возраст/пол/рост/вес/ИМТ, липиды, HbA1c, eGFR по CKD-EPI 2021, САД, курение, префы', () => {
    const b = buildRiskWhatIfBaseline({ profile: PROFILE, labs: FULL_LABS, sbp: 140, prefs: PREFS });
    expect(b.age).toBe(55);
    expect(b.sex).toBe('male');
    expect(b.heightCm).toBe(180);
    expect(b.weightKg).toBe(90);
    expect(b.bmi).toBe(27.8);
    expect(b.sbp).toBe(140);
    expect(b.totalCholMmol).toBe(6.0);
    expect(b.hdlMmol).toBe(1.2);
    expect(b.ldlMmol).toBe(4.0);
    expect(b.hba1cPct).toBe(5.8);
    const expectedEgfr = Math.round(ckdEpi2021(90, 55, 'male') * 10) / 10;
    expect(b.egfr).toBe(expectedEgfr);
    expect(b.smoking).toBe(true);
    expect(b.diabetes).toBe(false);
    expect(b.establishedCvd).toBe(false);
    expect(b.bpTreat).toBe(false);
    expect(b.statin).toBe(false);
    expect(b.score2Region).toBe('moderate');
  });

  it('измеренный EGFR в анализах приоритетнее CKD-EPI; архивные и старые записи игнорируются', () => {
    const b = buildRiskWhatIfBaseline({
      profile: PROFILE,
      prefs: PREFS,
      labs: [
        lab('CHOL', 5.0, 'mmol/L', '2026-01-01'),
        lab('CHOL', 6.2, 'mmol/L', '2027-01-10'),
        { ...lab('CHOL', 9.9, 'mmol/L', '2027-01-12'), archived: true },
        { ...lab('EGFR', 77, 'mL/min', '2027-01-10'), archived: false },
      ],
    });
    expect(b.totalCholMmol).toBe(6.2);
    expect(b.egfr).toBe(77);
  });

  it('архивные записи не читаются; единицы бланка (mg/dL) переводятся каноном', () => {
    const b = buildRiskWhatIfBaseline({
      profile: PROFILE,
      prefs: PREFS,
      labs: [{ ...lab('CHOL', 232, 'mg/dL'), archived: true }, lab('HDL', 46, 'mg/dL')],
    });
    expect(b.totalCholMmol).toBeUndefined();
    expect(b.hdlMmol).toBeCloseTo(1.19, 1);
  });

  it('префы: smoker=null отменяет профильное курение; без префов читает he_score2_prefs_v1', () => {
    const nullSmoke = buildRiskWhatIfBaseline({
      profile: PROFILE,
      labs: [],
      prefs: { smoker: null },
    });
    expect(nullSmoke.smoking).toBeUndefined();

    localStorage.setItem(
      RISK_WHATIF_PREFS_KEY,
      JSON.stringify({ region: 'high', smoker: false, bpTx: true, statin: null }),
    );
    const fromStorage = buildRiskWhatIfBaseline({ profile: PROFILE, labs: [] });
    expect(fromStorage.smoking).toBe(false);
    expect(fromStorage.score2Region).toBe('high');
    expect(fromStorage.bpTreat).toBe(true);
    expect(fromStorage.statin).toBeUndefined();

    // профиль без курения и без префов → smoking не додумывается
    const noSmokeProfile: RiskWhatIfProfileLike = {
      settings: { personal: { age: 40, sex: 'female' }, lifestyle: { smoke: false } },
    };
    const noSmoke = buildRiskWhatIfBaseline({ profile: noSmokeProfile, labs: [], prefs: {} });
    expect(noSmoke.smoking).toBeUndefined();
    expect(noSmoke.sex).toBe('female');
  });

  it('readRiskWhatIfPrefs: битый JSON/чужие типы → {}', () => {
    localStorage.setItem(RISK_WHATIF_PREFS_KEY, '{oops');
    expect(readRiskWhatIfPrefs()).toEqual({});
    localStorage.setItem(RISK_WHATIF_PREFS_KEY, JSON.stringify({ region: 'moon', smoker: 'yes', bpTx: true }));
    expect(readRiskWhatIfPrefs()).toEqual({ bpTx: true });
  });
});

describe('computeRiskWhatIf — только вызовы существующих уравнений', () => {
  it('полный baseline + все правки: совпадает с прямыми computePrevent и computeScore2', () => {
    const tweaks = { ldlDeltaPct: -25, sbpDelta: -10, hba1c: 5.5, weightDeltaKg: -5, quitSmoking: true };
    const res = computeRiskWhatIf(FULL_BASELINE, tweaks);
    expect(res.ok).toBe(true);
    expect(res.missing).toEqual([]);
    expect(res.models.map((m) => m.id)).toEqual(['prevent', 'score2']);

    // PREVENT «до»
    const preventBefore = computePrevent({
      age: 55,
      sex: 'male',
      sbp: 140,
      bpTreat: false,
      totalCholMmol: 6.0,
      hdlMmol: 1.2,
      statin: false,
      diabetes: false,
      smoking: true,
      egfr: 90,
      bmi: 27.8,
      hba1cPct: 5.8,
      establishedCvd: false,
    });
    expect(preventBefore.status).toBe('ok');
    // PREVENT «после»: ОХС' = (6 − 4) + 4·0.75 = 5.0; САД 130; ИМТ = 27.8·(85/90) = 26.2556 → 26.3; HbA1c 5.5; курение нет
    const preventAfter = computePrevent({
      age: 55,
      sex: 'male',
      sbp: 130,
      bpTreat: false,
      totalCholMmol: 5.0,
      hdlMmol: 1.2,
      statin: false,
      diabetes: false,
      smoking: false,
      egfr: 90,
      bmi: 26.3,
      hba1cPct: 5.5,
      establishedCvd: false,
    });
    expect(preventAfter.status).toBe('ok');
    const prevent = res.models[0];
    if (preventBefore.status !== 'ok' || preventAfter.status !== 'ok') throw new Error('PREVENT expected ok');
    expect(prevent.beforePct).toBe(preventBefore.risk10Pct);
    expect(prevent.afterPct).toBe(preventAfter.risk10Pct);
    expect(prevent.deltaPp).toBe(Math.round((preventAfter.risk10Pct - preventBefore.risk10Pct) * 10) / 10);
    expect(prevent.deltaPp as number).toBeLessThan(0);
    expect(prevent.note).toContain('PREVENT');
    expect(prevent.note).toContain('модель: +HbA1c');

    // SCORE2 «до» / «после»
    const score2Before = computeScore2({
      age: 55,
      sex: 'male',
      smoker: true,
      sbp: 140,
      totalChol: 6.0,
      hdl: 1.2,
      region: 'moderate',
      diabetes: false,
      establishedCvd: false,
    });
    const score2After = computeScore2({
      age: 55,
      sex: 'male',
      smoker: false,
      sbp: 130,
      totalChol: 5.0,
      hdl: 1.2,
      region: 'moderate',
      diabetes: false,
      establishedCvd: false,
    });
    if (score2Before.status !== 'ok' || score2After.status !== 'ok') throw new Error('SCORE2 expected ok');
    const score2 = res.models[1];
    expect(score2.beforePct).toBe(score2Before.riskPct);
    expect(score2.afterPct).toBe(score2After.riskPct);
    expect(score2.deltaPp).toBe(Math.round((score2After.riskPct - score2Before.riskPct) * 10) / 10);
    expect(score2.deltaPp as number).toBeLessThan(0);
    expect(score2.note).toContain('SCORE2');
  });

  it('без правок «после» равно «до», deltaPp = 0', () => {
    const res = computeRiskWhatIf(FULL_BASELINE, {});
    expect(res.ok).toBe(true);
    for (const m of res.models) {
      expect(m.beforePct).not.toBeNull();
      expect(m.afterPct).toBe(m.beforePct);
      expect(m.deltaPp).toBe(0);
    }
  });

  it('пустой baseline → beforePct null, ok false, missing перечисляет обязательные входы', () => {
    const res = computeRiskWhatIf({}, { sbpDelta: -10 });
    expect(res.ok).toBe(false);
    expect(res.models.every((m) => m.beforePct === null && m.afterPct === null && m.deltaPp === null)).toBe(true);
    expect(res.missing).toContain('возраст 30–79');
    expect(res.missing).toContain('САД');
    expect(res.missing).toContain('возраст 40 и старше');
    expect(res.missing).toContain('регион риска SCORE2');
    expect(res.models[0].note).toContain('10-летний риск общего ССЗ');
  });

  it('без HbA1c: PREVENT остаётся базовой моделью, правка hba1c игнорируется', () => {
    const base: RiskWhatIfBaseline = { ...FULL_BASELINE, hba1cPct: undefined };
    const res = computeRiskWhatIf(base, { hba1c: 5.0 });
    const prevent = res.models[0];
    expect(prevent.beforePct).not.toBeNull();
    expect(prevent.afterPct).toBe(prevent.beforePct);
    expect(prevent.note).toContain('модель: базовая');
  });

  it('без ЛПНП: правка ldlDeltaPct не меняет ОХС (вход модели не существует)', () => {
    const base: RiskWhatIfBaseline = { ...FULL_BASELINE, ldlMmol: undefined };
    const res = computeRiskWhatIf(base, { ldlDeltaPct: -50 });
    expect(res.models.every((m) => m.afterPct === m.beforePct)).toBe(true);
  });

  it('без веса/роста: правка weightDeltaKg не меняет ИМТ', () => {
    const base: RiskWhatIfBaseline = {
      ...FULL_BASELINE,
      weightKg: undefined,
      heightCm: undefined,
      bmi: 27.8,
    };
    const res = computeRiskWhatIf(base, { weightDeltaKg: -10 });
    expect(res.models.every((m) => m.afterPct === m.beforePct)).toBe(true);
  });

  it('quitSmoking при baseline.smoking !== true ничего не меняет', () => {
    const base: RiskWhatIfBaseline = { ...FULL_BASELINE, smoking: false };
    const res = computeRiskWhatIf(base, { quitSmoking: true });
    expect(res.ok).toBe(true);
    expect(res.models.every((m) => m.afterPct === m.beforePct)).toBe(true);
  });

  it('только PREVENT доступен (нет региона): SCORE2 — beforePct null + missing, ok true', () => {
    const base: RiskWhatIfBaseline = { ...FULL_BASELINE, score2Region: undefined };
    const res = computeRiskWhatIf(base, { sbpDelta: -10 });
    expect(res.ok).toBe(true);
    const [prevent, score2] = res.models;
    expect(prevent.beforePct).not.toBeNull();
    expect(prevent.afterPct).not.toBeNull();
    expect(score2.beforePct).toBeNull();
    expect(score2.afterPct).toBeNull();
    expect(score2.deltaPp).toBeNull();
    expect(res.missing).toContain('регион риска SCORE2');
    expect(score2.note).toContain('нет данных');
  });

  it('возраст < 40: SCORE2 недоступен (причина в note), PREVENT считается', () => {
    const base: RiskWhatIfBaseline = { ...FULL_BASELINE, age: 35 };
    const res = computeRiskWhatIf(base, { quitSmoking: true });
    expect(res.models[0].beforePct).not.toBeNull();
    expect(res.models[1].beforePct).toBeNull();
    expect(res.models[1].note).toContain('возраст 35');
    expect(res.ok).toBe(true);
  });

  it('baseline из buildRiskWhatIfBaseline работает end-to-end', () => {
    const baseline = buildRiskWhatIfBaseline({ profile: PROFILE, labs: FULL_LABS, sbp: 140, prefs: PREFS });
    const res = computeRiskWhatIf(baseline, { sbpDelta: -10, quitSmoking: true });
    expect(res.ok).toBe(true);
    expect(res.missing).toEqual([]);
    const [prevent, score2] = res.models;
    expect(prevent.beforePct).not.toBeNull();
    expect(prevent.afterPct).not.toBeNull();
    expect(score2.beforePct).not.toBeNull();
    expect(score2.afterPct).not.toBeNull();
    expect(prevent.deltaPp as number).toBeLessThan(0);
    expect(score2.deltaPp as number).toBeLessThan(0);
  });
});
