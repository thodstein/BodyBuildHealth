/**
 * plasma-timeline.test.ts — движок «плазма / полувыведение».
 * Проверяем кинетику первого порядка (одна доза, накопление, спад),
 * клэмпы/валидацию, лимит точек, детерминизм и честное чтение T½ из данных проекта.
 */
import { describe, it, expect } from 'vitest';
import {
  buildPlasmaTimeline,
  plasmaSummaryText,
  resolveHalfLifeHours,
  listPlasmaSubstances,
  PLASMA_LIMITS,
  PLASMA_DISCLAIMER,
  type PlasmaPoint,
  type PlasmaTimeline,
} from '../plasma-timeline.engine';
import { PHARMA_DB } from '../../../core/pharma-database';
import { DRUG_DB } from '../../../data/support-db';

function pointAt(timeline: PlasmaTimeline, t: number): PlasmaPoint {
  const hit = timeline.points.find((p) => Math.abs(p.tHours - t) < 1e-9);
  if (!hit) throw new Error(`Нет точки при t=${t}`);
  return hit;
}

describe('plasma-timeline: одна доза', () => {
  it('t½=12: 1 в t=0, 0.5 при t½, 0.25 при 2·t½, 1/32 при 5·t½', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12 });
    expect(tl.doses).toEqual([0]);
    expect(tl.peakLevel).toBeCloseTo(1, 6);
    expect(tl.peakAtHours).toBe(0);
    expect(tl.steadyStateHours).toBeCloseTo(60, 6);
    expect(tl.troughLevel).toBeCloseTo(1 / 32, 6);
    expect(tl.cmaxCminRatio).toBeCloseTo(32, 4);

    expect(pointAt(tl, 0).level).toBeCloseTo(1, 6);
    expect(pointAt(tl, 12).level).toBeCloseTo(0.5, 6);
    expect(pointAt(tl, 24).level).toBeCloseTo(0.25, 6);
    expect(pointAt(tl, 60).level).toBeCloseTo(1 / 32, 6);

    expect(tl.points[0].tHours).toBe(0);
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(60, 6);
    expect(tl.note).toContain('полувыведения');
    expect(tl.note).toContain('Не медицинская рекомендация');
    expect(tl.note).not.toContain('границ');
  });

  it('t½=24: шаг выборки T½/40 (201 точка), 0.5 при 24 ч и 0.25 при 48 ч', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 24 });
    expect(tl.points.length).toBe(201);
    expect(tl.points[1].tHours - tl.points[0].tHours).toBeCloseTo(0.6, 6);
    expect(pointAt(tl, 24).level).toBeCloseTo(0.5, 6);
    expect(pointAt(tl, 48).level).toBeCloseTo(0.25, 6);
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(120, 6);
    expect(tl.troughLevel).toBeCloseTo(1 / 32, 6);
  });

  it('doseUnits масштабирует уровень линейно', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, doseUnits: 2 });
    expect(pointAt(tl, 0).level).toBeCloseTo(2, 6);
    expect(pointAt(tl, 12).level).toBeCloseTo(1, 6);
    expect(tl.peakLevel).toBeCloseTo(2, 6);
    expect(tl.troughLevel).toBeCloseTo(2 / 32, 6);
    expect(tl.cmaxCminRatio).toBeCloseTo(32, 4);
  });
});

describe('plasma-timeline: повторные дозы (суперпозиция)', () => {
  it('t½=12, интервал 12, 5 доз: накопление, пик после последней, спад перед следующей', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, doses: 5 });
    expect(tl.doses).toEqual([0, 12, 24, 36, 48]);

    // Накопление: пик на последней дозе (t=48) = 1 + 1/2 + 1/4 + 1/8 + 1/16.
    expect(tl.peakAtHours).toBe(48);
    expect(tl.peakLevel).toBeCloseTo(1.9375, 6);
    expect(tl.peakLevel).toBeGreaterThan(1);

    // Спад в конце окна (t=60) — уровень перед следующей дозой.
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(60, 6);
    expect(tl.troughLevel).toBeCloseTo(0.96875, 6);
    expect(pointAt(tl, 60).level).toBeCloseTo(tl.troughLevel, 6);

    // Отношение пик/спад = 2 для интервала, равного T½.
    expect(tl.cmaxCminRatio).toBeGreaterThan(1);
    expect(tl.cmaxCminRatio).toBeCloseTo(2, 6);
    expect(tl.steadyStateHours).toBeCloseTo(5 * 12, 6);

    // Уровни после 2-й и 3-й дозы (моментально после введения).
    expect(pointAt(tl, 12).level).toBeCloseTo(1.5, 6);
    expect(pointAt(tl, 24).level).toBeCloseTo(1.75, 6);
  });

  it('t½=12, интервал 24, 5 доз: пик/спад = 2^(24/12) = 4', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 24, doses: 5 });
    // duration = max(5·12, 5·24) = 120; последняя доза в 96, окно кончается перед следующей (120).
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(120, 6);
    expect(tl.doses).toEqual([0, 24, 48, 72, 96]);
    expect(tl.peakAtHours).toBe(96);
    expect(tl.peakLevel).toBeCloseTo(1 + 0.25 + 0.0625 + 0.015625 + 0.00390625, 6);
    expect(tl.cmaxCminRatio).toBeCloseTo(4, 6);
  });

  it('длительность задаёт число доз, если doses не указан: 72 ч / 24 ч = 3 дозы', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 24, durationHours: 72 });
    expect(tl.doses).toEqual([0, 24, 48]);
    expect(tl.peakAtHours).toBe(48);
    expect(tl.peakLevel).toBeCloseTo(1.3125, 6);
    expect(tl.troughLevel).toBeCloseTo(1.3125 * 0.25, 6);
    expect(tl.cmaxCminRatio).toBeCloseTo(4, 6);
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(72, 6);
    expect(tl.note).not.toContain('границ');
  });

  it('дозы за пределами окна не попадают в timeline.doses и не влияют на пик', () => {
    // Окно 50 ч, интервал 12 ч, задано 10 доз: в окно попадают 0,12,24,36,48; дозы 60+ отсечены.
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, doses: 10, durationHours: 50 });
    expect(tl.doses).toEqual([0, 12, 24, 36, 48]);
    expect(tl.peakAtHours).toBe(48);
    expect(tl.peakLevel).toBeCloseTo(1.9375, 6);
    expect(tl.troughLevel).toBeCloseTo(1.9375 * Math.pow(2, -2 / 12), 6);
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(50, 6);
  });

  it('доза ровно на границе окна: пик в t=duration, спад — левый предел перед ней', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, doses: 6, durationHours: 60 });
    expect(tl.doses).toEqual([0, 12, 24, 36, 48, 60]);
    expect(tl.peakAtHours).toBe(60);
    expect(tl.peakLevel).toBeCloseTo(1.96875, 6);
    expect(tl.troughLevel).toBeCloseTo(0.96875, 6);
    expect(pointAt(tl, 60).level).toBeCloseTo(1.96875, 6);
    expect(tl.cmaxCminRatio).toBeGreaterThan(2);
  });

  it('без doses и duration — одна доза и окно 5·T½ (интервал по умолчанию = T½)', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 8 });
    expect(tl.doses).toEqual([0]);
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(40, 6);
    expect(tl.steadyStateHours).toBeCloseTo(40, 6);
  });
});

describe('plasma-timeline: валидация и клэмпы', () => {
  it('T½ = 0 / отрицательный / NaN / Infinity → RangeError (период не выдумывается)', () => {
    expect(() => buildPlasmaTimeline({ halfLifeHours: 0 })).toThrow(RangeError);
    expect(() => buildPlasmaTimeline({ halfLifeHours: -12 })).toThrow(RangeError);
    expect(() => buildPlasmaTimeline({ halfLifeHours: Number.NaN })).toThrow(RangeError);
    expect(() => buildPlasmaTimeline({ halfLifeHours: Number.POSITIVE_INFINITY })).toThrow(RangeError);
  });

  it('T½ клэмпится в 0.25–720 ч', () => {
    const low = buildPlasmaTimeline({ halfLifeHours: 0.01 });
    expect(low.steadyStateHours).toBeCloseTo(5 * PLASMA_LIMITS.halfLifeHours.min, 6);
    expect(low.note).toContain('границ');

    const high = buildPlasmaTimeline({ halfLifeHours: 5000 });
    expect(high.steadyStateHours).toBeCloseTo(5 * PLASMA_LIMITS.halfLifeHours.max, 6);
    expect(high.note).toContain('границ');
  });

  it('interval клэмпится в 0.25–720 ч', () => {
    const low = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 0.01, doses: 2 });
    expect(low.doses[1]).toBeCloseTo(0.25, 9);
    expect(low.note).toContain('границ');

    const high = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 9999, doses: 2 });
    expect(high.doses[1]).toBeCloseTo(720, 9);
    expect(high.points[high.points.length - 1].tHours).toBeCloseTo(1440, 6);
    expect(high.note).toContain('границ');
  });

  it('doses клэмпится в 1–60 (округление), невалидное → 1 доза', () => {
    const many = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, doses: 999 });
    expect(many.doses.length).toBe(60);
    expect(many.doses[many.doses.length - 1]).toBeCloseTo(59 * 12, 6);
    // Авто-окно считается от клэмпнутого числа доз: max(5·12, 60·12) = 720 ч.
    expect(many.points[many.points.length - 1].tHours).toBeCloseTo(720, 6);
    expect(many.note).toContain('границ');

    const rounded = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, doses: 3.7 });
    expect(rounded.doses.length).toBe(4);
    expect(rounded.note).toContain('границ');

    const zero = buildPlasmaTimeline({ halfLifeHours: 12, doses: 0 });
    expect(zero.doses).toEqual([0]);
    expect(zero.note).toContain('границ');

    const nan = buildPlasmaTimeline({ halfLifeHours: 12, doses: Number.NaN });
    expect(nan.doses).toEqual([0]);
    expect(nan.note).toContain('границ');
  });

  it('durationHours клэмпится в 1–1680 ч; невалидное → авто', () => {
    const high = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, durationHours: 99999 });
    expect(high.points[high.points.length - 1].tHours).toBeCloseTo(1680, 6);
    expect(high.doses.length).toBe(60);
    expect(high.points.length).toBeLessThanOrEqual(PLASMA_LIMITS.maxPoints);
    expect(high.note).toContain('границ');

    const low = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, durationHours: 0.5 });
    expect(low.points[low.points.length - 1].tHours).toBeCloseTo(1, 6);
    expect(low.note).toContain('границ');

    const zero = buildPlasmaTimeline({ halfLifeHours: 12, durationHours: 0 });
    expect(zero.points[zero.points.length - 1].tHours).toBeCloseTo(60, 6);
    expect(zero.note).toContain('границ');
  });

  it('doseUnits не положительный/NaN → 1; слишком большой клэмпится', () => {
    const neg = buildPlasmaTimeline({ halfLifeHours: 12, doseUnits: -5 });
    expect(neg.peakLevel).toBeCloseTo(1, 6);
    expect(neg.note).toContain('границ');

    const nan = buildPlasmaTimeline({ halfLifeHours: 12, doseUnits: Number.NaN });
    expect(nan.peakLevel).toBeCloseTo(1, 6);

    const huge = buildPlasmaTimeline({ halfLifeHours: 12, doseUnits: 1e9 });
    expect(huge.peakLevel).toBeCloseTo(PLASMA_LIMITS.doseUnits.max, 6);
    expect(huge.note).toContain('границ');
  });
});

describe('plasma-timeline: выборка, лимиты, детерминизм', () => {
  it('≤ 400 точек даже на длинном окне с коротким T½; концы и монотонность t', () => {
    const tl = buildPlasmaTimeline({
      halfLifeHours: 0.25,
      intervalHours: 0.25,
      doses: 60,
      durationHours: 1680,
    });
    expect(tl.points.length).toBeLessThanOrEqual(PLASMA_LIMITS.maxPoints);
    expect(tl.points.length).toBe(400);
    expect(tl.points[0].tHours).toBe(0);
    expect(tl.points[tl.points.length - 1].tHours).toBeCloseTo(1680, 6);
    for (let i = 1; i < tl.points.length; i++) {
      expect(tl.points[i].tHours).toBeGreaterThan(tl.points[i - 1].tHours);
      expect(Number.isFinite(tl.points[i].level)).toBe(true);
      expect(tl.points[i].level).toBeGreaterThanOrEqual(0);
    }
  });

  it('детерминизм: два вызова дают идентичный результат', () => {
    const input = { halfLifeHours: 12, intervalHours: 12, doses: 5 };
    expect(JSON.stringify(buildPlasmaTimeline(input))).toBe(JSON.stringify(buildPlasmaTimeline(input)));
  });

  it('переполнение спада в ноль → cmaxCminRatio = Infinity, сводка показывает ∞', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 0.25, intervalHours: 720, doses: 1, durationHours: 1680 });
    expect(tl.doses).toEqual([0]);
    expect(tl.troughLevel).toBe(0);
    expect(tl.cmaxCminRatio).toBe(Number.POSITIVE_INFINITY);
    const text = plasmaSummaryText(tl);
    expect(text).toContain('пик/спад ∞');
    expect(text).toContain('не дозирование');
  });
});

describe('plasma-timeline: plasmaSummaryText', () => {
  it('одна доза t½=12: пик/спад/равновесие + оговорка «не дозирование»', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12 });
    const text = plasmaSummaryText(tl);
    expect(text).toContain('Пик: 1.00 отн. ед. (через 0 ч)');
    expect(text).toContain('Спад: 0.03 отн. ед. (пик/спад 32.0)');
    expect(text).toContain('Равновесие: ≈ 60 ч (5·T½)');
    expect(text).toContain('Расчёт по формуле полувыведения, не дозирование');
  });

  it('повторные дозы t½=12 / интервал 12 / 5 доз: пик 1.94, спад 0.97, отношение 2.00', () => {
    const tl = buildPlasmaTimeline({ halfLifeHours: 12, intervalHours: 12, doses: 5 });
    const text = plasmaSummaryText(tl);
    expect(text).toContain('Пик: 1.94 отн. ед. (через 48 ч)');
    expect(text).toContain('Спад: 0.97 отн. ед. (пик/спад 2.00)');
    expect(text).toContain('Равновесие: ≈ 60 ч (5·T½)');
  });

  it('дисклеймер содержит относительные единицы и «не схема дозирования»', () => {
    expect(PLASMA_DISCLAIMER).toContain('Расчёт по формуле полувыведения (относительные единицы)');
    expect(PLASMA_DISCLAIMER).toContain('Не медицинская рекомендация и не схема дозирования');
  });
});

describe('plasma-timeline: resolveHalfLifeHours', () => {
  it('реальные данные PHARMA_DB: тестостерон пропионат 48 ч, ostarine 24 ч, метандиенон 5 ч', () => {
    expect(resolveHalfLifeHours('test_prop')).toEqual({
      hours: 48,
      source: 'PHARMA_DB · pk.halfLifeHours',
    });
    expect(resolveHalfLifeHours('ostarine')).toEqual({
      hours: 24,
      source: 'PHARMA_DB · pk.halfLifeHours',
    });
    expect(resolveHalfLifeHours('methand')).toEqual({
      hours: 5,
      source: 'PHARMA_DB · pk.halfLifeHours',
    });
    // Сырое значение данных (1200 ч), не клэмп: клэмп применяет только расчёт графика.
    expect(resolveHalfLifeHours('test_undec')?.hours).toBe(1200);
  });

  it('приоритет PHARMA_DB над DRUG_DB при расхождении (test_prop: 48 vs 72)', () => {
    expect(DRUG_DB.test_prop?.pk?.halfLifeHours).toBe(72);
    expect(resolveHalfLifeHours('test_prop')?.hours).toBe(48);
    expect(resolveHalfLifeHours('test_prop')?.source).toContain('PHARMA_DB');
  });

  it('алиасы resolvePedAlias и нормализация id/регистра', () => {
    expect(resolveHalfLifeHours('dianabol')).toEqual({
      hours: 5,
      source: 'PHARMA_DB · pk.halfLifeHours',
    });
    expect(resolveHalfLifeHours('  TEST_PROP  ')?.hours).toBe(48);
  });

  it('нет поля / неизвестный id / пустая строка → null (не выдумывает)', () => {
    expect(resolveHalfLifeHours('magnesium')).toBeNull();
    expect(resolveHalfLifeHours('unknown_substance_xyz')).toBeNull();
    expect(resolveHalfLifeHours('')).toBeNull();
    expect(resolveHalfLifeHours('   ')).toBeNull();
    expect(resolveHalfLifeHours('bpc157')).toBeNull();
  });

  it('единицы «дни» переводятся ×24 (фикстура в PHARMA_DB), затем фолбэк на DRUG_DB', () => {
    const pharma = PHARMA_DB as unknown as Record<string, unknown>;
    const drug = DRUG_DB as unknown as Record<string, unknown>;
    const daysKey = '__plasma_days_fixture__';
    const drugKey = '__plasma_drug_fixture__';
    pharma[daysKey] = { id: daysKey, name: 'Фикстура (дни)', pk: { halfLifeDays: 2 } };
    drug[drugKey] = { name: 'Фикстура DRUG', class: 'aas', form: 'inject', pk: { halfLifeHours: 36 } };
    try {
      expect(resolveHalfLifeHours(daysKey)).toEqual({
        hours: 48,
        source: 'PHARMA_DB · pk.halfLifeDays ×24',
      });
      expect(resolveHalfLifeHours(drugKey)).toEqual({
        hours: 36,
        source: 'DRUG_DB · pk.halfLifeHours',
      });
    } finally {
      delete pharma[daysKey];
      delete drug[drugKey];
    }
  });
});

describe('plasma-timeline: listPlasmaSubstances', () => {
  const list = listPlasmaSubstances();

  it('не пустой: 51 вещество из реальных данных проекта', () => {
    // Факт по данным: 51 запись PHARMA_DB с pk.halfLifeHours; DRUG_DB (33 с T½) полностью пересекается по id.
    expect(list.length).toBe(51);
    expect(list[0]).toEqual({
      id: 'ins_aspart',
      name: 'Инсулин аспарт (НовоРапид)',
      halfLifeHours: 1.2,
      source: 'PHARMA_DB · pk.halfLifeHours',
    });
    for (const item of list) {
      expect(item.id.length).toBeGreaterThan(0);
      expect(item.name.length).toBeGreaterThan(0);
      expect(Number.isFinite(item.halfLifeHours)).toBe(true);
      expect(item.halfLifeHours).toBeGreaterThan(0);
      expect(item.source).toMatch(/^(PHARMA_DB|DRUG_DB) · pk\./);
      expect(resolveHalfLifeHours(item.id)?.hours).toBe(item.halfLifeHours);
    }
  });

  it('сортировка детерминированная: по T½, затем по id; без дублей', () => {
    expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const cur = list[i];
      const ordered =
        prev.halfLifeHours < cur.halfLifeHours || (prev.halfLifeHours === cur.halfLifeHours && prev.id <= cur.id);
      expect(ordered).toBe(true);
    }
    expect(JSON.stringify(listPlasmaSubstances())).toBe(JSON.stringify(list));
  });

  it('limit: срез, значения по умолчанию и границы', () => {
    expect(listPlasmaSubstances(5)).toEqual(list.slice(0, 5));
    expect(listPlasmaSubstances(0)).toEqual(list);
    expect(listPlasmaSubstances(-3)).toEqual(list);
    expect(listPlasmaSubstances(Number.NaN)).toEqual(list);
    expect(listPlasmaSubstances(1000)).toEqual(list);
    expect(listPlasmaSubstances(60).length).toBe(51);
  });
});
