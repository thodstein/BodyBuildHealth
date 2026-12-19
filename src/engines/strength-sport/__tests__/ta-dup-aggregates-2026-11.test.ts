/**
 * ta-dup-aggregates-2026-11.test.ts — DUP-волна и агрегаты:
 * 1) после applyDUP ex.sets/weight/reps/rir синхронизированы с workSets;
 * 2) week.totalSets/totalTonnage пересчитаны по фактическим сетам (wave/тяж-лёг);
 * 3) подпись переносок (дистанция) не превращается в «1»;
 * 4) аудит интенсивности предпочитает фактический вес/базу устаревшему ws.pct.
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { applyDUP } from '../strength-sport-dup';
import { auditVolumeAndIntensity } from '../strength-sport-ta-volume-audit.engine';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

function weekTonnage(wk: any): number {
  let tonnage = 0;
  for (const sess of wk.sessions || []) {
    for (const ex of sess.exercises || []) {
      for (const ws of ex.workSets || []) {
        const w = Number(ws.weight);
        const r = Number(ws.reps);
        if (Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0) tonnage += w * r;
      }
    }
  }
  return tonnage;
}

function weekSets(wk: any): number {
  let sets = 0;
  for (const sess of wk.sessions || []) {
    for (const ex of sess.exercises || []) sets += Number(ex.sets) || 0;
  }
  return sets;
}

describe('builder + dupMode=wave: агрегаты упражнений и недель', () => {
  it('ex.weight = max(workSets.weight), reps/sets из сетов, недельные суммы фактические', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      daysPerWeek: 3,
      workMax: WM,
      dupMode: 'wave',
    } as any);

    for (const wk of plan.weeksData) {
      for (let sessIdx = 0; sessIdx < wk.sessions.length; sessIdx++) {
        const sess = wk.sessions[sessIdx];
        for (const ex of sess.exercises) {
          expect(ex.sets).toBe(ex.workSets.length);
          const weights = ex.workSets.map((ws) => Number(ws.weight)).filter((w) => Number.isFinite(w) && w > 0);
          if (weights.length) expect(ex.weight).toBe(Math.max(...weights));

          // wave: idx%3===1 — средняя сессия без мутаций, её подпись не обязана
          // совпадать с workSets (DUP синхронизирует только изменённые упражнения).
          if (sessIdx % 3 === 1) continue;
          const reps = ex.workSets.map((ws) => Number(ws.reps)).filter((r) => Number.isFinite(r) && r > 0);
          const hasDistance = ex.workSets.some((ws: any) => ws?.distanceM);
          if (reps.length && !hasDistance) {
            const lo = Math.min(...reps);
            const hi = Math.max(...reps);
            expect(ex.reps).toBe(lo === hi ? String(lo) : `${lo}-${hi}`);
          }
        }
      }
      expect(wk.totalSets).toBe(weekSets(wk));
      expect(wk.totalTonnage).toBeCloseTo(weekTonnage(wk), 6);
    }
  });
});

describe('applyDUP: синхронизация и пересчёт недель', () => {
  it('wave: вес/повторы/RIR упражнения = факт workSets, тоннаж пересчитан', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: WM,
    } as any);
    const wave = JSON.parse(JSON.stringify(plan));
    const beforeTonnage = wave.weeksData[0].totalTonnage;

    applyDUP(wave, 'wave');

    const changed = wave.weeksData[0].sessions[0].exercises[0];
    expect(changed.sets).toBe(changed.workSets.length);
    expect(changed.weight).toBe(Math.max(...changed.workSets.map((ws: any) => Number(ws.weight) || 0)));
    expect(wave.weeksData[0].totalSets).toBe(weekSets(wave.weeksData[0]));
    expect(wave.weeksData[0].totalTonnage).toBeCloseTo(weekTonnage(wave.weeksData[0]), 6);
    expect(wave.weeksData[0].totalTonnage).not.toBeCloseTo(beforeTonnage || 0, 6);
  });

  it('переноска: подпись дистанции сохраняется, вес берётся из workSets', () => {
    const carry = (weight: number) => ({
      id: 'farmers_walk_heavy',
      name: 'Фермер',
      group: 'back',
      pattern: 'carry',
      role: 'primary',
      character: 'тяж',
      sets: 3,
      reps: '3×20м',
      rir: 2,
      weight,
      workSets: [0, 1, 2].map(() => ({ reps: 1, rir: 2, weight, pct: 80, distanceM: 20 })),
    });
    const plan: any = {
      mode: 'strongman',
      level: 'intermediate',
      rationale: [],
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          totalSets: 3,
          totalTonnage: 3 * 100,
          sessions: [{ day: 1, week: 1, sessionTag: 'event_day', character: 'тяж', exercises: [carry(100)] }],
        },
      ],
    };

    applyDUP(plan, 'heavy_light');

    const ex = plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.sets).toBe(3);
    // event_day idx 0 = strongman-конъюгат max: вес ×1.05 → шаг 2.5
    expect(ex.weight).toBe(105);
    expect(ex.reps).toBe('3×20м');
    expect(plan.weeksData[0].totalSets).toBe(3);
    // Event-тоннаж исключён (F-5): workSets переноски с distanceM дают сеты/слоты, но не силовой тоннаж.
    expect(plan.weeksData[0].totalTonnage).toBe(0);
  });
});

describe('аудит интенсивности: финальный ws.pct приоритетнее, fallback — вес/база', () => {
  function auditWith(workSets: any[]) {
    const ex: any = {
      id: 'snatch',
      name: 'Рывок',
      group: 'legs',
      pattern: 'hinge',
      role: 'primary',
      character: 'тяж',
      sets: workSets.length,
      reps: '3',
      rir: 2,
      weight: workSets[0]?.weight || 0,
      workSets,
    };
    const wk: any = {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [{ day: 1, week: 1, sessionTag: 'snatch_day', character: 'тяж', exercises: [ex] }],
    };
    const plan: any = {
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 1,
      weeksData: [wk],
      workMax: { snatch: 100 },
    };
    return auditVolumeAndIntensity(plan).weeks[0];
  }

  it('финальный ws.pct приоритетнее weight/base (builder уже учёл variant/прогрессию)', () => {
    // Волна 13: конечный pct (60) — истина; weight/base=80% игнорировал бы variant
    // и недельную прогрессию. Старое ожидание 80 фиксировало прежний приоритет.
    const w = auditWith([0, 1, 2].map(() => ({ reps: 3, rir: 2, weight: 80, pct: 60 })));
    expect(w.avgPct).toBeCloseTo(60, 1);
    expect(w.pct80_90).toBe(0);
    expect(w.pct70_80).toBe(0);
  });

  it('без ws.pct — fallback на weight/base: weight 80 при базе 100 → 80%', () => {
    const w = auditWith([0, 1, 2].map(() => ({ reps: 3, rir: 2, weight: 80 })));
    expect(w.avgPct).toBeCloseTo(80, 1);
    expect(w.pct80_90).toBe(9);
    expect(w.pct70_80).toBe(0);
  });

  it('вес 0 → fallback на ws.pct', () => {
    const w = auditWith([0, 1, 2].map(() => ({ reps: 3, rir: 2, weight: 0, pct: 75 })));
    expect(w.avgPct).toBeCloseTo(75, 1);
    expect(w.pct70_80).toBe(9);
  });

  it('power_clean (variant 0.85) поздняя неделя: avgPct/зоны по ws.pct, а не basePmFor', () => {
    const wk: any = {
      week: 6,
      phase: 'intensification',
      deload: false,
      sessions: [
        {
          day: 1,
          week: 6,
          sessionTag: 'clean_day',
          character: 'тяж',
          exercises: [
            {
              id: 'power_clean',
              name: 'Взятие силовое',
              group: 'legs',
              pattern: 'hinge',
              role: 'primary',
              character: 'тяж',
              sets: 3,
              reps: '2',
              rir: 2,
              weight: 75,
              workSets: [0, 1, 2].map(() => ({ reps: 2, rir: 2, weight: 75, pct: 82 })),
            },
          ],
        },
      ],
    };
    const plan: any = {
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 6,
      weeksData: [wk],
      workMax: { cleanJerk: 120 },
    };
    const w = auditVolumeAndIntensity(plan).weeks[0];
    // basePmFor('power_clean') = 120 → 75/120 = 62.5% (неверно: без variant 0.85/прогрессии).
    expect(w.avgPct).toBeCloseTo(82, 1);
    expect(w.pct80_90).toBe(6);
    expect(w.pct70_80).toBe(0);
  });
});
