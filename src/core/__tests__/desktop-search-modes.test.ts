/**
 * desktop-search-modes.test.ts — режимы Command Center v3: разбор префиксов
 * `> @ # / ?`, допуск видов выдачи и подсказки/плейсхолдеры.
 */
import { describe, expect, it } from 'vitest';
import {
  COMMAND_MODE_HINTS,
  COMMAND_MODE_PREFIX,
  modeAllows,
  parseCommandQuery,
  type CommandCenterMode,
  type CommandSearchKind,
} from '../desktop-search-modes';

const ALL_MODES: CommandCenterMode[] = ['all', 'actions', 'sections', 'tabs', 'data', 'help'];
const ALL_KINDS: CommandSearchKind[] = ['command', 'tab', 'data', 'help'];

describe('desktop-search-modes — parseCommandQuery', () => {
  it('1. без префикса: all, запрос trim-ится', () => {
    expect(parseCommandQuery('')).toEqual({ mode: 'all', query: '' });
    expect(parseCommandQuery('   ')).toEqual({ mode: 'all', query: '' });
    expect(parseCommandQuery('  жим штанги  ')).toEqual({ mode: 'all', query: 'жим штанги' });
    expect(parseCommandQuery('тренировка')).toEqual({ mode: 'all', query: 'тренировка' });
  });

  it('2. каждый ведущий префикс задаёт свой режим и отбрасывается из запроса', () => {
    expect(parseCommandQuery('>тема')).toEqual({ mode: 'actions', query: 'тема' });
    expect(parseCommandQuery('@здоровье')).toEqual({ mode: 'sections', query: 'здоровье' });
    expect(parseCommandQuery('#анализы')).toEqual({ mode: 'tabs', query: 'анализы' });
    expect(parseCommandQuery('/креатин')).toEqual({ mode: 'data', query: 'креатин' });
    expect(parseCommandQuery('?быстрый ввод')).toEqual({ mode: 'help', query: 'быстрый ввод' });
  });

  it('3. пробелы до префикса и после него отбрасываются', () => {
    expect(parseCommandQuery('   >   сменить тему  ')).toEqual({ mode: 'actions', query: 'сменить тему' });
    expect(parseCommandQuery('\t@ раздел')).toEqual({ mode: 'sections', query: 'раздел' });
    expect(parseCommandQuery('  #  ')).toEqual({ mode: 'tabs', query: '' });
    expect(parseCommandQuery('  /  овсян ')).toEqual({ mode: 'data', query: 'овсян' });
    expect(parseCommandQuery('   ?   ')).toEqual({ mode: 'help', query: '' });
  });

  it('4. префикс без запроса допустим: пустой остаток', () => {
    expect(parseCommandQuery('>')).toEqual({ mode: 'actions', query: '' });
    expect(parseCommandQuery('@')).toEqual({ mode: 'sections', query: '' });
    expect(parseCommandQuery('#')).toEqual({ mode: 'tabs', query: '' });
    expect(parseCommandQuery('/')).toEqual({ mode: 'data', query: '' });
    expect(parseCommandQuery('?')).toEqual({ mode: 'help', query: '' });
  });

  it('5. префикс в середине строки и неизвестный первый символ не переключают режим', () => {
    expect(parseCommandQuery('тема >')).toEqual({ mode: 'all', query: 'тема >' });
    expect(parseCommandQuery('!жим')).toEqual({ mode: 'all', query: '!жим' });
    expect(parseCommandQuery('~')).toEqual({ mode: 'all', query: '~' });
    // Снимается только первый префикс; остаток остаётся запросом.
    expect(parseCommandQuery('>>тема')).toEqual({ mode: 'actions', query: '>тема' });
    expect(parseCommandQuery('/?')).toEqual({ mode: 'data', query: '?' });
  });

  it('6. нестроковый вход трактуется как пустой запрос', () => {
    expect(parseCommandQuery(undefined as unknown as string)).toEqual({ mode: 'all', query: '' });
    expect(parseCommandQuery(null as unknown as string)).toEqual({ mode: 'all', query: '' });
  });
});

describe('desktop-search-modes — modeAllows', () => {
  it('7. матрица допуска видов по режимам', () => {
    const expected: Record<CommandCenterMode, Record<CommandSearchKind, boolean>> = {
      all: { command: true, tab: true, data: true, help: false },
      actions: { command: true, tab: false, data: false, help: false },
      sections: { command: true, tab: false, data: false, help: false },
      tabs: { command: false, tab: true, data: false, help: false },
      data: { command: false, tab: false, data: true, help: false },
      help: { command: false, tab: false, data: false, help: true },
    };
    for (const mode of ALL_MODES) {
      for (const kind of ALL_KINDS) {
        expect(modeAllows(mode, kind), `${mode} × ${kind}`).toBe(expected[mode][kind]);
      }
    }
  });

  it('8. неизвестный режим ничего не допускает', () => {
    expect(modeAllows('unknown' as CommandCenterMode, 'command')).toBe(false);
  });
});

describe('desktop-search-modes — подсказки и плейсхолдеры', () => {
  it('9. COMMAND_MODE_HINTS покрывает все режимы и содержит RU/EN подписи и плейсхолдеры', () => {
    expect(Object.keys(COMMAND_MODE_HINTS).sort()).toEqual([...ALL_MODES].sort());
    for (const mode of ALL_MODES) {
      const hint = COMMAND_MODE_HINTS[mode];
      expect(hint.ru.trim().length, `${mode}.ru`).toBeGreaterThan(0);
      expect(hint.en.trim().length, `${mode}.en`).toBeGreaterThan(0);
      expect(hint.placeholderRu.trim().length, `${mode}.placeholderRu`).toBeGreaterThan(0);
      expect(hint.placeholderEn.trim().length, `${mode}.placeholderEn`).toBeGreaterThan(0);
    }
  });

  it('10. плейсхолдеры режимов совпадают с ожидаемыми текстами палитры', () => {
    expect(COMMAND_MODE_HINTS.all.placeholderRu).toBe('Раздел, действие или команда…');
    expect(COMMAND_MODE_HINTS.all.placeholderEn).toBe('Section, action or command…');
    expect(COMMAND_MODE_HINTS.actions.placeholderRu).toBe('Команда…');
    expect(COMMAND_MODE_HINTS.actions.placeholderEn).toBe('Command…');
    expect(COMMAND_MODE_HINTS.sections.placeholderRu).toBe('Раздел…');
    expect(COMMAND_MODE_HINTS.sections.placeholderEn).toBe('Section…');
    expect(COMMAND_MODE_HINTS.tabs.placeholderRu).toBe('Вкладка…');
    expect(COMMAND_MODE_HINTS.tabs.placeholderEn).toBe('Tab…');
    expect(COMMAND_MODE_HINTS.data.placeholderRu).toBe('Поиск по данным…');
    expect(COMMAND_MODE_HINTS.data.placeholderEn).toBe('Search data…');
    expect(COMMAND_MODE_HINTS.help.placeholderRu).toBe('Справка…');
    expect(COMMAND_MODE_HINTS.help.placeholderEn).toBe('Help…');
  });

  it('11. префиксы режимов соответствуют парсеру', () => {
    for (const [mode, prefix] of Object.entries(COMMAND_MODE_PREFIX)) {
      const parsed = parseCommandQuery(`${prefix}запрос`);
      expect(parsed.mode, prefix).toBe(mode);
      expect(parsed.query).toBe('запрос');
    }
  });
});
