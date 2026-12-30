/**
 * desktop-shortcuts.ts — описание и сопоставление горячих клавиш
 * Windows-версии: палитра команд, разделы, вкладки, сплит, история и
 * системные действия (Precision Glass Workspace §11.4.5).
 */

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

function matchesKeyOrCode(key: string, code: string, keys: string[], codes: string[]): boolean {
  return keys.includes(key) || codes.includes(code);
}

export function matchDesktopShortcut(event: ShortcutEventLike): string | null {
  if (!event) return null;
  const key = normalizeEventKey(event.key);
  const code = normalizeEventKey(event.code);
  const ctrl = Boolean(event.ctrlKey || event.metaKey);
  const alt = Boolean(event.altKey);
  const shift = Boolean(event.shiftKey);

  if (ctrl && !alt && !shift) {
    if (matchesKeyOrCode(key, code, ['k', 'p'], ['keyk', 'keyp'])) return 'palette';
    for (let index = 1; index <= 7; index += 1) {
      const digit = String(index);
      if (key === digit || code === `digit${digit}` || code === `numpad${digit}`) return `hub-${digit}`;
    }
    if (key === '9' || code === 'digit9' || code === 'numpad9') return 'last-tab';
    if (key === 't' || code === 'keyt') return 'new-tab';
    if (key === 'w' || code === 'keyw') return 'close-tab';
    if (key === 'tab' || code === 'tab') return 'next-tab';
    if (key === '\\' || code === 'backslash' || code === 'intlbackslash') return 'split';
    if (key === 'f' || code === 'keyf') return 'find-in-page';
    if (key === 'b' || code === 'keyb') return 'toggle-sidebar';
    if (key === ',' || code === 'comma') return 'settings';
    if (key === '/' || key === '?' || code === 'slash') return 'shortcuts-help';
    return null;
  }

  if (ctrl && !alt && shift) {
    if (key === 't' || code === 'keyt') return 'reopen-tab';
    if (key === 'w' || code === 'keyw') return 'close-split';
    if (key === 'n' || code === 'keyn') return 'quick-add';
    if (key === 'f' || code === 'keyf') return 'focus-mode';
    if (key === 'tab' || code === 'tab') return 'prev-tab';
    // Ctrl+? на большинстве раскладок приходит с shiftKey=true.
    if (key === '?') return 'shortcuts-help';
    return null;
  }

  if (alt && !ctrl && !shift) {
    if (key === 'arrowleft' || code === 'arrowleft') return 'back';
    if (key === 'arrowright' || code === 'arrowright') return 'forward';
    return null;
  }

  if (!ctrl && !alt && !shift) {
    if (key === 'f1' || code === 'f1') return 'shortcuts-help';
    if (key === 'f6' || code === 'f6') return 'focus-pane';
  }

  return null;
}
