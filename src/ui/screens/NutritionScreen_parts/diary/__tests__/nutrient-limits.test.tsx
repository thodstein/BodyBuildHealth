import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  SODIUM_LIMIT_MG,
  evaluateNutrientLimits,
  formatLimitWarnings,
  satFatLimitGrams,
  sugarLimitGrams,
} from '../nutrient-limits';
import { NutrientLimitsCard } from '../NutrientLimitsCard';

describe('nutrient-limits: пороги WHO', () => {
  it('сахар <10% энергии: 2000 ккал → 50 г, насыщенные жиры <10% → 22.2 г', () => {
    expect(sugarLimitGrams(2000)).toBe(50);
    expect(satFatLimitGrams(2000)).toBe(22.2);
    expect(SODIUM_LIMIT_MG).toBe(2300);
  });

  it('без цели считает от 2500 ккал и не отдаёт 0/NaN', () => {
    expect(sugarLimitGrams(undefined)).toBe(62.5);
    expect(sugarLimitGrams(0)).toBe(62.5);
    expect(satFatLimitGrams(-100)).toBe(27.8);
  });
});

describe('nutrient-limits: оценка дня', () => {
  it('без позиций — честное «нет данных», не нули', () => {
    const rows = evaluateNutrientLimits([], { kcalTarget: 2000 });
    expect(rows.map((r) => r.id)).toEqual(['sodium', 'sugar', 'satFat']);
    for (const row of rows) {
      expect(row.value).toBeNull();
      expect(row.pct).toBeNull();
      expect(row.status).toBe('unknown');
      expect(row.overBy).toBeNull();
    }
  });

  it('суммирует канонические ключи и нормализует алиасы', () => {
    const items = [
      { micros: { sugar_g: 12.5, saturated_fat_g: 3.2, sodium_mg: 600 } },
      { micros: { sugars: 7.5, SatFat: 2.3, Na: 450 } },
      { micros: { saturated_fat_mg: 500, sodium_g: 0.25 } },
    ];
    const byId = Object.fromEntries(evaluateNutrientLimits(items, { kcalTarget: 2000 }).map((r) => [r.id, r]));
    expect(byId.sugar.value).toBe(20);
    expect(byId.sugar.knownItems).toBe(2);
    expect(byId.sugar.partial).toBe(true);
    expect(byId.satFat.value).toBe(6); // 3.2 + 2.3 + 0.5 г из мг
    expect(byId.sodium.value).toBe(1300); // 600 + 450 + 250 мг из г
    expect(byId.sodium.status).toBe('ok');
  });

  it('граница лимита: ровно 50 г сахара — ещё ок, 50.1 г — превышение', () => {
    const atLimit = evaluateNutrientLimits([{ micros: { sugar_g: 50 } }], { kcalTarget: 2000 });
    const sugarOk = atLimit.find((r) => r.id === 'sugar')!;
    expect(sugarOk.status).toBe('ok');
    expect(sugarOk.pct).toBe(100);
    expect(sugarOk.overBy).toBeNull();

    const over = evaluateNutrientLimits([{ micros: { sugar_g: 50.1 } }], { kcalTarget: 2000 });
    const sugarOver = over.find((r) => r.id === 'sugar')!;
    expect(sugarOver.status).toBe('over');
    expect(sugarOver.overBy).toBe(0.1);
    expect(formatLimitWarnings(over).join(' ')).toContain('Сахар');
  });

  it('натрий — лимит «не больше»: 2301 мг → превышение', () => {
    const rows = evaluateNutrientLimits([{ micros: { sodium_mg: 2301 } }], { kcalTarget: 2000 });
    const sodium = rows.find((r) => r.id === 'sodium')!;
    expect(sodium.status).toBe('over');
    expect(sodium.overBy).toBe(1);
    expect(sodium.hint).toContain('2300');
  });

  it('явный ноль с этикетки — это данные (0 г), а не «нет данных»', () => {
    const rows = evaluateNutrientLimits([{ micros: { sugar_g: 0 } }], { kcalTarget: 2000 });
    const sugar = rows.find((r) => r.id === 'sugar')!;
    expect(sugar.value).toBe(0);
    expect(sugar.status).toBe('ok');
    expect(sugar.knownItems).toBe(1);
  });

  it('если micros нет — натрий и насыщенные жиры берутся из FOOD_DB с учётом порции', () => {
    const rows = evaluateNutrientLimits([{ foodId: 'oats_dry', name: 'Овсяные хлопья (сухие)', qty: 100 }], {
      kcalTarget: 2000,
    });
    const sodium = rows.find((r) => r.id === 'sodium')!;
    // FOOD_DB oats_dry: Na = 2 мг/100 г.
    expect(sodium.value).toBe(2);
    expect(sodium.knownItems).toBe(1);
    // Сахар для крупы не выдумываем: в micros/FoodItem его нет — «нет данных».
    expect(rows.find((r) => r.id === 'sugar')!.value).toBeNull();
  });

  it('работает с meals-объектом дня', () => {
    const rows = evaluateNutrientLimits(
      {
        Завтрак: [{ micros: { sugar_g: 30 } }],
        Обед: [{ micros: { sugar_g: 25 } }],
      },
      { kcalTarget: 2000 },
    );
    const sugar = rows.find((r) => r.id === 'sugar')!;
    expect(sugar.value).toBe(55);
    expect(sugar.status).toBe('over');
    expect(sugar.knownItems).toBe(2);
  });
});

describe('NutrientLimitsCard', () => {
  it('показывает предупреждение о превышении и красную строку', () => {
    render(<NutrientLimitsCard items={[{ micros: { sugar_g: 65, sodium_mg: 900 } }]} kcalTarget={2000} />);
    expect(screen.getByRole('alert').textContent).toContain('Превышен ориентир');
    expect(screen.getByRole('alert').textContent).toContain('Сахар');
    const sugarRow = document.querySelector('[data-limit="sugar"]') as HTMLElement;
    expect(sugarRow.getAttribute('data-status')).toBe('over');
    expect(sugarRow.textContent).toContain('65 / 50 г');
  });

  it('без данных пишет «нет данных», а не 0', () => {
    render(<NutrientLimitsCard items={[]} kcalTarget={2000} />);
    expect(screen.getAllByText('нет данных').length).toBe(3);
    expect(document.body.textContent).not.toContain('0 / 2300');
  });
});
