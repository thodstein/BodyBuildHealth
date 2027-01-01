import { describe, expect, it } from 'vitest';
import {
  NUTRI_SCORE_2023_NOTE,
  NUTRI_SCORE_2023_FIELD_LABELS,
  NUTRI_SCORE_2023_THRESHOLDS,
  computeNutriScore2023,
  nutriScore2023GradeForScore,
  type NutriScore2023Input,
} from '../nutri-score-2023.engine';

const BASE: NutriScore2023Input = {
  energyKj: 0,
  sugarsG: 0,
  satFatG: 0,
  saltG: 0,
  proteinG: 0,
  fiberG: 0,
  fruitsVegNutsPct: 0,
};

const all = (overrides: Partial<NutriScore2023Input>): NutriScore2023Input => ({ ...BASE, ...overrides });

describe('computeNutriScore2023 — пороги отрицательных компонентов (таблица 2023)', () => {
  it('энергия (кДж/100 г): 0 ≤335 … 10 >3350', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [335, 0],
      [335.1, 1],
      [670, 1],
      [670.1, 2],
      [1340, 3],
      [3350, 9],
      [3351, 10],
    ];
    for (const [energyKj, expected] of cases) {
      const res = computeNutriScore2023(all({ energyKj }));
      expect(res.points?.energy, `energyKj=${energyKj}`).toBe(expected);
      expect(res.points?.negative).toBe(expected);
      expect(res.score).toBe(expected);
    }
    expect(NUTRI_SCORE_2023_THRESHOLDS.energyKj).toHaveLength(10);
  });

  it('сахара (г/100 г): 0 ≤3,4 … 15 >51', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [3.4, 0],
      [3.5, 1],
      [6.8, 1],
      [6.9, 2],
      [10, 2],
      [10.1, 3],
      [14, 3],
      [14.1, 4],
      [17, 4],
      [17.1, 5],
      [20, 5],
      [20.1, 6],
      [24, 6],
      [24.1, 7],
      [27, 7],
      [27.1, 8],
      [31, 8],
      [31.1, 9],
      [34, 9],
      [34.1, 10],
      [37, 10],
      [37.1, 11],
      [41, 11],
      [41.1, 12],
      [44, 12],
      [44.1, 13],
      [48, 13],
      [48.1, 14],
      [51, 14],
      [51.1, 15],
    ];
    for (const [sugarsG, expected] of cases) {
      const res = computeNutriScore2023(all({ sugarsG }));
      expect(res.points?.sugars, `sugarsG=${sugarsG}`).toBe(expected);
    }
    expect(NUTRI_SCORE_2023_THRESHOLDS.sugarsG).toHaveLength(15);
  });

  it('насыщенные жиры (г/100 г): 0 ≤1 … 10 >10', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1.1, 1],
      [2, 1],
      [2.1, 2],
      [10, 9],
      [10.1, 10],
    ];
    for (const [satFatG, expected] of cases) {
      const res = computeNutriScore2023(all({ satFatG }));
      expect(res.points?.satFat, `satFatG=${satFatG}`).toBe(expected);
    }
    expect(NUTRI_SCORE_2023_THRESHOLDS.satFatG).toHaveLength(10);
  });

  it('соль (г/100 г): 0 ≤0,2 … 20 >4', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [0.2, 0],
      [0.21, 1],
      [0.4, 1],
      [0.5, 2],
      [2, 9],
      [2.1, 10],
      [3, 14],
      [4, 19],
      [4.01, 20],
    ];
    for (const [saltG, expected] of cases) {
      const res = computeNutriScore2023(all({ saltG }));
      expect(res.points?.salt, `saltG=${saltG}`).toBe(expected);
    }
    expect(NUTRI_SCORE_2023_THRESHOLDS.saltG).toHaveLength(20);
  });
});

describe('computeNutriScore2023 — пороги положительных компонентов (таблица 2023)', () => {
  it('белок (г/100 г): 0 ≤2,4 … 7 >17', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [2.4, 0],
      [2.5, 1],
      [4.8, 1],
      [4.9, 2],
      [7.2, 2],
      [7.3, 3],
      [9.6, 3],
      [9.7, 4],
      [12, 4],
      [12.1, 5],
      [14, 5],
      [14.1, 6],
      [17, 6],
      [17.1, 7],
    ];
    for (const [proteinG, expected] of cases) {
      const res = computeNutriScore2023(all({ proteinG }));
      expect(res.points?.protein, `proteinG=${proteinG}`).toBe(expected);
      expect(res.proteinCounted).toBe(true);
      expect(res.points?.positive).toBe(expected);
    }
    expect(NUTRI_SCORE_2023_THRESHOLDS.proteinG).toHaveLength(7);
  });

  it('клетчатка (г/100 г): 0 ≤3,0 … 5 >7,4', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [3, 0],
      [3.1, 1],
      [4.1, 1],
      [4.2, 2],
      [5.2, 2],
      [5.3, 3],
      [6.3, 3],
      [6.4, 4],
      [7.4, 4],
      [7.5, 5],
    ];
    for (const [fiberG, expected] of cases) {
      const res = computeNutriScore2023(all({ fiberG }));
      expect(res.points?.fiber, `fiberG=${fiberG}`).toBe(expected);
    }
    expect(NUTRI_SCORE_2023_THRESHOLDS.fiberG).toHaveLength(5);
  });

  it('фрукты/овощи/бобовые (%): 0 <40, 1 40–60, 2 60–80, 5 ≥80', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [39.9, 0],
      [40, 1],
      [59.9, 1],
      [60, 2],
      [79.9, 2],
      [80, 5],
      [100, 5],
    ];
    for (const [fruitsVegNutsPct, expected] of cases) {
      const res = computeNutriScore2023(all({ fruitsVegNutsPct }));
      expect(res.points?.fruits, `pct=${fruitsVegNutsPct}`).toBe(expected);
    }
  });
});

describe('computeNutriScore2023 — правило N ≥ 11 и грейды', () => {
  it('N = 10 (< 11): белок засчитывается', () => {
    // соль 2,0 → 9 баллов; сахара 3,5 → 1 балл; N = 10; белок 20 г → 7 баллов.
    const res = computeNutriScore2023(all({ saltG: 2, sugarsG: 3.5, proteinG: 20 }));
    expect(res.points?.negative).toBe(10);
    expect(res.points?.protein).toBe(7);
    expect(res.proteinCounted).toBe(true);
    expect(res.points?.positive).toBe(7);
    expect(res.score).toBe(3);
    expect(res.grade).toBe('C');
  });

  it('N = 11 (≥ 11): белок не засчитывается', () => {
    // соль 2,1 → 10 баллов; сахара 3,5 → 1 балл; N = 11; белок 20 г дал бы 7.
    const res = computeNutriScore2023(all({ saltG: 2.1, sugarsG: 3.5, proteinG: 20 }));
    expect(res.points?.negative).toBe(11);
    expect(res.points?.protein).toBe(7);
    expect(res.proteinCounted).toBe(false);
    expect(res.points?.positive).toBe(0);
    expect(res.score).toBe(11);
    expect(res.grade).toBe('D');
  });

  it('N ≥ 11: клетчатка и фрукты остаются, даже если белок большой', () => {
    const res = computeNutriScore2023(
      all({ saltG: 2.1, sugarsG: 3.5, proteinG: 20, fiberG: 7.5, fruitsVegNutsPct: 80 }),
    );
    expect(res.points?.negative).toBe(11);
    expect(res.points?.fiber).toBe(5);
    expect(res.points?.fruits).toBe(5);
    expect(res.proteinCounted).toBe(false);
    expect(res.points?.positive).toBe(10);
    expect(res.score).toBe(1);
    expect(res.grade).toBe('B');
  });

  it('границы грейдов: A ≤ 0, B 1–2, C 3–10, D 11–18, E ≥ 19', () => {
    // score = N − P при P = 0.
    expect(computeNutriScore2023(all({})).score).toBe(0);
    expect(computeNutriScore2023(all({})).grade).toBe('A');

    const scoreToInput: Array<[number, NutriScore2023Input, string]> = [
      [1, all({ sugarsG: 3.5 }), 'B'],
      [2, all({ sugarsG: 6.9 }), 'B'],
      [3, all({ sugarsG: 10.1 }), 'C'],
      [10, all({ sugarsG: 34.1 }), 'C'],
      [11, all({ sugarsG: 37.1 }), 'D'],
      [18, all({ saltG: 3.7 }), 'D'],
      [19, all({ saltG: 3.9 }), 'E'],
    ];
    for (const [expectedScore, input, expectedGrade] of scoreToInput) {
      const res = computeNutriScore2023(input);
      expect(res.score, `score=${expectedScore}`).toBe(expectedScore);
      expect(res.grade, `score=${expectedScore}`).toBe(expectedGrade);
    }

    // Отрицательный итог (много белка при малом N) — тоже A.
    const negative = computeNutriScore2023(all({ saltG: 0.5, proteinG: 17.1 }));
    expect(negative.score).toBe(-5);
    expect(negative.grade).toBe('A');
  });

  it('nutriScore2023GradeForScore повторяет границы классов', () => {
    expect(nutriScore2023GradeForScore(-12)).toBe('A');
    expect(nutriScore2023GradeForScore(0)).toBe('A');
    expect(nutriScore2023GradeForScore(1)).toBe('B');
    expect(nutriScore2023GradeForScore(2)).toBe('B');
    expect(nutriScore2023GradeForScore(3)).toBe('C');
    expect(nutriScore2023GradeForScore(10)).toBe('C');
    expect(nutriScore2023GradeForScore(11)).toBe('D');
    expect(nutriScore2023GradeForScore(18)).toBe('D');
    expect(nutriScore2023GradeForScore(19)).toBe('E');
  });
});

describe('computeNutriScore2023 — ккал → кДж, нехватка полей, детерминизм', () => {
  it('kcal пересчитывается в кДж ×4,184 и помечается energyFromKcal', () => {
    const fromKcal = computeNutriScore2023({ ...BASE, energyKj: undefined, kcal: 100 });
    const fromKj = computeNutriScore2023(all({ energyKj: 100 * 4.184 }));
    expect(fromKcal.points?.energy).toBe(1);
    expect(fromKcal.points).toEqual(fromKj.points);
    expect(fromKcal.score).toBe(fromKj.score);
    expect(fromKcal.energyFromKcal).toBe(true);
    expect(fromKj.energyFromKcal).toBe(false);

    expect(computeNutriScore2023({ ...BASE, energyKj: undefined, kcal: 210 }).points?.energy).toBe(2);
  });

  it('если переданы и кДж, и ккал — приоритет у кДж', () => {
    const res = computeNutriScore2023(all({ energyKj: 335, kcal: 1000 }));
    expect(res.points?.energy).toBe(0);
    expect(res.energyFromKcal).toBe(false);
  });

  it('пустой ввод: grade/score/points = null, missing перечисляет все поля', () => {
    const res = computeNutriScore2023({});
    expect(res.grade).toBeNull();
    expect(res.score).toBeNull();
    expect(res.points).toBeNull();
    expect(res.missing).toEqual(['energy', 'sugars', 'satFat', 'salt', 'protein', 'fiber', 'fruitsVegNutsPct']);
    expect(res.official).toBe(false);
    expect(res.note).toBe(NUTRI_SCORE_2023_NOTE);
    expect(Object.keys(NUTRI_SCORE_2023_FIELD_LABELS)).toEqual(res.missing);
  });

  it('частичные данные: перечислены только недостающие поля, грейд не выдумывается', () => {
    const res = computeNutriScore2023({ kcal: 200, proteinG: 10, fiberG: 5 });
    expect(res.grade).toBeNull();
    expect(res.score).toBeNull();
    expect(res.points).toBeNull();
    expect(res.missing).toEqual(['sugars', 'satFat', 'salt', 'fruitsVegNutsPct']);
    expect(res.energyFromKcal).toBe(false);
    expect(res.proteinCounted).toBe(false);
  });

  it('отрицательные/нечисловые значения и доля >100 % считаются отсутствующими', () => {
    const neg = computeNutriScore2023(all({ sugarsG: -1 }));
    expect(neg.grade).toBeNull();
    expect(neg.missing).toEqual(['sugars']);

    const nan = computeNutriScore2023(all({ saltG: Number.NaN }));
    expect(nan.grade).toBeNull();
    expect(nan.missing).toEqual(['salt']);

    const over = computeNutriScore2023(all({ fruitsVegNutsPct: 101 }));
    expect(over.grade).toBeNull();
    expect(over.missing).toEqual(['fruitsVegNutsPct']);

    const badEnergy = computeNutriScore2023(all({ energyKj: -5 }));
    expect(badEnergy.grade).toBeNull();
    expect(badEnergy.missing).toEqual(['energy']);

    // Битый кДж, но валидные ккал — честный пересчёт из ккал.
    const fallback = computeNutriScore2023(all({ energyKj: Number.POSITIVE_INFINITY, kcal: 100 }));
    expect(fallback.grade).not.toBeNull();
    expect(fallback.energyFromKcal).toBe(true);
    expect(fallback.points?.energy).toBe(1);
  });

  it('детерминизм: одинаковый ввод — одинаковый результат, ввод не мутируется', () => {
    const input: NutriScore2023Input = Object.freeze({
      energyKj: 1256,
      sugarsG: 8.5,
      satFatG: 2.4,
      saltG: 0.9,
      proteinG: 7.5,
      fiberG: 4.2,
      fruitsVegNutsPct: 45,
    });
    const first = computeNutriScore2023(input);
    const second = computeNutriScore2023(input);
    expect(second).toEqual(first);
    expect(first.grade).not.toBeNull();
    expect(first.score).toBe(first.points!.negative - first.points!.positive);
  });

  it('результат всегда помечен как неофициальный ориентир', () => {
    const ok = computeNutriScore2023(BASE);
    expect(ok.official).toBe(false);
    expect(ok.note).toBe(
      'Ориентир по опубликованной формуле Nutri-Score 2023 (общие продукты); не официальный знак Nutri-Score',
    );
    const empty = computeNutriScore2023({});
    expect(empty.official).toBe(false);
    expect(empty.note).toContain('не официальный знак Nutri-Score');
  });
});
