/**
 * food-search.engine.ts — локальный поиск по FOOD_DB для поля «Добавить еду».
 *
 * Чистая функция над массивом продуктов: без импорта баз, без сети, без DOM.
 * Даёт ранжирование «exact → prefix → все токены-префиксы → токен внутри слова →
 * синоним → опечатка» и разумный запас на бытовые слова («ветчина», «мясо», «овсянка»),
 * которых в каталоге нет как отдельных названий.
 *
 * Словарь синонимов ниже — ИМЕННО СЛОВАРЬ ПОИСКА (бытовые названия и стеммы для
 * сопоставления слов из пользовательского ввода), а не медицинские утверждения о
 * составе или свойствах продуктов.
 */

export interface SearchableFood {
  id?: string;
  name: string;
  description?: string;
  category?: string;
  brand?: string;
  aliases?: readonly string[];
  tags?: readonly string[];
}

export type FoodMatchReason = 'exact' | 'prefix' | 'tokens' | 'synonym' | 'fuzzy';

export interface FoodMatch<T> {
  item: T;
  /** Меньше — выше в выдаче: 0 exact, 1 prefix, 2 tokens (все слова — префиксы), 3 tokens (слово внутри имени), 4 synonym, 5 fuzzy. */
  score: number;
  reason: FoodMatchReason;
}

const DEFAULT_LIMIT = 20;

/**
 * Группы взаимозаменяемых слов (раскрываются в обе стороны).
 * Стеммы (например «курин», «свин») нужны потому, что в каталоге стоят
 * прилагательные («Куриная грудка», «Свиная вырезка»), а пользователь пишет существительное.
 */
const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  // Овсянка: хлопья/геркулес/oat
  ['овсянка', 'овсяные', 'овсян', 'геркулес', 'oat', 'овес'],
  // Ветчина: окорок/буженина/хамон
  ['ветчина', 'ветчин', 'окорок', 'буженина', 'буженин', 'хамон'],
  // Колбаса как продукт: толькo сама колбаса (сосиски/сардельки — отдельная группа ниже)
  ['колбаса', 'колбас', 'колбасн'],
  // Сосиски/сардельки — настоящая синонимия между собой
  ['сосиски', 'сосиск', 'сардельки', 'сардельк'],
  // Конкретные виды мяса — каждый вид отдельно, чтобы «говядина» не находила курицу
  ['говядина', 'говядин', 'говяж'],
  ['свинина', 'свин', 'свиной'],
  ['курица', 'курин', 'куриц'],
  ['индейка', 'индейк'],
  ['баранина', 'баранин', 'ягненок', 'ягненк'],
  // Творог/творожный
  ['творог', 'творож', 'творожн'],
  // Хлеб/батон/булка
  ['хлеб', 'батон', 'булка', 'булк'],
  // Рис/рисовая
  ['рис', 'рисовая', 'рисов'],
  // Картофель/картошка
  ['картофель', 'картоф', 'картошка', 'картошк'],
  // Латиница ↔ кириллица для брендов и сетей РФ / маркетплейсов
  ['bombbar', 'бомббар', 'бомбар'],
  ['chikalab', 'чикалаб', 'чикабар', 'chikabar'],
  ['snaq', 'снек', 'снак'],
  ['proteinrex', 'протеинрекс'],
  ['fitkit', 'фиткит'],
  ['bionova', 'бионова'],
  ['epica', 'эпика'],
  ['teos', 'теос'],
  ['exponenta', 'экспонента'],
  ['danone', 'данон', 'простоквашино'],
  ['hochland', 'хохланд'],
  ['barilla', 'барилла'],
  ['korner', 'корнер', 'кернер'],
  ['alpro', 'альпро'],
  ['nemoloko', 'немолоко'],
  ['vici', 'вичи'],
  ['bonduelle', 'бондюэль'],
  ['heinz', 'хайнц'],
  ['maxler', 'макслер'],
  ['geneticlab', 'генетик', 'генетиклаб'],
  ['prime', 'прайм'],
  ['ozon', 'озон'],
  ['wildberries', 'вайлдберриз', 'вб', 'wb'],
  ['vkusvill', 'вкусвилл', 'вв'],
  ['pyaterochka', 'пятерочка', '5ка'],
  ['magnit', 'магнит'],
  ['perekrestok', 'перекресток'],
  ['lenta', 'лента'],
  ['samokat', 'самокат'],
  ['fazer', 'фацер'],
  ['viola', 'виола'],
  ['galbani', 'гальбани'],
  ['hortex', 'хортекс'],
  ['corny', 'корни'],
  ['snickers', 'сникерс'],
  ['milka', 'милка'],
  ['whey', 'вей'],
  ['auchan', 'ашан'],
  ['lavka', 'лавка', 'яндекс'],
  ['dodo', 'додо'],
  ['rostics', 'ростикс', 'kfc', 'кфс'],
  ['teremok', 'теремок'],
  ['tanuki', 'тануки'],
  ['cofix', 'кофикс'],
  ['myprotein', 'майпротеин'],
  ['biotech', 'биотеч'],
  ['scitec', 'скайтек'],
  ['quest', 'квест'],
  ['grenade', 'гренейд'],
  ['bite', 'байт'],
  ['aroy', 'арой'],
  ['garnec', 'гарнец'],
  // Wave NB20: новые сети РФ, популярные бренды и категории быстрого поиска
  ['chizhik', 'чижик', 'светаево', 'вернер', 'щедрый'],
  ['metro', 'метро', 'aro', 'rioba'],
  ['kb', 'кб', 'красное и белое'],
  ['fixprice', 'фикс прайс', 'fix price'],
  ['vkusnoteevo', 'вкуснотеево'],
  ['ekoniva', 'эконива'],
  ['fitnessshock', 'фитнесшок', 'fitness shock'],
  ['cremette', 'креметте'],
  ['almette', 'альметте'],
  ['oltermanni', 'ольтерманни'],
  ['doshirak', 'доширак', 'дошик'],
  ['rollton', 'роллтон'],
  ['burgerking', 'бургер кинг', 'воппер', 'whopper'],
  ['шаурма', 'шаверма', 'донер', 'doner', 'денер'],
  ['пельмени', 'бульмени'],
  ['скир', 'skyr'],
  ['хумус', 'hummus'],
  // Wave NB21: дополнительные бренды и повседневные продукты РФ
  ['пастила', 'белевская'],
  ['зефир', 'шармэль'],
  ['даниссимо', 'danissimo'],
  ['свитлогорье', 'светлогорье'],
  ['нео', 'neo', 'high protein'],
  ['айран', 'тан'],
  ['макмаффин', 'фреш маффин'],
  ['боржоми', 'ессентуки', 'нарзан'],
  ['цикорий', 'кофе без кофеина'],
  // Wave NB23–NB24: новые сети, рационы, пекарни и кухни РФ
  ['dixy', 'дикси', 'первым делом'],
  ['okey', 'окей'],
  ['globus', 'глобус', 'ваш выбор'],
  ['spar', 'спар', 'eurospar', 'евроспар'],
  ['ermolino', 'ермолино'],
  ['coolclever', 'куулклевер', 'мяснов'],
  ['levelkitchen', 'level', 'левел', 'китчен'],
  ['growfood', 'grow', 'гроу'],
  ['myfood', 'майфуд'],
  ['performancefood', 'перформанс'],
  ['sushiwok', 'сушивок'],
  ['papajohns', 'папа джонс'],
  ['subway', 'сабвей', 'subjoy'],
  ['буше', 'вольчека', 'вольчек'],
  ['хинкали', 'хачапури', 'шашлык', 'люля', 'лагман', 'манты'],
  ['фобо', 'рамен', 'бао'],
];

/**
 * Обобщающие слова: раскрываются ТОЛЬКО от запроса к названию, не наоборот.
 * «мясо» находит все виды мяса, но «говядина» не находит курицу и свинину.
 * «сосиски» не выдаёт всю колбасу — «колбаса» и сосиски не симметричны.
 */
const GENERIC_TERMS: Record<string, readonly string[]> = {
  мясо: ['мяс', 'говядин', 'свин', 'курин', 'индейк', 'баранин', 'фарш'],
  // «клетчатка» → порошок псиллиума и отруби (src/data/fiber-foods.ts):
  // пользователь ищет тип продукта, а в названиях стоят «псиллиум»/«отруби».
  клетчатка: ['клетчатк', 'псиллиум', 'отруб', 'шелух'],
  колбаса: ['колбас', 'сосиск', 'сардельк', 'ветчин'],
  рыба: ['рыб', 'лосос', 'треск', 'минтай', 'тунец', 'скумбри', 'сельд', 'форел'],
};

const EMPTY: ReadonlySet<string> = new Set<string>();

let synonymIndex: Map<string, Set<string>> | null = null;

function buildSynonymIndex(): Map<string, Set<string>> {
  const index = new Map<string, Set<string>>();
  for (const group of SYNONYM_GROUPS) {
    const members = group.map((word) => normalizeFoodQuery(word)).filter(Boolean);
    for (const word of members) {
      let aliases = index.get(word);
      if (!aliases) {
        aliases = new Set<string>();
        index.set(word, aliases);
      }
      for (const other of members) {
        if (other !== word) aliases.add(other);
      }
    }
  }
  return index;
}

function synonymsFor(word: string): ReadonlySet<string> {
  if (!synonymIndex) synonymIndex = buildSynonymIndex();
  return synonymIndex.get(word) ?? EMPTY;
}

/** Обобщающие стеммы для запроса («мясо» → виды мяса); обратное направление не работает. */
function genericStemsFor(word: string): readonly string[] {
  return GENERIC_TERMS[word] ?? [];
}

/** lowercase, ё→е, знаки и лишние пробелы схлопываются в одиночный пробел. */
export function normalizeFoodQuery(query: string): string {
  return query
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Допуск на опечатку: 3 символа и меньше — без опечаток, 4–5 — 1, 6+ — 2. */
function fuzzyTolerance(word: string): number {
  if (word.length <= 3) return 0;
  if (word.length <= 5) return 1;
  return 2;
}

const EN_TO_RU_MAP: Record<string, string> = {
  q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з',
  a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д',
  z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь',
  '[': 'х', ']': 'ъ', ';': 'ж', "'": 'э', ',': 'б', '.': 'ю', '`': 'ё',
};

export function flipEnToRuLayout(raw: string): string {
  const lower = String(raw || '').toLowerCase();
  let changed = false;
  let out = '';
  for (const ch of lower) {
    const mapped = EN_TO_RU_MAP[ch];
    if (mapped) {
      out += mapped;
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : '';
}

/** Оптимальное расстояние Дамерау-Левенштейна (транспозиция соседних = 1) с порогом max. */
function levenshteinWithin(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) d[i][0] = i;
  for (let j = 0; j < cols; j += 1) d[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    let rowMin = d[i][0];
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > max) return false;
  }
  return d[a.length][b.length] <= max;
}

function matchSingleToken(q: string, nameWords: readonly string[]): { score: number; reason: FoodMatchReason } | null {
  if (nameWords.some((w) => w.startsWith(q))) return { score: 2, reason: 'tokens' };
  if (q.length >= 2 && nameWords.some((w) => w.includes(q))) return { score: 3, reason: 'tokens' };

  const aliases = synonymsFor(q);
  if (
    aliases.size > 0 &&
    nameWords.some((w) => {
      for (const alias of aliases) {
        if (w === alias || w.startsWith(alias)) return true;
      }
      return false;
    })
  ) {
    return { score: 4, reason: 'synonym' };
  }

  const stems = genericStemsFor(q);
  if (stems.length > 0 && nameWords.some((w) => stems.some((stem) => w === stem || w.startsWith(stem)))) {
    return { score: 4, reason: 'synonym' };
  }

  const tolerance = fuzzyTolerance(q);
  if (tolerance > 0 && nameWords.some((w) => levenshteinWithin(q, w, tolerance))) {
    return { score: 5, reason: 'fuzzy' };
  }
  return null;
}

function matchName(
  name: string,
  queryNorm: string,
  queryWords: readonly string[],
): { score: number; reason: FoodMatchReason } | null {
  const nameNorm = normalizeFoodQuery(name);
  if (!nameNorm) return null;
  const nameWords = nameNorm.split(' ');

  if (nameNorm === queryNorm) return { score: 0, reason: 'exact' };
  if (nameNorm.startsWith(`${queryNorm} `)) return { score: 1, reason: 'prefix' };

  let worstScore = 0;
  let worstReason: FoodMatchReason = 'tokens';
  for (const q of queryWords) {
    const tokenHit = matchSingleToken(q, nameWords);
    if (!tokenHit) return null;
    if (tokenHit.score > worstScore) {
      worstScore = tokenHit.score;
      worstReason = tokenHit.reason;
    }
  }
  return { score: worstScore, reason: worstReason };
}

/**
 * Поиск по локальному каталогу. Не мутирует входной массив; результат
 * детерминирован: score ↑, затем меньше слов в названии (точнее совпадение),
 * затем название по алфавиту, затем id.
 */
export function searchLocalFoods<T extends SearchableFood>(
  items: readonly T[],
  query: string,
  limit: number = DEFAULT_LIMIT,
): FoodMatch<T>[] {
  const max = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_LIMIT;
  const runSearch = (qStr: string, scorePenalty: number): FoodMatch<T>[] => {
    const queryNorm = normalizeFoodQuery(qStr);
    if (queryNorm.length < 2) return [];
    const queryWords = queryNorm.split(' ');
    const found: FoodMatch<T>[] = [];
    for (const item of items) {
      if (!item || typeof item.name !== 'string') continue;
      const byName = matchName(item.name, queryNorm, queryWords);
      let hit = byName;
      if (!hit && (item.brand || item.aliases?.length || item.tags?.length)) {
        const extra = [item.name, item.brand || '', ...(item.aliases || []), ...(item.tags || [])]
          .filter(Boolean)
          .join(' ');
        const byFields = matchName(extra, queryNorm, queryWords);
        if (byFields) {
          // Смешанное совпадение (бренд/магазин + продукт) чуть ниже точного совпадения в самом названии.
          hit = { score: byFields.score + 1, reason: byFields.reason };
        }
      }
      if (!hit) continue;
      found.push({ item, score: hit.score + scorePenalty, reason: scorePenalty > 0 ? 'fuzzy' : hit.reason });
    }
    return found;
  };

  let matches = runSearch(query, 0);
  if (matches.length === 0 && /[a-z]/i.test(query)) {
    const ruFixed = flipEnToRuLayout(query);
    if (ruFixed) matches = runSearch(ruFixed, 4);
  }

  matches.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    // При равном score более конкретное (короткое) название релевантнее длинного:
    // «Творог ВкусВилл рассыпчатый 5%» (4 слова) должен идти выше
    // «Творог ВкусВилл обезжиренный 0.5%» (5 слов) и бонусного
    // «Творог безлактозный 5% (ВкусВилл / Parmalat)» (6 слов) при запросе
    // «Творог ВкусВилл 5%».
    const nameA = normalizeFoodQuery(a.item.name);
    const nameB = normalizeFoodQuery(b.item.name);
    const wordsA = nameA.split(' ').length;
    const wordsB = nameB.split(' ').length;
    if (wordsA !== wordsB) return wordsA - wordsB;
    const byName = nameA.localeCompare(nameB, 'ru');
    if (byName !== 0) return byName;
    return String(a.item.id ?? '').localeCompare(String(b.item.id ?? ''));
  });

  return matches.slice(0, max);
}
