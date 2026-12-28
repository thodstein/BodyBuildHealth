/**
 * diagnostic-studio-i18n.ts — RU/EN-слой новых поверхностей «Студии диагностики».
 *
 * База — общий locale-store `src/data/interactions-labels` (`he_locale_v1`,
 * RU по умолчанию, переключение — существующим переключателем языка).
 * Правила:
 *  - RU-строка возвращается байт-в-байт (RU-тесты и скринридеры не меняются);
 *  - EN-строка — явная пара к RU; неизвестная строка → RU-fallback;
 *  - числительные: RU — через `ru-plural` (именительный счёт), EN — через
 *    простое one/many без выдуманных исключений.
 */
import { useCallback } from 'react';
import { getLocale, pick, useLocale, type Locale } from '../../../data/interactions-labels';
import { ruCount, type RuPluralForms } from '../../../engines/ru-plural';
import type { DiagDirectionId, DiagStageId } from './diagnostic-studio-model';

export type { Locale };
export type DiagLocale = Locale;
export { getLocale, pick, useLocale };

/** Английские названия этапов маршрута (RU-подписи живут в `DIAG_STAGES`). */
export const DIAG_STAGE_EN: Record<DiagStageId, string> = {
  diagnose: 'Diagnostics',
  cause: 'Cause',
  correct: 'Correction',
  exercise: 'Exercises',
  technique: 'Technique',
  retest: 'Dynamics',
};

/** Английские названия направлений (RU — в `DIAG_DIRECTIONS`). */
export const DIAG_DIRECTION_EN: Record<DiagDirectionId, string> = {
  bb: 'Bodybuilding',
  movement: 'PL · Movement',
  wl: 'Weightlifting',
  strongman: 'Strongman',
  arm: 'Armwrestling',
  armlift: 'Armlifting',
};

/** Английские короткие описания этапов (RU — `short` в `DIAG_STAGES`). */
export const DIAG_STAGE_SHORT_EN: Record<DiagStageId, string> = {
  diagnose: 'Screening, tests, measurements, video and diary — facts only.',
  cause: 'Weak link and mechanism, not a “everything is bad” label.',
  correct: 'Priority, dose, weeks and where to embed into the plan.',
  exercise: 'Concrete corrective exercises, substitutions and protocols.',
  technique: 'Error → cue → movement change and recheck.',
  retest: 'Retest and before/after comparison, not a one-off verdict.',
};

/** Перевод строки по текущему locale (чистая функция — для тестов и моделей). */
export function diagText(locale: Locale, ru: string, en: string): string {
  return locale === 'en' ? en : ru;
}

/** Хук: `t(ru, en)` перерисовывается при смене языка. */
export function useDiagT(): { locale: Locale; t: (ru: string, en: string) => string } {
  const locale = useLocale();
  const t = useCallback((ru: string, en: string) => diagText(locale, ru, en), [locale]);
  return { locale, t };
}

/**
 * «N + существительное» в нужном языке:
 *  - ru: `ruCount(n, ['модуль', 'модуля', 'модулей'])` → «3 модуля»;
 *  - en: `n === 1 ? '1 module' : '3 modules'`.
 */
export function diagCount(
  locale: Locale,
  n: number,
  formsRu: RuPluralForms,
  formsEn: readonly [one: string, many: string],
): string {
  if (locale === 'en') return `${n} ${n === 1 ? formsEn[0] : formsEn[1]}`;
  return ruCount(n, formsRu);
}

const DAY_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Момент даты в локальном времени: «YYYY-MM-DD» — это локальная полночь этого
 * дня (НЕ UTC-полночь, иначе в отрицательных поясах дата сдвигалась бы на день),
 * полный ISO/строка — обычный `Date.parse`.
 */
export function diagDayMs(iso: string | null | undefined): number | null {
  const s = String(iso ?? '').trim();
  if (!s) return null;
  const m = DAY_ONLY_RE.exec(s);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    return Number.isFinite(dt.getTime()) ? dt.getTime() : null;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** Даты: ISO → локальная дата (dd.mm.yyyy) без зависимости от браузерных локалей. */
export function diagDate(iso: string | null | undefined): string {
  const t = diagDayMs(iso);
  if (t == null) return '—';
  const d = new Date(t);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

/** Дата + время (чч:мм) для фактов и ретестов. */
export function diagDateTime(iso: string | null | undefined): string {
  const t = diagDayMs(iso);
  if (t == null) return '—';
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${diagDate(iso)} ${hh}:${mi}`;
}

/** Человеческое расстояние до даты: «сегодня», «через 3 дн.», «просрочен на 2 дн.». */
export function diagDueLabel(
  locale: Locale,
  iso: string | null | undefined,
  now: number = Date.now(),
): { text: string; overdue: boolean; today: boolean } {
  const t = diagDayMs(iso);
  if (t == null) {
    return { text: diagText(locale, 'дата не задана', 'no date'), overdue: false, today: false };
  }
  const dayMs = 24 * 60 * 60 * 1000;
  const startOf = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const diffDays = Math.round((startOf(t) - startOf(now)) / dayMs);
  const pluralRu = (n: number) => ruCount(Math.abs(n), ['день', 'дня', 'дней']);
  const pluralEn = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`;
  const days = (n: number) => (locale === 'en' ? pluralEn(n) : pluralRu(n));
  if (diffDays === 0) return { text: diagText(locale, 'сегодня', 'today'), overdue: false, today: true };
  if (diffDays > 0) {
    return {
      text: locale === 'en' ? `in ${days(diffDays)}` : `через ${days(diffDays)}`,
      overdue: false,
      today: false,
    };
  }
  return {
    text: locale === 'en' ? `${days(diffDays)} overdue` : `просрочен на ${days(diffDays)}`,
    overdue: true,
    today: false,
  };
}
