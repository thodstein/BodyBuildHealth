/**
 * ru-retail-foods.ts — офлайн-каталог популярных товаров супермаркетов РФ
 * (ВкусВилл, Пятёрочка, Магнит, Перекрёсток, Лента, Самокат, Ашан, Яндекс Лавка,
 * Чижик, METRO, Красное&Белое, Fix Price) и маркетплейсов (Ozon / Ozon Fresh, Wildberries).
 *
 * Архитектура: отдельный массив вне FOOD_DB (как ru-deli-foods.ts и fiber-foods.ts),
 * чтобы не сдвигать seeded-пулы генератора рациона (IndividualPlan/meal-plan-engine).
 * Поиск дневника (AddFoodPanel) и цепочка штрихкодов используют этот каталог всегда,
 * даже без интернета и при недоступности edge-функций ритейла.
 *
 * Все значения КБЖУ указаны строго на 100 г (per-100g инвариант); servingSize —
 * реальная масса/объём порции или упаковки из карточек ритейла РФ.
 */
import type { FoodItem } from '../core/nutrition-database';
import { normalizeFoodQuery, searchLocalFoods } from '../engines/food-search.engine';
import { EXTRA_RU_RETAIL_SEEDS } from './ru-retail-foods-extra';
import { CHAINS2_RU_RETAIL_SEEDS } from './ru-retail-foods-chains2';

export type RuRetailStoreId =
  | 'vkusvill'
  | 'pyaterochka'
  | 'magnit'
  | 'perekrestok'
  | 'lenta'
  | 'samokat'
  | 'auchan'
  | 'lavka'
  | 'chizhik'
  | 'metro'
  | 'kb'
  | 'fixprice'
  | 'dixy'
  | 'okey'
  | 'globus'
  | 'spar'
  | 'ermolino'
  | 'coolclever'
  | 'ozon'
  | 'wb';

export interface RuRetailStoreMeta {
  id: RuRetailStoreId;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
  kind: 'supermarket' | 'marketplace';
}

export const RU_RETAIL_STORES: Record<RuRetailStoreId, RuRetailStoreMeta> = {
  vkusvill: { id: 'vkusvill', label: 'ВкусВилл', shortLabel: 'ВкусВилл', emoji: '🥗', color: '#22c55e', kind: 'supermarket' },
  pyaterochka: { id: 'pyaterochka', label: 'Пятёрочка', shortLabel: 'Пятёрочка', emoji: '🔴', color: '#ef4444', kind: 'supermarket' },
  magnit: { id: 'magnit', label: 'Магнит', shortLabel: 'Магнит', emoji: '⭕', color: '#f59e0b', kind: 'supermarket' },
  perekrestok: { id: 'perekrestok', label: 'Перекрёсток', shortLabel: 'Перекрёсток', emoji: '🟢', color: '#10b981', kind: 'supermarket' },
  lenta: { id: 'lenta', label: 'Лента', shortLabel: 'Лента', emoji: '🔵', color: '#3b82f6', kind: 'supermarket' },
  samokat: { id: 'samokat', label: 'Самокат', shortLabel: 'Самокат', emoji: '🩷', color: '#ec4899', kind: 'supermarket' },
  auchan: { id: 'auchan', label: 'Ашан', shortLabel: 'Ашан', emoji: '🐦', color: '#dc2626', kind: 'supermarket' },
  lavka: { id: 'lavka', label: 'Яндекс Лавка', shortLabel: 'Лавка', emoji: '🟡', color: '#eab308', kind: 'supermarket' },
  chizhik: { id: 'chizhik', label: 'Чижик', shortLabel: 'Чижик', emoji: '🐥', color: '#facc15', kind: 'supermarket' },
  metro: { id: 'metro', label: 'METRO', shortLabel: 'METRO', emoji: '🔷', color: '#0284c7', kind: 'supermarket' },
  kb: { id: 'kb', label: 'Красное&Белое', shortLabel: 'К&Б', emoji: '🟥', color: '#be123c', kind: 'supermarket' },
  fixprice: { id: 'fixprice', label: 'Fix Price', shortLabel: 'Fix Price', emoji: '💚', color: '#16a34a', kind: 'supermarket' },
  dixy: { id: 'dixy', label: 'Дикси', shortLabel: 'Дикси', emoji: '🟠', color: '#f97316', kind: 'supermarket' },
  okey: { id: 'okey', label: "О'КЕЙ", shortLabel: "О'КЕЙ", emoji: '🔵', color: '#0ea5e9', kind: 'supermarket' },
  globus: { id: 'globus', label: 'Глобус', shortLabel: 'Глобус', emoji: '🌐', color: '#ea580c', kind: 'supermarket' },
  spar: { id: 'spar', label: 'Spar / Eurospar', shortLabel: 'Spar', emoji: '🌲', color: '#15803d', kind: 'supermarket' },
  ermolino: { id: 'ermolino', label: 'Ермолино', shortLabel: 'Ермолино', emoji: '🥟', color: '#d97706', kind: 'supermarket' },
  coolclever: { id: 'coolclever', label: 'КуулКлевер', shortLabel: 'МясновЪ', emoji: '🍀', color: '#10b981', kind: 'supermarket' },
  ozon: { id: 'ozon', label: 'Ozon / Fresh', shortLabel: 'Ozon', emoji: '🟦', color: '#3b82f6', kind: 'marketplace' },
  wb: { id: 'wb', label: 'Wildberries', shortLabel: 'WB', emoji: '🟣', color: '#a855f7', kind: 'marketplace' },
};

export interface RuRetailFoodItem extends FoodItem {
  brand: string;
  stores: RuRetailStoreId[];
  aliases?: string[];
  barcode?: string;
  packWeight?: string;
}

type SeedTuple = [
  id: string,
  name: string,
  brand: string,
  category: FoodItem['category'],
  kcal: number,
  protein: number,
  fat: number,
  carbs: number,
  fiber: number,
  servingSize: string,
  stores: RuRetailStoreId[],
  foodState?: FoodItem['foodState'],
  aliases?: string[],
  barcode?: string,
];

export type RuRetailSeedTuple = SeedTuple;

const STORE_NAMES: Record<RuRetailStoreId, string> = {
  vkusvill: 'вкусвилл vkusvill вв',
  pyaterochka: 'пятерочка 5ка pyaterochka',
  magnit: 'магнит magnit',
  perekrestok: 'перекресток perekrestok',
  lenta: 'лента lenta',
  samokat: 'самокат samokat',
  auchan: 'ашан auchan красная птица каждый день',
  lavka: 'лавка яндекс лавка из лавки lavka',
  chizhik: 'чижик chizhik светаево вернер щедрый год',
  metro: 'метро metro chef aro rioba',
  kb: 'кб красное и белое kb',
  fixprice: 'фикс прайс fix price fixprice',
  dixy: 'дикси dixy первым делом хуторок',
  okey: 'окей okey то что надо',
  globus: 'глобус globus ваш выбор',
  spar: 'спар eurospar евроспар spar',
  ermolino: 'ермолино ermolino',
  coolclever: 'куулклевер мяснов мясновъ отдохни coolclever',
  ozon: 'озон ozon fresh',
  wb: 'вайлдберриз вб wildberries wb',
};

function makeSku(row: SeedTuple): RuRetailFoodItem {
  const [id, name, brand, category, kcal, protein, fat, carbs, fiber, servingSize, stores, foodState, aliases, barcode] = row;
  const storeLabels = stores.map((s) => RU_RETAIL_STORES[s].shortLabel).join(', ');
  const storeSearchTokens = stores.map((s) => STORE_NAMES[s]).join(' ');
  const mergedAliases = Array.from(new Set([...(aliases || []), storeSearchTokens]));
  return {
    id,
    name,
    brand,
    category,
    kcal,
    protein,
    fat,
    carbs,
    fiber,
    gi: category === 'dairy' ? 30 : category === 'grain' ? 50 : category === 'fast_food' ? 65 : 15,
    servingSize,
    packWeight: servingSize,
    foodState: foodState || 'as_is',
    tier: 'basic',
    timing: 'any',
    stores,
    aliases: mergedAliases,
    ...(barcode ? { barcode } : {}),
    description: `${brand} · ${storeLabels} · ${servingSize}`,
  };
}

const ALL_SUPERMARKETS: RuRetailStoreId[] = ['vkusvill', 'pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon'];
const MASS_RETAIL: RuRetailStoreId[] = ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon'];
const MP_BOTH: RuRetailStoreId[] = ['ozon', 'wb'];
const MP_AND_RETAIL: RuRetailStoreId[] = ['ozon', 'wb', 'perekrestok', 'lenta', 'vkusvill'];

const RAW_SEEDS: SeedTuple[] = [
  // ── 1. МОЛОЧКА, ТВОРОГ И ЙОГУРТЫ РФ (32 SKU) ─────────────────────────────
  ['ru_savushkin_tvorog_0', 'Творог Савушкин Хуторок 0.1%', 'Савушкин', 'dairy', 77, 17.5, 0.1, 1.5, 0, '200 г', ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon'], 'as_is', ['хуторок обезжиренный']],
  ['ru_savushkin_tvorog_2', 'Творог Савушкин Хуторок 2%', 'Савушкин', 'dairy', 93, 17.0, 2.0, 1.8, 0, '200 г', MASS_RETAIL, 'as_is', ['хуторок 2%'], '4810268049217'],
  ['ru_savushkin_tvorog_5', 'Творог Савушкин Хуторок 5%', 'Савушкин', 'dairy', 117, 16.0, 5.0, 2.0, 0, '200 г', MASS_RETAIL, 'as_is', ['хуторок 5%'], '4810268033827'],
  ['ru_savushkin_tvorog_9', 'Творог Савушкин Хуторок 9%', 'Савушкин', 'dairy', 153, 16.0, 9.0, 2.0, 0, '200 г', MASS_RETAIL, 'as_is', ['хуторок 9%']],
  ['ru_savushkin_soft_0', 'Творог мягкий Савушкин нежный 0%', 'Савушкин', 'dairy', 50, 9.0, 0.1, 3.3, 0, '125 г', MASS_RETAIL, 'as_is', ['мягкий творог савушкин']],
  ['ru_savushkin_soft_5', 'Творог мягкий Савушкин нежный 5%', 'Савушкин', 'dairy', 88, 7.5, 5.0, 3.3, 0, '125 г', MASS_RETAIL, 'as_is', ['мягкий творог савушкин 5%']],
  ['ru_teos_greek_2', 'Йогурт греческий Савушкин Teos 2%', 'Савушкин Teos', 'dairy', 67, 8.0, 2.0, 4.2, 0, '140 г', MASS_RETAIL, 'as_is', ['teos теос греческий йогурт'], '4810268043963'],
  ['ru_prostokvashino_tvorog_2', 'Творог Простоквашино 2%', 'Простоквашино', 'dairy', 100, 18.0, 2.0, 2.5, 0, '180 г', MASS_RETAIL, 'as_is', ['данон творог'], '4607025392460'],
  ['ru_prostokvashino_tvorog_5', 'Творог Простоквашино 5%', 'Простоквашино', 'dairy', 121, 16.0, 5.0, 3.0, 0, '180 г', MASS_RETAIL, 'as_is', ['данон творог 5%']],
  ['ru_prostokvashino_tvorog_9', 'Творог Простоквашино 9%', 'Простоквашино', 'dairy', 159, 16.0, 9.0, 3.0, 0, '180 г', MASS_RETAIL, 'as_is', []],
  ['ru_prostokvashino_zern_5', 'Творог зернёный Простоквашино в сливках 5%', 'Простоквашино', 'dairy', 110, 10.5, 5.0, 3.2, 0, '130 г', MASS_RETAIL, 'as_is', ['зерненый творог']],
  ['ru_prostokvashino_milk_25', 'Молоко Простоквашино пастеризованное 2.5%', 'Простоквашино', 'dairy', 52, 2.9, 2.5, 4.7, 0, '930 мл', MASS_RETAIL, 'liquid', []],
  ['ru_prostokvashino_kefir_1', 'Кефир Простоквашино 1%', 'Простоквашино', 'dairy', 40, 3.0, 1.0, 4.0, 0, '930 г', MASS_RETAIL, 'liquid', []],
  ['ru_prostokvashino_smetana_15', 'Сметана Простоквашино 15%', 'Простоквашино', 'dairy', 158, 2.6, 15.0, 3.6, 0, '300 г', MASS_RETAIL, 'as_is', []],
  ['ru_domik_milk_32', 'Молоко Домик в деревне 3.2%', 'Домик в деревне', 'dairy', 58, 2.8, 3.2, 4.7, 0, '950 мл', MASS_RETAIL, 'liquid', [], '4690228027130'],
  ['ru_domik_ryazhenka_4', 'Ряженка Домик в деревне 4%', 'Домик в деревне', 'dairy', 67, 2.8, 4.0, 4.2, 0, '450 г', MASS_RETAIL, 'liquid', []],
  ['ru_vkusvill_tvorog_5', 'Творог ВкусВилл рассыпчатый 5%', 'ВкусВилл', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['vkusvill'], 'as_is', ['творог вв'], '4670020161028'],
  ['ru_vkusvill_tvorog_0', 'Творог ВкусВилл обезжиренный 0.5%', 'ВкусВилл', 'dairy', 85, 18.0, 0.5, 2.0, 0, '200 г', ['vkusvill'], 'as_is', ['творог обезжиренный вв']],
  ['ru_vkusvill_soft_tvorog_01', 'Творог мягкий ВкусВилл 0.1%', 'ВкусВилл', 'dairy', 58, 10.5, 0.1, 3.8, 0, '170 г', ['vkusvill'], 'as_is', ['мягкий творог вв']],
  ['ru_vkusvill_greek_yogurt', 'Йогурт греческий ВкусВилл 2%', 'ВкусВилл', 'dairy', 66, 8.0, 2.0, 4.0, 0, '140 г', ['vkusvill'], 'as_is', ['греческий йогурт вв']],
  ['ru_vkusvill_kefir_25', 'Кефир ВкусВилл 2.5%', 'ВкусВилл', 'dairy', 53, 3.0, 2.5, 4.0, 0, '500 г', ['vkusvill'], 'liquid', [], '4620126880186'],
  ['ru_zelenaya_tvorog_5', 'Творог Зелёная линия 5%', 'Зелёная линия', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['perekrestok', 'pyaterochka'], 'as_is', ['зеленая линия стм перекресток']],
  ['ru_zelenaya_soft_tvorog', 'Творог мягкий Зелёная линия 0.1%', 'Зелёная линия', 'dairy', 62, 11.0, 0.1, 4.2, 0, '150 г', ['perekrestok', 'pyaterochka'], 'as_is', ['зеленая линия мягкий творог']],
  ['ru_krasnaya_tvorog_5', 'Творог Красная цена 5%', 'Красная цена', 'dairy', 121, 16.0, 5.0, 3.0, 0, '180 г', ['pyaterochka'], 'as_is', ['стм пятерочка красная цена']],
  ['ru_samokat_tvorog_5', 'Творог Самокат 5%', 'Самокат', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['samokat'], 'as_is', ['стм самокат']],
  ['ru_samokat_greek_yogurt', 'Йогурт греческий Самокат 2%', 'Самокат', 'dairy', 67, 8.0, 2.0, 4.2, 0, '140 г', ['samokat'], 'as_is', []],
  ['ru_ozon_fresh_tvorog_5', 'Творог Ozon Fresh фермерский 5%', 'Ozon Fresh', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['ozon'], 'as_is', ['озон фреш творог']],
  ['ru_epica_natural', 'Йогурт Epica натуральный 4.8%', 'Epica', 'dairy', 90, 6.2, 4.8, 5.5, 0, '130 г', MASS_RETAIL, 'as_is', ['эпика натуральный йогурт'], '4607027765415'],
  ['ru_epica_strawberry', 'Йогурт Epica клубника 4.8%', 'Epica', 'dairy', 120, 5.7, 4.8, 13.5, 0, '130 г', MASS_RETAIL, 'as_is', ['эпика клубника']],
  ['ru_exponenta_highpro', 'Кисломолочный напиток Exponenta High-Pro', 'Exponenta', 'dairy', 60, 12.0, 0.0, 2.5, 0, '250 г', ['vkusvill', 'perekrestok', 'lenta', 'samokat', 'ozon', 'magnit'], 'liquid', ['экспонента хай про высокобелковый'], '4810168049218'],
  ['ru_activbio_natural', 'Биойогурт АктиБио (Активиа) натуральный без сахара', 'АктиБио', 'dairy', 74, 4.5, 3.5, 6.2, 0, '150 г', MASS_RETAIL, 'as_is', ['активия актибио натуральный'], '4600605032770'],
  ['ru_alexandrov_syrok', 'Сырок творожный А.Ростагрокомплекс (Б.Ю. Александров) 5% в молочном шоколаде', 'Ростагрокомплекс', 'dairy', 330, 8.5, 16.5, 36.8, 0, '50 г', ALL_SUPERMARKETS, 'as_is', ['александров сырок б ю александров']],
  ['ru_nemoloko_oat_32', 'Напиток овсяный Nemoloko классический 3.2%', 'Nemoloko', 'dairy', 60, 1.0, 3.2, 6.5, 0.5, '1000 мл', ALL_SUPERMARKETS, 'liquid', ['немолоко овсяное молоко'], '0654412526094'],
  ['ru_alpro_almond', 'Напиток миндальный Alpro без сахара', 'Alpro', 'dairy', 13, 0.4, 1.1, 0.0, 0.3, '1000 мл', ['perekrestok', 'lenta', 'samokat', 'ozon', 'wb'], 'liquid', ['альпро миндальное молоко'], '5411188139904'],

  // ── 2. СЫРЫ И МАСЛО РФ (18 SKU) ───────────────────────────────────────────
  ['ru_brest_light', 'Сыр Брест-Литовск Лёгкий 35%', 'Брест-Литовск', 'dairy', 260, 29.0, 16.0, 0, 0, '200 г', MASS_RETAIL, 'as_is', ['брест литовск легкий сыр'], '4810268039515'],
  ['ru_brest_classic', 'Сыр Брест-Литовск Классический 45%', 'Брест-Литовск', 'dairy', 330, 25.0, 25.6, 0, 0, '200 г', MASS_RETAIL, 'as_is', []],
  ['ru_lamber_50', 'Сыр Ламбер полутвёрдый 50%', 'Ламбер', 'dairy', 367, 23.7, 30.0, 0, 0, '230 г', MASS_RETAIL, 'as_is', []],
  ['ru_belebey_45', 'Сыр Белебеевский полутвёрдый 45%', 'Белебеевский', 'dairy', 333, 25.0, 26.0, 0, 0, '190 г', MASS_RETAIL, 'as_is', []],
  ['ru_natura_slivochny', 'Сыр Arla Natura сливочный 45%', 'Natura', 'dairy', 340, 25.0, 26.0, 0, 0, '250 г', MASS_RETAIL, 'as_is', ['арла натура сыр']],
  ['ru_natura_light_17', 'Сыр Natura Лёгкий 17%', 'Natura', 'dairy', 267, 31.0, 16.0, 0, 0, '200 г', ['perekrestok', 'lenta', 'samokat', 'ozon', 'pyaterochka'], 'as_is', ['натура легкий низкожирный']],
  ['ru_1000ozer_light_15', 'Сыр Тысяча Озёр Лёгкий 15%', 'Тысяча Озёр', 'dairy', 240, 29.5, 13.5, 0, 0, '200 г', ['perekrestok', 'lenta', 'samokat', 'ozon'], 'as_is', ['тысяча озер легкий']],
  ['ru_vkusvill_cheese_light', 'Сыр ВкусВилл Лёгкий 17%', 'ВкусВилл', 'dairy', 245, 29.0, 14.0, 0.5, 0, '200 г', ['vkusvill'], 'as_is', ['сыр легкий вв']],
  ['ru_hochland_cremette', 'Сыр творожный Hochland сливочный', 'Hochland', 'dairy', 284, 7.2, 26.5, 4.1, 0, '140 г', MASS_RETAIL, 'as_is', ['хохланд творожный сыр'], '4607004891397'],
  ['ru_viola_creamy', 'Сыр плавленый Viola сливочный', 'Viola', 'dairy', 278, 10.5, 24.0, 5.0, 0, '200 г', MASS_RETAIL, 'as_is', ['виола сыр']],
  ['ru_galbani_mozzarella', 'Моцарелла Galbani Maxi', 'Galbani', 'dairy', 240, 17.5, 18.0, 2.0, 0, '200 г', ['perekrestok', 'lenta', 'samokat', 'ozon', 'pyaterochka', 'magnit'], 'as_is', ['гальбани моцарелла'], '8000430330359'],
  ['ru_unagrande_mozzarella', 'Моцарелла Unagrande для пиццы', 'Unagrande', 'dairy', 271, 22.0, 20.0, 0.8, 0, '180 г', ['perekrestok', 'lenta', 'samokat', 'ozon'], 'as_is', ['унагранде моцарелла']],
  ['ru_fetaxa_cheese', 'Сыр Фетакса (брынза/фета)', 'Фетакса', 'dairy', 243, 14.0, 19.0, 4.0, 0, '200 г', MASS_RETAIL, 'as_is', ['фета брынза'], '4607004892615'],
  ['ru_sirtaki_cheese', 'Сыр Сиртаки рассольный', 'Сиртаки', 'dairy', 216, 13.0, 18.0, 0.5, 0, '200 г', MASS_RETAIL, 'as_is', []],
  ['ru_parmesan_ru', 'Сыр Пармезан твёрдый выдержанный', 'Dolce Granto', 'dairy', 392, 35.0, 28.0, 0, 0, '150 г', ALL_SUPERMARKETS, 'as_is', ['пармезан твердый сыр']],
  ['ru_ekoniva_butter', 'Масло сливочное ЭкоНива традиционное 82.5%', 'ЭкоНива', 'fat', 748, 0.6, 82.5, 0.8, 0, '180 г', ALL_SUPERMARKETS, 'as_is', ['масло экова']],
  ['ru_brest_butter', 'Масло сливочное Брест-Литовск 82.5%', 'Брест-Литовск', 'fat', 748, 0.6, 82.5, 0.8, 0, '180 г', MASS_RETAIL, 'as_is', []],
  ['ru_vkusvill_ghee', 'Масло топлёное Гхи ВкусВилл 99%', 'ВкусВилл', 'fat', 891, 0, 99.0, 0, 0, '180 г', ['vkusvill', 'ozon', 'wb'], 'as_is', ['гхи топленое масло']],

  // ── 3. ПТИЦА, МЯСО, ЯЙЦА И КОЛБАСЫ РФ (24 SKU) ──────────────────────────
  ['ru_petelinka_fillet', 'Филе грудки цыплёнка-бройлера Петелинка (сырое)', 'Петелинка', 'protein', 113, 23.6, 1.9, 0.4, 0, '500 г', ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon'], 'raw', ['куриная грудка петелинка'], '4607053363012'],
  ['ru_petelinka_thigh', 'Филе бедра без кожи Петелинка (сырое)', 'Петелинка', 'protein', 142, 18.0, 8.0, 0, 0, '500 г', MASS_RETAIL, 'raw', ['бедро куриное петелинка']],
  ['ru_petelinka_minced', 'Фарш куриный из грудки Петелинка Премиум', 'Петелинка', 'protein', 118, 22.0, 3.0, 0.5, 0, '450 г', MASS_RETAIL, 'raw', ['фарш петелинка']],
  ['ru_indilight_fillet', 'Филе грудки индейки Индилайт (сырое)', 'Индилайт', 'protein', 115, 22.0, 2.5, 0.5, 0, '500 г', MASS_RETAIL, 'raw', ['индейка филе индилайт'], '4607118670111'],
  ['ru_indilight_minced', 'Фарш из индейки Индилайт нежный', 'Индилайт', 'protein', 135, 19.0, 6.0, 1.0, 0, '450 г', MASS_RETAIL, 'raw', []],
  ['ru_pava_fillet', 'Филе индейки Пава-Пава (сырое)', 'Пава-Пава', 'protein', 110, 22.0, 2.0, 0.5, 0, '450 г', MASS_RETAIL, 'raw', ['пава пава индейка']],
  ['ru_troekurovo_fillet', 'Филе грудки Троекурово', 'Троекурово', 'protein', 113, 23.0, 2.0, 0.4, 0, '700 г', MASS_RETAIL, 'raw', []],
  ['ru_miratorg_minced_beef', 'Фарш говяжий Мираторг Black Angus (сырой)', 'Мираторг', 'protein', 240, 18.0, 18.0, 0, 0, '400 г', ALL_SUPERMARKETS, 'raw', ['мираторг фарш']],
  ['ru_miratorg_lean_beef', 'Фарш говяжий постный Мираторг (сырой)', 'Мираторг', 'protein', 176, 20.0, 10.0, 0, 0, '400 г', ['perekrestok', 'lenta', 'samokat', 'ozon', 'pyaterochka'], 'raw', ['говядина постная мираторг']],
  ['ru_miratorg_pork_loin', 'Свинина корейка без кости Мираторг (сырая)', 'Мираторг', 'protein', 195, 19.0, 13.0, 0, 0, '400 г', MASS_RETAIL, 'raw', []],
  ['ru_vkusvill_chicken_fillet', 'Филе грудки цыплёнка ВкусВилл (сырое)', 'ВкусВилл', 'protein', 115, 23.0, 2.0, 0.5, 0, '500 г', ['vkusvill'], 'raw', []],
  ['ru_vkusvill_turkey_cutlets', 'Котлеты из индейки ВкусВилл паровые (готовые)', 'ВкусВилл', 'protein', 148, 17.5, 6.2, 5.5, 0.4, '240 г', ['vkusvill'], 'cooked', []],
  ['ru_samokat_chicken_sousvide', 'Грудка куриная су-вид Самокат (готовая)', 'Самокат', 'protein', 122, 24.5, 2.2, 0.8, 0, '180 г', ['samokat'], 'cooked', ['су вид курица самокат']],
  ['ru_cherkizovo_carbonade', 'Карбонад Черкизово классический', 'Черкизово', 'protein', 125, 17.0, 6.0, 1.0, 0, '150 г', MASS_RETAIL, 'cooked', ['черкизово карбонад']],
  ['ru_cherkizovo_ham', 'Ветчина Черкизово Имперская', 'Черкизово', 'protein', 118, 14.0, 6.5, 1.0, 0, '400 г', MASS_RETAIL, 'cooked', ['ветчина черкизово']],
  ['ru_vyazanka_doktorskaya', 'Колбаса варёная Вязанка Классическая / Молокуши', 'Вязанка', 'protein', 228, 11.0, 20.0, 1.5, 0, '450 г', MASS_RETAIL, 'cooked', ['вязанка колбаса']],
  ['ru_vyazanka_slivushki', 'Сосиски Вязанка Сливушки', 'Вязанка', 'protein', 252, 11.0, 22.0, 2.0, 0, '330 г', MASS_RETAIL, 'cooked', ['сосиски сливушки вязанка'], '4607091383256'],
  ['ru_vyazanka_fileinaya', 'Ветчина Вязанка Филейская из индейки', 'Вязанка', 'protein', 95, 13.0, 4.0, 1.5, 0, '350 г', MASS_RETAIL, 'cooked', ['вязанка филейская индейка']],
  ['ru_dymov_turkey_ham', 'Ветчина из филе индейки Дымов', 'Дымов', 'protein', 96, 14.5, 3.5, 1.5, 0, '300 г', MASS_RETAIL, 'cooked', ['дымов ветчина индейка']],
  ['ru_velcom_ham', 'Ветчина Велком из окорока', 'Велком', 'protein', 119, 14.0, 6.5, 1.0, 0, '200 г', ['perekrestok', 'lenta', 'samokat', 'ozon'], 'cooked', []],
  ['ru_okskoe_eggs_c1', 'Яйца куриные Окское С1 (сырые)', 'Окское', 'protein', 157, 12.7, 11.5, 0.7, 0, '1 шт (55 г)', MASS_RETAIL, 'raw', ['яйцо с1 окское десяток']],
  ['ru_roskar_eggs_c0', 'Яйца куриные Роскар С0 (сырые)', 'Роскар', 'protein', 157, 12.7, 11.5, 0.7, 0, '1 шт (65 г)', MASS_RETAIL, 'raw', ['яйцо с0 роскар']],
  ['ru_grovo_egg_whites', 'Белок яичный жидкий пастеризованный (Гроворо / Роскар)', 'Гроворо', 'protein', 48, 11.0, 0.0, 0.8, 0, '500 г', ['vkusvill', 'perekrestok', 'lenta', 'ozon', 'wb'], 'liquid', ['пастеризованный яичный белок роскар']],
  ['ru_vkusvill_eggs_c1', 'Яйцо куриное ВкусВилл С1', 'ВкусВилл', 'protein', 157, 12.7, 11.5, 0.7, 0, '1 шт (55 г)', ['vkusvill'], 'raw', []],

  // ── 4. РЫБА И МОРЕПРОДУКТЫ РФ (16 SKU) ──────────────────────────────────
  ['ru_rusmore_trout_ss', 'Форель слабосолёная филе-кусок Русское море', 'Русское море', 'protein', 208, 21.0, 14.0, 0, 0, '150 г', MASS_RETAIL, 'as_is', ['форель слабосоленая русское море']],
  ['ru_baltbereg_salmon_ss', 'Сёмга слабосолёная Балтийский берег', 'Балтийский берег', 'protein', 219, 20.5, 15.0, 0, 0, '150 г', MASS_RETAIL, 'as_is', ['семга балтийский берег']],
  ['ru_santa_herring', 'Филе сельди Матиас классическое Санта Бремор', 'Санта Бремор', 'protein', 240, 16.0, 19.5, 0, 0, '250 г', MASS_RETAIL, 'as_is', ['матиас сельдь санта бремор']],
  ['ru_vici_crab_sticks', 'Крабовые палочки Vici Снежный краб', 'Vici', 'protein', 93, 8.5, 1.0, 12.5, 0, '200 г', MASS_RETAIL, 'as_is', ['вичи крабовые палочки снежный краб'], '4770190020114'],
  ['ru_vici_shrimp', 'Креветки королевские очищенные Vici (варёно-мороженые)', 'Vici', 'protein', 95, 20.0, 1.5, 0, 0, '300 г', ALL_SUPERMARKETS, 'cooked', ['креветки вичи']],
  ['ru_meridian_squid', 'Кальмар командорский филе Меридиан', 'Меридиан', 'protein', 100, 19.0, 2.2, 0.5, 0, '200 г', ['perekrestok', 'lenta', 'samokat', 'ozon', 'vkusvill'], 'cooked', []],
  ['ru_meridian_mussels', 'Мидии в рассоле Меридиан', 'Меридиан', 'protein', 92, 13.0, 2.5, 4.0, 0, '180 г', MASS_RETAIL, 'cooked', []],
  ['ru_dobroflot_tuna', 'Тунец рубленый Доброфлот в собственном соку', 'Доброфлот', 'protein', 102, 23.0, 1.0, 0, 0, '185 г', ALL_SUPERMARKETS, 'cooked', ['тунец доброфлот консервы']],
  ['ru_dobroflot_mackerel', 'Скумбрия натуральная Доброфлот', 'Доброфлот', 'protein', 205, 18.0, 14.5, 0, 0, '245 г', MASS_RETAIL, 'cooked', []],
  ['ru_dobroflot_sardine', 'Иваси сардина тихоокеанская Доброфлот', 'Доброфлот', 'protein', 225, 17.5, 17.0, 0, 0, '245 г', MASS_RETAIL, 'cooked', []],
  ['ru_fortuna_tuna', 'Тунец филе Fortuna в собственном соку', 'Fortuna', 'protein', 106, 24.0, 1.0, 0, 0, '185 г', ['perekrestok', 'lenta', 'ozon', 'wb', 'samokat'], 'cooked', ['фортуна тунец']],
  ['ru_vkusvill_cod', 'Филе трески ВкусВилл (замороженное)', 'ВкусВилл', 'protein', 78, 17.7, 0.7, 0, 0, '400 г', ['vkusvill'], 'raw', []],
  ['ru_vkusvill_pollock', 'Филе минтая ВкусВилл', 'ВкусВилл', 'protein', 72, 16.0, 0.9, 0, 0, '500 г', ['vkusvill'], 'raw', []],
  ['ru_vkusvill_trout_ss', 'Форель слабосолёная филе ВкусВилл', 'ВкусВилл', 'protein', 195, 20.5, 12.5, 0, 0, '150 г', ['vkusvill'], 'as_is', []],
  ['ru_polar_pink_salmon', 'Горбуша филе Polar (замороженная)', 'Polar', 'protein', 142, 20.5, 6.5, 0, 0, '400 г', ['perekrestok', 'lenta', 'ozon'], 'raw', []],
  ['ru_santa_caviar_cream', 'Крем-паста Санта Бремор Антарктик Криль', 'Санта Бремор', 'fat', 295, 6.5, 28.0, 4.5, 0, '150 г', MASS_RETAIL, 'as_is', ['антарктик криль']],

  // ── 5. КРУПЫ, МАКАРОНЫ, ХЛЕБ И ХЛЕБЦЫ РФ (24 SKU) ────────────────────────
  ['ru_mistral_basmati', 'Рис Басмати Мистраль (сухой)', 'Мистраль', 'grain', 350, 8.0, 0.7, 77.0, 1.3, '60 г (сухой)', ALL_SUPERMARKETS, 'dry', ['рис мистраль басмати']],
  ['ru_mistral_jasmine', 'Рис Жасмин Мистраль (сухой)', 'Мистраль', 'grain', 352, 7.2, 0.6, 78.5, 1.0, '60 г (сухой)', ALL_SUPERMARKETS, 'dry', []],
  ['ru_mistral_buckwheat', 'Гречка ядрица Мистраль (сухая)', 'Мистраль', 'grain', 330, 12.6, 3.3, 62.0, 10.0, '60 г (сухая)', ALL_SUPERMARKETS, 'dry', []],
  ['ru_mistral_bulgur', 'Булгур Мистраль крупный (сухой)', 'Мистраль', 'grain', 342, 12.3, 1.3, 75.9, 12.5, '60 г (сухой)', ALL_SUPERMARKETS, 'dry', []],
  ['ru_mistral_quinoa', 'Киноа белая Мистраль (сухая)', 'Мистраль', 'grain', 368, 14.1, 6.1, 64.2, 7.0, '50 г (сухая)', ALL_SUPERMARKETS, 'dry', []],
  ['ru_mistral_lentil_red', 'Чечевица красная Мистраль (сухая)', 'Мистраль', 'grain', 310, 24.0, 1.5, 50.0, 11.0, '60 г (сухая)', ALL_SUPERMARKETS, 'dry', []],
  ['ru_uvelka_buckwheat_bag', 'Гречка в пакетиках Увелка (сухая)', 'Увелка', 'grain', 330, 12.6, 3.3, 62.0, 10.0, '1 пак (80 г)', MASS_RETAIL, 'dry', ['увелка гречка в пакетах']],
  ['ru_uvelka_5cereal', 'Хлопья 5 злаков Увелка (сухие)', 'Увелка', 'grain', 340, 11.0, 4.0, 65.0, 8.5, '50 г', MASS_RETAIL, 'dry', []],
  ['ru_yasno_oats_1', 'Хлопья овсяные Ясно Солнышко №1 / №2 (сухие)', 'Ясно Солнышко', 'grain', 355, 12.0, 6.0, 62.0, 9.0, '50 г', ALL_SUPERMARKETS, 'dry', ['геркулес ясно солнышко овсянка'], '4601674001012'],
  ['ru_agroalliance_rice', 'Рис круглозёрный / длиннозёрный Агро-Альянс (сухой)', 'Агро-Альянс', 'grain', 344, 7.0, 1.0, 78.0, 1.5, '60 г', MASS_RETAIL, 'dry', []],
  ['ru_makfa_pasta', 'Макароны Макфа из твёрдых сортов (сухие)', 'Макфа', 'carb', 344, 12.0, 1.3, 70.5, 3.5, '80 г (сухих)', ALL_SUPERMARKETS, 'dry', ['макароны макфа'], '4601780001011'],
  ['ru_barilla_spaghetti', 'Спагетти Barilla №5 (сухие)', 'Barilla', 'carb', 359, 12.5, 2.0, 71.2, 3.0, '85 г (сухих)', ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon', 'wb'], 'dry', ['барилла спагетти'], '8076800195057'],
  ['ru_barilla_integrale', 'Спагетти цельнозерновые Barilla Integrale (сухие)', 'Barilla', 'carb', 350, 13.0, 2.5, 65.7, 6.5, '85 г (сухих)', ['perekrestok', 'lenta', 'ozon', 'wb', 'samokat'], 'dry', ['цельнозерновые макароны barilla']],
  ['ru_shebekino_pasta', 'Макароны Щебекинские (сухие)', 'Щебекинские', 'carb', 344, 10.4, 1.1, 71.5, 3.0, '80 г', MASS_RETAIL, 'dry', []],
  ['ru_dr_korner_rice', 'Хлебцы рисовые цельнозерновые Dr.Körner', 'Dr.Körner', 'grain', 300, 7.5, 2.0, 63.0, 6.5, '1 шт (10 г)', ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon', 'wb'], 'as_is', ['доктор корнер кернер хлебцы'], '4601501410234'],
  ['ru_dr_korner_buckwheat', 'Хлебцы гречневые Dr.Körner', 'Dr.Körner', 'grain', 290, 9.0, 2.5, 57.0, 8.0, '1 шт (10 г)', ALL_SUPERMARKETS, 'as_is', ['корнер гречневые']],
  ['ru_dr_korner_caramel', 'Хлебцы карамельные / клюквенные Dr.Körner', 'Dr.Körner', 'carb', 310, 6.5, 2.0, 66.0, 4.0, '1 шт (10 г)', ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'samokat', 'ozon', 'wb'], 'as_is', ['корнер сладкие карамель']],
  ['ru_molodtsy_rye', 'Хлебцы Хлебцы-Молодцы ржаные Лайт', 'Хлебцы-Молодцы', 'grain', 290, 9.8, 1.8, 58.0, 14.0, '1 шт (6 г)', MASS_RETAIL, 'as_is', ['молодцы ржаные хлебцы'], '4607024590966'],
  ['ru_fazer_krayushki', 'Краюшки ржаные Fazer', 'Fazer', 'carb', 239, 8.0, 1.7, 45.0, 6.5, '1 шт (55 г)', MASS_RETAIL, 'as_is', ['фацер краюшки']],
  ['ru_fazer_stroiny', 'Хлеб Стройный рецепт / Бурже зерновой Fazer', 'Fazer', 'carb', 245, 9.5, 4.0, 40.0, 7.0, '1 ломоть (35 г)', ['perekrestok', 'lenta', 'samokat', 'ozon'], 'as_is', ['фацер стройный рецепт бурже']],
  ['ru_kolomenskoe_borodinsky', 'Хлеб Бородинский Коломенское', 'Коломенское', 'carb', 208, 6.8, 1.3, 40.7, 5.8, '1 ломоть (35 г)', MASS_RETAIL, 'as_is', ['коломенское бородинский']],
  ['ru_kolomenskoe_baton', 'Батон Нарезной Коломенское', 'Коломенское', 'carb', 262, 7.5, 2.9, 50.9, 2.2, '1 ломоть (30 г)', MASS_RETAIL, 'as_is', []],
  ['ru_vkusvill_lavash', 'Лаваш армянский тонкий ВкусВилл', 'ВкусВилл', 'carb', 236, 7.9, 1.0, 47.7, 2.4, '100 г', ['vkusvill'], 'as_is', ['лаваш вв']],
  ['ru_samokat_whole_bread', 'Хлеб цельнозерновой бездрожжевой Самокат', 'Самокат', 'carb', 228, 8.5, 2.5, 41.0, 6.2, '300 г', ['samokat'], 'as_is', []],

  // ── 6. СПОРТПИТ, ПРОТЕИНОВЫЕ БАТОНЧИКИ И ПП-СНЕКИ OZON & WILDBERRIES (36 SKU)
  ['ru_bombbar_bar_60', 'Батончик протеиновый Bombbar классический (20г белка/60г)', 'Bombbar', 'supplement', 310, 33.3, 9.2, 7.3, 33.3, '1 шт (60 г)', MP_AND_RETAIL, 'as_is', ['бомббар бомбар протеиновый батончик'], '4670020165019'],
  ['ru_bombbar_bar_choco', 'Батончик Bombbar в молочном шоколаде (Фисташка/Миндаль)', 'Bombbar', 'supplement', 370, 33.3, 18.3, 5.8, 25.0, '1 шт (60 г)', MP_AND_RETAIL, 'as_is', ['бомббар в шоколаде']],
  ['ru_bombbar_cookie_40', 'Печенье протеиновое Bombbar (10г белка/40г)', 'Bombbar', 'supplement', 280, 25.0, 8.5, 11.0, 30.0, '1 шт (40 г)', MP_AND_RETAIL, 'as_is', ['бомббар печенье']],
  ['ru_bombbar_pancake', 'Смесь для панкейков Bombbar без сахара (сухая)', 'Bombbar', 'supplement', 363, 40.0, 5.8, 36.0, 4.5, '50 г', MP_BOTH, 'powder', ['бомббар панкейки смесь']],
  ['ru_bombbar_peanut_butter', 'Паста арахисовая классическая Bombbar', 'Bombbar', 'fat', 605, 26.0, 50.0, 9.5, 6.5, '20 г', ['ozon', 'wb', 'perekrestok', 'lenta'], 'as_is', ['бомббар арахисовая паста']],
  ['ru_bombbar_whey', 'Протеин сывороточный Bombbar Whey Pro', 'Bombbar', 'supplement', 397, 70.0, 6.7, 13.0, 2.0, '30 г', MP_BOTH, 'powder', ['бомббар протеин whey']],
  ['ru_bombbar_jam', 'Джем Bombbar низкокалорийный без сахара', 'Bombbar', 'other', 32, 0.2, 0.0, 6.5, 4.5, '25 г', MP_BOTH, 'as_is', ['бомббар джем без сахара']],
  ['ru_chikalab_bar_60', 'Батончик глазированный Chikalab (Chikabar) с начинкой', 'Chikalab', 'supplement', 370, 25.0, 17.5, 15.0, 25.0, '1 шт (60 г)', MP_AND_RETAIL, 'as_is', ['чикалаб чикабар chikabar батончик'], '4670020168010'],
  ['ru_chikalab_cookie_60', 'Печенье протеиновое с начинкой Chikalab', 'Chikalab', 'supplement', 350, 25.0, 17.0, 10.8, 25.0, '1 шт (60 г)', MP_AND_RETAIL, 'as_is', ['чикалаб печенье']],
  ['ru_chikalab_pasta', 'Шоколадно-ореховая паста Chikalab Chika Layers / Brunetta', 'Chikalab', 'fat', 492, 22.0, 36.0, 12.0, 16.0, '20 г', MP_BOTH, 'as_is', ['чикалаб паста']],
  ['ru_snaq_snaqer_50', 'Батончик без сахара Snaq Fabriq Snaqer (арахис-карамель)', 'Snaq Fabriq', 'fast_food', 432, 20.0, 28.0, 15.0, 22.0, '1 шт (50 г)', ALL_SUPERMARKETS.concat(['wb']), 'as_is', ['снек фабрик снак фабрик сникерс без сахара snaq']],
  ['ru_snaq_coco_40', 'Батончик кокосовый Snaq Fabriq Coco', 'Snaq Fabriq', 'fast_food', 410, 7.0, 28.0, 17.0, 30.0, '1 шт (40 г)', MP_AND_RETAIL.concat(['samokat', 'pyaterochka']), 'as_is', ['снек фабрик кокос баунти без сахара']],
  ['ru_snaq_qwikler', 'Батончик вафельный Snaq Fabriq Qwikler', 'Snaq Fabriq', 'fast_food', 450, 18.0, 30.0, 18.0, 18.0, '1 шт (35 г)', MP_AND_RETAIL, 'as_is', ['квиклер qwikler']],
  ['ru_proteinrex_brownie', 'Брауни протеиновый ProteinRex без сахара', 'ProteinRex', 'supplement', 360, 12.0, 20.0, 24.0, 14.0, '1 шт (50 г)', MP_AND_RETAIL.concat(['samokat', 'pyaterochka']), 'as_is', ['протеинрекс брауни']],
  ['ru_proteinrex_lamington', 'Пирожное протеиновое Ламингтон ProteinRex', 'ProteinRex', 'supplement', 370, 14.0, 22.0, 20.0, 12.0, '1 шт (50 г)', ['ozon', 'wb', 'vkusvill', 'samokat', 'perekrestok'], 'as_is', ['протеинрекс ламингтон']],
  ['ru_proteinrex_breads', 'Хлебцы протеиновые ProteinRex', 'ProteinRex', 'grain', 360, 24.0, 10.0, 38.0, 12.0, '1 шт (10 г)', ['ozon', 'wb', 'perekrestok'], 'as_is', []],
  ['ru_fitkit_cookie_40', 'Печенье протеиновое FitKit Protein Cookie', 'FitKit', 'supplement', 350, 25.0, 12.0, 22.0, 18.0, '1 шт (40 г)', ['ozon', 'wb', 'samokat', 'perekrestok'], 'as_is', ['фиткит печенье'], '4610196202247'],
  ['ru_fitkit_cake_70', 'Пирожное FitKit Protein Cake суфле', 'FitKit', 'supplement', 325, 25.7, 11.4, 21.4, 15.0, '1 шт (70 г)', MP_BOTH, 'as_is', ['фиткит протеин кейк']],
  ['ru_bionova_granola', 'Гранола запечённая протеиновая Bionova без сахара', 'Bionova', 'grain', 380, 20.0, 10.0, 42.0, 16.0, '50 г', ['ozon', 'wb', 'vkusvill', 'perekrestok', 'lenta'], 'dry', ['бионова протеиновая гранола'], '4607013794795'],
  ['ru_bionova_bar', 'Батончик протеиновый Bionova 33%', 'Bionova', 'supplement', 316, 33.0, 8.0, 14.0, 24.0, '1 шт (50 г)', ['ozon', 'wb', 'vkusvill', 'perekrestok'], 'as_is', ['бионова батончик']],
  ['ru_primekraft_whey', 'Протеин Prime Kraft Whey сывороточный 80%', 'Prime Kraft', 'supplement', 400, 78.0, 6.0, 8.0, 0, '30 г', MP_BOTH, 'powder', ['прайм крафт протеин whey ozon wb']],
  ['ru_primekraft_casein', 'Казеин Prime Kraft Micellar Casein', 'Prime Kraft', 'supplement', 367, 80.0, 2.0, 7.0, 0, '30 г', MP_BOTH, 'powder', ['прайм крафт казеин']],
  ['ru_geneticlab_whey', 'Протеин Geneticlab Whey Pro', 'Geneticlab', 'supplement', 397, 73.0, 7.0, 10.0, 0, '30 г', MP_BOTH, 'powder', ['генетик лаб генетиклаб whey']],
  ['ru_geneticlab_isolate', 'Изолят сывороточного белка Geneticlab Isolate', 'Geneticlab', 'supplement', 380, 88.0, 1.5, 3.0, 0, '30 г', MP_BOTH, 'powder', ['генетик лаб изолят']],
  ['ru_maxler_whey', 'Протеин Maxler 100% Golden Whey', 'Maxler', 'supplement', 394, 73.0, 6.1, 12.0, 0, '33 г', MP_BOTH, 'powder', ['макслер голден вей протеин']],
  ['ru_on_gold_whey', 'Протеин Optimum Nutrition 100% Whey Gold Standard', 'Optimum Nutrition', 'supplement', 387, 79.0, 4.5, 7.5, 0, '31 г', MP_BOTH, 'powder', ['оптимум нутришн голд стандарт протеин']],
  ['ru_cybermass_whey', 'Протеин Cybermass Whey', 'Cybermass', 'supplement', 393, 75.0, 5.5, 11.0, 0, '30 г', MP_BOTH, 'powder', ['кибермасс протеин']],
  ['ru_befirst_whey', 'Протеин Be First Whey Protein', 'Be First', 'supplement', 395, 73.0, 6.5, 11.0, 0, '30 г', MP_BOTH, 'powder', ['би ферст протеин']],
  ['ru_1win_whey', 'Протеин сывороточный 1WIN Whey', '1WIN', 'supplement', 390, 76.0, 5.0, 10.0, 0, '30 г', MP_BOTH, 'powder', ['1win протеин озон вб']],
  ['ru_vplab_whey', 'Протеин VP Laboratory 100% Platinum Whey', 'VPLab', 'supplement', 395, 77.0, 5.5, 9.0, 0, '30 г', MP_BOTH, 'powder', ['вплаб платинум вей']],
  ['ru_dopdrops_pb', 'Арахисовая паста DopDrops классическая без сахара', 'DopDrops', 'fat', 588, 25.0, 49.0, 10.0, 8.0, '20 г', MP_BOTH, 'as_is', ['допдропс арахисовая паста']],
  ['ru_nutbutter_pb', 'Арахисовая паста Nutbutter хрустящая без сахара', 'Nutbutter', 'fat', 588, 26.0, 48.0, 11.0, 8.0, '20 г', ['ozon', 'wb', 'vkusvill', 'samokat'], 'as_is', ['натбаттер арахисовая паста']],
  ['ru_dopdrops_urbech', 'Урбеч из семян льна DopDrops / Мера Лада', 'DopDrops', 'fat', 534, 20.0, 42.0, 12.0, 27.0, '15 г', MP_BOTH, 'as_is', ['урбеч льняной озон вб']],
  ['ru_kultura_chia', 'Семена чиа белые/чёрные (Ozon / WB / ВкусВилл)', 'Polezzno', 'fat', 486, 16.5, 30.7, 7.7, 34.4, '15 г', MP_BOTH.concat(['vkusvill']), 'dry', ['семена чиа полезно']],
  ['ru_polezzno_psyllium', 'Псиллиум шелуха семян подорожника Polezzno', 'Polezzno', 'grain', 190, 2.0, 0.5, 3.0, 84.0, '10 г', MP_BOTH, 'dry', ['псиллиум клетчатка озон вб']],
  ['ru_boombar_chikalab_wafer', 'Вафли протеиновые Bombbar / ProteinRex', 'Bombbar', 'supplement', 415, 22.0, 24.0, 20.0, 18.0, '1 шт (40 г)', MP_BOTH, 'as_is', []],

  // ── 7. ГОТОВАЯ ЕДА И КУЛИНАРИЯ РИТЕЙЛА (18 SKU) ──────────────────────────
  ['ru_vkusvill_syrniki', 'Сырники классические ВкусВилл', 'ВкусВилл', 'dairy', 238, 16.2, 8.8, 23.4, 0.5, '160 г', ['vkusvill'], 'cooked', ['сырники вв']],
  ['ru_vkusvill_syrniki_nosugar', 'Сырники без добавления сахара ВкусВилл', 'ВкусВилл', 'dairy', 198, 17.5, 7.2, 15.8, 0.5, '160 г', ['vkusvill'], 'cooked', ['сырники без сахара вв']],
  ['ru_vkusvill_caesar', 'Салат Цезарь с курицей ВкусВилл', 'ВкусВилл', 'protein', 195, 11.5, 12.8, 8.5, 1.2, '200 г', ['vkusvill'], 'cooked', ['цезарь вв готовая еда']],
  ['ru_vkusvill_chicken_buckwheat', 'Филе куриное с гречкой и соусом ВкусВилл', 'ВкусВилл', 'protein', 142, 13.8, 4.2, 12.2, 1.8, '260 г', ['vkusvill'], 'cooked', ['курица с гречкой готовое блюдо вв']],
  ['ru_vkusvill_poke_salmon', 'Поке / Боул с лососем и рисом ВкусВилл', 'ВкусВилл', 'protein', 168, 9.5, 6.2, 18.5, 1.5, '240 г', ['vkusvill'], 'cooked', ['боул с лососем вв']],
  ['ru_vkusvill_omelette', 'Омлет пышный с сыром / овощами ВкусВилл', 'ВкусВилл', 'protein', 156, 10.5, 11.0, 3.8, 0.4, '180 г', ['vkusvill'], 'cooked', []],
  ['ru_vkusvill_borsch', 'Борщ с говядиной ВкусВилл', 'ВкусВилл', 'other', 64, 3.8, 2.8, 5.8, 1.4, '300 г', ['vkusvill'], 'cooked', ['борщ вв']],
  ['ru_vkusvill_bliny_tvorog', 'Блинчики с творогом ВкусВилл', 'ВкусВилл', 'carb', 225, 9.8, 7.6, 29.4, 0.8, '200 г', ['vkusvill'], 'cooked', []],
  ['ru_samokat_syrniki', 'Сырники со сметаной Самокат', 'Самокат', 'dairy', 230, 15.0, 9.0, 22.0, 0.5, '160 г', ['samokat'], 'cooked', ['сырники самокат']],
  ['ru_samokat_teriyaki_rice', 'Курица терияки с рисом Самокат', 'Самокат', 'protein', 152, 11.0, 4.0, 18.0, 0.8, '250 г', ['samokat'], 'cooked', ['курица с рисом самокат']],
  ['ru_samokat_onigiri_tuna', 'Онигири с тунцом Самокат', 'Самокат', 'carb', 175, 6.5, 3.2, 30.0, 0.6, '110 г', ['samokat'], 'cooked', ['онигири самокат']],
  ['ru_samokat_caesar', 'Салат Цезарь с курицей Самокат', 'Самокат', 'protein', 202, 11.0, 13.5, 9.0, 1.2, '200 г', ['samokat'], 'cooked', []],
  ['ru_perekrestok_syrniki', 'Сырники Перекрёсток Select', 'Перекрёсток Select', 'dairy', 232, 14.8, 8.5, 24.0, 0.5, '160 г', ['perekrestok'], 'cooked', ['перекресток select сырники']],
  ['ru_perekrestok_caesar', 'Салат Цезарь с курицей Перекрёсток Select', 'Перекрёсток Select', 'protein', 198, 10.8, 13.0, 9.5, 1.1, '200 г', ['perekrestok'], 'cooked', []],
  ['ru_perekrestok_plov', 'Плов с курицей Перекрёсток Select', 'Перекрёсток Select', 'carb', 178, 8.5, 7.2, 19.8, 1.2, '250 г', ['perekrestok'], 'cooked', []],
  ['ru_ozon_fresh_chicken_rice', 'Куриная грудка с рисом Ozon Fresh', 'Ozon Fresh', 'protein', 148, 13.5, 3.6, 15.2, 0.8, '250 г', ['ozon'], 'cooked', ['озон фреш готовая еда']],
  ['ru_ozon_fresh_syrniki', 'Сырники с творогом Ozon Fresh', 'Ozon Fresh', 'dairy', 228, 15.2, 8.2, 23.0, 0.5, '160 г', ['ozon'], 'cooked', []],
  ['ru_pyaterochka_syrniki', 'Сырники Пятёрочка Кафе', 'Пятёрочка Кафе', 'dairy', 240, 14.0, 9.0, 25.5, 0.5, '150 г', ['pyaterochka'], 'cooked', ['пятерочка кафе готовая еда']],

  // ── 8. ОВОЩИ, КОНСЕРВЫ, ЗАМОРОЗКА И СОУСЫ РФ (20 SKU) ─────────────────────
  ['ru_bonduelle_corn', 'Кукуруза сладкая Bonduelle', 'Bonduelle', 'veg_fruit', 80, 2.9, 1.2, 14.4, 2.4, '170 г', ALL_SUPERMARKETS, 'cooked', ['бондюэль кукуруза'], '3083680015394'],
  ['ru_bonduelle_peas', 'Зелёный горошек Bonduelle нежный', 'Bonduelle', 'veg_fruit', 72, 4.9, 0.5, 11.8, 4.5, '200 г', ALL_SUPERMARKETS, 'cooked', ['бондюэль горошек'], '3083680538404'],
  ['ru_bonduelle_beans_red', 'Фасоль красная натуральная Bonduelle', 'Bonduelle', 'grain', 95, 6.8, 0.5, 15.8, 6.0, '240 г', ALL_SUPERMARKETS, 'cooked', ['бондюэль фасоль']],
  ['ru_bonduelle_chickpeas', 'Нут натуральный Bonduelle', 'Bonduelle', 'grain', 120, 6.5, 2.0, 19.0, 5.5, '220 г', ['perekrestok', 'lenta', 'samokat', 'ozon'], 'cooked', ['бондюэль нут']],
  ['ru_global_village_beans', 'Фасоль красная в с/с Global Village', 'Global Village', 'grain', 92, 6.5, 0.5, 15.4, 5.8, '240 г', ['pyaterochka', 'perekrestok'], 'cooked', ['глобал вилладж стм пятерочка']],
  ['ru_4sezona_broccoli', 'Брокколи 4 Сезона (замороженная)', '4 Сезона', 'veg_fruit', 34, 2.8, 0.4, 5.0, 2.6, '400 г', ALL_SUPERMARKETS, 'raw', ['четыре сезона брокколи']],
  ['ru_4sezona_mexican', 'Смесь овощная Мексиканская 4 Сезона', '4 Сезона', 'veg_fruit', 74, 2.8, 0.4, 14.8, 3.6, '400 г', ALL_SUPERMARKETS, 'raw', ['мексиканская смесь']],
  ['ru_hortex_hawaii', 'Смесь Гавайская Hortex', 'Hortex', 'carb', 112, 3.0, 0.5, 23.8, 2.0, '400 г', ['perekrestok', 'lenta', 'samokat', 'ozon'], 'raw', ['хортекс гавайская смесь']],
  ['ru_hortex_cauliflower', 'Цветная капуста Hortex (замороженная)', 'Hortex', 'veg_fruit', 25, 1.9, 0.3, 4.2, 2.0, '400 г', ALL_SUPERMARKETS, 'raw', []],
  ['ru_dyadya_vanya_squash', 'Икра из кабачков Дядя Ваня', 'Дядя Ваня', 'veg_fruit', 95, 1.5, 6.5, 7.5, 1.6, '100 г', ALL_SUPERMARKETS, 'cooked', ['дядя ваня икра']],
  ['ru_dyadya_vanya_lecho', 'Лечо по-венгерски Дядя Ваня', 'Дядя Ваня', 'veg_fruit', 46, 1.0, 0.2, 10.0, 1.5, '100 г', ALL_SUPERMARKETS, 'cooked', []],
  ['ru_heinz_ketchup', 'Кетчуп томатный Heinz', 'Heinz', 'other', 102, 1.2, 0.1, 23.2, 1.0, '25 г', ALL_SUPERMARKETS, 'as_is', ['хайнц кетчуп'], '4607027760014'],
  ['ru_sloboda_mayo', 'Майонез Слобода Провансаль 67%', 'Слобода', 'fat', 627, 0.3, 67.0, 2.6, 0, '15 г', MASS_RETAIL, 'as_is', ['слобода майонез']],
  ['ru_makheev_jam', 'Джем Махеевъ малиновый/клубничный', 'Махеевъ', 'carb', 268, 0.3, 0.1, 66.5, 0.8, '20 г', MASS_RETAIL, 'as_is', ['махеев джем']],
  ['ru_mrricco_cheese_sauce', 'Соус Сырный Mr.Ricco', 'Mr.Ricco', 'fat', 340, 1.2, 33.0, 9.5, 0, '25 г', MASS_RETAIL, 'as_is', ['мистер рикко сырный соус']],
  ['ru_sensoy_soy', 'Соус соевый классический Sen Soy', 'Sen Soy', 'other', 50, 5.5, 0.0, 7.0, 0, '15 мл', ALL_SUPERMARKETS, 'liquid', ['сен сой соевый соус'], '4607041136369'],
  ['ru_sensoy_teriyaki', 'Соус Терияки Sen Soy', 'Sen Soy', 'other', 124, 2.5, 0.0, 28.5, 0, '20 г', ALL_SUPERMARKETS, 'liquid', ['сен сой терияки']],
  ['ru_mrdjemius_zero', 'Соус/Сироп низкокалорийный Mr.Djemius Zero (Цезарь/Карамель)', 'Mr.Djemius Zero', 'other', 45, 0.5, 0.5, 9.0, 3.0, '20 г', MP_BOTH.concat(['vkusvill', 'perekrestok']), 'liquid', ['мистер джемиус зеро без сахара']],
  ['ru_altero_olive', 'Масло оливковое + подсолнечное Altero Golden / Extra Virgin', 'Altero', 'fat', 898, 0, 99.8, 0, 0, '15 г (1 ст.л.)', MASS_RETAIL, 'liquid', ['альтеро масло']],
  ['ru_sloboda_sunflower', 'Масло подсолнечное рафинированное Слобода', 'Слобода', 'fat', 899, 0, 99.9, 0, 0, '15 г (1 ст.л.)', MASS_RETAIL, 'liquid', []],

  // ── 9. НАПИТКИ, БАТОНЧИКИ И ПОПУЛЯРНЫЕ ПЕРЕКУСЫ (14 SKU) ───────────────────
  ['ru_dobry_cola_zero', 'Добрый Кола Без Сахара', 'Добрый', 'other', 0, 0, 0, 0, 0, '330 мл', MASS_RETAIL, 'liquid', ['кола зеро без сахара добрый'], '4610011501777'],
  ['ru_chernogolovka_zero', 'Кола Черноголовка Без Сахара Zero', 'Черноголовка', 'other', 1, 0, 0, 0.1, 0, '330 мл', MASS_RETAIL, 'liquid', ['черноголовка кола zero']],
  ['ru_adrenaline_zero', 'Энергетик Adrenaline Rush Zero Sugar', 'Adrenaline Rush', 'other', 2, 0, 0, 0.3, 0, '449 мл', ALL_SUPERMARKETS, 'liquid', ['адреналин зеро без сахара']],
  ['ru_monster_ultra', 'Энергетик Monster Energy Ultra (белый, без сахара)', 'Monster', 'other', 3, 0, 0, 0.7, 0, '449 мл', ['pyaterochka', 'magnit', 'perekrestok', 'lenta', 'ozon', 'wb'], 'liquid', ['монстер ультра без сахара'], '0070846198308'],
  ['ru_frutonyanya_puree', 'Пюре фруктовое ФрутоНяня яблоко-груша (пауч)', 'ФрутоНяня', 'veg_fruit', 48, 0.4, 0.1, 11.4, 1.2, '90 г', ALL_SUPERMARKETS, 'as_is', ['фрутоняня пауч пюре']],
  ['ru_agusha_tvorozhok', 'Творожок Агуша классический 4.5%', 'Агуша', 'dairy', 93, 7.6, 4.5, 5.5, 0, '100 г', MASS_RETAIL, 'as_is', ['агуша классический творожок']],
  ['ru_corny_big', 'Батончик мюсли Corny Big шоколад-банан', 'Corny', 'fast_food', 418, 5.8, 12.6, 67.5, 4.2, '1 шт (50 г)', ALL_SUPERMARKETS.concat(['wb']), 'as_is', ['корни мюсли батончик'], '4011800565510'],
  ['ru_kinder_pingui', 'Бисквитное пирожное Kinder Молочный ломтик', 'Kinder', 'fast_food', 422, 7.9, 27.9, 34.0, 0.8, '1 шт (28 г)', MASS_RETAIL, 'as_is', ['киндер молочный ломтик']],
  ['ru_snickers_super', 'Шоколадный батончик Snickers', 'Snickers', 'fast_food', 491, 8.6, 24.5, 57.9, 2.2, '1 шт (50.5 г)', MASS_RETAIL.concat(['wb']), 'as_is', ['сникерс батончик'], '0040000494072'],
  ['ru_twix_bar', 'Печенье и карамель в шоколаде Twix', 'Twix', 'fast_food', 495, 4.4, 23.9, 64.9, 1.2, '1 шт (55 г)', MASS_RETAIL.concat(['wb']), 'as_is', ['твикс'], '0047677483392'],
  ['ru_milka_choco', 'Шоколад молочный Milka', 'Milka', 'fast_food', 530, 6.3, 29.5, 58.5, 1.8, '85 г', MASS_RETAIL.concat(['wb']), 'as_is', ['милка шоколад']],
  ['ru_ritter_dark', 'Шоколад тёмный Ritter Sport 74% какао', 'Ritter Sport', 'fast_food', 562, 7.8, 41.0, 32.0, 11.0, '100 г', ALL_SUPERMARKETS.concat(['wb']), 'as_is', ['риттер спорт горький темный'], '0040455933003'],
  ['ru_chocopie_orion', 'Пирожное Orion Choco Pie', 'Orion', 'fast_food', 435, 4.4, 18.0, 64.0, 1.5, '1 шт (30 г)', MASS_RETAIL.concat(['wb']), 'as_is', ['чокопай choco pie'], '8906130900079'],
  ['ru_fitparad_no7', 'Сахарозаменитель FitParad №7 (0 ккал)', 'FitParad', 'other', 0, 0, 0, 0, 0, '1 г', MP_BOTH.concat(['vkusvill', 'lenta', 'perekrestok']), 'powder', ['фитпарад сахзам эритрит']],

  // ── 10. ЯНДЕКС ЛАВКА «ИЗ ЛАВКИ» (11 SKU) ──────────────────────────────────
  ['ru_lavka_tvorog_5', 'Творог Из Лавки рассыпчатый 5%', 'Из Лавки', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['lavka'], 'as_is', ['яндекс лавка творог']],
  ['ru_lavka_greek_yogurt', 'Йогурт греческий Из Лавки 2%', 'Из Лавки', 'dairy', 68, 8.2, 2.0, 4.2, 0, '150 г', ['lavka'], 'as_is', ['яндекс лавка йогурт']],
  ['ru_lavka_syrniki', 'Сырники классические Из Лавки', 'Из Лавки', 'dairy', 235, 15.6, 8.8, 23.0, 0.5, '160 г', ['lavka'], 'cooked', ['яндекс лавка сырники']],
  ['ru_lavka_chicken_teriyaki', 'Курица терияки с рисом Из Лавки', 'Из Лавки', 'protein', 155, 11.4, 4.2, 17.8, 0.8, '250 г', ['lavka'], 'cooked', ['яндекс лавка готовая еда']],
  ['ru_lavka_caesar', 'Салат Цезарь с курицей Из Лавки', 'Из Лавки', 'protein', 196, 11.2, 12.8, 8.8, 1.2, '200 г', ['lavka'], 'cooked', []],
  ['ru_lavka_omelette', 'Омлет с ветчиной и сыром Из Лавки', 'Из Лавки', 'protein', 162, 11.8, 11.5, 2.8, 0.2, '180 г', ['lavka'], 'cooked', []],
  ['ru_lavka_chicken_sandwich', 'Сэндвич с куриной грудкой и зеленью Из Лавки', 'Из Лавки', 'carb', 218, 11.5, 7.6, 25.5, 1.5, '190 г', ['lavka'], 'cooked', []],
  ['ru_lavka_oatmeal', 'Каша овсяная на молоке Из Лавки', 'Из Лавки', 'grain', 102, 3.2, 3.0, 15.5, 1.8, '220 г', ['lavka'], 'cooked', []],
  ['ru_lavka_cutlets_mash', 'Котлеты куриные с картофельным пюре Из Лавки', 'Из Лавки', 'protein', 148, 9.8, 6.2, 13.0, 1.2, '260 г', ['lavka'], 'cooked', []],
  ['ru_lavka_lavash', 'Лаваш пшеничный Из Лавки', 'Из Лавки', 'carb', 240, 8.0, 1.1, 49.0, 2.2, '180 г', ['lavka'], 'as_is', []],
  ['ru_lavka_protein_shake', 'Коктейль молочный протеиновый Из Лавки без сахара', 'Из Лавки', 'dairy', 58, 10.0, 0.5, 3.2, 0, '250 мл', ['lavka'], 'liquid', []],

  // ── 11. АШАН «КРАСНАЯ ПТИЦА» / «КАЖДЫЙ ДЕНЬ» (10 SKU) ─────────────────────
  ['ru_auchan_tvorog_5', 'Творог Красная птица 5% (Ашан)', 'Красная птица', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['auchan'], 'as_is', ['ашан творог стм красная птица']],
  ['ru_auchan_kefir_1', 'Кефир Красная птица 1% (Ашан)', 'Красная птица', 'dairy', 40, 3.0, 1.0, 4.0, 0, '900 г', ['auchan'], 'liquid', ['ашан кефир']],
  ['ru_auchan_chicken_fillet', 'Филе грудки цыплёнка Красная птица (сырое)', 'Красная птица', 'protein', 113, 23.2, 1.9, 0.4, 0, '600 г', ['auchan'], 'raw', ['ашан куриная грудка']],
  ['ru_auchan_cheese_rossiysky', 'Сыр Российский 50% Красная птица (Ашан)', 'Красная птица', 'dairy', 360, 24.0, 29.0, 0, 0, '200 г', ['auchan'], 'as_is', ['ашан сыр']],
  ['ru_auchan_mozzarella', 'Моцарелла для салатов Красная птица (Ашан)', 'Красная птица', 'dairy', 242, 18.0, 18.0, 1.5, 0, '125 г', ['auchan'], 'as_is', []],
  ['ru_auchan_crispbread', 'Хлебцы ржаные Каждый день (Ашан)', 'Каждый день', 'grain', 295, 9.5, 2.0, 59.0, 13.0, '100 г', ['auchan'], 'as_is', ['ашан каждый день хлебцы']],
  ['ru_auchan_oats', 'Хлопья овсяные Геркулес Красная птица (сухие)', 'Красная птица', 'grain', 352, 12.0, 6.0, 61.5, 8.5, '50 г', ['auchan'], 'dry', ['ашан овсянка']],
  ['ru_auchan_tuna', 'Тунец в собственном соку Красная птица (Ашан)', 'Красная птица', 'protein', 100, 23.0, 0.9, 0, 0, '185 г', ['auchan'], 'cooked', ['ашан тунец']],
  ['ru_auchan_beans_red', 'Фасоль красная натуральная Каждый день (Ашан)', 'Каждый день', 'grain', 94, 6.5, 0.5, 15.6, 5.8, '240 г', ['auchan'], 'cooked', []],
  ['ru_auchan_corn', 'Кукуруза сахарная Красная птица (Ашан)', 'Красная птица', 'veg_fruit', 78, 2.8, 1.1, 14.2, 2.3, '170 г', ['auchan'], 'cooked', []],

  // ── 12. СТМ МАГНИТ / ЛЕНТА / ПЕРЕКРЁСТОК (12 SKU) ─────────────────────────
  ['ru_magnit_tvorog_5', 'Творог Магнит Свежесть 5%', 'Магнит', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['magnit'], 'as_is', ['магнит свежесть стм творог']],
  ['ru_magnit_kefir_25', 'Кефир Магнит Свежесть 2.5%', 'Магнит', 'dairy', 53, 3.0, 2.5, 4.0, 0, '900 г', ['magnit'], 'liquid', []],
  ['ru_magnit_milk_25', 'Молоко питьевое Магнит Свежесть 2.5%', 'Магнит', 'dairy', 52, 2.9, 2.5, 4.7, 0, '930 мл', ['magnit'], 'liquid', []],
  ['ru_magnit_syrniki', 'Сырники Магнит Кулинария', 'Магнит', 'dairy', 236, 14.5, 9.0, 24.5, 0.5, '160 г', ['magnit'], 'cooked', []],
  ['ru_magnit_chicken_fillet', 'Филе грудки цыплёнка Магнит Свежесть', 'Магнит', 'protein', 113, 23.0, 1.9, 0.4, 0, '500 г', ['magnit'], 'raw', []],
  ['ru_lenta_tvorog_5', 'Творог Lenta Fresh 5%', 'Лента', 'dairy', 121, 16.0, 5.0, 3.0, 0, '200 г', ['lenta'], 'as_is', ['лента фреш 365 дней творог']],
  ['ru_lenta_chicken_buckwheat', 'Филе куриное с гречкой Lenta Fresh', 'Лента', 'protein', 146, 14.0, 4.0, 13.5, 1.8, '250 г', ['lenta'], 'cooked', ['лента кулинария']],
  ['ru_lenta_cheese_light', 'Сыр Лёгкий 17% Lenta Fresh', 'Лента', 'dairy', 250, 29.0, 14.5, 0, 0, '200 г', ['lenta'], 'as_is', []],
  ['ru_lenta_buckwheat_365', 'Крупа гречневая 365 дней (Лента, сухая)', '365 дней', 'grain', 330, 12.6, 3.3, 62.0, 10.0, '60 г', ['lenta'], 'dry', ['365 дней лента гречка']],
  ['ru_lenta_oats_365', 'Хлопья овсяные 365 дней (Лента, сухие)', '365 дней', 'grain', 352, 12.0, 6.0, 61.5, 8.5, '50 г', ['lenta'], 'dry', []],
  ['ru_perekrestok_zelenaya_kefir', 'Кефир Зелёная линия 1%', 'Зелёная линия', 'dairy', 40, 3.0, 1.0, 4.0, 0, '500 г', ['perekrestok'], 'liquid', []],
  ['ru_perekrestok_turkey_fillet', 'Филе грудки индейки Зелёная линия (сырое)', 'Зелёная линия', 'protein', 112, 22.5, 2.0, 0.5, 0, '500 г', ['perekrestok'], 'raw', []],

  // ── 13. OZON & WILDBERRIES: СПОРТПИТ, БАТОНЧИКИ, ОРЕХИ И ПП-БАКАЛЕЯ (29 SKU)
  ['ru_myprotein_impact_whey', 'Протеин Myprotein Impact Whey (натуральный/ваниль)', 'Myprotein', 'supplement', 405, 80.0, 7.0, 4.5, 0, '25 г', MP_BOTH, 'powder', ['майпротеин импакт вей протеин']],
  ['ru_biotech_iso_whey', 'Изолят сывороточный BiotechUSA Iso Whey Zero', 'BiotechUSA', 'supplement', 372, 84.0, 1.6, 5.2, 0, '25 г', MP_BOTH, 'powder', ['биотеч изо вей зеро протеин']],
  ['ru_scitec_whey_pro', 'Протеин Scitec Nutrition 100% Whey Protein Professional', 'Scitec Nutrition', 'supplement', 380, 73.0, 6.7, 7.0, 0, '30 г', MP_BOTH, 'powder', ['скайтек протеин']],
  ['ru_bsn_syntha6', 'Протеин комплексный BSN Syntha-6', 'BSN', 'supplement', 426, 47.0, 12.8, 30.0, 10.6, '47 г', MP_BOTH, 'powder', ['бсн синта 6 протеин']],
  ['ru_quest_bar', 'Протеиновый батончик Quest Nutrition Bar', 'Quest', 'supplement', 317, 35.0, 10.0, 8.0, 23.0, '1 шт (60 г)', MP_BOTH, 'as_is', ['квест бар батончик']],
  ['ru_grenade_carb_killa', 'Батончик высокобелковый Grenade Carb Killa / Protein Bar', 'Grenade', 'supplement', 388, 35.0, 16.0, 26.0, 3.0, '1 шт (60 г)', MP_BOTH, 'as_is', ['гренейд карб килла']],
  ['ru_bootlegger_bar', 'Батончик протеиновый Bootlegger без сахара', 'Bootlegger', 'supplement', 315, 32.0, 10.0, 9.0, 24.0, '1 шт (60 г)', MP_BOTH, 'as_is', ['бутлеггер батончик']],
  ['ru_ironman_protein_bar', 'Батончик протеиновый Ironman Protein Bar', 'Ironman', 'supplement', 375, 22.0, 10.0, 48.0, 3.0, '1 шт (50 г)', ['ozon', 'wb', 'lenta', 'auchan'], 'as_is', ['айронмен батончик']],
  ['ru_bombbar_ice_cream', 'Мороженое протеиновое Bombbar без сахара', 'Bombbar', 'dairy', 135, 11.5, 4.5, 8.5, 6.0, '1 порция (80 г)', MP_BOTH.concat(['samokat', 'vkusvill']), 'as_is', ['бомббар мороженое']],
  ['ru_chikalab_chikapie', 'Печенье Chikalab Chika Pie (с суфле и глазурью)', 'Chikalab', 'supplement', 370, 25.0, 17.5, 14.0, 24.0, '1 шт (60 г)', MP_AND_RETAIL.concat(['samokat']), 'as_is', ['чикапай chika pie']],
  ['ru_snaq_milky', 'Шоколадный батончик Snaq Fabriq Milky / Qwikler Crispy', 'Snaq Fabriq', 'fast_food', 440, 16.0, 31.0, 15.0, 21.0, '1 шт (40 г)', MP_AND_RETAIL.concat(['lavka']), 'as_is', ['снак милки']],
  ['ru_bionova_porridge', 'Каша овсяная протеиновая Bionova без сахара (сухая)', 'Bionova', 'grain', 360, 22.0, 5.5, 50.0, 11.0, '40 г', MP_BOTH.concat(['vkusvill', 'auchan']), 'dry', ['бионова каша протеиновая']],
  ['ru_ollight_granola', 'Гранола запечённая без сахара Ol’Light / Bionova', "Ol'Light", 'grain', 390, 11.0, 11.0, 56.0, 10.0, '50 г', MP_BOTH.concat(['perekrestok', 'lenta']), 'dry', ['ол лайт гранола']],
  ['ru_takeabite_bar', 'Батончик фруктово-ореховый / протеиновый Take a Bite', 'Take a Bite', 'fast_food', 355, 12.0, 12.0, 44.0, 10.0, '1 шт (45 г)', MP_AND_RETAIL.concat(['lavka', 'samokat']), 'as_is', ['тейк э байт bite батончик']],
  ['ru_garnec_rice_flour', 'Мука рисовая ц/з или белая Garnec без глютена', 'Garnec', 'carb', 360, 7.0, 1.0, 80.0, 2.5, '50 г', ['ozon', 'wb', 'perekrestok', 'lenta', 'auchan'], 'dry', ['гарнец рисовая мука']],
  ['ru_aroyd_coconut_milk', 'Молоко кокосовое Aroy-D 17–19% жирности', 'Aroy-D', 'fat', 185, 1.6, 18.5, 2.0, 0, '100 мл', ['ozon', 'wb', 'perekrestok', 'lenta', 'vkusvill', 'auchan'], 'liquid', ['арой д кокосовое молоко'], '8888000011422'],
  ['ru_polezzno_coconut_oil', 'Масло кокосовое нерафинированное Virgin (Ozon / WB / ВкусВилл)', 'Polezzno', 'fat', 899, 0, 99.9, 0, 0, '10 г', MP_BOTH.concat(['vkusvill']), 'as_is', ['кокосовое масло']],
  ['ru_polezzno_jerusalem_syrup', 'Сироп топинамбура натуральный без сахара', 'Polezzno', 'carb', 267, 0, 0, 65.0, 4.0, '15 г', MP_BOTH.concat(['vkusvill', 'lavka']), 'liquid', ['сироп топинамбура']],
  ['ru_ozon_almond_1kg', 'Миндаль сырой нежареный (Ozon / WB 1 кг)', 'Ozon / WB', 'fat', 579, 21.2, 49.9, 9.5, 12.5, '30 г', MP_BOTH.concat(['auchan', 'lenta']), 'as_is', ['миндаль 1 кг орехи']],
  ['ru_ozon_cashew_1kg', 'Кешью сырой сушёный (Ozon / WB 1 кг)', 'Ozon / WB', 'fat', 553, 18.2, 43.9, 27.0, 3.3, '30 г', MP_BOTH.concat(['auchan', 'lenta']), 'as_is', ['кешью 1 кг орехи']],
  ['ru_ozon_walnut_1kg', 'Грецкий орех очищенный (Ozon / WB 1 кг)', 'Ozon / WB', 'fat', 654, 15.2, 65.2, 7.0, 6.7, '30 г', MP_BOTH.concat(['auchan', 'lenta']), 'as_is', ['грецкий орех 1 кг']],
  ['ru_ozon_hazelnut_1kg', 'Фундук очищенный сырой (Ozon / WB 1 кг)', 'Ozon / WB', 'fat', 628, 15.0, 60.8, 7.0, 9.7, '30 г', MP_BOTH.concat(['auchan']), 'as_is', ['фундук 1 кг']],
  ['ru_ozon_peanuts_roasted', 'Арахис жареный без соли и масла (Ozon / WB)', 'Ozon / WB', 'fat', 585, 25.8, 49.2, 9.9, 8.4, '30 г', MP_BOTH.concat(['pyaterochka', 'magnit']), 'as_is', ['арахис без соли']],
  ['ru_collagen_hydrolyzed', 'Коллаген гидролизованный говяжий / морской порошок (Ozon / WB)', 'Maxler / GLS', 'supplement', 360, 90.0, 0, 0, 0, '10 г', MP_BOTH, 'powder', ['коллаген порошок белок']],
  ['ru_bcaa_zero_powder', 'Аминокислоты BCAA 2:1:1 без сахара (Ozon / WB)', 'Bombbar / Maxler', 'supplement', 320, 80.0, 0, 0, 0, '5 г', MP_BOTH, 'powder', ['бцаа bcaa аминокислоты']],
  ['ru_electrolyte_zero', 'Изотоник / Электролиты без сахара (таблетки/порошок Ozon / WB)', 'SIS / Powerup', 'other', 8, 0, 0, 1.5, 0, '500 мл напитка', MP_BOTH, 'liquid', ['изотоник электролиты без сахара']],
  ['ru_flax_porridge', 'Каша льняная быстрого приготовления без сахара (Polezzno / Компас Здоровья)', 'Компас Здоровья', 'grain', 325, 24.0, 11.0, 18.0, 29.0, '35 г', MP_BOTH.concat(['vkusvill']), 'dry', ['льняная каша']],
  ['ru_soy_chunks_dry', 'Соевое мясо / текстурат сухой (Ozon / WB)', 'Вкуснотеевъ / Polezzno', 'protein', 320, 50.0, 1.5, 20.0, 16.0, '50 г (сухой)', MP_BOTH.concat(['auchan']), 'dry', ['соевое мясо текстурат']],
  ['ru_matcha_powder', 'Чай Матча зелёная порошок (Ozon / WB)', 'Ozon / WB', 'other', 280, 25.0, 3.0, 38.0, 30.0, '2 г', MP_BOTH.concat(['lavka']), 'powder', ['матча зеленый чай']],
];

export const RU_RETAIL_FOODS: RuRetailFoodItem[] = [
  ...RAW_SEEDS,
  ...EXTRA_RU_RETAIL_SEEDS,
  ...CHAINS2_RU_RETAIL_SEEDS,
].map(makeSku);

export function findRuRetailByBarcode(barcode: string): RuRetailFoodItem | null {
  const clean = (barcode || '').replace(/\D/g, '').trim();
  if (clean.length < 8) return null;
  const variants = new Set<string>([clean]);
  if (clean.length === 12) variants.add(`0${clean}`);
  if (clean.length === 13 && clean.startsWith('0')) variants.add(clean.slice(1));
  return (
    RU_RETAIL_FOODS.find((it) => {
      if (!it.barcode) return false;
      if (variants.has(it.barcode)) return true;
      if (it.barcode.length === 13 && it.barcode.startsWith('0') && variants.has(it.barcode.slice(1))) return true;
      return false;
    }) || null
  );
}

export function ruRetailToFoodItem(
  item: RuRetailFoodItem,
): FoodItem & { brand: string; stores: RuRetailStoreId[]; packWeight?: string } {
  const storeLabels = item.stores.map((s) => RU_RETAIL_STORES[s]?.shortLabel).filter(Boolean).join(', ');
  return {
    ...item,
    description: [item.brand, storeLabels, item.packWeight].filter(Boolean).join(' · '),
  };
}

/**
 * Поиск по локальному каталогу сетей РФ и маркетплейсов.
 * - При `query.length >= 2` использует общий умный поиск (название + бренд + алиасы + синонимы RU↔EN).
 * - При пустом `query` и выбранном магазине отдаёт витрину магазина (для обзора в 1 тап).
 */
export function searchRuRetailFoods(
  query: string,
  storeFilter: RuRetailStoreId | 'all' = 'all',
  limit = 24,
  categoryFilter: FoodItem['category'] | 'all' = 'all',
  highProteinOnly = false,
  barcodeOnly = false,
): RuRetailFoodItem[] {
  const pool =
    storeFilter === 'all'
      ? RU_RETAIL_FOODS
      : RU_RETAIL_FOODS.filter((it) => it.stores.includes(storeFilter));
  const byCategory =
    categoryFilter === 'all' ? pool : pool.filter((it) => it.category === categoryFilter);
  const byProtein = highProteinOnly ? byCategory.filter((it) => it.protein >= 15) : byCategory;
  const filtered = barcodeOnly ? byProtein.filter((it) => Boolean(it.barcode)) : byProtein;

  const qNorm = normalizeFoodQuery(query);
  if (qNorm.length < 2) {
    if (storeFilter === 'all') return [];
    return filtered.slice(0, limit);
  }
  return searchLocalFoods(filtered, query, limit).map((m) => m.item);
}
