import { describe, expect, it } from 'vitest';
import { buildArmCalendar } from '../arm-calendar.engine';
import { planWeightCut } from '../arm-competition-prep.engine';
import { buildArmPlan } from '../arm-builder.engine';

/**
 * P0-2 интеграция: buildArmCalendar подключает youth/safety-гейт весогонки,
 * когда передан возраст/методы/наблюдение. Без новых полей поведение прежнее.
 */
describe('arm-calendar.engine + weight-cut guard (P0-2)', () => {
  it('без возраста/методов guard не подключается (обратная совместимость)', () => {
    const cal = buildArmCalendar({ startIso: '2026-12-01', fromIso: '2026-09-01', startKg: 86, targetKg: 80 });
    expect(cal.cut.guard).toBeUndefined();
    expect(cal.cut.status).toBe('on_track');
  });

  it('<18 без наблюдения/согласия — статус blocked_minor и причина в milestones', () => {
    const cal = buildArmCalendar({
      startIso: '2026-12-01',
      fromIso: '2026-09-01',
      startKg: 86,
      targetKg: 82,
      ageYears: 16,
    });
    expect(cal.cut.guard?.status).toBe('blocked_minor');
    expect(cal.cut.guard?.allowed).toBe(false);
    expect(cal.cut.status).toBe('blocked_minor');
    expect(cal.cut.note).toMatch(/заблок|наблюден/i);
    expect(cal.milestones.join(' ')).toContain('Безопасность весогонки');
  });

  it('<18 под наблюдением и с согласием при умеренном темпе — не блокируется', () => {
    const cal = buildArmCalendar({
      startIso: '2026-12-01',
      fromIso: '2026-09-01',
      startKg: 86,
      targetKg: 83,
      ageYears: 16,
      supervisedByDoctor: true,
      guardianConsent: true,
    });
    expect(cal.cut.guard?.status).not.toBe('blocked_minor');
    expect(cal.cut.guard?.allowed).toBe(true);
  });

  it('взрослый с темпом выше гейта 0.75%/нед — blocked_unsafe', () => {
    const cal = buildArmCalendar({
      startIso: '2026-09-15',
      fromIso: '2026-09-01',
      startKg: 90,
      targetKg: 85,
      ageYears: 25,
    });
    expect(cal.cut.guard?.status).toBe('blocked_unsafe');
    expect(cal.cut.status).toBe('blocked_unsafe');
  });

  it('запрещённый метод (сауна) блокирует даже безопасный темп', () => {
    const cal = buildArmCalendar({
      startIso: '2026-12-01',
      fromIso: '2026-09-01',
      startKg: 86,
      targetKg: 83,
      ageYears: 25,
      methods: ['sauna'],
    });
    expect(cal.cut.guard?.status).toBe('blocked_unsafe');
    expect(cal.cut.guard?.bannedMethods).toContain('sauna');
  });
});

describe('planWeightCut + builder: youth/safety-гейт весогонки (P0-2)', () => {
  it('без возраста/методов поведение прежнее (guard не добавляется)', () => {
    const cut = planWeightCut({ startKg: 86, targetKg: 83, weeksOut: 8 });
    expect(cut.guard).toBeUndefined();
    expect(cut.status).toBe('on_track');
  });

  it('<18 без наблюдения — blocked_minor и понятная причина', () => {
    const cut = planWeightCut({ startKg: 86, targetKg: 83, weeksOut: 8, ageYears: 16 });
    expect(cut.guard?.status).toBe('blocked_minor');
    expect(cut.status).toBe('blocked_minor');
    expect(cut.note).toMatch(/наблюден|заблок/i);
  });

  it('<18 под наблюдением и с согласием, умеренный темп — не блокируется', () => {
    const cut = planWeightCut({
      startKg: 86,
      targetKg: 83,
      weeksOut: 8,
      ageYears: 16,
      supervisedByDoctor: true,
      guardianConsent: true,
    });
    expect(cut.guard?.allowed).toBe(true);
    expect(cut.status).not.toMatch(/^blocked/);
  });

  it('взрослый с темпом >0.75%/нед или запрещённым методом — blocked_unsafe', () => {
    const fast = planWeightCut({ startKg: 90, targetKg: 85, weeksOut: 2, ageYears: 25 });
    expect(fast.status).toBe('blocked_unsafe');
    const sauna = planWeightCut({ startKg: 86, targetKg: 83, weeksOut: 8, ageYears: 25, methods: ['sauna'] });
    expect(sauna.status).toBe('blocked_unsafe');
    expect(sauna.guard?.bannedMethods).toContain('sauna');
  });

  it('buildArmPlan с ageYears<18 и целью сгонки выставляет blocked_minor и предупреждение', () => {
    const plan = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      daysPerWeek: 4,
      mode: 'standard',
      planStartWeek: '2027-01-04',
      competitionDateIso: '2027-02-01',
      bodyWeightKg: 86,
      targetWeightKg: 83,
      ageYears: 16,
      workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
    } as any);
    const safety = (plan as any).safetyWarnings || (plan as any).validation?.warnings || [];
    const rationale = (plan as any).rationale || [];
    expect([...safety, ...rationale].join(' ')).toMatch(/заблокирована гейтом безопасности|blocked_minor/i);
    // При блокировке недельные цели снижения веса не пишутся (P1 review).
    expect(JSON.stringify((plan as any).weeks || [])).not.toContain('⚖️ вес ≤');
  });
});
