import { describe, it, expect } from 'vitest';
import { reconcileDay, type ReconMeal } from '../planner-day-reconciler';
import { RECON_MEAL_PROTEIN_CAP_G } from '../planner-day-limits';

/**
 * DATA-03: unit lock смешанных единиц в planner-day-reconciler.
 *
 * Смешанные единицы — осознанный контракт, а не баг:
 * - все PROTEIN_FLOOR_* (planner-day-limits) и пол ОСНОВНЫХ приёмов reconciler'а
 *   (mainProteinFloor / reconMainProteinFloorG) — ГРАММЫ ПРОДУКТА/ЕДЫ: 75 г курицы ≈ 23 г
 *   белка, 75 г яйца ≈ 10 г белка. Это относится и к PROTEIN_FLOOR_SNACK_*: 50 г перекуса —
 *   граммы еды, а не белка;
 * - внутренний пол proteinFloorByType для перекусов/peri/pre-sleep — ГРАММЫ БЕЛКА
 *   (в knob-коде переводятся в продукт по плотности);
 * - RECON_MEAL_PROTEIN_CAP_G — ГРАММЫ БЕЛКА (потолок РОСТА приёма, не срез).
 *
 * Переинтерпретация полов 1:1 в граммы белка запрещена: 75 г белка — это ~242 г курицы
 * или ~577 г яйца, то есть порции вырастают в 3–5 раз и больше (яйцо — почти ×8).
 * Такие порции ломают матрицу приёмов (бюджет тарелки/съедобность) и quality-guards
 * (порционные капы, клетчатка/жиры). Смена единиц — отдельная ре-калибровка канона.
 */

const mk = (id: string, role: string, amount: number, p: number, f: number, c: number): any => ({
  id,
  role,
  amount,
  p,
  f,
  c,
  kcal: Math.round(4 * p + 9 * f + 4 * c),
});

const snap = (_it: unknown, g: number): number => Math.max(0, Math.round(g / 5) * 5);

describe('DATA-03: единицы полов/капа reconciler', () => {
  it('mainProteinFloor=75 — ГРАММЫ ПРОДУКТА: курица и яйцо оба ≥75 г еды, белок разный по плотности', () => {
    // Курица 31 г Б/100 г, яйцо 13 г Б/100 г. Низкая цель дня заставляет срезать оба
    // продукта к полу. При полу в граммах белка курица встала бы на ~242 г, яйцо — на ~577 г.
    const meals: ReconMeal[] = [
      { type: 'lunch', items: [mk('chicken', 'protein', 300, 93, 10, 0), mk('rice', 'carb_slow', 50, 3, 0, 39)] },
      { type: 'dinner', items: [mk('egg', 'protein', 300, 39, 30, 3)] },
    ];
    const r = reconcileDay(
      meals,
      { kcal: 200, p: 10, f: 3, c: 10 },
      { mainProteinFloor: 75, mealProteinCap: RECON_MEAL_PROTEIN_CAP_G, snap, maxIter: 12 },
    );
    const chicken = r.meals[0].items.find((i) => i.id === 'chicken')!;
    const egg = r.meals[1].items.find((i) => i.id === 'egg')!;

    expect(chicken.amount).toBeGreaterThanOrEqual(75);
    expect(egg.amount).toBeGreaterThanOrEqual(75);
    // Не 75 г белка: иначе порции были бы 242/577 г продукта.
    expect(chicken.amount).toBeLessThan(100);
    expect(egg.amount).toBeLessThan(100);

    // Белок на выходе — по плотности продукта, а не равен полу.
    expect(chicken.p).toBeCloseTo(23.25, 0); // 75 г × 31 г/100 г
    expect(egg.p).toBeCloseTo(9.75, 0); // 75 г × 13 г/100 г
    expect(chicken.p).toBeGreaterThan(egg.p);
  });

  it('RECON_MEAL_PROTEIN_CAP_G=58 — ГРАММЫ БЕЛКА: позиция с 70 г белка заканчивает p ≤ 58, рост упирается в 58 г белка, не продукта', () => {
    // 70 г белка = 226 г курицы (31 г Б/100 г). Ниже капа позицию опускает НИЗКАЯ цель
    // дня (кап — потолок роста, не срез), но белок позиции сравнивается с капом в
    // граммах БЕЛКА: 58 г белка — это ~187 г курицы, а не 58 г продукта.
    const cutMeals: ReconMeal[] = [
      { type: 'lunch', items: [mk('chicken', 'protein', 226, 70.1, 8, 0), mk('rice', 'carb_slow', 50, 3, 0, 39)] },
    ];
    const cut = reconcileDay(
      cutMeals,
      { kcal: 300, p: 20, f: 5, c: 20 },
      { mainProteinFloor: 75, mealProteinCap: RECON_MEAL_PROTEIN_CAP_G, snap, maxIter: 12 },
    );
    const chicken = cut.meals[0].items.find((i) => i.id === 'chicken')!;
    expect(chicken.amount).toBeLessThan(226); // срез состоялся
    expect(chicken.p).toBeLessThanOrEqual(RECON_MEAL_PROTEIN_CAP_G);

    // Рост: 45 г белка (145 г курицы) при высокой цели. Кап — потолок именно БЕЛКА:
    // amount вырастает заметно выше 58 г ПРОДУКТА, а p останавливается на ≤58 г белка.
    const growMeals: ReconMeal[] = [{ type: 'lunch', items: [mk('chicken', 'protein', 145, 45, 4.5, 0)] }];
    const grow = reconcileDay(
      growMeals,
      { kcal: 500, p: 80, f: 10, c: 20 },
      { mainProteinFloor: 75, mealProteinCap: RECON_MEAL_PROTEIN_CAP_G, snap, maxIter: 12 },
    );
    const grown = grow.meals[0].items[0];
    expect(grown.p).toBeGreaterThan(45); // рост был
    expect(grown.p).toBeLessThanOrEqual(RECON_MEAL_PROTEIN_CAP_G);
    expect(grown.amount).toBeGreaterThan(RECON_MEAL_PROTEIN_CAP_G); // кап не про граммы продукта
  });
});
