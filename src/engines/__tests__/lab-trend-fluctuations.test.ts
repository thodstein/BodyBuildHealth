/**
 * lab-trend-fluctuations.test.ts — «сильные колебания» серии маркера.
 *
 * Событие: соседние измерения либо разошлись на порог в % (по умолчанию 30 %),
 * либо сменили сторону относительно референса. Результат детерминирован,
 * обрезанные значения процента не дают, медицинских вердиктов нет.
 */
import { describe, expect, it } from 'vitest';
import {
  STRONG_FLUCTUATION_NOTE,
  STRONG_FLUCTUATION_THRESHOLD_PCT,
  detectStrongFluctuations,
  type StrongFluctuationPoint,
} from '../lab-trend.engine';

const pt = (date: string, value: number, extra: Partial<StrongFluctuationPoint> = {}): StrongFluctuationPoint => ({
  code: 'ALT',
  date,
  value,
  ...extra,
});

describe('detectStrongFluctuations: порог в процентах', () => {
  it('по умолчанию порог 30 % включительно', () => {
    expect(STRONG_FLUCTUATION_THRESHOLD_PCT).toBe(30);
    const atThreshold = detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 130)]);
    expect(atThreshold).toEqual([
      {
        markerCode: 'ALT',
        dateFrom: '2026-01-01',
        dateTo: '2026-02-01',
        valueFrom: 100,
        valueTo: 130,
        deltaPct: 30,
        crossedReference: false,
        direction: 'up',
      },
    ]);
    expect(detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 129.9)])).toEqual([]);
  });

  it('направление вниз и отрицательный процент', () => {
    const [event] = detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 60)]);
    expect(event.direction).toBe('down');
    expect(event.deltaPct).toBe(-40);
    expect(event.crossedReference).toBe(false);
  });

  it('порог настраивается', () => {
    expect(detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 110)])).toEqual([]);
    expect(detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 110)], { thresholdPct: 10 })).toHaveLength(
      1,
    );
    expect(detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 120)], { thresholdPct: 25 })).toEqual([]);
    // Некорректный порог откатывается к значению по умолчанию.
    expect(
      detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 120)], { thresholdPct: Number.NaN }),
    ).toEqual([]);
  });

  it('нулевое прошлое не даёт процента, но переход референса ловится', () => {
    const [event] = detectStrongFluctuations([
      pt('2026-01-01', 0, { refLow: 0, refHigh: 10 }),
      pt('2026-02-01', 50, { refLow: 0, refHigh: 10 }),
    ]);
    expect(event.deltaPct).toBeNull();
    expect(event.crossedReference).toBe(true);
    expect(event.direction).toBe('up');
  });
});

describe('detectStrongFluctuations: переход через референс', () => {
  it('норма → выше нормы ловится даже при малом проценте', () => {
    const [event] = detectStrongFluctuations([
      pt('2026-01-01', 90, { refLow: 0, refHigh: 95 }),
      pt('2026-02-01', 100, { refLow: 0, refHigh: 95 }),
    ]);
    expect(event.crossedReference).toBe(true);
    expect(event.deltaPct).toBeCloseTo(11.11, 2);
    expect(event.direction).toBe('up');
  });

  it('отклонение → норма тоже колебание', () => {
    const [event] = detectStrongFluctuations([
      pt('2026-01-01', 120, { refLow: 0, refHigh: 110 }),
      pt('2026-02-01', 100, { refLow: 0, refHigh: 110 }),
    ]);
    expect(event.crossedReference).toBe(true);
    expect(event.direction).toBe('down');
  });

  it('без референса и без процента колебания нет', () => {
    expect(detectStrongFluctuations([pt('2026-01-01', 90), pt('2026-02-01', 100)])).toEqual([]);
  });

  it('includeReferenceCrossing: false отключает только переход референса', () => {
    // Только переход (11 %) без порога 30 % — отключается.
    expect(
      detectStrongFluctuations(
        [pt('2026-01-01', 90, { refLow: 0, refHigh: 95 }), pt('2026-02-01', 100, { refLow: 0, refHigh: 95 })],
        { includeReferenceCrossing: false },
      ),
    ).toEqual([]);
    // Процентный скачок с переходом остаётся, поле отражает сам факт перехода.
    const out = detectStrongFluctuations(
      [pt('2026-01-01', 90, { refLow: 0, refHigh: 95 }), pt('2026-02-01', 200, { refLow: 0, refHigh: 95 })],
      { includeReferenceCrossing: false },
    );
    expect(out).toHaveLength(1);
    expect(out[0].deltaPct).toBeCloseTo(122.22, 2);
    expect(out[0].crossedReference).toBe(true);
  });

  it('алиасы дневника lln/uln работают как refLow/refHigh', () => {
    const [event] = detectStrongFluctuations([
      pt('2026-01-01', 50, { lln: 0, uln: 55 }),
      pt('2026-02-01', 60, { lln: 0, uln: 55 }),
    ]);
    expect(event.crossedReference).toBe(true);
    expect(event.deltaPct).toBeCloseTo(20, 2);
  });

  it('граница бланка не даёт процента, но доказанный переход стороны ловится', () => {
    const [event] = detectStrongFluctuations([
      pt('2026-01-01', 100, { refLow: 0, refHigh: 150 }),
      pt('2026-02-01', 200, { refLow: 0, refHigh: 150, bound: '>' }),
    ]);
    expect(event.deltaPct).toBeNull();
    expect(event.crossedReference).toBe(true);
    expect(event.direction).toBe('up');
  });

  it('обрезанная сторона без доказательства не превращается в колебание', () => {
    expect(
      detectStrongFluctuations([
        pt('2026-01-01', 50, { refLow: 0, refHigh: 40 }),
        pt('2026-02-01', 20, { refLow: 0, refHigh: 40, bound: '>' }),
      ]),
    ).toEqual([]);
  });

  it('готовый флаг строки приоритетнее границ', () => {
    const [event] = detectStrongFluctuations([
      pt('2026-01-01', 10, { flag: 'normal' }),
      pt('2026-02-01', 11, { flag: 'high' }),
    ]);
    expect(event.crossedReference).toBe(true);
    expect(event.deltaPct).toBeCloseTo(10, 2);
    // unknown — сторона не доказана, перехода нет.
    expect(
      detectStrongFluctuations([pt('2026-01-01', 10, { flag: 'normal' }), pt('2026-02-01', 11, { flag: 'unknown' })]),
    ).toEqual([]);
  });
});

describe('detectStrongFluctuations: серии, границы и детерминизм', () => {
  it('мало данных — пусто', () => {
    expect(detectStrongFluctuations([])).toEqual([]);
    expect(detectStrongFluctuations([pt('2026-01-01', 100)])).toEqual([]);
    expect(detectStrongFluctuations([pt('2026-01-01', 10), pt('2026-02-01', 12)])).toEqual([]);
  });

  it('нечисловые значения и пустые даты пропускаются', () => {
    const series: StrongFluctuationPoint[] = [
      pt('2026-01-01', 100),
      pt('', 500),
      pt('2026-02-01', Number.NaN),
      pt('2026-03-01', 130),
    ];
    const out = detectStrongFluctuations(series);
    expect(out).toHaveLength(1);
    expect(out[0].dateFrom).toBe('2026-01-01');
    expect(out[0].dateTo).toBe('2026-03-01');
  });

  it('маркеры группируются отдельно и сортируются детерминированно', () => {
    const series: StrongFluctuationPoint[] = [
      pt('2026-02-01', 20, { code: 'ast' }),
      pt('2026-02-01', 200, { code: 'ALT' }),
      pt('2026-01-01', 100, { code: 'ALT' }),
      pt('2026-01-01', 10, { code: 'ast' }),
      pt('2026-03-01', 50, { code: 'alt' }),
    ];
    const out = detectStrongFluctuations(series);
    expect(out.map((e) => [e.markerCode, e.dateFrom, e.dateTo])).toEqual([
      ['ALT', '2026-01-01', '2026-02-01'],
      ['ALT', '2026-02-01', '2026-03-01'],
      ['AST', '2026-01-01', '2026-02-01'],
    ]);
    // Повторный вызов и перемешанный вход дают тот же результат.
    const shuffled = [...series].reverse();
    expect(detectStrongFluctuations(shuffled)).toEqual(out);
  });

  it('соседние пары считаются внутри маркера, а не между разными', () => {
    const out = detectStrongFluctuations([
      pt('2026-01-01', 100, { code: 'ALT' }),
      pt('2026-01-02', 500, { code: 'AST' }),
      pt('2026-01-03', 110, { code: 'ALT' }),
      pt('2026-01-04', 510, { code: 'AST' }),
    ]);
    expect(out).toEqual([]);
  });

  it('markerCode берётся из code, markerCode точки или opts.markerCode', () => {
    const viaOpts = detectStrongFluctuations(
      [
        { date: '2026-01-01', value: 100 },
        { date: '2026-02-01', value: 150 },
      ],
      { markerCode: 'ldl' },
    );
    expect(viaOpts[0].markerCode).toBe('LDL');
    const viaField = detectStrongFluctuations(
      [
        { markerCode: 'hgb', date: '2026-01-01', value: 100 },
        { markerCode: 'hgb', date: '2026-02-01', value: 150 },
      ],
      { markerCode: 'ignored' },
    );
    expect(viaField[0].markerCode).toBe('HGB');
  });

  it('результат — только факты без медицинского вердикта', () => {
    const [event] = detectStrongFluctuations([pt('2026-01-01', 100), pt('2026-02-01', 150)]);
    expect(Object.keys(event).sort()).toEqual(
      ['crossedReference', 'dateFrom', 'dateTo', 'deltaPct', 'direction', 'markerCode', 'valueFrom', 'valueTo'].sort(),
    );
    expect(STRONG_FLUCTUATION_NOTE).toContain('повод обсудить с врачом');
    expect(STRONG_FLUCTUATION_NOTE).toContain('не диагноз');
  });
});
