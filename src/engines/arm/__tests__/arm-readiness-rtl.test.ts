/**
 * arm-readiness-rtl.test.ts — wave 3: жёлтая готовность (opt-in практика
 * авторегуляции), возврат к нагрузке (caps), годовой форвард и labWarnings.
 * Все числа — практика/эвристика (arm-diary-autoreg 0.85/RIR+1; профиль
 * resolveArmReturnToLoad), не медицинские нормы.
 */
import { describe, expect, it } from 'vitest';
import { buildArmPlan, applyArmReturnToLoadCapsToPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { buildArmBlock } from '../arm-annual';
import { ARM_MUSCLES, type ArmPlan, type ArmReturnToLoadApply } from '../arm-types';

const BASE = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'toproll',
  weeks: 8,
  workMax: { wrist_flexors: 80, grip_support: 80, pronators: 60 },
} as const;

function flatWeek(plan: ArmPlan, weekNo: number) {
  const wk = plan.weeks.find((w) => w.week === weekNo);
  return (wk?.sessions || []).flatMap((s) => s.exercises || []);
}

function weekTotalSets(plan: ArmPlan, weekNo: number): number {
  return flatWeek(plan, weekNo).reduce((a, e) => a + (Number(e.sets) || 0), 0);
}

function yellowPlan(extra: Record<string, unknown> = {}) {
  return buildArmPlan({ ...BASE, readinessStatus: 'yellow', ...extra } as any);
}

describe('readinessAutoApply: жёлтая готовность — практика авторегуляции', () => {
  it('yellow + readinessAutoApply: агрегатный срез недели 1 до цели ×0.85, RIR+1, фактическая метадата', () => {
    const plain = yellowPlan();
    const applied = yellowPlan({ readinessAutoApply: true });

    expect(plain.readinessAdjustment).toBeUndefined();
    const plainTotal = weekTotalSets(plain, 1);
    const appTotal = weekTotalSets(applied, 1);
    expect(appTotal).toBeLessThan(plainTotal);
    const actual = Math.round((appTotal / plainTotal) * 100) / 100;
    expect(applied.readinessAdjustment).toEqual({
      status: 'yellow',
      volumeMult: actual,
      rirShift: 1,
      applied: true,
    });
    // Цель ×0.85 с округлением по сетам: фактический множитель около 0.85.
    expect(actual).toBeLessThan(1);

    const plainEx = flatWeek(plain, 1);
    const appEx = flatWeek(applied, 1);
    expect(appEx.length).toBe(plainEx.length);

    // sets === workSets.length, ≥1 сет, хотя бы одно упражнение урезано.
    let reducedExercises = 0;
    for (let i = 0; i < appEx.length; i++) {
      const a = appEx[i];
      const p = plainEx[i];
      expect(a.sets, `${a.muscle}: sets===workSets`).toBe(a.workSets.length);
      expect(a.sets).toBeGreaterThanOrEqual(1);
      expect(a.sets).toBeLessThanOrEqual(p.sets);
      if (a.sets < p.sets) reducedExercises++;
    }
    expect(reducedExercises).toBeGreaterThan(0);

    // RIR недели 1 поднят на +1 (кап 5) в exercise и workSets (оставшиеся сеты — первые).
    for (let i = 0; i < plainEx.length; i++) {
      const p = plainEx[i];
      const a = appEx[i];
      expect(a.exerciseId).toBe(p.exerciseId);
      expect(a.muscle).toBe(p.muscle);
      expect(a.rir).toBe(Math.min(5, p.rir + 1));
      for (let j = 0; j < a.workSets.length; j++) {
        const ws = a.workSets[j];
        const old = p.workSets[j] || p.workSets[p.workSets.length - 1];
        expect(ws.rir).toBe(Math.min(5, old.rir + 1));
      }
    }

    // Неделя 2+ не тронута (настройка только для недели 1).
    for (const w of [2, 3, 5]) {
      expect(weekTotalSets(applied, w), `неделя ${w}`).toBe(weekTotalSets(plain, w));
      expect(
        JSON.stringify(flatWeek(applied, w).map((e) => [e.exerciseId, e.sets, e.rir, e.workSets.map((x) => x.rir)])),
      ).toBe(
        JSON.stringify(flatWeek(plain, w).map((e) => [e.exerciseId, e.sets, e.rir, e.workSets.map((x) => x.rir)])),
      );
    }

    const line = applied.rationale.find((l) => l.includes('Готовность жёлтая: неделя 1 — объём ×'));
    expect(line).toBeTruthy();
    expect(line).toContain(`объём ×${actual} (цель 0.85, округление по сетам)`);
    expect(line).toContain('RIR+1 (практика авторегуляции, не мед. норма)');
  });

  it('после finalizeArmPlan неделя 1 тоже меньше, неделя 2 равна (build + finalize)', () => {
    const plainFinal = finalizeArmPlan(yellowPlan(), { level: 'intermediate' });
    const appliedFinal = finalizeArmPlan(yellowPlan({ readinessAutoApply: true }), { level: 'intermediate' });
    expect(weekTotalSets(appliedFinal, 1)).toBeLessThan(weekTotalSets(plainFinal, 1));
    expect(weekTotalSets(appliedFinal, 2)).toBe(weekTotalSets(plainFinal, 2));
    expect(appliedFinal.readinessAdjustment?.applied).toBe(true);
    expect(appliedFinal.readinessAdjustment?.volumeMult).toBeLessThan(1);
    expect(appliedFinal.rationale.some((l) => l.includes('цель 0.85, округление по сетам'))).toBe(true);
  });

  it('все упражнения недели 1 по 1 сету → applied:false, volumeMult 1, без изменений и RIR', () => {
    // volumePct 1% для всех ARM-мышц даёт ровно 1 сет на упражнение в билдере.
    const injuries = ARM_MUSCLES.map((muscle) => ({ muscle, volumePct: 1 }));
    const plain = buildArmPlan({ ...BASE, injuries } as any);
    const yellow = buildArmPlan({ ...BASE, injuries, readinessStatus: 'yellow', readinessAutoApply: true } as any);
    expect(flatWeek(plain, 1).length).toBeGreaterThan(0);
    expect(flatWeek(plain, 1).every((ex) => ex.workSets.length === 1 && ex.sets === 1)).toBe(true);
    expect(yellow.readinessAdjustment).toEqual({
      status: 'yellow',
      volumeMult: 1,
      rirShift: 1,
      applied: false,
    });
    expect(JSON.stringify(flatWeek(yellow, 1))).toBe(JSON.stringify(flatWeek(plain, 1)));
    expect(weekTotalSets(yellow, 1)).toBe(weekTotalSets(plain, 1));
    expect(yellow.rationale.some((l) => l.includes('все упражнения по 1 сету, объём не снизить'))).toBe(true);
    expect(yellow.rationale.some((l) => l.includes('объём ×'))).toBe(false);
  });

  it('yellow без флага readinessAutoApply — поведение и метадата не меняются', () => {
    const noStatus = buildArmPlan({ ...BASE } as any);
    const plain = yellowPlan();
    expect(plain.readinessAdjustment).toBeUndefined();
    expect(weekTotalSets(plain, 1)).toBe(weekTotalSets(noStatus, 1));
    expect(JSON.stringify(flatWeek(plain, 1).map((e) => [e.exerciseId, e.sets, e.rir]))).toBe(
      JSON.stringify(flatWeek(noStatus, 1).map((e) => [e.exerciseId, e.sets, e.rir])),
    );
    expect(plain.rationale.some((l) => /Готовность жёлтая/.test(l))).toBe(false);

    // Явный false — тоже без изменений.
    const off = yellowPlan({ readinessAutoApply: false });
    expect(off.readinessAdjustment).toBeUndefined();
    expect(weekTotalSets(off, 1)).toBe(weekTotalSets(noStatus, 1));
  });

  it('red сохраняет прежний делод недели 1 и не получает yellow-метадату', () => {
    const red = buildArmPlan({ ...BASE, readinessStatus: 'red', readinessAutoApply: true } as any);
    expect(red.weeks[0].phase).toBe('deload');
    expect(red.weeks[0].deload).toBe(true);
    expect(red.readinessAdjustment).toBeUndefined();
    expect(red.rationale.some((l) => l.includes('🩺 Готовность красная: первая неделя — разгрузка (60%, RIR+2)'))).toBe(
      true,
    );
    expect(red.rationale.some((l) => /Готовность жёлтая/.test(l))).toBe(false);
  });

  it('если неделя 1 уже делод (чек-ин-боль) — applied:false без изменения объёма', () => {
    const checkins = [
      { id: 'c1', week: 1, dateIso: '2026-09-01', elbowPain010: 5 },
      { id: 'c2', week: 2, dateIso: '2026-09-08', elbowPain010: 5 },
    ];
    const skipped = yellowPlan({ readinessAutoApply: true, checkins });
    expect(skipped.weeks[0].phase).toBe('deload');
    expect(skipped.readinessAdjustment).toEqual({
      status: 'yellow',
      volumeMult: 0.85,
      rirShift: 1,
      applied: false,
    });
    const control = yellowPlan({ checkins });
    expect(weekTotalSets(skipped, 1)).toBe(weekTotalSets(control, 1));
    expect(skipped.rationale.some((l) => l.includes('авторегуляция не применена'))).toBe(true);
  });
});

describe('returnToLoad: верхние границы веса/RIR/холда (практика/эвристика)', () => {
  const RTL: ArmReturnToLoadApply = {
    phase: 'isometric',
    allowed: true,
    maxLoadPct: 25,
    minRir: 3,
    maxHoldSeconds: 20,
  };

  it('isometric 25%: вес ≤ floor_to_0.5(80×25%)=20 кг, RIR ≥3, холд ≤20с, метадата/rationale', () => {
    const plan = buildArmPlan({ ...BASE, returnToLoad: RTL } as any);
    expect(plan.returnToLoadApplied).toEqual({ ...RTL, applied: true });

    const wristEx = plan.weeks
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .filter((e) => e.muscle === 'wrist_flexors');
    expect(wristEx.length).toBeGreaterThan(0);
    // Контроль невхолостую: без возврата вес был >20 (≈65.5).
    const plain = buildArmPlan({ ...BASE } as any);
    const plainMax = Math.max(
      ...plain.weeks
        .flatMap((w) => w.sessions)
        .flatMap((s) => s.exercises)
        .filter((e) => e.muscle === 'wrist_flexors')
        .flatMap((e) => e.workSets.map((ws) => ws.weight)),
    );
    expect(plainMax).toBeGreaterThan(20);

    for (const ex of wristEx) {
      for (const ws of ex.workSets) expect(ws.weight).toBeLessThanOrEqual(20);
      expect(ex.rir).toBeGreaterThanOrEqual(3);
      for (const ws of ex.workSets) expect(ws.rir).toBeGreaterThanOrEqual(3);
    }
    for (const wk of plan.weeks) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (Number.isFinite(Number(ex.holdSeconds))) expect(Number(ex.holdSeconds)).toBeLessThanOrEqual(20);
          for (const ws of ex.workSets) {
            if (Number.isFinite(Number(ws.holdSeconds)) && ws.holdSeconds != null) {
              expect(Number(ws.holdSeconds)).toBeLessThanOrEqual(20);
            }
            if (ws.rir != null && Number.isFinite(Number(ws.rir))) expect(Number(ws.rir)).toBeGreaterThanOrEqual(3);
          }
        }
      }
    }
    // sets/workSets не сломаны cap-проходом.
    for (const ex of plan.weeks.flatMap((w) => w.sessions).flatMap((s) => s.exercises)) {
      expect(ex.sets).toBe(ex.workSets.length);
    }
    expect(
      plan.rationale.some((l) =>
        l.includes('Возврат к нагрузке (isometric): вес ≤ 25% workMax, RIR ≥ 3, холд ≤ 20с (практика/эвристика)'),
      ),
    ).toBe(true);
    expect(plan.rationale.some((l) => /фаза hold/.test(l))).toBe(false);
  });

  it('phase hold (0%, allowed:false): все веса 0, RIR ≥4, холд 0, фраза про hold', () => {
    const hold: ArmReturnToLoadApply = {
      phase: 'hold',
      allowed: false,
      maxLoadPct: 0,
      minRir: 4,
      maxHoldSeconds: 0,
    };
    const plan = buildArmPlan({ ...BASE, returnToLoad: hold } as any);
    expect(plan.returnToLoadApplied).toEqual({ ...hold, applied: true });
    for (const ex of plan.weeks.flatMap((w) => w.sessions).flatMap((s) => s.exercises)) {
      expect(ex.sets).toBe(ex.workSets.length);
      for (const ws of ex.workSets) {
        expect(ws.weight).toBe(0);
        expect(ws.rir).toBeGreaterThanOrEqual(4);
        if (ws.holdSeconds != null) expect(ws.holdSeconds).toBe(0);
      }
      expect(ex.rir).toBeGreaterThanOrEqual(4);
      if (ex.holdSeconds != null) expect(ex.holdSeconds).toBe(0);
    }
    const line = plan.rationale.find((l) => l.includes('Возврат к нагрузке (hold)'));
    expect(line).toBeTruthy();
    expect(line).toContain('вес ≤ 0% workMax');
    expect(line).toContain('не медицинское назначение');
    expect(line).toContain('при острой боли стоп/врач');
  });

  it('без returnToLoad веса/RIR не меняются; phase load 100% — тождественный no-op', () => {
    const plain = buildArmPlan({ ...BASE } as any);
    expect(plain.returnToLoadApplied).toBeUndefined();
    expect(plain.rationale.some((l) => /Возврат к нагрузке/.test(l))).toBe(false);
    const plainWristMax = Math.max(
      ...plain.weeks
        .flatMap((w) => w.sessions)
        .flatMap((s) => s.exercises)
        .filter((e) => e.muscle === 'wrist_flexors')
        .flatMap((e) => e.workSets.map((ws) => ws.weight)),
    );
    expect(plainWristMax).toBeGreaterThan(20);

    const noop: ArmReturnToLoadApply = {
      phase: 'load',
      allowed: true,
      maxLoadPct: 100,
      minRir: 0,
      maxHoldSeconds: 600,
    };
    const load = buildArmPlan({ ...BASE, returnToLoad: noop } as any);
    expect(JSON.stringify(load.weeks)).toBe(JSON.stringify(plain.weeks));
    expect(load.returnToLoadApplied).toEqual({ ...noop, applied: true });
    expect(load.rationale.some((l) => l.includes('Возврат к нагрузке (load): вес ≤ 100% workMax'))).toBe(true);
  });

  it('кап холда реально режет holdSeconds > maxHoldSeconds (например 10→5)', () => {
    const rt: ArmReturnToLoadApply = {
      phase: 'build',
      allowed: true,
      maxLoadPct: 60,
      minRir: 2,
      maxHoldSeconds: 5,
    };
    const plan = buildArmPlan({
      ...BASE,
      returnToLoad: rt,
      workMax: { ...BASE.workMax, grip_support: 80, wrist_flexors: 80 },
    } as any);
    let sawHold = 0;
    for (const ex of plan.weeks.flatMap((w) => w.sessions).flatMap((s) => s.exercises)) {
      if (ex.holdSeconds != null) {
        sawHold++;
        expect(Number(ex.holdSeconds)).toBeLessThanOrEqual(5);
      }
      for (const ws of ex.workSets) {
        if (ws.holdSeconds != null) {
          sawHold++;
          expect(Number(ws.holdSeconds)).toBeLessThanOrEqual(5);
        }
      }
      if (ex.muscle === 'wrist_flexors') {
        for (const ws of ex.workSets) expect(ws.weight).toBeLessThanOrEqual(48); // floor_to_0.5(80×60%)=48
      }
    }
    expect(sawHold).toBeGreaterThan(0);
  });

  it('finalizeArmPlan не нарушает caps возврата (добавленные упражнения/холды тоже под потолком)', () => {
    const hold: ArmReturnToLoadApply = {
      phase: 'hold',
      allowed: false,
      maxLoadPct: 0,
      minRir: 4,
      maxHoldSeconds: 0,
    };
    const plan = finalizeArmPlan(buildArmPlan({ ...BASE, returnToLoad: hold } as any), { level: 'intermediate' });
    expect(plan.returnToLoadApplied).toEqual({ ...hold, applied: true });
    for (const ex of plan.weeks.flatMap((w) => w.sessions).flatMap((s) => s.exercises)) {
      expect(ex.rir).toBeGreaterThanOrEqual(4);
      if (ex.holdSeconds != null) expect(ex.holdSeconds).toBe(0);
      for (const ws of ex.workSets) {
        expect(ws.weight).toBe(0);
        expect(ws.rir).toBeGreaterThanOrEqual(4);
        if (ws.holdSeconds != null) expect(ws.holdSeconds).toBe(0);
      }
    }
  });

  it('applyArmReturnToLoadCapsToPlan: пост-инъекция тяжёлого сета/холда обрезается, повторный вызов идемпотентен', () => {
    const rt: ArmReturnToLoadApply = {
      phase: 'isometric',
      allowed: true,
      maxLoadPct: 25,
      minRir: 3,
      maxHoldSeconds: 20,
    };
    const plan = buildArmPlan({ ...BASE, returnToLoad: rt } as any);
    const target = flatWeek(plan, 1).find((ex) => ex.muscle === 'wrist_flexors');
    expect(target).toBeTruthy();
    // Имитируем пост-финальную инъекцию UI-хаба: тяжёлый сет, низкий RIR, длинный холд.
    target!.workSets.push({ reps: 5, rir: 0, weight: 120, holdSeconds: 99, technique: 'isometric' });
    target!.sets = target!.workSets.length;
    target!.rir = 0;
    target!.holdSeconds = 99;
    target!.warmupSets = [{ load: 90, reps: 5 }];
    const rationaleCount = plan.rationale.length;

    applyArmReturnToLoadCapsToPlan(plan, rt);

    expect(plan.returnToLoadApplied).toEqual({ ...rt, applied: true });
    expect(target!.rir).toBeGreaterThanOrEqual(3);
    for (const ws of target!.workSets) {
      expect(ws.weight).toBeLessThanOrEqual(20);
      expect(ws.rir).toBeGreaterThanOrEqual(3);
      if (ws.holdSeconds != null) expect(ws.holdSeconds).toBeLessThanOrEqual(20);
    }
    expect(target!.holdSeconds!).toBeLessThanOrEqual(20);
    expect(target!.warmupSets![0].load).toBeLessThanOrEqual(20);
    // Rationale helper не дублирует.
    expect(plan.rationale.length).toBe(rationaleCount);

    // Повторный вызов идемпотентен.
    const snapshot = JSON.stringify(plan.weeks);
    applyArmReturnToLoadCapsToPlan(plan, rt);
    expect(JSON.stringify(plan.weeks)).toBe(snapshot);
    expect(plan.returnToLoadApplied).toEqual({ ...rt, applied: true });
  });
});

describe('arm-annual: форвард readinessAutoApply/returnToLoad/mevFloorZeroMuscles', () => {
  const RTL: ArmReturnToLoadApply = {
    phase: 'low_load',
    allowed: true,
    maxLoadPct: 40,
    minRir: 3,
    maxHoldSeconds: 30,
  };

  it('config доезжает до inputSnapshot и влияет на план', () => {
    const res = buildArmBlock({ blockKey: 'arm-wave3', weeks: 4, phase: 'base' }, {
      discipline: 'armwrestling',
      level: 'intermediate',
      technique: 'toproll',
      readinessStatus: 'yellow',
      readinessAutoApply: true,
      returnToLoad: RTL,
      mevFloorZeroMuscles: ['ulnar_deviators'],
    } as any);
    const plan = res.armPlan as ArmPlan;
    expect(plan).toBeTruthy();
    const snap = plan.inputSnapshot as any;
    expect(snap.readinessAutoApply).toBe(true);
    expect(snap.returnToLoad).toEqual(RTL);
    expect(snap.mevFloorZeroMuscles).toEqual(['ulnar_deviators']);
    expect(plan.readinessAdjustment).toMatchObject({
      status: 'yellow',
      rirShift: 1,
      applied: true,
    });
    expect(plan.readinessAdjustment!.volumeMult).toBeLessThan(1);
    expect(plan.returnToLoadApplied).toEqual({ ...RTL, applied: true });
  });

  it('opts — фолбэк, config важнее opts', () => {
    const optsRes = buildArmBlock(
      { blockKey: 'arm-wave3-opts', weeks: 4, phase: 'base' },
      { discipline: 'armwrestling', level: 'intermediate', technique: 'balanced' } as any,
      { readinessAutoApply: true, returnToLoad: RTL, mevFloorZeroMuscles: ['ulnar_deviators'] },
    );
    expect((optsRes.armPlan as any).inputSnapshot.readinessAutoApply).toBe(true);
    expect((optsRes.armPlan as any).inputSnapshot.returnToLoad).toEqual(RTL);
    expect((optsRes.armPlan as any).inputSnapshot.mevFloorZeroMuscles).toEqual(['ulnar_deviators']);

    const winRes = buildArmBlock(
      { blockKey: 'arm-wave3-win', weeks: 4, phase: 'base' },
      {
        discipline: 'armwrestling',
        level: 'intermediate',
        technique: 'balanced',
        readinessAutoApply: false,
        returnToLoad: { ...RTL, maxLoadPct: 25 } as any,
        mevFloorZeroMuscles: [],
      } as any,
      { readinessAutoApply: true, returnToLoad: RTL, mevFloorZeroMuscles: ['ulnar_deviators'] },
    );
    expect((winRes.armPlan as any).inputSnapshot.readinessAutoApply).toBe(false);
    expect((winRes.armPlan as any).inputSnapshot.returnToLoad.maxLoadPct).toBe(25);
    expect((winRes.armPlan as any).inputSnapshot.mevFloorZeroMuscles).toEqual([]);
  });
});
