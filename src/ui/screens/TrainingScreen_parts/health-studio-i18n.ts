/**
 * health-studio-i18n.ts — RU/EN-слой UI-хрома новых разделов студии «Здоровье»
 * (волна 23): заголовки, подписи, кнопки, placeholder'ы, подсказки и пустые
 * состояния новых компонентов.
 *
 * База — общий locale-store `src/data/interactions-labels` (`he_locale_v1`,
 * RU по умолчанию, переключение — существующим переключателем языка).
 * Правила:
 *  - RU-строка возвращается байт-в-байт (RU-тесты и скринридеры не меняются);
 *  - EN-строка — явная пара к RU; неизвестная строка → RU-fallback;
 *  - тексты, которые генерируют движки (события таймлайна, статусы, ответы
 *    ассистента, дисклеймеры движков, названия болезней/симптомов) и данные из
 *    localStorage не переводятся здесь — они остаются RU до полной i18n-волны.
 */
import { useCallback } from 'react';
import { pick, useLocale, type Locale } from '../../../data/interactions-labels';

export type { Locale };
export { pick };

/** Хук: `t(ru, en)` перерисовывается при смене языка. */
export function useHealthT(): { t: (ru: string, en: string) => string; locale: Locale } {
  const locale = useLocale();
  const t = useCallback((ru: string, en: string) => pick(locale, ru, en), [locale]);
  return { t, locale };
}
