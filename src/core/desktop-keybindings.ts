/**
 * desktop-keybindings.ts — карта переназначаемых клавиш Windows-версии
 * (план Bioforge Atlas 3.0 §6.7, W5-26).
 *
 * Хранит только renderer-команды: системные сочетания (`Alt+F4`, `Alt+Tab`,
 * `Ctrl+Alt+Delete`, `Ctrl+Shift+Escape`, `F11`) и любые комбинации с `Win`/
 * `Meta` зарезервированы ОС и отклоняются при нормализации. Overrides лежат
 * в `he_desktop_keybindings_v1` = `{ version: 1, overrides: { [id]: keys } }`;
 * канонический вид комбинации — модификаторы в порядке `Ctrl`, `Alt`, `Shift`
 * и клавиша через `+` (например `Ctrl+Shift+T`).
 */

export const KEYBINDINGS_STORAGE_KEY = 'he_desktop_keybindings_v1';

export type KeybindingGroup = 'navigation' | 'tabs' | 'view' | 'system';

export interface DesktopKeybindingDef {
  id: string;
  keys: string;
  labelRu: string;
  labelEn: string;
  group: KeybindingGroup;
}

/**
 * Дефолты совпадают с `DESKTOP_SHORTCUTS` (desktop-shortcuts.ts): id/keys/подписи
 * те же, поэтому F1-диалог и переназначение говорят об одних командах.
 */
export const REBINDABLE_KEYBINDINGS: DesktopKeybindingDef[] = [
  {
    id: 'palette',
    keys: 'Ctrl+K',
    labelRu: 'Палитра команд',
    labelEn: 'Command palette',
    group: 'navigation',
  },
  { id: 'hub-1', keys: 'Ctrl+1', labelRu: 'Главная', labelEn: 'Home', group: 'navigation' },
  { id: 'hub-2', keys: 'Ctrl+2', labelRu: 'Тренинг', labelEn: 'Training', group: 'navigation' },
  { id: 'hub-3', keys: 'Ctrl+3', labelRu: 'Питание', labelEn: 'Nutrition', group: 'navigation' },
  { id: 'hub-4', keys: 'Ctrl+4', labelRu: 'Анализы', labelEn: 'Labs', group: 'navigation' },
  { id: 'hub-5', keys: 'Ctrl+5', labelRu: 'Риски', labelEn: 'Risks', group: 'navigation' },
  { id: 'hub-6', keys: 'Ctrl+6', labelRu: 'Фарма', labelEn: 'Pharma', group: 'navigation' },
  { id: 'hub-7', keys: 'Ctrl+7', labelRu: 'БАДы', labelEn: 'Supplements', group: 'navigation' },
  {
    id: 'new-tab',
    keys: 'Ctrl+T',
    labelRu: 'Новая вкладка',
    labelEn: 'New tab',
    group: 'tabs',
  },
  {
    id: 'close-tab',
    keys: 'Ctrl+W',
    labelRu: 'Закрыть вкладку',
    labelEn: 'Close tab',
    group: 'tabs',
  },
  {
    id: 'reopen-tab',
    keys: 'Ctrl+Shift+T',
    labelRu: 'Вернуть закрытую вкладку',
    labelEn: 'Reopen closed tab',
    group: 'tabs',
  },
  {
    id: 'next-tab',
    keys: 'Ctrl+Tab',
    labelRu: 'Следующая вкладка',
    labelEn: 'Next tab',
    group: 'tabs',
  },
  {
    id: 'prev-tab',
    keys: 'Ctrl+Shift+Tab',
    labelRu: 'Предыдущая вкладка',
    labelEn: 'Previous tab',
    group: 'tabs',
  },
  { id: 'last-tab', keys: 'Ctrl+9', labelRu: 'Последняя вкладка', labelEn: 'Last tab', group: 'tabs' },
  {
    id: 'split',
    keys: 'Ctrl+\\',
    labelRu: 'Разделить или объединить панели',
    labelEn: 'Split or merge panes',
    group: 'tabs',
  },
  {
    id: 'close-split',
    keys: 'Ctrl+Shift+W',
    labelRu: 'Закрыть вторую панель',
    labelEn: 'Close second pane',
    group: 'tabs',
  },
  {
    id: 'focus-pane',
    keys: 'F6',
    labelRu: 'Переключить панель',
    labelEn: 'Switch pane',
    group: 'view',
  },
  {
    id: 'focus-mode',
    keys: 'Ctrl+Shift+F',
    labelRu: 'Режим фокуса',
    labelEn: 'Focus mode',
    group: 'view',
  },
  {
    id: 'find-in-page',
    keys: 'Ctrl+F',
    labelRu: 'Поиск по странице',
    labelEn: 'Find in page',
    group: 'view',
  },
  {
    id: 'quick-add',
    keys: 'Ctrl+Shift+N',
    labelRu: 'Быстрый ввод',
    labelEn: 'Quick capture',
    group: 'system',
  },
  { id: 'settings', keys: 'Ctrl+,', labelRu: 'Настройки', labelEn: 'Settings', group: 'system' },
  {
    id: 'shortcuts-help',
    keys: 'F1',
    labelRu: 'Горячие клавиши',
    labelEn: 'Keyboard shortcuts',
    group: 'system',
  },
];

export type KeybindingOverrides = Record<string, string>;

export interface KeybindingState {
  version: 1;
  overrides: KeybindingOverrides;
}

export type KeybindingStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type SetKeybindingResult =
  | { ok: true; overrides: KeybindingOverrides }
  | { ok: false; reason: 'invalid' | 'conflict' | 'reserved' | 'unknown'; conflictWith?: string };

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift'] as const;

const RESERVED_MODIFIERS = new Set(['win', 'windows', 'meta', 'cmd', 'command', 'super', 'os']);

const KEY_ALIASES: Record<string, string> = {
  tab: 'Tab',
  enter: 'Enter',
  return: 'Enter',
  escape: 'Escape',
  esc: 'Escape',
  space: 'Space',
  spacebar: 'Space',
  backspace: 'Backspace',
  delete: 'Delete',
  del: 'Delete',
  arrowleft: '←',
  left: '←',
  '←': '←',
  arrowright: '→',
  right: '→',
  '→': '→',
  arrowup: '↑',
  up: '↑',
  '↑': '↑',
  arrowdown: '↓',
  down: '↓',
  '↓': '↓',
  comma: ',',
  ',': ',',
  period: '.',
  dot: '.',
  '.': '.',
  slash: '/',
  '/': '/',
  backslash: '\\',
  '\\': '\\',
  minus: '-',
  '-': '-',
  equal: '=',
  equals: '=',
  '=': '=',
  '[': '[',
  bracketleft: '[',
  ']': ']',
  bracketright: ']',
};

/** Комбинации, зарезервированные ОС/оболочкой: переназначить нельзя. */
const RESERVED_COMBOS = new Set(['Alt+F4', 'Alt+Tab', 'Ctrl+Alt+Delete', 'Ctrl+Shift+Escape', 'F11']);

type ParsedCombo = { ok: true; combo: string } | { ok: false; reason: 'invalid' | 'reserved' };

function parseKeyToken(token: string): string | null {
  const lower = token.toLowerCase();
  const alias = KEY_ALIASES[lower];
  if (alias) return alias;
  if (/^[a-z]$/i.test(token)) return token.toUpperCase();
  if (/^[0-9]$/.test(token)) return token;
  const fKey = /^f([1-9]|1[0-2])$/i.exec(token);
  if (fKey) return `F${fKey[1]}`;
  return null;
}

function parseCombo(input: string): ParsedCombo {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return { ok: false, reason: 'invalid' };
  const tokens = raw.split('+').map((part) => part.trim());
  if (tokens.some((token) => !token)) return { ok: false, reason: 'invalid' };
  const mods = new Set<(typeof MODIFIER_ORDER)[number]>();
  let key: string | null = null;
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') {
      if (mods.has('Ctrl')) return { ok: false, reason: 'invalid' };
      mods.add('Ctrl');
      continue;
    }
    if (lower === 'alt' || lower === 'option') {
      if (mods.has('Alt')) return { ok: false, reason: 'invalid' };
      mods.add('Alt');
      continue;
    }
    if (lower === 'shift') {
      if (mods.has('Shift')) return { ok: false, reason: 'invalid' };
      mods.add('Shift');
      continue;
    }
    if (RESERVED_MODIFIERS.has(lower)) return { ok: false, reason: 'reserved' };
    if (key !== null) return { ok: false, reason: 'invalid' };
    const parsed = parseKeyToken(token);
    if (!parsed) return { ok: false, reason: 'invalid' };
    key = parsed;
  }
  if (key === null) return { ok: false, reason: 'invalid' };
  const ordered = MODIFIER_ORDER.filter((mod) => mods.has(mod));
  const combo = [...ordered, key].join('+');
  if (RESERVED_COMBOS.has(combo)) return { ok: false, reason: 'reserved' };
  return { ok: true, combo };
}

/**
 * Канонизирует комбинацию: `"ctrl+shift+t"` → `"Ctrl+Shift+T"`.
 * Возвращает `null` для пустого ввода, комбинации из одних модификаторов,
 * дублей/неизвестных клавиш, `Win`/`Meta` и зарезервированных ОС-сочетаний.
 */
export function normalizeCombo(input: string): string | null {
  const parsed = parseCombo(input);
  return parsed.ok ? parsed.combo : null;
}

function safeStorage(storage?: KeybindingStorage | null): KeybindingStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const KEYBINDING_IDS = new Set(REBINDABLE_KEYBINDINGS.map((def) => def.id));

function sanitizeOverrides(raw: unknown): KeybindingOverrides {
  const out: KeybindingOverrides = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!KEYBINDING_IDS.has(id) || typeof value !== 'string') continue;
    const combo = normalizeCombo(value);
    if (!combo) continue;
    out[id] = combo;
  }
  return out;
}

function emptyState(): KeybindingState {
  return { version: 1, overrides: {} };
}

/** Читает overrides из storage: битый JSON/версия/неизвестные id/резерв — отбрасываются. */
export function loadKeybindings(storage?: KeybindingStorage | null): KeybindingState {
  const store = safeStorage(storage);
  if (!store) return emptyState();
  let raw: string | null = null;
  try {
    raw = store.getItem(KEYBINDINGS_STORAGE_KEY);
  } catch {
    return emptyState();
  }
  if (!raw || !raw.trim()) return emptyState();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyState();
    const obj = parsed as { version?: unknown; overrides?: unknown };
    if (obj.version !== 1) return emptyState();
    return { version: 1, overrides: sanitizeOverrides(obj.overrides) };
  } catch {
    return emptyState();
  }
}

/** Сохраняет только валидные overrides и возвращает очищенную копию. */
export function saveKeybindings(
  overrides: KeybindingOverrides,
  storage?: KeybindingStorage | null,
): KeybindingOverrides {
  const clean = sanitizeOverrides(overrides);
  const store = safeStorage(storage);
  if (store) {
    try {
      store.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify({ version: 1, overrides: clean }));
    } catch {
      /* приватный режим/квота: overrides живут до перезапуска */
    }
  }
  return clean;
}

/** Действующая комбинация команды: override или дефолт из реестра. */
export function effectiveKey(id: string, overrides: KeybindingOverrides = {}): string {
  const override = overrides[id];
  if (typeof override === 'string' && override.trim()) return override;
  return REBINDABLE_KEYBINDINGS.find((def) => def.id === id)?.keys ?? '';
}

/**
 * Ищет другую команду с той же действующей комбинацией.
 * Возвращает id конфликтующей команды или `null`.
 */
export function findConflict(overrides: KeybindingOverrides, id: string, combo: string): string | null {
  const normalized = normalizeCombo(combo);
  if (!normalized) return null;
  for (const def of REBINDABLE_KEYBINDINGS) {
    if (def.id === id) continue;
    const current = normalizeCombo(effectiveKey(def.id, overrides));
    if (current === normalized) return def.id;
  }
  return null;
}

/**
 * Назначает команде новую комбинацию с проверкой id, формата, резерва ОС и
 * конфликтов. Та же комбинация, что уже действует у команды, — `ok` без изменений.
 */
export function setKeybinding(overrides: KeybindingOverrides, id: string, combo: string): SetKeybindingResult {
  const def = REBINDABLE_KEYBINDINGS.find((item) => item.id === id);
  if (!def) return { ok: false, reason: 'unknown' };
  const parsed = parseCombo(combo);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  const canonical = parsed.combo;
  const current = normalizeCombo(effectiveKey(id, overrides));
  if (current === canonical) return { ok: true, overrides };
  const conflictWith = findConflict(overrides, id, canonical);
  if (conflictWith) return { ok: false, reason: 'conflict', conflictWith };
  const next: KeybindingOverrides = { ...overrides };
  if (canonical === def.keys) delete next[id];
  else next[id] = canonical;
  return { ok: true, overrides: next };
}

/** Сброс одной команды к дефолту. */
export function resetKeybinding(overrides: KeybindingOverrides, id: string): KeybindingOverrides {
  if (!(id in overrides)) return { ...overrides };
  const next: KeybindingOverrides = { ...overrides };
  delete next[id];
  return next;
}

/** Сброс всех переназначений к дефолтам. */
export function resetAllKeybindings(): KeybindingOverrides {
  return {};
}
