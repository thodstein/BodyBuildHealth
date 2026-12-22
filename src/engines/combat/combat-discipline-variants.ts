/**
 * combat-discipline-variants.ts — дисциплина-специфичные варианты правил/стиля.
 *
 * Только планировочные акценты и подсказки по тестам. Никаких новых медицинских
 * нормативов: уровни доказательности — из docs/COMBAT-PLANNER-RESEARCH-2026-12-21.md
 * (S1–S9, S57–S58); где прямых данных мало — это сказано в `caveat`.
 */
import type { CombatDiscipline, CombatStyleVariant } from './combat.types';

export interface CombatStyleVariantInfo {
  id: CombatStyleVariant;
  label: string;
  parent: CombatDiscipline;
  short: string;
  focus: string;
  rationale: string;
  /** Предпочтительная модальность кондиции при conditioningMode='auto' (планировочное правило). */
  conditioningBias?: 'alactic' | 'lactic' | 'aerobic';
  /** Доп. тесты батареи (id из combat-test-battery / combat-measurements). */
  testIds: string[];
  /** Честная оговорка об ограничениях доказательств. */
  caveat?: string;
  evidence: string;
}

export const COMBAT_STYLE_VARIANTS: CombatStyleVariantInfo[] = [
  {
    id: 'kickboxing_full',
    label: 'Кикбоксинг · фулл-контакт',
    parent: 'kickboxing',
    short: 'Фулл-контакт',
    focus: 'Ноги + кор/ротация + шея; высокая доля высокоинтенсивных раундов.',
    rationale:
      'Вариант фулл-контакт: акцент на ноги/кор/шею и высокоинтенсивные раунды; ударная нагрузка учитывается impact-сводкой.',
    conditioningBias: 'lactic',
    testIds: ['field_tkd_kick'],
    evidence: 'S8 (стиль меняет время высокой интенсивности и RPE), S1/S5',
    caveat: 'Прямых RCT по переносу силовой подготовки в кикбоксинге мало; правило — планировочный ориентир.',
  },
  {
    id: 'kickboxing_light',
    label: 'Кикбоксинг · лайт-контакт',
    parent: 'kickboxing',
    short: 'Лайт-контакт',
    focus: 'Скорость, точность, темп; меньше ударной нагрузки, чем фулл-контакт.',
    rationale: 'Вариант лайт-контакт: акцент на скорость/темп и контроль ударной нагрузки.',
    conditioningBias: 'alactic',
    testIds: ['field_tkd_kick'],
    evidence: 'S8 (различия стилей), S1',
    caveat: 'Данных по лайт-контакту меньше, чем по фулл-контакту; правило — ориентир.',
  },
  {
    id: 'kickboxing_point',
    label: 'Кикбоксинг · пойнт-файтинг',
    parent: 'kickboxing',
    short: 'Пойнт-файтинг',
    focus: 'Короткие вспышки, скорость, возвраты; низкая ударная нагрузка.',
    rationale: 'Вариант пойнт-файтинг: акцент на короткие вспышки и скорость; восстановление между эпизодами.',
    conditioningBias: 'alactic',
    testIds: ['field_tkd_kick'],
    evidence: 'S8 (стиль меняет профиль нагрузки), S5',
    caveat: 'Прямых данных по силовой подготовке в пойнт-файтинге мало; правило — ориентир.',
  },
  {
    id: 'muay_thai',
    label: 'Муай-тай',
    parent: 'kickboxing',
    short: 'Муай-тай',
    focus: 'Клинч, шея/кор, лоу-кики и колени; силовая выносливость.',
    rationale: 'Вариант муай-тай: акцент на шею/клинч/кор и силовую выносливость; ударная нагрузка — сводкой.',
    conditioningBias: 'lactic',
    testIds: ['field_tkd_kick'],
    evidence: 'S9 (опрос: недооценка риска травм), S1/S5',
    caveat: 'Прямых профильных обзоров по муай-тай меньше; часть правил — экспертная практика.',
  },
  {
    id: 'wrestling_freestyle',
    label: 'Борьба · вольная',
    parent: 'wrestling',
    short: 'Вольная',
    focus: 'Тяги/приседы, шея, хват, анаэробная выносливость.',
    rationale: 'Вариант вольная борьба: акцент на тяги/приседы, шею и хват; силовая выносливость.',
    conditioningBias: 'lactic',
    testIds: ['field_sjft'],
    evidence: 'S2 (обзор физических качеств борцов), S57 (SJFT — нормативы для дзюдо, мужчины)',
    caveat: 'Нормативы SJFT опубликованы для дзюдо (мужчины); для вольной борьбы это ориентир, не норма.',
  },
  {
    id: 'wrestling_greco',
    label: 'Борьба · греко-римская',
    parent: 'wrestling',
    short: 'Греко-римская',
    focus: 'Верх тела, тяги, шея/хват; броски и контроль корпуса.',
    rationale: 'Вариант греко-римская борьба: акцент на верх тела, тяги, шею и хват.',
    conditioningBias: 'lactic',
    testIds: ['field_sjft'],
    evidence: 'S2, S57 (оговорка про дзюдо)',
    caveat: 'Нормативы SJFT — для дзюдо (мужчины); для греко-римской — ориентир, не норма.',
  },
  {
    id: 'bjj_gi',
    label: 'БЖЖ · gi',
    parent: 'wrestling',
    short: 'БЖЖ gi',
    focus: 'Хват/шея/тяга, силовая выносливость; схватки 4–6 за день.',
    rationale: 'Вариант БЖЖ gi: акцент на хват/шею/тягу и силовую выносливость; восстановление между схватками.',
    conditioningBias: 'lactic',
    testIds: ['field_sjft'],
    evidence: 'S3 (SR: сила и силовая выносливость связаны с успехом), S57 (оговорка)',
    caveat: 'Данных по женщинам в БЖЖ мало; SJFT — ориентир, не норма для БЖЖ.',
  },
  {
    id: 'bjj_nogi',
    label: 'БЖЖ · no-gi',
    parent: 'wrestling',
    short: 'БЖЖ no-gi',
    focus: 'Хват/шея/кор, темп и контроль позиции без кимоно.',
    rationale: 'Вариант БЖЖ no-gi: акцент на хват/шею/кор и темп; восстановление между схватками.',
    conditioningBias: 'lactic',
    testIds: ['field_sjft'],
    evidence: 'S3, S57 (оговорка)',
    caveat: 'Прямых данных по no-gi меньше; SJFT — ориентир, не норма для БЖЖ.',
  },
];

const BY_ID: Record<string, CombatStyleVariantInfo> = Object.fromEntries(COMBAT_STYLE_VARIANTS.map((v) => [v.id, v]));

export function getCombatStyleVariant(id?: string | null): CombatStyleVariantInfo | null {
  if (!id) return null;
  return BY_ID[String(id)] || null;
}

export function styleVariantsForDiscipline(discipline?: string | null): CombatStyleVariantInfo[] {
  const d = String(discipline || '').toLowerCase();
  if (d === 'kickboxing') return COMBAT_STYLE_VARIANTS.filter((v) => v.parent === 'kickboxing');
  if (d === 'wrestling') return COMBAT_STYLE_VARIANTS.filter((v) => v.parent === 'wrestling');
  return [];
}

export function variantTestIds(id?: string | null): string[] {
  return getCombatStyleVariant(id)?.testIds || [];
}

export function variantConditioningBias(id?: string | null): 'alactic' | 'lactic' | 'aerobic' | null {
  return getCombatStyleVariant(id)?.conditioningBias || null;
}

export function variantRationale(id?: string | null): string | null {
  const v = getCombatStyleVariant(id);
  if (!v) return null;
  return `${v.rationale} (доказательства: ${v.evidence}${v.caveat ? `; ${v.caveat}` : ''})`;
}

export function validateCombatStyleVariants(): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const v of COMBAT_STYLE_VARIANTS) {
    if (seen.has(v.id)) errs.push(`${v.id}: дубль`);
    seen.add(v.id);
    if (!v.label || !v.rationale) errs.push(`${v.id}: пустые поля`);
    if (!v.parent) errs.push(`${v.id}: нет дисциплины`);
  }
  return errs;
}
