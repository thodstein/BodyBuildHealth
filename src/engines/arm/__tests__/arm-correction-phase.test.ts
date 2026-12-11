import { describe, it, expect } from 'vitest';
import { bridgeDoseFromPayload } from '../arm-correction-dose.engine';
import { rankCorrectionsForArm } from '../arm-correction-rank.engine';
import { suggestWeakPointsForTrack } from '../arm-video-analysis.engine';
import { simulateArmInjection } from '../arm-simulator.engine';
import { injectArmCorrections } from '../arm-diagnostics-injection.engine';
import { ARM_CORRECTIONS } from '../arm-weakpoint-corrections';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';

function testPlan() {
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_3_full',
      level: 'intermediate',
      goal: 'strength',
      technique: 'toproll',
      weeks: 4,
      gripFocus: 'support',
      workMax: { wrist_flexors: 60, risers: 60, default: 60 },
    } as any),
    { level: 'intermediate' },
  );
}

function planExerciseIds(plan: any): string[] {
  const out: string[] = [];
  for (const w of plan.weeks || [])
    for (const s of w.sessions || [])
      for (const e of s.exercises || []) if (e.exerciseId) out.push(String(e.exerciseId));
  return out;
}

const findInjected = (plan: any, ids: string[]) => {
  for (const w of plan.weeks || [])
    for (const s of w.sessions || [])
      for (const e of s.exercises || []) {
        if (
          e.exerciseId &&
          ids.includes(String(e.exerciseId)) &&
          String(e.rationale || '').startsWith('Коррекция мёртвой точки')
        )
          return e;
      }
  return null;
};

describe('arm P2 failurePoint', () => {
  it('без фазы — базовый топ-1', () => {
    const top = rankCorrectionsForArm('side_pin', {});
    expect(top[0].id).toBe('side_belt_table');
  });
  it('pin поднимает hold/дожитие', () => {
    const base = rankCorrectionsForArm('side_pin', {});
    const pin = rankCorrectionsForArm('side_pin', { failurePoint: 'pin' });
    const baseScore = base.find((t) => t.id === 'table_pushdown_iso')!.score;
    const pinScore = pin.find((t) => t.id === 'table_pushdown_iso')!.score;
    expect(pinScore - baseScore).toBe(6);
  });
  it('без фазы — те же скоры (no-op)', () => {
    const a = rankCorrectionsForArm('cup_start', {});
    const b = rankCorrectionsForArm('cup_start', { failurePoint: null });
    expect(a.map((t) => t.score)).toEqual(b.map((t) => t.score));
  });
});

describe('arm P4 video→точка', () => {
  it('toproll → rising/pron', () => {
    const s = suggestWeakPointsForTrack('outside_toproll').map((s) => s.point);
    expect(s).toEqual(['rising_top', 'pron_open', 'pron_lock']);
  });
  it('hook → cup/sup', () => {
    const s = suggestWeakPointsForTrack('inside_hook').map((s) => s.point);
    expect(s).toContain('cup_start');
  });
  it('press → side/back', () => {
    const s = suggestWeakPointsForTrack('straight_press').map((s) => s.point);
    expect(s).toContain('side_mid');
  });
  it('null → пусто, confidence всегда low', () => {
    expect(suggestWeakPointsForTrack(null)).toEqual([]);
    expect(suggestWeakPointsForTrack('inside_hook')[0].confidence).toBe('low');
  });
});

describe('arm мост дозы в конструктор', () => {
  it('валидный payload → causes + rankedIds', () => {
    const bd = bridgeDoseFromPayload({
      armWeakCauses: { cup_hold: { cause: 'fatigue', confidence: 0.7, fix: 'x' } },
      armRankedIds: { cup_hold: ['wrist_curl_belt', 'riser_lift'] },
    })!;
    expect(bd.causes).toEqual({ cup_hold: 'fatigue' });
    expect(bd.rankedIds).toEqual({ cup_hold: ['wrist_curl_belt', 'riser_lift'] });
  });
  it('мусор отбрасывается, пусто → null', () => {
    expect(bridgeDoseFromPayload(null)).toBeNull();
    expect(bridgeDoseFromPayload({})).toBeNull();
    const bd = bridgeDoseFromPayload({
      armWeakCauses: { cup_hold: { cause: 'nope' }, side_mid: { cause: 'strength' } },
      armRankedIds: { cup_hold: ['a', 42, ''], side_mid: 'oops' },
    })!;
    expect(bd.causes).toEqual({ side_mid: 'strength' });
    expect(bd.rankedIds).toEqual({ cup_hold: ['a'] });
  });
  it('доза из моста применяется в план (сквозной)', () => {
    const bd = bridgeDoseFromPayload({
      armWeakCauses: { cup_hold: { cause: 'fatigue', confidence: 0.7, fix: 'x' } },
      armRankedIds: { cup_hold: ['wrist_curl_behind'] },
    })!;
    const r = injectArmCorrections(testPlan(), ['cup_hold'] as any, { weekIdxs: [0], ...bd });
    const ex = findInjected(r.plan, ARM_CORRECTIONS.cup_hold.exercises)!;
    expect(ex.exerciseId).toBe('wrist_curl_behind');
    expect(ex.sets).toBe(2);
  });
  it('legacy-алиас wrist читается инъекцией (а не 0 кг)', () => {
    const r = injectArmCorrections(testPlan(), ['cup_hold'] as any, {
      weekIdxs: [0],
      workMax: { wrist: 70 } as Record<string, number>,
    });
    const ex = findInjected(r.plan, ARM_CORRECTIONS.cup_hold.exercises)!;
    expect(ex.workSets[0].weight).toBeGreaterThan(0);
  });
  it('инъекция не возвращает упражнение, закрытое травмой', () => {
    const plan: any = testPlan();
    plan.inputSnapshot.injuries = [{ muscle: 'wrist_flexors', exclude: true }];
    const r = injectArmCorrections(plan, ['cup_hold'] as any, { weekIdxs: [0] });
    expect(r.injected).toBe(0);
    expect((r as any).skippedInjury).toBeGreaterThan(0);
  });
  it('side-инъекция режется до остатка недельного капа (≤6), не трогая базовые сеты', () => {
    const plan: any = testPlan();
    for (const sess of plan.weeks[0].sessions as any[])
      sess.exercises = sess.exercises.filter((e: any) => e.muscle !== 'side_pressure');
    const sess = plan.weeks[0].sessions[0];
    sess.exercises.push({
      muscle: 'side_pressure',
      name: 'Side base',
      role: 'primary',
      character: 'техника',
      sets: 5,
      repsRange: [8, 12],
      rir: 2,
      workSets: Array.from({ length: 5 }, () => ({ reps: 10, rir: 2, weight: 0 })),
    });
    const r = injectArmCorrections(plan, ['side_mid'] as any, { weekIdxs: [0] });
    const side = r.plan.weeks[0].sessions
      .flatMap((s: any) => s.exercises)
      .filter((e: any) => e.muscle === 'side_pressure');
    const total = side.reduce((a: number, e: any) => a + (Number(e.sets) || 0), 0);
    expect(total, r.notes.join(' | ')).toBeLessThanOrEqual(6);
  });
  it('side-инъекция per-exercise ≤3, когда в неделе нет базового side', () => {
    const plan: any = testPlan();
    for (const sess of plan.weeks[0].sessions as any[])
      sess.exercises = sess.exercises.filter((e: any) => e.muscle !== 'side_pressure');
    const r = injectArmCorrections(plan, ['side_mid'] as any, {
      weekIdxs: [0],
      targetSets: { side_mid: 5 } as any,
    });
    const added = r.plan.weeks[0].sessions
      .flatMap((s: any) => s.exercises)
      .filter((e: any) => e.muscle === 'side_pressure' && e.name !== 'Side base');
    expect(added.length).toBeGreaterThan(0);
    for (const e of added) expect(Number(e.sets), e.name).toBeLessThanOrEqual(3);
  });
  it('band-коррекция не получает кг (loadMode ≠ tool)', () => {
    const r = injectArmCorrections(testPlan(), ['rising_top'] as any, {
      weekIdxs: [0],
      rankedIds: { rising_top: ['finger_containment_band'] },
    });
    const injected = r.plan.weeks[0].sessions
      .flatMap((s: any) => s.exercises)
      .find((e: any) => e.exerciseId === 'finger_containment_band');
    expect(injected).toBeTruthy();
    expect(injected.loadMode).toBe('band');
    for (const ws of injected.workSets) expect(ws.weight).toBe(0);
  });
  it('частичная травма режет и объём инъекции', () => {
    const plan: any = testPlan();
    plan.inputSnapshot.injuries = [{ muscle: 'wrist_flexors', volumePct: 25 }];
    const r = injectArmCorrections(plan, ['cup_hold'] as any, {
      weekIdxs: [0],
      targetSets: { cup_hold: 4 } as any,
    });
    const injected = r.plan.weeks[0].sessions
      .flatMap((s: any) => s.exercises)
      .find((e: any) => String(e.provenanceSource || '').startsWith('arm-diagnostics:'));
    expect(injected, r.notes.join(' | ')).toBeTruthy();
    expect(Number(injected.sets)).toBe(1);
  });
});

describe('arm П.1 ранжир едет в план', () => {
  it('без rankedIds — первый из базы', () => {
    const r = injectArmCorrections(testPlan(), ['pron_open'] as any, { weekIdxs: [0] });
    expect(r.injected).toBeGreaterThan(0);
    expect(planExerciseIds(r.plan)).toContain(ARM_CORRECTIONS.pron_open.exercises[0]);
  });
  it('rankedIds первым — вставляется он, а не база', () => {
    const second = ARM_CORRECTIONS.pron_open.exercises[1];
    const r = injectArmCorrections(testPlan(), ['pron_open'] as any, {
      weekIdxs: [0],
      rankedIds: { pron_open: [second] },
    });
    expect(r.injected).toBeGreaterThan(0);
    expect(planExerciseIds(r.plan)).toContain(second);
  });
});

describe('arm доза по причине применяется в план', () => {
  it('без causes — база (3×, RIR базы)', () => {
    const r = injectArmCorrections(testPlan(), ['cup_hold'] as any, { weekIdxs: [0] });
    const ex = findInjected(r.plan, ARM_CORRECTIONS.cup_hold.exercises)!;
    expect(ex).toBeTruthy();
    expect(ex.sets).toBe(3);
    expect(ex.rir).toBe(2);
  });
  it('fatigue — меньше сетов, выше RIR, легче вес', () => {
    const base = injectArmCorrections(testPlan(), ['cup_hold'] as any, { weekIdxs: [0] });
    const tired = injectArmCorrections(testPlan(), ['cup_hold'] as any, {
      weekIdxs: [0],
      causes: { cup_hold: 'fatigue' },
    });
    const b = findInjected(base.plan, ARM_CORRECTIONS.cup_hold.exercises)!;
    const t = findInjected(tired.plan, ARM_CORRECTIONS.cup_hold.exercises)!;
    expect(t.sets).toBe(b.sets - 1);
    expect(t.rir).toBeGreaterThan(b.rir);
    expect(t.workSets[0].weight).toBeLessThan(b.workSets[0].weight);
    expect(String(t.comment)).toContain('доза:');
  });
  it('strength — 5×5, вес не ниже базы', () => {
    const r = injectArmCorrections(testPlan(), ['back_start'] as any, {
      weekIdxs: [0],
      causes: { back_start: 'strength' },
    });
    const ex = findInjected(r.plan, ARM_CORRECTIONS.back_start.exercises)!;
    expect(ex.sets).toBe(5);
    expect(ex.workSets[0].reps).toBe(5);
    expect(ex.rir).toBe(2);
  });
  it('симулятор с causes сходится с инъекцией по сетам', () => {
    const plan = testPlan();
    const sim = simulateArmInjection(plan, 'cup_hold', null, { causes: { cup_hold: 'fatigue' } })!;
    const r = injectArmCorrections(plan, ['cup_hold'] as any, { weekIdxs: [0], causes: { cup_hold: 'fatigue' } });
    expect(sim.addSets).toBe(2);
    const ex = findInjected(r.plan, ARM_CORRECTIONS.cup_hold.exercises)!;
    expect(ex.sets).toBe(sim.addSets);
  });
});

describe('arm P5 честный симулятор', () => {
  const basePlan = () => testPlan();
  it('на живом плане: не blocked, вес числом', () => {
    const d = simulateArmInjection(basePlan(), 'pron_open')!;
    expect(d.blocked).toBeNull();
    expect(Number.isFinite(d.estWeight)).toBe(true);
    expect(d.summary).toContain('покрытие');
  });
  it('душный бюджет → blocked честно', () => {
    const d = simulateArmInjection(basePlan(), 'pron_open', null, { budget: 1 })!;
    expect(d.blocked).toContain('budget');
    expect(d.summary).toContain('⊘');
  });
  it('без плана — деградация к покрытию', () => {
    const d = simulateArmInjection(null, 'cup_start')!;
    expect(d.blocked).toBeNull();
    expect(d.estWeight).toBeNull();
  });
  it('все сессии полные (8) → blocked честно', () => {
    const p: any = testPlan();
    let n = 0;
    for (const w of p.weeks || [])
      for (const s of w.sessions || []) {
        while ((s.exercises || []).length < 8)
          s.exercises.push({ exerciseId: `dummy_${n++}`, muscle: 'chest', sets: 1 });
      }
    const d = simulateArmInjection(p, 'pron_open', null, { budget: 500 })!;
    expect(d.blocked).toContain('переполнены');
  });
});

describe('arm P6 fixesPhase', () => {
  it('все 12 точек имеют непустые fixesPhase', () => {
    for (const [wp, info] of Object.entries(ARM_CORRECTIONS)) {
      expect(Array.isArray(info.fixesPhase) && info.fixesPhase!.length > 0, wp).toBe(true);
    }
  });
  it('pin чинится side_pin, setup — pron_open', () => {
    expect(ARM_CORRECTIONS.side_pin.fixesPhase).toContain('pin');
    expect(ARM_CORRECTIONS.pron_open.fixesPhase).toContain('setup');
  });
});
