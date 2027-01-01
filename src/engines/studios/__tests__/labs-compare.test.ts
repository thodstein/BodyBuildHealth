/**
 * labs-compare.test.ts — L4 «Сравнение до/после» студии «Здоровье» (волна 23 / HS-2).
 * Периоды A/B, последнее значение в периоде, флаги по нормам проекта (не свои),
 * направление better/worse/flat/nodata, сводка, граничные случаи.
 */
import { describe, it, expect } from 'vitest';
import { compareLabsBeforeAfter, normalizeLabCode, resolveLabFlag } from '../labs-compare.engine';
import type { LabPoint } from '../../../core/types';

function lab(date: string, code: string, value: number, extra: Partial<LabPoint> = {}): LabPoint {
  return { id: `${code}-${date}`, code, name: code, value, unit: 'U/L', date, phase: 'baseline', ...extra };
}

describe('labs-compare — сравнение до/после', () => {
  it('считает дельту, процент, флаги и направления по существующим нормам', () => {
    const labs: LabPoint[] = [
      lab('2026-10-01', 'ALT', 30, { refLow: 7, refHigh: 40 }),
      lab('2026-12-10', 'ALT', 60, { refLow: 7, refHigh: 40 }),
      lab('2026-10-01', 'AST', 80, { refLow: 10, refHigh: 40 }),
      lab('2026-12-10', 'AST', 45, { refLow: 10, refHigh: 40 }),
      lab('2026-10-01', 'LDL', 3.5, { unit: 'mmol/L' }),
      lab('2026-12-10', 'LDL', 3.9, { unit: 'mmol/L' }),
      lab('2026-10-01', 'GGT', 30, { refLow: 0, refHigh: 55 }),
      lab('2026-12-10', 'GGT', 25, { refLow: 0, refHigh: 55 }),
      lab('2026-12-10', 'FERRITIN', 15, { refLow: 30, refHigh: 300, unit: 'ug/L' }),
      lab('2026-10-01', 'PLT', 200, { refLow: 150, refHigh: 400 }),
      lab('2026-10-01', 'HGB', 140, { refLow: 130, refHigh: 170, unit: 'g/L' }),
      lab('2026-12-10', 'HGB', 155, { refLow: 130, refHigh: 170, unit: 'g/L' }),
    ];
    const res = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-12-31' });
    const byCode = new Map(res.markers.map((m) => [m.code, m]));

    const alt = byCode.get('ALT')!;
    expect(alt.name).toBe('АЛТ');
    expect(alt.a).toEqual({ value: 30, date: '2026-10-01', flag: 'normal' });
    expect(alt.b).toEqual({ value: 60, date: '2026-12-10', flag: 'high' });
    expect(alt.delta).toBe(30);
    expect(alt.deltaPct).toBe(100);
    expect(alt.direction).toBe('worse');

    const ast = byCode.get('AST')!;
    expect(ast.a?.flag).toBe('high');
    expect(ast.b?.flag).toBe('high');
    expect(ast.delta).toBe(-35);
    expect(ast.direction).toBe('better'); // обе высоко, значение снизилось к норме

    const ldl = byCode.get('LDL')!;
    expect(ldl.a?.flag).toBe('high');
    expect(ldl.b?.flag).toBe('high');
    expect(ldl.direction).toBe('worse');

    const ggt = byCode.get('GGT')!;
    expect(ggt.direction).toBe('flat');
    expect(ggt.delta).toBe(-5);

    const ferritin = byCode.get('FERRITIN')!;
    expect(ferritin.a).toBeNull();
    expect(ferritin.b?.flag).toBe('low');
    expect(ferritin.direction).toBe('nodata');

    const plt = byCode.get('PLT')!;
    expect(plt.a).not.toBeNull();
    expect(plt.b).toBeNull();
    expect(plt.delta).toBeNull();
    expect(plt.deltaPct).toBeNull();
    expect(plt.direction).toBe('nodata');

    const hgb = byCode.get('HGB')!;
    expect(hgb.a?.flag).toBe('normal');
    expect(hgb.b?.flag).toBe('normal');
    expect(hgb.direction).toBe('flat');

    expect(res.summary).toEqual({
      total: 7,
      improved: 1,
      worsened: 2,
      same: 2,
      newMarkers: 1,
      missing: 1,
    });
    expect(
      res.summary.improved + res.summary.worsened + res.summary.same + res.summary.newMarkers + res.summary.missing,
    ).toBe(res.summary.total);
  });

  it('период B включительный, берёт последнее значение; явный период A ограничивает диапазон', () => {
    const labs: LabPoint[] = [
      lab('2026-10-01', 'ALT', 25, { refLow: 7, refHigh: 40 }),
      lab('2026-10-20', 'ALT', 40, { refLow: 7, refHigh: 40 }),
      lab('2026-11-05', 'ALT', 50, { refLow: 7, refHigh: 40 }),
      lab('2026-11-20', 'ALT', 60, { refLow: 7, refHigh: 40 }),
      lab('2026-12-05', 'ALT', 70, { refLow: 7, refHigh: 40 }), // вне обоих периодов
    ];
    const res = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-11-30' });
    expect(res.markers).toHaveLength(1);
    expect(res.markers[0].a).toEqual({ value: 40, date: '2026-10-20', flag: 'normal' });
    expect(res.markers[0].b).toEqual({ value: 60, date: '2026-11-20', flag: 'high' });

    const explicitA = compareLabsBeforeAfter(
      labs,
      { from: '2026-11-01', to: '2026-11-30' },
      { from: '2026-10-05', to: '2026-10-25' },
    );
    expect(explicitA.markers[0].a).toEqual({ value: 40, date: '2026-10-20', flag: 'normal' });

    const earlyA = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-11-30' }, { to: '2026-10-05' });
    expect(earlyA.markers[0].a).toEqual({ value: 25, date: '2026-10-01', flag: 'normal' });
  });

  it('перевёрнутые даты периода B меняются местами; невалидный период → пустой результат', () => {
    const labs: LabPoint[] = [
      lab('2026-10-01', 'ALT', 30, { refLow: 7, refHigh: 40 }),
      lab('2026-11-20', 'ALT', 60, { refLow: 7, refHigh: 40 }),
    ];
    const swapped = compareLabsBeforeAfter(labs, { from: '2026-11-30', to: '2026-11-01' });
    expect(swapped.markers).toHaveLength(1);
    expect(swapped.markers[0].b?.value).toBe(60);
    expect(swapped.markers[0].direction).toBe('worse');

    const broken = compareLabsBeforeAfter(labs, { from: '2026-13-40', to: '' });
    expect(broken.markers).toEqual([]);
    expect(broken.summary).toEqual({ total: 0, improved: 0, worsened: 0, same: 0, newMarkers: 0, missing: 0 });
    expect(compareLabsBeforeAfter(null, { from: '2026-11-01', to: '2026-11-30' }).markers).toEqual([]);
  });

  it('обе нормы/обе вне нормы: норма→вне = worse, вне→норма = better; смена стороны и неизвестная норма = flat', () => {
    const labs: LabPoint[] = [
      lab('2026-10-01', 'FERRITIN', 50, { refLow: 30, refHigh: 300 }),
      lab('2026-11-15', 'FERRITIN', 10, { refLow: 30, refHigh: 300 }),
      lab('2026-10-01', 'HGB', 120, { refLow: 130, refHigh: 170, unit: 'g/L' }),
      lab('2026-11-15', 'HGB', 150, { refLow: 130, refHigh: 170, unit: 'g/L' }),
      // Глюкоза: низко → высоко (переход через норму) — направление неоднозначно.
      lab('2026-10-01', 'GLU', 3.0, { unit: 'mmol/L' }),
      lab('2026-11-15', 'GLU', 6.5, { unit: 'mmol/L' }),
      // Нулевое «было»: процент не считается.
      lab('2026-10-01', 'CRP', 0, { refLow: 0, refHigh: 5, unit: 'mg/L' }),
      lab('2026-11-15', 'CRP', 2, { refLow: 0, refHigh: 5, unit: 'mg/L' }),
      // Неизвестный маркер без нормы: флаг unknown, направление flat.
      lab('2026-10-01', 'ZZZ_UNKNOWN', 5),
      lab('2026-11-15', 'ZZZ_UNKNOWN', 7),
    ];
    const res = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-11-30' });
    const byCode = new Map(res.markers.map((m) => [m.code, m]));

    expect(byCode.get('FERRITIN')!.direction).toBe('worse');
    expect(byCode.get('HGB')!.direction).toBe('better');
    expect(byCode.get('GLU')!.a?.flag).toBe('low');
    expect(byCode.get('GLU')!.b?.flag).toBe('high');
    expect(byCode.get('GLU')!.direction).toBe('flat');

    const crp = byCode.get('CRP')!;
    expect(crp.delta).toBe(2);
    expect(crp.deltaPct).toBeNull();
    expect(crp.direction).toBe('flat');

    const unknown = byCode.get('ZZZ_UNKNOWN')!;
    expect(unknown.a?.flag).toBe('unknown');
    expect(unknown.b?.flag).toBe('unknown');
    expect(unknown.direction).toBe('flat');
    expect(unknown.delta).toBe(2);
  });

  it('пол учитывается для норм (женский HDL ниже 1.2 — low, мужской 1.1 — normal)', () => {
    const labs: LabPoint[] = [
      lab('2026-10-01', 'HDL', 1.1, { unit: 'mmol/L' }),
      lab('2026-11-15', 'HDL', 1.1, { unit: 'mmol/L' }),
    ];
    const male = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-11-30' }, undefined, 'male');
    const female = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-11-30' }, undefined, 'female');
    expect(male.markers[0].a?.flag).toBe('normal');
    expect(female.markers[0].a?.flag).toBe('low');
    expect(female.markers[0].direction).toBe('flat'); // равно, хотя обе low
  });

  it('архивные записи игнорируются, регистр кода сводится к верхнему', () => {
    const labs: LabPoint[] = [
      lab('2026-10-01', 'alt', 30, { refLow: 7, refHigh: 40 }),
      lab('2026-12-10', 'ALT', 60, { refLow: 7, refHigh: 40 }),
      lab('2026-12-20', 'ALT', 999, { refLow: 7, refHigh: 40, archived: true }),
    ];
    const res = compareLabsBeforeAfter(labs, { from: '2026-11-01', to: '2026-12-31' });
    expect(res.markers).toHaveLength(1);
    expect(res.markers[0].code).toBe('ALT');
    expect(res.markers[0].b).toEqual({ value: 60, date: '2026-12-10', flag: 'high' });
  });

  it('resolveLabFlag: interpretLabs / бланк / getLabNorm / unknown, критическое сворачивается в high', () => {
    expect(resolveLabFlag(lab('2026-10-01', 'ALT', 30, { refLow: 7, refHigh: 40 }))).toBe('normal');
    expect(resolveLabFlag(lab('2026-10-01', 'ALT', 60, { refLow: 7, refHigh: 40 }))).toBe('high');
    expect(resolveLabFlag(lab('2026-10-01', 'ALT', 60))).toBe('high'); // без бланка — норма приложения
    expect(resolveLabFlag(lab('2026-10-01', 'CREATININE', 50, { unit: 'umol/L' }))).toBe('low');
    expect(resolveLabFlag(lab('2026-10-01', 'XYZ', 5))).toBe('unknown');
    expect(resolveLabFlag(lab('2026-10-01', 'CRP', 12, { refLow: 0, refHigh: 5, unit: 'mg/L' }))).toBe('critical_high');
    const r = compareLabsBeforeAfter(
      [
        lab('2026-10-01', 'CRP', 2, { refLow: 0, refHigh: 5, unit: 'mg/L' }),
        lab('2026-11-15', 'CRP', 12, { refLow: 0, refHigh: 5, unit: 'mg/L' }),
      ],
      { from: '2026-11-01', to: '2026-11-30' },
    );
    expect(r.markers[0].b?.flag).toBe('high'); // critical_high свёрнут в high
    expect(normalizeLabCode('  crp ')).toBe('CRP');
    expect(normalizeLabCode(null)).toBe('');
  });
});
