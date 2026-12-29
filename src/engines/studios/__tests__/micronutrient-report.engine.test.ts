import { describe, expect, it } from 'vitest';
import {
  MICRONUTRIENT_NORMS,
  buildMicronutrientReport,
  foodsToCloseGap,
  type MicronutrientDayInput,
  type MicronutrientReportInput,
  type MicronutrientReportResult,
} from '../micronutrient-report.engine';

const FULL_MICROS: Record<string, number> = {
  VitC: 90,
  VitD: 15,
  VitB12: 2.4,
  VitB9: 400,
  Fe: 8,
  Ca: 1000,
  Mg: 420,
  Zn: 11,
  K: 3400,
  Na: 1500,
};

function day(date: string, micros?: Record<string, number>): MicronutrientDayInput {
  return { date, items: [{ name: 'Рацион', ...(micros ? { micros } : {}) }] };
}

function itemOf(r: MicronutrientReportResult, id: string) {
  const found = r.items.find((i) => i.id === id);
  if (!found) throw new Error(`нет пункта ${id}`);
  return found;
}

describe('MICRONUTRIENT_NORMS — курируемая таблица ориентиров', () => {
  it('10 нутриентов, единый источник NIH ODS / EU NRV 2019 (ориентир), ключевые значения', () => {
    const ids = [...new Set(MICRONUTRIENT_NORMS.map((n) => n.id))];
    expect(ids).toHaveLength(10);
    expect(MICRONUTRIENT_NORMS.every((n) => n.source === 'NIH ODS / EU NRV 2019 (ориентир)')).toBe(true);
    expect(MICRONUTRIENT_NORMS.every((n) => n.rda > 0 && n.label.length > 0 && n.unit.length > 0)).toBe(true);

    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'vitamin_c', sex: 'male', rda: 90 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'vitamin_c', sex: 'female', rda: 75 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'vitamin_d', rda: 15 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'vitamin_b12', rda: 2.4 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'folate', rda: 400 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'iron', sex: 'male', rda: 8 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'iron', sex: 'female', rda: 18 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'calcium', rda: 1000 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'magnesium', sex: 'male', rda: 420 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'zinc', sex: 'male', rda: 11 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'zinc', sex: 'female', rda: 8 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'potassium', sex: 'male', rda: 3400 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'potassium', sex: 'female', rda: 2600 }));
    expect(MICRONUTRIENT_NORMS).toContainEqual(expect.objectContaining({ id: 'sodium', upper: 2300 }));
  });
});

describe('buildMicronutrientReport — средние только по дням с данными', () => {
  it('2 дня полных микро + 1 день без микро → средние по 2 дням, все пункты ok', () => {
    const r = buildMicronutrientReport({
      days: [day('2026-12-28', FULL_MICROS), day('2026-12-29', FULL_MICROS), day('2026-12-30')],
    });
    expect(r.hasData).toBe(true);
    expect(r.days).toBe(2);
    expect(r.missingData).toEqual([]);
    expect(r.items).toHaveLength(10);
    for (const item of r.items) {
      expect(item.status).toBe('ok');
      expect(item.pct).toBe(100);
      expect(item.gap).toBe(0);
      expect(item.foods).toEqual([]);
      expect(item.source).toBe('NIH ODS / EU NRV 2019 (ориентир)');
    }
    const vitC = itemOf(r, 'vitamin_c');
    expect(vitC.avg).toBe(90);
    expect(vitC.norm).toBe(90);
    expect(r.notes[0]).toContain('2 дн.');
    expect(r.notes[0]).toContain('пропуски не считаются нулём');
    expect(r.notes.some((n) => n.includes('Не диагноз'))).toBe(true);
  });

  it('дефицит кальция 500 из 1000 → low, pct 50, gap 500, список продуктов не пуст', () => {
    const micros = { ...FULL_MICROS, Ca: 500 };
    const r = buildMicronutrientReport({
      days: [day('2026-12-28', micros), day('2026-12-29', micros), day('2026-12-30')],
    });
    const ca = itemOf(r, 'calcium');
    expect(ca.avg).toBe(500);
    expect(ca.norm).toBe(1000);
    expect(ca.pct).toBe(50);
    expect(ca.status).toBe('low');
    expect(ca.gap).toBe(500);
    expect(ca.foods.length).toBeGreaterThan(0);
    expect(ca.foods.length).toBeLessThanOrEqual(4);
    expect(ca.foods.every((f) => typeof f === 'string' && f.trim().length > 0)).toBe(true);
  });

  it('без данных о микро: hasData=false, days=0, все пункты no_data, missingData полный', () => {
    const r = buildMicronutrientReport({ days: [day('2026-12-28'), day('2026-12-29', {})] });
    expect(r.hasData).toBe(false);
    expect(r.days).toBe(0);
    expect(r.items).toHaveLength(10);
    expect(
      r.items.every((i) => i.status === 'no_data' && i.avg === 0 && i.pct === 0 && i.gap === 0 && i.foods.length === 0),
    ).toBe(true);
    expect(r.missingData).toHaveLength(10);
    expect(r.missingData).toContain('vitamin_d');
    expect(r.missingData).toContain('folate');
    expect(r.notes[0]).toContain('пропуски не считаются нулём');

    const empty = buildMicronutrientReport({ days: [] });
    expect(empty.hasData).toBe(false);
    expect(empty.days).toBe(0);
    expect(empty.items).toHaveLength(10);
    expect(empty.missingData).toHaveLength(10);
  });

  it('покрытие по нутриентам поштучно: день без нутриента не считается нулём', () => {
    const r = buildMicronutrientReport({
      days: [
        { date: '2026-12-28', items: [{ name: 'Фрукт', micros: { VitC: 100 } }] },
        {
          date: '2026-12-29',
          items: [
            { name: 'Фрукт', micros: { VitC: 50 } },
            { name: 'Рыба', micros: { VitD: 20 } },
          ],
        },
      ],
    });
    expect(r.days).toBe(2);
    expect(itemOf(r, 'vitamin_c').avg).toBe(75); // (100+50)/2, а не /3 и не с нулём
    expect(itemOf(r, 'vitamin_d').avg).toBe(20); // среднее по 1 дню с данными, не 10
    expect(r.missingData).not.toContain('vitamin_c');
    expect(r.missingData).not.toContain('vitamin_d');
    expect(r.missingData).toContain('iron');
  });

  it('алиасы ключей: длинные ключи micros, ключи amounts и канонические короткие', () => {
    const r = buildMicronutrientReport({
      days: [
        {
          date: '2026-12-28',
          items: [
            {
              name: 'Еда',
              micros: {
                vitamin_c_mg: 100,
                iron_mg: 12,
                vitamin_b9_mcg: 500,
                magnesium_mg: 400,
                vitamin_d_mcg: 20,
              },
            },
          ],
        },
        {
          date: '2026-12-29',
          items: [
            {
              name: 'Еда',
              amounts: { VitC: 80, Fe: 6, folate_mcg: 300, Mg: 200, vitamin_b12_mcg: 3 },
            },
          ],
        },
      ],
    });
    expect(r.days).toBe(2);
    const vc = itemOf(r, 'vitamin_c');
    expect(vc.avg).toBe(90); // (100+80)/2
    expect(vc.status).toBe('ok');
    const fe = itemOf(r, 'iron');
    expect(fe.avg).toBe(9); // (12+6)/2
    expect(fe.status).toBe('ok');
    expect(itemOf(r, 'folate').avg).toBe(400);
    expect(itemOf(r, 'magnesium').avg).toBe(300);
    expect(itemOf(r, 'magnesium').status).toBe('low');
    expect(itemOf(r, 'vitamin_d').avg).toBe(20);
    expect(itemOf(r, 'vitamin_b12').avg).toBe(3);
  });
});

describe('buildMicronutrientReport — верхний предел, пол/возраст, переопределения', () => {
  it('превышение верхнего предела → high, gap=0, без списка продуктов', () => {
    const micros = { ...FULL_MICROS, Na: 3000, VitC: 2500 };
    const r = buildMicronutrientReport({ days: [day('2026-12-28', micros), day('2026-12-29', micros)] });
    const na = itemOf(r, 'sodium');
    expect(na.status).toBe('high');
    expect(na.avg).toBe(3000);
    expect(na.pct).toBe(200);
    expect(na.gap).toBe(0);
    expect(na.foods).toEqual([]);

    const vc = itemOf(r, 'vitamin_c');
    expect(vc.status).toBe('high');
    expect(vc.avg).toBe(2500);
    expect(vc.gap).toBe(0);

    const boundary = buildMicronutrientReport({
      days: [day('2026-12-28', { ...FULL_MICROS, Na: 2300 }), day('2026-12-29', { ...FULL_MICROS, Na: 2300 })],
    });
    expect(itemOf(boundary, 'sodium').status).toBe('ok'); // ровно upper — ещё не превышение
  });

  it('пол и возраст: железо 8/18/8, витамин C 90/75, магний по возрасту', () => {
    const iron = (sex?: 'male' | 'female', age?: number) =>
      itemOf(buildMicronutrientReport({ days: [day('2026-12-28', { Fe: 10 })], sex, age }), 'iron');

    const male = iron();
    expect(male.norm).toBe(8);
    expect(male.status).toBe('ok');
    expect(male.pct).toBe(125);

    const female30 = iron('female', 30);
    expect(female30.norm).toBe(18);
    expect(female30.status).toBe('low');
    expect(female30.gap).toBe(8);
    expect(female30.pct).toBe(56);

    const female55 = iron('female', 55);
    expect(female55.norm).toBe(8);
    expect(female55.status).toBe('ok');

    const femaleNoAge = iron('female');
    expect(femaleNoAge.norm).toBe(18);
    expect(femaleNoAge.status).toBe('low');

    const vitC = (sex: 'male' | 'female') =>
      itemOf(buildMicronutrientReport({ days: [day('2026-12-28', { VitC: 80 })], sex }), 'vitamin_c');
    expect(vitC('male').norm).toBe(90);
    expect(vitC('male').status).toBe('low');
    expect(vitC('female').norm).toBe(75);
    expect(vitC('female').status).toBe('ok');

    const mgMale25 = itemOf(
      buildMicronutrientReport({ days: [day('2026-12-28', { Mg: 400 })], sex: 'male', age: 25 }),
      'magnesium',
    );
    expect(mgMale25.norm).toBe(400);
    expect(mgMale25.status).toBe('ok');
    const mgMale40 = itemOf(
      buildMicronutrientReport({ days: [day('2026-12-28', { Mg: 400 })], sex: 'male', age: 40 }),
      'magnesium',
    );
    expect(mgMale40.norm).toBe(420);
    expect(mgMale40.status).toBe('low');
    expect(mgMale40.gap).toBe(20);
    const mgFemale25 = itemOf(
      buildMicronutrientReport({ days: [day('2026-12-28', { Mg: 310 })], sex: 'female', age: 25 }),
      'magnesium',
    );
    expect(mgFemale25.norm).toBe(310);
    expect(mgFemale25.status).toBe('ok');
  });

  it('targetOverrides: меняет цель/статус, помечает источник, игнорирует мусор; заметка в notes', () => {
    const r = buildMicronutrientReport({
      days: [
        day('2026-12-28', { ...FULL_MICROS, VitD: 15, Fe: 10 }),
        day('2026-12-29', { ...FULL_MICROS, VitD: 15, Fe: 10 }),
      ],
      sex: 'male',
      targetOverrides: { vitamin_d: 30, Fe: 5, unknown_nutrient: 10, Ca: 0, Zn: Number.NaN },
    });
    const d = itemOf(r, 'vitamin_d');
    expect(d.norm).toBe(30);
    expect(d.pct).toBe(50);
    expect(d.status).toBe('low');
    expect(d.gap).toBe(15);
    expect(d.source).toContain('переопределено');

    const fe = itemOf(r, 'iron');
    expect(fe.norm).toBe(5);
    expect(fe.status).toBe('ok');

    const ca = itemOf(r, 'calcium');
    expect(ca.norm).toBe(1000);
    expect(ca.source).not.toContain('переопределено');
    expect(itemOf(r, 'zinc').norm).toBe(11);

    expect(r.notes.some((n) => n.includes('Переопределённые цели'))).toBe(true);
    expect(r.notes.some((n) => n.includes('vitamin_d'))).toBe(true);
  });

  it('невалидные значения и даты игнорируются, без NaN и исключений', () => {
    const r = buildMicronutrientReport({
      days: [
        { date: 'not-a-date', items: [{ name: 'x', micros: { VitC: 90 } }] },
        { date: '2026-12-28', items: [{ name: 'x', micros: { VitC: -10, Fe: Number.NaN, Ca: 500 } }] },
      ],
    });
    expect(r.days).toBe(1);
    expect(r.hasData).toBe(true);
    const ca = itemOf(r, 'calcium');
    expect(ca.avg).toBe(500);
    expect(ca.status).toBe('low');
    expect(itemOf(r, 'vitamin_c').status).toBe('no_data');
    expect(itemOf(r, 'iron').status).toBe('no_data');
    expect(r.missingData).toContain('vitamin_c');
    expect(r.missingData).toContain('iron');
    const nums = r.items.flatMap((i) => [i.avg, i.norm, i.pct, i.gap]);
    expect(nums.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('детерминизм: одинаковый ввод → одинаковый JSON', () => {
    const input: MicronutrientReportInput = {
      days: [day('2026-12-28', FULL_MICROS), day('2026-12-29', { ...FULL_MICROS, Ca: 400 })],
      sex: 'female',
      age: 32,
    };
    expect(JSON.stringify(buildMicronutrientReport(input))).toBe(JSON.stringify(buildMicronutrientReport(input)));
  });
});

describe('foodsToCloseGap', () => {
  it('список продуктов из FOOD_DB через nutrient-gap-filler: 1–4 названия, детерминирован', () => {
    for (const id of [
      'iron',
      'vitamin_c',
      'vitamin_d',
      'calcium',
      'potassium',
      'magnesium',
      'zinc',
      'folate',
      'vitamin_b12',
    ]) {
      const list = foodsToCloseGap(id);
      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(4);
      expect(list.every((n) => typeof n === 'string' && n.trim().length > 0)).toBe(true);
      expect(foodsToCloseGap(id)).toEqual(list);
    }
  });

  it('алиасы: vitamin_b9 → folate; натрий и неизвестный id → пусто', () => {
    expect(foodsToCloseGap('vitamin_b9')).toEqual(foodsToCloseGap('folate'));
    expect(foodsToCloseGap('sodium')).toEqual([]);
    expect(foodsToCloseGap('unknown_xyz')).toEqual([]);
    expect(foodsToCloseGap('')).toEqual([]);
  });
});
