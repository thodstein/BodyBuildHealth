/**
 * player-units.ts — единицы профиля (metric/imperial) для UI плеера тренировки.
 *
 * Канон состояния/движков/очередей — кг. Здесь только отображение и ввод:
 * метрические ветки возвращают прежние строки байт-в-байт, империал пересчитывает
 * вес в lb с явной подписью «lb».
 */
import {
  formatWeight,
  kgToLb,
  weightFromDisplay,
  weightNumber,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../../core/profile-units';

const dec = (raw: string): number => Number(raw.replace(',', '.'));

/** Число веса без подписи: метрика — как в прежнем JSX (`String(kg)`), империал — weightNumber. */
export function unitLessWeight(kg: number, units: ProfileUnits): string {
  return units === 'imperial' ? weightNumber(kg, units) : String(kg);
}

/** «80 кг» / «176.4 lb»; метрика — прежний `${kg} кг`, империал — formatWeight. */
export function withUnit(kg: number, units: ProfileUnits): string {
  return units === 'imperial' ? formatWeight(kg, units) : `${kg} кг`;
}

/** Строки движка с весами в кг → единицы профиля; метрика возвращается как есть. */
export function localizeKgText(text: string, units: ProfileUnits): string {
  if (units === 'metric' || !text) return text;
  return String(text)
    .replace(
      /(\d+(?:[.,]\d+)?)\s*([–—-])\s*(\d+(?:[.,]\d+)?)\s*кг/g,
      (_, a: string, sep: string, b: string) =>
        `${weightNumber(dec(a), units)}${sep}${weightNumber(dec(b), units)} ${weightUnitLabel(units)}`,
    )
    .replace(/(\d+(?:[.,]\d+)?)\s*кг\/мин/g, (_, raw: string) => `${formatWeight(dec(raw), units)}/мин`)
    .replace(/(\d+(?:[.,]\d+)?)\s*кг/g, (_, raw: string) => formatWeight(dec(raw), units));
}

/** Значение поля ввода веса: метрика — канон без округления, империал — lb (1 знак). */
export function inputWeightDisplay(kg: number, units: ProfileUnits): number {
  return units === 'imperial' ? weightToDisplay(kg, units) : kg;
}

/** Введённое значение поля веса → канон кг: метрика — как введено, империал — из lb. */
export function inputWeightCanonical(value: number, units: ProfileUnits): number {
  return units === 'imperial' ? weightFromDisplay(value, units) : value;
}

/** «80×8» → «176.4×8»; «×8» и метрика — как есть. */
export function localizeSetCode(code: string, units: ProfileUnits): string {
  if (units === 'metric' || !code) return code;
  const m = String(code).match(/^(\d+(?:[.,]\d+)?)×(\d+)$/);
  if (!m) return code;
  return `${weightNumber(dec(m[1]), units)}×${m[2]}`;
}

/** Число объёма/тоннажа: метрика — прежний toLocaleString(), империал — lb (целое). */
export function volumeNumber(valueKg: number, units: ProfileUnits, opts?: { roundMetric?: boolean }): string {
  if (units === 'imperial') return Math.round(kgToLb(valueKg)).toLocaleString();
  return (opts?.roundMetric ? Math.round(valueKg) : valueKg).toLocaleString();
}

/** «120 кг» / «265 lb»; метрика — прежний `N кг` (без тонн, чтобы не менять формат). */
export function volumeLabel(valueKg: number, units: ProfileUnits, opts?: { roundMetric?: boolean }): string {
  return `${volumeNumber(valueKg, units, opts)} ${weightUnitLabel(units)}`;
}

/** Округлённое целое в единицах профиля (метрика — Math.round(kg), империал — Math.round(lb)). */
export function roundedWeightNumber(kg: number, units: ProfileUnits): number {
  return units === 'imperial' ? Math.round(kgToLb(kg)) : Math.round(kg);
}

/** Дельта веса числом: метрика — как есть (кг), империал — 1 знак в lb (без −0). */
export function weightDeltaNumber(deltaKg: number, units: ProfileUnits): number {
  if (units === 'metric') return deltaKg;
  const v = Math.round(kgToLb(deltaKg) * 10) / 10;
  return Object.is(v, -0) ? 0 : v;
}

/** Число диапазона веса: «80»/«80–82.5» (метрика как была) / «176.4»/«176.4–181.9» (lb). */
export function weightRangeNumber(weightA: number, weightB: number, units: ProfileUnits): string {
  if (units === 'metric') return weightA === weightB ? String(weightA) : `${weightA}–${weightB}`;
  const a = weightNumber(weightA, units);
  return weightA === weightB ? a : `${a}–${weightNumber(weightB, units)}`;
}
