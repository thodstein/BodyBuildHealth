/**
 * combat-i18n.ts — RU/EN-слой планировщика единоборств (P1-1, 26.12.2026).
 *
 * База — общий locale-store `data/interactions-labels` (`he_locale_v1`, RU по
 * умолчанию). EN покрывает ключевые поверхности: главную/«Сегодня», библиотеку
 * упражнений, методику/глоссарий (хром), HUD/сводку плана, шаги/пути/режимы
 * конструктора, экспортные кнопки. Глубокие легаси-тексты мастера и контент-
 * словари остаются RU-fallback (честно, без выдуманных переводов).
 */
import { getLocale, pick, setLocale, useLocale, type Locale } from '../../../data/interactions-labels';

export { getLocale, pick, setLocale, useLocale, type Locale };

export function useCombatI18n() {
  const locale = useLocale();
  const L = (ru: string, en: string): string => pick(locale, ru, en);
  return { locale, L };
}

/** Для чистых функций/тестов: перевод по текущему locale. */
export function combatT(ru: string, en: string, locale: Locale = getLocale()): string {
  return pick(locale, ru, en);
}

/** Подписи шагов мастера (RU/EN) — общие для навигации и статусной строки. */
export const COMBAT_STEP_LABELS: Record<string, { ru: string; en: string }> = {
  params: { ru: '1 Параметры', en: '1 Parameters' },
  athlete: { ru: '2 Атлет', en: '2 Athlete' },
  outside: { ru: '3 Вне зала', en: '3 Outside' },
  split: { ru: '4 Сплит', en: '4 Split' },
  plan: { ru: '5 План', en: '5 Plan' },
  quality: { ru: '6 Качество', en: '6 Quality' },
  export: { ru: '📤 Экспорт', en: '📤 Export' },
};

export function combatStepLabel(step: string, locale: Locale = getLocale()): string {
  const row = COMBAT_STEP_LABELS[step];
  if (!row) return step;
  return locale === 'en' ? row.en : row.ru;
}
