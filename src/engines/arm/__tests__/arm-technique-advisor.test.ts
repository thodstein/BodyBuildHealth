/**
 * arm-technique-advisor.test.ts — подсказка техники ARM (hook / toproll / press)
 * по слабым/сильным зонам, мёртвым точкам, профилю силы, травмам и текущей технике.
 * Проверяет: прозрачную эвристику баллов, честный null при малых данных,
 * «оставьте текущую» при малом отрыве, RU/EN без кириллицы в EN, детерминизм,
 * санитизацию входов и границы (не РКИ/не диагноз).
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_DEAD_POINT_LABELS_EN,
  ARM_TECHNIQUE_ADVISOR_BOUNDARIES_EN,
  ARM_TECHNIQUE_ADVISOR_BOUNDARIES_RU,
  ARM_TECHNIQUE_ADVISOR_TECHNIQUES,
  ARM_TECHNIQUE_ADVISOR_WEIGHTS as W,
  ARM_TECHNIQUE_FORCE_GRIPS,
  ARM_TECHNIQUE_LABELS_EN,
  armTechniqueAdvisorDeadPoints,
  armTechniqueAdvisorDemandMuscles,
  armTechniqueAdvisorForceFromSummary,
  armTechniqueRecommendationApplyLabel,
  recommendArmTechnique,
  type ArmTechniqueFitInput,
} from '../arm-technique-advisor.engine';
import { ARM_MUSCLE_RU } from '../arm-types';

const CYRILLIC = /[А-Яа-яЁё]/;

function entry(rec: ReturnType<typeof recommendArmTechnique>, id: 'hook' | 'toproll' | 'press') {
  const e = rec.entries.find((x) => x.technique === id);
  expect(e, id).toBeTruthy();
  return e!;
}

describe('ARM technique advisor: базовая эвристика', () => {
  it('без данных: 3 техники по 50, рекомендации нет (insufficient_data, low)', () => {
    const rec = recommendArmTechnique({});
    expect(rec.entries.map((e) => e.technique)).toEqual(['hook', 'toproll', 'press']);
    expect(rec.entries.map((e) => e.score)).toEqual([50, 50, 50]);
    expect(rec.recommended).toBeNull();
    expect(rec.why).toBe('insufficient_data');
    expect(rec.confidence).toBe('low');
    expect(rec.dataPoints).toBe(0);
    expect(rec.summaryRu).toContain('Недостаточно данных');
    expect(rec.summaryEn).toMatch(/Not enough data/);
    expect(rec.entries.every((e) => e.reasonsRu.length === 0 && e.cautionsRu.length === 0)).toBe(true);
  });

  it('null/undefined вход не падает', () => {
    const a = recommendArmTechnique(null);
    const b = recommendArmTechnique(undefined);
    expect(a.recommended).toBeNull();
    expect(b.recommended).toBeNull();
    expect(a.entries).toEqual(b.entries);
  });

  it('сильные зоны pronators+risers → toproll 66, рекомендация toproll (fit, medium)', () => {
    const rec = recommendArmTechnique({ strongMuscles: ['pronators', 'risers'], currentTechnique: 'balanced' });
    expect(entry(rec, 'toproll').score).toBe(50 + 2 * W.strongBonus);
    expect(entry(rec, 'hook').score).toBe(50);
    expect(entry(rec, 'press').score).toBe(50);
    expect(rec.recommended).toBe('toproll');
    expect(rec.why).toBe('fit');
    expect(rec.confidence).toBe('medium');
    expect(rec.dataPoints).toBe(2);
    const tp = entry(rec, 'toproll');
    expect(tp.reasonsRu.join(' ')).toContain('Сильная сторона');
    expect(tp.reasonsRu.join(' ')).toContain(ARM_MUSCLE_RU.pronators);
    expect(tp.reasonsEn.join(' ')).toContain('Strong point');
    expect(tp.reasonsEn.join(' ')).not.toMatch(CYRILLIC);
    expect(tp.signals.filter((s) => s.kind === 'strong')).toHaveLength(2);
  });

  it('слабые зоны supinators+brachialis бьют по hook (34); без текущей — no_clear_edge', () => {
    const rec = recommendArmTechnique({ weakMuscles: ['supinators', 'brachialis'] });
    expect(entry(rec, 'hook').score).toBe(50 - 2 * W.weakPenalty);
    expect(entry(rec, 'toproll').score).toBe(50);
    expect(entry(rec, 'press').score).toBe(50);
    expect(rec.recommended).toBeNull();
    expect(rec.why).toBe('no_clear_edge');
    expect(rec.summaryRu).toContain('Явного преимущества');
    expect(entry(rec, 'hook').cautionsRu.join(' ')).toContain('Слабая зона');
    expect(entry(rec, 'hook').cautionsEn.join(' ')).not.toMatch(CYRILLIC);
  });

  it('текущая техника hook при слабых supinators+brachialis: бонус +5, но смены нет — no_clear_edge', () => {
    const rec = recommendArmTechnique({ currentTechnique: 'hook', weakMuscles: ['supinators', 'brachialis'] });
    expect(entry(rec, 'hook').score).toBe(50 - 2 * W.weakPenalty + W.currentBonus);
    expect(entry(rec, 'hook').reasonsRu.join(' ')).toContain('Текущая техника');
    // лучшая (toproll 50) ниже minScore 58 → менять технику не рекомендовано
    expect(rec.recommended).toBeNull();
    expect(rec.why).toBe('no_clear_edge');
  });

  it('текущая техника toproll при сильных pronators+risers: keep_current (+5)', () => {
    const rec = recommendArmTechnique({ currentTechnique: 'toproll', strongMuscles: ['pronators', 'risers'] });
    expect(entry(rec, 'toproll').score).toBe(50 + 2 * W.strongBonus + W.currentBonus);
    expect(rec.recommended).toBe('toproll');
    expect(rec.why).toBe('keep_current');
    expect(rec.summaryRu).toContain('Оставьте текущую технику');
    expect(rec.summaryEn).toMatch(/Keep your current technique/);
  });

  it('текущая hook при сильных pronators+risers: toproll выигрывает с отрывом → fit (смена)', () => {
    const rec = recommendArmTechnique({ currentTechnique: 'hook', strongMuscles: ['pronators', 'risers'] });
    expect(entry(rec, 'toproll').score).toBe(66);
    expect(entry(rec, 'hook').score).toBe(55);
    expect(rec.recommended).toBe('toproll');
    expect(rec.why).toBe('fit');
    expect(rec.summaryRu).toContain('Рекомендуется техника');
  });

  it('мёртвые точки pron_open+pron_lock валят toproll на 12; рекомендации нет без явного лидера', () => {
    const rec = recommendArmTechnique({ deadPoints: ['pron_open', 'pron_lock'] });
    expect(entry(rec, 'toproll').score).toBe(50 - 2 * W.deadPointPenalty);
    expect(entry(rec, 'toproll').cautionsRu.join(' ')).toContain('мёртвая точка');
    expect(entry(rec, 'toproll').cautionsEn.join(' ')).not.toMatch(CYRILLIC);
    expect(rec.recommended).toBeNull();
    expect(rec.why).toBe('no_clear_edge');
  });
});

describe('ARM technique advisor: профиль силы, травмы, санитизация', () => {
  const profile = { pron: 50, rising: 45, cup: 20, side: 30, back: 30, hammer: 25 };

  it('профиль силы: хваты выше/ниже медианы (30) двигают баллы; toproll 58 → рекомендация', () => {
    const rec = recommendArmTechnique({ forceProfile: profile });
    expect(entry(rec, 'toproll').score).toBe(50 + 2 * W.forceHighBonus);
    expect(entry(rec, 'hook').score).toBe(50 - 2 * W.forceLowPenalty);
    expect(entry(rec, 'press').score).toBe(50 - W.forceLowPenalty);
    expect(entry(rec, 'toproll').reasonsRu.join(' ')).toContain('пронация (pron)');
    expect(entry(rec, 'toproll').reasonsRu.join(' ')).toContain('выше медианы');
    expect(entry(rec, 'hook').cautionsRu.join(' ')).toContain('ниже медианы');
    expect(entry(rec, 'toproll').reasonsEn.join(' ')).not.toMatch(CYRILLIC);
    expect(rec.recommended).toBe('toproll');
    expect(rec.why).toBe('fit');
    expect(rec.confidence).toBe('high');
    expect(rec.dataPoints).toBe(6);
  });

  it('одного значения профиля мало (медианы нет) → недостаточно данных', () => {
    const rec = recommendArmTechnique({ forceProfile: { pron: 50 } });
    expect(entry(rec, 'toproll').score).toBe(50);
    expect(rec.recommended).toBeNull();
    expect(rec.why).toBe('insufficient_data');
    expect(rec.confidence).toBe('low');
    expect(rec.dataPoints).toBe(1);
  });

  it('травма мышцы техники (exclude или volumePct<60) даёт −15 и предупреждение; 80% не считается', () => {
    const hurt = recommendArmTechnique({
      injuries: [
        { muscle: 'side_pressure', volumePct: 50 },
        { muscle: 'core_anchor', exclude: true },
      ],
    });
    expect(entry(hurt, 'press').score).toBe(50 - W.injuryPenalty);
    expect(entry(hurt, 'press').cautionsRu.join(' ')).toContain('Травма/боль');
    expect(entry(hurt, 'press').cautionsEn.join(' ')).not.toMatch(CYRILLIC);
    expect(hurt.dataPoints).toBe(2);

    const mild = recommendArmTechnique({ injuries: [{ muscle: 'side_pressure', volumePct: 80 }] });
    expect(entry(mild, 'press').score).toBe(50);
    expect(mild.dataPoints).toBe(0);
    expect(mild.recommended).toBeNull();
  });

  it('мусорные входы отфильтровываются; слабая зона приоритетнее сильной; дубли убираются', () => {
    const rec = recommendArmTechnique({
      weakMuscles: ['foo', '__proto__', 'pronators', 123 as unknown as string, 'pronators'],
      strongMuscles: ['pronators', 'risers', 'toString', null as unknown as string],
      deadPoints: ['nope', 'constructor', 'cup_start'],
      currentTechnique: 'weird_style',
    });
    // pronators остался только в weak (сильная сторона отфильтрована), risers — strong
    expect(entry(rec, 'toproll').score).toBe(50 - W.weakPenalty + W.strongBonus);
    expect(entry(rec, 'hook').score).toBe(50 - W.deadPointPenalty); // cup_start общий для hook/toproll
    expect(entry(rec, 'press').score).toBe(50 - W.deadPointPenalty);
    expect(rec.dataPoints).toBe(3); // 1 weak + 1 strong + 1 dead point
    expect(rec.recommended).toBeNull(); // top 50 < 58
  });

  it('балл зажимается в 0..100 (много минусов не уводит в минус)', () => {
    const rec = recommendArmTechnique({
      currentTechnique: 'hook',
      weakMuscles: ['supinators', 'brachialis', 'wrist_flexors', 'back_pressure'],
      deadPoints: ['sup_cup', 'sup_drag', 'cup_start', 'back_drag'],
      injuries: [{ muscle: 'supinators', exclude: true }],
      forceProfile: { pron: 60, rising: 55, cup: 10, side: 50, back: 12, hammer: 11 },
    });
    const hook = entry(rec, 'hook');
    expect(hook.score).toBeGreaterThanOrEqual(0);
    expect(hook.score).toBeLessThan(50);
    expect(rec.entries.every((e) => e.score >= 0 && e.score <= 100)).toBe(true);
  });
});

describe('ARM technique advisor: RU/EN, детерминизм, границы', () => {
  const richInput: ArmTechniqueFitInput = {
    currentTechnique: 'balanced',
    weakMuscles: ['supinators', 'brachialis'],
    strongMuscles: ['pronators', 'risers'],
    deadPoints: ['pron_open', 'cup_hold'],
    forceProfile: { pron: 50, rising: 45, cup: 20, side: 30, back: 30, hammer: 25 },
    injuries: [{ muscle: 'side_pressure', volumePct: 50 }],
  };

  it('EN-поля без кириллицы, RU-поля с кириллицей, заголовки техник без сырых id', () => {
    const rec = recommendArmTechnique(richInput);
    expect(rec.summaryEn).not.toMatch(CYRILLIC);
    expect(rec.summaryRu).toMatch(CYRILLIC);
    expect(rec.boundariesEn).toBe(ARM_TECHNIQUE_ADVISOR_BOUNDARIES_EN);
    expect(rec.boundariesRu).toBe(ARM_TECHNIQUE_ADVISOR_BOUNDARIES_RU);
    expect(rec.boundariesEn).not.toMatch(CYRILLIC);
    expect(rec.boundariesRu).toContain('не РКИ');
    expect(rec.boundariesEn).toMatch(/Not an RCT/);
    for (const e of rec.entries) {
      expect(e.labelEn).toBe(ARM_TECHNIQUE_LABELS_EN[e.technique]);
      for (const s of [...e.reasonsEn, ...e.cautionsEn]) {
        expect(s).not.toMatch(CYRILLIC);
        expect(s).not.toMatch(/undefined|\[object/);
      }
      if (e.reasonsRu.length) expect(e.reasonsRu.join(' ')).toMatch(CYRILLIC);
      if (e.cautionsRu.length) expect(e.cautionsRu.join(' ')).toMatch(CYRILLIC);
      expect(e.reasonsEn.length).toBe(e.reasonsRu.length);
      expect(e.cautionsEn.length).toBe(e.cautionsRu.length);
    }
  });

  it('детерминизм: два вызова дают одинаковый результат, входы не мутируются', () => {
    const weak = ['supinators', 'brachialis'];
    const strong = ['pronators', 'risers'];
    const dead = ['pron_open'];
    const input: ArmTechniqueFitInput = {
      currentTechnique: 'hook',
      weakMuscles: weak,
      strongMuscles: strong,
      deadPoints: dead,
      forceProfile: { ...richInput.forceProfile },
    };
    const a = recommendArmTechnique(input);
    const b = recommendArmTechnique(input);
    expect(a).toEqual(b);
    expect(weak).toEqual(['supinators', 'brachialis']);
    expect(strong).toEqual(['pronators', 'risers']);
    expect(dead).toEqual(['pron_open']);
    // сортировка по убыванию балла
    const scores = a.entries.map((e) => e.score);
    expect(scores).toEqual(scores.slice().sort((x, y) => y - x));
  });

  it('keep_current: в сводке балл ТЕКУЩЕЙ техники, а не лучшей (даже если лучшая — другая)', () => {
    // brachialis даёт +8 hook; cup_hold бьёт −6 по всем трём; текущая toproll: 50−6+5=49,
    // hook: 50+8−6=52 (лучшая), press: 44 → разрыв 3 < keepMargin → остаёмся на toproll.
    const rec = recommendArmTechnique({
      currentTechnique: 'toproll',
      strongMuscles: ['brachialis'],
      deadPoints: ['cup_hold'],
    });
    expect(rec.dataPoints).toBe(2);
    expect(rec.why).toBe('keep_current');
    expect(rec.recommended).toBe('toproll');
    expect(entry(rec, 'toproll').score).toBe(49);
    expect(entry(rec, 'hook').score).toBe(52);
    expect(rec.summaryRu).toContain('49/100');
    expect(rec.summaryRu).not.toContain('52/100');
    expect(rec.summaryEn).toContain('49/100');
    expect(rec.summaryEn).not.toContain('52/100');
    expect(armTechniqueRecommendationApplyLabel(rec, 'ru')).toContain('49/100');
  });

  it('строгие числа: boolean/массивы в forceProfile и injuries игнорируются', () => {
    const rec = recommendArmTechnique({
      forceProfile: {
        pron: true as unknown as number,
        cup: [50] as unknown as number,
        rising: '45' as unknown as number,
        side: 30,
        back: 30,
        hammer: 20,
      },
      injuries: [
        { muscle: 'side_pressure', volumePct: false as unknown as number },
        { muscle: 'core_anchor', volumePct: [40] as unknown as number },
      ],
    });
    // валидны только rising=45 (числовая строка), side=30, back=30, hammer=20 → медиана 30
    expect(rec.dataPoints).toBe(4);
    expect(entry(rec, 'toproll').score).toBe(54); // rising 45 > 30 (+4), back = 30 (нейтрально)
    expect(entry(rec, 'hook').score).toBe(46); // hammer 20 < 30 (−4), cup отсутствует
    expect(entry(rec, 'press').score).toBe(50); // травмы с boolean/array не считаются
    expect(entry(rec, 'press').cautionsRu.join(' ')).not.toContain('Травма');
    expect(entry(rec, 'press').signals.some((s) => s.kind === 'injury')).toBe(false);
  });

  it('apply-label: RU/EN и пустая строка без рекомендации', () => {
    const rec = recommendArmTechnique(richInput);
    expect(rec.recommended).toBeTruthy();
    const ru = armTechniqueRecommendationApplyLabel(rec, 'ru');
    const en = armTechniqueRecommendationApplyLabel(rec, 'en');
    expect(ru).toMatch(/^Применить: /);
    expect(en).toMatch(/^Apply: /);
    expect(en).not.toMatch(CYRILLIC);
    expect(ru).toContain(`${entry(rec, rec.recommended!).score}/100`);
    expect(armTechniqueRecommendationApplyLabel(recommendArmTechnique({}), 'ru')).toBe('');
    expect(armTechniqueRecommendationApplyLabel(null, 'en')).toBe('');
  });

  it('справочные хелперы: мышцы/мёртвые точки техник и EN-подписи', () => {
    expect(ARM_TECHNIQUE_ADVISOR_TECHNIQUES).toEqual(['hook', 'toproll', 'press']);
    expect(armTechniqueAdvisorDemandMuscles('hook')).toContain('supinators');
    expect(armTechniqueAdvisorDemandMuscles('toproll')).toContain('pronators');
    expect(armTechniqueAdvisorDemandMuscles('press')).toContain('side_pressure');
    expect(armTechniqueAdvisorDemandMuscles('nope' as never)).toEqual([]);
    expect(armTechniqueAdvisorDeadPoints('hook')).toContain('sup_cup');
    expect(armTechniqueAdvisorDeadPoints('press')).toContain('side_mid');
    expect(armTechniqueAdvisorDeadPoints('nope' as never)).toEqual([]);
    expect(ARM_TECHNIQUE_FORCE_GRIPS.toproll).toEqual(['pron', 'rising', 'back']);
    for (const id of Object.keys(ARM_DEAD_POINT_LABELS_EN) as Array<keyof typeof ARM_DEAD_POINT_LABELS_EN>) {
      expect(ARM_DEAD_POINT_LABELS_EN[id]).not.toMatch(CYRILLIC);
      expect(ARM_DEAD_POINT_LABELS_EN[id].length).toBeGreaterThan(4);
    }
    expect(ARM_TECHNIQUE_LABELS_EN).toEqual({ hook: 'Hook', toproll: 'Toproll', press: 'Press' });
  });

  it('armTechniqueAdvisorForceFromSummary: максимум из best/latest L/R по валидным хватам; пустой → undefined', () => {
    expect(armTechniqueAdvisorForceFromSummary(null)).toBeUndefined();
    expect(armTechniqueAdvisorForceFromSummary({ grips: [] } as never)).toBeUndefined();
    const summary = {
      grips: [
        { grip: 'pron', bestLeft: 42, bestRight: 40, latestLeft: 38, latestRight: null },
        { grip: 'cup', bestLeft: null, bestRight: null, latestLeft: 25.5, latestRight: 24 },
        { grip: 'side', bestLeft: null, bestRight: null, latestLeft: null, latestRight: null },
        { grip: 'bogus', bestLeft: 99, bestRight: 99, latestLeft: 99, latestRight: 99 },
      ],
    } as never;
    const force = armTechniqueAdvisorForceFromSummary(summary);
    expect(force).toEqual({ pron: 42, cup: 25.5 });
    // полученный профиль реально участвует в подсказке
    const rec = recommendArmTechnique({ forceProfile: force });
    expect(rec.entries.some((e) => e.signals.some((s) => s.kind === 'force_high'))).toBe(true);
  });
});
