/**
 * arm-i18n.ts — языковой слой ARM-модуля: RU (база) / EN / ES (третий язык — испанский).
 *
 * Зачем отдельный слой, а не глобальный `Locale`:
 *  - глобальный стор `data/interactions-labels` (`he_locale_v1`) остаётся RU/EN и
 *    не ломает типы `'ru' | 'en'` в остальных экранах приложения;
 *  - ARM-модуль получает собственный выбор языка (`he_arm_lang_v1`: 'ru' | 'en' | 'es').
 *    Если выбор не задан, ARM следует глобальному локалю (RU/EN) — прежнее поведение.
 *    Явная смена глобального языка из профиля сбрасывает ARM-переопределение.
 *
 * Словари — точные пары «русская строка → перевод» (RU-ветка возвращает исходную
 * строку байт-в-байт, поэтому существующие RU-тесты не меняются). Неизвестная строка
 * в EN падает в RU (честный fallback, перевод не выдумывается), в ES — ES → EN → RU.
 * Ключи словарей собраны по строковым литералам ARM-движка и ARM-UI (партиции
 * `arm-i18n/en/*` и `arm-i18n/es/*`), см. `arm-i18n-parity.test.ts`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getLocale, subscribeLocale } from './interactions-labels';
import ARM_EN from './arm-i18n/en';
import ARM_ES from './arm-i18n/es';

export type ArmLang = 'ru' | 'en' | 'es';

const ARM_LANG_KEY = 'he_arm_lang_v1';
const ARM_LANG_EVENT = 'he-arm-lang';

type ArmLangListener = (lang: ArmLang) => void;
const armLangListeners = new Set<ArmLangListener>();

const normKey = (s: string): string => s.replace(/\s+/g, ' ').trim();

function readOverride(): ArmLang | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ARM_LANG_KEY);
    return raw === 'ru' || raw === 'en' || raw === 'es' ? raw : null;
  } catch {
    return null;
  }
}

/** Текущий язык ARM-модуля: явный выбор ARM → глобальный локаль → 'ru'. */
export function getArmLang(): ArmLang {
  const override = readOverride();
  if (override) return override;
  return getLocale() === 'en' ? 'en' : 'ru';
}

function emitArmLang(): void {
  const lang = getArmLang();
  for (const fn of Array.from(armLangListeners)) {
    try {
      fn(lang);
    } catch {
      /* битый подписчик не должен ломать переключение */
    }
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(ARM_LANG_EVENT));
    }
  } catch {
    /* среда без событий */
  }
}

/** Явный выбор языка ARM-модуля (RU/EN/ES). */
export function setArmLang(lang: ArmLang): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(ARM_LANG_KEY, lang);
  } catch {
    /* storage недоступен */
  }
  emitArmLang();
}

/** Сбросить ARM-переопределение — язык снова следует глобальному локалю. */
export function clearArmLang(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_LANG_KEY);
  } catch {
    /* storage недоступен */
  }
  emitArmLang();
}

let lastGlobalLocale: string = getLocale();

// Смена глобального языка из профиля применяется и к ARM: переопределение снимается.
// Повторный setLocale с тем же значением не должен сбрасывать явный выбор ARM.
subscribeLocale((loc) => {
  if (loc === lastGlobalLocale) {
    emitArmLang();
    return;
  }
  lastGlobalLocale = loc;
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(ARM_LANG_KEY) != null) {
      localStorage.removeItem(ARM_LANG_KEY);
    }
  } catch {
    /* storage недоступен */
  }
  emitArmLang();
});

/** Подписка на язык ARM (учитывает и смену глобального локаля, и явный выбор ARM). */
export function subscribeArmLang(fn: ArmLangListener): () => void {
  armLangListeners.add(fn);
  return () => {
    armLangListeners.delete(fn);
  };
}

/** Хук: ререндер при смене языка ARM/глобального. */
export function useArmLang(): ArmLang {
  const [lang, setLang] = useState<ArmLang>(getArmLang);
  useEffect(() => subscribeArmLang(setLang), []);
  return lang;
}

const EN_DICT: Record<string, string> = ARM_EN;
const ES_DICT: Record<string, string> = ARM_ES;

function dictGet(dict: Record<string, string>, key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;
}

interface PatternEntry {
  re: RegExp;
  key: string;
  out: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const DIGIT_CAP = '(\\d+(?:[.,]\\d+)?(?:[–-]\\d+(?:[.,]\\d+)?)?)';

function compilePatterns(dict: Record<string, string>): PatternEntry[] {
  const out: PatternEntry[] = [];
  for (const [k, v] of Object.entries(dict)) {
    if (!/\{\d+\}/.test(k)) continue;
    // Слишком общие шаблоны без букв («{0}°», «{0}{1}») дают ложные срабатывания
    // на чужих строках — их не компилируем. Шаблоны с одной буквой («{0} с»,
    // «Н{0}», «Д{0}», «{0}–{1} ч») компилируем с цифровыми захватами, чтобы
    // слова на ту же букву («Нет», «Нагрузка») не превращались в «Wет».
    const literal = k.replace(/\{\d+\}/g, '');
    const letters = (literal.match(/\p{L}/gu) || []).length;
    const allowGeneric = (literal.replace(/\s+/g, '').length >= 8 && /[\p{L}]{3,}/u.test(literal)) || letters >= 2;
    const parts = k.split(/\{\d+\}/g).map(escapeRegExp);
    try {
      if (allowGeneric) {
        out.push({ re: new RegExp('^' + parts.join('(.+?)') + '$', 's'), key: k, out: v });
      } else if (letters === 1) {
        out.push({ re: new RegExp('^' + parts.join(DIGIT_CAP) + '$', 's'), key: k, out: v });
      }
    } catch {
      /* некорректный шаблон-ключ пропускаем */
    }
  }
  // Длинные (более специфичные) шаблоны проверяются первыми.
  out.sort((a, b) => b.key.length - a.key.length);
  return out;
}

let _patternsEn: PatternEntry[] | null = null;
let _patternsEs: PatternEntry[] | null = null;
const _patternCache: Record<'en' | 'es', Map<string, string | null>> = { en: new Map(), es: new Map() };

function patternLookup(lang: 'en' | 'es', ru: string, depth = 0): string | undefined {
  const cache = _patternCache[lang];
  if (depth === 0 && cache.has(ru)) return cache.get(ru) ?? undefined;
  let patterns = lang === 'es' ? _patternsEs : _patternsEn;
  if (!patterns) {
    patterns = compilePatterns(lang === 'es' ? ES_DICT : EN_DICT);
    if (lang === 'es') _patternsEs = patterns;
    else _patternsEn = patterns;
  }
  const dict = lang === 'es' ? ES_DICT : EN_DICT;
  for (const p of patterns) {
    const m = p.re.exec(ru);
    if (!m) continue;
    const caps = m.slice(1);
    const res = p.out.replace(/\{(\d+)\}/g, (_all, idx: string) => {
      const raw = caps[Number(idx)] ?? '';
      const n = normKey(raw);
      // Аргумент шаблона тоже может быть переводимой строкой (составные фразы движка):
      // точный словарь → вложенный шаблон (глубина ≤ 2), иначе оставляем как есть.
      const sub = dictGet(dict, n) ?? (depth < 2 && n.length >= 2 ? patternLookup(lang, n, depth + 1) : undefined);
      return sub ?? raw;
    });
    if (depth === 0) {
      if (cache.size >= 4000) cache.clear();
      cache.set(ru, res);
    }
    return res;
  }
  if (depth === 0) {
    if (cache.size >= 4000) cache.clear();
    cache.set(ru, null);
  }
  return undefined;
}

/**
 * Поиск перевода по точной русской строке:
 *  1) точное совпадение;
 *  2) совпадение с нормализованными пробелами;
 *  3) шаблон с плейсхолдерами `{0}`, `{1}`, … (для строк с интерполяцией: `Угол {0}°`).
 */
export function armDictLookup(lang: 'en' | 'es', ru: string): string | undefined {
  const dict = lang === 'es' ? ES_DICT : EN_DICT;
  const direct = dictGet(dict, ru);
  if (direct != null) return direct;
  const n = normKey(ru);
  if (n !== ru) {
    const hit = dictGet(dict, n);
    if (hit != null) return hit;
  }
  return patternLookup(lang, n);
}

/**
 * Перевод строки для явного языка:
 *  ru → как есть; en → en-аргумент ?? EN-словарь ?? RU; es → ES-словарь ?? en ?? EN ?? RU.
 */
export function armLocalize(lang: ArmLang, ru: string, en?: string): string {
  if (lang === 'ru') return ru;
  if (lang === 'en') return en ?? armDictLookup('en', ru) ?? ru;
  return armDictLookup('es', ru) ?? en ?? armDictLookup('en', ru) ?? ru;
}

/** Перевод строки по ТЕКУЩЕМУ языку ARM (для helper-функций вне компонентов). */
export function armL(ru: string, en?: string): string {
  return armLocalize(getArmLang(), ru, en);
}

/** Перевод пары ru/en по языку ARM (RU → ru, EN → en, ES → ES-словарь ?? en). */
export function armPick<T>(lang: ArmLang, ru: T, en: T): T {
  if (lang === 'en') return en;
  if (lang === 'es') {
    if (typeof ru === 'string') {
      const es = armDictLookup('es', ru);
      if (es != null) return es as unknown as T;
    }
    return en;
  }
  return ru;
}

/**
 * Глубокий перевод значения по текущему языку ARM: строки в массивах/объектах
 * (например, тексты из движков: rationale, предупреждения, подсказки).
 * Нестроковые примитивы и функции возвращаются как есть.
 */
export function armLDeep<T>(value: T, lang: ArmLang = getArmLang()): T {
  if (typeof value === 'string') {
    if (lang === 'ru') return value;
    const ru = value as unknown as string;
    const hit =
      lang === 'en' ? (armDictLookup('en', ru) ?? ru) : (armDictLookup('es', ru) ?? armDictLookup('en', ru) ?? ru);
    return hit as unknown as T;
  }
  if (Array.isArray(value)) {
    if (lang === 'ru') return value;
    return value.map((v) => armLDeep(v, lang)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    if (lang === 'ru') return value;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value; // классы/Map/Date не трогаем
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = armLDeep(v, lang);
    }
    return out as T;
  }
  return value;
}

/** Хук для компонентов: `const L = useArmL();` → `L('строка RU')`. Стабилен на локаль. */
export function useArmL(): (ru: string, en?: string) => string {
  const [lang, setLang] = useState<ArmLang>(getArmLang);
  useEffect(() => subscribeArmLang(setLang), []);
  return useCallback((ru: string, en?: string) => armLocalize(lang, ru, en), [lang]);
}

/** Хук для сложных случаев: язык + L + глубокий перевод LD. */
export function useArmI18n(): {
  lang: ArmLang;
  en: boolean;
  es: boolean;
  L: (ru: string, en?: string) => string;
  LD: <T>(v: T) => T;
} {
  const lang = useArmLang();
  return useMemo(
    () => ({
      lang,
      en: lang !== 'ru',
      es: lang === 'es',
      L: (ru: string, en?: string) => armLocalize(lang, ru, en),
      LD: <T>(v: T): T => armLDeep(v, lang),
    }),
    [lang],
  );
}

export { ARM_EN, ARM_ES };
