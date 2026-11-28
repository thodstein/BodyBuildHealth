import { describe, it, expect } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { tableTimeSummary } from '../arm-table.engine';
import { buildArmDiagnosticsReport } from '../arm-diagnostics-hub.engine';
import { diagnoseArmWeakDetailed, diagnoseArmWeakPoint } from '../arm-weakpoint.engine';

/**
 * Аудит 2026-11: два остатка арм-планировщика.
 * 1) isTable: band ≠ стол (метрика «специфика стола», а не материал снаряда).
 * 2) ArmWeakTest: self-report thumb/ulnar + относительный Axle-vs-RT.
 */
describe('ArmWeakTest 2026-11: thumb / ulnar / axle', () => {
  it('thumbFails → thumb + pinch/hub, без числового порога', () => {
    const d = diagnoseArmWeakPoint({ weakTest: { thumbFails: true } });
    expect(d.weakMuscles).toContain('thumb');
    expect(d.weakPatterns).toContain('thumb');
    const p = d.priorities.find((x) => x.muscle === 'thumb');
    expect(p).toBeTruthy();
    expect(p!.exercises).toContain('plate_pinch_hold');
    expect(p!.exercises).toContain('hub_pinch');
  });

  it('thumbFails + rising-паттерн → ещё и risers', () => {
    const d = diagnoseArmWeakPoint({ weakTest: { thumbFails: true, risingFails: true } });
    expect(d.weakMuscles).toContain('thumb');
    expect(d.weakMuscles).toContain('risers');
  });

  it('ulnarFails → ulnar_deviators + wrist_flexors, паттерн cup', () => {
    const d = diagnoseArmWeakPoint({ weakTest: { ulnarFails: true } });
    expect(d.weakMuscles).toContain('ulnar_deviators');
    expect(d.weakMuscles).toContain('wrist_flexors');
    expect(d.weakPatterns).toContain('cup');
    const p = d.priorities.find((x) => x.muscle === 'ulnar_deviators');
    expect(p).toBeTruthy();
    expect(p!.exercises).toContain('wrist_curl_belt');
    expect(p!.exercises).toContain('riser_lift');
  });

  it('Axle ниже RT → back/support-приоритет с относительной строкой', () => {
    const low = diagnoseArmWeakPoint({ weakTest: { gripAxleMaxKg: 60, gripSupportMaxKg: 100 } });
    const p = low.priorities.find((x) => x.muscle === 'back_pressure' || x.muscle === 'grip_support');
    expect(p).toBeTruthy();
    expect(p!.reason).toContain('Axle');
    expect(p!.reason).toContain('RT');
    expect(p!.reason).toContain('поддержка/спина');
    expect(low.weakMuscles).toContain('grip_support');
    expect(low.weakMuscles).toContain('back_pressure');

    // Axle выше RT — повода для back/support-приоритета нет.
    const high = diagnoseArmWeakPoint({ weakTest: { gripAxleMaxKg: 120, gripSupportMaxKg: 100 } });
    expect(high.priorities.some((x) => x.reason.includes('Axle'))).toBe(false);
    // Один Axle без RT — сравнивать не с чем, приоритет не выдумываем.
    const alone = diagnoseArmWeakPoint({ weakTest: { gripAxleMaxKg: 60 } });
    expect(alone.priorities.some((x) => x.reason.includes('Axle'))).toBe(false);
  });

  it('новые поля дают максимум 3 приоритета и не ломают пустой вход', () => {
    const all = diagnoseArmWeakPoint({
      weakTest: { thumbFails: true, ulnarFails: true, gripAxleMaxKg: 60, gripSupportMaxKg: 100 },
    });
    expect(all.priorities.length).toBeLessThanOrEqual(3);

    const empty = diagnoseArmWeakPoint({});
    expect(empty.priorities).toEqual([]);
    expect(empty.weakMuscles).toEqual([]);
    expect(empty.rationale[0]).toMatch(/баланс/i);
  });

  it('diagnoseArmWeakDetailed прокидывает мышцы/паттерны и держит лимит 3 точки', () => {
    const d = diagnoseArmWeakDetailed({ weakTest: { thumbFails: true, ulnarFails: true } });
    expect(d.weakMuscles).toContain('thumb');
    expect(d.weakMuscles).toContain('ulnar_deviators');
    expect(d.weakPatterns).toContain('cup');
    expect(d.weakPoints.length).toBeLessThanOrEqual(3);
  });

  it('хаб видит новые поля: finding по щипку и относительная строка Axle', () => {
    const r = buildArmDiagnosticsReport({
      weakTest: { thumbFails: true, ulnarFails: true, gripAxleMaxKg: 60, gripSupportMaxKg: 100 },
      grip: {} as any,
      level: 'intermediate',
      technique: 'balanced',
      tableSessions: 2,
      totalSessions: 4,
      tendonSets: 8,
    });
    expect(r.weakMuscles).toContain('thumb');
    expect(r.weakMuscles).toContain('ulnar_deviators');
    expect(r.findings.some((f) => f.text.includes('plate_pinch_hold'))).toBe(true);
    expect(r.findings.some((f) => f.text.includes('Axle') && f.text.includes('поддержка/спина'))).toBe(true);
    expect(r.priorities.length).toBeLessThanOrEqual(3);
  });
});

describe('isTable 2026-11: band ≠ стол', () => {
  const base = {
    discipline: 'armwrestling' as const,
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength' as const,
    technique: 'balanced' as const,
    weeks: 2,
  };

  it('external_rotation_band сам по себе не делает сессию «столом»', () => {
    // hybrid_4_arm_pl: LegsCore — единственная сессия, где резина на наружную
    // ротацию осталась без спортивно-столовых упражнений. До правки
    // equipment==='band' помечал её tableTime=true.
    const plan = buildArmPlan({ ...base, discipline: 'hybrid', patternId: 'hybrid_4_arm_pl', weeks: 1 });
    const legs = plan.weeks[0].sessions.find((s) => s.sessionTag === 'LegsCore');
    expect(legs).toBeTruthy();
    expect(legs!.exercises.some((e) => e.exerciseId === 'external_rotation_band')).toBe(true);
    expect(legs!.tableTime).toBe(false);
  });

  it('пронация/супинация/rising по-прежнему дают tableTime', () => {
    // PinchGrip — тег без слова table; rising-упражнение (riser_lift) должно
    // оставить сессию столовой по спортивной специфике.
    const gripPlan = buildArmPlan({
      ...base,
      discipline: 'armlifting',
      patternId: 'grip_3_support',
      weeks: 1,
    });
    const pinch = gripPlan.weeks[0].sessions.find((s) => s.sessionTag === 'PinchGrip');
    expect(pinch).toBeTruthy();
    expect(pinch!.sessionTag.toLowerCase()).not.toContain('table');
    expect(pinch!.exercises.some((e) => e.substitutionGroup === 'rising')).toBe(true);
    expect(pinch!.tableTime).toBe(true);

    // Фулл-арм: пронация и супинация есть в плане, столовые сессии — есть.
    const armPlan = buildArmPlan({ ...base, weeks: 1 });
    const sessions = armPlan.weeks[0].sessions;
    const groups = sessions.flatMap((s) => s.exercises.map((e) => e.substitutionGroup || ''));
    expect(groups.some((g) => g.includes('pronation'))).toBe(true);
    expect(groups.some((g) => g.includes('supination'))).toBe(true);
    expect(sessions.some((s) => s.tableTime)).toBe(true);
  });

  it('tableSessionShare считается и остаётся в 0..1', () => {
    const plan = buildArmPlan({ ...base, weeks: 2 });
    const summary = tableTimeSummary(plan.weeks as any);
    expect(Number.isFinite(summary.tableSessionShare)).toBe(true);
    expect(summary.tableSessionShare).toBeGreaterThanOrEqual(0);
    expect(summary.tableSessionShare).toBeLessThanOrEqual(1);
    expect(summary.totalSessions).toBeGreaterThan(0);
  });
});
