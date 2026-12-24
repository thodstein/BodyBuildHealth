import { describe, it, expect } from 'vitest';
import {
  scoreArmPlan,
  calcArmPlanScore,
  armPlanScore,
  armPlanScoreBand,
  ARM_PLAN_SCORE_KEYS,
  ARM_PLAN_SCORE_LABELS,
  ARM_PLAN_SCORE_WEIGHTS,
  ARM_PLAN_SCORE_WEIGHT_SUM,
} from '../arm-plan-score.engine';
import { scoreArmPlan as fromIndex } from '../index';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { validateArmPlan } from '../arm-validator.engine';
import { armTendonBudgetFor } from '../arm-tendon-budget.engine';
import { isArmTendonMuscle } from '../arm-tendon-sets.engine';
import { QUALITY_GRADE_THRESHOLDS } from '../../quality-score-v2.engine';
import { SourceFileReader } from './helpers/source-reader';

function buildBase(over: Record<string, unknown> = {}): any {
  const raw = buildArmPlan({
    discipline: 'armwrestling',
    patternId: 'arm_3_full',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 4,
    ...over,
  } as any);
  return finalizeArmPlan(raw, { level: String(over.level || 'intermediate') });
}

function clonePlan(plan: any): any {
  return typeof structuredClone === 'function' ? structuredClone(plan) : JSON.parse(JSON.stringify(plan));
}

describe('arm-plan-score: валидный план, диапазон, грейд', () => {
  const base = buildBase();
  const res = scoreArmPlan(base);

  it('валидный план: целое 0..100, high band (good/excellent), не weak/fair', () => {
    expect(Number.isInteger(res.score)).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(0);
    expect(res.score).toBeLessThanOrEqual(100);
    expect(['good', 'excellent']).toContain(res.band);
    expect(res.score).toBeGreaterThanOrEqual(QUALITY_GRADE_THRESHOLDS.good);
    expect(armPlanScoreBand(res.score)).toBe(res.band);
  });

  it('все подшкалы на месте, 0..max, сумма max = 100', () => {
    for (const key of ARM_PLAN_SCORE_KEYS) {
      const sub = res.subscores[key];
      expect(sub, key).toBeTruthy();
      expect(sub.max).toBe(ARM_PLAN_SCORE_WEIGHTS[key]);
      expect(sub.score).toBeGreaterThanOrEqual(0);
      expect(sub.score).toBeLessThanOrEqual(sub.max);
      expect(Array.isArray(sub.notes)).toBe(true);
      expect(sub.notes.length).toBeGreaterThan(0);
    }
    const sum = ARM_PLAN_SCORE_KEYS.reduce((a, k) => a + res.subscores[k].max, 0);
    expect(sum).toBe(ARM_PLAN_SCORE_WEIGHT_SUM);
    expect(sum).toBe(100);
  });

  it('summary содержит метки всех подшкал и оговорку про эвристику', () => {
    const text = res.summary.join('\n');
    for (const key of ARM_PLAN_SCORE_KEYS) expect(text).toContain(ARM_PLAN_SCORE_LABELS[key]);
    expect(text).toMatch(/эвристика/i);
    expect(text).toMatch(/не медицинское заключение/i);
    expect(text).toContain(`${res.score}/100`);
  });

  it('weekly: недели и сеты совпадают с планом, флаги — массив', () => {
    expect(res.weekly.length).toBe(base.weeks.length);
    for (let i = 0; i < base.weeks.length; i++) {
      const wk = base.weeks[i];
      const sets = wk.sessions.reduce(
        (a: number, s: any) => a + s.exercises.reduce((b: number, e: any) => b + (Number(e.sets) || 0), 0),
        0,
      );
      expect(res.weekly[i].week).toBe(wk.week);
      expect(res.weekly[i].sets).toBe(sets);
      expect(Array.isArray(res.weekly[i].flags)).toBe(true);
    }
  });

  it('детерминизм: два вызова идентичны', () => {
    expect(JSON.stringify(scoreArmPlan(base))).toBe(JSON.stringify(scoreArmPlan(base)));
  });
});

describe('arm-plan-score: блокировки и нарушения снижают оценку', () => {
  const base = buildBase();
  const baseRes = scoreArmPlan(base);

  it('blocked-план (side > cap 9) → score 0 / weak', () => {
    const p = clonePlan(base);
    const sess = p.weeks[0].sessions[0];
    const sets = 10;
    sess.exercises.push({
      muscle: 'side_pressure',
      name: 'Side probe blocked',
      role: 'accessory',
      character: 'тяж',
      sets,
      repsRange: [3, 5],
      rir: 1,
      workSets: Array.from({ length: sets }, () => ({ reps: 5, rir: 1, weight: 0 })),
    });
    const v = validateArmPlan(p, 'intermediate');
    expect(v.status).toBe('blocked');
    const res = scoreArmPlan(p);
    expect(res.score).toBe(0);
    expect(res.band).toBe('weak');
    expect(res.subscores.safety.score).toBe(0);
    expect(res.summary.join(' ')).toMatch(/0\/100|блок/i);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('MRV overflow → жёсткий блок, volume-подшкала снижена и названа', () => {
    const p = clonePlan(base);
    const wk = p.weeks[0];
    let target: any = null;
    for (const s of wk.sessions) {
      for (const e of s.exercises) {
        if (e.muscle !== 'side_pressure' && e.muscle !== 'shoulder_stab') {
          target = e;
          break;
        }
      }
      if (target) break;
    }
    expect(target).toBeTruthy();
    target.sets = 25;
    target.workSets = Array.from({ length: 25 }, () => ({ reps: 5, rir: 2, weight: 0 }));
    const v = validateArmPlan(p, 'intermediate');
    expect(v.mrvOverflow!.length).toBeGreaterThan(0);
    const res = scoreArmPlan(p);
    expect(res.score).toBeLessThan(baseRes.score);
    expect(res.subscores.volume.score).toBeLessThan(res.subscores.volume.max);
    expect(res.subscores.volume.notes.join(' ')).toMatch(/MRV overflow/i);
    expect(res.subscores.safety.notes.join(' ')).toMatch(/MRV overflow/i);
  });

  it('tendon: кондиционирование > лимита уровня снижает tendon-подшкалу', () => {
    const p = clonePlan(base);
    for (const wk of p.weeks) {
      for (const s of wk.sessions) {
        for (const e of s.exercises) {
          if (isArmTendonMuscle(e.muscle)) e.holdSeconds = 5;
        }
      }
    }
    const budgets = p.weeks.map((wk: any) =>
      armTendonBudgetFor(
        wk.sessions.flatMap((s: any) => s.exercises),
        'intermediate',
      ),
    );
    expect(budgets.some((b: { overConditioning: boolean }) => b.overConditioning)).toBe(true);
    const res = scoreArmPlan(p);
    expect(res.subscores.tendon.score).toBeLessThan(res.subscores.tendon.max);
    expect(res.subscores.tendon.notes.join(' ')).toMatch(/лимит/i);
    expect(res.score).toBeLessThan(baseRes.score);
  });

  it('side/humerus: 8 сетов в первые 4 нед (>6) снижает side-подшкалу, план не blocked', () => {
    const p = clonePlan(base);
    const wk1 = p.weeks[0];
    let existingSide = 0;
    for (const s of wk1.sessions) {
      for (const e of s.exercises) if (e.muscle === 'side_pressure') existingSide += Number(e.sets) || 0;
    }
    expect(existingSide).toBeLessThanOrEqual(8);
    const addSide = 8 - existingSide;
    if (addSide > 0) {
      wk1.sessions.push({
        day: 7,
        weekOffset: 0,
        character: 'тяж',
        sessionTag: 'SideProbe',
        tableTime: false,
        exercises: [
          {
            muscle: 'side_pressure',
            name: 'Side probe 8',
            role: 'accessory',
            character: 'тяж',
            sets: addSide,
            repsRange: [3, 6],
            rir: 2,
            workSets: Array.from({ length: addSide }, () => ({ reps: 5, rir: 2, weight: 0 })),
          },
        ],
      });
    }
    const v = validateArmPlan(p, 'intermediate');
    expect(v.status).not.toBe('blocked');
    expect(v.humerusWarnings!.length).toBeGreaterThan(0);
    const res = scoreArmPlan(p);
    expect(res.subscores.side.score).toBeLessThan(res.subscores.side.max);
    expect(res.subscores.side.notes.join(' ')).toMatch(/side_pressure/i);
    expect(res.score).toBeLessThan(baseRes.score);
    expect(res.weekly[0].flags.join(' ')).toMatch(/боковое давление/i);
  });

  it('ACWR: danger=0, caution=половина, ok=полный; без данных — без штрафа', () => {
    const noAcwr = scoreArmPlan(base);
    expect(noAcwr.subscores.acwr.score).toBe(noAcwr.subscores.acwr.max);
    expect(noAcwr.subscores.acwr.notes.join(' ')).toMatch(/без штрафа|не передан/i);
    const ok = scoreArmPlan(base, { acwrRatio: 1.1 });
    expect(ok.subscores.acwr.score).toBe(10);
    const caution = scoreArmPlan(base, { acwrRatio: 1.4 });
    expect(caution.subscores.acwr.score).toBe(5);
    const danger = scoreArmPlan(base, { acwrRatio: 1.6 });
    expect(danger.subscores.acwr.score).toBe(0);
    expect(danger.score).toBeLessThan(noAcwr.score);
  });
});

describe('arm-plan-score: тест-неделя только в неделях planArmTestWeeks', () => {
  it('случайный тест в чужой неделе не даёт бонус; тест в ожидаемой неделе — даёт', () => {
    const base = buildBase();
    const p = clonePlan(base);
    p.inputSnapshot = { ...(p.inputSnapshot || {}), testWeekEvery: 4 };
    const testSession = (weekOffset: number) => ({
      day: 7,
      weekOffset,
      character: 'техника',
      sessionTag: 'Test',
      tableTime: false,
      exercises: [
        {
          muscle: 'wrist_flexors',
          name: 'Тест: сгибание кисти 5ПМ',
          role: 'accessory',
          character: 'техника',
          sets: 1,
          repsRange: [5, 5],
          rir: 2,
          workSets: [{ reps: 5, rir: 2, weight: 0 }],
          movementPattern: 'test',
          substitutionGroup: 'test',
          provenanceSource: 'arm-test-week',
        },
      ],
    });
    const noTest = scoreArmPlan(p);
    expect(noTest.subscores.structure.notes.join(' ')).toMatch(/не найдена/i);

    const stray = clonePlan(p);
    stray.weeks[0].sessions.push(testSession(0));
    const strayRes = scoreArmPlan(stray);
    expect(strayRes.subscores.structure.notes.join(' ')).toMatch(/не найдена/i);
    expect(strayRes.subscores.structure.score).toBe(noTest.subscores.structure.score);

    const proper = clonePlan(p);
    proper.weeks[3].sessions.push(testSession(3));
    const properRes = scoreArmPlan(proper);
    expect(properRes.subscores.structure.notes.join(' ')).toMatch(/тест-неделя: есть/i);
    expect(properRes.subscores.structure.score).toBeGreaterThan(strayRes.subscores.structure.score);
  });
});

describe('arm-plan-score: пустой/битый вход и честность', () => {
  it('пустой/битый план → 0/weak + warning, без throw', () => {
    for (const bad of [null, undefined, {}, { weeks: [] }]) {
      const r = scoreArmPlan(bad as any);
      expect(r.score).toBe(0);
      expect(r.band).toBe('weak');
      expect(r.warnings.length).toBeGreaterThan(0);
      expect(r.weekly).toEqual([]);
      expect(r.summary.join(' ')).toMatch(/0\/100|weak/i);
    }
    const malformed = scoreArmPlan({ weeks: [{}] } as any);
    expect(malformed.score).toBe(0);
    expect(malformed.band).toBe('weak');
    expect(malformed.warnings.length).toBeGreaterThan(0);
    expect(malformed.subscores.safety.score).toBe(0);
  });

  it('границы грейда — из QUALITY_GRADE_THRESHOLDS (85/65/45)', () => {
    expect(QUALITY_GRADE_THRESHOLDS).toEqual({ excellent: 85, good: 65, fair: 45 });
    expect(armPlanScoreBand(100)).toBe('excellent');
    expect(armPlanScoreBand(85)).toBe('excellent');
    expect(armPlanScoreBand(84)).toBe('good');
    expect(armPlanScoreBand(65)).toBe('good');
    expect(armPlanScoreBand(64)).toBe('fair');
    expect(armPlanScoreBand(45)).toBe('fair');
    expect(armPlanScoreBand(44)).toBe('weak');
    expect(armPlanScoreBand(0)).toBe('weak');
  });

  it('алиасы и экспорт из index.ts; без Date.now/Math.random', () => {
    expect(calcArmPlanScore).toBe(scoreArmPlan);
    expect(armPlanScore).toBe(scoreArmPlan);
    expect(fromIndex).toBe(scoreArmPlan);
    const src = new SourceFileReader('src/engines/arm/arm-plan-score.engine.ts').text;
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/Math\.random\s*\(/);
    expect(src).toMatch(/эвристика/i);
  });
});
