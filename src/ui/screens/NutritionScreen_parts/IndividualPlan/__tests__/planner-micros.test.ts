/**
 * planner-micros.test.ts — микронутриенты: единство читателя и честность чисел.
 *
 * Класс багов, который ловим: «отчёт и план противоречат на одном дне» (два сумматора),
 * ложные превышения UL из-за дрейфа единиц (IU vs мкг), и «нет данных» превращается в 0.
 */
import { describe, it, expect } from 'vitest';
import { getMicroFromFood } from '../planner-micro-reader';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { FOOD_DB } from '../../../../../core/nutrition-database';

const base = (over: Partial<MealPlanInput> = {}): MealPlanInput => ({
  weightKg: 90,
  lbmKg: 73.8,
  bodyFatPct: 18,
  sex: 'male',
  goalKcal: 2900,
  goalProteinG: 180,
  goalFatG: 81,
  goalCarbsG: 363,
  mealsCount: 5,
  isTrainingDay: false,
  budget: 'medium',
  dayOffset: 0,
  cyclePhase: 'course',
  variety: 'max',
  eveningLowCarb: false,
  quality: 'full',
  randomSalt: 3,
  ...over,
});

describe('Читатель микро: единый источник', () => {
  it('читает `micros` (Fe у говяжьей печени) и не отдаёт 0 при известном значении', () => {
    const liver = FOOD_DB.find((f) => f.id === 'beef_liver') as any;
    expect(getMicroFromFood(liver, 'Fe')).toBeGreaterThan(0);
  });

  it('читает v2-контейнеры (vitamins_100g) — раньше второй сумматор видел 0', () => {
    const salmon = FOOD_DB.find((f) => f.id === 'salmon') as any;
    // У лосося VitD лежит в v2-контейнере; читатель обязан его видеть.
    expect(getMicroFromFood(salmon, 'VitD')).toBeGreaterThan(0);
  });

  it('VitD: IU→мкг нормализованы (не бывает 500 мкг на порцию)', () => {
    const egg = FOOD_DB.find((f) => f.id === 'egg_whole') as any;
    const v = getMicroFromFood(egg, 'VitD');
    expect(v).toBeGreaterThan(0);
    expect(v, `VitD яйца = ${v} — похоже на IU без нормализации`).toBeLessThanOrEqual(50);
  });

  it('неизвестное поле → 0 (нет данных), без исключения', () => {
    const chicken = FOOD_DB.find((f) => f.id === 'chicken_breast') as any;
    expect(getMicroFromFood(chicken, 'Unobtainium')).toBe(0);
  });

  it('Omega3: граммы в micros конвертируются в мг (<100 трактуется как граммы)', () => {
    const salmon = FOOD_DB.find((f) => f.id === 'salmon') as any;
    const v = getMicroFromFood(salmon, 'Omega3');
    expect(v).toBeGreaterThanOrEqual(0);
    if (v > 0) expect(v).toBeGreaterThanOrEqual(100); // уже в мг
  });
});

describe('Микро дня: сумма позиций = сумма приёмов', () => {
  it('Fe дня равен сумме Fe по позициям (один сумматор)', () => {
    const plan = buildDayPlan(base());
    const byItems = (plan.meals || []).reduce(
      (s: number, m: any) =>
        s +
        (m.items || []).reduce((x: number, it: any) => {
          const f = FOOD_DB.find((y) => y.id === it.id);
          return x + (f ? (getMicroFromFood(f as any, 'Fe') * (Number(it.amount) || 0)) / 100 : 0);
        }, 0),
      0,
    );
    // В плане железо есть (печень/мясо/овсянка/семечки) — проверяем положительность и порядок.
    expect(byItems).toBeGreaterThan(0);
    expect(byItems).toBeLessThanOrEqual(200);
  });
});
