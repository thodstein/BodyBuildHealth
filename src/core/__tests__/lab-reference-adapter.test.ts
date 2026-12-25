import { describe, expect, it } from 'vitest';
import {
  adaptLabMeasurementAndRef,
  detectDecimalShiftWarning,
  parseContextualReference,
} from '../lab-reference-adapter';
import { normalizedRatio, sameLabUnit } from '../labs-mapping';
import { adaptiveThresholdGray } from '../../engines/ocr-preprocess';
import { mergeLabAiCandidates } from '../lab-ai-merge';

describe('lab-reference-adapter и адаптация норм РФ', () => {
  it('выбирает референс по полу, возрасту и фазе цикла (не путает возраст 18–40 с нормой)', () => {
    const multiSex = 'Мужчины: 8.64–29.0; Женщины: 0.29–1.67';
    expect(parseContextualReference(multiSex, [], { sex: 'male' })).toMatchObject({ low: 8.64, high: 29 });
    expect(parseContextualReference(multiSex, [], { sex: 'female' })).toMatchObject({ low: 0.29, high: 1.67 });

    const multiAge = '18-40 лет: 12.3-46.6; 40-60 лет: 9.57-40.6; старше 60 лет: 7.72-31.4';
    expect(parseContextualReference(multiAge, [], { age: 28 })).toMatchObject({ low: 12.3, high: 46.6 });
    expect(parseContextualReference(multiAge, [], { age: 48 })).toMatchObject({ low: 9.57, high: 40.6 });
    expect(parseContextualReference(multiAge, [], { age: 65 })).toMatchObject({ low: 7.72, high: 31.4 });

    const multiPhase = 'Фолликулярная фаза: 40-200; Лютеиновая фаза: 70-500';
    expect(parseContextualReference(multiPhase, [], { sex: 'female', cyclePhase: 'follicular' })).toMatchObject({ low: 40, high: 200 });
    expect(parseContextualReference(multiPhase, [], { sex: 'female', cyclePhase: 'luteal' })).toMatchObject({ low: 70, high: 500 });
  });

  it('подтягивает проверенный пресет лаборатории, если бланк не дал границ', () => {
    const adapted = adaptLabMeasurementAndRef({
      code: 'POTASSIUM',
      value: 4.5,
      unit: 'ммоль/л',
      provider: 'helix',
    });
    expect(adapted.refSource).toBe('lab_preset');
    expect(adapted.refLow).toBe(3.5);
    expect(adapted.refHigh).toBe(5.1);
    expect(adapted.isAbnormal).toBe(false);
  });

  it('переводит односторонний референс бланка вместе со значением и помечает отличие от нормы приложения', () => {
    const adapted = adaptLabMeasurementAndRef({
      code: 'VITD',
      value: 50,
      unit: 'нмоль/л',
      refLow: 75,
      refHigh: 250,
      provider: 'invitro',
    });
    expect(adapted.refSource).toBe('blank');
    expect(adapted.unit).toBe('ng/mL');
    expect(adapted.value).toBeCloseTo(20.03, 1);
    expect(adapted.refLow).toBeCloseTo(30.05, 1);
    expect(adapted.refHigh).toBeCloseTo(100.16, 1);
    expect(adapted.isAbnormal).toBe(true);

    const diff = adaptLabMeasurementAndRef({
      code: 'ALT',
      value: 40.5,
      unit: 'Ед/л',
      refHigh: 60,
    });
    expect(diff.refSource).toBe('blank');
    expect(diff.isAbnormal).toBe(false);
    expect(diff.differsFromAppNorm).toBe(true);
  });

  it('детектирует потерю десятичной запятой при OCR без молчаливой перезаписи', () => {
    const warn = detectDecimalShiftWarning('Глюкоза', 54, 3.9, 5.5);
    expect(warn).toContain('5.4');
    expect(detectDecimalShiftWarning('Глюкоза', 5.4, 3.9, 5.5)).toBeUndefined();
    expect(detectDecimalShiftWarning('Ферритин', 1000, 30, 400, '>')).toBeUndefined();
  });

  it('HGB в normalizedRatio больше не умножается на coeff=10', () => {
    const r = normalizedRatio('HGB', 145, 'г/л', 30, 'male');
    expect(r).not.toBeNull();
    expect(r!).toBeGreaterThan(0);
    expect(r!).toBeLessThan(1);
  });

  it('sameLabUnit считает Ед/л и U/L одной единицей, но сохраняет МЕ/л ≠ мЕд/л', () => {
    expect(sameLabUnit('Ед/л', 'U/L')).toBe(true);
    expect(sameLabUnit('x10*9/л', '10^9/L')).toBe(true);
    expect(sameLabUnit('мм/час', 'mm/hr')).toBe(true);
    expect(sameLabUnit('МЕ/л', 'мЕд/л')).toBe(false);
  });

  it('адаптивная бинаризация корректно отделяет тёмный текст на градиентном фоне', () => {
    const w = 40;
    const h = 40;
    const gray = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Градиент фона от 220 до 90 + тёмная «буква» в центре
        const bg = Math.round(220 - (x / w) * 130);
        const isInk = x >= 18 && x <= 21 && y >= 15 && y <= 25;
        gray[y * w + x] = isInk ? 20 : bg;
      }
    }
    const bw = adaptiveThresholdGray(gray, w, h, 8, 12);
    expect(bw[20 * w + 20]).toBe(0);   // чернила
    expect(bw[5 * w + 5]).toBe(255);   // светлый фон
    expect(bw[5 * w + 35]).toBe(255);  // затенённый фон справа
  });

  it('mergeLabAiCandidates поддерживает односторонние референсы и bound', () => {
    const res = mergeLabAiCandidates(
      [{ code: 'ALT', name: 'АЛТ', value: 35, unit: 'U/L', confidence: 0.9 }],
      [{ code: 'ALT', name: 'АЛТ', value: 35, unit: 'Ед/л', refHigh: 41, confidence: 0.95 }],
      'АЛТ 35 Ед/л < 41',
    );
    expect(res.labs[0].refHigh).toBe(41);
    expect(res.enriched).toBe(1);

    const bounded = mergeLabAiCandidates(
      [],
      [{ code: 'FERRITIN', name: 'Ферритин', value: 1000, bound: '>', unit: 'нг/мл', confidence: 0.9 }],
      'Ферритин >1000 нг/мл',
    );
    expect(bounded.labs[0].bound).toBe('>');
  });

  it('исключает триместры беременности для небеременных и выбирает нужный триместр при отметке', () => {
    const tshRef = [
      'Взрослые небеременные: 0.4-4.0 мЕд/л',
      '1 триместр беременности: 0.1-2.5 мЕд/л',
      '2 триместр беременности: 0.2-3.0 мЕд/л',
      '3 триместр беременности: 0.3-3.0 мЕд/л',
    ].join('; ');
    expect(parseContextualReference(tshRef, [], { sex: 'female', age: 29 })).toMatchObject({ low: 0.4, high: 4.0 });
    expect(parseContextualReference(tshRef, [], { sex: 'female', age: 29, pregnant: true, trimester: 1 })).toMatchObject({ low: 0.1, high: 2.5 });
    expect(parseContextualReference(tshRef, [], { sex: 'female', age: 29, pregnant: true, trimester: 3 })).toMatchObject({ low: 0.3, high: 3.0 });
  });

  it('учитывает постменопаузу и отдельную единицу внутри комментария «Смотри текст»', () => {
    const fshRef = [
      'Фолликулярная фаза: 3.5-12.5',
      'Лютеиновая фаза: 1.7-7.7',
      'Постменопауза: 25.8-134.8',
    ].join('; ');
    expect(parseContextualReference(fshRef, [], { sex: 'female', age: 30, cyclePhase: 'follicular' })).toMatchObject({ low: 3.5, high: 12.5 });
    expect(parseContextualReference(fshRef, [], { sex: 'female', age: 60, postmenopausal: true })).toMatchObject({ low: 25.8, high: 134.8 });

    // Комментарий содержит единицу пмоль/л, тогда как строка результата — пг/мл
    const commentParsed = parseContextualReference('Смотри текст', ['Биологические референсные интервалы: 110-440 пмоль/л'], { sex: 'male' });
    expect(commentParsed).toMatchObject({ low: 110, high: 440, refUnit: 'пмоль/л' });

    const adapted = adaptLabMeasurementAndRef({
      code: 'E2',
      value: 30,
      unit: 'pg/mL',
      refLow: commentParsed.low,
      refHigh: commentParsed.high,
      refUnit: commentParsed.refUnit,
    });
    expect(adapted.unit).toBe('pg/mL');
    expect(adapted.value).toBe(30);
    // 110–440 пмоль/л / 3.671 ≈ 29.96–119.86 пг/мл
    expect(adapted.refLow).toBeCloseTo(110 / 3.671, 0);
    expect(adapted.refHigh).toBeCloseTo(440 / 3.671, 0);
    expect(adapted.isAbnormal).toBe(false);
  });
});
