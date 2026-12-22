/**
 * combat-annual-options.test.ts — G2/G14: опции тестовой недели и структурной
 * симуляции боя доезжают из buildAnnualPlans до планов блоков года.
 * Без опций старые блоки не меняются (нет тест-сессий/ fightSim/полей снимка).
 */
import { describe, it, expect } from 'vitest';
import { buildAnnualATR, buildAnnualPlans } from '../combat-annual';
import type { CombatPlan } from '../combat.types';

const annual52 = () => buildAnnualATR('mma', 52, '2026-01-05', { cycles: 1 });

const baseOpts = { level: 'intermediate', daysPerWeek: 3, startDate: '2026-01-05' } as const;

const testSessions = (plan: CombatPlan) =>
  plan.weeksData.flatMap((w) => w.sessions.filter((s) => s.sessionTag === 'test'));

const condSessions = (plan: CombatPlan) => (plan.conditioning?.sessions || []).flat();

describe('buildAnnualPlans · проброс testWeekEvery', () => {
  it('testWeekEvery: 4 — блоки получают тестовую сессию, снимок и id учитывают опцию', () => {
    const res = buildAnnualPlans(annual52(), { ...baseOpts, testWeekEvery: 4 });
    expect(res.blocks.length).toBeGreaterThan(0);

    let withTest = 0;
    for (const b of res.blocks) {
      expect(b.status, b.id).toBe('built');
      const plan = b.plan!;
      expect(plan.inputSnapshot?.testWeekEvery).toBe(4);
      if (plan.weeksData.length >= 4) {
        expect(testSessions(plan).length, b.id).toBeGreaterThan(0);
        withTest++;
      } else {
        expect(testSessions(plan), b.id).toEqual([]);
      }
    }
    expect(withTest).toBeGreaterThanOrEqual(3);
  });
});

describe('buildAnnualPlans · проброс fightSim', () => {
  it('fightSim: true — блоки с lactic получают fightSim, остальные модальности нет', () => {
    const res = buildAnnualPlans(annual52(), { ...baseOpts, fightSim: true });
    expect(res.blocks.length).toBeGreaterThan(0);

    let lacticBlocks = 0;
    let totalFightSim = 0;
    for (const b of res.blocks) {
      expect(b.status, b.id).toBe('built');
      const plan = b.plan!;
      expect(plan.inputSnapshot?.fightSim).toBe(true);
      const cond = condSessions(plan);
      const hasLactic = cond.some((s) => s.modality === 'lactic' || s.modality === 'mixed');
      if (hasLactic) lacticBlocks++;
      for (const s of cond) {
        if (s.modality === 'lactic' || s.modality === 'mixed') {
          expect(s.fightSim, `${b.id} ${s.id}`).toBeTruthy();
          if (s.fightSim) totalFightSim++;
        } else {
          expect(s.fightSim, `${b.id} ${s.id}`).toBeUndefined();
        }
      }
    }
    expect(lacticBlocks).toBeGreaterThan(0);
    expect(totalFightSim).toBeGreaterThan(0);
  });
});

describe('buildAnnualPlans · без опций старые блоки не меняются', () => {
  it('нет тест-сессий, fightSim и новых полей снимка; undefined эквивалентен отсутствию', () => {
    const plain = buildAnnualPlans(annual52(), { ...baseOpts });
    const withUndefined = buildAnnualPlans(annual52(), {
      ...baseOpts,
      testWeekEvery: undefined,
      fightSim: undefined,
    });

    for (const res of [plain, withUndefined]) {
      for (const b of res.blocks) {
        expect(b.status, b.id).toBe('built');
        const plan = b.plan!;
        expect(plan.inputSnapshot?.testWeekEvery).toBeUndefined();
        expect(plan.inputSnapshot?.fightSim).toBeUndefined();
        expect('testWeekEvery' in (plan.inputSnapshot as any)).toBe(false);
        expect('fightSim' in (plan.inputSnapshot as any)).toBe(false);
        expect(testSessions(plan), b.id).toEqual([]);
        expect(condSessions(plan).some((s) => 'fightSim' in s)).toBe(false);
      }
    }

    expect(JSON.stringify(withUndefined.blocks.map((b) => b.plan?.weeksData))).toBe(
      JSON.stringify(plain.blocks.map((b) => b.plan?.weeksData)),
    );
    expect(JSON.stringify(withUndefined.blocks.map((b) => b.plan?.conditioning ?? null))).toBe(
      JSON.stringify(plain.blocks.map((b) => b.plan?.conditioning ?? null)),
    );
  });
});

describe('buildAnnualPlans · проброс P1/P2-контролов', () => {
  it('styleVariant/объём/лимит/прогрессия/делод/PED-фаза/калибровка/travelWeeks/courseIntensity доезжают до блоков', () => {
    const annual = buildAnnualATR('kickboxing', 52, '2026-01-05', { cycles: 1 });
    const cal = { legs: { mev: 8, mav: 16, mrv: 24 } };
    const res = buildAnnualPlans(annual, {
      ...baseOpts,
      styleVariant: 'muay_thai',
      volumeGoal: 'mev',
      volumeRamp: 'linear',
      volumeWave: 'weekly',
      maxSessionMinutes: 45,
      progressionStrategy: 'double',
      deloadType: 'pump',
      pedPhase: 'on',
      mevCalibration: cal,
      travelWeeks: [2],
      peds: ['aas'],
      pedDoses: { aas: 500 },
      courseIntensity: 'heavy',
    });
    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status, b.id).toBe('built');
      const plan = b.plan!;
      const snap = plan.inputSnapshot as any;
      expect(snap.styleVariant).toBe('muay_thai');
      expect(snap.volumeGoal).toBe('mev');
      expect(snap.volumeRamp).toBe('linear');
      expect(snap.volumeWave).toBe('weekly');
      expect(snap.maxSessionMinutes).toBe(45);
      expect(snap.progressionStrategy).toBe('double');
      expect(snap.deloadType).toBe('pump');
      expect(snap.pedPhase).toBe('on');
      expect(snap.mevCalibration).toEqual(cal);
      expect(snap.travelWeeks).toEqual([2]);
      expect(snap.peds).toEqual(['aas']);
      expect(snap.pedDoses).toEqual({ aas: 500 });
      expect(snap.courseIntensity).toBe('heavy');
      expect(plan.rationale.some((r) => r.includes('Вариант муай-тай'))).toBe(true);
      expect(
        plan.rationale.some(
          (r) => r.startsWith('Объём: цель MEV') && r.includes('рампа linear') && r.includes('волна weekly'),
        ),
      ).toBe(true);
      expect(plan.rationale.some((r) => r.startsWith('Лимит сессии: ≤45'))).toBe(true);
      expect(plan.rationale.some((r) => r.startsWith('Прогрессия (double)'))).toBe(true);
      expect(plan.rationale.some((r) => r.startsWith('MEV-калибровка (личная, не норматив): групп 1'))).toBe(true);
      expect(plan.rationale.some((r) => r.startsWith('Отель-недели: 2'))).toBe(true);
      expect(plan.rationale.some((r) => r.startsWith('PED-контекст') && r.includes('×') && r.includes('ААС'))).toBe(
        true,
      );
    }
    expect(res.blocks.some((b) => (b.plan?.rationale || []).some((r) => r.startsWith('Делод-тип pump')))).toBe(true);
  });

  it('pedPhase pct подавляет PED-надбавку и в годовых блоках', () => {
    const res = buildAnnualPlans(annual52(), {
      ...baseOpts,
      peds: ['aas'],
      pedDoses: { aas: 500 },
      pedPhase: 'pct',
    });
    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status, b.id).toBe('built');
      const plan = b.plan!;
      expect(plan.inputSnapshot?.pedPhase).toBe('pct');
      const pedLine = plan.rationale.find((r) => r.startsWith('PED-контекст'))!;
      expect(pedLine).toBeTruthy();
      expect(pedLine).toContain('PED-надбавка объёма не применяется');
    }
  });
});
