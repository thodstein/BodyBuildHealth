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
  // Родительный падеж после «из»: «омлет из трёх яиц», «салат из пяти овощей».
  двух: 2,
  трёх: 3,
  трех: 3,
  четырёх: 4,
  четырех: 4,
  пяти: 5,
  шести: 6,
  семи: 7,
  восьми: 8,
  девяти: 9,
  десяти: 10,
  одиннадцати: 11,
  двенадцати: 12,
  тринадцати: 13,
  четырнадцати: 14,
  пятнадцати: 15,
  шестнадцати: 16,
  семнадцати: 17,
  восемнадцати: 18,
  девятнадцати: 19,
  двадцати: 20,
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

const formatNumber = (value: number): string => {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
};

/**
 * «0,5 кг» → «500 г», «1,5 литра» → «1500 мл», «полкило» → «500 г».
 * Парсер понимает только г/мл — без этого «полкило творога» терялось.
 */
function convertBigUnits(text: string): string {
  let out = text;
  out = out.replace(
    /(\d+(?:[.,]\d+)?)\s*(?:кг|килограмм(?:ов|а)?|кило)(?![А-Яа-яЁёA-Za-z])/gi,
    (_m, raw: string) => `${formatNumber(Number.parseFloat(raw.replace(',', '.')) * 1000)} г`,
  );
  out = out.replace(
    /(\d+(?:[.,]\d+)?)\s*(?:л|литр(?:ов|а)?|литра)(?![А-Яа-яЁёA-Za-z])/gi,
    (_m, raw: string) => `${formatNumber(Number.parseFloat(raw.replace(',', '.')) * 1000)} мл`,
  );
  out = out.replace(/(^|[^А-Яа-яЁёA-Za-z])полкило(?![А-Яа-яЁёA-Za-z])/gi, '$1500 г');
  out = out.replace(/(^|[^А-Яа-яЁёA-Za-z])поллитра(?![А-Яа-яЁёA-Za-z])/gi, '$1500 мл');
  return out;
}

/**
 * Бытовые меры речи → граммы/миллилитры (как в каноне quantityToGrams:
 * ст.л. = 15, ч.л. = 5, стакан = 200 мл). «Две столовые ложки оливкового
 * масла», «чайная ложка сахара», «половина банана», «2 стакана молока».
 */
function convertHouseholdUnits(text: string): string {
  let out = text;
  // «два с половиной яйца» → «2,5 яйца».
  out = out.replace(/(\d+)\s+с\s+половиной(?![А-Яа-яЁёA-Za-z])/gi, (_m, n: string) =>
    formatNumber(Number.parseInt(n, 10) + 0.5),
  );
  const replaceSpoon = (wordPattern: string, perSpoon: number) => {
    const withNum = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:${wordPattern})(?![А-Яа-яЁёA-Za-z])`, 'gi');
    out = out.replace(
      withNum,
      (_m, raw: string) => `${formatNumber(Number.parseFloat(raw.replace(',', '.')) * perSpoon)} г`,
    );
    const one = new RegExp(`(^|[^А-Яа-яЁёA-Za-z])(?:${wordPattern})(?![А-Яа-яЁёA-Za-z])`, 'gi');
    out = out.replace(one, (_m, prefix: string) => `${prefix}${formatNumber(perSpoon)} г`);
  };
  // Длинные/специфичные формы — раньше общей «ложки».
  replaceSpoon('(?:чайная|чайные|чайных|чайной)\\s*лож(?:ка|ки|ек|кой)|ч\\.?\\s*л\\.?', 5);
  replaceSpoon('(?:десертная|десертные|десертных|десертной)\\s*лож(?:ка|ки|ек|кой)', 10);
  replaceSpoon('столов(?:ая|ые|ых|ой)\\s*лож(?:ка|ки|ек|кой)|ст\\.?\\s*л\\.?', 15);
  out = out.replace(/(^|[^А-Яа-яЁёA-Za-z])полстакана(?![А-Яа-яЁёA-Za-z])/gi, '$1100 мл');
  out = out.replace(/(?:(\d+(?:[.,]\d+)?)\s*)?стакан(?:а|ов)?(?![А-Яа-яЁёA-Za-z])/gi, (_m, raw?: string) => {
    const mult = raw ? Number.parseFloat(raw.replace(',', '.')) : 1;
    return `${formatNumber((Number.isFinite(mult) && mult > 0 ? mult : 1) * 200)} мл`;
  });
  // «половина банана» / «пол банана» → «0,5 банана».
  out = out.replace(/(^|[^А-Яа-яЁёA-Za-z])(?:половина|пол)\s+(?=[А-Яа-яЁёA-Za-z])/gi, `$1${formatNumber(0.5)} `);
  return out;
}

/**
 * Словесная метка макроса перед числом: «белки 35» → «Б 35».
 * Только перед цифрой: «два белка» (еда) остаётся едой, а не белком-макросом.
 * Полные слова парсер понимает, но на строке без ккал дублирует позицию
 * «Блюдо» из второго прохода; компактные Б/Ж/У разбираются одним проходом.
 *
 * «Протеин» намеренно НЕ метка: «протеин тридцать грамм» — это порошок,
 * раньше он превращался в «Б 30 г» и продукт пропадал из очереди.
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
  // «полтора литра» → «1.5 литра» → ниже «1500 мл».
  text = text.replace(
    /(^|[^А-Яа-яЁёA-Za-z])(полтора|полторы)(?![А-Яа-яЁёA-Za-z])/gi,
    (_m, prefix: string) => `${prefix}1.5`,
  );
  text = convertNumberWords(text);
  // Килограммы/литры и «полкило» → г/мл (после числительных: «два килограмма» → «2000 г»).
  text = convertBigUnits(text);
  // Ложки/стаканы/половины → г/мл/0,5 (после числительных: «две столовые ложки»).
  text = convertHouseholdUnits(text);
  // Единицы: длинные формы до коротких, чтобы «килокалорий» не осталось «ккал»-огрызком.
  text = replaceUnitWord(text, '(?:кило)?калори(?:й|и|я|ю)?', 'ккал');
  text = replaceUnitWord(text, 'грамм(?:ов|а)?', 'г');
  text = replaceUnitWord(text, 'гр', 'г');
  text = replaceUnitWord(text, 'миллилитр(?:ов|а)?', 'мл');
  text = replaceUnitWord(text, 'штук(?:и|а|ов)?', 'шт');
  // «творог пять процентов» → «творог 5%» — так продукт находит каталог.
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*процент(?:ов|а)?(?![А-Яа-яЁёA-Za-z])/gi, '$1%');
  // Словесные метки макросов перед числом → компактные Б/Ж/У.
  text = replaceMacroLabelBeforeNumber(text, 'белк[а-яё]*|белок|protein', 'Б');
  text = replaceMacroLabelBeforeNumber(text, 'жир[а-яё]*|fat', 'Ж');
  text = replaceMacroLabelBeforeNumber(text, 'углев[а-яё]*|угл[а-яё]*|carb[а-яё]*', 'У');
  // Финальная пунктуация речи («Курица 200 г.») ломает якорные regex парсера.
  text = text.replace(/[\s.,!?;:]+$/g, '').trim();
  return text;
}

/* ── Голосовая фраза целиком: приём пищи, команды, несколько блюд ─────────── */

export interface VoiceMealExtraction {
  mealType?: string;
  text: string;
}

/** Убираем ведущие слова-команды: «добавь», «запиши», «я съел» и т. п. */
const VOICE_COMMAND_WORDS =
  'пожалуйста|мне|меня|я|мы|сегодня|сейчас|уже|так|ну|вот|и|а|плюс|ещё|еще|' +
  'добавь|добавить|добавляй|запиши|записать|внеси|внести|сохрани|сохранить|' +
  'отметь|отметить|посчитай|посчитать|учти|учесть|включи|включить|' +
  'съел|съела|съели|покушал|покушала|покушали|выпил|выпила|выпили|' +
  'ел|ела|ели|кушал|кушала|кушали|перекусил|перекусила|перекусили|' +
  'употребил|употребила|было|был|была';

export function stripVoiceCommandWords(text: string): string {
  let out = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!out) return '';
  const lead = new RegExp(`^(?:${VOICE_COMMAND_WORDS})(?![А-Яа-яЁёA-Za-z])[\\s,;:.!?-]*`, 'i');
  let prev = '';
  let guard = 0;
  while (out !== prev && guard++ < 12) {
    prev = out;
    out = out.replace(lead, '').trim();
  }
  out = out.replace(/(?:[\s,]+)пожалуйста(?![А-Яа-яЁёA-Za-z])\s*$/i, '').trim();
  return out;
}

const MEAL_PATTERNS: Array<[RegExp, string]> = [
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?второй\s+завтрак(?:а|е|у|ом)?(?=$|[\s,.;!?])/i, 'Второй завтрак'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?поздний\s+перекус(?:а|е|у|ом)?(?=$|[\s,.;!?])/i, 'Поздний перекус'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?(завтрак(?:а|е|у|ом)?)(?=$|[\s,.;!?])/i, 'Завтрак'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?(обед(?:а|е|у|ом)?)(?=$|[\s,.;!?])/i, 'Обед'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?(ужин(?:а|е|у|ом)?)(?=$|[\s,.;!?])/i, 'Ужин'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?(полдник(?:а|е|у|ом)?)(?=$|[\s,.;!?])/i, 'Полдник'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?(перекус(?:а|е|у|ом)?)(?=$|[\s,.;!?])/i, 'Перекус'],
  [/(?:^|[\s,.;!?])(?:(?:на|в|во|к|для)\s+)?(бранч(?:а|е|у|ом)?)(?=$|[\s,.;!?])/i, 'Завтрак'],
];

/**
 * «добавь в обед курицу двести грамм» → { mealType: 'Обед', text: 'добавь курицу 200 г' }.
 * Приём пищи вытаскивается из фразы до разбора продуктов, чтобы чипы приёма
 * переключились на «Обед» и еда сохранилась именно туда.
 */
export function extractVoiceMealType(text: string): VoiceMealExtraction {
  const raw = String(text ?? '');
  for (const [re, mealType] of MEAL_PATTERNS) {
    const match = re.exec(raw);
    if (!match) continue;
    const start = match.index;
    const end = start + match[0].length;
    const before = raw.slice(0, start);
    const after = raw.slice(end);
    const cleaned = `${before} ${after}`
      .replace(/\s+/g, ' ')
      .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
      .trim();
    return { mealType, text: cleaned };
  }
  return { text: raw.trim() };
}

/**
 * Хвост «Б 35», «белки 30», «330 ккал», «200 г» — это КБЖУ последнего блюда,
 * а не новый продукт; такие фрагменты не разделяем запятой.
 */
const NUTRITION_TAIL_START = new RegExp(
  '^(?:' +
    '(?:б|ж|у)\\s*[:=]?\\s*\\d' +
    '|(?:белк|белок|жир|углев|угл|ккал|калор)[А-Яа-яЁё]*\\s*[:=]?\\s*\\d' +
    '|\\d+(?:[.,]\\d+)?\\s*(?:ккал|кал|kcal)(?![А-Яа-яЁёA-Za-z])' +
    '|\\d+(?:[.,]\\d+)?\\s*(?:г|мл)(?![А-Яа-яЁёA-Za-z])' +
    ')',
  'i',
);

function splitPartByFoodSeparators(part: string): string[] {
  const segments: string[] = [];
  let rest = part.trim();
  let guard = 0;
  while (rest && guard++ < 24) {
    const re = /(?:,|\s+(?:и|плюс|а\s+также)\s+)/gi;
    let splitAt = -1;
    let sepLen = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(rest))) {
      const sep = m[0];
      // «0,5 банана» / «2,5 яйца»: запятая внутри числа — не разделитель блюд.
      if (sep === ',') {
        const prevCh = m.index > 0 ? rest[m.index - 1] : '';
        const nextCh = rest[m.index + 1] || '';
        if (/\d/.test(prevCh) && /\d/.test(nextCh)) continue;
      }
      const right = rest.slice(m.index + m[0].length).trim();
      if (!right) continue;
      if (NUTRITION_TAIL_START.test(right)) continue;
      if (!/[А-Яа-яЁёA-Za-z]{2,}/.test(right)) continue;
      const left = rest.slice(0, m.index).trim();
      if (!left) continue;
      splitAt = m.index;
      sepLen = m[0].length;
      break;
    }
    if (splitAt < 0) {
      segments.push(rest.trim());
      break;
    }
    segments.push(rest.slice(0, splitAt).trim());
    rest = rest.slice(splitAt + sepLen).trim();
  }
  return segments;
}

/**
 * «курица двести грамм и гречка сто грамм» → ['курица 200 г', 'гречка 100 г'].
 * «курица 200 г, белки 35, жиры 7» остаётся одной строкой.
 */
export function splitVoiceFoodSegments(text: string): string[] {
  const parts = String(text ?? '')
    .split(/[\r\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    for (const seg of splitPartByFoodSeparators(part)) {
      const cleaned = seg.replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '').trim();
      if (cleaned) out.push(cleaned);
    }
  }
  return out;
}
