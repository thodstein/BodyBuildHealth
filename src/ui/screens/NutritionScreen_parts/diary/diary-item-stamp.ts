/**
 * diary-item-stamp — единый штамп записи дневника при сохранении:
 * время приёма ('HH:MM'), состояние продукта (сырое/готовое/сухое из FOOD_DB)
 * и источник КБЖУ. Все поля аддитивны: валидатор дневника проверяет только
 * name/kcal/p/f/c, старые записи без штампа остаются валидны и читаются как раньше.
 *
 * Зачем: «рис 200 г» без состояния нечитаемо (сухой ≈350 ккал/100 г против
 * варёного ≈130) — ошибка молча ломала итог дня. Бейдж в MealCard берёт
 * состояние через resolveFoodState, поэтому подсвечивается и у старых записей.
 */
import { FOOD_DB, type FoodItem } from '../../../../core/nutrition-database';

export type DiaryFoodState = NonNullable<FoodItem['foodState']>;

const FOOD_STATES: ReadonlySet<string> = new Set(['raw', 'cooked', 'dry', 'powder', 'liquid', 'as_is']);
const TIME_RE = /^(\d{2}):(\d{2})$/;

export function isValidItemTime(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = TIME_RE.exec(v);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

/** Локальное время 'HH:MM' — тот же формат, что у сессий тренировок. */
export function nowTimeHHMM(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Состояние продукта: явное поле записи важнее каталога, дальше — FOOD_DB
 * по foodId, затем по точному имени (как ищут остальные читатели дневника).
 */
export function resolveFoodState(item: {
  foodState?: unknown;
  foodId?: unknown;
  name?: unknown;
}): DiaryFoodState | undefined {
  if (typeof item.foodState === 'string' && FOOD_STATES.has(item.foodState)) {
    return item.foodState as DiaryFoodState;
  }
  const id = typeof item.foodId === 'string' ? item.foodId : '';
  if (id) {
    const byId = FOOD_DB.find((f) => f.id === id);
    if (byId?.foodState) return byId.foodState;
  }
  const name = typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';
  if (name) {
    const byName = FOOD_DB.find((f) => f.name.toLowerCase() === name);
    if (byName?.foodState) return byName.foodState;
  }
  return undefined;
}

/**
 * Источник КБЖУ, если путь сохранения его явно не назвал:
 * штрихкод → barcode; была уверенность распознавания → ocr; есть foodId → db;
 * иначе ручной ввод. Явный item.source всегда побеждает (этикетка/фото/план/пресет).
 */
export function inferDiarySource(item: {
  source?: unknown;
  barcode?: unknown;
  confidence?: unknown;
  foodId?: unknown;
}): string {
  if (typeof item.source === 'string' && item.source.trim()) return item.source.trim();
  if (typeof item.barcode === 'string' && item.barcode.trim()) return 'barcode';
  if (typeof item.confidence === 'number' && Number.isFinite(item.confidence)) return 'ocr';
  if (typeof item.foodId === 'string' && item.foodId.trim()) return 'db';
  return 'manual';
}

export interface StampDiaryItemOptions {
  /** Явный источник этого пути сохранения (перебивает inferDiarySource, не item.source). */
  source?: string;
  /** Явное время 'HH:MM' (например, из редактора порции). */
  time?: string;
  now?: Date;
}

/**
 * Проставить штамп, ничего не затирая: существующие валидные time/source/foodState
 * сохраняются (копия дня и повтор «как вчера» не должны переписывать историю).
 */
export function stampDiaryItem<
  T extends {
    name?: unknown;
    foodId?: unknown;
    barcode?: unknown;
    source?: unknown;
    confidence?: unknown;
    time?: unknown;
    foodState?: unknown;
  },
>(item: T, opts: StampDiaryItemOptions = {}): T & { time: string; source: string; foodState?: DiaryFoodState } {
  const time = isValidItemTime(item.time) ? item.time : isValidItemTime(opts.time) ? opts.time : nowTimeHHMM(opts.now);
  const source =
    typeof item.source === 'string' && item.source.trim()
      ? item.source.trim()
      : opts.source && String(opts.source).trim()
        ? String(opts.source).trim()
        : inferDiarySource(item);
  const foodState = resolveFoodState(item);
  return {
    ...item,
    time,
    source,
    ...(foodState ? { foodState } : {}),
  };
}

export const FOOD_STATE_LABEL_RU: Record<string, string> = {
  raw: 'сырое',
  cooked: 'готовое',
  dry: 'сухое',
  powder: 'порошок',
  liquid: 'жидкость',
  as_is: 'как есть',
};

export const SOURCE_LABEL_RU: Record<string, string> = {
  db: '📚 база',
  barcode: '🔢 штрихкод',
  off: '🔢 штрихкод',
  label_photo: '🏷 этикетка',
  ocr: '🔤 OCR-текст',
  vision: '📷 фото',
  ai_estimate: '🤖 AI-оценка',
  manual: '✍ вручную',
  plan: '📋 план',
  // Каталог 2.0 и быстрые шаблоны: источник виден в бейдже записи.
  card_text: '🏪 карточка',
  ozon_card: '🏪 Ozon',
  wb_card: '🏪 WB',
  community: '👥 сообщество',
  template: '⚡ шаблон',
  preset: '📦 набор',
  recipe: '📦 рецепт',
  label: '🏷 этикетка',
  manufacturer: '🏭 производитель',
  vkusvill: '🏪 ВкусВилл',
  // Слои поиска из AddFoodPanel: их источник тоже доезжает до дневника.
  custom: '👤 свои',
  ru_retail: '🏪 сети РФ',
  ru_cafe: '🍔 кафе РФ',
  ru_deli: '🥓 дели',
  ru_fiber: '🌿 клетчатка',
  usda: '🌍 USDA',
  shard: '📦 каталог',
  shared: '👥 сообщество',
  retail: '🏪 сети РФ',
};

/** Подпись источника для бейджа; неизвестный источник не теряем — показываем как есть. */
export function diarySourceLabel(source: unknown): string | undefined {
  if (typeof source !== 'string') return undefined;
  const key = source.trim();
  if (!key) return undefined;
  return SOURCE_LABEL_RU[key] ?? `📦 ${key}`;
}

/** Подпись состояния для бейджа; неизвестное состояние не показываем. */
export function diaryFoodStateLabel(state: unknown): string | undefined {
  if (typeof state !== 'string') return undefined;
  return FOOD_STATE_LABEL_RU[state.trim()];
}
