/**
 * ta-placeholder-central-2026-12.test.ts — централизованный placeholder-ПМ,
 * окно взвешивания 2 ч в wlMeetPlan, Robi не хранится в wlMeetPlan,
 * дисклеймер весогонки, честность faithful-цикла по объёму.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { usedPlaceholderKeysForPlan, basePmFallbackKey } from '../strength-sport-pool.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { loadStrengthSportPlan, migrateStrengthSportStorage } from '../strength-sport-storage';
import {
  WEIGHT_CUT_DISCLAIMER,
  buildWeightCutProtocolSS,
  weightCutNutritionForWeekSS,
  weightCutRehydrationNotesSS,
} from '../strength-sport-weight-cut.engine';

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

const WM_TA = {
  snatch: 100,
  cleanJerk: 125,
  backSquat: 200,
  frontSquat: 160,
  deadlift: 200,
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

function mkWeeks(ids: string[]): any[] {
  return [
    {
      week: 1,
      sessions: [
        {
          exercises: ids.map((id) => ({ id })),
        },
      ],
    },
  ];
}

function totalSetsOf(plan: any): number {
  return plan.weeksData.reduce(
    (a: number, wk: any) =>
      a +
      wk.sessions.reduce(
        (x: number, s: any) => x + s.exercises.reduce((y: number, e: any) => y + (Number(e.sets) || 0), 0),
        0,
      ),
    0,
  );
}

describe('централизованный placeholder-ПМ: usedPlaceholderKeysForPlan', () => {
  it('пустой workMax → ключи всех используемых лифтов (snatch/cleanJerk/backSquat/deadlift/overheadPress)', () => {
    const keys = usedPlaceholderKeysForPlan(
      mkWeeks(['snatch', 'clean_and_jerk', 'back_squat', 'deadlift', 'ohp']),
      {} as any,
    );
    expect(keys).toEqual(['backSquat', 'cleanJerk', 'deadlift', 'overheadPress', 'snatch']);
  });

  it('частичный workMax {snatch:80} → остальные ключи есть, snatch нет', () => {
    const keys = usedPlaceholderKeysForPlan(mkWeeks(['snatch', 'clean_and_jerk', 'back_squat']), {
      snatch: 80,
    } as any);
    expect(keys).toContain('cleanJerk');
    expect(keys).toContain('backSquat');
    expect(keys).not.toContain('snatch');
  });

  it('ohp без overheadPress (и без bench/logPress) → ключ overheadPress', () => {
    expect(basePmFallbackKey('ohp', { snatch: 80, backSquat: 140 } as any)).toBe('overheadPress');
    const keys = usedPlaceholderKeysForPlan(mkWeeks(['ohp']), { snatch: 80, backSquat: 140 } as any);
    expect(keys).toEqual(['overheadPress']);
  });

  it('overhead_squat_v2 и bulgarian_split при реальном backSquat → placeholder-ключей нет', () => {
    expect(basePmFallbackKey('overhead_squat_v2', { backSquat: 140 } as any)).toBeNull();
    expect(basePmFallbackKey('bulgarian_split', { backSquat: 140 } as any)).toBeNull();
    expect(
      usedPlaceholderKeysForPlan(mkWeeks(['overhead_squat_v2', 'bulgarian_split']), { backSquat: 140 } as any),
    ).toEqual([]);
  });

  it('bodyweight-упражнения игнорируются; пустые/битые weeksData → []', () => {
    expect(usedPlaceholderKeysForPlan(mkWeeks(['pullup', 'plank']), {} as any)).toEqual([]);
    expect(usedPlaceholderKeysForPlan([], {} as any)).toEqual([]);
    expect(usedPlaceholderKeysForPlan(null, null)).toEqual([]);
    expect(usedPlaceholderKeysForPlan([{ week: 1, sessions: [{ exercises: [{}] }] }] as any, {} as any)).toEqual([]);
  });

  it('builder: частичный workMax → поле совпадает с хелпером; полный — undefined', () => {
    const partial = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    expect(partial.usedPlaceholderWorkMax).toEqual(usedPlaceholderKeysForPlan(partial.weeksData, partial.workMax));
    expect(partial.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(partial.usedPlaceholderWorkMax).not.toContain('snatch');
    expect(partial.usedPlaceholderWorkMax).not.toContain('backSquat');

    const full = buildStrengthSportPlan(baseInput({ workMax: WM_FULL }));
    expect(full.usedPlaceholderWorkMax).toBeUndefined();
    expect(full.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(false);
  });
});

describe('цикл: placeholder-ПМ по фактическим упражнениям', () => {
  const cycleInput = (over: any = {}) =>
    baseInput({ weeks: 8, daysPerWeek: 5, workMax: { snatch: 80, backSquat: 140 }, ...over });

  it('ss-ta-general-8: поле = хелперу по plan.workMax, реальный присед не даёт ложного backSquat', () => {
    const plan = buildSSCyclePlan('ss-ta-general-8', cycleInput(), { cycleMode: 'faithful' });
    expect(plan.usedPlaceholderWorkMax).toEqual(usedPlaceholderKeysForPlan(plan.weeksData, plan.workMax));
    expect(plan.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(plan.usedPlaceholderWorkMax).not.toContain('snatch');
    expect(plan.usedPlaceholderWorkMax).not.toContain('backSquat');
    expect(plan.validation!.warnings.join(' ')).toMatch(/ПМ не заданы\/некорректны/);
  });

  it('ss-hb-mix-8: overhead_squat_v2 при реальном backSquat не даёт placeholder-ключа; ohp без жима — даёт overheadPress', () => {
    // Есть реальный backSquat/snatch/bench/deadlift/frontSquat → все фолбэки идут от реальных ПМ.
    const ok = buildSSCyclePlan(
      'ss-hb-mix-8',
      baseInput({
        mode: 'hybrid',
        weeks: 8,
        daysPerWeek: 4,
        workMax: { snatch: 80, backSquat: 140, deadlift: 160, frontSquat: 120, bench: 80 },
      }),
      { cycleMode: 'faithful' },
    );
    expect(ok.usedPlaceholderWorkMax).toBeUndefined();
    expect(ok.validation!.warnings.join(' ')).not.toMatch(/ПМ не заданы\/некорректны/);

    // Без bench/overheadPress/logPress — ohp ловится ключом overheadPress, присед остаётся реальным.
    const miss = buildSSCyclePlan(
      'ss-hb-mix-8',
      baseInput({
        mode: 'hybrid',
        weeks: 8,
        daysPerWeek: 4,
        workMax: { snatch: 80, backSquat: 140, deadlift: 160, frontSquat: 120 },
      }),
      { cycleMode: 'faithful' },
    );
    expect(miss.usedPlaceholderWorkMax).toContain('overheadPress');
    expect(miss.usedPlaceholderWorkMax).not.toContain('backSquat');
    expect(miss.usedPlaceholderWorkMax).not.toContain('snatch');
  });

  it('ss-sm-base-12: bulgarian_split от реального backSquat не даёт ложного backSquat', () => {
    const plan = buildSSCyclePlan(
      'ss-sm-base-12',
      baseInput({
        mode: 'strongman',
        weeks: 12,
        daysPerWeek: 3,
        workMax: { backSquat: 140, deadlift: 180, overheadPress: 70 },
      }),
      { cycleMode: 'faithful' },
    );
    expect(plan.usedPlaceholderWorkMax ?? []).not.toContain('backSquat');
    expect(plan.usedPlaceholderWorkMax).toEqual(usedPlaceholderKeysForPlan(plan.weeksData, plan.workMax));
  });
});

describe('finalize / derived пересчитывают placeholder-ПМ', () => {
  it('finalize: удалённое/устаревшее поле пересчитывается по факту workMax', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: WM_FULL }));
    expect(plan.usedPlaceholderWorkMax).toBeUndefined();
    plan.workMax = { snatch: 80, backSquat: 140 } as any;
    delete (plan as any).usedPlaceholderWorkMax;
    const fin = finalizeStrengthSportPlan(plan);
    expect(fin.usedPlaceholderWorkMax).toEqual(usedPlaceholderKeysForPlan(fin.weeksData, fin.workMax));
    expect(fin.usedPlaceholderWorkMax).toContain('cleanJerk');

    // Обратно: полный workMax убирает placeholder-поле
    const partial = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    expect(partial.usedPlaceholderWorkMax?.length).toBeGreaterThan(0);
    partial.workMax = { ...WM_FULL };
    (partial as any).usedPlaceholderWorkMax = ['stale'];
    const fin2 = finalizeStrengthSportPlan(partial);
    expect(fin2.usedPlaceholderWorkMax).toBeUndefined();
  });

  it('refreshStrengthSportDerived: пересчитывает поле на возвращаемом плане', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: WM_FULL }));
    plan.workMax = { snatch: 80, backSquat: 140 } as any;
    plan.usedPlaceholderWorkMax = ['stale'];
    const refreshed = refreshStrengthSportDerived(plan);
    expect(refreshed.usedPlaceholderWorkMax).toEqual(
      usedPlaceholderKeysForPlan(refreshed.weeksData, refreshed.workMax),
    );
    expect(refreshed.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(refreshed.usedPlaceholderWorkMax).not.toContain('stale');

    plan.workMax = { ...WM_FULL };
    const refreshed2 = refreshStrengthSportDerived(plan);
    expect(refreshed2.usedPlaceholderWorkMax).toBeUndefined();
  });
});

describe('storage: старые/импортированные планы получают usedPlaceholderWorkMax', () => {
  const KEY = 'he_strength_sport_plan_v1';
  const MIGRATED_KEY = 'he_strength_sport_migrated_v3';

  beforeEach(() => {
    localStorage.clear();
  });

  it('loadStrengthSportPlan: план без поля получает список placeholder-ключей', () => {
    const plan: any = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    const raw = JSON.parse(JSON.stringify(plan));
    delete raw.usedPlaceholderWorkMax;
    localStorage.setItem(KEY, JSON.stringify(raw));
    const loaded = loadStrengthSportPlan() as any;
    expect(loaded?.usedPlaceholderWorkMax).toContain('cleanJerk');
    expect(loaded?.usedPlaceholderWorkMax).not.toContain('snatch');
  });

  it('migrateStrengthSportStorage: перезаписывает план с пересчитанным полем', () => {
    const plan: any = buildStrengthSportPlan(baseInput({ workMax: { snatch: 80, backSquat: 140 } }));
    const raw = JSON.parse(JSON.stringify(plan));
    delete raw.usedPlaceholderWorkMax;
    localStorage.setItem(KEY, JSON.stringify(raw));
    localStorage.removeItem(MIGRATED_KEY);
    const changed = migrateStrengthSportStorage();
    expect(changed).toBe(true);
    const stored = JSON.parse(localStorage.getItem(KEY) as string);
    expect(stored.usedPlaceholderWorkMax).toEqual(usedPlaceholderKeysForPlan(plan.weeksData, plan.workMax));
    expect(stored.usedPlaceholderWorkMax).toContain('cleanJerk');
  });
});

describe('окно 2 ч: weighInHours=2 снижает opener в wlMeetPlan', () => {
  const wlInput = (over: any = {}) =>
    baseInput({
      workMax: WM_TA,
      bodyweight: 80,
      sex: 'male',
      age: 25,
      weeks: 2,
      daysPerWeek: 3,
      ...over,
    });

  it('builder: weightCutKg → same_day_2h и opener не выше плана без весогонки', () => {
    const plain = buildStrengthSportPlan(wlInput());
    const cut = buildStrengthSportPlan(wlInput({ weightCutKg: 4 }));
    expect((cut.inputSnapshot as any).weightCutProtocolSS.weighInType).toBe('same_day_2h');
    expect(plain.wlMeetPlan).toBeTruthy();
    expect(cut.wlMeetPlan).toBeTruthy();
    expect(cut.wlMeetPlan!.snatch.opener).toBeLessThanOrEqual(plain.wlMeetPlan!.snatch.opener);
    expect(cut.wlMeetPlan!.cleanJerk.opener).toBeLessThanOrEqual(plain.wlMeetPlan!.cleanJerk.opener);
    // 2% коррекция от ПМ на взвешивании за 2 ч реально видна хотя бы на одном лифте
    expect(
      cut.wlMeetPlan!.snatch.opener < plain.wlMeetPlan!.snatch.opener ||
        cut.wlMeetPlan!.cleanJerk.opener < plain.wlMeetPlan!.cleanJerk.opener,
    ).toBe(true);
  });

  it('cycle-to-plan: weightCutKg → same_day_2h и opener не выше плана без весогонки', () => {
    const cyc = (over: any = {}) => wlInput({ weeks: 8, daysPerWeek: 5, ...over });
    const plain = buildSSCyclePlan('ss-ta-general-8', cyc(), { cycleMode: 'faithful' });
    const cut = buildSSCyclePlan('ss-ta-general-8', cyc({ weightCutKg: 4 }), { cycleMode: 'faithful' });
    expect((cut.inputSnapshot as any).weightCutProtocolSS.weighInType).toBe('same_day_2h');
    expect(plain.wlMeetPlan).toBeTruthy();
    expect(cut.wlMeetPlan).toBeTruthy();
    expect(cut.wlMeetPlan!.snatch.opener).toBeLessThanOrEqual(plain.wlMeetPlan!.snatch.opener);
    expect(cut.wlMeetPlan!.cleanJerk.opener).toBeLessThanOrEqual(plain.wlMeetPlan!.cleanJerk.opener);
    expect(
      cut.wlMeetPlan!.snatch.opener < plain.wlMeetPlan!.snatch.opener ||
        cut.wlMeetPlan!.cleanJerk.opener < plain.wlMeetPlan!.cleanJerk.opener,
    ).toBe(true);
  });
});

describe('Robi: custom-оценка не хранится в wlMeetPlan', () => {
  it('weightlifting-план: в wlMeetPlan нет robi, sinclair — число; в attempts нет calcRobi(', () => {
    const plan = buildStrengthSportPlan(baseInput({ workMax: WM_TA, bodyweight: 80, sex: 'male', age: 25 }));
    expect(plan.wlMeetPlan).toBeTruthy();
    expect('robi' in (plan.wlMeetPlan as any)).toBe(false);
    expect((plan.wlMeetPlan as any).robi).toBeUndefined();
    expect(typeof plan.wlMeetPlan!.sinclair).toBe('number');

    const src = readFileSync(
      join(process.cwd(), 'src', 'engines', 'strength-sport', 'strength-sport-attempts.engine.ts'),
      'utf8',
    );
    expect(src).not.toContain('calcRobi(');
  });
});

describe('весогонка: дисклеймер рядом с числами', () => {
  it('weightCutRehydrationNotesSS и weightCutNutritionForWeekSS содержат дисклеймер', () => {
    const reh = weightCutRehydrationNotesSS(4);
    expect(reh).toContain(WEIGHT_CUT_DISCLAIMER);
    const proto = buildWeightCutProtocolSS(4, { startWeightKg: 80, discipline: 'weightlifting' })!;
    const nut = weightCutNutritionForWeekSS(1, 8, proto, 80, 'male');
    expect(nut.notes).toContain(WEIGHT_CUT_DISCLAIMER);
    expect(typeof nut.kcal).toBe('number');
  });

  it('builder и cycle: rationale весогонки содержит строку-дисклеймер (без дублей)', () => {
    const builderPlan = buildStrengthSportPlan(baseInput({ weightCutKg: 4, bodyweight: 80 }));
    const bText = builderPlan.rationale.join('\n');
    expect(bText).toContain(`⚠ Весогонка: ${WEIGHT_CUT_DISCLAIMER}`);
    expect(bText.split(WEIGHT_CUT_DISCLAIMER).length - 1).toBe(1);

    const cyclePlan = buildSSCyclePlan(
      'ss-ta-general-8',
      baseInput({ weeks: 8, daysPerWeek: 5, weightCutKg: 4, bodyweight: 80 }),
      { cycleMode: 'faithful' },
    );
    const cText = cyclePlan.rationale.join('\n');
    expect(cText).toContain(`⚠ Весогонка: ${WEIGHT_CUT_DISCLAIMER}`);
  });
});

describe('faithful-цикл: не обещает снижение объёма, которого нет', () => {
  it('symptoms-режим в faithful: объём не меняется и rationale честный; adapt применяет снижение', () => {
    const common = {
      weeks: 8,
      daysPerWeek: 5,
      workMax: WM_TA,
      sex: 'female',
      bodyweight: 63,
      age: 24,
      femalePhaseMode: 'symptoms',
      femaleSymptomVolumePct: 10,
      checkinScore: 2,
    } as any;
    const faithful = buildSSCyclePlan('ss-ta-general-8', baseInput(common), { cycleMode: 'faithful' });
    const faithfulOff = buildSSCyclePlan('ss-ta-general-8', baseInput({ ...common, femalePhaseMode: 'off' }), {
      cycleMode: 'faithful',
    });
    expect(totalSetsOf(faithful)).toBe(totalSetsOf(faithfulOff));
    const fText = faithful.rationale.join(' ');
    expect(fText).toMatch(/дословный цикл не меняет объём — снижение −10% не применялось/);
    expect(fText).not.toMatch(/−10% объёма рабочих недель/);

    const adapt = buildSSCyclePlan('ss-ta-general-8', baseInput(common), { cycleMode: 'adapt' });
    expect(adapt.rationale.join(' ')).toMatch(/Самочувствие: чек-ин 2\/5 ≤ 2\.5 → −10% объёма рабочих недель/);
  });
});
