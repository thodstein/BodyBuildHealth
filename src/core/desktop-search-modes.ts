/**
 * desktop-search-modes.ts — режимы Command Center v3 для палитры Windows.
 *
 * Ведущий префикс запроса (после необязательных пробелов) переключает режим:
 *   `>` — действия/команды, `@` — разделы, `#` — вкладки, `/` — данные,
 *   `?` — справка. Без префикса — общий режим `all`.
 *
 * Модуль без зависимостей: используется из UI и тестов.
 */

export type CommandCenterMode = 'all' | 'actions' | 'sections' | 'tabs' | 'data' | 'help';

export type CommandSearchKind = 'command' | 'tab' | 'data' | 'help';

export interface ParsedCommandQuery {
  mode: CommandCenterMode;
  query: string;
}

export interface CommandModeHint {
  /** Короткое описание режима (RU). */
  ru: string;
  /** Короткое описание режима (EN). */
  en: string;
  placeholderRu: string;
  placeholderEn: string;
}

const PREFIX_TO_MODE: Record<string, CommandCenterMode> = {
  '>': 'actions',
  '@': 'sections',
  '#': 'tabs',
  '/': 'data',
  '?': 'help',
};

export const COMMAND_MODE_PREFIX: Record<Exclude<CommandCenterMode, 'all'>, string> = {
  actions: '>',
  sections: '@',
  tabs: '#',
  data: '/',
  help: '?',
};

export const COMMAND_MODE_HINTS: Record<CommandCenterMode, CommandModeHint> = {
  all: {
    ru: 'Всё: разделы, действия, вкладки и данные',
    en: 'Everything: sections, actions, tabs and data',
    placeholderRu: 'Раздел, действие или команда…',
    placeholderEn: 'Section, action or command…',
  },
  actions: {
    ru: 'Только действия и команды',
    en: 'Actions and commands only',
    placeholderRu: 'Команда…',
    placeholderEn: 'Command…',
  },
  sections: {
    ru: 'Только разделы',
    en: 'Sections only',
    placeholderRu: 'Раздел…',
    placeholderEn: 'Section…',
  },
  tabs: {
    ru: 'Только открытые вкладки',
    en: 'Open tabs only',
    placeholderRu: 'Вкладка…',
    placeholderEn: 'Tab…',
  },
  data: {
    ru: 'Поиск по данным приложения',
    en: 'Search app data',
    placeholderRu: 'Поиск по данным…',
    placeholderEn: 'Search data…',
  },
  help: {
    ru: 'Справка и горячие клавиши',
    en: 'Help and keyboard shortcuts',
    placeholderRu: 'Справка…',
    placeholderEn: 'Help…',
  },
};

/**
 * Разбирает сырой запрос палитры: ведущий префикс (после пробелов) задаёт
 * режим, остаток обрезается. Неизвестный/отсутствующий префикс → `all`,
 * запрос возвращается trim'нутым.
 */
export function parseCommandQuery(raw: string): ParsedCommandQuery {
  const source = typeof raw === 'string' ? raw : '';
  const leadingTrimmed = source.replace(/^\s+/, '');
  if (leadingTrimmed.length > 0) {
    const mode = PREFIX_TO_MODE[leadingTrimmed[0]];
    if (mode) {
      return { mode, query: leadingTrimmed.slice(1).trim() };
    }
  }
  return { mode: 'all', query: source.trim() };
}

/** Допускает ли режим элементы указанного вида (для фильтрации выдачи). */
export function modeAllows(mode: CommandCenterMode, kind: CommandSearchKind): boolean {
  switch (mode) {
    case 'all':
      return kind === 'command' || kind === 'tab' || kind === 'data';
    case 'actions':
    case 'sections':
      return kind === 'command';
    case 'tabs':
      return kind === 'tab';
    case 'data':
      return kind === 'data';
    case 'help':
      return kind === 'help';
    default:
      return false;
  }
}
