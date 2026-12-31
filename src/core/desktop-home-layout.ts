/**
 * desktop-home-layout.ts — редактируемая раскладка «Пульта» Windows-версии
 * (W2-03 / «Пульт 3.0», ключ `he_desktop_home_layout_v1`).
 *
 * Чистые функции без побочных эффектов: порядок и скрытые виджеты
 * валидируются при чтении (неизвестные id и дубли отбрасываются, отсутствующие
 * дописываются в конец order), скрыть все виджеты нельзя — если скрыты все,
 * hidden сбрасывается. Хранилище читается/пишется безопасно: битый JSON или
 * недоступный storage → дефолтная раскладка, без исключений.
 */

export const HOME_LAYOUT_STORAGE_KEY = 'he_desktop_home_layout_v1';
export const HOME_LAYOUT_VERSION = 1 as const;

export type HomeWidgetId = 'reminders' | 'week' | 'quick' | 'last' | 'control' | 'weeklyReview' | 'insights';

/** Whitelist виджетов «Пульта»; порядок = порядок дописывания отсутствующих. */
export const HOME_WIDGET_IDS: readonly HomeWidgetId[] = [
  'reminders',
  'week',
  'quick',
  'last',
  'control',
  'weeklyReview',
  'insights',
];

export interface HomeLayout {
  version: 1;
  order: HomeWidgetId[];
  hidden: HomeWidgetId[];
}

export const DEFAULT_HOME_LAYOUT: HomeLayout = {
  version: 1,
  order: ['reminders', 'week', 'quick', 'last', 'control', 'weeklyReview', 'insights'],
  hidden: [],
};

export type HomeLayoutStorage = Pick<Storage, 'getItem' | 'setItem'>;

function isWidgetId(value: unknown): value is HomeWidgetId {
  return typeof value === 'string' && (HOME_WIDGET_IDS as readonly string[]).includes(value);
}

function defaultLayout(): HomeLayout {
  return { version: HOME_LAYOUT_VERSION, order: [...HOME_WIDGET_IDS], hidden: [] };
}

function safeStorage(storage?: HomeLayoutStorage | null): HomeLayoutStorage | null {
  if (storage) return storage;
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Валидирует сырое значение (объект или JSON-строка) в HomeLayout:
 * order — только известные id без дублей + недостающие в конце (в порядке
 * HOME_WIDGET_IDS); hidden — только известные id без дублей; если скрыты все
 * виджеты, hidden сбрасывается к [].
 */
export function normalizeHomeLayout(raw: unknown): HomeLayout {
  let source: unknown = raw;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      return defaultLayout();
    }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return defaultLayout();
  const record = source as { order?: unknown; hidden?: unknown };

  const order: HomeWidgetId[] = [];
  const seen = new Set<HomeWidgetId>();
  if (Array.isArray(record.order)) {
    for (const item of record.order) {
      if (!isWidgetId(item) || seen.has(item)) continue;
      seen.add(item);
      order.push(item);
    }
  }
  for (const id of HOME_WIDGET_IDS) {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }

  const hidden: HomeWidgetId[] = [];
  const hiddenSeen = new Set<HomeWidgetId>();
  if (Array.isArray(record.hidden)) {
    for (const item of record.hidden) {
      if (!isWidgetId(item) || hiddenSeen.has(item)) continue;
      hiddenSeen.add(item);
      hidden.push(item);
    }
  }
  const effectiveHidden = hidden.length >= HOME_WIDGET_IDS.length ? [] : hidden;
  return { version: HOME_LAYOUT_VERSION, order, hidden: effectiveHidden };
}

/** Читает раскладку из storage (по умолчанию localStorage); ошибки → дефолт. */
export function loadHomeLayout(storage?: HomeLayoutStorage | null): HomeLayout {
  const store = safeStorage(storage);
  if (!store) return defaultLayout();
  try {
    const raw = store.getItem(HOME_LAYOUT_STORAGE_KEY);
    if (!raw) return defaultLayout();
    return normalizeHomeLayout(JSON.parse(raw));
  } catch {
    return defaultLayout();
  }
}

/** Нормализует и сохраняет раскладку (version 1); возвращает сохранённое. */
export function saveHomeLayout(layout: HomeLayout, storage?: HomeLayoutStorage | null): HomeLayout {
  const next = normalizeHomeLayout(layout);
  const store = safeStorage(storage);
  if (store) {
    try {
      store.setItem(HOME_LAYOUT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* квота/приватный режим — раскладка остаётся в памяти компонента */
    }
  }
  return next;
}

/** Видимые виджеты в порядке раскладки. */
export function visibleWidgets(layout: HomeLayout): HomeWidgetId[] {
  const norm = normalizeHomeLayout(layout);
  const hidden = new Set(norm.hidden);
  return norm.order.filter((id) => !hidden.has(id));
}

/** Скрытые виджеты в порядке раскладки (стабильный порядок chips). */
export function hiddenWidgets(layout: HomeLayout): HomeWidgetId[] {
  const norm = normalizeHomeLayout(layout);
  const hidden = new Set(norm.hidden);
  return norm.order.filter((id) => hidden.has(id));
}

/**
 * Меняет виджет местами с соседним ВИДИМЫМ виджетом в order (-1 — раньше,
 * +1 — позже). Скрытые виджеты пропускаются; край/скрытый id → без изменений.
 */
export function moveWidget(layout: HomeLayout, id: HomeWidgetId, dir: -1 | 1): HomeLayout {
  const norm = normalizeHomeLayout(layout);
  if (dir !== -1 && dir !== 1) return norm;
  const hidden = new Set(norm.hidden);
  const from = norm.order.indexOf(id);
  if (from < 0 || hidden.has(id)) return norm;
  const step = dir === -1 ? -1 : 1;
  let target = from + step;
  while (target >= 0 && target < norm.order.length && hidden.has(norm.order[target])) {
    target += step;
  }
  if (target < 0 || target >= norm.order.length) return norm;
  const order = [...norm.order];
  const moved = order[from];
  order[from] = order[target];
  order[target] = moved;
  return { version: HOME_LAYOUT_VERSION, order, hidden: [...norm.hidden] };
}

/**
 * Скрывает/показывает виджет. Если скрытие оставило бы 0 видимых виджетов,
 * раскладка не меняется. hidden хранится в порядке order.
 */
export function toggleWidget(layout: HomeLayout, id: HomeWidgetId): HomeLayout {
  const norm = normalizeHomeLayout(layout);
  if (!isWidgetId(id)) return norm;
  const hidden = new Set(norm.hidden);
  if (hidden.has(id)) {
    hidden.delete(id);
  } else {
    const visibleCount = norm.order.length - norm.hidden.length;
    if (visibleCount <= 1) return norm;
    hidden.add(id);
  }
  return {
    version: HOME_LAYOUT_VERSION,
    order: [...norm.order],
    hidden: norm.order.filter((widget) => hidden.has(widget)),
  };
}

/** Сброс к дефолтной раскладке (свежие массивы). */
export function resetHomeLayout(): HomeLayout {
  return defaultLayout();
}
