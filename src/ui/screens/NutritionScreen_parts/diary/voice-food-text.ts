/**
 * voice-food-text.ts — нормализация текста голосовой диктовки под парсер дневника.
 *
 * Распознаватель речи часто отдаёт числа и единицы словами:
 *   «курица двести грамм триста тридцать килокалорий»
 * Парсер еды (`nutrition-ocr-parser`) ждёт цифры и канонические единицы:
 *   «курица 200 г 330 ккал»
 * Без нормализации такие фразы дают пустой результат или ломают имя/вес
 * («Курица 200 грамм 330 калорий» → имя «Курица 200 грамм», 33 г).
 *
 * Нормализация намеренно консервативная: трогаем только последовательности
 * числительных и отдельные слова-единицы; если порядок числительных
 * нестандартный («пять сто»), фразу не переводим, чтобы не выдумать число.
 */

const NUM_UNITS: Record<string, number> = {
  ноль: 0,
  нуль: 0,
  один: 1,
  одна: 1,
  одно: 1,
  одну: 1,
  два: 2,
  две: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
  одиннадцать: 11,
  двенадцать: 12,
  тринадцать: 13,
  четырнадцать: 14,
  пятнадцать: 15,
  шестнадцать: 16,
  семнадцать: 17,
  восемнадцать: 18,
  девятнадцать: 19,
  двадцать: 20,
  тридцать: 30,
  сорок: 40,
  пятьдесят: 50,
  шестьдесят: 60,
  семьдесят: 70,
  восемьдесят: 80,
  девяносто: 90,
  сто: 100,
  двести: 200,
  триста: 300,
  четыреста: 400,
  пятьсот: 500,
  шестьсот: 600,
  семьсот: 700,
  восемьсот: 800,
  девятьсот: 900,
};

const THOUSAND_FORMS = new Set(['тысяча', 'тысячи', 'тысяч']);

/** Слова-числительные в порядке убывания длины, чтобы regex собирал длинные первые. */
const NUM_WORD_ALTERNATION = [...Object.keys(NUM_UNITS), ...THOUSAND_FORMS]
  .sort((a, b) => b.length - a.length)
  .join('|');

/**
 * Сумма русских числительных: «двести тридцать пять» → 235, «две тысячи» → 2000.
 * Нестандартный порядок или «ноль» посреди фразы → null (не трогаем текст).
 */
export function parseRussianNumeral(words: string[]): number | null {
  if (words.length === 0) return null;
  if (words.length === 1) {
    const single = NUM_UNITS[words[0]];
    return single === undefined ? null : single;
  }
  let total = 0;
  let group = 0;
  let last: number | undefined;
  for (const w of words) {
    if (THOUSAND_FORMS.has(w)) {
      total += (group || 1) * 1000;
      group = 0;
      last = undefined;
      continue;
    }
    const v = NUM_UNITS[w];
    if (v === undefined) return null;
    if (v === 0) return null; // «ноль» отдельным числом поддержан выше
    if (last !== undefined && v >= last) return null;
    group += v;
    last = v;
  }
  return total + group;
}

/** Заменить последовательности числительных на цифры (кириллице-safe границы слов). */
function convertNumberWords(text: string): string {
  const re = new RegExp(
    `(^|[^А-Яа-яЁёA-Za-z])((?:${NUM_WORD_ALTERNATION})(?:\\s+(?:${NUM_WORD_ALTERNATION}))*)(?![А-Яа-яЁёA-Za-z])`,
    'gi',
  );
  return text.replace(re, (match, prefix: string, phrase: string) => {
    const words = phrase.toLowerCase().split(/\s+/);
    const value = parseRussianNumeral(words);
    return value === null ? match : `${prefix}${value}`;
  });
}

/** Заменить слово-единицу на каноническую (кириллице-safe границы слов). */
function replaceUnitWord(text: string, pattern: string, replacement: string): string {
  const re = new RegExp(`(^|[^А-Яа-яЁёA-Za-z])(${pattern})(?![А-Яа-яЁёA-Za-z])`, 'gi');
  return text.replace(re, (_m, prefix: string) => `${prefix}${replacement}`);
}

/**
 * Словесная метка макроса перед числом: «белки 35» → «Б 35».
 * Только перед цифрой: «два белка» (еда) остаётся едой, а не белком-макросом.
 * Полные слова парсер понимает, но на строке без ккал дублирует позицию
 * «Блюдо» из второго прохода; компактные Б/Ж/У разбираются одним проходом.
 */
function replaceMacroLabelBeforeNumber(text: string, pattern: string, replacement: string): string {
  const re = new RegExp(`(^|[^А-Яа-яЁёA-Za-z])(${pattern})(?![А-Яа-яЁёA-Za-z])(?=[\\s:.,-]*\\d)`, 'gi');
  return text.replace(re, (_m, prefix: string) => `${prefix}${replacement}`);
}

/**
 * «Курица двести грамм, триста тридцать килокалорий!» →
 * «курица 200 г, 330 ккал!»
 *
 * Для парсера важны именно канонические единицы: «грамм»/«калорий» он не
 * понимает (см. regex в nutrition-ocr-parser) и молча портит позицию.
 */
export function normalizeVoiceFoodText(raw: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  text = convertNumberWords(text);
  // Единицы: длинные формы до коротких, чтобы «килокалорий» не осталось «ккал»-огрызком.
  text = replaceUnitWord(text, '(?:кило)?калори(?:й|и|я|ю)?', 'ккал');
  text = replaceUnitWord(text, 'грамм(?:ов|а)?', 'г');
  text = replaceUnitWord(text, 'гр', 'г');
  text = replaceUnitWord(text, 'миллилитр(?:ов|а)?', 'мл');
  text = replaceUnitWord(text, 'штук(?:и|а|ов)?', 'шт');
  // Словесные метки макросов перед числом → компактные Б/Ж/У.
  text = replaceMacroLabelBeforeNumber(text, 'белк[а-яё]*|белок|протеин[а-яё]*|protein', 'Б');
  text = replaceMacroLabelBeforeNumber(text, 'жир[а-яё]*|fat', 'Ж');
  text = replaceMacroLabelBeforeNumber(text, 'углев[а-яё]*|угл[а-яё]*|carb[а-яё]*', 'У');
  // Финальная пунктуация речи («Курица 200 г.») ломает якорные regex парсера.
  text = text.replace(/[\s.,!?;:]+$/g, '').trim();
  return text;
}
