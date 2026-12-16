/**
 * strength-sport-calc.engine.ts — калькуляторы ТА (P1-4): обратный расчёт тотала
 * под целевую оценку (GAMX / Sinclair / Q-Points / Q-Masters) и честный реестр
 * доступности формул/справочников.
 *
 * Все прямые формулы уже живут в движках и проверены по источникам:
 *  - Sinclair 2025–2028: strength-sport-ta-progress.engine.ts (Poretti Rev 1.0);
 *  - Q-Points: там же (Huebner/Meltzer/Bjarnason/Perperoglou, MSSE 2023);
 *  - Q-Masters: там же (Meltzer–Faber / Huebner–Meltzer–Faber, IMWA 2025);
 *  - GAMX: strength-sport-gamx.engine.ts (IWF 22.04.2026, таблицы OWLCMS GAMX2).
 *
 * Чего в репозитории НЕТ и что нельзя выдумывать (статус 'unavailable', «нет данных»):
 *  - официальная формула Robi points (IWF считает по своим таблицам; custom-оценка
 *    calcRobi помечена @deprecated и здесь не используется);
 *  - официальные таблицы/формула BVDG;
 *  - справочник мировых рекордов/квалификационных нормативов с датой.
 *
 * Обратный расчёт — чистая математика поверх проверенных прямых функций:
 *  - Sinclair/Q-Points линейны по тоталу → обратная формула/монотонный поиск;
 *  - GAMX — монотонная функция тотала при фиксированной массе → бинарный поиск.
 * Движок ничего не сохраняет и не меняет план.
 */
import { GAMX_SOURCE, calcGAMX } from './strength-sport-gamx.engine';
import {
  qMasterFactor,
  qMasters,
  qPoints,
  sinclairCoefficient,
  type SinclairCycle,
} from './strength-sport-ta-progress.engine';

export type CalcId = 'gamx' | 'sinclair' | 'qpoints' | 'qmasters' | 'robi' | 'bvdg' | 'records';

export interface CalcAvailability {
  id: CalcId;
  label: string;
  status: 'available' | 'unavailable';
  /** Источник/условие применимости для доступных, причина отсутствия — для недоступных. */
  source: string;
  note: string;
}

export const CALC_REVERSE_MIN_TOTAL_KG = 1;
export const CALC_REVERSE_MAX_TOTAL_KG = 600;

export const TA_CALC_AVAILABILITY: CalcAvailability[] = [
  {
    id: 'gamx',
    label: 'GAMX',
    status: 'available',
    source: GAMX_SOURCE,
    note: 'Официальная система очков IWF (с 22.04.2026); таблицы senior total, масса 40–190 кг.',
  },
  {
    id: 'sinclair',
    label: 'Sinclair 2025–2028',
    status: 'available',
    source: 'M. Poretti «Sinclair Coefficients 2025–2028» Rev 1.0 (A=0.700767819/b=201.159 M; 0.674107991/163.918 F)',
    note: 'Метрика сравнения (не текущий официальный показатель IWF); выше b коэффициент = 1.',
  },
  {
    id: 'qpoints',
    label: 'Q-Points',
    status: 'available',
    source: 'Huebner/Meltzer/Bjarnason/Perperoglou, MSSE 2023 (USAW Best Lifter с 2025)',
    note: 'Квантильная регрессия 90-го перцентиля; флоры: М <50 кг / Ж <41 кг → нет данных.',
  },
  {
    id: 'qmasters',
    label: 'Q-Masters',
    status: 'available',
    source: 'Q-Points × возрастной коэффициент (Meltzer–Faber M 30–95; Huebner–Meltzer–Faber F 30–90; IMWA 2025)',
    note: 'Моложе 30 лет → Q-Masters не применяется (используйте Q-Points).',
  },
  {
    id: 'robi',
    label: 'Robi points',
    status: 'unavailable',
    source: '',
    note: 'Официальная формула Robi points не опубликована/не подтверждена в репозитории — нет данных. Упрощённая calcRobi не используется.',
  },
  {
    id: 'bvdg',
    label: 'BVDG',
    status: 'unavailable',
    source: '',
    note: 'Официальных открытых таблиц/формулы BVDG в репозитории нет — нет данных.',
  },
  {
    id: 'records',
    label: 'Рекорды и квалификационные нормативы',
    status: 'unavailable',
    source: '',
    note: 'Проверяемого справочника мировых рекордов/нормативов с датой в приложении нет — нет данных.',
  },
];

export function calcAvailabilityFor(id: CalcId): CalcAvailability | null {
  return TA_CALC_AVAILABILITY.find((c) => c.id === id) || null;
}

function roundKg(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Тотал (кг), дающий целевую оценку Sinclair (2025–2028 по умолчанию / 2021–2024).
 * Коэффициент зависит только от массы тела, поэтому обратный расчёт точный.
 */
export function reverseTotalForSinclair(
  targetScore: number,
  bwKg: number,
  sex?: string | null,
  cycle?: SinclairCycle | string | null,
): number | null {
  if (!Number.isFinite(targetScore) || targetScore <= 0) return null;
  const coeff = sinclairCoefficient(bwKg, sex, cycle);
  if (coeff == null || !(coeff > 0)) return null;
  const total = targetScore / coeff;
  if (!Number.isFinite(total) || total <= 0) return null;
  return roundKg(total);
}

/** Тотал (кг) под целевую оценку Q-Points (линейная формула по тоталу). */
export function reverseTotalForQPoints(targetScore: number, bwKg: number, sex?: string | null): number | null {
  if (!Number.isFinite(targetScore) || targetScore <= 0) return null;
  if (!Number.isFinite(bwKg) || bwKg <= 0) return null;
  const female = String(sex || '').toLowerCase() === 'female';
  if (female ? bwKg < 41 : bwKg < 50) return null;
  const b = bwKg / 100;
  const denom = female ? 266.5 - 19.44 / (b * b) + 18.61 * b * b : 416.7 - 47.87 / (b * b) + 18.93 * b * b;
  if (!Number.isFinite(denom) || denom <= 0) return null;
  const scale = female ? 306.54 : 463.26;
  const total = (targetScore * denom) / scale;
  if (!Number.isFinite(total) || total <= 0) return null;
  return roundKg(total);
}

/** Тотал (кг) под целевую оценку Q-Masters (Q-Points × возрастной коэффициент). */
export function reverseTotalForQMaster(
  targetScore: number,
  bwKg: number,
  sex?: string | null,
  ageYears?: number | null,
): number | null {
  if (!Number.isFinite(targetScore) || targetScore <= 0) return null;
  const f = qMasterFactor(ageYears, sex);
  if (f == null || !(f > 0)) return null;
  return reverseTotalForQPoints(targetScore / f, bwKg, sex);
}

/**
 * Тотал (кг) под целевую оценку GAMX: монотонный бинарный поиск по calcGAMX.
 * null — если цель вне представимого диапазона таблиц (p ∈ (0,1)).
 */
export function reverseTotalForGamx(
  targetScore: number,
  bwKg: number,
  sex?: string | null,
  opts?: { maxTotalKg?: number; stepKg?: number },
): number | null {
  if (!Number.isFinite(targetScore)) return null;
  if (!Number.isFinite(bwKg) || bwKg <= 0) return null;
  const maxTotal = Math.max(10, Math.min(1000, opts?.maxTotalKg ?? CALC_REVERSE_MAX_TOTAL_KG));
  const step = Math.max(0.5, opts?.stepKg ?? 2);
  const f = (t: number): number | null => calcGAMX(t, bwKg, sex || 'male');
  // Находим отрезок [lo, hi] с конечными значениями, охватывающий цель.
  let prevT: number | null = null;
  let prevV: number | null = null;
  for (let t = CALC_REVERSE_MIN_TOTAL_KG; t <= maxTotal; t += step) {
    const v = f(t);
    if (v == null) continue;
    if (prevV != null && prevV <= targetScore && v >= targetScore) {
      let lo = prevT as number;
      let hi = t;
      for (let i = 0; i < 48; i++) {
        const mid = (lo + hi) / 2;
        const vm = f(mid);
        if (vm == null) break;
        if (vm < targetScore) lo = mid;
        else hi = mid;
      }
      return roundKg((lo + hi) / 2);
    }
    prevT = t;
    prevV = v;
  }
  // Цель ниже первого конечного значения (очень низкая оценка) — ищем в [0, первый шаг).
  if (prevT != null && prevV != null && prevV > targetScore) {
    let lo = 0.1;
    let hi = prevT;
    let hiV = prevV;
    let loV = f(lo);
    if (loV != null && loV <= targetScore) {
      for (let i = 0; i < 48; i++) {
        const mid = (lo + hi) / 2;
        const vm = f(mid);
        if (vm == null) break;
        if (vm < targetScore) {
          lo = mid;
          loV = vm;
        } else {
          hi = mid;
          hiV = vm;
        }
      }
      return roundKg((lo + hi) / 2);
    }
  }
  return null;
}

export interface ReverseCalcResult {
  /** Целевая оценка, которую запросили. */
  targetScore: number;
  totalKg: number | null;
  /** Проверка: прямая оценка от найденного тотала (null — вне диапазона). */
  achievedScore: number | null;
  /** Пометка, если формула недоступна/нет данных. */
  note?: string;
}

export function reverseCalcFor(
  id: CalcId,
  targetScore: number,
  bwKg: number,
  sex?: string | null,
  ageYears?: number | null,
): ReverseCalcResult {
  const unavail = (note: string): ReverseCalcResult => ({ targetScore, totalKg: null, achievedScore: null, note });
  if (id === 'robi' || id === 'bvdg' || id === 'records') {
    const av = calcAvailabilityFor(id);
    return unavail(av?.note || 'нет данных');
  }
  if (id === 'sinclair') {
    const totalKg = reverseTotalForSinclair(targetScore, bwKg, sex);
    const c = sinclairCoefficient(bwKg, sex);
    const achievedScore = totalKg != null && c != null ? Math.round(totalKg * c * 100) / 100 : null;
    return { targetScore, totalKg, achievedScore };
  }
  if (id === 'qpoints') {
    const totalKg = reverseTotalForQPoints(targetScore, bwKg, sex);
    const achievedScore = totalKg != null ? qPoints(totalKg, bwKg, sex) : null;
    return { targetScore, totalKg, achievedScore };
  }
  if (id === 'qmasters') {
    const totalKg = reverseTotalForQMaster(targetScore, bwKg, sex, ageYears);
    const achievedScore = totalKg != null ? qMasters(totalKg, bwKg, sex, ageYears) : null;
    const note =
      totalKg == null && qMasterFactor(ageYears, sex) == null
        ? 'Q-Masters: возраст <30 или нет данных возраста — нет данных'
        : undefined;
    return { targetScore, totalKg, achievedScore, note };
  }
  // gamx
  const totalKg = reverseTotalForGamx(targetScore, bwKg, sex);
  const achievedScore = totalKg != null ? calcGAMX(totalKg, bwKg, sex || 'male') : null;
  return { targetScore, totalKg, achievedScore };
}
