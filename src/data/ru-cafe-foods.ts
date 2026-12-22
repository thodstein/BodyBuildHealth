/**
 * ru-cafe-foods.ts — популярные меню сетей быстрого питания, кофеен, столовых и кафе РФ
 * (Вкусно — и точка, Rostic's / KFC, Бургер Кинг, Додо Пицца, Теремок / Крошка Картошка,
 * Кофейни Cofix / Stars / Шоколадница, Суши / Азия: Тануки / Якитория, Шаурма / Столовая).
 *
 * Отдельно от FOOD_DB, чтобы не сдвигать seeded-пулы генератора рационов.
 * Все КБЖУ приведены строго на 100 г продукта; реальная порция указана в servingSize.
 */
import type { FoodItem } from '../core/nutrition-database';
import { searchLocalFoods } from '../engines/food-search.engine';

export type RuCafeChainId =
  | 'vkusno'
  | 'rostics'
  | 'burgerking'
  | 'dodo'
  | 'teremok'
  | 'coffee'
  | 'sushi'
  | 'street';

export interface RuCafeChainMeta {
  id: RuCafeChainId;
  label: string;
  emoji: string;
  color: string;
}

export const RU_CAFE_CHAINS: Record<RuCafeChainId, RuCafeChainMeta> = {
  vkusno: { id: 'vkusno', label: 'Вкусно — и точка', emoji: '🍔', color: '#f59e0b' },
  rostics: { id: 'rostics', label: "Rostic's / KFC", emoji: '🍗', color: '#ef4444' },
  burgerking: { id: 'burgerking', label: 'Бургер Кинг', emoji: '👑', color: '#ea580c' },
  dodo: { id: 'dodo', label: 'Додо Пицца', emoji: '🍕', color: '#f97316' },
  teremok: { id: 'teremok', label: 'Теремок / Картошка', emoji: '🥞', color: '#22c55e' },
  coffee: { id: 'coffee', label: 'Кофейни РФ', emoji: '☕', color: '#a855f7' },
  sushi: { id: 'sushi', label: 'Суши / Азия', emoji: '🍣', color: '#38bdf8' },
  street: { id: 'street', label: 'Шаурма / Столовая', emoji: '🌯', color: '#14b8a6' },
};

export interface RuCafeFoodItem extends FoodItem {
  chain: RuCafeChainId;
  brand: string;
  cuisine: 'fastfood' | 'russian' | 'italian' | 'asian';
  aliases?: string[];
}

type CafeTuple = [
  id: string,
  name: string,
  chain: RuCafeChainId,
  brand: string,
  cuisine: RuCafeFoodItem['cuisine'],
  kcal: number,
  protein: number,
  fat: number,
  carbs: number,
  fiber: number,
  servingSize: string,
  aliases?: string[],
];

const CHAIN_WORDS: Record<RuCafeChainId, string> = {
  vkusno: 'вкусно и точка макдональдс mcdonalds бургер',
  rostics: 'ростикс кфс rostics kfc курица',
  burgerking: 'бургер кинг burger king bk воппер whopper',
  dodo: 'додо пицца dodo додстер',
  teremok: 'теремок teremok крошка картошка блины',
  coffee: 'кофейня кофикс cofix шоколадница stars surf кофе',
  sushi: 'тануки tanuki якитория суши роллы азия',
  street: 'шаурма шаверма донер столовая бизнес ланч',
};

function makeCafe(row: CafeTuple): RuCafeFoodItem {
  const [id, name, chain, brand, cuisine, kcal, protein, fat, carbs, fiber, servingSize, aliases] = row;
  const meta = RU_CAFE_CHAINS[chain];
  return {
    id,
    name,
    chain,
    brand,
    cuisine,
    category: 'fast_food',
    kcal,
    protein,
    fat,
    carbs,
    fiber,
    gi: 60,
    servingSize,
    foodState: 'cooked',
    tier: 'basic',
    timing: 'any',
    aliases: Array.from(new Set([...(aliases || []), CHAIN_WORDS[chain]])),
    description: `${meta.label} · ${servingSize}`,
  };
}

const CAFE_SEEDS: CafeTuple[] = [
  // ── Вкусно — и точка (10) ────────────────────────────────────────────────
  ['ru_cafe_vkusno_bighit', 'Биг Хит (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 238, 12.1, 12.6, 18.8, 1.4, '1 шт (220 г)', ['биг хит биг мак']],
  ['ru_cafe_vkusno_grand', 'Гранд (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 257, 15.0, 13.7, 18.4, 1.2, '1 шт (204 г)', ['гранд роял чизбургер']],
  ['ru_cafe_vkusno_big_special', 'Биг Спешиал (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 252, 13.5, 14.8, 16.0, 1.2, '1 шт (312 г)', ['биг спешиал биг тейсти']],
  ['ru_cafe_vkusno_chicken_premier', 'Чикен Премьер (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 228, 11.2, 10.6, 21.8, 1.4, '1 шт (228 г)', ['чикен премьер']],
  ['ru_cafe_vkusno_fish_burger', 'Фиш Бургер (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 229, 10.5, 9.6, 25.0, 1.2, '1 шт (144 г)', ['фиш бургер филе о фиш']],
  ['ru_cafe_vkusno_nuggets6', 'Чикен Макнаггетс 6 шт (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 252, 14.5, 13.1, 19.0, 1.0, '6 шт (108 г)', ['наггетсы вкусно и точка']],
  ['ru_cafe_vkusno_caesar_roll', 'Цезарь Ролл (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 220, 11.2, 11.6, 17.5, 1.5, '1 шт (222 г)', ['цезарь ролл шаверма ролл']],
  ['ru_cafe_vkusno_fries', 'Картофель фри средний (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 289, 3.6, 14.2, 36.8, 3.2, '1 порция (114 г)', ['картошка фри']],
  ['ru_cafe_vkusno_cheeseburger', 'Чизбургер (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 252, 13.4, 10.8, 25.0, 1.5, '1 шт (119 г)', ['чизбургер']],
  ['ru_cafe_vkusno_icedeluxe', 'Айс Де Люкс шоколадно-карамельный (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 194, 3.8, 6.2, 30.8, 0.4, '1 порция (178 г)', ['айс де люкс мороженое макфлурри']],

  // ── Rostic's / KFC (8) ───────────────────────────────────────────────────
  ['ru_cafe_rostics_chefburger', "Шефбургер (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 217, 13.1, 9.6, 19.5, 1.4, '1 шт (213 г)', ['шефбургер ростикс кфс']],
  ['ru_cafe_rostics_boxmaster', "Боксмастер (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 212, 11.3, 9.8, 19.7, 1.6, '1 шт (274 г)', ['боксмастер']],
  ['ru_cafe_rostics_strips', "Стрипсы оригинальные (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 238, 19.5, 11.2, 14.8, 0.8, '3 шт (115 г)', ['стрипсы курица']],
  ['ru_cafe_rostics_wings', "Острые крылышки (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 274, 17.5, 17.2, 12.2, 0.5, '3 шт (115 г)', ['крылышки острые']],
  ['ru_cafe_rostics_bites', "Байтс Терияки (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 228, 15.8, 8.6, 21.8, 0.8, '1 порция (125 г)', ['байтс терияки курица']],
  ['ru_cafe_rostics_itwister', "Ай-Твистер (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 225, 10.5, 10.2, 22.8, 1.5, '1 шт (150 г)', ['твистер ай твистер']],
  ['ru_cafe_rostics_caesar', "Салат Цезарь (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 135, 10.2, 7.8, 6.2, 1.4, '1 порция (205 г)', ['цезарь салат']],
  ['ru_cafe_rostics_potato', "Картофель по-деревенски (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 184, 3.2, 7.8, 25.0, 2.5, '1 порция (115 г)', ['картофель по деревенски']],

  // ── Бургер Кинг (7) ──────────────────────────────────────────────────────
  ['ru_cafe_bk_whopper', 'Воппер классический (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 238, 10.5, 12.4, 21.2, 1.5, '1 шт (268 г)', ['воппер whopper бургер кинг']],
  ['ru_cafe_bk_whopper_jr', 'Воппер Джуниор (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 240, 10.8, 12.0, 22.2, 1.4, '1 шт (145 г)', ['воппер джуниор']],
  ['ru_cafe_bk_angus', 'Ангус Пармезан (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 268, 13.8, 16.5, 16.2, 1.2, '1 шт (315 г)', ['ангус пармезан бургер кинг']],
  ['ru_cafe_bk_chicken_roll', 'Цезарь Ролл с курицей (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 228, 11.4, 10.8, 21.2, 1.4, '1 шт (205 г)', ['цезарь ролл бургер кинг']],
  ['ru_cafe_bk_cheese_burger', 'Чизбургер (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 248, 12.6, 10.4, 26.0, 1.3, '1 шт (115 г)', ['чизбургер бургер кинг']],
  ['ru_cafe_bk_nuggets', 'Наггетсы 6 шт (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 248, 13.8, 13.0, 19.0, 1.0, '6 шт (102 г)', ['наггетсы бургер кинг']],
  ['ru_cafe_bk_king_fries', 'Кинг Фри стандартный (Бургер Кинг)', 'burgerking', 'Бургер Кинг', 'fastfood', 274, 3.4, 12.8, 36.2, 3.0, '1 порция (110 г)', ['кинг фри картошка']],

  // ── Додо Пицца (8) ───────────────────────────────────────────────────────
  ['ru_cafe_dodo_dodster', 'Додстер классический (Додо Пицца)', 'dodo', 'Додо Пицца', 'fastfood', 223, 12.4, 9.7, 21.6, 1.5, '1 шт (190 г)', ['додстер додо']],
  ['ru_cafe_dodo_dodster_meat', 'Додстер Супермясной (Додо Пицца)', 'dodo', 'Додо Пицца', 'fastfood', 260, 14.0, 13.5, 20.5, 1.2, '1 шт (190 г)', ['супермясной додстер']],
  ['ru_cafe_dodo_starter', 'Стартер сырный (Додо Пицца)', 'dodo', 'Додо Пицца', 'fastfood', 275, 12.5, 13.2, 26.6, 1.4, '1 шт (160 г)', ['стартер сырный додо']],
  ['ru_cafe_dodo_pepperoni', 'Пицца Пепперони (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 275, 11.4, 11.8, 30.8, 1.6, '2 куска (160 г)', ['пепперони додо']],
  ['ru_cafe_dodo_meat', 'Пицца Мясная (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 268, 13.2, 11.6, 27.8, 1.4, '2 куска (175 г)', ['мясная пицца додо']],
  ['ru_cafe_dodo_margherita', 'Пицца Маргарита (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 226, 9.5, 7.5, 30.0, 1.5, '2 куска (160 г)', ['маргарита додо']],
  ['ru_cafe_dodo_chicken_bbq', 'Пицца Цыплёнок Барбекю (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 238, 11.8, 7.8, 30.2, 1.5, '2 куска (170 г)', ['цыпленок барбекю додо']],
  ['ru_cafe_dodo_syrniki', 'Сырники из печи со сгущёнкой (Додо Пицца)', 'dodo', 'Додо Пицца', 'russian', 248, 14.2, 9.0, 27.6, 0.5, '2 шт (150 г)', ['сырники додо']],

  // ── Теремок / Крошка Картошка (8) ────────────────────────────────────────
  ['ru_cafe_teremok_ham_cheese', 'Блин с ветчиной и сыром (Теремок)', 'teremok', 'Теремок', 'russian', 245, 9.8, 12.2, 24.0, 1.0, '1 шт (185 г)', ['блин теремок']],
  ['ru_cafe_teremok_ilya', 'Блин Илья Муромец (Теремок)', 'teremok', 'Теремок', 'russian', 235, 11.5, 12.8, 18.5, 0.8, '1 шт (240 г)', ['илья муромец теремок']],
  ['ru_cafe_teremok_borsch', 'Борщ с говядиной и сметаной (Теремок)', 'teremok', 'Теремок', 'russian', 68, 3.8, 3.2, 6.0, 1.4, '1 порция (320 г)', ['борщ теремок']],
  ['ru_cafe_teremok_chicken_soup', 'Суп куриный с лапшой (Теремок)', 'teremok', 'Теремок', 'russian', 54, 4.2, 2.0, 4.8, 0.4, '1 порция (300 г)', ['куриный суп лапша теремок']],
  ['ru_cafe_teremok_buckwheat', 'Каша гречневая с куриной грудкой (Теремок)', 'teremok', 'Теремок', 'russian', 142, 10.6, 3.8, 16.2, 2.2, '1 порция (250 г)', ['гречка теремок']],
  ['ru_cafe_teremok_syrniki', 'Сырники со сметаной (Теремок)', 'teremok', 'Теремок', 'russian', 235, 14.0, 10.5, 21.0, 0.5, '1 порция (160 г)', ['сырники теремок']],
  ['ru_cafe_kroshka_chicken', 'Крошка Картошка: картофель + курица и сыр', 'teremok', 'Крошка Картошка', 'russian', 138, 6.8, 5.4, 15.6, 1.6, '1 порция (350 г)', ['крошка картошка']],
  ['ru_cafe_kroshka_ham', 'Крошка Картошка: масло + сыр и ветчина', 'teremok', 'Крошка Картошка', 'russian', 162, 5.5, 8.8, 15.2, 1.5, '1 порция (330 г)', ['крошка картошка ветчина']],

  // ── Кофейни РФ (9) ───────────────────────────────────────────────────────
  ['ru_cafe_coffee_americano', 'Американо без сахара (Cofix / Stars / Шоколадница)', 'coffee', 'Кофейни РФ', 'fastfood', 2, 0.1, 0, 0.3, 0, '1 стакан (250 мл)', ['американо черный кофе']],
  ['ru_cafe_coffee_flatwhite', 'Флэт Уайт на коровьем молоке (Cofix / Surf / Stars)', 'coffee', 'Кофейни РФ', 'fastfood', 48, 2.4, 2.6, 3.8, 0, '1 стакан (200 мл)', ['флэт уайт кофе']],
  ['ru_cafe_coffee_capuccino', 'Капучино классический на коровьем молоке (Cofix / Stars)', 'coffee', 'Кофейни РФ', 'fastfood', 44, 2.2, 2.2, 3.8, 0, '1 стакан (300 мл)', ['капучино cofix кофикс кофе']],
  ['ru_cafe_coffee_capuccino_oat', 'Капучино на альтернативном овсяном молоке', 'coffee', 'Кофейни РФ', 'fastfood', 48, 0.9, 2.2, 6.2, 0.3, '1 стакан (300 мл)', ['капучино на овсяном немолоко кофе']],
  ['ru_cafe_coffee_latte', 'Латте классический без сиропа (Cofix / Шоколадница)', 'coffee', 'Кофейни РФ', 'fastfood', 48, 2.5, 2.4, 4.1, 0, '1 стакан (350 мл)', ['латте кофе кофейня']],
  ['ru_cafe_coffee_raf', 'Раф классический со сливками и ванильным сахаром', 'coffee', 'Кофейни РФ', 'fastfood', 112, 1.8, 7.6, 9.2, 0, '1 стакан (300 мл)', ['раф кофе сливки']],
  ['ru_cafe_coffee_syrniki', 'Сырники из творога (Шоколадница / Кофемания)', 'coffee', 'Шоколадница', 'russian', 238, 15.4, 9.5, 22.8, 0.6, '1 порция (180 г)', ['сырники шоколадница']],
  ['ru_cafe_coffee_sandwich', 'Сэндвич с куриной грудкой и соусом песто', 'coffee', 'Кофейни РФ', 'fastfood', 226, 12.2, 9.2, 23.6, 1.6, '1 шт (180 г)', ['сэндвич с курицей кофейня']],
  ['ru_cafe_coffee_croissant', 'Круассан классический слоёный', 'coffee', 'Кофейни РФ', 'fastfood', 406, 8.2, 21.0, 45.8, 2.2, '1 шт (75 г)', ['круассан кофейня']],

  // ── Суши / Азия (8) ──────────────────────────────────────────────────────
  ['ru_cafe_sushi_philadelphia', 'Ролл Филадельфия классическая (Тануки / Якитория)', 'sushi', 'Тануки', 'asian', 196, 8.6, 9.2, 19.8, 0.7, '1 порция (240 г)', ['ролл филадельфия тануки суши']],
  ['ru_cafe_sushi_california', 'Ролл Калифорния с крабом (Тануки / СушиWok)', 'sushi', 'Тануки', 'asian', 165, 6.4, 5.2, 23.0, 1.0, '1 порция (220 г)', ['ролл калифорния']],
  ['ru_cafe_sushi_baked_salmon', 'Ролл запечённый с лососем и сырной шапкой', 'sushi', 'Якитория / Тануки', 'asian', 218, 9.2, 11.4, 19.8, 0.6, '1 порция (250 г)', ['запеченный ролл лосось']],
  ['ru_cafe_sushi_tomyam', 'Суп Том Ям с креветками и рисом', 'sushi', 'Тануки / Азия', 'asian', 88, 6.2, 4.2, 6.4, 0.8, '1 порция (350 г)', ['том ям тануки']],
  ['ru_cafe_sushi_poke', 'Поке с лососем, рисом, авокадо и эдамаме', 'sushi', 'Азия / Поке', 'asian', 168, 9.8, 6.8, 16.9, 1.8, '1 боул (300 г)', ['поке лосось боул']],
  ['ru_cafe_sushi_wok_chicken', 'Лапша Вок с курицей и овощами (удон/соба)', 'sushi', 'Вок / Азия', 'asian', 152, 9.5, 4.8, 17.6, 1.4, '1 коробочка (300 г)', ['вок курица удон']],
  ['ru_cafe_sushi_edamame', 'Бобы эдамаме с морской солью', 'sushi', 'Тануки / Азия', 'asian', 122, 11.9, 5.2, 8.9, 5.2, '1 порция (150 г)', ['эдамаме бобы']],
  ['ru_cafe_sushi_miso', 'Мисо-суп с тофу и водорослями вакамэ', 'sushi', 'Якитория / Тануки', 'asian', 38, 3.2, 1.4, 3.2, 0.6, '1 порция (250 г)', ['мисо суп']],

  // ── Шаурма / Столовая (10) ───────────────────────────────────────────────
  ['ru_cafe_street_shaurma_chicken', 'Шаурма классическая с курицей в лаваше', 'street', 'Стритфуд РФ', 'fastfood', 196, 10.6, 8.4, 19.6, 1.5, '1 шт (380 г)', ['шаурма шаверма донер курица']],
  ['ru_cafe_street_shaurma_plate', 'Шаурма на тарелке с курицей и овощами', 'street', 'Стритфуд РФ', 'fastfood', 162, 12.8, 7.6, 10.8, 1.8, '1 порция (360 г)', ['шаурма на тарелке донер']],
  ['ru_cafe_street_shaurma_cheese', 'Шаурма сырная с курицей в сырном лаваше', 'street', 'Стритфуд РФ', 'fastfood', 216, 11.2, 10.4, 19.6, 1.4, '1 шт (400 г)', ['сырная шаурма шаверма']],
  ['ru_cafe_street_gyros', 'Гирос с курицей в пите (с соусом дзадзики)', 'street', 'Стритфуд РФ', 'fastfood', 202, 11.0, 9.2, 18.8, 1.4, '1 шт (320 г)', ['гирос pita']],
  ['ru_cafe_street_solyanka', 'Солянка мясная сборная (столовая)', 'street', 'Столовая РФ', 'russian', 76, 4.4, 4.8, 3.8, 0.8, '1 порция (300 г)', ['солянка столовая суп']],
  ['ru_cafe_street_cutlet_mash', 'Котлета домашняя с картофельным пюре (столовая)', 'street', 'Столовая РФ', 'russian', 148, 8.8, 6.8, 13.0, 1.2, '1 порция (280 г)', ['котлета с пюре столовая']],
  ['ru_cafe_street_chicken_buckwheat', 'Грудка куриная отварная с гречкой (столовая)', 'street', 'Столовая РФ', 'russian', 132, 13.6, 2.8, 13.2, 1.8, '1 порция (260 г)', ['гречка с курицей столовая']],
  ['ru_cafe_street_pelmeni', 'Пельмени домашние со сметаной (столовая)', 'street', 'Столовая РФ', 'russian', 218, 10.2, 9.8, 22.4, 1.0, '1 порция (250 г)', ['пельмени со сметаной']],
  ['ru_cafe_street_olivier', 'Салат Оливье с колбасой и майонезом (столовая)', 'street', 'Столовая РФ', 'russian', 194, 5.4, 15.8, 7.6, 1.2, '1 порция (150 г)', ['оливье салат столовая']],
  ['ru_cafe_street_vinaigrette', 'Салат Винегрет с растительным маслом (столовая)', 'street', 'Столовая РФ', 'russian', 98, 1.6, 6.2, 9.0, 2.4, '1 порция (150 г)', ['винегрет столовая']],
];

export const RU_CAFE_FOODS: RuCafeFoodItem[] = CAFE_SEEDS.map(makeCafe);

export function searchRuCafeFoods(
  query: string,
  chainFilter: RuCafeChainId | 'all' = 'all',
  limit = 24,
): RuCafeFoodItem[] {
  const pool = chainFilter === 'all' ? RU_CAFE_FOODS : RU_CAFE_FOODS.filter((it) => it.chain === chainFilter);
  if (!query || query.trim().length < 2) return pool.slice(0, limit);
  return searchLocalFoods(pool, query, limit).map((m) => m.item);
}
