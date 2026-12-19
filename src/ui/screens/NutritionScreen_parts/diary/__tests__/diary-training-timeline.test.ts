import { describe, expect, it } from 'vitest';
import { computeTrainingTimeline, parseTimeMin } from '../diary-training-timeline';

describe('parseTimeMin', () => {
  it('валидное HH:MM → минуты от полуночи', () => {
    expect(parseTimeMin('00:00')).toBe(0);
    expect(parseTimeMin('09:30')).toBe(570);
    expect(parseTimeMin('18:00')).toBe(1080);
    expect(parseTimeMin('23:59')).toBe(1439);
  });

  it('невалидное → null', () => {
    expect(parseTimeMin('')).toBeNull();
    expect(parseTimeMin('abc')).toBeNull();
    expect(parseTimeMin('24:00')).toBeNull();
    expect(parseTimeMin('12:60')).toBeNull();
    expect(parseTimeMin('12:5')).toBeNull();
    expect(parseTimeMin('12:00:00')).toBeNull();
    expect(parseTimeMin(null)).toBeNull();
    expect(parseTimeMin(undefined)).toBeNull();
    expect(parseTimeMin(123)).toBeNull();
  });
});

describe('computeTrainingTimeline', () => {
  it('распределяет белок/ккал по времени старта тренировки', () => {
    const timeline = computeTrainingTimeline(
      {
        Завтрак: [{ name: 'Овсянка', p: 30, kcal: 500, time: '08:00' }],
        Обед: [{ name: 'Курица', p: 40, kcal: 600, time: '13:00' }],
        Ужин: [{ name: 'Рыба', p: 50, kcal: 700, time: '19:30' }],
        // ровно в момент старта — уже «после»
        Перекус: [{ name: 'Протеин', p: 10, kcal: 120, time: '18:00' }],
      },
      '18:00',
    );
    expect(timeline).not.toBeNull();
    expect(timeline!.startTime).toBe('18:00');
    expect(timeline!.proteinBeforeG).toBe(70);
    expect(timeline!.proteinAfterG).toBe(60);
    expect(timeline!.kcalAfter).toBe(820);
    expect(timeline!.hasTimes).toBe(true);
  });

  it('lastMealBefore — максимальное время приёма строго до старта', () => {
    const timeline = computeTrainingTimeline(
      {
        Завтрак: [{ name: 'A', p: 10, kcal: 100, time: '08:00' }],
        Обед: [{ name: 'B', p: 10, kcal: 100, time: '13:15' }],
        Ужин: [{ name: 'C', p: 10, kcal: 100, time: '19:00' }],
      },
      '18:00',
    );
    expect(timeline!.lastMealBefore).toBe('13:15');
  });

  it('без времени у позиций — fallback по названию приёма', () => {
    const timeline = computeTrainingTimeline(
      {
        Завтрак: [{ name: 'Овсянка', p: 20, kcal: 400 }],
        'До тренировки': [{ name: 'Банан', p: 25, kcal: 200 }],
        'После тренировки': [{ name: 'Омлет', p: 35, kcal: 600 }],
      },
      '18:00',
    );
    expect(timeline!.proteinBeforeG).toBe(45);
    expect(timeline!.proteinAfterG).toBe(35);
    expect(timeline!.kcalAfter).toBe(600);
    expect(timeline!.hasTimes).toBe(false);
    expect(timeline!.lastMealBefore).toBeNull();
  });

  it('смешанно: timed-позиции задают hasTimes, нетимые идут по названию', () => {
    const timeline = computeTrainingTimeline(
      {
        Завтрак: [{ name: 'A', p: 30, kcal: 500, time: '08:00' }],
        'После тренировки': [{ name: 'B', p: 40, kcal: 550 }],
      },
      '18:00',
    );
    expect(timeline!.hasTimes).toBe(true);
    expect(timeline!.proteinBeforeG).toBe(30);
    expect(timeline!.proteinAfterG).toBe(40);
    expect(timeline!.lastMealBefore).toBe('08:00');
  });

  it('битое время старта → null', () => {
    expect(computeTrainingTimeline({ Завтрак: [{ p: 10 }] }, 'abc')).toBeNull();
    expect(computeTrainingTimeline({ Завтрак: [{ p: 10 }] }, '')).toBeNull();
    expect(computeTrainingTimeline({ Завтрак: [{ p: 10 }] }, '25:00')).toBeNull();
  });

  it('защитно пропускает не-массивы и битые позиции, округляет итог', () => {
    const dayMeals = {
      Завтрак: [{ name: 'A', p: 10.4, kcal: 100.6, time: '08:00' }, null, 'мусор'],
      Обед: 'не массив',
      Ужин: [{ name: 'B', p: 'x', kcal: undefined, time: '20:00' }],
    } as any;
    const timeline = computeTrainingTimeline(dayMeals, '18:00');
    expect(timeline!.proteinBeforeG).toBe(10);
    expect(timeline!.proteinAfterG).toBe(0);
    expect(timeline!.kcalAfter).toBe(0);
    expect(timeline!.hasTimes).toBe(true);
  });
});
