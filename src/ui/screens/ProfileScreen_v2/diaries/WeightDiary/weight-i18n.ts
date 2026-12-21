/**
 * weight-i18n.ts — EN-подписи дневника веса и замеров (волна 30).
 * RU — дефолт (строки не меняются), EN — поверх. Единицы измерения
 * остаются из diary-units: ru — кг/см/дюйм/lb, en — kg/cm/in/lb.
 */
import { formatProfileDate, pick, type Locale } from '../../profile-i18n';
import { weightToDisplay, weightUnitLabel, heightInputUnitLabel, type ProfileUnits } from '../../diary-units';

export const WEIGHT_FIELD_LABELS_EN: Record<string, string> = {
  weight: 'Weight',
  waistCm: 'Waist',
  chestCm: 'Chest',
  hipCm: 'Hips',
  shoulderCm: 'Shoulders',
  bicepCm: 'Bicep',
  bicepLeftCm: 'Bicep L',
  bicepRightCm: 'Bicep R',
  thighCm: 'Thigh',
  thighLeftCm: 'Thigh L',
  thighRightCm: 'Thigh R',
  calfCm: 'Calves',
  calfLeftCm: 'Calf L',
  calfRightCm: 'Calf R',
  neckCm: 'Neck',
  forearmCm: 'Forearm',
  forearmLeftCm: 'Forearm L',
  forearmRightCm: 'Forearm R',
  bodyFat: '% fat',
  muscleMass: 'Muscle mass',
  waterMass: 'Water',
};

/** EN-подпись поля; RU — исходная словарная строка (байт-в-байт). */
export function weightFieldLabel(field: string, ruLabels: Record<string, string>, locale: Locale): string {
  const ru = ruLabels[field] || field;
  if (locale !== 'en') return ru;
  if (field === 'ffmi') return 'FFMI';
  return WEIGHT_FIELD_LABELS_EN[field] || ru;
}

/** Единица веса для UI: ru — кг/lb (как в diary-units), en — kg/lb. */
export function weightDisplayUnit(units: ProfileUnits, locale: Locale): string {
  if (locale === 'en') return units === 'imperial' ? 'lb' : 'kg';
  return weightUnitLabel(units);
}

/** Единица длины для UI: ru — см/дюйм, en — cm/in. */
export function lengthDisplayUnit(units: ProfileUnits, locale: Locale): string {
  if (locale === 'en') return units === 'imperial' ? 'in' : 'cm';
  return heightInputUnitLabel(units);
}

/** Единица темпа: «кг/нед»/«lb/нед» (ru) или «kg/wk»/«lb/wk» (en). */
export function weightRateUnit(units: ProfileUnits, locale: Locale): string {
  return `${weightDisplayUnit(units, locale)}/${pick(locale, 'нед', 'wk')}`;
}

/** Вес в единицах профиля с локализованной подписью: «80 кг» / «80 kg» / «176.4 lb». */
export function formatWeightLocalized(kg: number, units: ProfileUnits, locale: Locale): string {
  if (!Number.isFinite(kg)) return '—';
  return `${weightToDisplay(kg, units)} ${weightDisplayUnit(units, locale)}`;
}

/** Дата записи: RU — исходный ISO (байт-в-байт), EN — Intl-формат локали. */
export function weightDiaryDate(value: string, locale: Locale): string {
  if (locale !== 'en') return value;
  return formatProfileDate(value, 'en') || value;
}

/** Короткая дата (MM-DD в RU, MM/DD в EN). */
export function weightDiaryShortDate(value: string, locale: Locale): string {
  if (locale !== 'en') return value.slice(5);
  return formatProfileDate(value, 'en', { month: '2-digit', day: '2-digit' }) || value.slice(5);
}
