/**
 * ss-w23-ped-honesty.test.ts — W1A (P0-1): честность ПЭД-слоя силового планировщика.
 *
 * Инварианты (PED-LAYER §4.3):
 *  - adaptForPEDsSS всегда mrvMult = 1, label = 'none'; details без доз/мг/IU;
 *  - peds/pedDoses/courseIntensity не меняют weeklyBudget и weeksData (builder и cycle-to-plan);
 *  - enhanced = advanced по бюджету (110-базис), без «бонуса за фармакологию»;
 *  - прогрессия ПМ без ПЭД-дрейфа (courseIntensity/peds не влияют);
 *  - печать не содержит эвристических капов/доз; mrvMult — только нейтральное «= 1.00» (L0-пояснения);
 *  - детерминизм и immutability входа.
 */
import { describe, it, expect } from 'vitest';
import { adaptForPEDsSS } from '../strength-sport-ped-adaptation';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { pmForWeek } from '../strength-sport-progression';
import { buildStrengthPrintHtml } from '../strength-sport-export';

const DOSE_UNIT_RE = /\d+\s*(мг|mg|IU|МЕ|mcg|мкг)\b/i;

function stripIds(v: any): any {
  if (Array.isArray(v)) return v.map(stripIds);
  if (v && typeof v === 'object') {
    const out: Record<string, any> = {};
    for (const k of Object.keys(v).sort()) {
      if (k === 'id') continue;
      out[k] = stripIds(v[k]);
    }
    return out;
  }
  return v;
}

const BASE_PLAN_INPUT: any = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  trainingYears: 3,
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180, frontSquat: 120 },
  equipment: ['barbell'],
};

const PED_OVER: any = {
  peds: ['tren'],
  pedDoses: { tren: 500 },
  courseIntensity: 'heavy',
};

describe('W1A P0-1: adaptForPEDsSS — всегда mrvMult = 1, без доз', () => {
  it('любой ПЭД-контекст/дозы → mrvMult 1, label none, details без мг/mg/IU/МЕ', () => {
    const cases: Array<[any, any, any, any]> = [
      [undefined, undefined, undefined, undefined],
      [[], {}, 'mild', false],
      [['test'], { test: 500 }, 'moderate', false],
      [['tren'], { tren: 500 }, 'heavy', false],
      [['tren', 'test', 'deca'], { tren: 500, test: 500, deca: 400 }, 'heavy', true],
      [['gh'], { gh: 4 }, undefined, false],
      [['insulin'], { insulin: 10 }, undefined, false],
      [['aas', 'mgf', 'igf1'], { aas: 750, mgf: 2, igf1: 3 }, 'heavy', true],
    ];
    for (const [peds, doses, intensity, cut] of cases) {
      const res = adaptForPEDsSS(peds, doses, intensity, cut);
      expect(res.mrvMult).toBe(1);
      expect(res.label).toBe('none');
      expect(typeof res.details).toBe('string');
      expect(res.details.length).toBeGreaterThan(0);
      expect(res.details).not.toMatch(DOSE_UNIT_RE);
      expect(res.details).not.toMatch(/\d+\s*(мг|mg|IU|МЕ|mcg|мкг)/i);
      // скрытых дефолтов 500/4/10 в details нет
      expect(res.details).not.toMatch(/(^|\D)(500|4|10)(\D|$)/);
    }
  });

  it('только профиль без доз не подставляет дефолтные дозы 500/4/10', () => {
    for (const peds of [['aas'], ['tren'], ['gh'], ['insulin'], ['mgf'], ['igf']]) {
      const res = adaptForPEDsSS(peds, undefined, 'heavy', false);
      expect(res.mrvMult).toBe(1);
      expect(res.details).not.toMatch(/500|4\s*IU|10\s*IU|mg|мг/i);
    }
  });
});

describe('W1A P0-1: бюджет/план не зависят от ПЭД-контекста', () => {
  it('builder: peds + pedDoses + courseIntensity дают те же weeklyBudget и weeksData', () => {
    const clean = buildStrengthSportPlan({ ...BASE_PLAN_INPUT });
    const ped = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, ...PED_OVER });
    expect(ped.weeklyBudget).toBe(clean.weeklyBudget);
    expect(JSON.stringify(stripIds(ped.weeksData))).toBe(JSON.stringify(stripIds(clean.weeksData)));
  });

  it('cycle-to-plan (adapt): peds + pedDoses + courseIntensity не меняют бюджет/недели', () => {
    const input: any = { ...BASE_PLAN_INPUT, weeks: 8, startDate: '2027-01-04' };
    const clean = buildSSCyclePlan('ss-ta-general-8', input, { cycleMode: 'adapt' });
    const ped = buildSSCyclePlan('ss-ta-general-8', { ...input, ...PED_OVER }, { cycleMode: 'adapt' });
    expect(ped.weeklyBudget).toBe(clean.weeklyBudget);
    expect(JSON.stringify(stripIds(ped.weeksData))).toBe(JSON.stringify(stripIds(clean.weeksData)));
  });

  it('enhanced budget === advanced budget (110-базис)', () => {
    const adv = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, level: 'advanced' });
    const enh = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, level: 'enhanced' });
    expect(adv.weeklyBudget).toBe(110);
    expect(enh.weeklyBudget).toBe(adv.weeklyBudget);
    // и с ПЭД-контекстом enhanced не получает «бонус за фармакологию»
    const enhPed = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, level: 'enhanced', ...PED_OVER });
    expect(enhPed.weeklyBudget).toBe(enh.weeklyBudget);
  });

  it('labMrvMultiplier: только явный конечный положительный вход; иначе 1', () => {
    const clean = buildStrengthSportPlan({ ...BASE_PLAN_INPUT });
    for (const bad of [undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const p = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, labMrvMultiplier: bad } as any);
      expect(p.weeklyBudget).toBe(clean.weeklyBudget);
    }
    const explicit = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, labMrvMultiplier: 1.1 } as any);
    expect(explicit.weeklyBudget).toBeGreaterThan(clean.weeklyBudget!);
  });
});

describe('W1A P0-1: прогрессия ПМ без ПЭД-дрейфа', () => {
  it('pmForWeek одинаков с ПЭД-контекстом и без него (все недели/лифты)', () => {
    const base: any = { level: 'intermediate', weeks: 12, goal: 'strength' };
    const pedHeavy: any = { ...base, ...PED_OVER };
    const pedMild: any = { ...base, peds: ['test'], courseIntensity: 'mild' };
    for (const lift of [undefined, 'snatch', 'back_squat', 'deadlift']) {
      for (let w = 1; w <= 12; w++) {
        const v = pmForWeek(100, w, base, lift);
        expect(pmForWeek(100, w, pedHeavy, lift)).toBe(v);
        expect(pmForWeek(100, w, pedMild, lift)).toBe(v);
      }
    }
  });

  it('enhanced: peds не меняют прогрессию; без ПЭД enhanced = advanced', () => {
    const enh: any = { level: 'enhanced', weeks: 8, goal: 'strength' };
    const enhPed: any = { ...enh, ...PED_OVER };
    const adv: any = { level: 'advanced', weeks: 8, goal: 'strength' };
    for (let w = 1; w <= 8; w++) {
      expect(pmForWeek(100, w, enhPed, 'back_squat')).toBe(pmForWeek(100, w, enh, 'back_squat'));
      expect(pmForWeek(100, w, enh, 'back_squat')).toBe(pmForWeek(100, w, adv, 'back_squat'));
    }
  });
});

describe('W1A P0-1: печать без капов/доз/mrvMult', () => {
  it('ПЭД-контекст в печати — нейтральная строка без веществ, капов и доз', () => {
    const plan = buildStrengthSportPlan({ ...BASE_PLAN_INPUT, ...PED_OVER });
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('ПЭД-контекст');
    expect(html).toContain('дозы не назначаются');
    expect(html).not.toContain('капы 1.35');
    expect(html).not.toContain('1.70');
    // W5C: в печати появилась секция пояснений L0 с нейтральным «mrvMult = 1.00»;
    // любые другие значения mrvMult/капы по-прежнему запрещены.
    const withoutNeutralMrv = html.replace(/mrvMult\s*=\s*1\.00/g, '');
    expect(withoutNeutralMrv).not.toContain('mrvMult');
    expect(html).not.toMatch(/500\s*мг|500mg|4\s*IU|10\s*IU/i);
    expect(html).not.toMatch(DOSE_UNIT_RE);
    // названия веществ в ПЭД-строке печати не раскрываются
    const pedLine = html.match(/<p[^>]*><b>ПЭД-контекст:<\/b>.*?<\/p>/i)?.[0] || '';
    expect(pedLine).toBeTruthy();
    expect(pedLine.toLowerCase()).not.toContain('tren');
    expect(pedLine).not.toMatch(DOSE_UNIT_RE);
  });

  it('без ПЭД-контекста строки ПЭД-контекст в печати нет', () => {
    const plan = buildStrengthSportPlan({ ...BASE_PLAN_INPUT });
    const html = buildStrengthPrintHtml(plan);
    // W5C: L0-пояснения содержат нейтральный «ПЭД-контекст: mrvMult = 1.00» (без веществ),
    // но отдельной строки ПЭД-контекста для плана без peds по-прежнему нет.
    expect(html).not.toContain('ПЭД-контекст:</b> указаны вещества профиля');
    expect(html).not.toContain('указаны вещества профиля');
    expect(html).not.toContain('капы 1.35');
    // W5C: допустимо только нейтральное «mrvMult = 1.00» из L0-пояснений.
    expect(html.replace(/mrvMult\s*=\s*1\.00/g, '')).not.toContain('mrvMult');
  });
});

describe('W1A P0-1: детерминизм и immutability', () => {
  it('adaptForPEDsSS детерминирован и не мутирует вход', () => {
    const peds = Object.freeze(['tren', 'test']) as unknown as string[];
    const doses = Object.freeze({ tren: 500, test: 500 }) as Record<string, number>;
    const a = adaptForPEDsSS(peds, doses, 'heavy', true);
    const b = adaptForPEDsSS(peds, doses, 'heavy', true);
    expect(a).toEqual(b);
    expect(peds).toEqual(['tren', 'test']);
    expect(doses).toEqual({ tren: 500, test: 500 });
  });

  it('одинаковый вход (с ПЭД) → одинаковый weeklyBudget/weeksData', () => {
    const input = { ...BASE_PLAN_INPUT, ...PED_OVER };
    const a = buildStrengthSportPlan({ ...input });
    const b = buildStrengthSportPlan({ ...input });
    expect(a.weeklyBudget).toBe(b.weeklyBudget);
    expect(JSON.stringify(stripIds(a.weeksData))).toBe(JSON.stringify(stripIds(b.weeksData)));
    // вход не мутирован
    expect(input.peds).toEqual(['tren']);
    expect(input.pedDoses).toEqual({ tren: 500 });
  });
});
