/**
 * diary-units.ts — пересчёт единиц профиля (metric/imperial) для дневников,
 * чек-ина и экспортов. Канон хранения остаётся кг/см: здесь только
 * отображение/ввод и форматирование строк.
 */
import {
  KG_PER_LB,
  formatWeight,
  getProfileUnits,
  heightInputUnitLabel,
  lengthFromDisplay,
  lengthToDisplay,
  normalizeProfileUnits,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../core/profile-units';

export {
  formatWeight,
  getProfileUnits,
  heightInputUnitLabel,
  lengthFromDisplay,
  lengthToDisplay,
  normalizeProfileUnits,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
};
export type { ProfileUnits };

/** кг/нед → число в единицах профиля без округления до 1 знака (для темпов). */
export function weightRateToDisplay(rateKg: number, units: ProfileUnits): number {
  if (!Number.isFinite(rateKg)) return rateKg;
  return units === 'imperial' ? rateKg / KG_PER_LB : rateKg;
}

/** Вес с фиксированным числом знаков: «80.0 кг» / «176.4 lb» (null → null). */
export function displayWeightFixed(kg: number | null | undefined, units: ProfileUnits, digits = 1): string | null {
  if (kg === undefined || kg === null || !Number.isFinite(kg)) return null;
  return weightToDisplay(kg, units).toFixed(digits);
}

/** Вес с фиксированным числом знаков и единицей: «80.0 кг» / «176.4 lb». */
export function formatWeightFixed(kg: number | null | undefined, units: ProfileUnits, digits = 1): string {
  const v = displayWeightFixed(kg, units, digits);
  return v === null ? '—' : `${v} ${weightUnitLabel(units)}`;
}

/** Темп изменения веса: «0.52 кг/нед» / «1.15 lb/нед». */
export function formatWeightRate(rateKg: number, units: ProfileUnits, digits = 2): string {
  if (!Number.isFinite(rateKg)) return '—';
  return `${weightRateToDisplay(rateKg, units).toFixed(digits)} ${weightUnitLabel(units)}/нед`;
}

/** Единица темпа: «кг/нед» / «lb/нед». */
export function weightRateUnitLabel(units: ProfileUnits): string {
  return `${weightUnitLabel(units)}/нед`;
}

/**
 * Пересчёт кг/нед-фрагментов в готовых текстах (заметки/рекомендации отчётов):
 * империал — «4.5 кг» → «9.9 lb», «0.5 кг/нед» → «1.10 lb/нед»; метрика — как есть.
 */
export function convertKgText(text: string, units: ProfileUnits): string {
  if (units === 'metric' || !text) return text;
  return String(text)
    .replace(/([+-]?\d+(?:[.,]\d+)?)\s*кг\/нед/g, (_m, n: string) => {
      const rate = Number(n.replace(',', '.'));
      if (!Number.isFinite(rate)) return _m;
      return `${weightRateToDisplay(rate, units).toFixed(2)} ${weightUnitLabel(units)}/нед`;
    })
    .replace(/([+-]?\d+(?:[.,]\d+)?)\s*кг/g, (_m, n: string) => {
      const kg = Number(n.replace(',', '.'));
      if (!Number.isFinite(kg)) return _m;
      return `${weightToDisplay(kg, units).toFixed(1)} ${weightUnitLabel(units)}`;
    });
}
