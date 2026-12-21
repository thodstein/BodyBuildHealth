/**
 * calc-view-mode.ts — H10: режимы «Быстро / Обычно / Про» главного калькулятора.
 *
 * Режим меняет ТОЛЬКО представление (какие карточки видны, раскрыт ли
 * мониторинг анализов по умолчанию), но не анкету и не расчёт: движок
 * `runSupportUnified`/`calculateSupportTZ` получает одно и то же состояние.
 * Выбор хранится в `he_calc_view_mode_v1`, по умолчанию — `normal` (прежнее
 * поведение экрана, все существующие карточки на месте).
 */
export type CalcViewMode = 'quick' | 'normal' | 'pro';

export const CALC_VIEW_MODE_KEY = 'he_calc_view_mode_v1';

export type CalcViewCard = 'ped' | 'options' | 'scenarios' | 'timeline' | 'calendar';

export const CALC_VIEW_MODES: ReadonlyArray<{
  id: CalcViewMode;
  label: string;
  desc: string;
}> = [
  {
    id: 'quick',
    label: 'Быстро',
    desc: 'Только главное: план, риск и предупреждения. Дополнительные карточки скрыты.',
  },
  {
    id: 'normal',
    label: 'Обычно',
    desc: 'Все основные карточки и сценарии — как обычно.',
  },
  {
    id: 'pro',
    label: 'Про',
    desc: 'Показывает всё и сразу раскрывает мониторинг анализов.',
  },
];

const VISIBILITY: Record<CalcViewMode, Record<CalcViewCard, boolean>> = {
  quick: { ped: false, options: false, scenarios: false, timeline: false, calendar: false },
  normal: { ped: true, options: true, scenarios: true, timeline: true, calendar: true },
  pro: { ped: true, options: true, scenarios: true, timeline: true, calendar: true },
};

export function isCalcCardVisible(mode: CalcViewMode, card: CalcViewCard): boolean {
  return VISIBILITY[mode]?.[card] ?? true;
}

export function isCalcViewMode(value: unknown): value is CalcViewMode {
  return value === 'quick' || value === 'normal' || value === 'pro';
}

export interface ModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readCalcViewMode(storage?: ModeStorage | null): CalcViewMode {
  const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
  if (!store) return 'normal';
  try {
    const raw = store.getItem(CALC_VIEW_MODE_KEY);
    return isCalcViewMode(raw) ? raw : 'normal';
  } catch {
    return 'normal';
  }
}

export function saveCalcViewMode(mode: CalcViewMode, storage?: ModeStorage | null): boolean {
  if (!isCalcViewMode(mode)) return false;
  const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
  if (!store) return false;
  try {
    store.setItem(CALC_VIEW_MODE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}
