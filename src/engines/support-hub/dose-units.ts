/**
 * dose-units.ts — единицы доз и статус дозы для точечного ассистента БАДов.
 * Чистые функции: без React, без localStorage. Новых медицинских чисел ноль —
 * min/max/UL приходят из окна дозы, здесь только их сравнение и текст.
 */

export type DoseUnit = 'mg' | 'mcg' | 'IU' | 'billion_cfu';

export function unitLabel(unit: DoseUnit): string {
  switch (unit) {
    case 'mcg':
      return 'мкг';
    case 'IU':
      return 'МЕ';
    case 'billion_cfu':
      return 'млрд КОЕ';
    case 'mg':
    default:
      return 'мг';
  }
}

/** Единица окна из базы: без окна считаем мг, неизвестную строку тоже. */
export function unitOfWindow(win: { hasData: boolean; unit?: string }): DoseUnit {
  if (!win.hasData) return 'mg';
  const raw = String(win.unit ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'мкг' || raw === 'mcg' || raw === 'ug') return 'mcg';
  if (raw === 'ме' || raw === 'iu' || raw === 'me') return 'IU';
  if (raw === 'млрд кое' || raw === 'billion') return 'billion_cfu';
  return 'mg';
}

/** Шаг степпера в единицах окна. */
export function unitStep(unit: DoseUnit): number {
  switch (unit) {
    case 'mcg':
      return 1;
    case 'IU':
      return 100;
    case 'billion_cfu':
      return 1;
    case 'mg':
    default:
      return 10;
  }
}

export type DoseStatusKind =
  'in_range' | 'below' | 'above' | 'over_limit' | 'above_safe_level' | 'above_clinical' | 'no_limit' | 'no_window';

export interface DoseStatus {
  kind: DoseStatusKind;
  text: string;
}

export interface DoseStatusInput {
  dose: number;
  min: number;
  max: number;
  ul: number | null;
  ulKind: string;
  hasData: boolean;
  unit: DoseUnit;
}

export function statusOf(input: DoseStatusInput): DoseStatus {
  const { dose, min, max, ul, ulKind, hasData, unit } = input;

  if (!hasData) {
    return { kind: 'no_window', text: 'Окна дозы в базе нет — доза не оценивается' };
  }
  if (!Number.isFinite(dose)) {
    return { kind: 'no_window', text: 'Доза не задана — оценка невозможна' };
  }

  if (ul != null && Number.isFinite(ul) && dose > ul) {
    switch (ulKind) {
      case 'UL':
        return {
          kind: 'over_limit',
          text: `Выше верхнего предела (${formatDose(ul, unit)}): риск побочных эффектов.`,
        };
      case 'SafeLevel':
        return {
          kind: 'above_safe_level',
          text: `Выше ориентира «безопасный уровень» (${formatDose(ul, unit)}) — это не порог токсичности.`,
        };
      case 'ClinicalGuidance':
        return {
          kind: 'above_clinical',
          text: `Выше клинического ориентира (${formatDose(ul, unit)}) — это не UL.`,
        };
      case 'NotEstablished':
        return { kind: 'no_limit', text: 'Предел не установлен — дозу оценивает врач.' };
      default:
        // Неизвестный тип предела: не выдаём его за UL/SafeLevel, оцениваем только по окну.
        break;
    }
  }

  if (dose < min) {
    return { kind: 'below', text: `Ниже терапевтического (мин ${formatDose(min, unit)})` };
  }
  if (dose > max) {
    return { kind: 'above', text: `Выше терапевтического (макс ${formatDose(max, unit)})` };
  }
  return {
    kind: 'in_range',
    text: `В терапевтическом диапазоне ${formatDose(min, unit)}–${formatDose(max, unit)}`,
  };
}

/** Число + единица; единица всегда из unitLabel, чтобы в текстах не было хардкода «мг». */
export function formatDose(value: number, unit: DoseUnit): string {
  return `${formatNumber(value)} ${unitLabel(unit)}`;
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return String(Math.round(value * 100) / 100);
}
