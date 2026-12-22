/**
 * strength-sport-i18n.ts — F-15 (2026-12-22): каркас RU/EN для ключевых строк
 * силового планировщика ТА/стронгмена.
 *
 * База — общий locale-store `data/interactions-labels` (`he_locale_v1`, RU по
 * умолчанию, EN поверх). Неизвестная строка → честный RU-fallback (EN не
 * выдумывается). Глубокие легаси-блоки пока RU-only — это зафиксировано как
 * остаток, а не выдаётся за полный EN.
 */
import { getLocale, pick, setLocale, useLocale, type Locale } from '../../../data/interactions-labels';

export { getLocale, pick, setLocale, useLocale, type Locale };

export const SS_EN_DICT: Record<string, string> = {
  // ── Шапка / режимы ──
  '🏋️ Тяжёлая атлетика — PRO': '🏋️ Olympic Weightlifting — PRO',
  '🪨 Силовой экстрим — PRO': '🪨 Strongman — PRO',
  '🔀 Гибрид — PRO': '🔀 Hybrid — PRO',
  '📋 Мои планы': '📋 My plans',
  '🔄 Начать заново': '🔄 Start over',
  Быстрый: 'Quick',
  Обычный: 'Normal',
  Про: 'Pro',
  'Режим работы': 'Work mode',
  'Режим работы: Быстрый': 'Work mode: Quick',
  'Режим работы: Обычный': 'Work mode: Normal',
  'Режим работы: Про': 'Work mode: Pro',
  'Быстрый: 3 шага (Старт → Сборка → План), обязательный мини-скрин безопасности; остальное — разумные значения по умолчанию.':
    'Quick: 3 steps (Start → Build → Plan), a mandatory mini safety screen; the rest are sensible defaults.',
  'Обычный: полный мастер с подсказками и рекомендуемыми значениями; продвинутое — по желанию.':
    'Normal: full wizard with hints and recommended values; advanced options are optional.',
  'Про: все параметры, инструменты, источники и доказательность; 8 шагов.':
    'Pro: all parameters, tools, sources and evidence; 8 steps.',

  // ── Шаги ──
  '1 Параметры': '1 Parameters',
  '2 Атлет': '2 Athlete',
  '3 Вне зала': '3 Outside',
  '4 Сплит': '4 Split',
  '5 План': '5 Plan',
  '6 Качество': '6 Quality',
  '📤 Экспорт': '📤 Export',
  '🧰 Инструменты': '🧰 Tools',
  Старт: 'Start',
  Сборка: 'Build',
  План: 'Plan',
  'Далее →': 'Next →',
  '← Назад': '← Back',

  // ── Ключевые кнопки мастера ──
  'Собрать план': 'Build plan',
  '✦ Собрать план': '✦ Build plan',
  '↶ Отменить правку': '↶ Undo edit',
  '↷ Повторить': '↷ Redo',
  'Отменить правку': 'Undo edit',
  'Повторить правку': 'Redo edit',
  'Открыть мои планы': 'Open my plans',
  Назад: 'Back',
  'Начать заново — сбросить текущий план, год и сезон': 'Start over — reset the current plan, year and season',
  Сбросить: 'Reset',
  Отмена: 'Cancel',
  Сохранить: 'Save',
  'Показать все': 'Show all',
  Свернуть: 'Collapse',
  'Мои планы': 'My plans',
  'Что делаем?': 'What are we doing?',

  // ── Ключевые блоки плана (фактически подключены через L()) ──
  'Сводка плана': 'Plan summary',
  'Сравнение недель': 'Week comparison',
  'Экспорт и шаринг': 'Export & sharing',
  Отменить: 'Undo',
  Повторить: 'Redo',
};

/** Ключевые строки меню/кнопок, для которых EN-перевод обязателен (тест-гард F-15). */
export const SS_I18N_KEY_STRINGS: string[] = [
  '🏋️ Тяжёлая атлетика — PRO',
  '🪨 Силовой экстрим — PRO',
  '🔀 Гибрид — PRO',
  '📋 Мои планы',
  '🔄 Начать заново',
  'Быстрый',
  'Обычный',
  'Про',
  '1 Параметры',
  '2 Атлет',
  '3 Вне зала',
  '4 Сплит',
  '5 План',
  '6 Качество',
  '📤 Экспорт',
  '🧰 Инструменты',
  'Старт',
  'Сборка',
  'План',
  'Далее →',
  '← Назад',
  '✦ Собрать план',
  '↶ Отменить правку',
  '↷ Повторить',
  'Открыть мои планы',
  'Назад',
  'Сбросить',
  'Отмена',
  'Сохранить',
  'Показать все',
  'Свернуть',
  'Мои планы',
  'Что делаем?',
  'Сводка плана',
  'Сравнение недель',
  'Экспорт и шаринг',
  'Отменить',
  'Повторить',
];

/** Перевод строки: EN из словаря (fallback — исходный RU), RU — как есть. */
export function ssT(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return SS_EN_DICT[ru] ?? ru;
}

/** Хук для компонентов: `const { locale, L } = useSsT();` → `L('строка RU')`. */
export function useSsT(): { locale: Locale; L: (ru: string, en?: string) => string } {
  const locale = useLocale();
  const L = (ru: string, en?: string): string => {
    if (locale !== 'en') return ru;
    return en ?? SS_EN_DICT[ru] ?? ru;
  };
  return { locale, L };
}

/** Подпись шага с учётом EN-словаря (RU-значение остаётся по умолчанию). */
export function ssStepTitle(locale: Locale, ruLabel: string): string {
  return ssT(locale, ruLabel);
}
