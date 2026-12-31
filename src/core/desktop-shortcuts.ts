/**
 * desktop-shortcuts.ts — описание и сопоставление горячих клавиш
 * Windows-версии: палитра команд, разделы, вкладки, сплит, история и
 * системные действия (Precision Glass Workspace §11.4.5).
 *
 * Переназначаемые команды (`SHORTCUT_TO_BINDING`) матчатся по действующей
 * комбинации из `he_desktop_keybindings_v1` (override или дефолт), поэтому
 * смена клавиши в настройках действует сразу, без перезагрузки. Остальные
 * сочетания (`Alt+←/→`, `Ctrl+B`) остаются фиксированными.
 */

import { effectiveKey, loadKeybindings, normalizeCombo, type KeybindingGroup } from './desktop-keybindings';

export interface DesktopShortcutDef {
  id: string;
  keys: string;
  labelRu: string;
  labelEn: string;
  group: 'navigation' | 'system';
}

export const DESKTOP_SHORTCUTS: DesktopShortcutDef[] = [
  {
    id: 'palette',
    keys: 'Ctrl+K',
    labelRu: 'Палитра команд',
    labelEn: 'Command palette',
    group: 'system',
  },
  { id: 'hub-1', keys: 'Ctrl+1', labelRu: 'Главная', labelEn: 'Home', group: 'navigation' },
  { id: 'hub-2', keys: 'Ctrl+2', labelRu: 'Тренинг', labelEn: 'Training', group: 'navigation' },
  { id: 'hub-3', keys: 'Ctrl+3', labelRu: 'Питание', labelEn: 'Nutrition', group: 'navigation' },
  { id: 'hub-4', keys: 'Ctrl+4', labelRu: 'Анализы', labelEn: 'Labs', group: 'navigation' },
  { id: 'hub-5', keys: 'Ctrl+5', labelRu: 'Риски', labelEn: 'Risks', group: 'navigation' },
  { id: 'hub-6', keys: 'Ctrl+6', labelRu: 'Фарма', labelEn: 'Pharma', group: 'navigation' },
  { id: 'hub-7', keys: 'Ctrl+7', labelRu: 'БАДы', labelEn: 'Supplements', group: 'navigation' },
  { id: 'new-tab', keys: 'Ctrl+T', labelRu: 'Новая вкладка', labelEn: 'New tab', group: 'navigation' },
  { id: 'close-tab', keys: 'Ctrl+W', labelRu: 'Закрыть вкладку', labelEn: 'Close tab', group: 'navigation' },
  {
    id: 'reopen-tab',
    keys: 'Ctrl+Shift+T',
    labelRu: 'Вернуть закрытую вкладку',
    labelEn: 'Reopen closed tab',
    group: 'navigation',
  },
  {
    id: 'next-tab',
    keys: 'Ctrl+Tab',
    labelRu: 'Следующая вкладка',
    labelEn: 'Next tab',
    group: 'navigation',
  },
  {
    id: 'prev-tab',
    keys: 'Ctrl+Shift+Tab',
    labelRu: 'Предыдущая вкладка',
    labelEn: 'Previous tab',
    group: 'navigation',
  },
  { id: 'last-tab', keys: 'Ctrl+9', labelRu: 'Последняя вкладка', labelEn: 'Last tab', group: 'navigation' },
  {
    id: 'split',
    keys: 'Ctrl+\\',
    labelRu: 'Разделить или объединить панели',
    labelEn: 'Split or merge panes',
    group: 'navigation',
  },
  {
    id: 'close-split',
    keys: 'Ctrl+Shift+W',
    labelRu: 'Закрыть вторую панель',
    labelEn: 'Close second pane',
    group: 'navigation',
  },
  { id: 'focus-pane', keys: 'F6', labelRu: 'Переключить панель', labelEn: 'Switch pane', group: 'navigation' },
  { id: 'back', keys: 'Alt+←', labelRu: 'Назад', labelEn: 'Back', group: 'navigation' },
  { id: 'forward', keys: 'Alt+→', labelRu: 'Вперёд', labelEn: 'Forward', group: 'navigation' },
  {
    id: 'toggle-sidebar',
    keys: 'Ctrl+B',
    labelRu: 'Свернуть/развернуть навигацию',
    labelEn: 'Toggle navigation sidebar',
    group: 'system',
  },
  {
    id: 'quick-add',
    keys: 'Ctrl+Shift+N',
    labelRu: 'Быстрый ввод',
    labelEn: 'Quick add',
    group: 'system',
  },
  {
    id: 'focus-mode',
    keys: 'Ctrl+Shift+F',
    labelRu: 'Режим фокуса',
    labelEn: 'Focus mode',
    group: 'system',
  },
  { id: 'find-in-page', keys: 'Ctrl+F', labelRu: 'Поиск по странице', labelEn: 'Find in page', group: 'system' },
  { id: 'settings', keys: 'Ctrl+,', labelRu: 'Настройки', labelEn: 'Settings', group: 'system' },
  { id: 'shortcuts-help', keys: 'F1', labelRu: 'Горячие клавиши', labelEn: 'Keyboard shortcuts', group: 'system' },
];

/**
 * Соответствие id горячей клавиши id переназначаемой команды
 * (`REBINDABLE_KEYBINDINGS`). Неперечисленные id (`back`, `forward`,
 * `toggle-sidebar`) не переназначаются и матчатся по дефолту.
 */
export const SHORTCUT_TO_BINDING: Record<string, string> = {
  palette: 'palette',
  'hub-1': 'hub-1',
  'hub-2': 'hub-2',
  'hub-3': 'hub-3',
  'hub-4': 'hub-4',
  'hub-5': 'hub-5',
  'hub-6': 'hub-6',
  'hub-7': 'hub-7',
  'new-tab': 'new-tab',
  'close-tab': 'close-tab',
  'reopen-tab': 'reopen-tab',
  'next-tab': 'next-tab',
  'prev-tab': 'prev-tab',
  'last-tab': 'last-tab',
  split: 'split',
  'close-split': 'close-split',
  'focus-pane': 'focus-pane',
  'focus-mode': 'focus-mode',
  'find-in-page': 'find-in-page',
  'quick-add': 'quick-add',
  settings: 'settings',
  'shortcuts-help': 'shortcuts-help',
};

/** Локализованные названия групп переназначаемых клавиш (RU/EN). */
export const KEYBINDING_GROUP_LABELS: Record<KeybindingGroup, { ru: string; en: string }> = {
  navigation: { ru: 'Навигация', en: 'Navigation' },
  tabs: { ru: 'Вкладки', en: 'Tabs' },
  view: { ru: 'Вид', en: 'View' },
  system: { ru: 'Система', en: 'System' },
};

export interface ShortcutEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
}

const EDITABLE_TAG_NAMES = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const EDITABLE_CONTENT_VALUES = new Set(['true', 'plaintext-only']);

export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as {
    tagName?: unknown;
    contentEditable?: unknown;
    isContentEditable?: unknown;
  };
  if (typeof element.tagName === 'string' && EDITABLE_TAG_NAMES.has(element.tagName.toUpperCase())) {
    return true;
  }
  if (element.isContentEditable === true) return true;
  if (element.contentEditable === true) return true;
  if (typeof element.contentEditable === 'string') {
    return EDITABLE_CONTENT_VALUES.has(element.contentEditable.toLowerCase());
  }
  return false;
}

function normalizeEventKey(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : '';
}

const CODE_KEY_MAP: Record<string, string> = {
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  comma: ',',
  period: '.',
  slash: '/',
  backslash: '\\',
  intlbackslash: '\\',
  minus: '-',
  equal: '=',
  bracketleft: '[',
  bracketright: ']',
  tab: 'Tab',
  space: 'Space',
  enter: 'Enter',
  escape: 'Escape',
  backspace: 'Backspace',
  delete: 'Delete',
};

/**
 * Клавиша события в каноническом виде для `normalizeCombo`: буквы — верхний
 * регистр, цифры/F1–F12, стрелки, знаки пунктуации; для нелатинских раскладок
 * используется `code` (`KeyK` → `K`, `Comma` → `,`).
 */
function eventKeyToken(event: ShortcutEventLike): string | null {
  const rawKey = typeof event.key === 'string' ? event.key : '';
  const rawCode = typeof event.code === 'string' ? event.code : '';
  if (rawKey === ' ') return 'Space';
  if (/^[a-z]$/i.test(rawKey)) return rawKey.toUpperCase();
  if (/^[0-9]$/.test(rawKey)) return rawKey;
  if (/^f([1-9]|1[0-2])$/i.test(rawKey)) return rawKey.toUpperCase();
  if (rawKey) {
    const single = normalizeCombo(rawKey);
    if (single && !single.includes('+')) return single;
  }
  if (/^key[a-z]$/i.test(rawCode)) return rawCode.slice(3).toUpperCase();
  if (/^digit[0-9]$/i.test(rawCode)) return rawCode.slice(5);
  if (/^numpad[0-9]$/i.test(rawCode)) return rawCode.slice(6);
  if (/^f([1-9]|1[0-2])$/i.test(rawCode)) return rawCode.toUpperCase();
  return CODE_KEY_MAP[rawCode.toLowerCase()] ?? null;
}

/**
 * Собирает комбинацию из события клавиатуры (для записи в редакторе клавиш
 * и для сопоставления). `Win`/`Meta` по умолчанию остаётся `Win+…` — тогда
 * `setKeybinding` вернёт `reserved`; для матчинга передайте `metaAsCtrl: true`
 * (историческая совместимость: Meta работает как Ctrl).
 */
export function comboFromShortcutEvent(event: ShortcutEventLike, options?: { metaAsCtrl?: boolean }): string {
  if (!event) return '';
  const key = eventKeyToken(event);
  if (!key) return '';
  const metaAsCtrl = options?.metaAsCtrl === true;
  const parts: string[] = [];
  if (event.ctrlKey || (event.metaKey && metaAsCtrl)) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey && !metaAsCtrl) parts.push('Win');
  parts.push(key);
  return parts.join('+');
}

function canonicalEventCombo(event: ShortcutEventLike): string | null {
  const raw = comboFromShortcutEvent(event, { metaAsCtrl: true });
  return raw ? normalizeCombo(raw) : null;
}

export function matchDesktopShortcut(event: ShortcutEventLike): string | null {
  if (!event) return null;
  const overrides = loadKeybindings().overrides;
  const combo = canonicalEventCombo(event);
  if (combo) {
    for (const shortcut of DESKTOP_SHORTCUTS) {
      const bindingId = SHORTCUT_TO_BINDING[shortcut.id];
      if (!bindingId) continue;
      if (effectiveKey(bindingId, overrides) === combo) return shortcut.id;
    }
  }

  const key = normalizeEventKey(event.key);
  const code = normalizeEventKey(event.code);
  const ctrl = Boolean(event.ctrlKey || event.metaKey);
  const alt = Boolean(event.altKey);
  const shift = Boolean(event.shiftKey);

  // Непереназначаемые сочетания: остаются по умолчанию.
  if (alt && !ctrl && !shift) {
    if (key === 'arrowleft' || code === 'arrowleft') return 'back';
    if (key === 'arrowright' || code === 'arrowright') return 'forward';
  }
  if (ctrl && !alt && !shift) {
    if (key === 'b' || code === 'keyb') return 'toggle-sidebar';
  }

  // Алиасы по умолчанию действуют, только пока у команды нет override:
  // переназначение полностью заменяет старые комбинации команды.
  if (ctrl && !alt && !shift && !overrides.palette) {
    if (key === 'p' || code === 'keyp') return 'palette';
  }
  if (ctrl && !alt && !overrides['shortcuts-help']) {
    if (!shift && (key === '/' || code === 'slash')) return 'shortcuts-help';
    // Ctrl+? на большинстве раскладок приходит с shiftKey=true.
    if (shift && key === '?') return 'shortcuts-help';
  }

  return null;
}
