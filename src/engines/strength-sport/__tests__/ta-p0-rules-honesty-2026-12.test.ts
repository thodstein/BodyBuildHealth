/**
 * ta-p0-rules-honesty-2026-12.test.ts — P0-1 / P0-3 / P0-4 (движок), печать.
 *
 * P0-1: ТА-весогонка по умолчанию считает взвешивание за 2 часа (IWF TCRR 2025),
 *       а не за 24 ч; builder и cycle-to-plan прокидывают discipline; заметки
 *       совместимы с 2-часовым окном (нет «2-4ч»).
 * P0-3: placeholder-фолбэк ПМ определяется по фактически используемым в плане
 *       упражнениям; частично пустые ПМ больше не молчат; список уходит в план,
 *       предупреждение и водяной знак печати.
 * P0-4: weightCutKg / weightCutProtocolSS доходят до builder/cycle-to-plan и
 *       сохраняются в inputSnapshot.
 */
import { describe, it, expect } from 'vitest';
import {
  buildWeightCutProtocolSS,
  getWeighInTypeForDisciplineSS,
  weightCutRehydrationNotesSS,
} from '../strength-sport-weight-cut.engine';
import { basePmFallbackKey, basePmFor } from '../strength-sport-pool.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { buildStrengthPrintHtml } from '../strength-sport-export';
import type { StrengthSportPlan } from '../strength-sport.types';

const WM_FULL = {
  snatch: 80,
  cleanJerk: 100,
  clean: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 160,
  overheadPress: 60,
  bench: 80,
  logPress: 90,
  yokeWalk: 220,
  farmersWalk: 140,
  atlasStone: 110,
} as any;

function baseInput(over: any = {}): any {
  return {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    workMax: WM_FULL,
    ...over,
  };
}

describe('P0-1: окно взвешивания ТА — 2 часа (IWF TCRR 2025)', () => {
  it('weightlifting / hybrid / русские синонимы → same_day_2h; strongman → day_before_24h', () => {
    for (const d of [
      'weightlifting',
      'weight lifting',
      'тяжелая атлетика',
      'тяжёлая атлетика',
      'тяж',
      'штанга',
      'hybrid',
      'гибрид',
    ]) {
      expect(getWeighInTypeForDisciplineSS(d), d).toBe('same_day_2h');
    }
    expect(getWeighInTypeForDisciplineSS('wrestling')).toBe('same_day_2h');
    expect(getWeighInTypeForDisciplineSS('strongman')).toBe('day_before_24h');
  });

  it('buildWeightCutProtocolSS: с discipline weightlifting — same_day_2h; без discipline — как раньше', () => {
    const wl = buildWeightCutProtocolSS(4, { startWeightKg: 80, discipline: 'weightlifting' })!;
    expect(wl.weighInType).toBe('same_day_2h');
    expect(wl.waterMode).toBe('stable');
    expect(wl.sodiumMode).toBe('stable');
    expect(wl.heatSessions).toBe(false);

    const plain = buildWeightCutProtocolSS(4, { startWeightKg: 80 })!;
    expect(plain.weighInType).toBe('day_before_24h');
    expect(plain.waterMode).toBe('load_cut');
  });

  it('builder прокидывает mode как discipline и сохраняет протокол в inputSnapshot', () => {
    const plan = buildStrengthSportPlan(baseInput({ weightCutKg: 4, bodyweight: 80 }));
    const snap = plan.inputSnapshot as any;
    expect(snap.weightCutKg).toBe(4);
    expect(snap.weightCutProtocolSS).toBeTruthy();
    expect(snap.weightCutProtocolSS.weighInType).toBe('same_day_2h');
    expect((plan as any).weightCutProtocol).toBeTruthy();
    expect(plan.rationale.join(' ')).not.toMatch(/2\s*[-–]\s*4\s*ч/);
  });

  it('builder: hybrid → same_day_2h, strongman → day_before_24h', () => {
    const hybrid = buildStrengthSportPlan(baseInput({ mode: 'hybrid', weightCutKg: 4 }));
    expect((hybrid.inputSnapshot as any).weightCutProtocolSS.weighInType).toBe('same_day_2h');

    const sm = buildStrengthSportPlan(baseInput({ mode: 'strongman', weightCutKg: 4 }));
    expect((sm.inputSnapshot as any).weightCutProtocolSS.weighInType).toBe('day_before_24h');
  });

  it('builder: переданный weightCutProtocolSS не перезаписывается', () => {
    const custom = {
      targetLossKg: 5,
      weeksOut: 5,
      waterMode: 'stable',
      sodiumMode: 'stable',
      carbMode: 'stable',
      weighInType: 'day_before_24h',
    } as any;
    const plan = buildStrengthSportPlan(baseInput({ weightCutKg: 4, weightCutProtocolSS: custom }));
    const proto = (plan.inputSnapshot as any).weightCutProtocolSS;
    expect(proto).toBe(custom);
    expect(proto.targetLossKg).toBe(5);
    expect(proto.weighInType).toBe('day_before_24h');
  });

  it('cycle-to-plan: ТА-цикл — same_day_2h, стронг-цикл — day_before_24h, протокол в inputSnapshot', () => {
    const wl = buildSSCyclePlan(
      'ss-ta-general-8',
      baseInput({ weeks: 8, daysPerWeek: 5, weightCutKg: 4, weightCutProtocolSS: undefined }),
      { cycleMode: 'faithful' },
    );
    const wlSnap = wl.inputSnapshot as any;
    expect(wlSnap.weightCutKg).toBe(4);
    expect(wlSnap.weightCutProtocolSS.weighInType).toBe('same_day_2h');
    expect((wl as any).weightCutProtocol).toBeTruthy();
    expect(wl.rationale.join(' ')).toMatch(/Весогонка/);
    expect(wl.validation!.warnings.join(' ')).not.toMatch(/2\s*[-–]\s*4\s*ч/);

    const sm = buildSSCyclePlan(
      'ss-sm-start-12',
      baseInput({ mode: 'strongman', weeks: 12, daysPerWeek: 3, weightCutKg: 4 }),
      { cycleMode: 'faithful' },
    );
    expect((sm.inputSnapshot as any).weightCutProtocolSS.weighInType).toBe('day_before_24h');
  });

  it('заметки регидратации совместимы с 2-часовым окном (нет «2-4ч»)', () => {
    const notes = weightCutRehydrationNotesSS(4);
    const text = notes.join(' ');
    expect(text).not.toMatch(/2\s*[-–]\s*4\s*ч/);
    expect(text).toContain('2 ч');
    expect(text).toContain('IWF TCRR 2025');
  });
});

describe('P0-3: placeholder-фолбэк ПМ по фактическим упражнениям', () => {
  it('basePmFallbackKey: реальный ПМ и производные от реального ПМ → null', () => {
    expect(basePmFallbackKey('snatch', { snatch: 80 })).toBeNull();
    expect(basePmFallbackKey('front_squat', { backSquat: 140 })).toBeNull();
    expect(basePmFor('front_squat', { backSquat: 140 })).toBe(120);
    expect(basePmFallbackKey('overhead_squat_v2', { backSquat: 140 })).toBeNull();
    expect(basePmFor('overhead_squat_v2', { backSquat: 140 })).toBe(97.5);
    expect(basePmFallbackKey('yoke_walk', { deadlift: 200 })).toBeNull();
    expect(basePmFallbackKey('bulgarian_split', { backSquat: 140 })).toBeNull();
  });

  it('basePmFallbackKey: placeholder 60/80/100/120 возвращает ключ, числа basePmFor не изменились', () => {
    expect(basePmFallbackKey('snatch', {})).toBe('snatch');
    expect(basePmFor('snatch', {})).toBe(60);
    expect(basePmFallbackKey('clean_and_jerk', { snatch: 80, backSquat: 140 })).toBe('cleanJerk');
    expect(basePmFor('clean_and_jerk', { snatch: 80, backSquat: 140 })).toBe(80);
    expect(basePmFallbackKey('front_squat', {})).toBe('frontSquat');
    expect(basePmFor('front_squat', {})).toBe(100);
    expect(basePmFallbackKey('squat', {})).toBe('backSquat');
    expect(basePmFor('squat', {})).toBe(100);
    expect(basePmFallbackKey('deadlift', {})).toBe('deadlift');
    expect(basePmFor('deadlift', {})).toBe(120);
    expect(basePmFallbackKey('snatch_pull', {})).toBe('snatch');
    expect(basePmFor('snatch_pull', {})).toBe(60);
    expect(basePmFallbackKey('clean_pull', {})).toBe('cleanJerk');
    expect(basePmFor('clean_pull', {})).toBe(80);
    expect(basePmFallbackKey('ohp', {})).toBe('overheadPress');
    expect(basePmFor('ohp', {})).toBe(60);
    expect(basePmFallbackKey('bulgarian_split', {})).toBe('backSquat');
    expect(basePmFor('bulgarian_split', {})).toBe(45);
    expect(basePmFallbackKey('yoke_walk', {})).toBe('yokeWalk');
    expect(basePmFor('yoke_walk', {})).toBe(180);
    // Санитизация входа сохранена: отрицательный ПМ → 0 → фолбэк.
    expect(basePmFor('snatch', { snatch: -10 as any })).toBe(60);
    expect(basePmFallbackKey('snatch', { snatch: -10 as any })).toBe('snatch');
  });

  it('builder: пустой workMax — список placeholder-семейств и предупреждение', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: {} }));
    const warn = plan.validation!.warnings.join(' ');
    expect(plan.usedPlaceholderWorkMax?.length).toBeGreaterThan(0);
    expect(plan.usedPlaceholderWorkMax).toContain('snatch');
    expect(plan.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(warn).toMatch(/ПМ не заданы\/некорректны/);
    expect(warn).toMatch(/placeholder-базы 60\/80\/100\/120/);
    expect(plan.rationale.join(' ')).toMatch(/Демо-веса/);
  });

  it('builder: частично пустой workMax — ловит placeholder вместо молчания', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    const warn = plan.validation!.warnings.join(' ');
    expect(plan.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(plan.usedPlaceholderWorkMax).not.toContain('snatch');
    expect(plan.usedPlaceholderWorkMax).not.toContain('backSquat');
    expect(warn).toMatch(/ПМ не заданы\/некорректны/);
    expect(warn).toContain('cleanJerk');
  });

  it('builder: полный workMax для используемых лифтов — списка и предупреждения нет', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: WM_FULL }));
    expect(plan.usedPlaceholderWorkMax).toBeUndefined();
    expect(plan.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(false);
  });

  it('usedPlaceholderWorkMax переживает finalize и refreshDerived', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    const expected = [...(plan.usedPlaceholderWorkMax || [])];
    expect(expected.length).toBeGreaterThan(0);
    const finalized = finalizeStrengthSportPlan(plan);
    expect(finalized.usedPlaceholderWorkMax).toEqual(expected);
    refreshStrengthSportDerived(finalized);
    expect(finalized.usedPlaceholderWorkMax).toEqual(expected);
  });

  it('cycle-to-plan: usedPlaceholderWorkMax — ключи workMax по фактическим упражнениям', () => {
    const empty = buildSSCyclePlan('ss-ta-general-8', baseInput({ weeks: 8, daysPerWeek: 5, workMax: {} }), {
      cycleMode: 'faithful',
    });
    expect(empty.usedPlaceholderWorkMax).toContain('snatch');
    expect(empty.usedPlaceholderWorkMax).toContain('cleanJerk');

    const partial = buildSSCyclePlan(
      'ss-ta-general-8',
      baseInput({ weeks: 8, daysPerWeek: 5, workMax: { snatch: 80, backSquat: 140 } }),
      { cycleMode: 'faithful' },
    );
    expect(partial.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(partial.usedPlaceholderWorkMax).not.toContain('snatch');
    expect(partial.validation!.warnings.join(' ')).toMatch(/ПМ не заданы\/некорректны/);
  });
});

describe('P0-3: водяной знак placeholder-весов в печати', () => {
  it('печать плана с placeholder-списком содержит баннер', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('Демо-веса: не введены ПМ');
    expect(html).toContain('cleanJerk');
    expect(html).toContain('план не персональный (placeholder 60/80/100/120)');
  });

  it('печать полного плана — баннера нет', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: WM_FULL }));
    const html = buildStrengthPrintHtml(plan);
    expect(html).not.toContain('Демо-веса: не введены ПМ');
  });

  it('список в баннере экранируется (XSS)', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: {} }));
    const evil: StrengthSportPlan = { ...plan, usedPlaceholderWorkMax: ['<script>alert(1)</script>'] };
    const html = buildStrengthPrintHtml(evil);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
