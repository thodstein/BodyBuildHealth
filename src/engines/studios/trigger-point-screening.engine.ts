/**
 * trigger-point-screening.engine.ts — JT W2/W4: «Проверка» — 4 шага, red-flag гейт 2 уровней.
 *
 * Чистый детерминированный движок (без React/сети):
 *  1) где болит — 1–3 области из 16;
 *  2) как ощущается / что усиливает / сколько длится (чипы);
 *  3) вопросы — СНАЧАЛА red-flag скрин двух уровней:
 *     • «срочно сегодня» (urgent) — прекратить самопомощь, срочно к врачу/скорая;
 *     • «к врачу в течение дней» (clinician) — плановый осмотр врача;
 *  4) результат: мышцы-кандидаты (из локатора, порядок референса) + «обсудите с врачом/тренером».
 *
 * При любом отмеченном red flag мышцы НЕ показываются (стоп-экран).
 * Тексты red flags — из референса (страница Diagnose → «Red flags requiring prompt
 * medical care»; досье мышц → «When to seek assessment»); приложение не добавляет
 * своих медицинских порогов. Это не диагноз.
 */
import type { BodyPainRegionId, TriggerMuscleDef } from '../../data/myofascial/types';
import { candidateMusclesForAreas, type AreaCandidate } from './trigger-point-locator.engine';

export type TpRedFlagLevel = 'urgent' | 'clinician';

export interface TpRedFlagItem {
  id: string;
  level: TpRedFlagLevel;
  textRu: string;
  textEn: string;
}

/**
 * Red-flag скрин двух уровней.
 * Основано на тексте MyofascialPain.com (диагностика → «Red flags requiring prompt medical
 * care»: прогрессирующая слабость конечности, онемение корешкового/«седлового» типа,
 * нарушение функций таза, необъяснимые лихорадка/потеря веса, давление/боль в груди или
 * челюсти при нагрузке, внезапная сильная головная боль, боль после крупной травмы)
 * и на блоках «When to seek assessment» досье мышц.
 */
export const TP_RED_FLAGS: TpRedFlagItem[] = [
  {
    id: 'progressive_weakness',
    level: 'urgent',
    textRu: 'Прогрессирующая слабость в руке или ноге',
    textEn: 'Progressive limb weakness',
  },
  {
    id: 'saddle_or_radicular_numbness',
    level: 'urgent',
    textRu: 'Онемение по корешковому типу или в области «седла» (промежность)',
    textEn: 'Numbness in a nerve-root or saddle distribution',
  },
  {
    id: 'bowel_bladder',
    level: 'urgent',
    textRu: 'Нарушение работы кишечника или мочевого пузыря (недержание, задержка)',
    textEn: 'Bowel or bladder changes',
  },
  {
    id: 'chest_jaw_pressure',
    level: 'urgent',
    textRu: 'Давление или боль в груди / челюсти при физической нагрузке',
    textEn: 'Chest or jaw pressure with exertion',
  },
  {
    id: 'sudden_severe_headache',
    level: 'urgent',
    textRu:
      'Внезапная необычно сильная головная боль, боль в шее с нарушением зрения, речи, равновесия или чувствительности',
    textEn: 'Sudden severe headache or neck pain with visual, speech, balance or limb symptoms',
  },
  {
    id: 'major_trauma',
    level: 'urgent',
    textRu: 'Боль после серьёзной травмы (падение, ДТП, удар)',
    textEn: 'Pain following major trauma',
  },
  {
    id: 'fever_weight_loss',
    level: 'clinician',
    textRu: 'Необъяснимые лихорадка или потеря веса',
    textEn: 'Unexplained fever or weight loss',
  },
  {
    id: 'weakness_after_surgery',
    level: 'clinician',
    textRu: 'Новая слабость, «крыловидная лопатка» или выраженная асимметрия, особенно после операции на шее',
    textEn: 'New shoulder droop, scapular winging or marked weakness, particularly after neck surgery',
  },
  {
    id: 'persistent_or_worsening',
    level: 'clinician',
    textRu: 'Боль усиливается или не проходит, несмотря на самопомощь в течение 1–2 недель',
    textEn: 'Pain keeps worsening or does not settle despite self-care for 1–2 weeks',
  },
];

export interface TpScreeningOption {
  id: string;
  ru: string;
  en: string;
}

/** Шаг 2: характер ощущений. */
export const TP_FEELING_OPTIONS: TpScreeningOption[] = [
  { id: 'dull_ache', ru: 'Тупая, ноющая боль', en: 'Dull ache' },
  { id: 'tight_band', ru: 'Чувствуется «жгут» или комок в мышце', en: 'A tight band or knot in the muscle' },
  { id: 'burning', ru: 'Жжение или покалывание', en: 'Burning or tingling' },
  { id: 'sharp', ru: 'Острая, простреливающая', en: 'Sharp, shooting pain' },
  { id: 'pressure_point', ru: 'Болит при надавливании на точку', en: 'Tender to press on a spot' },
  { id: 'heaviness', ru: 'Ощущение тяжести', en: 'Heaviness' },
];

/** Шаг 2: что усиливает боль. */
export const TP_AGGRAVATOR_OPTIONS: TpScreeningOption[] = [
  { id: 'movement', ru: 'При движении', en: 'With movement' },
  { id: 'after_sitting', ru: 'После долгого сидения', en: 'After sitting for a long time' },
  { id: 'after_training', ru: 'После тренировки / нагрузки', en: 'After training or load' },
  { id: 'morning', ru: 'Утром после сна', en: 'In the morning after sleep' },
  { id: 'night', ru: 'Ночью', en: 'At night' },
  { id: 'stress', ru: 'В стрессе', en: 'Under stress' },
  { id: 'cold', ru: 'На холоде', en: 'In the cold' },
  { id: 'stillness', ru: 'При долгой статической позе', en: 'During prolonged static posture' },
];

/** Шаг 2: длительность. */
export const TP_DURATION_OPTIONS: TpScreeningOption[] = [
  { id: 'days', ru: 'Меньше недели', en: 'Less than a week' },
  { id: 'weeks', ru: '1–4 недели', en: '1–4 weeks' },
  { id: 'months', ru: '1–3 месяца', en: '1–3 months' },
  { id: 'longer', ru: 'Больше 3 месяцев', en: 'More than 3 months' },
];

export const TP_SCREENING_DISCLAIMER_RU =
  'Проверка справочная и не является диагнозом: она подсказывает, какие мышцы бывают источником боли в выбранной области, и когда стоит обратиться к врачу.';

export interface TpScreeningAnswers {
  areas: BodyPainRegionId[];
  feelings: string[];
  aggravators: string[];
  duration?: string;
  /** id отмеченных red flags. */
  redFlags: string[];
}

export const EMPTY_SCREENING_ANSWERS: TpScreeningAnswers = {
  areas: [],
  feelings: [],
  aggravators: [],
  redFlags: [],
};

export function isStep1Valid(a: Pick<TpScreeningAnswers, 'areas'>): boolean {
  return Array.isArray(a.areas) && a.areas.length >= 1 && a.areas.length <= 3;
}

export function redFlagById(id: string): TpRedFlagItem | undefined {
  return TP_RED_FLAGS.find((f) => f.id === id);
}

export function redFlagsByLevel(level: TpRedFlagLevel): TpRedFlagItem[] {
  return TP_RED_FLAGS.filter((f) => f.level === level);
}

export interface TpScreeningResult {
  /** true — показан стоп-экран, мышцы не показываются. */
  stop: boolean;
  /** Уровень сработавших red flags (null — флагов нет). */
  level: TpRedFlagLevel | null;
  urgent: TpRedFlagItem[];
  clinician: TpRedFlagItem[];
  candidates: AreaCandidate[];
}

/** Оценка «Проверки»: сначала red flags (стоп), иначе — мышцы-кандидаты по областям. */
export function evaluateTriggerScreening(
  answers: Partial<TpScreeningAnswers>,
  locator: Parameters<typeof candidateMusclesForAreas>[0],
  musclesById: Map<string, TriggerMuscleDef> | Record<string, TriggerMuscleDef>,
  limit = 12,
): TpScreeningResult {
  const flaggedIds = Array.isArray(answers.redFlags) ? answers.redFlags : [];
  const flagged = TP_RED_FLAGS.filter((f) => flaggedIds.includes(f.id));
  const urgent = flagged.filter((f) => f.level === 'urgent');
  const clinician = flagged.filter((f) => f.level === 'clinician');
  if (flagged.length > 0) {
    return { stop: true, level: urgent.length > 0 ? 'urgent' : 'clinician', urgent, clinician, candidates: [] };
  }
  const areas = Array.isArray(answers.areas) ? answers.areas.slice(0, 3) : [];
  const candidates = areas.length > 0 ? candidateMusclesForAreas(locator, areas, musclesById, limit) : [];
  return { stop: false, level: null, urgent: [], clinician: [], candidates };
}

/** Подпись итога (RU) для шапки результата. */
export function screeningOutcomeNote(stop: boolean): string {
  return stop
    ? 'Отмечен признак, при котором самопомощь не заменяет осмотр врача. Мышцы-кандидаты в этом случае не показываются.'
    : 'Это не диагноз: список — мышцы, которые часто отдают боль в выбранные области. Обсудите его с врачом или тренером.';
}
