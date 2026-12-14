/**
 * strength-sport-ta-female.engine.ts — женский модуль ТА (скрининг + политика фаз).
 *
 * Никаких диагнозов: только проверяемые подсказки и источники.
 *
 * Источники:
 * - Тазовая стенка: недержание у пауэрлифтерш 41.0-48.8%, у тяжелоатлеток 36.6-54.1%;
 *   чаще при становой (42.5%) и приседе (36.3%); 59.1% терпят на обычной тренировке,
 *   50.2% — на соревнованиях (Alves 2025, PMID 39918585; Mahoney 2023, PMID 36930880).
 * - Железо: дефицит у спортсменок до 60%, ферритин <40 µg/L — ориентир дефицита;
 *   эффекты приёма — на выносливость, на анаэробную мощность противоречивы
 *   (Pengelly 2025, PMID 39536912). Дозу назначает врач.
 * - Фазы цикла: мета-анализ 78 исследований — тривиальный эффект на силу
 *   (ES −0.06, 95% CrI −0.16…0.04), GRADE low (McNulty 2020, PMID 32661839);
 *   umbrella review — «преждевременно заключать» о влиянии на адаптации
 *   (Colenso-Semple 2023, PMID 37033884); RCT фазовой периодизации (HV/LV ×
 *   фолликулярная/лютеиновая) различий не дал, все p ≥ 0.17 (D'Souza 2026, PMID 42160459).
 * - Контрацепция: ОК не меняют силу/гипертрофию — ES 0.10 (−0.08…0.28) и
 *   0.01 (−0.11…0.13) (Nolan 2024, PMID 37755666).
 * - McLellan 2018 (PMID 30405436): 5×5 у женщин — больше утомления, чем у мужчин.
 * - Huebner 2023 (PMID 37620827), Huebner 2019 (PMID 31169792): Masters-женщины,
 *   суставы/менопауза/плотность костей.
 */

import type { FemaleScreenInput, FemaleScreenResult } from './strength-sport.types';

const SOURCE =
  'PMID 39918585 (Alves 2025); PMID 36930880 (Mahoney 2023); PMID 39536912 (Pengelly 2025); ' +
  "PMID 32661839 (McNulty 2020); PMID 37033884 (Colenso-Semple 2023); PMID 42160459 (D'Souza 2026); " +
  'PMID 37755666 (Nolan 2024); PMID 30405436 (McLellan 2018); PMID 37620827 (Huebner 2023); ' +
  'PMID 31169792 (Huebner 2019)';

const PELVIC_FLOOR_PROMPT =
  'Тазовое дно: недержание у тяжелоатлеток 36.6-54.1%, чаще при становой (42.5%) и приседе (36.3%) ' +
  '(Alves 2025, PMID 39918585); 59.1% сталкивались с ним на тренировке, 67.9% считали это нормой ' +
  '(Mahoney 2023, PMID 36930880) — это не норма, тазовое дно тренируется и лечится.';
const JOINTS_PROMPT =
  'Колено/плечо/кисть: чаще у Masters-женщин; боль ≥4/10 — пауза и разбор техники (Huebner 2023, PMID 37620827).';
const RECOVERY_PROMPT =
  'Восстановление: после 5×5 у женщин больше утомления, чем у мужчин (McLellan 2018, PMID 30405436) — ' +
  'не добавлять объём «на всякий случай».';
const MENOPAUSE_PROMPT =
  'Менопауза: суставы и восстановление — Huebner 2023 (PMID 37620827); плотность костей проверяется врачом, ' +
  'цифр в наших источниках нет.';
const ACL_PROMPT = 'ACL: данных о повышенном риске именно в ножницах у лифтерш нет — не пугаем без источника.';
const IRON_PROMPT =
  'Железо: дефицит встречается у спортсменок до 60%, ориентир — ферритин <40 µg/L (Pengelly 2025, ' +
  'PMID 39536912). Проверьте ферритин; дозу и сроки назначает врач.';
const CONTRACEPTION_NOTE =
  'Оральные контрацептивы не снижают силу и гипертрофию: ES 0.10 и 0.01 (Nolan 2024, PMID 37755666).';
const REDS_PROMPT =
  'RED-S (IOC 2023, PMID 37752011): резкое снижение веса, отсутствие менструаций, постоянная усталость, ' +
  'частые переломы — повод к врачу, а не «ещё один блок».';
const PERIMENOPAUSE_PROMPT =
  'Перименопауза (≈40-55): приливы, сон, суставы — объём корректируется по самочувствию, а не по календарю ' +
  '(Huebner 2023, PMID 37620827).';
const PHASE_POLICY =
  'Фазовых коррекций объёма по умолчанию нет: мета-анализ не находит систематического влияния фазы на силу ' +
  "(ES −0.06, McNulty 2020, PMID 32661839), RCT фазовой периодизации различий не дал (D'Souza 2026, " +
  'PMID 42160459). Менять объём под фазу — индивидуальное решение по самочувствию, не по календарю.';

function isoToUtcDay(iso?: string | null): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
}

/**
 * Недели плана, попадающие в лютеиновую фазу (дни 15..длина цикла) по календарю
 * пользователя. Неделя считается лютеиновой, если ≥4 её дней — в окне.
 * Это арифметика календаря, а не физиология: коррекции объёма применяются
 * только если пользователь включил режим и задал процент.
 */
export function femaleLutealWeeks(opts: {
  cycleStartDate?: string | null;
  planStart?: string | null;
  cycleLengthDays?: number | null;
  weeks: number;
}): number[] {
  const anchor = isoToUtcDay(opts.cycleStartDate);
  const plan = isoToUtcDay(opts.planStart);
  if (anchor == null || plan == null) return [];
  const len = Math.max(21, Math.min(35, Math.round(Number(opts.cycleLengthDays) || 28)));
  const total = Math.max(0, Math.round(Number(opts.weeks) || 0));
  const out: number[] = [];
  for (let w = 1; w <= total; w++) {
    let lutealDays = 0;
    for (let d = 0; d < 7; d++) {
      const abs = plan + (w - 1) * 7 + d;
      const day = (((abs - anchor) % len) + len) % len; // 0-based день цикла
      if (day >= 14) lutealDays++;
    }
    if (lutealDays >= 4) out.push(w);
  }
  return out;
}

/** Параметры фазового режима из входа плана (off/calendar + процент). */
export function femalePhasePlan(
  input: any,
  planStart?: string | null,
  weeks?: number,
): {
  weeks: number[];
  pct: number;
  note: string;
} {
  const mode = input?.femalePhaseMode;
  const total = Math.max(0, Math.round(Number(weeks) || 0));

  // Режим «по самочувствию»: чек-ин ≤2.5/5 — снижаем объём рабочих недель на
  // выбранный процент. Это авторегуляция по жалобам, а не фазовая «наука».
  if (mode === 'symptoms') {
    const pctSym = Math.max(0, Math.min(20, Math.round(Number(input?.femaleSymptomVolumePct) || 0)));
    if (pctSym <= 0) return { weeks: [], pct: 0, note: '' };
    const score = Number(input?.checkinScore);
    if (!Number.isFinite(score)) {
      return { weeks: [], pct: 0, note: 'Режим «по самочувствию» включён, но чек-ина нет — объём не меняем' };
    }
    if (score > 2.5) {
      return { weeks: [], pct: 0, note: `Режим «по самочувствию»: чек-ин ${score}/5 — объём не снижаем` };
    }
    return {
      weeks: Array.from({ length: total }, (_, i) => i + 1),
      pct: pctSym,
      note: `Самочувствие: чек-ин ${score}/5 ≤ 2.5 → −${pctSym}% объёма рабочих недель (авторегуляция по жалобам, не фазовая норма)`,
    };
  }

  const pct = Math.max(0, Math.min(20, Math.round(Number(input?.femaleLutealVolumePct) || 0)));
  if (mode !== 'calendar' || pct <= 0) return { weeks: [], pct: 0, note: '' };
  const list = femaleLutealWeeks({
    cycleStartDate: input?.femaleCycleStartDate,
    planStart,
    cycleLengthDays: input?.femaleCycleLengthDays,
    weeks: total,
  });
  return {
    weeks: list,
    pct,
    note: list.length
      ? `Фазовая коррекция: −${pct}% объёма в неделях ${list.join(', ')} (ваш календарь; доказательств обязательности нет)`
      : `Фазовая коррекция включена (−${pct}%), но в горизонте нет лютеиновых недель по календарю`,
  };
}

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
  prompts.push(IRON_PROMPT);
  prompts.push(REDS_PROMPT);
  prompts.push(PERIMENOPAUSE_PROMPT);
  prompts.push(ACL_PROMPT);

  return {
    flags,
    prompts,
    phasePolicy: PHASE_POLICY,
    ironPrompt: IRON_PROMPT,
    contraceptionNote: CONTRACEPTION_NOTE,
    note: 'Это подсказки-скрининг, не диагноз: лечебные решения — только врач.',
    source: SOURCE,
  };
}
