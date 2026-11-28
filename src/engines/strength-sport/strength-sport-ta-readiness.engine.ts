/**
 * strength-sport-ta-readiness.engine.ts — гейт технической готовности новичка (IWF L1).
 *
 * Источник: IWF Club Coach Manual Level 1, Units 10-12 — полные рывок и толчок
 * вводятся после освоения power clean / power snatch / power jerk / snatch balance;
 * C&J раньше рывка. Это скрининг, не допуск к соревнованиям: решение принимает тренер.
 */

import type { BeginnerReadinessInput, BeginnerReadinessResult } from './strength-sport.types';

/** Пять пунктов чек-листа: 4 обязательных + OHS как рекомендательный маркер. */
export const READINESS_ITEMS: Array<{ key: keyof BeginnerReadinessInput; label: string }> = [
  { key: 'powerClean', label: 'Силовое взятие (power clean)' },
  { key: 'powerSnatch', label: 'Силовой рывок (power snatch)' },
  { key: 'powerJerk', label: 'Силовой толчок (power jerk)' },
  { key: 'snatchBalance', label: 'Рывковый баланс (snatch balance)' },
  { key: 'overheadSquat', label: 'Присед над головой (overhead squat) — рекомендательно' },
];

/** Обязательные пункты: без них полные движения не разблокируются. */
const REQUIRED_KEYS: Array<keyof BeginnerReadinessInput> = ['powerClean', 'powerSnatch', 'powerJerk', 'snatchBalance'];

export function assessBeginnerReadiness(input?: BeginnerReadinessInput | null): BeginnerReadinessResult {
  if (input == null) {
    return {
      assessed: false,
      unlocked: true,
      stage: 'full',
      missing: [],
      note: 'Готовность не оценена — классика остаётся в плане с лёгким весом (IWF L1).',
    };
  }

  const missing = READINESS_ITEMS.filter((item) => REQUIRED_KEYS.includes(item.key) && input[item.key] !== true).map(
    (item) => item.label,
  );
  const unlocked = missing.length === 0;
  const ohsAdvisory =
    input.overheadSquat === true
      ? ''
      : ' Присед над головой не отмечен — рекомендательно, не блокирует полные движения.';

  const note = unlocked
    ? `Базовые элементы освоены — можно полные рывок и толчок с лёгким весом.${ohsAdvisory} Техника под контролем тренера; это скрининг, не допуск к соревнованиям (IWF L1).`
    : `Не готово к полным рывку/толчку: ${missing.join(', ')}. Пока силовые варианты (power) с лёгким весом.${ohsAdvisory} Техника под контролем тренера; это скрининг, не допуск к соревнованиям (IWF L1).`;

  return {
    assessed: true,
    unlocked,
    stage: unlocked ? 'full' : 'power_only',
    missing,
    note,
  };
}
