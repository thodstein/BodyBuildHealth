/**
 * ru-cafe-foods.ts — популярные меню сетей быстрого питания, кофеен и кафе РФ
 * (Вкусно — и точка, Rostic's / KFC, Додо Пицца, Теремок / Крошка Картошка,
 * Кофейни Cofix / Stars / Шоколадница, Суши / Азия: Тануки / Якитория).
 *
 * Отдельно от FOOD_DB, чтобы не сдвигать seeded-пулы генератора рационов.
 * Все КБЖУ приведены строго на 100 г продукта; реальная порция указана в servingSize.
 */
import type { FoodItem } from '../core/nutrition-database';
import { searchLocalFoods } from '../engines/food-search.engine';

export type RuCafeChainId = 'vkusno' | 'rostics' | 'dodo' | 'teremok' | 'coffee' | 'sushi';

export interface RuCafeChainMeta {
  id: RuCafeChainId;
  label: string;
  emoji: string;
  color: string;
}

export const RU_CAFE_CHAINS: Record<RuCafeChainId, RuCafeChainMeta> = {
  vkusno: { id: 'vkusno', label: 'Вкусно — и точка', emoji: '🍔', color: '#f59e0b' },
  rostics: { id: 'rostics', label: "Rostic's / KFC", emoji: '🍗', color: '#ef4444' },
  dodo: { id: 'dodo', label: 'Додо Пицца', emoji: '🍕', color: '#f97316' },
  teremok: { id: 'teremok', label: 'Теремок / Картошка', emoji: '🥞', color: '#22c55e' },
  coffee: { id: 'coffee', label: 'Кофейни РФ', emoji: '☕', color: '#a855f7' },
  sushi: { id: 'sushi', label: 'Суши / Азия', emoji: '🍣', color: '#38bdf8' },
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
  dodo: 'додо пицца dodo додстер',
  teremok: 'теремок teremok крошка картошка блины',
  coffee: 'кофейня кофикс cofix шоколадница stars surf кофе',
  sushi: 'тануки tanuki якитория суши роллы азия',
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
  // ── Вкусно — и точка (7) ─────────────────────────────────────────────────
  ['ru_cafe_vkusno_bighit', 'Биг Хит (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 238, 12.1, 12.6, 18.8, 1.4, '1 шт (220 г)', ['биг хит биг мак']],
  ['ru_cafe_vkusno_grand', 'Гранд (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 257, 15.0, 13.7, 18.4, 1.2, '1 шт (204 г)', ['гранд роял чизбургер']],
  ['ru_cafe_vkusno_chicken_premier', 'Чикен Премьер (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 228, 11.2, 10.6, 21.8, 1.4, '1 шт (228 г)', ['чикен премьер']],
  ['ru_cafe_vkusno_nuggets6', 'Чикен Макнаггетс 6 шт (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 252, 14.5, 13.1, 19.0, 1.0, '6 шт (108 г)', ['наггетсы вкусно и точка']],
  ['ru_cafe_vkusno_caesar_roll', 'Цезарь Ролл (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 220, 11.2, 11.6, 17.5, 1.5, '1 шт (222 г)', ['цезарь ролл шаверма ролл']],
  ['ru_cafe_vkusno_fries', 'Картофель фри средний (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 289, 3.6, 14.2, 36.8, 3.2, '1 порция (114 г)', ['картошка фри']],
  ['ru_cafe_vkusno_cheeseburger', 'Чизбургер (Вкусно — и точка)', 'vkusno', 'Вкусно — и точка', 'fastfood', 252, 13.4, 10.8, 25.0, 1.5, '1 шт (119 г)', ['чизбургер']],

  // ── Rostic's / KFC (6) ───────────────────────────────────────────────────
  ['ru_cafe_rostics_chefburger', "Шефбургер (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 217, 13.1, 9.6, 19.5, 1.4, '1 шт (213 г)', ['шефбургер ростикс кфс']],
  ['ru_cafe_rostics_boxmaster', "Боксмастер (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 212, 11.3, 9.8, 19.7, 1.6, '1 шт (274 г)', ['боксмастер']],
  ['ru_cafe_rostics_strips', "Стрипсы оригинальные (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 238, 19.5, 11.2, 14.8, 0.8, '3 шт (115 г)', ['стрипсы курица']],
  ['ru_cafe_rostics_wings', "Острые крылышки (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 274, 17.5, 17.2, 12.2, 0.5, '3 шт (115 г)', ['крылышки острые']],
  ['ru_cafe_rostics_itwister', "Ай-Твистер (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 225, 10.5, 10.2, 22.8, 1.5, '1 шт (150 г)', ['твистер ай твистер']],
  ['ru_cafe_rostics_caesar', "Салат Цезарь (Rostic's / KFC)", 'rostics', "Rostic's", 'fastfood', 135, 10.2, 7.8, 6.2, 1.4, '1 порция (205 г)', ['цезарь салат']],

  // ── Додо Пицца (6) ───────────────────────────────────────────────────────
  ['ru_cafe_dodo_dodster', 'Додстер классический (Додо Пицца)', 'dodo', 'Додо Пицца', 'fastfood', 223, 12.4, 9.7, 21.6, 1.5, '1 шт (190 г)', ['додстер додо']],
  ['ru_cafe_dodo_dodster_meat', 'Додстер Супермясной (Додо Пицца)', 'dodo', 'Додо Пицца', 'fastfood', 260, 14.0, 13.5, 20.5, 1.2, '1 шт (190 г)', ['супермясной додстер']],
  ['ru_cafe_dodo_pepperoni', 'Пицца Пепперони (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 275, 11.4, 11.8, 30.8, 1.6, '2 куска (160 г)', ['пепперони додо']],
  ['ru_cafe_dodo_margherita', 'Пицца Маргарита (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 226, 9.5, 7.5, 30.0, 1.5, '2 куска (160 г)', ['маргарита додо']],
  ['ru_cafe_dodo_chicken_bbq', 'Пицца Цыплёнок Барбекю (Додо Пицца)', 'dodo', 'Додо Пицца', 'italian', 238, 11.8, 7.8, 30.2, 1.5, '2 куска (170 г)', ['цыпленок барбекю додо']],
  ['ru_cafe_dodo_syrniki', 'Сырники из печи со сгущёнкой (Додо Пицца)', 'dodo', 'Додо Пицца', 'russian', 248, 14.2, 9.0, 27.6, 0.5, '2 шт (150 г)', ['сырники додо']],

  // ── Теремок / Крошка Картошка (6) ────────────────────────────────────────
  ['ru_cafe_teremok_ham_cheese', 'Блин с ветчиной и сыром (Теремок)', 'teremok', 'Теремок', 'russian', 245, 9.8, 12.2, 24.0, 1.0, '1 шт (185 г)', ['блин теремок']],
  ['ru_cafe_teremok_ilya', 'Блин Илья Муромец (Теремок)', 'teremok', 'Теремок', 'russian', 235, 11.5, 12.8, 18.5, 0.8, '1 шт (240 г)', ['илья муромец теремок']],
  ['ru_cafe_teremok_borsch', 'Борщ с говядиной и сметаной (Теремок)', 'teremok', 'Теремок', 'russian', 68, 3.8, 3.2, 6.0, 1.4, '1 порция (320 г)', ['борщ теремок']],
  ['ru_cafe_teremok_syrniki', 'Сырники со сметаной (Теремок)', 'teremok', 'Теремок', 'russian', 235, 14.0, 10.5, 21.0, 0.5, '1 порция (160 г)', ['сырники теремок']],
  ['ru_cafe_kroshka_chicken', 'Крошка Картошка: картофель + курица и сыр', 'teremok', 'Крошка Картошка', 'russian', 138, 6.8, 5.4, 15.6, 1.6, '1 порция (350 г)', ['крошка картошка']],
  ['ru_cafe_kroshka_ham', 'Крошка Картошка: масло + сыр и ветчина', 'teremok', 'Крошка Картошка', 'russian', 162, 5.5, 8.8, 15.2, 1.5, '1 порция (330 г)', ['крошка картошка ветчина']],

  // ── Кофейни РФ (6) ───────────────────────────────────────────────────────
  ['ru_cafe_coffee_capuccino', 'Капучино классический на коровьем молоке (Cofix / Stars)', 'coffee', 'Кофейни РФ', 'fastfood', 44, 2.2, 2.2, 3.8, 0, '1 стакан (300 мл)', ['капучино cofix кофикс кофе']],
  ['ru_cafe_coffee_capuccino_oat', 'Капучино на альтернативном овсяном молоке', 'coffee', 'Кофейни РФ', 'fastfood', 48, 0.9, 2.2, 6.2, 0.3, '1 стакан (300 мл)', ['капучино на овсяном немолоко кофе']],
  ['ru_cafe_coffee_latte', 'Латте классический без сиропа (Cofix / Шоколадница)', 'coffee', 'Кофейни РФ', 'fastfood', 48, 2.5, 2.4, 4.1, 0, '1 стакан (350 мл)', ['латте кофе кофейня']],
  ['ru_cafe_coffee_raf', 'Раф классический со сливками и ванильным сахаром', 'coffee', 'Кофейни РФ', 'fastfood', 112, 1.8, 7.6, 9.2, 0, '1 стакан (300 мл)', ['раф кофе сливки']],
  ['ru_cafe_coffee_syrniki', 'Сырники из творога (Шоколадница / Кофемания)', 'coffee', 'Шоколадница', 'russian', 238, 15.4, 9.5, 22.8, 0.6, '1 порция (180 г)', ['сырники шоколадница']],
  ['ru_cafe_coffee_croissant', 'Круассан классический слоёный', 'coffee', 'Кофейни РФ', 'fastfood', 406, 8.2, 21.0, 45.8, 2.2, '1 шт (75 г)', ['круассан кофейня']],

  // ── Суши / Азия (6) ──────────────────────────────────────────────────────
  ['ru_cafe_sushi_philadelphia', 'Ролл Филадельфия классическая (Тануки / Якитория)', 'sushi', 'Тануки', 'asian', 196, 8.6, 9.2, 19.8, 0.7, '1 порция (240 г)', ['ролл филадельфия тануки суши']],
  ['ru_cafe_sushi_california', 'Ролл Калифорния с крабом (Тануки / СушиWok)', 'sushi', 'Тануки', 'asian', 165, 6.4, 5.2, 23.0, 1.0, '1 порция (220 г)', ['ролл калифорния']],
  ['ru_cafe_sushi_tomyam', 'Суп Том Ям с креветками и рисом', 'sushi', 'Тануки / Азия', 'asian', 88, 6.2, 4.2, 6.4, 0.8, '1 порция (350 г)', ['том ям тануки']],
  ['ru_cafe_sushi_poke', 'Поке с лососем, рисом, авокадо и эдамаме', 'sushi', 'Азия / Поке', 'asian', 168, 9.8, 6.8, 16.9, 1.8, '1 боул (300 г)', ['поке лосось боул']],
  ['ru_cafe_sushi_wok_chicken', 'Лапша Вок с курицей и овощами (удон/соба)', 'sushi', 'Вок / Азия', 'asian', 152, 9.5, 4.8, 17.6, 1.4, '1 коробочка (300 г)', ['вок курица удон']],
  ['ru_cafe_sushi_miso', 'Мисо-суп с тофу и водорослями вакамэ', 'sushi', 'Якитория / Тануки', 'asian', 38, 3.2, 1.4, 3.2, 0.6, '1 порция (250 г)', ['мисо суп']],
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
