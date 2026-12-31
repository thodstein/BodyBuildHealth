/**
 * desktop-command-palette.test.ts — каталог команд, поиск, группировка и
 * недавние команды палитры Windows-версии (Ctrl+K).
 */
import { describe, expect, it } from 'vitest';
import {
  DESKTOP_COMMANDS,
  DESKTOP_COMMAND_GROUPS,
  DESKTOP_COMMAND_GROUP_TITLES,
  DESKTOP_COMMAND_REGISTRY,
  DESKTOP_RECENT_COMMANDS_KEY,
  DESKTOP_RECENT_COMMANDS_LIMIT,
  commandsByGroup,
  groupDesktopCommandHits,
  loadRecentDesktopCommands,
  rememberDesktopCommand,
  searchDesktopCommands,
  type DesktopCommand,
  type DesktopCommandAction,
} from '../desktop-command-palette';

function makeCommand(overrides: Partial<DesktopCommand> & Pick<DesktopCommand, 'id' | 'title'>): DesktopCommand {
  return {
    group: 'navigation',
    keywords: [],
    icon: 'home',
    ...overrides,
  };
}

function memoryStorage(initial?: string): {
  data: Map<string, string>;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
} {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(DESKTOP_RECENT_COMMANDS_KEY, initial);
  const storage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
  return { data, storage };
}

describe('desktop-command-palette — каталог команд', () => {
  it('1. содержит уникальные id, target и action, непустые ключевые слова в нижнем регистре', () => {
    const ids = DESKTOP_COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);

    const targets = DESKTOP_COMMANDS.flatMap((command) => (command.target ? [command.target] : []));
    expect(new Set(targets).size).toBe(targets.length);

    const actions = DESKTOP_COMMANDS.flatMap((command) => (command.action ? [command.action] : []));
    expect(new Set(actions).size).toBe(actions.length);

    for (const command of DESKTOP_COMMANDS) {
      expect(command.title.trim().length).toBeGreaterThan(0);
      expect(command.keywords.length).toBeGreaterThan(0);
      expect(command.keywords.every((keyword) => keyword.length > 0 && keyword === keyword.toLowerCase())).toBe(true);
      expect(Boolean(command.target) !== Boolean(command.action)).toBe(true);
    }
  });

  it('2. содержит все требуемые цели навигации и системные действия', () => {
    const expectedTargets: Record<string, string> = {
      'nav:home': 'dashboard',
      'nav:training': 'training',
      'nav:nutrition': 'nutrition',
      'nav:labs': 'labs',
      'nav:risks': 'risks',
      'nav:pharma': 'pharma',
      'nav:support': 'support',
      'nav:profile': 'profile',
      'nav:notes': 'notes',
      'nav:calendar': 'calendar',
      'nav:journal': 'athlete-log',
      'nav:coach': 'coach',
      'nav:articles': 'articles',
      'nav:marketplace': 'marketplace',
      'action:add-meal': 'add-meal',
      'action:workout-log': 'workout-log',
      'action:plan': 'plan',
      'action:training-analytics': 'training-analytics',
      'action:weight': 'profile-diary-weight',
      'action:bp': 'profile-diary-bp',
      'action:sleep': 'profile-diary-sleep',
      'action:injection': 'profile-diary-injection',
      'action:cardio': 'profile-diary-cardio',
      'action:health': 'profile-diary-health',
      'action:symptoms': 'symptoms',
      'action:support-diary': 'support-diary',
      'action:pharma-course': 'pharma-course',
      'action:labs-diary': 'labs-diary',
      'action:pharma-reports': 'pharma-reports',
      'action:risk-reports': 'risk-reports',
      'action:labs-reports': 'labs-reports',
      'sys:settings': 'profile-settings',
    };

    for (const [id, target] of Object.entries(expectedTargets)) {
      const command = DESKTOP_COMMANDS.find((item) => item.id === id);
      expect(command, id).toBeDefined();
      expect(command?.target).toBe(target);
    }

    const expectedActions: Record<string, string> = {
      'sys:toggle-sidebar': 'toggle-sidebar',
      'sys:toggle-theme': 'toggle-theme',
      'sys:toggle-locale': 'toggle-locale',
      'sys:shortcuts': 'open-shortcuts',
      'sys:check-update': 'check-update',
    };
    for (const [id, action] of Object.entries(expectedActions)) {
      const command = DESKTOP_COMMANDS.find((item) => item.id === id);
      expect(command, id).toBeDefined();
      expect(command?.action).toBe(action);
      expect(command?.group).toBe('system');
    }

    const groupById = (id: string) => DESKTOP_COMMANDS.find((item) => item.id === id)?.group;
    expect(groupById('nav:home')).toBe('navigation');
    expect(groupById('nav:profile')).toBe('personal');
    expect(groupById('action:add-meal')).toBe('actions');
    expect(groupById('action:workout-log')).toBe('training');
    expect(groupById('action:weight')).toBe('health');
    expect(groupById('sys:settings')).toBe('system');

    expect(DESKTOP_COMMANDS.find((item) => item.id === 'nav:home')?.shortcut).toBe('Ctrl+1');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'sys:toggle-sidebar')?.shortcut).toBe('Ctrl+B');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'sys:shortcuts')?.shortcut).toBe('F1');
  });

  it('3. экспортирует заголовки групп и константы недавних команд', () => {
    expect(DESKTOP_COMMAND_GROUP_TITLES).toEqual({
      navigation: 'Разделы',
      training: 'Тренировки',
      health: 'Здоровье',
      personal: 'Личное',
      actions: 'Быстрые действия',
      system: 'Приложение',
    });
    expect(DESKTOP_RECENT_COMMANDS_KEY).toBe('he_desktop_recent_commands_v1');
    expect(DESKTOP_RECENT_COMMANDS_LIMIT).toBe(8);
  });
});

describe('desktop-command-palette — поиск', () => {
  it('4. запрос «тренир» выводит тренировочные команды первыми', () => {
    const hits = searchDesktopCommands('тренир');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.slice(0, 3).map((hit) => hit.command.id)).toEqual([
      'action:plan',
      'action:workout-log',
      'action:training-analytics',
    ]);
    expect(hits.slice(0, 3).every((hit) => hit.command.group === 'training')).toBe(true);
    expect(hits.some((hit) => hit.command.id === 'nav:training')).toBe(true);
  });

  it('5. запрос «анализ» выводит лабораторные команды первыми', () => {
    const hits = searchDesktopCommands('анализ');
    expect(hits.slice(0, 3).map((hit) => hit.command.id)).toEqual([
      'nav:labs',
      'action:labs-reports',
      'action:labs-diary',
    ]);
  });

  it('6. нормализует регистр и ё и находит по подпоследовательности', () => {
    const themeHits = searchDesktopCommands('  ТЁМНАЯ  ');
    expect(themeHits.some((hit) => hit.command.id === 'sys:toggle-theme')).toBe(true);

    const reportHits = searchDesktopCommands('ОТЧЕТ');
    expect(reportHits.some((hit) => hit.command.id === 'action:pharma-reports')).toBe(true);
    expect(reportHits.some((hit) => hit.command.id === 'action:risk-reports')).toBe(true);
    expect(reportHits.some((hit) => hit.command.id === 'action:labs-reports')).toBe(true);

    const fuzzyHits = searchDesktopCommands('трнинг');
    expect(fuzzyHits.some((hit) => hit.command.id === 'nav:training')).toBe(true);

    const shortFuzzy = searchDesktopCommands('анлз');
    expect(shortFuzzy.some((hit) => hit.command.id === 'nav:labs')).toBe(true);
    // Подпоследовательность через разные слова не должна давать случайный шум.
    const noisy = searchDesktopCommands('анализ');
    expect(
      noisy.every(
        (hit) =>
          /анализ/.test(hit.command.title.toLowerCase()) ||
          hit.command.keywords.some((k) => k.toLowerCase().includes('анализ')) ||
          (hit.command.subtitle ?? '').toLowerCase().includes('анализ'),
      ),
    ).toBe(true);
  });

  it('6b. группировка при поиске ставит группу с лучшим совпадением первой', () => {
    const groups = groupDesktopCommandHits(searchDesktopCommands('свернуть'), { query: 'свернуть' });
    expect(groups[0].hits[0].command.id).toBe('sys:toggle-sidebar');
    const analysis = groupDesktopCommandHits(searchDesktopCommands('анализ'), { query: 'анализ' });
    expect(analysis[0].hits[0].command.id).toBe('nav:labs');
  });

  it('7. требует совпадения всех токенов запроса', () => {
    const commands = [
      makeCommand({ id: 'sleep', title: 'Дневник сна', keywords: ['sleep'] }),
      makeCommand({ id: 'labs', title: 'Дневник анализов', keywords: ['labs'] }),
      makeCommand({ id: 'workout', title: 'Дневник тренировок', keywords: ['training'] }),
    ];
    expect(searchDesktopCommands('дневник сна', { commands }).map((hit) => hit.command.id)).toEqual(['sleep']);
    expect(searchDesktopCommands('дневник zzz', { commands })).toEqual([]);
  });

  it('8. сортирует детерминированно: короткий заголовок, затем порядок каталога', () => {
    const commands = [
      makeCommand({ id: 'first', title: 'План А', keywords: ['план'] }),
      makeCommand({ id: 'second', title: 'План Б', keywords: ['план'] }),
      makeCommand({ id: 'short', title: 'План', keywords: ['план'] }),
    ];
    const firstRun = searchDesktopCommands('план', { commands });
    const secondRun = searchDesktopCommands('план', { commands });
    expect(firstRun.map((hit) => hit.command.id)).toEqual(['short', 'first', 'second']);
    expect(secondRun).toEqual(firstRun);
    expect(firstRun[0].score).toBe(firstRun[1].score);
    expect(firstRun[1].score).toBe(firstRun[2].score);
  });

  it('9. пустой запрос: недавние первыми, затем остальной каталог; limit применяется', () => {
    const recentIds = ['nav:profile', 'unknown', 'nav:home', 'nav:profile'];
    const hits = searchDesktopCommands('   ', { recentIds });
    expect(hits.slice(0, 3).map((hit) => hit.command.id)).toEqual(['nav:profile', 'nav:home', 'nav:training']);
    expect(hits).toHaveLength(DESKTOP_COMMANDS.length);
    expect(hits.every((hit) => hit.score === 0)).toBe(true);
    expect(hits.filter((hit) => hit.command.id === 'nav:profile')).toHaveLength(1);

    expect(searchDesktopCommands('', { limit: 3 }).map((hit) => hit.command.id)).toEqual([
      'nav:home',
      'nav:training',
      'nav:nutrition',
    ]);
    expect(searchDesktopCommands('   ', { limit: 0 })).toEqual([]);
  });
});

describe('desktop-command-palette — группировка', () => {
  it('10. для пустого запроса выделяет «Недавние» и исключает их из обычных групп', () => {
    const recentIds = ['nav:labs', 'nav:profile'];
    const hits = searchDesktopCommands('', { recentIds });
    const groups = groupDesktopCommandHits(hits, { recentIds });
    expect(groups.map((group) => group.group)).toEqual([
      'recent',
      'navigation',
      'training',
      'health',
      'personal',
      'actions',
      'system',
    ]);
    expect(groups.map((group) => group.title)).toEqual([
      'Недавние',
      'Разделы',
      'Тренировки',
      'Здоровье',
      'Личное',
      'Быстрые действия',
      'Приложение',
    ]);
    expect(groups[0].hits.map((hit) => hit.command.id)).toEqual(['nav:labs', 'nav:profile']);

    const allIds = groups.flatMap((group) => group.hits.map((hit) => hit.command.id));
    expect(allIds).toHaveLength(DESKTOP_COMMANDS.length);
    expect(new Set(allIds).size).toBe(DESKTOP_COMMANDS.length);
    expect(
      groups.find((group) => group.group === 'navigation')?.hits.some((hit) => hit.command.id === 'nav:labs'),
    ).toBe(false);
    expect(
      groups.find((group) => group.group === 'personal')?.hits.some((hit) => hit.command.id === 'nav:profile'),
    ).toBe(false);
  });

  it('11. при непустом запросе группирует без «Недавних»: группы по лучшему совпадению, пустые отбрасываются', () => {
    const hits = searchDesktopCommands('анализ');
    const groups = groupDesktopCommandHits(hits, { query: 'анализ', recentIds: ['nav:home'] });
    expect(groups.some((group) => group.group === 'recent')).toBe(false);
    expect(groups[0].group).toBe('navigation');
    expect(groups[0].title).toBe('Разделы');
    expect(groups[0].hits[0].command.id).toBe('nav:labs');
    expect(groups[0].hits[0].score).toBe(hits[0].score);
    expect(groups.every((group) => group.hits.length > 0)).toBe(true);
    const bestScores = groups.map((group) => Math.max(...group.hits.map((hit) => hit.score)));
    expect(bestScores).toEqual([...bestScores].sort((a, b) => b - a));
    const groupedHits = groups.flatMap((group) => group.hits);
    expect(groupedHits).toHaveLength(hits.length);
    expect(groupedHits.map((hit) => hit.command.id).sort()).toEqual(hits.map((hit) => hit.command.id).sort());

    const unknownRecent = groupDesktopCommandHits(searchDesktopCommands(''), {
      query: '   ',
      recentIds: ['missing'],
    });
    expect(unknownRecent.some((group) => group.group === 'recent')).toBe(false);
    expect(unknownRecent[0].group).toBe('navigation');
  });
});

describe('desktop-command-palette — чтение недавних команд', () => {
  it('12. loadRecentDesktopCommands чистит, дедуплицирует, ограничивает и переживает ошибки', () => {
    expect(loadRecentDesktopCommands()).toEqual([]);
    expect(loadRecentDesktopCommands(null)).toEqual([]);
    expect(
      loadRecentDesktopCommands({
        getItem: () => {
          throw new Error('blocked');
        },
      }),
    ).toEqual([]);
    expect(loadRecentDesktopCommands({ getItem: () => '{broken' })).toEqual([]);
    expect(loadRecentDesktopCommands({ getItem: () => '{"a":1}' })).toEqual([]);

    const { storage } = memoryStorage(JSON.stringify(['nav:home', 'nav:home', 42, null, 'nav:labs', { id: 'x' }]));
    expect(loadRecentDesktopCommands(storage)).toEqual(['nav:home', 'nav:labs']);

    const many = Array.from({ length: 12 }, (_, index) => `cmd:${index}`);
    const { storage: manyStorage } = memoryStorage(JSON.stringify(many));
    expect(loadRecentDesktopCommands(manyStorage)).toEqual(many.slice(0, DESKTOP_RECENT_COMMANDS_LIMIT));
  });
});

describe('desktop-command-palette — новые команды v3 и реестр', () => {
  it('13b. новые команды v3: runtime-действия и навигация health/start', () => {
    const expectedNav: Record<string, string> = {
      'nav:health': 'health',
      'nav:start': 'start',
    };
    for (const [id, target] of Object.entries(expectedNav)) {
      const command = DESKTOP_COMMANDS.find((item) => item.id === id);
      expect(command, id).toBeDefined();
      expect(command?.target).toBe(target);
      expect(command?.group).toBe('navigation');
      expect(command?.action).toBeUndefined();
    }

    const expectedActions: Array<[string, DesktopCommandAction]> = [
      ['action:quick-capture', 'quick-capture'],
      ['action:theme-cycle', 'theme-cycle'],
      ['action:density-toggle', 'density-toggle'],
      ['action:glass-cycle', 'glass-cycle'],
      ['action:motion-toggle', 'motion-toggle'],
      ['action:focus-mode', 'focus-mode'],
      ['action:split-toggle', 'toggle-split'],
      ['action:close-split', 'close-split'],
      ['action:new-tab', 'new-tab'],
      ['action:close-tab', 'close-tab'],
      ['action:reopen-tab', 'reopen-tab'],
      ['action:onboarding', 'onboarding'],
      ['action:whats-new', 'whats-new'],
      ['action:workspace-save', 'workspace-save'],
      ['action:ui-scale-reset', 'ui-scale-reset'],
    ];
    for (const [id, action] of expectedActions) {
      const command = DESKTOP_COMMANDS.find((item) => item.id === id);
      expect(command, id).toBeDefined();
      expect(command?.action).toBe(action);
      expect(command?.target).toBeUndefined();
    }
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:quick-capture')?.shortcut).toBe('Ctrl+Shift+N');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:new-tab')?.shortcut).toBe('Ctrl+T');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:close-tab')?.shortcut).toBe('Ctrl+W');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:reopen-tab')?.shortcut).toBe('Ctrl+Shift+T');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:focus-mode')?.shortcut).toBe('Ctrl+Shift+F');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:split-toggle')?.shortcut).toBe('Ctrl+\\');
    expect(DESKTOP_COMMANDS.find((item) => item.id === 'action:close-split')?.shortcut).toBe('Ctrl+Shift+W');
  });

  it('13f. команды W5-52/W5-56: новое окно, экспорт бэкапа/тренировок и печать сводки', () => {
    const expected: Array<[string, DesktopCommandAction]> = [
      ['action:open-new-window', 'open-new-window'],
      ['action:export-backup-json', 'export-backup-json'],
      ['action:export-training-csv', 'export-training-csv'],
      ['action:print-report', 'print-report'],
    ];
    for (const [id, action] of expected) {
      const command = DESKTOP_COMMANDS.find((item) => item.id === id);
      expect(command, id).toBeDefined();
      expect(command?.action).toBe(action);
      expect(command?.group).toBe('actions');
      expect(command?.target).toBeUndefined();
    }
    const search: Array<[string, string]> = [
      ['новом окне', 'action:open-new-window'],
      ['резервной копии', 'action:export-backup-json'],
      ['тренировок csv', 'action:export-training-csv'],
      ['сводки недели', 'action:print-report'],
    ];
    for (const [query, id] of search) {
      expect(
        searchDesktopCommands(query).some((hit) => hit.command.id === id),
        `${query} → ${id}`,
      ).toBe(true);
    }
  });

  it('13c. «Быстрый ввод» — первый результат для «быстр» и «quick»', () => {
    for (const query of ['быстр', 'БЫСТРЫЙ', 'quick', 'Quick Capture']) {
      const hits = searchDesktopCommands(query);
      expect(hits.length, query).toBeGreaterThan(0);
      expect(hits[0].command.id, query).toBe('action:quick-capture');
    }
  });

  it('13d. новые команды находятся по названиям и ключевым словам, health/start — навигация', () => {
    const expectations: Array<[string, string]> = [
      ['здоровье', 'nav:health'],
      ['старт', 'nav:start'],
      ['плотность', 'action:density-toggle'],
      ['стекла', 'action:glass-cycle'],
      ['анимации', 'action:motion-toggle'],
      ['фокус', 'action:focus-mode'],
      ['сплит', 'action:split-toggle'],
      ['вкладк', 'action:new-tab'],
      ['обучение', 'action:onboarding'],
      ['что нового', 'action:whats-new'],
      ['раскладк', 'action:workspace-save'],
      ['масштаб', 'action:ui-scale-reset'],
    ];
    for (const [query, id] of expectations) {
      const hits = searchDesktopCommands(query);
      expect(
        hits.some((hit) => hit.command.id === id),
        `${query} → ${id}`,
      ).toBe(true);
    }
    expect(searchDesktopCommands('здоровье')[0].command.id).toBe('nav:health');
    expect(searchDesktopCommands('старт')[0].command.id).toBe('nav:start');
  });

  it('13e. реестр групп: DESKTOP_COMMAND_GROUPS, commandsByGroup и DESKTOP_COMMAND_REGISTRY согласованы', () => {
    expect(DESKTOP_COMMAND_GROUPS.map((group) => group.id)).toEqual([
      'navigation',
      'training',
      'health',
      'personal',
      'actions',
      'system',
    ]);
    expect(new Set(DESKTOP_COMMAND_GROUPS.map((group) => group.titleRu)).size).toBe(DESKTOP_COMMAND_GROUPS.length);
    expect(new Set(DESKTOP_COMMAND_GROUPS.map((group) => group.titleEn)).size).toBe(DESKTOP_COMMAND_GROUPS.length);
    for (const group of DESKTOP_COMMAND_GROUPS) {
      expect(group.titleRu).toBe(DESKTOP_COMMAND_GROUP_TITLES[group.id]);
      expect(group.titleEn.trim().length).toBeGreaterThan(0);
    }

    const byGroup = commandsByGroup();
    expect(Object.keys(byGroup)).toEqual(DESKTOP_COMMAND_GROUPS.map((group) => group.id));
    const groupedIds = Object.values(byGroup).flatMap((list) => list.map((command) => command.id));
    expect(groupedIds).toHaveLength(DESKTOP_COMMANDS.length);
    expect([...groupedIds].sort()).toEqual(DESKTOP_COMMANDS.map((command) => command.id).sort());
    for (const [groupId, list] of Object.entries(byGroup)) {
      expect(list.every((command) => command.group === groupId)).toBe(true);
    }

    expect(DESKTOP_COMMAND_REGISTRY.map((group) => group.id)).toEqual(DESKTOP_COMMAND_GROUPS.map((group) => group.id));
    for (const group of DESKTOP_COMMAND_REGISTRY) {
      expect(group.titleRu).toBe(DESKTOP_COMMAND_GROUP_TITLES[group.id]);
      expect(group.commands).toEqual(byGroup[group.id]);
    }
    expect(DESKTOP_COMMAND_REGISTRY.flatMap((group) => group.commands)).toHaveLength(DESKTOP_COMMANDS.length);
  });
});

describe('desktop-command-palette — запись недавних команд', () => {
  it('13. rememberDesktopCommand перемещает в начало, ограничивает 8, пишет JSON и не падает без storage', () => {
    const { data, storage } = memoryStorage();
    expect(rememberDesktopCommand('nav:home', storage)).toEqual(['nav:home']);
    expect(rememberDesktopCommand('nav:labs', storage)).toEqual(['nav:labs', 'nav:home']);
    expect(rememberDesktopCommand('nav:home', storage)).toEqual(['nav:home', 'nav:labs']);
    expect(JSON.parse(data.get(DESKTOP_RECENT_COMMANDS_KEY) ?? '[]')).toEqual(['nav:home', 'nav:labs']);
    expect(loadRecentDesktopCommands(storage)).toEqual(['nav:home', 'nav:labs']);

    const { storage: corrupt } = memoryStorage('{bad json');
    expect(rememberDesktopCommand('nav:profile', corrupt)).toEqual(['nav:profile']);
    expect(loadRecentDesktopCommands(corrupt)).toEqual(['nav:profile']);

    const { storage: capped } = memoryStorage();
    let list: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      list = rememberDesktopCommand(`cmd:${index}`, capped);
    }
    expect(list).toHaveLength(DESKTOP_RECENT_COMMANDS_LIMIT);
    expect(list[0]).toBe('cmd:11');
    expect(list[list.length - 1]).toBe('cmd:4');
    expect(JSON.parse(capped.getItem(DESKTOP_RECENT_COMMANDS_KEY) ?? '[]')).toEqual(list);

    expect(rememberDesktopCommand('nav:notes', null)).toEqual(['nav:notes']);

    const throwingStorage: Pick<Storage, 'getItem' | 'setItem'> = {
      getItem: () => JSON.stringify(['nav:home']),
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(rememberDesktopCommand('nav:labs', throwingStorage)).toEqual(['nav:labs', 'nav:home']);
  });
});
