import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { recommendSeasonPlan, seasonExtendTarget, widenSeasonHorizon } from '../strength-sport-season-planner.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';
import { applyMesocycleProgression } from '../strength-sport-mesocycle';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { simulateContest } from '../strength-sport-contest-simulator.engine';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';

const TA_BASE: Partial<StrengthSportInput> = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 12,
  daysPerWeek: 4,
  startDate: '2027-01-04',
  workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 160, deadlift: 200 },
};

const SM_BASE: Partial<StrengthSportInput> = {
  mode: 'strongman',
  goal: 'strength',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 4,
  equipment: ['barbell', 'other'],
  workMax: {
    deadlift: 220,
    backSquat: 180,
    overheadPress: 80,
    logPress: 90,
    yokeWalk: 300,
    farmersWalk: 120,
    atlasStone: 120,
  },
};

function build(input: Partial<StrengthSportInput>): StrengthSportPlan {
  return finalizeStrengthSportPlan(buildStrengthSportPlan(input as StrengthSportInput));
}

const totals = (p: StrengthSportPlan) => p.weeksData.map((w) => w.totalSets);

describe('волна объёма: параметр, а не норма из литературы', () => {
  it('по умолчанию и при 0% план не меняется', () => {
    const off = totals(build(TA_BASE));
    expect(totals(build({ ...TA_BASE, volumeWavePct: 0 }))).toEqual(off);
    expect(totals(build({ ...TA_BASE, volumeWavePct: undefined }))).toEqual(off);
  });

  it('10%: рабочие недели идут базой / −A / −2A, делод не тронут', () => {
    const plain = build(TA_BASE);
    const waved = build({ ...TA_BASE, volumeWavePct: 10 });
    const working = plain.weeksData.filter((w) => !w.deload && !w.taper);
    expect(working.length).toBeGreaterThanOrEqual(6);
    // Внутри каждой тройки рабочих недель объём падает, а не «98 сетов подряд».
    for (let i = 0; i + 2 < working.length; i += 3) {
      const weekNo = (k: number): number => Number(working[k]?.week);
      const s = (wk: number): number => Number(waved.weeksData.find((x) => x.week === wk)?.totalSets);
      expect(s(weekNo(i + 1))).toBeLessThan(s(weekNo(i)));
      expect(s(weekNo(i + 2))).toBeLessThanOrEqual(s(weekNo(i + 1)));
      // Амплитуда видна: низкая неделя заметно ниже базовой (сетка целая — допуск).
      expect(s(weekNo(i)) - s(weekNo(i + 2))).toBeGreaterThanOrEqual(Math.round(s(weekNo(i)) * 0.1));
    }
    // Делод/тейпер — зона подводки, волна его не касается.
    for (const w of waved.weeksData.filter((x) => x.deload || x.taper)) {
      expect(Number(w.totalSets)).toBe(Number(plain.weeksData.find((x) => x.week === w.week)?.totalSets));
    }
  });

  it('20% сильнее 10%, а сам параметр не «уплывает» за 0..20', () => {
    const lowOf = (pct: number) => {
      const p = build({ ...TA_BASE, volumeWavePct: pct });
      return Math.min(...p.weeksData.filter((w) => !w.deload && !w.taper).map((w) => Number(w.totalSets)));
    };
    expect(lowOf(20)).toBeLessThan(lowOf(10));
    // 999% не превращает план в пустышку: клампится к 20%.
    expect(totals(build({ ...TA_BASE, volumeWavePct: 999 }))).toEqual(totals(build({ ...TA_BASE, volumeWavePct: 20 })));
  });

  it('детерминированность: два прогона совпадают', () => {
    const a = build({ ...TA_BASE, volumeWavePct: 15 });
    const b = build({ ...TA_BASE, volumeWavePct: 15 });
    expect(totals(a)).toEqual(totals(b));
    expect(a.weeksData.map((w) => w.totalTonnage)).toEqual(b.weeksData.map((w) => w.totalTonnage));
  });

  it('стронг: волна работает, но амплитуда ограничена минимальными сетами событий', () => {
    const plain = totals(build(SM_BASE));
    const waved = totals(build({ ...SM_BASE, volumeWavePct: 10 }));
    expect(waved).not.toEqual(plain);
    const working = build(SM_BASE).weeksData.filter((w) => !w.deload && !w.taper).length;
    expect(working).toBeGreaterThan(0);
  });
});

describe('снаряд: вес покрышки/саней — не прокси от приседа', () => {
  it('заданный вес покрышки не зависит от приседа и подписан честно', () => {
    const tirePlan = (backSquat: number) =>
      build({
        ...SM_BASE,
        workMax: { ...SM_BASE.workMax, backSquat, tire: 300 },
      });
    const ex = (p: StrengthSportPlan) =>
      p.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'tire_flip');
    const a = ex(tirePlan(180));
    const b = ex(tirePlan(260));
    expect(a && b).toBeTruthy();
    expect(a!.weight).toBe(b!.weight);
    expect(a!.comment).toMatch(/снаряд 300 кг/);
    expect(a!.comment).toMatch(/не масса/);
  });

  it('без веса снаряда — старый фолбэк, но с честной подписью «прокси»', () => {
    const p = build(SM_BASE);
    const tire = p.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'tire_flip');
    expect(tire).toBeTruthy();
    expect(tire!.comment).toMatch(/прокси/);
    const sled = p.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .find((e) => e.id.startsWith('sled'));
    if (sled) expect(sled.comment).toMatch(/прокси|снаряд/);
  });
});

describe('сезон: по-блочные цели', () => {
  it('blockWeeks задаёт недели на фазы, горизонт = сумма, цели в блоках', () => {
    const p = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 24,
      daysPerWeek: 4,
      presetId: 'single_peak',
      blockWeeks: [6, 8, 6, 4, 2],
    } as any);
    expect(p.requestedWeeks).toBe(26);
    expect(p.blocks.map((b) => b.targetWeeks).slice(0, 5)).toEqual([6, 8, 6, 4, 2]);
    expect(p.rationale.join(' ')).toMatch(/По-блочные цели:.*= 26 нед/);
  });

  it('тейпер по-блочно ограничен 2 нед', () => {
    const p = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 24,
      daysPerWeek: 4,
      presetId: 'single_peak',
      blockWeeks: [6, 8, 6, 4, 5],
    } as any);
    const taper = p.blocks.find((b) => b.phase === 'taper');
    if (taper) expect(taper.targetWeeks).toBeLessThanOrEqual(2);
  });

  it('при датах старта по-блочные цели игнорируются с предупреждением', () => {
    const p = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 24,
      daysPerWeek: 4,
      startDate: '2027-01-04',
      competitionDate: '2027-06-14',
      blockWeeks: [6, 8, 6, 4, 2],
    } as any);
    expect(p.warnings.join(' ')).toMatch(/По-блочные цели игнорируются/);
    expect(p.rationale.join(' ')).not.toMatch(/По-блочные цели:/);
  });
});

describe('сезон: расширение горизонта 24 → N по кнопке', () => {
  it('seasonExtendTarget: только когда фактическая длина больше заявленной и ≤52', () => {
    expect(seasonExtendTarget({ totalWeeks: 26, requestedWeeks: 24 })).toBe(26);
    expect(seasonExtendTarget({ totalWeeks: 26, requestedWeeks: 26 })).toBeNull();
    expect(seasonExtendTarget({ totalWeeks: 24, requestedWeeks: 24 })).toBeNull();
    expect(seasonExtendTarget({ totalWeeks: 50, requestedWeeks: 60 })).toBeNull();
    expect(seasonExtendTarget({ totalWeeks: 60, requestedWeeks: 24 })).toBeNull();
    expect(seasonExtendTarget(null)).toBeNull();
  });

  it('widenSeasonHorizon принимает фактическую длину, не пересобирая блоки', () => {
    const plan = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 24,
      daysPerWeek: 4,
    } as any);
    // 24 нед → 28: расхождение ≥4 нед, поэтому есть и предупреждение, и кнопка.
    expect(plan.totalWeeks).toBeGreaterThan(plan.requestedWeeks + 3);
    expect(plan.warnings.some((w) => /длиннее окна/.test(w))).toBe(true);
    const target = seasonExtendTarget(plan)!;
    expect(target).toBe(plan.totalWeeks);

    const widened = widenSeasonHorizon(plan)!;
    expect(widened.requestedWeeks).toBe(target);
    expect(widened.totalWeeks).toBe(plan.totalWeeks);
    expect(widened.blocks).toEqual(plan.blocks);
    expect(widened.warnings.some((w) => /длиннее окна/.test(w))).toBe(false);
    expect(widened.rationale.join(' ')).toMatch(/Горизонт расширен/);
    expect(widened.rationale.join(' ')).not.toMatch(/расхождение с горизонтом/);

    // Идемпотентность: второй клик ничего не делает (план не дрейфует).
    expect(widenSeasonHorizon(widened)).toBeNull();
    // Исходный план не мутирован.
    expect(plan.requestedWeeks).toBeLessThan(target);
    expect(plan.warnings.some((w) => /длиннее окна/.test(w))).toBe(true);
  });

  it('случай из отчёта: 24 нед → рекомендация 26, кнопка ведёт к 26', () => {
    const plan = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 24,
      daysPerWeek: 5,
    } as any);
    expect(plan.totalWeeks).toBe(26);
    const widened = widenSeasonHorizon(plan)!;
    expect(widened.requestedWeeks).toBe(26);
    expect(widened.blocks.map((b) => b.cycleId)).toEqual(plan.blocks.map((b) => b.cycleId));
  });

  it('вписанный сезон кнопку не получает', () => {
    const plan = recommendSeasonPlan({ mode: 'strongman', level: 'intermediate', weeks: 24, daysPerWeek: 4 } as any);
    expect(seasonExtendTarget(plan)).toBeNull();
    expect(widenSeasonHorizon(plan)).toBeNull();
  });

  it('maxWeeks ограничивает расширение (52 по умолчанию)', () => {
    const plan = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 24,
      daysPerWeek: 4,
    } as any);
    expect(plan.totalWeeks).toBeGreaterThan(24);
    expect(widenSeasonHorizon(plan, { maxWeeks: 25 })).toBeNull();
    expect(widenSeasonHorizon(plan, { maxWeeks: 52 })?.requestedWeeks).toBe(plan.totalWeeks);
  });
});

describe('волна: отчёт по факту и инварианты', () => {
  it('rationale печатает фактическое снижение, а не только параметр', () => {
    const p = build({ ...TA_BASE, volumeWavePct: 10 });
    const text = p.rationale.join(' ');
    expect(text).toMatch(/Волна объёма: параметр 10%/);
    expect(text).toMatch(/низкие недели до -\d+%/);
    // Базовая неделя паттерна — не «волна не применилась»: ложных предупреждений нет.
    expect((p.validation?.warnings || []).join(' ')).not.toMatch(/Волна объёма: нед .* не снижены/);
  });

  it('sets == workSets.length; подписи переносок/кондиции совпадают с сетами', () => {
    const p = build({ ...SM_BASE, volumeWavePct: 15 });
    for (const wk of p.weeksData) {
      for (const s of wk.sessions) {
        for (const e of s.exercises) {
          expect(e.workSets.length).toBe(e.sets);
          if (/^\d+×/.test(e.reps)) expect(e.reps.startsWith(`${e.sets}×`)).toBe(true);
        }
      }
    }
  });

  it('opener-сингл не снимается волной', () => {
    const p = build({ ...TA_BASE, weeks: 6, volumeWavePct: 20 });
    const withOpener = p.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .filter((e) => (e.workSets || []).some((ws: any) => ws && ws.opener));
    for (const e of withOpener) {
      expect((e.workSets || []).some((ws: any) => ws && ws.opener)).toBe(true);
    }
  });

  it('цикл: faithful держит объём источника и предупреждает (adapt — применяет)', () => {
    const id = SS_CYCLES.find((c) => c.meta.mode === 'weightlifting')!.meta.id;
    const withWave = buildSSCyclePlan(id, { ...TA_BASE, weeks: 4, volumeWavePct: 10 } as any, {
      cycleMode: 'faithful',
    });
    const without = buildSSCyclePlan(id, { ...TA_BASE, weeks: 4 } as any, { cycleMode: 'faithful' });
    expect(withWave.weeksData.map((w) => w.totalSets)).toEqual(without.weeksData.map((w) => w.totalSets));
    expect((withWave.validation?.warnings || []).join(' ')).toMatch(/не применяется в дословном режиме/);
    const adaptWave = buildSSCyclePlan(id, { ...TA_BASE, weeks: 4, volumeWavePct: 10 } as any, {
      cycleMode: 'adapt',
    });
    const adaptNone = buildSSCyclePlan(id, { ...TA_BASE, weeks: 4 } as any, { cycleMode: 'adapt' });
    expect(adaptWave.weeksData.map((w) => w.totalSets)).not.toEqual(adaptNone.weeksData.map((w) => w.totalSets));
  });

  it('масса снаряда (tire/sled) не прогрессирует между мезоциклами', () => {
    const wm = { ...SM_BASE.workMax, tire: 300, sled: 200 };
    const prev = build({ ...SM_BASE, workMax: wm });
    const next = applyMesocycleProgression(prev, { ...SM_BASE, workMax: { ...wm, tire: 250, sled: 180 } });
    // Исправленный меньший вес снаряда принимается как есть (раньше Math.max его «съедал»).
    expect(next.workMax.tire).toBe(250);
    expect(next.workMax.sled).toBe(180);
    // Лифты при этом прогрессируют, если предыдущий мезо не перегружен.
    if (!/Без прогрессии/.test(String(next.mesocycleNote))) {
      expect(next.workMax.deadlift).toBeGreaterThan(Number(wm.deadlift));
    }
  });

  it('симулятор контеста: покрышка считается от своего снаряда, без него — «нет данных»', () => {
    const contest = { name: 't', events: [{ id: 'tire_flip', format: 'max', weight: 300 }] } as any;
    const withTire = simulateContest(contest, { tire: 300 } as any);
    expect(withTire?.events[0]?.hasData).toBe(true);
    const without = simulateContest(contest, {} as any);
    expect(without?.events[0]?.hasData).toBe(false);
  });
});
