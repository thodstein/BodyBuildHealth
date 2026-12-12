import { describe, it, expect } from 'vitest';
import { buildWeightCutProtocol, validateWeightCutProtocol, weightCutProtocolAudit } from '../combat-weight-cut.engine';

/**
 * P4: блок весогонки — по ФАКТИЧЕСКОМУ темпу плана, а не по расхождению
 * с дефолтным `weeksOut` (ISSN 2025: рекомендация ≤1% массы/нед, кап 1.5%/нед).
 */
describe('combat weight cut tempo audit', () => {
  it('5кг за 6 нед при 80кг: 1.04% массы/нед — warning, не блок', () => {
    const proto = buildWeightCutProtocol(5)!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 80, sex: 'male', planWeeks: 6 });
    expect(audit.errors.some((e) => e.includes('короче протокола'))).toBe(false);
    expect(audit.errors).toEqual([]); // план больше не блокируется
    const w = audit.warnings.find((x) => x.includes('короче протокола'));
    expect(w).toBeTruthy();
    expect(w).toContain('1.04% массы/нед');
    expect(w).toContain('ISSN');
    expect(w).not.toContain('1.5кг/нед');
  });

  it('5кг за 4 нед при 80кг: 1.56% массы/нед — блокирующая ошибка', () => {
    const proto = buildWeightCutProtocol(5)!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 80, sex: 'male', planWeeks: 4 });
    expect(audit.errors.some((e) => e.includes('короче протокола'))).toBe(true);
    expect(audit.errors.some((e) => e.includes('1.56% массы/нед'))).toBe(true);
  });

  it('план = дефолтному окну протокола (8 нед) — тихо', () => {
    const proto = buildWeightCutProtocol(5)!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 80, sex: 'male', planWeeks: 8 });
    expect(audit.errors).toEqual([]);
    expect(audit.warnings).toEqual([]);
  });

  it('тяжёлый атлет 120кг, 5кг за 6 нед (0.69%/нед) — без ошибок и предупреждений', () => {
    const proto = buildWeightCutProtocol(5, { weeksOut: 6 })!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 120, sex: 'male', planWeeks: 6 });
    expect(audit.errors).toEqual([]);
    expect(audit.warnings).toEqual([]);
  });

  it('при известной массе кг-порог не решает: 120кг, 1.6кг/нед = 1.33% — не error', () => {
    // 8кг за 5 нед = 1.6кг/нед, но 1.33% массы/нед ниже капа 1.5% — кг-ветка не должна срабатывать
    const proto = buildWeightCutProtocol(8, { weeksOut: 5 })!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 120, sex: 'male', planWeeks: 5 });
    expect(audit.errors.some((e) => e.includes('% массы/нед') || e.includes('капа'))).toBe(false);
    // отдельное правило длительности (>5кг при <8нед) остаётся и к темпу не относится
    expect(audit.errors.some((e) => e.includes('≥8 нед'))).toBe(true);
    // 1.33% > 1% — остаётся только рекомендательное предупреждение ISSN, не «выше капа»
    const tempoWarn = audit.warnings.find((x) => x.includes('% массы/нед'));
    expect(tempoWarn).toBeTruthy();
    expect(tempoWarn).not.toContain('выше капа');
  });

  it('110кг, 1.1кг/нед = ровно 1.0% — warning нет (строго >1.0)', () => {
    const proto = buildWeightCutProtocol(2.2, { weeksOut: 2 })!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 110, sex: 'male', planWeeks: 2 });
    expect(audit.errors).toEqual([]);
    expect(audit.warnings).toEqual([]);
  });

  it('110кг, 1.15кг/нед = 1.045% — warning только в % массы/нед', () => {
    const proto = buildWeightCutProtocol(2.3, { weeksOut: 2 })!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 110, sex: 'male', planWeeks: 2 });
    expect(audit.errors).toEqual([]);
    const w = audit.warnings.find((x) => x.includes('ISSN'));
    expect(w).toBeTruthy();
    expect(w).toContain('% массы/нед');
    expect(w).not.toContain('кг/нед');
    expect(audit.warnings.some((x) => x.includes('1.5кг/нед'))).toBe(false);
  });

  it('120кг, 1.8кг/нед = ровно 1.5% — error нет (строго >1.5)', () => {
    const proto = buildWeightCutProtocol(3.6, { weeksOut: 2 })!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 120, sex: 'male', planWeeks: 2 });
    expect(audit.errors).toEqual([]);
    // 1.5% > 1% — остаётся только рекомендательное предупреждение
    expect(audit.warnings.some((x) => x.includes('% массы/нед'))).toBe(true);
  });

  it('120кг, 1.9кг/нед = 1.58% — error по проценту', () => {
    const proto = buildWeightCutProtocol(9.5, { weeksOut: 5 })!;
    const audit = weightCutProtocolAudit(proto, { bodyweightKg: 120, sex: 'male', planWeeks: 5 });
    expect(audit.errors.some((e) => e.includes('1.58% массы/нед') && e.includes('капа'))).toBe(true);
    expect(audit.errors.some((e) => e.includes('1.5кг/нед'))).toBe(false);
  });

  it('без bodyweight 5кг за 3 нед (1.67кг/нед) — ошибка по абсолютному темпу', () => {
    const proto = buildWeightCutProtocol(5, { weeksOut: 3 })!;
    const audit = weightCutProtocolAudit(proto, { sex: 'male' });
    expect(audit.errors.some((e) => e.includes('1.7кг/нед'))).toBe(true);
  });

  it('validateWeightCutProtocol возвращает ровно audit.errors (контракт)', () => {
    const proto = buildWeightCutProtocol(5)!;
    const configs = [
      { bodyweightKg: 80, sex: 'male' as const, planWeeks: 6 },
      { bodyweightKg: 80, sex: 'male' as const, planWeeks: 4 },
      { bodyweightKg: 70, sex: 'female' as const, planWeeks: 2 },
    ];
    for (const opts of configs) {
      expect(validateWeightCutProtocol(proto, opts)).toEqual(weightCutProtocolAudit(proto, opts).errors);
    }
  });

  it('существующие пороги остались ошибками: >8кг, >5кг при <8 нед, same-day >3кг', () => {
    const heavy = buildWeightCutProtocol(9)!;
    expect(weightCutProtocolAudit(heavy, { bodyweightKg: 100 }).errors.some((e) => e.includes('>8кг'))).toBe(true);

    const shortWindow = { ...buildWeightCutProtocol(6)!, weeksOut: 7 };
    expect(weightCutProtocolAudit(shortWindow, { bodyweightKg: 80 }).errors.some((e) => e.includes('≥8 нед'))).toBe(
      true,
    );

    const sameDay = buildWeightCutProtocol(4, { discipline: 'wrestling' })!;
    expect(
      weightCutProtocolAudit(sameDay, { bodyweightKg: 80, sex: 'male' }).errors.some((e) => e.includes('Same-day')),
    ).toBe(true);
  });
});
