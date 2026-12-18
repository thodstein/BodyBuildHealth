import { describe, it, expect } from 'vitest';
import { injectSMWeakPoints, injectSMWeakPointsPreferred } from '../strength-sport-sm-injection.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { auditVolumeAndIntensity } from '../strength-sport-ta-volume-audit.engine';
import { auditInol } from '../strength-sport-ta-inol.engine';

const WM = {
  yokeWalk: 300,
  farmersWalk: 140,
  atlasStone: 120,
  logPress: 100,
  backSquat: 160,
  deadlift: 200,
  overheadPress: 70,
};

function fakePlan() {
  return {
    level: 'intermediate',
    rationale: [],
    workMax: WM,
    weeksData: [{ deload: false, totalSets: 0, sessions: [{ sessionTag: 'event_day', exercises: [] }] }],
  } as any;
}

function fakePlan3() {
  const wk = (deload: boolean) => ({ deload, totalSets: 0, sessions: [{ sessionTag: 'event_day', exercises: [] }] });
  return { level: 'intermediate', rationale: [], workMax: WM, weeksData: [wk(false), wk(true), wk(false)] } as any;
}

describe('sm-injection-preferred (C3, паритет TA-C8)', () => {
  it('⭐ вставляется честно: библиотечное id + доза карточки', () => {
    const r = injectSMWeakPoints(fakePlan(), ['stone_off_floor'] as any, {
      workMax: WM,
      preferredCorr: { stone_off_floor: 'sm_stone_off_floor_tech' },
      protocols: { stone_off_floor: { sets: 4, reps: 3, pct: 65 } },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('deadlift');
    expect(ex.sets).toBe(4);
    expect(ex.name).toContain('High-hips');
    expect(r.notes[0]).toContain('⭐');
    expect(r.notes[0]).toContain('4×3 @65%');
  });
  it('⭐ без protocols — канон записи', () => {
    const r = injectSMWeakPoints(fakePlan(), ['yoke_walk'] as any, {
      workMax: WM,
      preferredCorr: { yoke_walk: 'sm_yoke_walk_tech' },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('yoke_walk');
    expect(r.notes[0]).toContain('⭐');
  });
  it('чужой ⭐ → legacy fallback без звезды', () => {
    const r = injectSMWeakPoints(fakePlan(), ['stone_off_floor'] as any, {
      workMax: WM,
      preferredCorr: { stone_off_floor: 'sm_yoke_walk_tech' },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('deficit_pull');
    expect(r.notes[0]).not.toContain('⭐');
  });
  it('без ⭐ — legacy-форма (yoke_walk → sandbag_carry 3×20м)', () => {
    const r = injectSMWeakPoints(fakePlan(), ['yoke_walk'] as any, { workMax: WM });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('sandbag_carry');
    expect(ex.sets).toBe(3);
    expect(ex.reps).toBe('20м');
    expect(r.notes[0]).not.toContain('⭐');
  });
  it('D1: без ⭐ доза protocols чтится (паритет TA) — упражнение legacy-дефолт', () => {
    const r = injectSMWeakPoints(fakePlan(), ['yoke_walk'] as any, {
      workMax: WM,
      protocols: { yoke_walk: { sets: 4, reps: 4, pct: 80 } },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('sandbag_carry');
    expect(ex.sets).toBe(4);
    expect(r.notes[0]).toContain('4×4 @80%');
    expect(r.notes[0]).not.toContain('⭐');
  });
  it('D1: мусор в protocols — тихо, канон bio (без падений)', () => {
    const r = injectSMWeakPoints(fakePlan(), ['yoke_walk'] as any, {
      workMax: WM,
      protocols: { yoke_walk: { sets: 0, reps: 0, pct: 0 } } as any,
    });
    expect(r.injected).toBe(1);
    expect(r.plan.weeksData[0].sessions[0].exercises[0].sets).toBe(3);
  });
  it('Preferred-обёртка больше не заглушка: вставляет ⭐', () => {
    const r = injectSMWeakPointsPreferred(fakePlan(), ['farmers_grip'] as any, {
      workMax: WM,
      preferredCorr: { farmers_grip: 'sm_farmers_grip_strength' },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.id).toBe('hammer_curl');
    expect(r.notes.some((n) => n.includes('выбери вручную'))).toBe(false);
  });
  it('C5: weekIdxs — вставка в недели 1 и 3, делод скипается', () => {
    const r = injectSMWeakPoints(fakePlan3(), ['yoke_walk'] as any, { workMax: WM, weekIdxs: [0, 1, 2] });
    expect(r.injected).toBe(2);
    expect(r.plan.weeksData[0].sessions[0].exercises.some((e: any) => e.id === 'sandbag_carry')).toBe(true);
    expect(r.plan.weeksData[1].sessions[0].exercises.length).toBe(0);
    expect(r.plan.weeksData[2].sessions[0].exercises.some((e: any) => e.id === 'sandbag_carry')).toBe(true);
    expect(r.notes.some((n) => n.includes('делод'))).toBe(true);
  });
  it('C5: дефолт без weekIdxs — только нед 1 (байт-совместимо)', () => {
    const r = injectSMWeakPoints(fakePlan3(), ['yoke_walk'] as any, { workMax: WM });
    expect(r.injected).toBe(1);
    expect(r.plan.weeksData[2].sessions[0].exercises.length).toBe(0);
  });
  it('C5: unilateralBoost +1 сет слабой стороне с пометкой', () => {
    const r = injectSMWeakPoints(fakePlan(), ['farmers_grip'] as any, {
      workMax: WM,
      preferredCorr: { farmers_grip: 'sm_farmers_grip_strength' },
      unilateralBoost: { farmers_grip: 'right' },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.sets).toBe(5);
    expect(r.notes[0]).toContain('справа');
  });
  it('C5: мусорный unilateral игнится', () => {
    const r = injectSMWeakPoints(fakePlan(), ['farmers_grip'] as any, {
      workMax: WM,
      unilateralBoost: { farmers_grip: 'middle' },
    });
    const ex = r.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.sets).toBe(3);
    expect(r.notes[0]).not.toContain('слаб');
  });
  it('дедуп и бюджет целы со ⭐', () => {
    const p = fakePlan();
    const r1 = injectSMWeakPoints(p, ['stone_off_floor'] as any, {
      workMax: WM,
      preferredCorr: { stone_off_floor: 'sm_stone_off_floor_tech' },
    });
    expect(r1.injected).toBe(1);
    const r2 = injectSMWeakPoints(r1.plan, ['stone_off_floor'] as any, {
      workMax: WM,
      preferredCorr: { stone_off_floor: 'sm_stone_off_floor_tech' },
    });
    expect(r2.injected).toBe(0);
    expect(r2.skippedDup).toBe(1);
  });
  it('C6: targetSetsByWeek перекрывает дозу карточки понедельно', () => {
    const r = injectSMWeakPoints(fakePlan3(), ['yoke_walk'] as any, {
      workMax: WM,
      weekIdxs: [0, 2],
      targetSetsByWeek: { 0: { yoke_walk: 5 }, 2: { yoke_walk: 2 } },
    });
    expect(r.injected).toBe(2);
    const w0 = r.plan.weeksData[0].sessions[0].exercises.find((e: any) => e.id === 'sandbag_carry');
    const w2 = r.plan.weeksData[2].sessions[0].exercises.find((e: any) => e.id === 'sandbag_carry');
    expect(w0!.sets).toBe(5);
    expect(w2!.sets).toBe(2);
    expect(r.notes.some((n) => n.includes('(нед 3)'))).toBe(true);
  });
  it('C6: вне волны — доза карточки (fallback)', () => {
    const r = injectSMWeakPoints(fakePlan3(), ['yoke_walk'] as any, {
      workMax: WM,
      weekIdxs: [0, 2],
      targetSetsByWeek: { 0: { yoke_walk: 5 } },
    });
    const w2 = r.plan.weeksData[2].sessions[0].exercises.find((e: any) => e.id === 'sandbag_carry');
    expect(w2!.sets).toBe(3);
  });
  it('C6: мусорные сеты клампятся 1..10', () => {
    const r = injectSMWeakPoints(fakePlan(), ['yoke_walk'] as any, {
      workMax: WM,
      targetSetsByWeek: { 0: { yoke_walk: 99 } },
    });
    const ex = r.plan.weeksData[0].sessions[0].exercises.find((e: any) => e.id === 'sandbag_carry');
    expect(ex!.sets).toBe(10);
  });

  it('Волна 13: ss-sm-531-4 + farmers_grip — чужие pct (tmFactor) не меняются, plate_pinch pct=60, аудит/INOL согласованы', () => {
    const plan = buildSSCyclePlan('ss-sm-531-4', {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: {
        deadlift: 220,
        backSquat: 180,
        overheadPress: 80,
        logPress: 90,
        yokeWalk: 300,
        farmersWalk: 120,
        atlasStone: 120,
      },
      equipment: ['barbell', 'other'],
      startDate: '2027-01-04',
      bodyweight: 95,
      sex: 'male',
    } as any);
    const beforePcts = plan.weeksData.map((wk: any) =>
      wk.sessions.map((s: any) => s.exercises.map((e: any) => (e.workSets || []).map((ws: any) => ws.pct))),
    );
    const r = injectSMWeakPoints(plan, ['farmers_grip'] as any, {});
    expect(r.injected).toBeGreaterThan(0);
    // Существующие упражнения (faithful tmFactor=0.9) сохраняют свои pct.
    for (let wi = 0; wi < plan.weeksData.length; wi++) {
      for (let si = 0; si < plan.weeksData[wi].sessions.length; si++) {
        const oldEx = plan.weeksData[wi].sessions[si].exercises;
        const newEx = r.plan.weeksData[wi].sessions[si].exercises;
        for (let ei = 0; ei < oldEx.length; ei++) {
          expect(newEx[ei].id).toBe(oldEx[ei].id);
          expect(newEx[ei].workSets.map((ws: any) => ws.pct)).toEqual(oldEx[ei].workSets.map((ws: any) => ws.pct));
        }
      }
    }
    const added = r.plan.weeksData[0].sessions
      .flatMap((s: any) => s.exercises)
      .find((e: any) => e.id === 'plate_pinch');
    expect(added).toBeTruthy();
    expect(added.workSets[0].pct).toBe(60); // SM_BIOMECH.farmers_grip.intensityPct 0.60 (не ~8%)
    expect(added.workSets[0].pct).toBeGreaterThan(50);
    expect(r.plan.volumeAudit).toEqual(auditVolumeAndIntensity(r.plan));
    expect(r.plan.inolAudit).toEqual(auditInol({ weeksData: r.plan.weeksData }));
  });
});
