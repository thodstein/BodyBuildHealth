/**
 * profile-units.ts — единицы профиля (metric/imperial) на границе отображения.
 *
 * Канон хранения остаётся метрическим (кг, см): пересчёт делается только при
 * показе и вводе в UI, чтобы дневники, отчёты, движки и бэкапы не знали о
 * валюте единиц. Настройка живёт в `profile.settings.system.preferredUnits`.
 */
import { getProfile } from './profile-manager';

export type ProfileUnits = 'metric' | 'imperial';

export const KG_PER_LB = 0.45359237;
export const CM_PER_INCH = 2.54;

export function normalizeProfileUnits(v: unknown): ProfileUnits {
  return v === 'imperial' ? 'imperial' : 'metric';
}

/** Текущие единицы профиля; при недоступном профиле — метрические. */
export function getProfileUnits(): ProfileUnits {
  try {
    const p = getProfile() as { settings?: { system?: { preferredUnits?: unknown } } } | null | undefined;
    return normalizeProfileUnits(p?.settings?.system?.preferredUnits);
  } catch {
    return 'metric';
  }
}

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

export function cmToIn(cm: number): number {
  return cm / CM_PER_INCH;
}

export function inToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

const round = (n: number, decimals: number): number => {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
};

/** Вес из кг в число отображаемых единиц (кг или lb, 1 знак). */
export function weightToDisplay(kg: number, units: ProfileUnits): number {
  if (!Number.isFinite(kg)) return kg;
  return units === 'imperial' ? round(kgToLb(kg), 1) : round(kg, 1);
}

/** Введённый вес (кг или lb) → канонические кг (1 знак). */
export function weightFromDisplay(value: number, units: ProfileUnits): number {
  if (!Number.isFinite(value)) return value;
  return units === 'imperial' ? round(lbToKg(value), 1) : round(value, 1);
}

/** Рост/длина из см в число отображаемых единиц (см или дюймы, 1 знак). */
export function lengthToDisplay(cm: number, units: ProfileUnits): number {
  if (!Number.isFinite(cm)) return cm;
  return units === 'imperial' ? round(cmToIn(cm), 1) : round(cm, 1);
}

/** Введённый рост/длина (см или дюймы) → канонические см (1 знак). */
export function lengthFromDisplay(value: number, units: ProfileUnits): number {
  if (!Number.isFinite(value)) return value;
  return units === 'imperial' ? round(inToCm(value), 1) : round(value, 1);
}

export function weightUnitLabel(units: ProfileUnits): string {
  return units === 'imperial' ? 'lb' : 'кг';
}

export function heightInputUnitLabel(units: ProfileUnits): string {
  return units === 'imperial' ? 'дюйм' : 'см';
}

function fmtNum(n: number, digits = 1): string {
  const r = round(n, digits);
  return Number.isInteger(r) ? String(r) : String(r);
}

/** Текстовый вес: «80 кг» / «176.4 lb» (метрика без лишнего .0). */
export function formatWeight(kg: number, units: ProfileUnits): string {
  if (!Number.isFinite(kg)) return '—';
  return `${fmtNum(weightToDisplay(kg, units))} ${weightUnitLabel(units)}`;
}

/** Текстовый рост: «180 см» / «5 ft 11 in» (футы + дюймы). */
export function formatHeight(cm: number, units: ProfileUnits): string {
  if (!Number.isFinite(cm) || cm <= 0) return '—';
  if (units === 'metric') return `${fmtNum(cm)} см`;
  const totalIn = cmToIn(cm);
  let ft = Math.floor(totalIn / 12);
  let inch = round(totalIn - ft * 12, 1);
  // Округление дюймов до 12.0 переносим в футы: «6 ft 0 in», а не «5 ft 12 in».
  if (inch >= 12) {
    ft += 1;
    inch = 0;
  }
  return `${ft} ft ${fmtNum(inch)} in`;
}

/** Дельта веса в единицах профиля со знаком: «+1.5 кг» / «+3.3 lb». */
export function formatWeightDelta(deltaKg: number, units: ProfileUnits): string {
  const shown = units === 'imperial' ? round(kgToLb(deltaKg), 1) : round(deltaKg, 1);
  const sign = shown > 0 ? '+' : '';
  return `${sign}${shown} ${weightUnitLabel(units)}`;
}

/**
 * Число веса в единицах профиля без подписи (для инпутов/составных строк):
 * 80 кг → «80», в империале → «176.4». Невалидное → «—».
 */
export function weightNumber(kg: number, units: ProfileUnits): string {
  if (!Number.isFinite(kg)) return '—';
  return fmtNum(weightToDisplay(kg, units));
}

/** Подход «80×8» / «176.4×8»; свой вес без цифры веса → «×8»; пусто → «—». */
export function formatSetReps(weightKg: number, reps: number, units: ProfileUnits): string {
  const w = Number(weightKg);
  const r = Math.max(0, Math.round(Number(reps) || 0));
  if (Number.isFinite(w) && w > 0 && r > 0) return `${weightNumber(w, units)}×${r}`;
  if (r > 0) return `×${r}`;
  if (Number.isFinite(w) && w > 0) return `${weightNumber(w, units)} ${weightUnitLabel(units)}`;
  return '—';
}

function groupThousands(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * Тоннаж в единицах профиля: метрика — «12.4 т» / «850 кг» (как в дневнике),
 * империал — «27 337 lb» (фунты без «тонн», чтобы не смешивать шкалы).
 */
export function formatTonnage(kg: number, units: ProfileUnits): string {
  const v = Number(kg);
  if (!Number.isFinite(v) || v <= 0) return units === 'imperial' ? '0 lb' : '0 кг';
  if (units === 'imperial') return `${groupThousands(kgToLb(v))} lb`;
  if (v >= 1000) return `${(Math.round(v / 100) / 10).toFixed(1)} т`;
  return `${groupThousands(v)} кг`;
}

/** Короткая единица для инпута/подписи: «кг» | «lb». */
export function weightInputUnit(units: ProfileUnits): string {
  return weightUnitLabel(units);
}
