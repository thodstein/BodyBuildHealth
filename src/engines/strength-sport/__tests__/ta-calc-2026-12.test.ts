import { describe, it, expect } from 'vitest';
import {
  CALC_REVERSE_MAX_TOTAL_KG,
  TA_CALC_AVAILABILITY,
  calcAvailabilityFor,
  reverseCalcFor,
  reverseTotalForGamx,
  reverseTotalForQMaster,
  reverseTotalForQPoints,
  reverseTotalForSinclair,
} from '../strength-sport-calc.engine';
import { calcGAMX } from '../strength-sport-gamx.engine';
import { qPoints, sinclairCoefficient, sinclairTotal } from '../strength-sport-ta-progress.engine';

describe('P1-4: калькуляторы ТА — обратный тотал и честный реестр доступности', () => {
  it('Sinclair: эталонный пример источника (M 73 кг / 315 кг → 430.638) обращается в 315 кг', () => {
    const forward = sinclairTotal(315, 73, 'male');
    expect(forward).not.toBeNull();
    expect(forward!).toBeCloseTo(430.64, 1);
    const back = reverseTotalForSinclair(forward!, 73, 'male');
    expect(back).not.toBeNull();
    expect(back!).toBeCloseTo(315, 0);
    const achieved = sinclairTotal(back!, 73, 'male');
    expect(achieved!).toBeCloseTo(forward!, 0);
  });

  it('Sinclair: выше b коэффициент = 1, валидация входов', () => {
    expect(sinclairCoefficient(250, 'male')).toBe(1);
    expect(reverseTotalForSinclair(300, 250, 'male')).toBe(300);
    expect(reverseTotalForSinclair(0, 80, 'male')).toBeNull();
    expect(reverseTotalForSinclair(300, 0, 'male')).toBeNull();
  });

  it('Q-Points: обратный расчёт согласуется с прямой формулой (М/Ж)', () => {
    for (const [bw, sex] of [
      [81, 'male'],
      [59, 'female'],
      [120, 'male'],
    ] as Array<[number, string]>) {
      const target = qPoints(300, bw, sex)!;
      const total = reverseTotalForQPoints(target, bw, sex);
      expect(total).not.toBeNull();
      expect(qPoints(total!, bw, sex)!).toBeCloseTo(target, 1);
      expect(total!).toBeCloseTo(300, 0);
    }
    // флоры: М <50 / Ж <41 → нет данных
    expect(reverseTotalForQPoints(300, 49, 'male')).toBeNull();
    expect(reverseTotalForQPoints(300, 40, 'female')).toBeNull();
  });

  it('Q-Masters: возрастной коэффициент применяется; <30 → нет данных', () => {
    const total = reverseTotalForQMaster(400, 90, 'male', 45);
    expect(total).not.toBeNull();
    expect(total!).toBeGreaterThan(0);
    expect(reverseTotalForQMaster(400, 90, 'male', 25)).toBeNull();
    // старше возраст → выше возрастной коэффициент → нужен меньший тотал под ту же оценку
    expect(reverseTotalForQMaster(400, 90, 'male', 55)!).toBeLessThan(total!);
  });

  it('GAMX: обратный поиск возвращает тотал, дающий целевую оценку', () => {
    for (const [total, bw, sex] of [
      [260, 73, 'male'],
      [320, 96, 'male'],
      [210, 59, 'female'],
    ] as Array<[number, number, string]>) {
      const target = calcGAMX(total, bw, sex);
      expect(target).not.toBeNull();
      const back = reverseTotalForGamx(target!, bw, sex);
      expect(back).not.toBeNull();
      expect(back!).toBeGreaterThan(1);
      expect(back!).toBeLessThanOrEqual(CALC_REVERSE_MAX_TOTAL_KG);
      const achieved = calcGAMX(back!, bw, sex);
      expect(achieved).not.toBeNull();
      expect(Math.abs(achieved! - target!)).toBeLessThan(1);
      expect(Math.abs(back! - total)).toBeLessThan(2);
    }
    expect(reverseTotalForGamx(100000, 81, 'male')).toBeNull();
    expect(reverseTotalForGamx(800, 0, 'male')).toBeNull();
  });

  it('reverseCalcFor: неподдерживаемые формулы → нет данных, без выдуманных чисел', () => {
    for (const id of ['robi', 'bvdg', 'records'] as const) {
      const r = reverseCalcFor(id, 800, 81, 'male');
      expect(r.totalKg).toBeNull();
      expect(r.achievedScore).toBeNull();
      expect(r.note || '').toContain('нет данных');
    }
    const gamx = reverseCalcFor('gamx', 800, 81, 'male');
    expect(gamx.totalKg).not.toBeNull();
    expect(Math.abs((gamx.achievedScore || 0) - 800)).toBeLessThan(1);
  });

  it('реестр доступности: Robi/BVDG/рекорды честно недоступны, остальные — с источником', () => {
    const avail = TA_CALC_AVAILABILITY.filter((c) => c.status === 'available');
    const unavail = TA_CALC_AVAILABILITY.filter((c) => c.status === 'unavailable');
    expect(avail.map((c) => c.id).sort()).toEqual(['gamx', 'qmasters', 'qpoints', 'sinclair']);
    expect(unavail.map((c) => c.id).sort()).toEqual(['bvdg', 'records', 'robi']);
    for (const c of avail) {
      expect(c.source.length).toBeGreaterThan(10);
      expect(c.note.length).toBeGreaterThan(5);
    }
    for (const c of unavail) {
      expect(c.note).toContain('нет данных');
    }
    expect(calcAvailabilityFor('robi')?.status).toBe('unavailable');
    expect(calcAvailabilityFor('gamx')?.source).toContain('GAMX');
  });
});
