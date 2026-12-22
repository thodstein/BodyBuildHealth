/**
 * strength-sport-classification.engine.ts — IWF-категории и Sinclair/Robi (вынесено из finalize).
 */
// Sinclair: текущий цикл 01.01.2025-31.12.2028 (M. Poretti, Rev 1.0, 03.03.2025) —
// это те же константы, что в strength-sport-ta-progress.engine.ts (один канон).
// 2021-2024 и 2017 оставлены только для сравнения/истории. С 22.04.2026 IWF
// официально ведёт GAMX + Robi; Sinclair — привычная метрика сравнения, не «текущий
// официальный» показатель.
export const SINCLAIR_2528 = {
  male: { A: 0.700767819, b: 201.159 },
  female: { A: 0.674107991, b: 163.918 },
};
export const SINCLAIR_2024 = {
  male: { A: 0.722762521, b: 193.609 },
  female: { A: 0.787004341, b: 153.757 },
};
export const SINCLAIR_2017 = {
  male: { A: 0.75194503, b: 175.508 },
  female: { A: 0.783497476, b: 153.655 },
};
export const SINCLAIR = SINCLAIR_2528;
// Robi points (IWF) — A_m 1000, B_m, C_m для сравнения
export const ROBI_COEFF = {
  male: { A: 1000, B: 1.038, C: 0.009 },
  female: { A: 1000, B: 0.829, C: 0.011 },
};
export function calcSinclair(total: number, bw: number, sex: string, use2024 = false): number {
  if (total <= 0 || bw <= 0) return 0;
  const s = (use2024 ? SINCLAIR_2024 : SINCLAIR_2528)[sex === 'female' ? 'female' : 'male'];
  if (bw > s.b) return Math.round(total); // IWF: выше b коэффициент = 1
  const log = Math.log10(bw / s.b);
  const coeff = Math.pow(10, s.A * log * log);
  return Math.round(total * coeff);
}
/**
 * @deprecated НЕ официальная формула IWF Robi: это custom/simplified оценка
 * A * total / (B*BW + C*BW^2) только для сравнения. Официальные Robi points
 * считает IWF по своим таблицам/коэффициентам; не выдавать это число за них
 * и не использовать в отчётах.
 */
export function calcRobi(total: number, bw: number, sex: string): number {
  if (total <= 0 || bw <= 0) return 0;
  // Custom simplified (не IWF Robi): A * total / (B*BW + C*BW^2) — только сравнение
  const c = sex === 'female' ? ROBI_COEFF.female : ROBI_COEFF.male;
  const denom = c.B * bw + c.C * bw * bw;
  return Math.round((c.A * total) / denom);
}
export function getIWFCategory(bw: number, sex: string): string {
  // IWF senior/junior категории с 01.08.2026 (TCRR 2025 §1.2.1-1.2.2; IWF «Bodyweight
  // categories for LA28», 03.11.2025): M 60/65/70/75/85/95/110/+110,
  // W 49/53/57/61/69/77/86/+86. Набор 60/65/71/79/88/94/110 действовал
  // 01.06.2025-31.07.2026 и устарел.
  const catsM = [60, 65, 70, 75, 85, 95, 110];
  const catsF = [49, 53, 57, 61, 69, 77, 86];
  const cats = sex === 'female' ? catsF : catsM;
  for (const c of cats) if (bw <= c) return `${c}`;
  return `+${cats[cats.length - 1]}`;
}

/**
 * Категория с учётом youth 13-17 (IWF TCRR 2025 §1.2.3-1.2.4):
 * M 55/60/65/70/75/85/95/+95; W 45/49/53/57/61/69/77/+77.
 * Взрослые/юниоры — обычная шкала getIWFCategory.
 */
export function getIWFCategoryForAge(bw: number, sex: string, age?: number | null): string {
  const a = Number(age);
  if (Number.isFinite(a) && a >= 13 && a <= 17) {
    const cats = sex === 'female' ? [45, 49, 53, 57, 61, 69, 77] : [55, 60, 65, 70, 75, 85, 95];
    for (const c of cats) if (bw <= c) return `${c}`;
    return `+${cats[cats.length - 1]}`;
  }
  return getIWFCategory(bw, sex);
}
