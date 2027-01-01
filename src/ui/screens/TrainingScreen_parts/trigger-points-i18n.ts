/**
 * trigger-points-i18n.ts — RU/EN-слой интерфейса раздела «Триггерные точки» (JT W9).
 *
 * База — общий locale-store `src/data/interactions-labels` (`he_locale_v1`,
 * RU по умолчанию). Правила:
 *  - RU-строка возвращается байт-в-байт;
 *  - EN-строка — явная пара к RU; данные источника (тексты мышц, ТТ, гайдов,
 *    исследований) остаются EN как в референсе (перевод помечается отдельно).
 */
import { useCallback } from 'react';
import { pick, useLocale, type Locale } from '../../../data/interactions-labels';

export type { Locale };
export { pick };

/** Хук: `t(ru, en)` перерисовывается при смене языка. */
export function useTpI18n(): { t: (ru: string, en: string) => string; locale: Locale } {
  const locale = useLocale();
  const t = useCallback((ru: string, en: string) => pick(locale, ru, en), [locale]);
  return { t, locale };
}
