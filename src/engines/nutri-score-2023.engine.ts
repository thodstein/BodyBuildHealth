/**
 * nutri-score-2023.engine.ts — локальный расчёт Nutri-Score 2023 для ОБЩИХ продуктов
 * (не напитки, не жиры/масла/орехи/семена, не сыр и не красное мясо).
 *
 * Формула — опубликованная Santé publique France (обновлённый алгоритм 2023,
 * «Questions & Réponses», Table 5 — отрицательные баллы N, Table 6 — положительные
 * баллы P) и научная публикация обновления:
 *   Merz B, Temme E, Alexiou H, et al. Nutri-Score 2023 update.
 *   Nature Food 2024;5(2):102–110. doi:10.1038/s43016-024-00920-3.
 *
 * Порядок расчёта (общие продукты):
 *   N = энергия (кДж/100 г) + сахара (г/100 г) + насыщенные жиры (г/100 г) + соль (г/100 г);
 *   P = белок (г/100 г) + клетчатка (г/100 г) + фрукты/овощи/бобовые (%); орехи в 2023
 *       исключены из последнего компонента (для общих продуктов учитываются только
 *       фрукты, овощи и бобовые, %);
 *   если N < 11: score = N − P; если N ≥ 11: белок не засчитывается,
 *       score = N − клетчатка − фрукты/овощи/бобовые (исключение 2017 года для
 *       продуктов с 5 баллами фруктов/овощей отменено в 2023);
 *   классы: A ≤ 0, B 1–2, C 3–10, D 11–18, E ≥ 19.
 *
 * Это ориентир по опубликованной формуле, а не официальный знак Nutri-Score:
 * категория продукта (напиток/жир/орехи/сыр/красное мясо) здесь не определяется,
 * а при нехватке любого обязательного поля грейд НЕ выдумывается — возвращается null.
 */

export type NutriScoreGrade = 'A' | 'B' | 'C' | 'D' | 'E';

/** Обязательные для полного расчёта поля (энергия — кДж или ккал). */
export type NutriScoreMissingField = 'energy' | 'sugars' | 'satFat' | 'salt' | 'protein' | 'fiber' | 'fruitsVegNutsPct';

export interface NutriScore2023Input {
  /** Энергия, кДж на 100 г. Приоритетнее `kcal`. */
  energyKj?: number;
  /** Энергия, ккал на 100 г; пересчитывается в кДж × 4,184, если `energyKj` не задан. */
  kcal?: number;
  /** Сахара, г на 100 г. */
  sugarsG?: number;
  /** Насыщенные жиры, г на 100 г. */
  satFatG?: number;
  /** Соль, г на 100 г. */
  saltG?: number;
  /** Белок, г на 100 г. */
  proteinG?: number;
  /** Пищевые волокна (клетчатка), г на 100 г. */
  fiberG?: number;
  /** Фрукты/овощи/бобовые (в 2023 орехи не входят), % на 100 г. */
  fruitsVegNutsPct?: number;
}

export interface NutriScore2023Points {
  energy: number;
  sugars: number;
  satFat: number;
  salt: number;
  /** Сумма отрицательных баллов N. */
  negative: number;
  /** Баллы белка по таблице (могут не засчитываться при N ≥ 11 — см. `proteinCounted`). */
  protein: number;
  fiber: number;
  fruits: number;
  /** Положительные баллы, реально вычтенные из N. */
  positive: number;
}

export interface NutriScore2023Result {
  grade: NutriScoreGrade | null;
  score: number | null;
  points: NutriScore2023Points | null;
  missing: NutriScoreMissingField[];
  /** Локальный ориентир, не официальный знак Nutri-Score. */
  official: false;
  note: string;
  /** `true` — энергия пересчитана из ккал (× 4,184), потому что кДж не переданы. */
  energyFromKcal: boolean;
  /** `true` — белок вошёл в итоговый балл (при N ≥ 11 не учитывается). */
  proteinCounted: boolean;
}

/** Перевод ккал → кДж: 1 ккал = 4,184 кДж. */
export const KCAL_TO_KJ = 4.184;

/** Примечание к каждому результату: ориентир, не официальный знак. */
export const NUTRI_SCORE_2023_NOTE =
  'Ориентир по опубликованной формуле Nutri-Score 2023 (общие продукты); не официальный знак Nutri-Score';

/**
 * Таблица порогов 2023 для общих продуктов (значение в единицах на 100 г).
 * Балл = число порогов, которые значение строго превышает (границы «≤» из
 * официальной таблицы остаются в предыдущей ступени).
 *
 * Источник: Santé publique France, Nutri-Score 2023 — Questions & Réponses,
 * Table 5 (N: энергия 0–10, насыщенные жиры 0–10, сахара 0–15, соль 0–20)
 * и Table 6 (P: белок 0–7, клетчатка 0–5, фрукты/овощи/бобовые — 40/60/80 %);
 * Merz B. et al. Nutri-Score 2023 update. Nature Food 2024;5(2):102–110.
 */
export const NUTRI_SCORE_2023_THRESHOLDS = {
  /** кДж/100 г: 0 ≤335, 1 >335, 2 >670, …, 10 >3350. */
  energyKj: [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350],
  /** г/100 г: 0 ≤3,4, 1 >3,4, 2 >6,8, 3 >10, 4 >14, 5 >17, …, 15 >51. */
  sugarsG: [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51],
  /** г/100 г: 0 ≤1, 1 >1, 2 >2, …, 10 >10. */
  satFatG: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  /** г/100 г: 0 ≤0,2, 1 >0,2, 2 >0,4, …, 20 >4. */
  saltG: [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4],
  /** г/100 г: 0 ≤2,4, 1 >2,4, 2 >4,8, 3 >7,2, 4 >9,6, 5 >12, 6 >14, 7 >17. */
  proteinG: [2.4, 4.8, 7.2, 9.6, 12, 14, 17],
  /** г/100 г: 0 ≤3,0, 1 >3,0, 2 >4,1, 3 >5,2, 4 >6,3, 5 >7,4. */
  fiberG: [3, 4.1, 5.2, 6.3, 7.4],
} as const;

/** Порог N, начиная с которого белок не засчитывается (N ≥ 11). */
export const NUTRI_SCORE_2023_PROTEIN_CAP_THRESHOLD = 11;

/** Русские подписи полей для блока «Недостаточно данных». */
export const NUTRI_SCORE_2023_FIELD_LABELS: Record<NutriScoreMissingField, string> = {
  energy: 'энергия (ккал/кДж)',
  sugars: 'сахара',
  satFat: 'насыщенные жиры',
  salt: 'соль',
  protein: 'белок',
  fiber: 'клетчатка',
  fruitsVegNutsPct: 'фрукты/овощи/бобовые, %',
};

function isValidAmount(value: unknown, max?: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && (max === undefined || value <= max);
}

function pointsFromThresholds(value: number, thresholds: readonly number[]): number {
  let points = 0;
  for (const threshold of thresholds) {
    if (value > threshold) points += 1;
    else break;
  }
  return points;
}

/**
 * Фрукты/овощи/бобовые, %: 0 — < 40 %; 1 — 40–60 %; 2 — 60–80 %; 5 — ≥ 80 %.
 * Официальная таблица задаёт «> 40 / > 60 / > 80»; граница 40 % описана в FAQ
 * как «не менее 40 % для 1 балла», поэтому нижние границы включительные.
 */
function fruitsVegPoints(pct: number): number {
  if (pct >= 80) return 5;
  if (pct >= 60) return 2;
  if (pct >= 40) return 1;
  return 0;
}

/** Классы Nutri-Score 2023 для общих продуктов: A ≤ 0, B 1–2, C 3–10, D 11–18, E ≥ 19. */
export function nutriScore2023GradeForScore(score: number): NutriScoreGrade {
  if (score <= 0) return 'A';
  if (score <= 2) return 'B';
  if (score <= 10) return 'C';
  if (score <= 18) return 'D';
  return 'E';
}

/**
 * Рассчитать Nutri-Score 2023 (ориентир) по данным на 100 г.
 *
 * Если не хватает хотя бы одного обязательного компонента (энергия/сахара/
 * насыщенные жиры/соль/белок/клетчатка/фрукты-овощи-бобовые %) — `grade: null`,
 * `score: null`, `points: null`, а в `missing` перечислены недостающие поля.
 * Отрицательные/нечисловые значения и доля фруктов > 100 % считаются
 * отсутствующими данными (нули не подставляются).
 */
export function computeNutriScore2023(input: NutriScore2023Input): NutriScore2023Result {
  const src: NutriScore2023Input = input && typeof input === 'object' ? input : {};
  const missing: NutriScoreMissingField[] = [];

  let energyKjUsed: number | null = null;
  let energyFromKcal = false;
  if (isValidAmount(src.energyKj)) {
    energyKjUsed = src.energyKj;
  } else if (isValidAmount(src.kcal)) {
    energyKjUsed = src.kcal * KCAL_TO_KJ;
    energyFromKcal = true;
  } else {
    missing.push('energy');
  }

  const sugarsG = isValidAmount(src.sugarsG) ? src.sugarsG : undefined;
  if (sugarsG === undefined) missing.push('sugars');

  const satFatG = isValidAmount(src.satFatG) ? src.satFatG : undefined;
  if (satFatG === undefined) missing.push('satFat');

  const saltG = isValidAmount(src.saltG) ? src.saltG : undefined;
  if (saltG === undefined) missing.push('salt');

  const proteinG = isValidAmount(src.proteinG) ? src.proteinG : undefined;
  if (proteinG === undefined) missing.push('protein');

  const fiberG = isValidAmount(src.fiberG) ? src.fiberG : undefined;
  if (fiberG === undefined) missing.push('fiber');

  const fruitsVegNutsPct = isValidAmount(src.fruitsVegNutsPct, 100) ? src.fruitsVegNutsPct : undefined;
  if (fruitsVegNutsPct === undefined) missing.push('fruitsVegNutsPct');

  if (
    energyKjUsed === null ||
    sugarsG === undefined ||
    satFatG === undefined ||
    saltG === undefined ||
    proteinG === undefined ||
    fiberG === undefined ||
    fruitsVegNutsPct === undefined
  ) {
    return {
      grade: null,
      score: null,
      points: null,
      missing,
      official: false,
      note: NUTRI_SCORE_2023_NOTE,
      energyFromKcal: false,
      proteinCounted: false,
    };
  }

  const energy = pointsFromThresholds(energyKjUsed, NUTRI_SCORE_2023_THRESHOLDS.energyKj);
  const sugars = pointsFromThresholds(sugarsG, NUTRI_SCORE_2023_THRESHOLDS.sugarsG);
  const satFat = pointsFromThresholds(satFatG, NUTRI_SCORE_2023_THRESHOLDS.satFatG);
  const salt = pointsFromThresholds(saltG, NUTRI_SCORE_2023_THRESHOLDS.saltG);
  const negative = energy + sugars + satFat + salt;

  const protein = pointsFromThresholds(proteinG, NUTRI_SCORE_2023_THRESHOLDS.proteinG);
  const fiber = pointsFromThresholds(fiberG, NUTRI_SCORE_2023_THRESHOLDS.fiberG);
  const fruits = fruitsVegPoints(fruitsVegNutsPct);

  const proteinCounted = negative < NUTRI_SCORE_2023_PROTEIN_CAP_THRESHOLD;
  const positive = proteinCounted ? protein + fiber + fruits : fiber + fruits;
  const score = negative - positive;

  return {
    grade: nutriScore2023GradeForScore(score),
    score,
    points: { energy, sugars, satFat, salt, negative, protein, fiber, fruits, positive },
    missing: [],
    official: false,
    note: NUTRI_SCORE_2023_NOTE,
    energyFromKcal,
    proteinCounted,
  };
}
