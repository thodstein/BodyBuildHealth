/**
 * strength-sport-ta-female.engine.ts — женский скрининг для ТА-плана.
 *
 * Только подсказки, не диагнозы. Никаких «женщинам нужно больше объёма» или
 * «ACL в ножницах»: литературы на такие утверждения нет.
 *
 * Источники:
 * - обзор 2024 (BMJ Open Sport Exerc Med): дисфункция тазового дна 50% у женщин
 *   vs 9.3% у мужчин — PMID 39650568.
 * - Huebner 2023: артралгия коленей/плеч/кистей у Masters-женщин — PMID 37620827.
 * - McLellan 2018: после 5×5 приседа женщины теряют больше и восстанавливаются
 *   медленнее — PMID 30405436.
 * - Huebner 2019: менопауза ускоряет снижение результата — PMID 31169792.
 */

import type { FemaleScreenInput, FemaleScreenResult } from './strength-sport.types';

const SOURCE =
  'PMID 39650568 (тазовое дно, обзор 2024); PMID 37620827 (Huebner 2023); PMID 30405436 (McLellan 2018); PMID 31169792 (Huebner 2019)';

const PELVIC_FLOOR_PROMPT =
  'Тазовое дно: дисфункция 50% у женщин vs 9.3% у мужчин (обзор 2024, PMID 39650568) — направить к специалисту, не диагноз.';
const JOINTS_PROMPT =
  'Колено/плечо/кисть: следить за нагрузкой и болью (Huebner 2023, PMID 37620827); при боли ≥4/10 — снизить вес и разобрать технику.';
const RECOVERY_PROMPT =
  'Восстановление: после 5×5 приседа женщины теряют больше и восстанавливаются медленнее (McLellan 2018, PMID 30405436) — следить за готовностью.';
const MENOPAUSE_PROMPT =
  'Менопауза: больше артралгии и ускоренное снижение результата (Huebner 2019, PMID 31169792) — не форсировать скачки нагрузки.';
const ACL_PROMPT = 'ACL-риск именно в ножницах в литературе не подтверждён — не заявлять как факт.';

export function femaleScreen(input?: FemaleScreenInput | null): FemaleScreenResult | null {
  if (input == null) return null;
  const flags: string[] = [];
  if (input.pelvicFloor) flags.push('pelvic_floor');
  if (input.kneePain) flags.push('knee_pain');
  if (input.shoulderPain) flags.push('shoulder_pain');
  if (input.wristPain) flags.push('wrist_pain');
  if (input.menopause) flags.push('menopause');

  const prompts: string[] = [];
  if (input.pelvicFloor) prompts.push(PELVIC_FLOOR_PROMPT);
  if (input.kneePain || input.shoulderPain || input.wristPain) prompts.push(JOINTS_PROMPT);
  prompts.push(RECOVERY_PROMPT);
  if (input.menopause) prompts.push(MENOPAUSE_PROMPT);
  prompts.push(ACL_PROMPT);

  return {
    flags,
    prompts,
    note: 'Это подсказки-скрининг, не диагноз: жалобы и красные флаги — к специалисту.',
    source: SOURCE,
  };
}
